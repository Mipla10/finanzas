"""Iniciar y cerrar sesión (RF-1, RF-2, plan 002 §5.5)."""

import hmac
import time

from fastapi import APIRouter, HTTPException, Request, Response, status

from finanzas.api.client_ip import client_ip
from finanzas.api.deps import ClockDep, OwnerDep, SessionDep
from finanzas.api.schemas.errors import error_responses
from finanzas.api.schemas.sessions import LoginRequest
from finanzas.api.session_cookie import clear_token, read_token, set_token
from finanzas.config import Settings
from finanzas.domain.login_throttle import LoginThrottle
from finanzas.domain.messages import render
from finanzas.services import sessions as service

login_router = APIRouter(tags=["sesión"])  # público: es la puerta de entrada
router = APIRouter(tags=["sesión"])


def _check_password(request: Request, given: str) -> None:
    """Compara con APP_PASSWORD; si no coincide, `401` y cuenta un fallo (RF-27).

    Tras 10 fallos desde una conexión la bloquea 15 min, y tras 30 entre todas
    las bloquea a todas, incluso con la contraseña correcta (plan 002 §5.2,
    CL-45, CL-56).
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
        )
    throttle.register_success(ip, now)


@login_router.post(
    "/session",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Iniciar sesión",
    response_description="Sesión abierta; la cookie va en la respuesta.",
    responses=error_responses(401, 403, 422, 429),
)
def log_in(
    body: LoginRequest,
    request: Request,
    session: SessionDep,
    owner_id: OwnerDep,
    clock: ClockDep,
) -> Response:
    """Con la contraseña de la app, abre una sesión de 30 días en este navegador
    (RF-1). Tras 10 fallos en 15 minutos desde una conexión, o 30 entre todas,
    bloquea otros 15 (RF-27).
    """
    _check_password(request, body.password.get_secret_value())
    settings: Settings = request.app.state.settings
    token = service.open_session(
        session, owner_id, clock, settings.app_password.get_secret_value()
    )
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    set_token(response, settings.app_env, token)
    return response


@router.delete(
    "/session",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Cerrar esta sesión",
    response_description="Sesión cerrada.",
)
def close_session(
    request: Request, session: SessionDep, owner_id: OwnerDep
) -> Response:
    """Cierra solo la sesión de este navegador; su cookie deja de servir (RF-2)."""
    app_env = request.app.state.settings.app_env
    service.close_session(session, owner_id, read_token(request, app_env) or "")
    return _signed_out(app_env)


@router.delete(
    "/sessions",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Cerrar todas las sesiones",
    response_description="Todas las sesiones cerradas.",
)
def close_all_sessions(
    request: Request, session: SessionDep, owner_id: OwnerDep
) -> Response:
    """Cierra todas mis sesiones, incluida esta (RF-2)."""
    service.close_all_sessions(session, owner_id)
    return _signed_out(request.app.state.settings.app_env)


def _signed_out(app_env: str) -> Response:
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    clear_token(response, app_env)
    return response
