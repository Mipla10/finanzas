"""Límite de intentos de contraseña, por IP y general (RF-27, plan 002 §5.2).

Python puro: `now` son segundos de un reloj monótono que se pasan como
parámetro, así las pruebas avanzan el tiempo sin esperar. El estado vive en
memoria; si el núcleo se reinicia, los contadores vuelven a cero (aceptado).
"""

import math
import threading
from dataclasses import dataclass, field

MAX_FAILURES = 10  # por IP
MAX_TOTAL_FAILURES = 30  # entre todas las IP
WINDOW_SECONDS = 900  # 15 min: ventana en la que cuentan los fallos
BLOCK_SECONDS = 900  # 15 min de bloqueo
MAX_IPS = 10_000  # tope de memoria


@dataclass
class _Counter:
    """Los fallos recientes y, si llegaron al máximo, hasta cuándo bloquea."""

    limit: int
    failures: list[float] = field(default_factory=list)
    blocked_until: float | None = None

    def is_blocked(self, now: float) -> bool:
        return self.blocked_until is not None and now < self.blocked_until

    def is_stale(self, now: float) -> bool:
        return not self.is_blocked(now) and not self._recent(now)

    def add(self, now: float) -> None:
        self.blocked_until = None
        self.failures = [*self._recent(now), now]
        if len(self.failures) >= self.limit:
            self.blocked_until = now + BLOCK_SECONDS
            self.failures = []

    def _recent(self, now: float) -> list[float]:
        return [t for t in self.failures if now - t < WINDOW_SECONDS]


class LoginThrottle:
    """Bloquea BLOCK_SECONDS a la IP que llega a MAX_FAILURES fallos en la
    ventana, y a todas si entre ellas suman MAX_TOTAL_FAILURES (CL-56).

    Un `threading.Lock` lo protege: FastAPI corre las dependencias síncronas
    en varios hilos.
    """

    def __init__(self, max_ips: int = MAX_IPS) -> None:
        self.max_ips = max_ips
        self._by_ip: dict[str, _Counter] = {}  # orden = última actividad
        self._total = _Counter(MAX_TOTAL_FAILURES)
        self._lock = threading.Lock()

    def is_blocked(self, ip: str, now: float) -> bool:
        with self._lock:
            return self._is_blocked(ip, now)

    def retry_after(self, ip: str, now: float) -> int:
        """Segundos que faltan del bloqueo, redondeados hacia arriba (0 si no hay)."""
        with self._lock:
            ends = [
                counter.blocked_until
                for counter in self._counters(ip)
                if counter.blocked_until is not None
            ]
            return max(0, math.ceil(max(ends, default=now) - now))

    def register_failure(self, ip: str, now: float) -> None:
        with self._lock:
            self._cleanup(now)
            if self._is_blocked(ip, now):
                return  # el bloqueo no se alarga
            counter = self._by_ip.pop(ip, None) or _Counter(MAX_FAILURES)
            counter.add(now)
            self._total.add(now)
            self._by_ip[ip] = counter  # al final: es la más reciente
            self._enforce_max_ips()

    def register_success(self, ip: str, now: float) -> None:
        """Reinicia el conteo de esa IP. El general no: es de todas."""
        with self._lock:
            self._cleanup(now)
            if not self._is_blocked(ip, now):
                self._by_ip.pop(ip, None)

    def tracked_ips(self) -> int:
        with self._lock:
            return len(self._by_ip)

    def _counters(self, ip: str) -> list[_Counter]:
        own = self._by_ip.get(ip)
        return [self._total] if own is None else [own, self._total]

    def _is_blocked(self, ip: str, now: float) -> bool:
        return any(counter.is_blocked(now) for counter in self._counters(ip))

    def _cleanup(self, now: float) -> None:
        """Olvida las IP sin fallos recientes ni bloqueo vigente."""
        stale = [ip for ip, counter in self._by_ip.items() if counter.is_stale(now)]
        for ip in stale:
            del self._by_ip[ip]

    def _enforce_max_ips(self) -> None:
        while len(self._by_ip) > self.max_ips:
            del self._by_ip[next(iter(self._by_ip))]  # la más antigua
