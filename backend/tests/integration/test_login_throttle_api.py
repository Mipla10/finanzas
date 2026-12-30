"""002 T7 y T70: 10 inicios de sesión fallidos bloquean la conexión (RF-27, RNF-5).

Cada app nueva trae su propio contador, así que las pruebas no se estorban.
"""

from collections.abc import Callable

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from finanzas.api import deps
from finanzas.config import Settings
from finanzas.db.models import User
from finanzas.domain.messages import MESSAGES
from finanzas.main import API_PREFIX, create_app

PASSWORD = "clave-de-prueba-de-16"  # sintética
SESSION = f"{API_PREFIX}/session"
BALANCES = f"{API_PREFIX}/balances"  # una ruta protegida cualquiera
GOOD = {"password": PASSWORD}
BAD = {"password": "otra-cosa-equivocada"}

MakeClient = Callable[..., TestClient]


@pytest.fixture
def make_client(db_session: Session, owner_a: User) -> MakeClient:
    def make(app_env: str = "local") -> TestClient:
        settings = Settings(
            _env_file=None,
            app_password=PASSWORD,
            app_env=app_env,
            cors_origins=["https://finanzas-demo.vercel.app"],
        )
        app = create_app(settings)
        app.dependency_overrides[deps.get_session] = lambda: db_session
        app.dependency_overrides[deps.get_owner_id] = lambda: owner_a.id
        return TestClient(app, base_url="https://testserver")

    return make


Headers = dict[str, str] | list[tuple[str, str]]


def from_ip(ip: str, **others: str) -> dict[str, str]:
    """Las cabeceras de una petición que Cloudflare recibió desde esa IP."""
    return {"CF-Connecting-IP": ip, **others}


def log_in(
    client: TestClient, body: dict[str, str], headers: Headers | None = None
) -> int:
    return client.post(SESSION, json=body, headers=headers).status_code


def fail(client: TestClient, times: int, headers: Headers | None = None) -> None:
    for _ in range(times):
        assert log_in(client, BAD, headers) == 401


def test_s002_cl_34_eleventh_failure_is_blocked(make_client: MakeClient) -> None:
    client = make_client()
    fail(client, 10)
    response = client.post(SESSION, json=BAD)
    assert response.status_code == 429
    assert response.json() == {
        "error": {
            "type": "too_many_requests",
            "field": None,
            "message": MESSAGES["too_many_requests"],
            "details": [],
        }
    }
    assert response.json()["error"]["message"].startswith("Demasiados intentos")
    assert 899 <= int(response.headers["Retry-After"]) <= 900


def test_s002_cl_45_correct_password_is_blocked_too(make_client: MakeClient) -> None:
    client = make_client()
    fail(client, 10)
    response = client.post(SESSION, json=GOOD)
    assert response.status_code == 429
    assert "set-cookie" not in response.headers


def test_s002_cl_54_open_session_keeps_working_during_a_block(
    make_client: MakeClient,
) -> None:
    client = make_client()
    assert log_in(client, GOOD) == 204
    fail(client, 10)
    assert log_in(client, GOOD) == 429
    assert client.get(BALANCES).status_code == 200
    assert client.delete(SESSION).status_code == 204


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Cookie": "finanzas_session=inventada.del-todo"},
        {"Authorization": f"Bearer {PASSWORD}"},
        {"Authorization": "Bearer otra-cosa"},
    ],
)
def test_requests_without_a_session_are_401_but_do_not_count(
    make_client: MakeClient, headers: dict[str, str]
) -> None:
    client = make_client()
    for _ in range(20):
        assert client.get(BALANCES, headers=headers).status_code == 401
    assert log_in(client, GOOD) == 204


def test_health_stays_public_during_a_block(make_client: MakeClient) -> None:
    client = make_client()
    fail(client, 10)
    assert client.get(f"{API_PREFIX}/health").status_code == 200


def test_success_before_the_block_resets_the_count(make_client: MakeClient) -> None:
    client = make_client()
    fail(client, 9)
    assert log_in(client, GOOD) == 204
    fail(client, 9)
    assert log_in(client, GOOD) == 204


def test_production_counts_by_cf_connecting_ip(make_client: MakeClient) -> None:
    client = make_client("production")
    fail(client, 10, from_ip("9.9.9.9"))
    assert log_in(client, GOOD, from_ip("9.9.9.9")) == 429
    # Otra IP tiene su propio contador.
    assert log_in(client, GOOD, from_ip("8.8.8.8")) == 204


@pytest.mark.parametrize(
    "name",
    ["X-Forwarded-For", "X-Vercel-Forwarded-For", "X-Real-IP", "Forwarded"],
)
def test_s002_cl_46_other_ip_headers_do_not_escape(
    make_client: MakeClient, name: str
) -> None:
    """Quien llame directo a Render podría inventarlas (plan 002 §5.2)."""
    client = make_client("production")
    for n in range(10):
        fail(client, 1, from_ip("9.9.9.9", **{name: f"8.8.8.{n}"}))
    assert log_in(client, GOOD, from_ip("9.9.9.9", **{name: "7.7.7.7"})) == 429


def test_s002_cl_55_unidentified_requests_share_one_counter(
    make_client: MakeClient,
) -> None:
    """Sin cabecera, repetida o inválida: quien la dañe no gana intentos."""
    client = make_client("production")
    fail(client, 4)
    fail(client, 3, [("CF-Connecting-IP", "9.9.9.9"), ("CF-Connecting-IP", "8.8.8.8")])
    fail(client, 3, from_ip("no-soy-ip"))
    assert log_in(client, GOOD) == 429
    assert log_in(client, GOOD, {"X-Forwarded-For": "7.7.7.7"}) == 429
    assert log_in(client, GOOD, from_ip("otra-cosa")) == 429
    # Una conexión bien identificada no queda bloqueada.
    assert log_in(client, GOOD, from_ip("9.9.9.9")) == 204


def test_local_ignores_the_ip_headers(make_client: MakeClient) -> None:
    client = make_client("local")
    fail(client, 10, from_ip("9.9.9.9"))
    assert log_in(client, GOOD, from_ip("8.8.8.8")) == 429  # misma conexión


def test_s002_cl_56_thirty_failures_among_connections_block_everyone(
    make_client: MakeClient,
) -> None:
    """Vercel llama desde varias direcciones: ninguna llega a 10 (V-9)."""
    client = make_client("production")
    assert log_in(client, GOOD, from_ip("9.9.9.9")) == 204  # una sesión abierta
    for n in range(30):
        fail(client, 1, from_ip(f"1.0.0.{n % 6}"))
    response = client.post(SESSION, json=GOOD, headers=from_ip("8.8.8.8"))
    assert response.status_code == 429
    assert response.json()["error"]["type"] == "too_many_requests"
    assert 899 <= int(response.headers["Retry-After"]) <= 900
    assert client.get(BALANCES).status_code == 200
