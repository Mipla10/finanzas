"""La cookie de sesión: nombre y atributos según el entorno (plan 002 §5.5)."""

from fastapi import Request, Response

from finanzas.domain.session_token import SESSION_LIFETIME

LOCAL_COOKIE = "finanzas_session"
# «__Host-» obliga al navegador a exigir Secure y Path=/, sin otros dominios.
PRODUCTION_COOKIE = "__Host-finanzas_session"


def cookie_name(app_env: str) -> str:
    return LOCAL_COOKIE if app_env == "local" else PRODUCTION_COOKIE


def read_token(request: Request, app_env: str) -> str | None:
    return request.cookies.get(cookie_name(app_env))


def set_token(response: Response, app_env: str, token: str) -> None:
    _write(response, app_env, token, int(SESSION_LIFETIME.total_seconds()))


def clear_token(response: Response, app_env: str) -> None:
    _write(response, app_env, "", 0)


def _write(response: Response, app_env: str, value: str, max_age: int) -> None:
    response.set_cookie(
        cookie_name(app_env),
        value,
        max_age=max_age,
        path="/",
        httponly=True,  # el código de la página no puede leerla
        # Safari ha rechazado las cookies Secure en http://localhost.
        secure=app_env != "local",
        samesite="strict",  # nunca viaja en peticiones que nacen en otro sitio
    )
