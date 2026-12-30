"""002 T73: IP del cliente desde CF-Connecting-IP (RF-27, plan 002 §5.2, R-1)."""

import pytest
from starlette.requests import Request

from finanzas.api.client_ip import client_ip

CONNECTION_IP = "10.0.0.7"  # la del proxy, vista desde el núcleo
SHARED = "unknown"  # el contador de todo lo que no se puede identificar


def make_request(*connecting_ip: str, forwarded_for: str | None = None) -> Request:
    headers = [(b"cf-connecting-ip", value.encode()) for value in connecting_ip]
    if forwarded_for is not None:
        headers.append((b"x-forwarded-for", forwarded_for.encode()))
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/",
            "headers": headers,
            "client": (CONNECTION_IP, 50000),
        }
    )


@pytest.mark.parametrize("ip", ["9.9.9.9", "2001:db8::1"])
def test_production_uses_cf_connecting_ip(ip: str) -> None:
    assert client_ip(make_request(ip), "production") == ip


def test_s002_cl_46_x_forwarded_for_is_ignored() -> None:
    """CL-46: ni las entradas inventadas ni la última cambian la IP."""
    request = make_request("9.9.9.9", forwarded_for="6.6.6.6, 10.0.0.9")
    assert client_ip(request, "production") == "9.9.9.9"


@pytest.mark.parametrize(
    "values",
    [
        (),
        ("9.9.9.9", "8.8.8.8"),
        ("9.9.9.9", "9.9.9.9"),
        ("9.9.9.9, 8.8.8.8",),
        ("no-soy-ip",),
        ("",),
    ],
)
def test_s002_cl_55_without_one_valid_ip_all_share_a_key(
    values: tuple[str, ...],
) -> None:
    """CL-55: no se recurre a X-Forwarded-For ni a la IP del proxy, que cambia."""
    request = make_request(*values, forwarded_for="7.7.7.7")
    assert client_ip(request, "production") == SHARED


def test_local_ignores_the_headers() -> None:
    request = make_request("9.9.9.9", forwarded_for="1.1.1.1")
    assert client_ip(request, "local") == CONNECTION_IP


def test_without_connection_info_gives_a_fixed_key() -> None:
    request = Request({"type": "http", "method": "GET", "path": "/", "headers": []})
    assert client_ip(request, "local") == "unknown"
