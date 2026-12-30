"""002 T68: iniciar sesión, cerrar una y cerrarlas todas (RF-1, RF-2, plan 002 §5.5)."""

import logging
from collections.abc import Callable
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session
from support import without_database

from finanzas.api import deps
from finanzas.config import Settings
from finanzas.db.models import User, UserSession
from finanzas.domain.dates import FixedClock
from finanzas.domain.messages import MESSAGES
from finanzas.domain.session_token import new_token, signing_key, token_hash
from finanzas.main import API_PREFIX, create_app

PASSWORD = "clave-de-prueba-de-16"  # sintética
SECRET = "secreto-de-prueba-de-32-caracteres"  # sintético
KEY = signing_key(SECRET, PASSWORD)
LOCAL_COOKIE = "finanzas_session"
PRODUCTION_COOKIE = "__Host-finanzas_session"
SESSION = f"{API_PREFIX}/session"
SESSIONS = f"{API_PREFIX}/sessions"
BALANCES = f"{API_PREFIX}/balances"  # una ruta protegida cualquiera

MakeDevice = Callable[..., TestClient]


@pytest.fixture
def device(db_session: Session, clock: FixedClock, owner_a: User) -> MakeDevice:
    """Un navegador nuevo, sin cookies. Todos comparten base y reloj."""

    def make(
        owner: User = owner_a,
        app_env: str = "local",
        password: str = PASSWORD,
        secret: str = SECRET,
    ) -> TestClient:
        settings = Settings(
            _env_file=None,
            app_password=password,
            session_secret=secret,
            app_env=app_env,
            cors_origins=["https://finanzas-demo.vercel.app"],
        )
        app = create_app(settings)
        app.dependency_overrides[deps.get_session] = lambda: db_session
        app.dependency_overrides[deps.get_clock] = lambda: clock
        app.dependency_overrides[deps.get_owner_id] = lambda: owner.id
        # https: una cookie `Secure` no viaja por http.
        return TestClient(
            app, base_url="https://testserver", raise_server_exceptions=False
        )

    return make


def log_in(client: TestClient, password: str = PASSWORD) -> None:
    response = client.post(SESSION, json={"password": password})
    assert response.status_code == 204, response.text


def cookie_attributes(header: str) -> tuple[str, set[str]]:
    """«nombre=valor; A; B» → (nombre, {atributos en minúscula})."""
    pair, *attributes = header.split("; ")
    return pair.split("=")[0], {a.lower() for a in attributes}


# --- Iniciar sesión ---


def test_correct_password_opens_a_session(device: MakeDevice) -> None:
    client = device()
    assert client.get(BALANCES).status_code == 401
    response = client.post(SESSION, json={"password": PASSWORD})
    assert response.status_code == 204
    assert response.content == b""
    assert client.get(BALANCES).status_code == 200


def test_wrong_password_opens_nothing(device: MakeDevice, db_session: Session) -> None:
    client = device()
    response = client.post(SESSION, json={"password": "otra-cosa-equivocada"})
    assert response.status_code == 401
    assert response.json()["error"]["type"] == "unauthorized"
    assert response.json()["error"]["message"] == MESSAGES["unauthorized"]
    assert "set-cookie" not in response.headers
    assert db_session.scalars(select(UserSession)).all() == []


@pytest.mark.parametrize("body", [{}, {"password": 123}, {"password": None}])
def test_malformed_login_is_rejected(
    device: MakeDevice, body: dict[str, object]
) -> None:
    response = device().post(SESSION, json=body)
    assert response.status_code == 422
    assert response.json()["error"]["field"] == "password"


def test_ten_failed_logins_block_the_next_one(device: MakeDevice) -> None:
    client = device()
    for _ in range(10):
        assert client.post(SESSION, json={"password": "mala"}).status_code == 401
    response = client.post(SESSION, json={"password": PASSWORD})
    assert response.status_code == 429
    assert int(response.headers["Retry-After"]) > 0


