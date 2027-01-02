"""El reporte de un mes (003 RF-1 a RF-10, plan 003 §3).

La base entrega los movimientos vigentes YA sumados por mes; aquí se decide qué
significan: qué meses se comparan, cuánto es el promedio y cómo va cada categoría.
"""

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date
from enum import StrEnum

from finanzas.domain.months import Month
from finanzas.domain.movements import AdjustmentDirection, MovementType
from finanzas.domain.ratios import average

AVERAGE_MAX_MONTHS = 6  # RF-9, D-6
AVERAGE_MIN_MONTHS = 2

# Lo que cuenta como entrar o gastar: ni transferencias ni ajustes (RF-1).
_RECORD_TYPES = {MovementType.EXPENSE, MovementType.INCOME, MovementType.YIELD}


@dataclass(frozen=True)
class MonthSum:
    """Los movimientos vigentes de un mes, tipo, categoría y dirección, sumados."""

    month: Month
    type: MovementType
    category_id: uuid.UUID | None
    adjustment_direction: AdjustmentDirection | None
    amount_cents: int
    count: int


# --- Meses comparables (RF-2, plan §3.4) ---


class MonthStatus(StrEnum):
    COMPLETE = "complete"  # el único que sirve para comparar
    IN_PROGRESS = "in_progress"
    INCOMPLETE = "incomplete"  # empezó antes que mis cuentas
    NO_RECORDS = "no_records"


@dataclass(frozen=True)
class ReportCalendar:
    """Qué se sabe de cada mes: si terminó, si está completo y si tiene registros."""

    today: date
    earliest_start: date | None  # inicio de mi cuenta más antigua
    recorded: frozenset[Month]

    @classmethod
    def build(
        cls, sums: Iterable[MonthSum], earliest_start: date | None, today: date
    ) -> "ReportCalendar":
        recorded = frozenset(s.month for s in sums if s.type in _RECORD_TYPES)
        return cls(today, earliest_start, recorded)

    @property
    def current(self) -> Month:
        return Month.of(self.today)

    def status(self, month: Month) -> MonthStatus:
        """Si cumple varios, gana el primero en este orden (plan §4.1)."""
        if month >= self.current:
            return MonthStatus.IN_PROGRESS
        if self.earliest_start is None or month.first_day < self.earliest_start:
            return MonthStatus.INCOMPLETE
        if month not in self.recorded:
            return MonthStatus.NO_RECORDS
        return MonthStatus.COMPLETE

    def is_comparable(self, month: Month) -> bool:
        return self.status(month) is MonthStatus.COMPLETE

    def average_months(self, chosen: Month) -> list[Month]:
        """Los últimos 6 comparables anteriores al elegido, o los que haya (RF-9)."""
        comparable = [m for m in self.recorded if m < chosen and self.is_comparable(m)]
        return sorted(comparable)[-AVERAGE_MAX_MONTHS:]


# --- Promedio (RF-9) ---


@dataclass(frozen=True)
class MonthlyAverage:
    months_used: int
    amount_cents: int | None  # None: aún no hay meses suficientes

    @property
    def months_missing(self) -> int:
        return max(0, AVERAGE_MIN_MONTHS - self.months_used)


def monthly_average(total_cents: int, months: Sequence[Month]) -> MonthlyAverage:
    """Promedio de una cifra que sumó `total_cents` en esos meses.

    Un mes sin esa categoría no aporta a la suma, pero sí cuenta al dividir (CL-13).
    """
    used = len(months)
    enough = used >= AVERAGE_MIN_MONTHS
    return MonthlyAverage(used, average(total_cents, used) if enough else None)
