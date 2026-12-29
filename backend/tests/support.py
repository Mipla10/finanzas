"""Ayudas para las pruebas que arman su propia app."""

import uuid

from fastapi import FastAPI
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from finanzas.api import deps

# Nadie escucha ahí: si una prueba consultara la base, fallaría.
_NO_DATABASE = create_engine("postgresql+psycopg://nadie@127.0.0.1:1/nada")


def without_database(app: FastAPI) -> FastAPI:
    """Para probar la entrada de la API sin PostgreSQL ni usuario inicial."""
    app.dependency_overrides[deps.get_session] = lambda: Session(_NO_DATABASE)
    app.dependency_overrides[deps.get_owner_id] = lambda: uuid.UUID(int=0)
    return app