# --- Cookie ---


def test_production_cookie_has_every_attribute(device: MakeDevice) -> None:
    response = device(app_env="production").post(SESSION, json={"password": PASSWORD})
    name, attributes = cookie_attributes(response.headers["set-cookie"])
    assert name == PRODUCTION_COOKIE
    assert attributes == {
        "httponly",
        "secure",
        "samesite=strict",
        "path=/",
        "max-age=2592000",
    }


def test_local_cookie_is_the_same_without_secure(device: MakeDevice) -> None:
    response = device().post(SESSION, json={"password": PASSWORD})
    name, attributes = cookie_attributes(response.headers["set-cookie"])
    assert name == LOCAL_COOKIE
    assert attributes == {"httponly", "samesite=strict", "path=/", "max-age=2592000"}


def test_production_session_works_end_to_end(device: MakeDevice) -> None:
    client = device(app_env="production")
    log_in(client)
    assert client.get(BALANCES).status_code == 200
    assert client.delete(SESSION).status_code == 204
    assert client.get(BALANCES).status_code == 401


# --- Lo que guarda la base ---


def test_database_keeps_only_the_hash(
    device: MakeDevice, db_session: Session, owner_a: User, clock: FixedClock
) -> None:
    client = device()
    log_in(client)
    token = client.cookies[LOCAL_COOKIE]
    row = db_session.scalars(select(UserSession)).one()
    assert row.token_hash == token_hash(token)
    assert row.owner_id == owner_a.id
    assert row.created_at == clock.now()
    assert row.expires_at == clock.now() + timedelta(days=30)
    stored = [str(getattr(row, c.key)) for c in UserSession.__table__.columns]
    assert token not in stored
    assert PASSWORD not in stored


def test_logging_in_deletes_my_expired_sessions(
    device: MakeDevice, db_session: Session, clock: FixedClock
) -> None:
    log_in(device())
    clock.advance(timedelta(days=30))
    log_in(device())
    assert len(db_session.scalars(select(UserSession)).all()) == 1


def test_neither_token_nor_password_reach_the_logs(
    device: MakeDevice, caplog: pytest.LogCaptureFixture
) -> None:
    client = device()
    with caplog.at_level(logging.DEBUG):
        log_in(client)
        client.get(BALANCES)
        client.post(SESSION, json={"password": PASSWORD + "-mal"})
        token = client.cookies[LOCAL_COOKIE]
        client.delete(SESSION)
    assert PASSWORD not in caplog.text
    assert token not in caplog.text


# --- Vencimiento ---


def test_s002_cl_50_session_lasts_30_days_and_is_not_renewed(
    device: MakeDevice, clock: FixedClock
) -> None:
    client = device()
    log_in(client)
    # El navegador ya la habría olvidado: se envía a mano para probar el núcleo.
    cookie = {"Cookie": f"{LOCAL_COOKIE}={client.cookies[LOCAL_COOKIE]}"}
    clock.advance(timedelta(days=29))
    assert device().get(BALANCES, headers=cookie).status_code == 200  # usarla no suma
    clock.advance(timedelta(days=1) - timedelta(seconds=1))
    assert device().get(BALANCES, headers=cookie).status_code == 200
    clock.advance(timedelta(seconds=1))
    response = device().get(BALANCES, headers=cookie)
    assert response.status_code == 401
    assert response.json()["error"]["type"] == "unauthorized"


# --- Cerrar ---


def test_closing_a_session_leaves_the_others_open(device: MakeDevice) -> None:
    phone, laptop = device(), device()
    log_in(phone)
    log_in(laptop)
    response = phone.delete(SESSION)
    assert response.status_code == 204
    assert 'finanzas_session=""' in response.headers["set-cookie"]
    assert phone.get(BALANCES).status_code == 401
    assert laptop.get(BALANCES).status_code == 200


