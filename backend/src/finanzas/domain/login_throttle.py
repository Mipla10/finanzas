"""Límite de intentos de contraseña por IP (RF-27, plan 002 §5.2).

Python puro: `now` son segundos de un reloj monótono que se pasan como
parámetro, así las pruebas avanzan el tiempo sin esperar. El estado vive en
memoria; si el núcleo se reinicia, los contadores vuelven a cero (aceptado).
"""

import math
import threading
from dataclasses import dataclass, field

MAX_FAILURES = 10
WINDOW_SECONDS = 900  # 15 min: ventana en la que cuentan los fallos
BLOCK_SECONDS = 900  # 15 min de bloqueo
MAX_IPS = 10_000  # tope de memoria


@dataclass
class _IpState:
    failures: list[float] = field(default_factory=list)
    blocked_until: float | None = None


class LoginThrottle:
    """Tras MAX_FAILURES fallos en la ventana, bloquea la IP BLOCK_SECONDS.

    Un `threading.Lock` lo protege: FastAPI corre las dependencias síncronas
    en varios hilos.
    """

    def __init__(self, max_ips: int = MAX_IPS) -> None:
        self.max_ips = max_ips
        self._states: dict[str, _IpState] = {}  # orden = última actividad
        self._lock = threading.Lock()

    def is_blocked(self, ip: str, now: float) -> bool:
        with self._lock:
            return self._is_blocked(ip, now)

    def retry_after(self, ip: str, now: float) -> int:
        """Segundos que faltan del bloqueo, redondeados hacia arriba (0 si no hay)."""
        with self._lock:
            state = self._states.get(ip)
            if state is None or state.blocked_until is None:
                return 0
            return max(0, math.ceil(state.blocked_until - now))

    def register_failure(self, ip: str, now: float) -> None:
        with self._lock:
            self._cleanup(now)
            if self._is_blocked(ip, now):
                return  # el bloqueo no se alarga
            state = self._states.pop(ip, None) or _IpState()
            state.blocked_until = None
            state.failures = [t for t in state.failures if now - t < WINDOW_SECONDS]
            state.failures.append(now)
            if len(state.failures) >= MAX_FAILURES:
                state.blocked_until = now + BLOCK_SECONDS
                state.failures = []
            self._states[ip] = state  # al final: es la más reciente
            self._enforce_max_ips()

    def register_success(self, ip: str, now: float) -> None:
        with self._lock:
            self._cleanup(now)
            if not self._is_blocked(ip, now):
                self._states.pop(ip, None)  # un acierto reinicia el conteo

    def tracked_ips(self) -> int:
        with self._lock:
            return len(self._states)

    def _is_blocked(self, ip: str, now: float) -> bool:
        state = self._states.get(ip)
        return (
            state is not None
            and state.blocked_until is not None
            and now < state.blocked_until
        )

    def _cleanup(self, now: float) -> None:
        """Olvida las IP sin fallos recientes ni bloqueo vigente."""
        stale = [
            ip
            for ip, state in self._states.items()
            if not self._is_blocked(ip, now)
            and not any(now - t < WINDOW_SECONDS for t in state.failures)
        ]
        for ip in stale:
            del self._states[ip]

    def _enforce_max_ips(self) -> None:
        while len(self._states) > self.max_ips:
            del self._states[next(iter(self._states))]  # la más antigua
