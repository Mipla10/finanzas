"""003 T3: tope vigente y su estado (RF-3, RF-12, plan 003 §2.2, §3.6)."""

import uuid

import pytest

from finanzas.domain.budgets import (
    BudgetEntry,
    BudgetProgress,
    BudgetStatus,
    budget_in,
    by_usage,
)
from finanzas.domain.months import Month

FOOD, CLOTHES = uuid.uuid4(), uuid.uuid4()


def progress(spent: int, limit: int = 10000000, name: str = "Ropa") -> BudgetProgress:
    return BudgetProgress(uuid.uuid4(), name, False, spent, limit)


# --- Qué tope vale en un mes: la tabla de Alimentación de plan §2.2 ---

ENTRIES = [
    BudgetEntry(FOOD, Month(2027, 6), None),
    BudgetEntry(FOOD, Month(2027, 1), 40000000),
    BudgetEntry(CLOTHES, Month(2027, 2), 7000000),
    BudgetEntry(FOOD, Month(2027, 3), 20000000),
]


@pytest.mark.parametrize(
    ("month", "expected"),
    [
        (Month(2026, 12), None),  # aún no había tope
        (Month(2027, 1), 40000000),
        (Month(2027, 2), 40000000),
        (Month(2027, 3), 20000000),
        (Month(2027, 5), 20000000),
        (Month(2027, 6), None),
        (Month(2028, 1), None),
    ],
)
def test_the_latest_entry_not_after_the_month_rules(
    month: Month, expected: int | None
) -> None:
    assert budget_in(ENTRIES, FOOD, month) == expected


def test_each_category_has_its_own_budget() -> None:
    assert budget_in(ENTRIES, CLOTHES, Month(2027, 1)) is None
    assert budget_in(ENTRIES, CLOTHES, Month(2027, 6)) == 7000000


# --- Estado: se decide con centavos, nunca con el porcentaje redondeado ---


def test_s003_cl_23_near_starts_at_exactly_80_percent() -> None:
    near, below = progress(8000000), progress(7999999)
    assert (near.status, near.used_percent) == (BudgetStatus.NEAR, 80)
    assert (below.status, below.used_percent) == (BudgetStatus.ON_TRACK, 80)


def test_s003_cl_24_exactly_the_budget_is_not_over() -> None:
    item = progress(10000000)
    assert (item.status, item.used_percent) == (BudgetStatus.NEAR, 100)
    assert item.remaining_cents == 0


def test_s003_cl_25_one_cent_more_is_over() -> None:
    item = progress(10000001)
    assert (item.status, item.used_percent) == (BudgetStatus.OVER, 100)
    assert item.remaining_cents == -1


def test_nothing_spent_is_on_track() -> None:
    item = progress(0)
    assert (item.status, item.used_percent) == (BudgetStatus.ON_TRACK, 0)


# --- Orden ---


def test_order_is_by_exact_usage_and_then_by_name() -> None:
    low = progress(1, name="Ahorro")
    by_one_cent = progress(8000001, name="Zapatos")
    at_80 = progress(8000000, name="Ñapa")
    also_80 = progress(80, limit=100, name="ÁRBOL")  # mismo uso con otro tope
    over = progress(300, limit=100, name="Ropa")
    assert by_usage([low, at_80, over, also_80, by_one_cent]) == [
        over,
        by_one_cent,
        also_80,
        at_80,
        low,
    ]