def test_s002_cl_51_closing_all_signs_out_every_device(device: MakeDevice) -> None:
    phone, laptop = device(), device()
    log_in(phone)
    log_in(laptop)
    response = phone.delete(SESSIONS)
    assert response.status_code == 204
    assert 'finanzas_session=""' in response.headers["set-cookie"]
    assert phone.get(BALANCES).status_code == 401
    assert laptop.get(BALANCES).status_code == 401


def test_s002_cl_52_cookie_of_a_closed_session_is_useless(device: MakeDevice) -> None:
    client = device()
    log_in(client)
    stolen = {"Cookie": f"{LOCAL_COOKIE}={client.cookies[LOCAL_COOKIE]}"}
    assert device().get(BALANCES, headers=stolen).status_code == 200
    client.delete(SESSION)
    assert device().get(BALANCES, headers=stolen).status_code == 401


@pytest.mark.parametrize("path", [SESSION, SESSIONS])
def test_closing_without_a_session_is_401(device: MakeDevice, path: str) -> None:
    assert device().delete(path).status_code == 401


# --- Cookies que no valen ---


@pytest.mark.parametrize(
    "change",
    [
        {"password": "otra-clave-de-prueba"},
        {"secret": "otro-secreto-de-prueba-de-32-caracteres"},
    ],
)
def test_changing_the_password_or_the_secret_invalidates_every_session(
    device: MakeDevice, change: dict[str, str]
) -> None:
    client = device()
    log_in(client)
    cookie = {"Cookie": f"{LOCAL_COOKIE}={client.cookies[LOCAL_COOKIE]}"}
    changed = device(**change)
    assert changed.get(BALANCES, headers=cookie).status_code == 401


def test_signed_token_that_was_never_issued_is_rejected(device: MakeDevice) -> None:
    cookie = {"Cookie": f"{LOCAL_COOKIE}={new_token(KEY)}"}
    assert device().get(BALANCES, headers=cookie).status_code == 401


def test_invented_cookie_is_rejected_without_asking_the_database(
    device: MakeDevice,
) -> None:
    client = device()
    without_database(client.app)  # type: ignore[arg-type]
    invented = {"Cookie": f"{LOCAL_COOKIE}=inventada.del-todo"}
    assert client.get(BALANCES, headers=invented).status_code == 401
    # Contraprueba: con una firma válida sí la consulta, y aquí falla.
    signed = {"Cookie": f"{LOCAL_COOKIE}={new_token(KEY)}"}
    assert client.get(BALANCES, headers=signed).status_code == 500


# --- Aislamiento (RNF-10) ---


def test_closing_all_my_sessions_keeps_those_of_other_users(
    device: MakeDevice, owner_b: User
) -> None:
    mine, theirs = device(), device(owner=owner_b)
    log_in(mine)
    log_in(theirs)
    assert mine.delete(SESSIONS).status_code == 204
    assert mine.get(BALANCES).status_code == 401
    assert theirs.get(BALANCES).status_code == 200


def test_expired_sessions_of_other_users_are_not_deleted(
    device: MakeDevice, owner_b: User, db_session: Session, clock: FixedClock
) -> None:
    log_in(device(owner=owner_b))
    clock.advance(timedelta(days=31))
    log_in(device())
    owners = set(db_session.scalars(select(UserSession.owner_id)))
    assert owner_b.id in owners


def test_cookie_of_another_user_does_not_open_my_data(
    device: MakeDevice, owner_b: User
) -> None:
    theirs = device(owner=owner_b)
    log_in(theirs)
    cookie = {"Cookie": f"{LOCAL_COOKIE}={theirs.cookies[LOCAL_COOKIE]}"}
    mine = device()
    assert mine.get(BALANCES, headers=cookie).status_code == 401
    assert mine.delete(SESSION, headers=cookie).status_code == 401
    assert theirs.get(BALANCES).status_code == 200
