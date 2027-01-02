"""003 T4 y T5: meses comparables, promedio y comparación (RF-2, RF-8, RF-9)."""

import uuid
from datetime import date

from finanzas.domain.months import Month
from finanzas.domain.movements import AdjustmentDirection, MovementType
from finanzas.domain.reports import (
    MonthlyAverage,
    MonthSum,
    ReportCalendar,
    monthly_average,
)

CLOTHES = uuid.uuid4()
MAY_10 = date(2027, 5, 10)


def month(number: int, year: int = 2027) -> Month:
    return Month(year, number)


def expense(
    in_month: Month, amount: int = 100, category: uuid.UUID = CLOTHES
) -> MonthSum:
    return MonthSum(in_month, MovementType.EXPENSE, category, None, amount, 1)


def calendar(
    *recorded: int, start: date | None = date(2027, 1, 1), today: date = MAY_10
) -> ReportCalendar:
    """Un gasto en cada mes de 2027 indicado."""
    return ReportCalendar.build([expense(month(n)) for n in recorded], start, today)


# --- T4: qué meses sirven para comparar ---


def test_s003_cl_8_a_month_with_half_the_accounts_life_is_not_comparable() -> None:
    assert not calendar(1, 2, start=date(2027, 1, 10)).is_comparable(month(1))


def test_s003_cl_9_a_month_from_its_first_day_is_comparable() -> None:
    assert calendar(1, 2, start=date(2027, 1, 1)).is_comparable(month(1))


def test_the_current_month_is_not_comparable_until_it_ends() -> None:
    assert not calendar(4, 5).is_comparable(month(5))
    ended = calendar(4, 5, today=date(2027, 6, 1))
    assert ended.is_comparable(month(5))


def test_income_or_yield_also_make_a_month_comparable() -> None:
    rows = [
        MonthSum(month(1), MovementType.INCOME, uuid.uuid4(), None, 100, 1),
        MonthSum(month(2), MovementType.YIELD, None, None, 100, 1),
    ]
    built = ReportCalendar.build(rows, date(2027, 1, 1), MAY_10)
    assert built.is_comparable(month(1)) and built.is_comparable(month(2))


def test_a_month_with_only_transfers_and_adjustments_is_not_comparable() -> None:
    """Las transferencias ni llegan de la base; los ajustes sí, pero no cuentan."""
    adjustment = MonthSum(
        month(1), MovementType.ADJUSTMENT, None, AdjustmentDirection.OUT, 100, 1
    )
    built = ReportCalendar.build([adjustment], date(2027, 1, 1), MAY_10)
    assert not built.is_comparable(month(1))


def test_without_accounts_nothing_is_comparable() -> None:
    assert not calendar(start=None).is_comparable(month(1))


# --- T4: promedio ---


def test_s003_cl_10_a_month_without_records_is_not_in_the_average() -> None:
    assert calendar(1, 2, 4).average_months(month(5)) == [month(1), month(2), month(4)]


def test_s003_cl_11_one_month_is_not_enough() -> None:
    months = calendar(4).average_months(month(5))
    average = monthly_average(900, months)
    assert average == MonthlyAverage(months_used=1, amount_cents=None)
    assert average.months_missing == 1


def test_without_months_two_are_missing() -> None:
    assert monthly_average(0, []).months_missing == 2


def test_s003_cl_12_only_the_6_latest_are_used() -> None:
    today = date(2027, 9, 15)
    months = calendar(*range(1, 9), today=today).average_months(month(9))
    assert months == [month(n) for n in range(3, 9)]


def test_only_months_before_the_chosen_one_are_used() -> None:
    assert calendar(1, 2, 3, 4).average_months(month(3)) == [month(1), month(2)]


def test_s003_cl_13_a_month_without_the_category_counts_as_zero() -> None:
    months = calendar(1, 2, 3).average_months(month(4))
    average = monthly_average(9000000, months)  # $ 90.000 en uno de los tres
    assert average == MonthlyAverage(months_used=3, amount_cents=3000000)
    assert average.months_missing == 0
