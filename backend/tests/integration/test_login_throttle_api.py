"""002 T7: bloquear la IP tras 10 fallos (RF-27, RNF-5, RNF-7, plan 002 §5.2).

Cada app nueva trae su propio contador, así que las pruebas no se estorban.
"""

from fastapi import APIRouter
from fastapi.testclient import TestClient
from support import without_database

from finanzas.config import Settings
from finanzas.domain.messages import MESSAGES
from finanzas.main import API_PREFIX, create_app

PASSWORD = "clave-de-prueba-de-16"  # sintética
PROBE = f"{API_PREFIX}/probe"
GOOD = {"Authorization": f"Bearer {PASSWORD}"}
BAD = {"Authorization": "Bearer otra-cosa-equivocada"}

probe = APIRouter()


@probe.get("/probe")
def protected_probe() -> dict[str, str]:
    return {"ok": "sí"}


def make_client(app_env: str = "local") -> TestClient:
    settings = Settings(
        _env_file=None,
        app_password=PASSWORD,
        app_env=app_env,
        cors_origins=["https://finanzas-demo.vercel.app"]
        if app_env == "production"
        else [],
    )
    return TestClient(without_database(create_app(settings, protected_routers=[probe])))


def fail(client: TestClient, times: int, headers: dict[str, str] = BAD) -> None:
    for _ in range(times):
        assert client.get(PROBE, headers=headers).status_code == 401


def test_s002_cl_34_eleventh_failure_is_blocked() -> None:
    client = make_client()
    fail(client, 10)
    response = client.get(PROBE, headers=BAD)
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


def test_s002_cl_45_correct_password_is_blocked_too() -> None:
    client = make_client()
    fail(client, 10)
    assert client.get(PROBE, headers=GOOD).status_code == 429


def test_health_stays_public_during_a_block() -> None:
    client = make_client()
    fail(client, 10)
    assert client.get(f"{API_PREFIX}/health").status_code == 200


def test_request_without_authorization_counts_as_a_failure() -> None:
    client = make_client()
    for _ in range(10):
        assert client.get(PROBE).status_code == 401
    assert client.get(PROBE, headers=GOOD).status_code == 429


def test_success_before_the_block_resets_the_count() -> None:
    client = make_client()
    fail(client, 9)
    assert client.get(PROBE, headers=GOOD).status_code == 200
    fail(client, 9)
    assert client.get(PROBE, headers=GOOD).status_code == 200


def test_production_counts_by_the_last_forwarded_entry() -> None:
    """Con producción, el conteo sigue a la última entrada de X-Forwarded-For."""
    client = make_client("production")
    fail(client, 10, {**BAD, "X-Forwarded-For": "1.1.1.1, 9.9.9.9"})
    blocked = client.get(PROBE, headers={**GOOD, "X-Forwarded-For": "9.9.9.9"})
    assert blocked.status_code == 429


def test_s002_cl_46_changing_the_left_entry_does_not_escape() -> None:
    client = make_client("production")
    fail(client, 10, {**BAD, "X-Forwarded-For": "1.1.1.1, 9.9.9.9"})
    forged = {**GOOD, "X-Forwarded-For": "2.2.2.2, 9.9.9.9"}
    assert client.get(PROBE, headers=forged).status_code == 429
    # Otra IP a la derecha tiene su propio contador.
    other = {**GOOD, "X-Forwarded-For": "1.1.1.1, 8.8.8.8"}
    assert client.get(PROBE, headers=other).status_code == 200


def test_local_ignores_x_forwarded_for() -> None:
    client = make_client("local")
    fail(client, 10, {**BAD, "X-Forwarded-For": "9.9.9.9"})
    other = {**GOOD, "X-Forwarded-For": "8.8.8.8"}  # misma conexión: bloqueada
    assert client.get(PROBE, headers=other).status_code == 429


def test_cors_preflight_does_not_count_as_a_failure() -> None:
    client = make_client("production")
    origin = "https://finanzas-demo.vercel.app"
    for _ in range(20):
        client.options(
            PROBE,
            headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
        )
    assert client.get(PROBE, headers=GOOD).status_code == 200


def test_429_to_allowed_origin_carries_cors_header() -> None:
    client = make_client("production")
    origin = "https://finanzas-demo.vercel.app"
    fail(client, 10)
    response = client.get(PROBE, headers={**GOOD, "Origin": origin})
    assert response.status_code == 429
    assert response.headers["access-control-allow-origin"] == origin
