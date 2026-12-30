"""Token de sesión: lo que viaja en la cookie (RNF-5, plan 002 §5.5).

Python puro. El token es `azar.firma`. Una cookie inventada se reconoce por la
firma, sin consultar la base. La clave sale de SESSION_SECRET y de APP_PASSWORD:
cambiar cualquiera invalida todas las sesiones, y sin la primera una cookie
robada no sirve para probar contraseñas (R-16).
"""

import base64
import hashlib
import hmac
import secrets
from datetime import timedelta

SESSION_LIFETIME = timedelta(days=30)  # no se renueva con el uso (RF-1)
_RANDOM_BYTES = 32


def signing_key(secret: str, password: str) -> bytes:
    """La clave con la que se firman las cookies."""
    return hmac.new(secret.encode(), password.encode(), hashlib.sha256).digest()


def new_token(key: bytes) -> str:
    random_part = _encode(secrets.token_bytes(_RANDOM_BYTES))
    return f"{random_part}.{_signature(random_part, key)}"


def is_authentic(token: str, key: bytes) -> bool:
    """¿Lo firmamos nosotros con esta clave? No dice si la sesión sigue abierta."""
    random_part, _, signature = token.partition(".")
    expected = _signature(random_part, key)
    # Tiempo constante: no revela cuántos caracteres de la firma acertaron.
    return hmac.compare_digest(signature.encode(), expected.encode())


def token_hash(token: str) -> str:
    """La huella que se guarda en la base: con ella no se puede rehacer el token."""
    return hashlib.sha256(token.encode()).hexdigest()


def _signature(random_part: str, key: bytes) -> str:
    return _encode(hmac.new(key, random_part.encode(), hashlib.sha256).digest())


def _encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")
