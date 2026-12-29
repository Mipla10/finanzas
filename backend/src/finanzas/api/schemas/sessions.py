"""Esquema para iniciar sesión (plan 002 §5.5)."""

from pydantic import SecretStr

from finanzas.api.schemas.common import RequestModel


class LoginRequest(RequestModel):
    password: SecretStr  # si algo la imprime, salen asteriscos
