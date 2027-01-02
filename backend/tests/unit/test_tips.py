"""003 T8 y T9: consejos con reglas simples (RF-13, plan 003 §3.7)."""

import uuid
from typing import Any

import pytest

from finanzas.domain.budgets import BudgetProgress
from finanzas.domain.tips import Tip, TipCode, TipFacts, build_tips

LIMIT = 10000000


def budget(name: str, spent: int, limit: int = LIMIT) -> BudgetProgress:
    return BudgetProgress(uuid.uuid4(), name, False, spent, limit)


def facts(
    *budgets: BudgetProgress,
    days_left: int | None = 12,  # None = mes terminado
    income: int = 0,
    expense: int = 0,
    counts: int = 2,
    **more: Any,
) -> TipFacts:
    """Un mes en curso sin nada que decir, salvo lo que indique cada prueba."""
    return TipFacts(
        days_left=days_left,
        income_cents=income,
        expense_cents=expense,
        budgets=list(budgets),
        expense_counts={b.category_id: counts for b in budgets},
        **more,
    )


def test_nothing_to_say_gives_no_tips() -> None:
    assert build_tips(facts(budget("Ropa", 100))) == []


# --- Regla 1: tope superado ---


@pytest.mark.parametrize("days_left", [12, None])
def test_over_budget_the_largest_excess_goes_first(days_left: int | None) -> None:
    small, large = budget("Ropa", LIMIT + 1), budget("Salud", LIMIT + 500)
    tied = budget("Árbol", LIMIT + 1)
    assert build_tips(facts(small, large, tied, days_left=days_left)) == [
        Tip(TipCode.BUDGET_OVER, large.category_id, "Salud", amount_cents=500),
        Tip(TipCode.BUDGET_OVER, tied.category_id, "Árbol", amount_cents=1),
        Tip(TipCode.BUDGET_OVER, small.category_id, "Ropa", amount_cents=1),
    ]


def test_over_budget_needs_only_one_expense() -> None:
    [tip] = build_tips(facts(budget("Ropa", LIMIT + 1), counts=1))
    assert tip.code == "budget_over"


# --- Regla 2: cerca del tope, en el mes en curso ---


def test_near_budget_the_highest_usage_goes_first() -> None:
    less, more = budget("Ropa", 8500000), budget("Salud", 90, limit=100)
    assert build_tips(facts(less, more)) == [
        Tip(TipCode.BUDGET_NEAR, more.category_id, "Salud", percent=90, days_left=12),
        Tip(TipCode.BUDGET_NEAR, less.category_id, "Ropa", percent=85, days_left=12),
    ]


def test_near_budget_is_only_for_the_current_month() -> None:
    assert build_tips(facts(budget("Ropa", 9000000), days_left=None)) == []


def test_s003_cl_48_near_budget_needs_two_expenses() -> None:
    rent = budget("Vivienda", LIMIT)  # el 100 % con un solo pago
    assert build_tips(facts(rent, counts=1)) == []
    [tip] = build_tips(facts(rent, counts=2))
    assert (tip.code, tip.percent) == ("budget_near", 100)
    at_80 = budget("Vivienda", 8000000)
    assert [t.percent for t in build_tips(facts(at_80, counts=2))] == [80]


@pytest.mark.parametrize("days_left", [0, 1])
def test_s003_cl_49_days_left_on_the_last_days(days_left: int) -> None:
    """0 = es el último día; 1 = el anterior."""
    [tip] = build_tips(facts(budget("Ropa", 9000000), days_left=days_left))
    assert tip.days_left == days_left


# --- Regla 3: gasté más de lo que entró ---


def test_finished_month_with_more_expenses_than_income() -> None:
    assert build_tips(facts(days_left=None, income=100, expense=101)) == [
        Tip(TipCode.OVERSPENT_MONTH, amount_cents=1)
    ]
    assert build_tips(facts(days_left=None, income=100, expense=100)) == []


def test_s003_cl_37_the_current_month_never_says_overspent() -> None:
    assert build_tips(facts(days_left=5, income=0, expense=900)) == []
