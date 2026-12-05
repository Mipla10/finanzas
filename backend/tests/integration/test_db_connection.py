"""T2: la BD de pruebas responde. 002 T11: pool según el entorno."""

import os
import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.pool import NullPool, Pool, QueuePool

from finanzas.db.base import make_engine

# Valor por defecto = el de .env.example (credenciales solo locales, no secretas).
DEFAULT_TEST_DATABASE_URL = (
    "postgresql+psycopg://finanzas:finanzas@localhost:5432/finanzas_test"
)


def test_test_database_answers_select_1() -> None:
    url = os.environ.get("TEST_DATABASE_URL", DEFAULT_TEST_DATABASE_URL)
    engine = create_engine(url)
    try:
        with engine.connect() as conn:
            assert conn.execute(text("SELECT 1")).scalar_one() == 1
            assert conn.execute(text("SELECT current_database()")).scalar_one() == (
                "finanzas_test"
            )
    finally:
        engine.dispose()


# --- 002 T11: pool de conexiones según el entorno (plan 002 §5.4, R-2) ---


def _engine_pool_of(app_env: str, monkeypatch: pytest.MonkeyPatch) -> Pool:
    """Arranca la app (lifespan) sin sembrar usuarios y devuelve su pool."""
    from fastapi.testclient import TestClient

    from finanzas import main
    from finanzas.config import Settings

    monkeypatch.setattr(main, "ensure_initial_user", lambda *_: uuid.uuid4())
    settings = Settings(
        _env_file=None,
        app_password="clave-de-prueba-de-16",
        app_env=app_env,
        cors_origins=["https://finanzas-demo.vercel.app"]
        if app_env == "production"
        else [],
    )
    app = main.create_app(settings)
    with TestClient(app):
        pool: Pool = app.state.engine.pool
    return pool


def test_production_engine_uses_null_pool(monkeypatch: pytest.MonkeyPatch) -> None:
    """Sin conexiones guardadas: el pooler de Neon las reparte."""
    assert isinstance(_engine_pool_of("production", monkeypatch), NullPool)


def test_local_engine_uses_the_normal_pool(monkeypatch: pytest.MonkeyPatch) -> None:
    assert isinstance(_engine_pool_of("local", monkeypatch), QueuePool)


def test_make_engine_pool_choice() -> None:
    url = os.environ.get("TEST_DATABASE_URL", DEFAULT_TEST_DATABASE_URL)
    for pooled, expected in ((True, QueuePool), (False, NullPool)):
        engine = make_engine(url, pooled=pooled)
        try:
            assert isinstance(engine.pool, expected)
        finally:
            engine.dispose()
