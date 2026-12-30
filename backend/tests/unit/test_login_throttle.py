"""002 T6: lógica pura del límite de intentos (RF-27, plan 002 §5.2).

El tiempo es un número de segundos pasado como parámetro: las pruebas
avanzan el reloj sin esperar.
"""

import ast
from pathlib import Path

from finanzas.domain import login_throttle
from finanzas.domain.login_throttle import (
    BLOCK_SECONDS,
    MAX_FAILURES,
    MAX_TOTAL_FAILURES,
    WINDOW_SECONDS,
    LoginThrottle,
)

IP = "9.9.9.9"
OTHER_IP = "8.8.8.8"


def fail_times(throttle: LoginThrottle, times: int, now: float = 0.0) -> None:
    for _ in range(times):
        throttle.register_failure(IP, now)


def test_constants_match_the_plan() -> None:
    assert (MAX_FAILURES, WINDOW_SECONDS, BLOCK_SECONDS) == (10, 900, 900)
    assert MAX_TOTAL_FAILURES == 30


def test_nine_failures_do_not_block_and_the_tenth_does() -> None:
    throttle = LoginThrottle()
    fail_times(throttle, 9)
    assert not throttle.is_blocked(IP, 0.0)
    throttle.register_failure(IP, 0.0)
    assert throttle.is_blocked(IP, 0.0)


def test_block_is_per_ip() -> None:
    throttle = LoginThrottle()
    fail_times(throttle, 10)
    assert not throttle.is_blocked(OTHER_IP, 0.0)


def test_success_resets_the_count() -> None:
    throttle = LoginThrottle()
    fail_times(throttle, 9)
    throttle.register_success(IP, 1.0)
    fail_times(throttle, 9, now=2.0)
    assert not throttle.is_blocked(IP, 2.0)


def test_success_during_a_block_does_not_lift_it() -> None:
    throttle = LoginThrottle()
    fail_times(throttle, 10)
    throttle.register_success(IP, 10.0)
    assert throttle.is_blocked(IP, 10.0)


def test_failures_during_a_block_do_not_extend_it() -> None:
    throttle = LoginThrottle()
    fail_times(throttle, 10)
    fail_times(throttle, 20, now=800.0)
    assert throttle.is_blocked(IP, 899.9)
    assert not throttle.is_blocked(IP, 900.0)
    # Y tras el bloqueo, el conteo empieza de cero: 1 fallo no vuelve a bloquear.
    throttle.register_failure(IP, 900.0)
    assert not throttle.is_blocked(IP, 900.0)


def test_block_lifts_after_900_seconds() -> None:
    throttle = LoginThrottle()
    fail_times(throttle, 10, now=100.0)
    assert throttle.is_blocked(IP, 999.9)
    assert not throttle.is_blocked(IP, 1000.0)


def test_retry_after_is_the_remaining_seconds_rounded_up() -> None:
    throttle = LoginThrottle()
    fail_times(throttle, 10)
    assert throttle.retry_after(IP, 0.0) == 900
    assert throttle.retry_after(IP, 0.5) == 900
    assert throttle.retry_after(IP, 899.1) == 1
    assert throttle.retry_after(IP, 900.0) == 0
    assert throttle.retry_after(OTHER_IP, 0.0) == 0


def test_failures_older_than_the_window_do_not_count() -> None:
    throttle = LoginThrottle()
    fail_times(throttle, 9, now=0.0)
    throttle.register_failure(IP, 900.0)  # los 9 de t=0 ya salieron de la ventana
    assert not throttle.is_blocked(IP, 900.0)
    fail_times(throttle, 8, now=1000.0)
    assert not throttle.is_blocked(IP, 1000.0)  # 9 dentro de la ventana
    throttle.register_failure(IP, 1000.0)
    assert throttle.is_blocked(IP, 1000.0)  # 10 dentro de la ventana


