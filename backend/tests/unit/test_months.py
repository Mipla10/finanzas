"""003 T1: el mes calendario (RF-1, RF-4, plan 003 §3.1)."""

from datetime import date

import pytest

from finanzas.domain.dates import FixedClock
from finanzas.domain.errors import InvalidData
from finanzas.domain.months import Month

JANUARY, MARCH = Month(2027, 1), Month(2027, 3)


def test_reads_and_writes_year_and_month() -> None:
    assert Month.parse("2027-03") == MARCH
    assert str(MARCH) == "2027-03"


@pytest.mark.parametrize(
    "value",
    ["2027-13", "2027-00", "2027-3", "03-2027", "marzo", "", "2027-03-01"]
    + ["0000-01", " 2027-03", "2027-03\n", "２０２７-03"],
)
def test_rejects_anything_else(value: str) -> None:
    with pytest.raises(InvalidData) as caught:
        Month.parse(value)
    assert (caught.value.code, caught.value.field) == ("month_invalid", "month")
    assert caught.value.message == "Debe ser un mes válido con formato AAAA-MM."


@pytest.mark.parametrize(
    ("month", "last"),
    [
        (JANUARY, date(2027, 1, 31)),
        (Month(2027, 2), date(2027, 2, 28)),
        (Month(2028, 2), date(2028, 2, 29)),  # año bisiesto
        (Month(2027, 4), date(2027, 4, 30)),
    ],
)
def test_first_and_last_day(month: Month, last: date) -> None:
    assert month.first_day == date(month.year, month.month, 1)
    assert month.last_day == last


def test_previous_and_next_also_across_years() -> None:
    assert (MARCH.previous, MARCH.next) == (Month(2027, 2), Month(2027, 4))
    assert JANUARY.previous == Month(2026, 12)
    assert Month(2026, 12).next == JANUARY


def test_months_can_be_compared_and_sorted() -> None:
    december = Month(2026, 12)
    assert december < JANUARY < MARCH
    assert sorted([MARCH, december, JANUARY]) == [december, JANUARY, MARCH]


def test_s003_cl_38_current_month_is_the_one_of_bogota() -> None:
    clock = FixedClock("2027-02-01T03:00:00+00:00")  # en Bogotá: 31 de enero, 22:00
    assert Month.of(clock.today()) == JANUARY
