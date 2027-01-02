"""003 T8 y T9: consejos con reglas simples (RF-13, plan 003 §3.7)."""

import uuid
from collections.abc import Sequence

import pytest

from finanzas.domain.budgets import BudgetProgress
from finanzas.domain.tips import (
    CategorySpending,
    Tip,
    TipCode,
    TipFacts,
    build_tips,
)

LIMIT = 10000000


def budget(name: str, spent: int, limit: int = LIMIT) -> BudgetProgress:
    return BudgetProgress(uuid.uuid4(), name, False, spent, limit)


def facts(
    *budgets: BudgetProgress,
    days_left: int | None = 12,  # None = mes terminado
    income: int = 0,
    expense: int = 0,
    counts: int = 2,
    adjusted_out: int = 0,
    spending: Sequence[CategorySpending] = (),
    months_used: int = 2,
) -> TipFacts:
    """Un mes en curso sin nada que decir, salvo lo que indique cada prueba."""
    return TipFacts(
        days_left=days_left,
        income_cents=income,
        expense_cents=expense,
        budgets=list(budgets),
        expense_counts={b.category_id: counts for b in budgets},
        outgoing_adjustments_cents=adjusted_out,
        spending=list(spending),
        months_used=months_used,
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


# --- Regla 4: más que el promedio ---


def spending(
    spent: int, past: int, name: str = "Ropa", category_id: uuid.UUID | None = None
) -> CategorySpending:
    """`past` = lo gastado en total en los meses del promedio."""
    return CategorySpending(category_id or uuid.uuid4(), name, spent, past)


@pytest.mark.parametrize(
    ("spent", "past", "expected"),
    [
        (13000000, 20000000, 3000000),  # promedio $ 100.000: exactamente 30 % más
        (12999999, 20000000, None),
        (6000000, 8000000, 2000000),  # promedio $ 40.000: exactamente $ 20.000 más
        (5999999, 8000000, None),
    ],
)
def test_above_average_needs_30_percent_and_20000_pesos(
    spent: int, past: int, expected: int | None
) -> None:
    for days_left in (12, None):  # en el mes en curso y en uno terminado
        tips = build_tips(facts(spending=[spending(spent, past)], days_left=days_left))
        assert [(t.code, t.amount_cents) for t in tips] == (
            [] if expected is None else [(TipCode.ABOVE_AVERAGE, expected)]
        )


def test_above_average_is_decided_with_exact_cents() -> None:
    """Promedio exacto de 3 meses: 3333333,33…; redondeado al peso: 3333300."""
    exact = spending(5333334, 10000000)
    [tip] = build_tips(facts(spending=[exact], months_used=3))
    assert tip.amount_cents == 5333334 - 3333300  # frente al promedio que se ve
    below = spending(5333333, 10000000)  # le falta un tercio de centavo
    assert build_tips(facts(spending=[below], months_used=3)) == []


def test_a_1_without_a_habit_there_is_no_above_average() -> None:
    assert build_tips(facts(spending=[spending(90000000, 0)])) == []


def test_above_average_the_largest_difference_goes_first() -> None:
    small = spending(10000000, 4000000, "Ropa")
    large = spending(50000000, 4000000, "Salud")
    tied = spending(10000000, 4000000, "árbol")
    tips = build_tips(facts(spending=[small, large, tied]))
    assert [(t.name, t.amount_cents) for t in tips] == [
        ("Salud", 48000000),
        ("árbol", 8000000),
        ("Ropa", 8000000),
    ]


def test_s003_cl_36_50_percent_but_only_5000_pesos_is_not_a_tip() -> None:
    assert build_tips(facts(spending=[spending(1500000, 2000000)])) == []


# --- Regla 5: ajustes de salida ---


@pytest.mark.parametrize("days_left", [12, None])
def test_outgoing_adjustments_from_20000_pesos(days_left: int | None) -> None:
    assert build_tips(facts(adjusted_out=2000000, days_left=days_left)) == [
        Tip(TipCode.OUTGOING_ADJUSTMENTS, amount_cents=2000000)
    ]
    assert build_tips(facts(adjusted_out=1999999, days_left=days_left)) == []


# --- Regla 6: ahorré algo ---


def test_savings_of_a_finished_month() -> None:
    assert build_tips(facts(days_left=None, income=10000, expense=8200)) == [
        Tip(TipCode.MONTH_SAVED, percent=18)
    ]
    assert build_tips(facts(days_left=3, income=10000, expense=8200)) == []


def test_a_3_tiny_savings_are_a_tip_with_zero_percent() -> None:
    """La web dirá «menos del 1 %»."""
    [tip] = build_tips(facts(days_left=None, income=10000, expense=9999))
    assert (tip.code, tip.percent) == ("month_saved", 0)


# --- Uno por categoría y máximo 3 ---


def test_s003_cl_34_one_tip_per_category_the_most_important() -> None:
    clothes = budget("Ropa", LIMIT + 5)
    above = spending(LIMIT + 5, 8000000, "Ropa", clothes.category_id)
    tips = build_tips(facts(clothes, spending=[above]))
    assert [t.code for t in tips] == [TipCode.BUDGET_OVER]


def test_s003_cl_35_only_the_3_most_important() -> None:
    over, near = budget("Ropa", LIMIT + 1), budget("Salud", 9000000)
    tips = build_tips(
        facts(
            near,
            over,
            spending=[spending(50000000, 100, "Regalos"), spending(40000000, 100)],
            adjusted_out=9000000,
        )
    )
    assert [(t.code, t.name) for t in tips] == [
        (TipCode.BUDGET_OVER, "Ropa"),
        (TipCode.BUDGET_NEAR, "Salud"),
        (TipCode.ABOVE_AVERAGE, "Regalos"),
    ]


def test_general_tips_do_not_block_each_other() -> None:
    """La regla «uno por categoría» no aplica a los que no son de una categoría."""
    tips = build_tips(
        facts(days_left=None, income=100, expense=50, adjusted_out=3000000)
    )
    assert [t.code for t in tips] == [
        TipCode.OUTGOING_ADJUSTMENTS,
        TipCode.MONTH_SAVED,
    ]
