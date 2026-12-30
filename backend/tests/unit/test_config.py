"""Configuración: contraseña (001 T3, RNF-4) y despliegue (002 T2, T3, T11)."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from finanzas.config import DatabaseSettings, Settings
from finanzas.domain.session_token import signing_key

VALID_PASSWORD = "clave-de-prueba-12"
# Producción exige CORS_ORIGINS https (002 T2) y 16+ caracteres (002 T3).
PRODUCTION_PASSWORD = "clave-de-prueba-de-16"  # 21 caracteres, sintética
VERCEL_ORIGIN = "https://finanzas-demo.vercel.app"
SESSION_SECRET = "secreto-de-prueba-de-32-caracter"  # 32 exactos, sintético


@pytest.fixture(autouse=True)
def clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """Cada test parte sin variables de la app (ni del .env real)."""
    monkeypatch.delenv("APP_PASSWORD", raising=False)
    monkeypatch.delenv("APP_ENV", raising=False)
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    # Producción la exige (002 T75). Los tests de esa regla la quitan.
    monkeypatch.setenv("SESSION_SECRET", SESSION_SECRET)


def load() -> Settings:
    return Settings(_env_file=None)


def test_missing_password_prevents_startup() -> None:
    with pytest.raises(ValidationError):
        load()


def test_password_shorter_than_12_chars_prevents_startup(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_PASSWORD", "corta-11chr")  # 11 caracteres
    with pytest.raises(ValidationError, match="al menos 12 caracteres"):
        load()


@pytest.mark.parametrize(
    "password",
    [
        "contraseña-de-prueba-12",  # ñ
        "clave-de-acción-12",  # tilde
        "clave de prueba 12",  # espacios
    ],
)
def test_password_must_be_printable_ascii_without_spaces(
    monkeypatch: pytest.MonkeyPatch, password: str
) -> None:
    """Viaja en una cabecera HTTP, que solo admite ASCII (RNF-4)."""
    monkeypatch.setenv("APP_PASSWORD", password)
    with pytest.raises(ValidationError, match="ASCII"):
        load()


@pytest.mark.parametrize(
    "password",
    [
        "corta-11chr",  # demasiado corta
        "contraseña-de-prueba-12",  # no ASCII
    ],
)
def test_invalid_password_is_not_shown_in_the_error(
    monkeypatch: pytest.MonkeyPatch, password: str
) -> None:
    """El error de arranque acaba en logs: nunca debe revelar la clave (RNF-4)."""
    monkeypatch.setenv("APP_PASSWORD", password)
    with pytest.raises(ValidationError) as error:
        load()
    assert password not in str(error.value)


def test_password_of_12_chars_is_accepted_and_kept_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_PASSWORD", VALID_PASSWORD)
    monkeypatch.setenv("APP_ENV", "local")
    settings = load()
    assert settings.app_password.get_secret_value() == VALID_PASSWORD
    assert VALID_PASSWORD not in repr(settings)  # nunca se imprime en logs


def test_app_env_defaults_to_production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_PASSWORD", PRODUCTION_PASSWORD)
    monkeypatch.setenv("CORS_ORIGINS", VERCEL_ORIGIN)
    assert load().app_env == "production"


@pytest.mark.parametrize("value", ["local", "production"])
def test_app_env_accepts_local_and_production(
    monkeypatch: pytest.MonkeyPatch, value: str
) -> None:
    monkeypatch.setenv("APP_PASSWORD", PRODUCTION_PASSWORD)
    monkeypatch.setenv("APP_ENV", value)
    monkeypatch.setenv("CORS_ORIGINS", VERCEL_ORIGIN)
    assert load().app_env == value


def test_app_env_rejects_other_values(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_PASSWORD", VALID_PASSWORD)
    monkeypatch.setenv("APP_ENV", "staging")
    with pytest.raises(ValidationError):
        load()


def test_missing_database_url_prevents_startup(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_PASSWORD", VALID_PASSWORD)
    monkeypatch.delenv("DATABASE_URL", raising=False)
    with pytest.raises(ValidationError, match="database_url"):
        load()


# --- 002 T2: CORS_ORIGINS (RF-26, plan 002 §5.1) ---


def test_cors_origins_comma_separated_gives_a_list(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_PASSWORD", VALID_PASSWORD)
    monkeypatch.setenv("APP_ENV", "local")
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:4173")
    assert load().cors_origins == ["http://localhost:5173", "http://localhost:4173"]


def test_cors_origins_ignores_spaces_and_empty_entries(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_PASSWORD", VALID_PASSWORD)
    monkeypatch.setenv("APP_ENV", "local")
    monkeypatch.setenv("CORS_ORIGINS", " http://localhost:5173 , ,")
    assert load().cors_origins == ["http://localhost:5173"]


def test_cors_origins_defaults_to_empty_in_local(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_PASSWORD", VALID_PASSWORD)
    monkeypatch.setenv("APP_ENV", "local")
    assert load().cors_origins == []


@pytest.mark.parametrize(
    "origin",
    [
        "http://localhost:5173/",  # barra final
        "https://finanzas-demo.vercel.app/app",  # ruta
        "*",  # comodín
        "https://*.vercel.app",  # comodín en el host
        "localhost:5173",  # sin esquema
        "ftp://localhost:5173",  # esquema que no es web
        "https://finanzas-demo.vercel.app?x=1",  # consulta
        "https://usuario@finanzas-demo.vercel.app",  # credenciales
    ],
)
def test_malformed_cors_origin_prevents_startup(
    monkeypatch: pytest.MonkeyPatch, origin: str
) -> None:
    monkeypatch.setenv("APP_PASSWORD", VALID_PASSWORD)
    monkeypatch.setenv("APP_ENV", "local")
    monkeypatch.setenv("CORS_ORIGINS", origin)
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        load()


@pytest.mark.parametrize(
    "origins",
    [
        "",  # lista vacía
        "http://finanzas-demo.vercel.app",  # sin https
        "https://localhost:5173",  # localhost
        f"{VERCEL_ORIGIN},http://localhost:5173",  # uno malo basta
    ],
)
def test_production_rejects_empty_http_or_localhost_origins(
    monkeypatch: pytest.MonkeyPatch, origins: str
) -> None:
    monkeypatch.setenv("APP_PASSWORD", PRODUCTION_PASSWORD)
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("CORS_ORIGINS", origins)
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        load()


def test_production_accepts_a_vercel_https_origin(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_PASSWORD", PRODUCTION_PASSWORD)
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("CORS_ORIGINS", VERCEL_ORIGIN)
    assert load().cors_origins == [VERCEL_ORIGIN]


# --- 002 T3: contraseña de 16+ caracteres en producción (RF-27, plan 002 §5.2) ---


def test_s002_cl_47_short_password_in_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """CL-47: en producción, 15 caracteres no arranca y 16 sí."""
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("CORS_ORIGINS", VERCEL_ORIGIN)
    monkeypatch.setenv("APP_PASSWORD", "clave-prueba-15")  # 15 caracteres
    with pytest.raises(ValidationError, match="16 caracteres"):
        load()
    monkeypatch.setenv("APP_PASSWORD", "clave-prueba-016")  # 16 caracteres
    assert load().app_password.get_secret_value() == "clave-prueba-016"


def test_password_of_12_chars_still_starts_in_local(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_ENV", "local")
    monkeypatch.setenv("APP_PASSWORD", VALID_PASSWORD)  # 18 caracteres
    assert load().app_env == "local"
    monkeypatch.setenv("APP_PASSWORD", "clave-12chr!")  # exactamente 12
    assert load().app_env == "local"


def test_short_production_password_is_not_shown_in_the_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("CORS_ORIGINS", VERCEL_ORIGIN)
    monkeypatch.setenv("APP_PASSWORD", "clave-prueba-15")
    with pytest.raises(ValidationError) as error:
        load()
    assert "clave-prueba-15" not in str(error.value)


def test_origin_with_non_numeric_port_prevents_startup(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_PASSWORD", VALID_PASSWORD)
    monkeypatch.setenv("APP_ENV", "local")
    monkeypatch.setenv("CORS_ORIGINS", "http://localhost:puerto")
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        load()


# --- 002 T11: conexión para migrar (plan 002 §5.4) ---

APP_URL = "postgresql+psycopg://demo:demo@pooler.example:5432/demo"
DIRECT_URL = "postgresql+psycopg://demo:demo@direct.example:5432/demo"


def test_migration_url_is_optional_and_falls_back_to_database_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DATABASE_URL", APP_URL)
    monkeypatch.delenv("MIGRATION_DATABASE_URL", raising=False)
    settings = DatabaseSettings(_env_file=None)
    assert settings.migration_database_url is None
    assert settings.migrations_url == APP_URL


@pytest.mark.parametrize("empty", ["", "   "])
def test_empty_migration_url_falls_back_to_database_url(
    monkeypatch: pytest.MonkeyPatch, empty: str
) -> None:
    """.env.example la trae vacía: vacía = no definida."""
    monkeypatch.setenv("DATABASE_URL", APP_URL)
    monkeypatch.setenv("MIGRATION_DATABASE_URL", empty)
    assert DatabaseSettings(_env_file=None).migrations_url == APP_URL


def test_migration_url_wins_when_present(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", APP_URL)
    monkeypatch.setenv("MIGRATION_DATABASE_URL", DIRECT_URL)
    assert DatabaseSettings(_env_file=None).migrations_url == DIRECT_URL


def test_alembic_uses_the_migrations_url() -> None:
    env_py = Path(__file__).resolve().parents[2] / "alembic" / "env.py"
    assert "DatabaseSettings().migrations_url" in env_py.read_text(encoding="utf-8")


# --- 002 T75: clave que firma la cookie (RNF-5, plan 002 §5.5) ---


@pytest.fixture
def production(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("APP_PASSWORD", PRODUCTION_PASSWORD)
    monkeypatch.setenv("CORS_ORIGINS", VERCEL_ORIGIN)


@pytest.mark.usefixtures("production")
@pytest.mark.parametrize("value", [None, "", "   "])
def test_s002_cl_57_production_needs_a_session_secret(
    monkeypatch: pytest.MonkeyPatch, value: str | None
) -> None:
    """CL-57: no arranca y dice qué variable falta."""
    if value is None:
        monkeypatch.delenv("SESSION_SECRET")
    else:
        monkeypatch.setenv("SESSION_SECRET", value)
    with pytest.raises(ValidationError, match="Falta SESSION_SECRET"):
        load()


@pytest.mark.usefixtures("production")
def test_short_session_secret_prevents_startup_without_showing_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    short = SESSION_SECRET[:-1]  # 31 caracteres
    monkeypatch.setenv("SESSION_SECRET", short)
    with pytest.raises(ValidationError, match="SESSION_SECRET.*32") as error:
        load()
    assert short not in str(error.value)


@pytest.mark.usefixtures("production")
def test_session_secret_of_32_chars_is_accepted_and_kept_secret() -> None:
    settings = load()
    assert SESSION_SECRET not in repr(settings)
    assert settings.session_key == signing_key(SESSION_SECRET, PRODUCTION_PASSWORD)


def test_session_secret_is_optional_in_local(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_ENV", "local")
    monkeypatch.setenv("APP_PASSWORD", VALID_PASSWORD)
    monkeypatch.delenv("SESSION_SECRET")
    assert load().session_key == signing_key("", VALID_PASSWORD)
