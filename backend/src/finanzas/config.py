"""Configuración de la app, leída de variables de entorno o del .env (plan §5.6)."""

from pathlib import Path
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit

from pydantic import SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

from finanzas.domain.session_token import signing_key

# backend/src/finanzas/config.py → raíz del repositorio (donde vive .env).
REPO_ROOT_ENV_FILE = Path(__file__).resolve().parents[3] / ".env"

MIN_PASSWORD_LENGTH = 12
# En internet la contraseña es la defensa principal (plan 002 §5.2, CL-47).
MIN_PRODUCTION_PASSWORD_LENGTH = 16
MIN_SESSION_SECRET_LENGTH = 32


_ENV_CONFIG = SettingsConfigDict(
    env_file=REPO_ROOT_ENV_FILE,
    env_file_encoding="utf-8",
    extra="ignore",
    # Los errores de arranque acaban en logs: sin valores (clave, URL de la BD).
    hide_input_in_errors=True,
)


class DatabaseSettings(BaseSettings):
    """Solo la conexión a la BD: lo único que necesitan las migraciones."""

    model_config = _ENV_CONFIG

    database_url: str
    # Neon recomienda conexión directa para migrar y con pooler para la app
    # (plan 002 §5.4). Opcional: si falta o está vacía, se migra con DATABASE_URL.
    migration_database_url: str | None = None

    @field_validator("migration_database_url")
    @classmethod
    def empty_migration_url_is_absent(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return value.strip()

    @property
    def migrations_url(self) -> str:
        """URL con la que corre Alembic."""
        return self.migration_database_url or self.database_url


class Settings(DatabaseSettings):
    """Si falta algo obligatorio o no cumple las reglas, la app no arranca.

    Incluye database_url (heredado): la app siembra el usuario al arrancar.
    """

    app_password: SecretStr
    # Firma la cookie junto con la contraseña (plan 002 §5.5). Opcional en local.
    session_secret: SecretStr | None = None
    app_env: Literal["local", "production"] = "production"
    # Páginas web desde las que se aceptan cambios (plan 002 §5.1). El nombre
    # viene de cuando el núcleo usaba CORS.
    # NoDecode: llega como texto separado por comas, no como JSON.
    cors_origins: Annotated[list[str], NoDecode] = []

    @property
    def session_key(self) -> bytes:
        """Clave de las cookies: cambiar cualquiera de las dos cierra las sesiones."""
        secret = self.session_secret.get_secret_value() if self.session_secret else ""
        return signing_key(secret, self.app_password.get_secret_value())

    @field_validator("session_secret")
    @classmethod
    def empty_session_secret_is_absent(
        cls, value: SecretStr | None
    ) -> SecretStr | None:
        if value is None or not value.get_secret_value().strip():
            return None
        return SecretStr(value.get_secret_value().strip())

    @field_validator("cors_origins", mode="before")
    @classmethod
    def split_cors_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value

    @field_validator("cors_origins")
    @classmethod
    def cors_origins_must_be_exact(cls, origins: list[str]) -> list[str]:
        for origin in origins:
            if not _is_exact_origin(origin):
                raise ValueError(
                    "CORS_ORIGINS: cada origen debe ser esquema://host[:puerto], "
                    "sin barra final, ruta ni comodín *."
                )
        return origins

    @model_validator(mode="after")
    def production_rules(self) -> Self:
        if self.app_env == "production":
            password = self.app_password.get_secret_value()
            if len(password) < MIN_PRODUCTION_PASSWORD_LENGTH:
                raise ValueError(
                    "APP_PASSWORD debe tener al menos "
                    f"{MIN_PRODUCTION_PASSWORD_LENGTH} caracteres en producción."
                )
            if self.session_secret is None:
                raise ValueError(
                    "Falta SESSION_SECRET: en producción es obligatoria, porque "
                    "firma la cookie de la sesión."
                )
            if len(self.session_secret.get_secret_value()) < MIN_SESSION_SECRET_LENGTH:
                raise ValueError(
                    "SESSION_SECRET debe tener al menos "
                    f"{MIN_SESSION_SECRET_LENGTH} caracteres en producción."
                )
            if not self.cors_origins:
                raise ValueError("CORS_ORIGINS no puede estar vacío en producción.")
            for origin in self.cors_origins:
                parts = urlsplit(origin)
                if parts.scheme != "https" or parts.hostname == "localhost":
                    raise ValueError(
                        "CORS_ORIGINS en producción solo admite orígenes https "
                        "que no sean localhost."
                    )
        return self

    @field_validator("app_password")
    @classmethod
    def password_must_be_valid(cls, value: SecretStr) -> SecretStr:
        password = value.get_secret_value()
        if len(password) < MIN_PASSWORD_LENGTH:
            raise ValueError(
                f"APP_PASSWORD debe tener al menos {MIN_PASSWORD_LENGTH} caracteres."
            )
        # Se escribe igual en cualquier teclado: ASCII imprimible, sin espacios (! … ~).
        if not all("!" <= char <= "~" for char in password):
            raise ValueError(
                "APP_PASSWORD solo puede tener caracteres ASCII imprimibles, "
                "sin ñ, tildes ni espacios."
            )
        return value


def _is_exact_origin(origin: str) -> bool:
    """`esquema://host[:puerto]` y nada más: sin ruta, consulta, usuario ni `*`."""
    if "*" in origin:
        return False
    try:
        parts = urlsplit(origin)
        parts.port  # noqa: B018 — lanza ValueError si el puerto no es un número
    except ValueError:
        return False
    return (
        parts.scheme in ("http", "https")
        and bool(parts.hostname)
        and "@" not in parts.netloc
        and origin == f"{parts.scheme}://{parts.netloc}"
    )
