"""Lo que se comprueba antes que nada en cada petición (plan 002 §5.1)."""

from urllib.parse import urlsplit

from fastapi import status
from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from finanzas.api.errors import NO_STORE, error_response
from finanzas.config import Settings
from finanzas.domain.messages import render

# Solo leen: el navegador no deja a otra página ver la respuesta.
_READS = {"GET", "HEAD", "OPTIONS"}
_THIS_COMPUTER = {"localhost", "127.0.0.1"}


class ApiGuard:
    """Rechaza los cambios que nacen en otra página web (RF-26) y prohíbe
    guardar en caché las respuestas de la API.

    No reemplaza la sesión: `curl` no envía Origin y pasa de aquí, pero sin
    cookie recibe un 401.
    """

    def __init__(self, app: ASGIApp, *, settings: Settings) -> None:
        self.app = app
        self.settings = settings

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            await self.app(scope, receive, send)
            return

        async def send_without_cache(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message).update(NO_STORE)
            await send(message)

        if scope["method"] not in _READS and not self._is_allowed(scope):
            rejection = error_response(
                status.HTTP_403_FORBIDDEN, "forbidden", render("origin_not_allowed")
            )
            await rejection(scope, receive, send_without_cache)
            return
        await self.app(scope, receive, send_without_cache)

    def _is_allowed(self, scope: Scope) -> bool:
        headers = Headers(scope=scope)
        allowed = set(self.settings.cors_origins)
        # En local, /docs se abre desde el propio núcleo. Se exige que sea este
        # computador: el nombre en Host lo elige quien llama.
        own = f"{scope['scheme']}://{headers.get('host', '')}"
        if self.settings.app_env == "local" and _is_this_computer(own):
            allowed.add(own)
        return all(origin in allowed for origin in headers.getlist("origin"))


def _is_this_computer(origin: str) -> bool:
    try:
        return urlsplit(origin).hostname in _THIS_COMPUTER
    except ValueError:  # un Host mal escrito, como «[»
        return False
