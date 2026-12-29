"""002 T4: CORS solo para la web propia (RF-26, RNF-5, CL-29, CL-40, plan 002 §5.1)."""

from typing import Annotated

from fastapi import APIRouter, Query
from fastapi.testclient import TestClient
from support import without_database

from finanzas.config import Settings
from finanzas.main import API_PREFIX, create_app

PASSWORD = "clave-de-prueba-de-16"  # sintética
ALLOWED = "https://finanzas-demo.vercel.app"  # sintético

probe = APIRouter()


@probe.get("/probe")
def protected_probe(limit: Annotated[int, Query(ge=1)] = 1) -> dict[str, int]:
    return {"limit": limit}


def make_client() -> TestClient:
    settings = Settings(
        _env_file=None,
        app_password=PASSWORD,
        app_env="production",
        cors_origins=[ALLOWED],
    )
    return TestClient(without_database(create_app(settings, protected_routers=[probe])))


def preflight(client: TestClient, origin: str) -> dict[str, str]:
    response = client.options(
        f"{API_PREFIX}/probe",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    return {"status": str(response.status_code), **response.headers}


def test_preflight_from_allowed_origin_is_accepted() -> None:
    headers = preflight(make_client(), ALLOWED)
    assert headers["status"] == "200"
    assert headers["access-control-allow-origin"] == ALLOWED
    assert "authorization" in headers["access-control-allow-headers"].lower()
    assert headers["access-control-max-age"] == "600"
    assert "access-control-allow-credentials" not in headers


def test_s002_cl_29_unknown_origin_is_not_allowed() -> None:
    headers = preflight(make_client(), "https://evil.example")
    assert "access-control-allow-origin" not in headers


def test_s002_cl_40_vercel_preview_is_not_allowed() -> None:
    headers = preflight(make_client(), "https://finanzas-git-rama-x.vercel.app")
    assert "access-control-allow-origin" not in headers


def test_get_from_allowed_origin_carries_the_header() -> None:
    response = make_client().get(
        f"{API_PREFIX}/probe",
        headers={"Origin": ALLOWED, "Authorization": f"Bearer {PASSWORD}"},
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ALLOWED


def test_401_to_allowed_origin_carries_the_header() -> None:
    """Así la web puede leer el mensaje de error del núcleo."""
    response = make_client().get(f"{API_PREFIX}/probe", headers={"Origin": ALLOWED})
    assert response.status_code == 401
    assert response.headers["access-control-allow-origin"] == ALLOWED


def test_422_to_allowed_origin_carries_the_header() -> None:
    response = make_client().get(
        f"{API_PREFIX}/probe?limit=0",
        headers={"Origin": ALLOWED, "Authorization": f"Bearer {PASSWORD}"},
    )
    assert response.status_code == 422
    assert response.headers["access-control-allow-origin"] == ALLOWED
