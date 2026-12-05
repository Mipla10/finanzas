"""002 T5: IP del cliente desde X-Forwarded-For (RF-27, CL-46, plan 002 §5.2, R-1)."""

from starlette.requests import Request

from finanzas.api.client_ip import client_ip

CONNECTION_IP = "10.0.0.7"  # la del proxy, vista desde el núcleo


def make_request(*forwarded_for: str) -> Request:
    headers = [(b"x-forwarded-for", value.encode()) for value in forwarded_for]
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/",
            "headers": headers,
            "client": (CONNECTION_IP, 50000),
        }
    )


def test_production_uses_the_last_entry() -> None:
    assert client_ip(make_request("1.1.1.1, 9.9.9.9"), "production") == "9.9.9.9"


def test_repeated_headers_are_joined_and_the_last_entry_wins() -> None:
    request = make_request("1.1.1.1", "2.2.2.2, 9.9.9.9")
    assert client_ip(request, "production") == "9.9.9.9"


def test_ipv6_last_entry_is_accepted() -> None:
    request = make_request("1.1.1.1, 2001:db8::1")
    assert client_ip(request, "production") == "2001:db8::1"


def test_last_entry_that_is_not_an_ip_uses_the_connection() -> None:
    assert client_ip(make_request("9.9.9.9, no-soy-ip"), "production") == CONNECTION_IP
    assert client_ip(make_request("9.9.9.9,"), "production") == CONNECTION_IP


def test_without_header_uses_the_connection() -> None:
    assert client_ip(make_request(), "production") == CONNECTION_IP


def test_local_ignores_the_header() -> None:
    assert client_ip(make_request("1.1.1.1, 9.9.9.9"), "local") == CONNECTION_IP


def test_without_connection_info_gives_a_fixed_key() -> None:
    request = Request({"type": "http", "method": "GET", "path": "/", "headers": []})
    assert client_ip(request, "local") == "unknown"


def test_s002_cl_46_forged_left_entries_are_ignored() -> None:
    """CL-46: lo que inventa el cliente queda a la izquierda y no cambia la IP."""
    forged_a = make_request("6.6.6.6", "9.9.9.9")  # cabecera propia + la del proxy
    forged_b = make_request("7.7.7.7, 8.8.8.8, 9.9.9.9")
    assert client_ip(forged_a, "production") == "9.9.9.9"
    assert client_ip(forged_b, "production") == "9.9.9.9"
