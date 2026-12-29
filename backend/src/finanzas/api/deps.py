"""Dependencias compartidas de la API (plan §1.2)."""

import hmac
import time
import uuid
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from finanzas.api.client_ip import client_ip
from finanzas.api.session_cookie import read_token
from finanzas.config import Settings
from finanzas.domain.dates import Clock, SystemClock
from finanzas.domain.login_throttle import LoginThrottle
from finanzas.domain.messages import render
from finanzas.domain.session_token import is_authentic
from finanzas.services.sessions import is_open

# auto_error=False: los errores los damos nosotros, en español.
# Además, HTTPBearer añade el botón «Authorize» en /docs.
_bearer = HTTPBearer(
    auto_error=False,
    description="Contraseña única de la app (APP_PASSWORD).",
)


def check_password(request: Request, given: str) -> None:
    """Compara con APP_PASSWORD; si no coincide, `401` y cuenta un fallo (RF-27).

    Tras 10 fallos desde una conexión, la bloquea 15 min, incluso con la
    contraseña correcta (plan 002 §5.2, CL-45).
    """
    settings: Settings = request.app.state.settings
    throttle: LoginThrottle = request.app.state.login_throttle
    ip = client_ip(request, settings.app_env)
    now = time.monotonic()
    if throttle.is_blocked(ip, now):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=render("too_many_requests"),
            headers={"Retry-After": str(throttle.retry_after(ip, now))},
        )
    expected = settings.app_password.get_secret_value().encode("utf-8")
    # Comparación en tiempo constante: no revela cuántos caracteres acertaste.
    if not hmac.compare_digest(given.encode("utf-8"), expected):
        throttle.register_failure(ip, now)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=render("unauthorized"),
            headers={"WWW-Authenticate": "Bearer"},
        )
    throttle.register_success(ip, now)


def get_owner_id(request: Request) -> uuid.UUID:
    """Dueño de los datos de la petición (plan §5.4).

    Hasta la spec 004 es el único usuario, sembrado al arrancar. Los servicios
    siempre reciben owner_id; los tests de aislamiento lo sustituyen.
    """
    owner_id: uuid.UUID = request.app.state.owner_id
    return owner_id


def get_session(request: Request) -> Iterator[Session]:
    """Una sesión de BD por petición; los servicios confirman o deshacen."""
    with Session(request.app.state.engine) as session:
        yield session


def get_clock() -> Clock:
    """El reloj real; los tests lo sustituyen por un FixedClock (plan §5.5)."""
    return SystemClock()


# Atajos para las firmas de los routers.
SessionDep = Annotated[Session, Depends(get_session)]
ClockDep = Annotated[Clock, Depends(get_clock)]
OwnerDep = Annotated[uuid.UUID, Depends(get_owner_id)]


def require_access(
    request: Request,
    session: SessionDep,
    owner_id: OwnerDep,
    clock: ClockDep,
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),  # noqa: B008
) -> None:
    """Exige una sesión abierta (plan 002 §5.5).

    Hasta la T70 también vale «Authorization: Bearer <APP_PASSWORD>».
    """
    settings: Settings = request.app.state.settings
    token = read_token(request, settings.app_env)
    password = settings.app_password.get_secret_value()
    if (
        token is not None
        and is_authentic(token, password)
        and is_open(session, owner_id, clock, token)
    ):
        return
    check_password(request, credentials.credentials if credentials else "")
