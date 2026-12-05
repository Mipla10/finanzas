"""IP del cliente para el límite de intentos (plan 002 §5.2, CL-46, R-1)."""

import ipaddress

from starlette.requests import Request

UNKNOWN_CLIENT = "unknown"


def client_ip(request: Request, app_env: str) -> str:
    """En producción, la última entrada de X-Forwarded-For; si no, la conexión.

    La última entrada la agrega el proxy de Render; las de la izquierda las
    puede inventar el cliente. Se unen todas las cabeceras repetidas para que
    una cabecera propia del cliente no desplace a la del proxy.
    """
    if app_env == "production":
        values = ",".join(request.headers.getlist("x-forwarded-for"))
        if values:
            last = values.split(",")[-1].strip()
            try:
                return str(ipaddress.ip_address(last))
            except ValueError:
                pass
    return request.client.host if request.client else UNKNOWN_CLIENT
