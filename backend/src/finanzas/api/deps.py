"""Dependencias compartidas de la API (plan §1.2)."""

import uuid
from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import APIKeyCookie
from sqlalchemy.orm import Session

from finanzas.api.session_cookie import LOCAL_COOKIE, read_token
from finanzas.config import Settings
from finanzas.domain.dates import Clock, SystemClock
from finanzas.domain.messages import render
from finanzas.domain.session_token import is_authentic
from finanzas.services.sessions import is_open

# Solo para /docs, que existe en local: marca las rutas que piden sesión.
# La cookie de verdad, con su nombre según el entorno, la lee `read_token`.
_cookie = APIKeyCookie(
    name=LOCAL_COOKIE,
    auto_error=False,  # los errores los damos nosotros, en español
    description="La pone POST /session. Úsalo primero y prueba el resto aquí.",
)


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


def require_session(
    request: Request,
    session: SessionDep,
    owner_id: OwnerDep,
    clock: ClockDep,
    _documented: Annotated[str | None, Depends(_cookie)],
) -> None:
    """Exige una sesión abierta (plan 002 §5.5).

    La firma se revisa antes que nada: una cookie inventada no llega a la base.
    """
    settings: Settings = request.app.state.settings
    token = read_token(request, settings.app_env)
    password = settings.app_password.get_secret_value()
    if (
        token is None
        or not is_authentic(token, password)
        or not is_open(session, owner_id, clock, token)
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail=render("unauthorized")
        )