def test_cleanup_forgets_ips_without_recent_failures_or_block() -> None:
    throttle = LoginThrottle()
    throttle.register_failure(OTHER_IP, 0.0)
    fail_times(throttle, 10, now=0.0)
    assert throttle.tracked_ips() == 2
    throttle.register_failure("7.7.7.7", 901.0)  # la limpieza corre en cada llamada
    assert throttle.tracked_ips() == 1


def test_cleanup_respects_max_ips_dropping_the_oldest() -> None:
    throttle = LoginThrottle(max_ips=3)
    for second, ip in enumerate(["1.0.0.1", "1.0.0.2", "1.0.0.3", "1.0.0.4"]):
        throttle.register_failure(ip, float(second))
    assert throttle.tracked_ips() == 3
    # Se olvidó la más antigua (su fallo de t=0 ya no cuenta): con 9 fallos
    # más llega a 9, no a 10, y no se bloquea.
    for _ in range(9):
        throttle.register_failure("1.0.0.1", 5.0)
    assert not throttle.is_blocked("1.0.0.1", 5.0)


def fail_from_many(throttle: LoginThrottle, times: int, now: float = 0.0) -> None:
    """Fallos repartidos entre 6 IP: con 30, ninguna pasa de 5."""
    for n in range(times):
        throttle.register_failure(f"1.0.0.{n % 6}", now)


def test_thirty_failures_among_all_ips_block_everyone() -> None:
    throttle = LoginThrottle()
    fail_from_many(throttle, 29)
    assert not throttle.is_blocked("1.0.0.0", 0.0)
    assert not throttle.is_blocked(IP, 0.0)
    throttle.register_failure("1.0.0.5", 0.0)
    assert throttle.is_blocked("1.0.0.0", 0.0)
    assert throttle.is_blocked(IP, 0.0)  # nunca falló
    assert throttle.retry_after(IP, 0.5) == 900


def test_the_general_block_lifts_after_900_seconds() -> None:
    throttle = LoginThrottle()
    fail_from_many(throttle, 30, now=100.0)
    fail_from_many(throttle, 30, now=800.0)  # dentro del bloqueo: no lo alargan
    assert throttle.is_blocked(IP, 999.9)
    assert not throttle.is_blocked(IP, 1000.0)
    # El conteo vuelve a empezar de cero.
    fail_from_many(throttle, 29, now=1000.0)
    assert not throttle.is_blocked(IP, 1000.0)


def test_old_failures_leave_the_general_count() -> None:
    throttle = LoginThrottle()
    fail_from_many(throttle, 29, now=0.0)
    fail_from_many(throttle, 29, now=900.0)
    assert not throttle.is_blocked(IP, 900.0)


def test_success_does_not_reset_the_general_count() -> None:
    throttle = LoginThrottle()
    fail_from_many(throttle, 29)
    for n in range(6):
        throttle.register_success(f"1.0.0.{n}", 1.0)
    throttle.register_failure(IP, 2.0)
    assert throttle.is_blocked(OTHER_IP, 2.0)


def test_one_blocked_ip_cannot_fill_the_general_count() -> None:
    throttle = LoginThrottle()
    fail_times(throttle, 100)
    assert throttle.is_blocked(IP, 0.0)
    assert not throttle.is_blocked(OTHER_IP, 0.0)


def test_retry_after_is_the_longest_of_both_blocks() -> None:
    throttle = LoginThrottle()
    fail_times(throttle, 10, now=0.0)
    fail_from_many(throttle, 20, now=300.0)
    assert throttle.retry_after(IP, 300.0) == 900  # el general, no los 600 de la IP


def test_default_max_ips_is_ten_thousand() -> None:
    assert LoginThrottle().max_ips == 10_000


def test_module_is_pure_python() -> None:
    """Capa de dominio: sin FastAPI, Starlette, SQLAlchemy ni nada de red."""
    tree = ast.parse(Path(login_throttle.__file__).read_text(encoding="utf-8"))
    imported: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imported.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            imported.add(node.module.split(".")[0])
    forbidden = {"fastapi", "starlette", "sqlalchemy", "socket", "http", "requests"}
    assert imported.isdisjoint(forbidden), imported & forbidden
