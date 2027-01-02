"""El mes calendario, del día 1 al último (003 RF-1, plan 003 §3.1)."""

import calendar
import re
from dataclasses import dataclass
from datetime import date

from finanzas.domain.errors import InvalidData

_FORMAT = re.compile(r"([0-9]{4})-(0[1-9]|1[0-2])")


@dataclass(frozen=True, order=True)
class Month:
    """Año y mes. Se ordena como el calendario: primero el año, luego el mes."""

    year: int
    month: int

    @classmethod
    def of(cls, day: date) -> "Month":
        """El mes de una fecha. El mes en curso es Month.of(clock.today())."""
        return cls(day.year, day.month)

    @classmethod
    def parse(cls, value: str) -> "Month":
        """«2027-03» → marzo de 2027. Cualquier otra forma se rechaza."""
        match = _FORMAT.fullmatch(value)
        if match is None or match[1] == "0000":  # el calendario empieza en el año 1
            raise InvalidData("month_invalid", field="month")
        return cls(int(match[1]), int(match[2]))

    def __str__(self) -> str:
        return f"{self.year:04d}-{self.month:02d}"

    @property
    def first_day(self) -> date:
        return date(self.year, self.month, 1)

    @property
    def last_day(self) -> date:
        _, days = calendar.monthrange(self.year, self.month)
        return date(self.year, self.month, days)

    @property
    def previous(self) -> "Month":
        if self.month == 1:
            return Month(self.year - 1, 12)
        return Month(self.year, self.month - 1)

    @property
    def next(self) -> "Month":
        if self.month == 12:
            return Month(self.year + 1, 1)
        return Month(self.year, self.month + 1)


def validate_month(month: Month, *, today: date) -> Month:
    """No hay reportes de meses futuros (RF-4)."""
    if month > Month.of(today):
        raise InvalidData("month_in_future", field="month")
    return month
