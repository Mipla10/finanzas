"""IP del cliente para el límite de intentos (plan 002 §5.2, CL-46, CL-55, R-1)."""

import ipaddress

from starlette.requests import Request

UNKNOWN_CLIENT = "unknown"


def client_ip(request: Request, app_env: str) -> str:
    """En producción, la IP que anota Cloudflare; si no, la de la conexión.

    Si CF-Connecting-IP falta, viene repetida o no es una IP válida, devuelve
    una clave fija: todas esas peticiones comparten un contador. No se recurre
    a X-Forwarded-For ni a la IP del proxy, porque en Render cambian.
    """
    if app_env == "production":
        values = request.headers.getlist("cf-connecting-ip")
        if len(values) != 1:
            return UNKNOWN_CLIENT
        try:
            return str(ipaddress.ip_address(values[0]))
        except ValueError:
            return UNKNOWN_CLIENT
    return request.client.host if request.client else UNKNOWN_CLIENT
