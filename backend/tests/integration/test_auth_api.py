"""T8 y 002 T70: toda ruta de la API exige una sesión (RNF-4, plan 002 §5.5)."""

import pytest
from fastapi import APIRouter
from fastapi.testclient import TestClient
from support import without_database

from finanzas.api.routers import sessions
from finanzas.config import Settings
from finanzas.main import API_PREFIX, create_app

PASSWORD = "clave-de-prueba-de-16"  # sintética
PROBE = f"{API_PREFIX}/probe"
SESSION = f"{API_PREFIX}/session"

probe = APIRouter()


@probe.get("/probe")
def protected_probe() -> dict[str, str]:
    return {"secret": "visible solo con sesión"}


def make_client(app_env: str = "production") -> TestClient:
    settings = Settings(
        _env_file=None,
        app_password=PASSWORD,
        app_env=app_env,
        cors_origins=["https://finanzas-demo.vercel.app"],  # sintético
    )
    app = without_database(create_app(settings, protected_routers=[probe]))
    return TestClient(app)


def test_without_a_session_is_rejected_in_spanish() -> None:
    response = make_client().get(PROBE)
    assert response.status_code == 401
    assert response.json()["error"]["type"] == "unauthorized"
    assert "sesión" in response.json()["error"]["message"]
    assert "WWW-Authenticate" not in response.headers  # no hay nada que mandar ahí


@pytest.mark.parametrize("scheme", ["Bearer", "Basic"])
def test_the_password_in_a_header_no_longer_opens_anything(scheme: str) -> None:
    headers = {"Authorization": f"{scheme} {PASSWORD}"}
    assert make_client().get(PROBE, headers=headers).status_code == 401


@pytest.mark.parametrize(
    "almost",
    [PASSWORD + "x", PASSWORD[:-1], PASSWORD.upper(), " " + PASSWORD, "ñ", ""],
)
def test_almost_right_passwords_do_not_sign_in(almost: str) -> None:
    response = make_client().post(SESSION, json={"password": almost})
    assert response.status_code == 401


def test_health_stays_public_next_to_protected_routes() -> None:
    assert make_client().get(f"{API_PREFIX}/health").status_code == 200


def test_docs_stay_public_in_local() -> None:
    assert make_client("local").get("/docs").status_code == 200


def test_comparison_uses_constant_time_compare(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[tuple[bytes, bytes]] = []
    real = sessions.hmac.compare_digest

    def spy(a: bytes, b: bytes) -> bool:
        calls.append((a, b))
        return real(a, b)

    monkeypatch.setattr(sessions.hmac, "compare_digest", spy)
    make_client().post(SESSION, json={"password": "mala"})
    assert calls == [(b"mala", PASSWORD.encode())]


def test_guard_only_health_and_login_are_public() -> None:
    """Guardián: una ruta nueva bajo /api/v1 nace protegida.

    Se revisa el esquema OpenAPI (información pública y estable de FastAPI):
    cada operación protegida declara que necesita la cookie.
    """
    paths = make_client().app.openapi()["paths"]  # type: ignore[attr-defined]
    assert PROBE in paths
    unprotected = [
        f"{method.upper()} {path}"
        for path, operations in paths.items()
        if path.startswith(API_PREFIX)
        for method, operation in operations.items()
        if not operation.get("security")
    ]
    assert sorted(unprotected) == [f"GET {API_PREFIX}/health", f"POST {SESSION}"]
