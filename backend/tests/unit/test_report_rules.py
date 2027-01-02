"""003 T4 y T5: meses comparables, promedio y comparación (RF-2, RF-8, RF-9)."""

import uuid
from datetime import date

from finanzas.domain.months import Month
from finanzas.domain.movements import AdjustmentDirection, MovementType
from finanzas.domain.reports import (
    Change,
    ComparisonPeriod,
    MonthlyAverage,
    MonthSum,
    NoComparison,
    ReportCalendar,
    change,
    monthly_average,
    no_comparison_reason,
    previous_period,
    savings_change,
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


# --- T5: con qué fechas se compara ---


def test_s003_cl_5_the_current_month_is_compared_with_the_same_days() -> None:
    assert previous_period(month(3), date(2027, 3, 10)) == ComparisonPeriod(
        date(2027, 2, 1), date(2027, 2, 10), same_days=True
    )


def test_s003_cl_6_a_shorter_previous_month_ends_on_its_last_day() -> None:
    assert previous_period(month(3), date(2027, 3, 31)) == ComparisonPeriod(
        date(2027, 2, 1), date(2027, 2, 28), same_days=True
    )


def test_s003_cl_7_a_finished_month_is_compared_complete() -> None:
    assert previous_period(month(3), date(2027, 4, 1)) == ComparisonPeriod(
        date(2027, 2, 1), date(2027, 2, 28), same_days=False
    )


# --- T5: cuánto cambió ---


def test_change_in_pesos_and_percent() -> None:
    assert change(111000000, 96000000) == Change(15000000, 16)  # plan §3.8
    assert change(875, 1000) == Change(-125, -13)  # la mitad se aleja de cero
    assert change(500, 500) == Change(0, 0)


def test_s003_cl_15_from_zero_there_is_no_percent() -> None:
    assert change(5000000, 0) == Change(5000000, None)


def test_s003_cl_16_down_to_zero_is_minus_100_percent() -> None:
    assert change(0, 5000000) == Change(-5000000, -100)


def test_savings_never_have_percent() -> None:
    assert savings_change(89000000, 104000000) == Change(-15000000, None)
    assert savings_change(100, -100) == Change(200, None)


# --- T5: por qué no hay comparación ---


def test_reason_when_the_previous_month_is_not_comparable() -> None:
    assert no_comparison_reason(month(2), calendar(1, 2)) is None
    started_late = calendar(1, 2, start=date(2027, 1, 10))
    assert (
        no_comparison_reason(month(2), started_late) is NoComparison.PREVIOUS_INCOMPLETE
    )
    # El primer mes: el anterior es de antes de mis cuentas.
    assert (
        no_comparison_reason(month(1), calendar(1)) is NoComparison.PREVIOUS_INCOMPLETE
    )
    assert no_comparison_reason(month(4), calendar(2)) is NoComparison.PREVIOUS_EMPTY
    assert NoComparison.PREVIOUS_INCOMPLETE == "previous_incomplete"
    assert NoComparison.PREVIOUS_EMPTY == "previous_empty"


def test_the_first_month_of_the_calendar_has_a_reason_too() -> None:
    """Enero del año 1 se puede pedir (A-5) y su mes anterior no existe."""
    assert (
        no_comparison_reason(Month(1, 1), calendar(1))
        is NoComparison.PREVIOUS_INCOMPLETE
    )
