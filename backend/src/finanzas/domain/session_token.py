"""Token de sesión: lo que viaja en la cookie (RNF-5, plan 002 §5.5).

Python puro. El token es `azar.firma`. La firma usa APP_PASSWORD como clave:
una cookie inventada se reconoce sin consultar la base, y cambiar la contraseña
invalida todas las sesiones.
"""

import base64
import hashlib
import hmac
import secrets
from datetime import timedelta

SESSION_LIFETIME = timedelta(days=30)  # no se renueva con el uso (RF-1)
_RANDOM_BYTES = 32


def new_token(password: str) -> str:
    random_part = _encode(secrets.token_bytes(_RANDOM_BYTES))
    return f"{random_part}.{_signature(random_part, password)}"


def is_authentic(token: str, password: str) -> bool:
    """¿Lo firmamos nosotros con esta contraseña? No dice si la sesión sigue abierta."""
    random_part, _, signature = token.partition(".")
    expected = _signature(random_part, password)
    # Tiempo constante: no revela cuántos caracteres de la firma acertaron.
    return hmac.compare_digest(signature.encode(), expected.encode())


def token_hash(token: str) -> str:
    """La huella que se guarda en la base: con ella no se puede rehacer el token."""
    return hashlib.sha256(token.encode()).hexdigest()


def _signature(random_part: str, password: str) -> str:
    return _encode(
        hmac.new(password.encode(), random_part.encode(), hashlib.sha256).digest()
    )


def _encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")
