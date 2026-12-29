"""Iniciar y cerrar sesión (RF-1, RF-2, plan 002 §5.5)."""

from fastapi import APIRouter, Request, Response, status

from finanzas.api.deps import ClockDep, OwnerDep, SessionDep, check_password
from finanzas.api.schemas.errors import error_responses
from finanzas.api.schemas.sessions import LoginRequest
from finanzas.api.session_cookie import clear_token, read_token, set_token
from finanzas.config import Settings
from finanzas.services import sessions as service

login_router = APIRouter(tags=["sesión"])  # público: es la puerta de entrada
router = APIRouter(tags=["sesión"])


@login_router.post(
    "/session",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="Iniciar sesión",
    response_description="Sesión abierta; la cookie va en la respuesta.",
    responses=error_responses(401, 422, 429),
)
def log_in(
    body: LoginRequest,
    request: Request,
    session: SessionDep,
    owner_id: OwnerDep,
    clock: ClockDep,
) -> Response:
    """Con la contraseña de la app, abre una sesión de 30 días en este navegador
    (RF-1). Tras 10 fallos en 15 minutos desde una conexión, la bloquea otros 15
    (RF-27).
    """
    check_password(request, body.password.get_secret_value())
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
