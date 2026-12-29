"""002 T70: control de origen y nada en caché (RF-26, CL-29, CL-40, plan 002 §5.1)."""

from typing import Annotated

import pytest
from fastapi import APIRouter, Query
from fastapi.testclient import TestClient
from support import signed_in, without_database

from finanzas.config import Settings
from finanzas.domain.messages import MESSAGES
from finanzas.main import API_PREFIX, create_app

PASSWORD = "clave-de-prueba-de-16"  # sintética
ALLOWED = "https://finanzas-demo.vercel.app"  # sintético
STRANGER = "https://evil.example"
PREVIEW = "https://finanzas-git-rama-x.vercel.app"
PROBE = f"{API_PREFIX}/probe"
SESSION = f"{API_PREFIX}/session"

probe = APIRouter()


@probe.get("/probe")
@probe.post("/probe")
@probe.patch("/probe")
@probe.delete("/probe")
def protected_probe(limit: Annotated[int, Query(ge=1)] = 1) -> dict[str, int]:
    return {"limit": limit}


@probe.get("/boom")
def raise_unexpected() -> None:
    raise RuntimeError("fallo de prueba")


def make_client(
    app_env: str = "production",
    *,
    has_session: bool = True,
    base_url: str = "https://nucleo.example",
) -> TestClient:
    settings = Settings(
        _env_file=None,
        app_password=PASSWORD,
        app_env=app_env,
        cors_origins=[ALLOWED],
    )
    app = without_database(create_app(settings, protected_routers=[probe]))
    if has_session:
        signed_in(app)
    return TestClient(app, base_url=base_url, raise_server_exceptions=False)


@pytest.mark.parametrize("method", ["POST", "PATCH", "DELETE"])
def test_changes_from_the_own_web_are_accepted(method: str) -> None:
    response = make_client().request(method, PROBE, headers={"Origin": ALLOWED})
    assert response.status_code == 200


@pytest.mark.parametrize("method", ["POST", "PATCH", "DELETE"])
def test_s002_cl_29_changes_from_another_page_are_403(method: str) -> None:
    """Aunque la petición traiga una sesión válida."""
    response = make_client().request(method, PROBE, headers={"Origin": STRANGER})
    assert response.status_code == 403
    assert response.json() == {
        "error": {
            "type": "forbidden",
            "field": None,
            "message": MESSAGES["origin_not_allowed"],
            "details": [],
        }
    }


def test_s002_cl_29_reads_from_another_page_come_without_the_cookie() -> None:
    client = make_client(has_session=False)
    response = client.get(PROBE, headers={"Origin": STRANGER})
    assert response.status_code == 401
    assert "access-control-allow-origin" not in response.headers


@pytest.mark.parametrize("path", [PROBE, SESSION])
def test_s002_cl_40_vercel_preview_cannot_sign_in_or_change(path: str) -> None:
    body = {"password": PASSWORD}
    response = make_client().post(path, json=body, headers={"Origin": PREVIEW})
    assert response.status_code == 403
    assert "set-cookie" not in response.headers


def test_login_from_another_page_does_not_count_as_a_failure() -> None:
    client = make_client()
    for _ in range(20):
        response = client.post(
            SESSION, json={"password": "mala"}, headers={"Origin": STRANGER}
        )
        assert response.status_code == 403
    assert client.post(SESSION, json={"password": "mala"}).status_code == 401


@pytest.mark.parametrize(
    "origin",
    [
        "null",
        "",
        ALLOWED + "/",
        ALLOWED + ".evil.example",
        ALLOWED.replace("https", "http"),
        ALLOWED + ":8443",
    ],
)
def test_only_the_exact_origin_counts(origin: str) -> None:
    response = make_client().post(PROBE, headers={"Origin": origin})
    assert response.status_code == 403


def test_two_origin_headers_do_not_hide_the_bad_one() -> None:
    headers = [("Origin", ALLOWED), ("Origin", STRANGER)]
    assert make_client().post(PROBE, headers=headers).status_code == 403


def test_a_change_without_origin_still_needs_a_session() -> None:
    """`curl` no envía Origin: lo frena la sesión."""
    assert make_client().post(PROBE).status_code == 200
    assert make_client(has_session=False).post(PROBE).status_code == 401


# --- El propio núcleo, para usar /docs ---


@pytest.mark.parametrize("own", ["http://localhost:8000", "http://127.0.0.1:8000"])
def test_own_origin_is_accepted_only_in_local(own: str) -> None:
    local = make_client("local", base_url=own)
    assert local.post(PROBE, headers={"Origin": own}).status_code == 200
    production = make_client("production", base_url=own)
    assert production.post(PROBE, headers={"Origin": own}).status_code == 403


def test_own_origin_must_really_be_this_computer() -> None:
    """Otro dominio que apunte aquí tampoco pasa, ni otro puerto local."""
    disguised = "http://evil.example:8000"
    client = make_client("local", base_url=disguised)
    assert client.post(PROBE, headers={"Origin": disguised}).status_code == 403
    client = make_client("local", base_url="http://localhost:8000")
    broken = {"Origin": "http://[", "Host": "["}
    assert client.post(PROBE, headers=broken).status_code == 403
    other_port = {"Origin": "http://localhost:9999"}
    assert client.post(PROBE, headers=other_port).status_code == 403


# --- Sin CORS ---


def test_no_page_gets_permission_to_read_answers() -> None:
    client = make_client()
    preflight = client.options(
        PROBE,
        headers={"Origin": ALLOWED, "Access-Control-Request-Method": "POST"},
    )
    answers = [preflight, client.get(PROBE, headers={"Origin": ALLOWED})]
    for response in answers:
        names = [name for name in response.headers if name.startswith("access-control")]
        assert names == []


# --- Caché ---


@pytest.mark.parametrize(
    ("path", "status"),
    [
        ("/health", 200),
        ("/probe", 200),
        ("/probe?limit=0", 422),
        ("/no-existe", 404),
        ("/boom", 500),
    ],
)
def test_no_answer_of_the_api_can_be_cached(path: str, status: int) -> None:
    response = make_client().get(f"{API_PREFIX}{path}")
    assert response.status_code == status
    assert response.headers["cache-control"] == "no-store"


def test_rejections_cannot_be_cached_either() -> None:
    forbidden = make_client().post(PROBE, headers={"Origin": STRANGER})
    unauthorized = make_client(has_session=False).get(PROBE)
    assert forbidden.headers["cache-control"] == "no-store"
    assert unauthorized.headers["cache-control"] == "no-store"
