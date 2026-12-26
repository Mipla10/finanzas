"""Deja vacía la base de las pruebas E2E: la crea si falta y repite las migraciones.

Lo ejecuta Playwright desde `backend/`, justo antes de arrancar el núcleo, que
siembra su usuario al encenderse. Borra TODO lo que haya en la base: por eso se
niega a tocar cualquiera que no sea `finanzas_e2e` en este mismo computador.
"""

import sys

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from finanzas.config import DatabaseSettings

DATABASE = "finanzas_e2e"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


def main() -> None:
    # La misma URL que usará Alembic, venga de donde venga.
    url = make_url(DatabaseSettings().migrations_url)
    if url.database != DATABASE or url.host not in LOCAL_HOSTS:
        sys.exit(f"Me niego a borrar: la base debe ser «{DATABASE}» y local.")

    server = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with server.connect() as connection:
        exists = connection.scalar(
            text("SELECT 1 FROM pg_database WHERE datname = :name"),
            {"name": DATABASE},
        )
        if not exists:
            connection.execute(text(f"CREATE DATABASE {DATABASE}"))
    server.dispose()

    config = Config("alembic.ini")
    command.downgrade(config, "base")
    command.upgrade(config, "head")


if __name__ == "__main__":
    main()
