"""Ayudas para las pruebas que arman su propia app."""

import statistics
import time
import uuid
from collections.abc import Callable
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from finanzas.api import deps

TEST_PASSWORD = "clave-de-prueba-12"  # sintética

# Nadie escucha ahí: si una prueba consultara la base, fallaría.
_NO_DATABASE = create_engine("postgresql+psycopg://nadie@127.0.0.1:1/nada")


def without_database(app: FastAPI) -> FastAPI:
    """Para probar la entrada de la API sin PostgreSQL ni usuario inicial."""
    app.dependency_overrides[deps.get_session] = lambda: Session(_NO_DATABASE)
    app.dependency_overrides[deps.get_owner_id] = lambda: uuid.UUID(int=0)
    return app


def signed_in(app: FastAPI) -> FastAPI:
    """Deja pasar como si hubiera sesión: para probar lo que viene después."""
    app.dependency_overrides[deps.require_session] = lambda: None
    return app


def log_in(client: TestClient) -> None:
    """Abre una sesión del dueño actual y guarda su cookie en el cliente."""
    response = client.post("/api/v1/session", json={"password": TEST_PASSWORD})
    assert response.status_code == 204, response.text


def p95_ms(action: Callable[[], Any], samples: int = 100) -> float:
    """Milisegundos que no supera el 95 % de las repeticiones (RNF-3)."""
    durations = []
    for _ in range(samples):
        start = time.perf_counter()
        action()
        durations.append((time.perf_counter() - start) * 1000)
    return statistics.quantiles(durations, n=100)[94]
