"""Consejos del mes con reglas simples (003 RF-13, plan 003 §3.7).

Cada regla es una función. El orden de _RULES es el de importancia. Un consejo es
un código con sus datos: la frase y el formato en pesos los pone la web (DT-5).
"""

import uuid
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from enum import StrEnum

from finanzas.domain.budgets import BudgetProgress, BudgetStatus, by_usage
from finanzas.domain.ratios import average, percent
from finanzas.domain.text import alpha_key

MAX_TIPS = 3
# Con un solo gasto, un pago fijo como el arriendo daría consejo todo el mes (D-10).
NEAR_MIN_EXPENSES = 2
# Más que el promedio: hacen falta las dos cosas (D-8).
ABOVE_AVERAGE_MIN_PERCENT = 30
ABOVE_AVERAGE_MIN_CENTS = 2000000
OUTGOING_ADJUSTMENTS_MIN_CENTS = 2000000


class TipCode(StrEnum):
    BUDGET_OVER = "budget_over"
    BUDGET_NEAR = "budget_near"
    OVERSPENT_MONTH = "overspent_month"
    ABOVE_AVERAGE = "above_average"
    OUTGOING_ADJUSTMENTS = "outgoing_adjustments"
    MONTH_SAVED = "month_saved"


@dataclass(frozen=True)
class Tip:
    code: TipCode
    category_id: uuid.UUID | None = None
    name: str | None = None
    amount_cents: int | None = None
    percent: int | None = None
    days_left: int | None = None  # 0 = es el último día


@dataclass(frozen=True)
class CategorySpending:
    """Lo gastado en el mes y, en total, en los meses del promedio."""

    category_id: uuid.UUID
    name: str
    spent_cents: int
    past_cents: int


@dataclass(frozen=True)
class TipFacts:
    """Lo que las reglas necesitan saber del mes."""

    days_left: int | None  # None: el mes ya terminó
    income_cents: int
    expense_cents: int
    budgets: Sequence[BudgetProgress]
    expense_counts: Mapping[uuid.UUID, int]  # gastos vigentes por categoría
    outgoing_adjustments_cents: int
    spending: Sequence[CategorySpending]  # vacío: aún no hay promedio (RF-9)
    months_used: int  # los meses de ese promedio

    @property
    def finished(self) -> bool:
        return self.days_left is None


def _budget_over(facts: TipFacts) -> list[Tip]:
    """1. Una categoría superó su tope: primero el mayor exceso."""
    over = [b for b in facts.budgets if b.status is BudgetStatus.OVER]
    over.sort(key=lambda b: (b.remaining_cents, alpha_key(b.name)))
    return [
        Tip(
            TipCode.BUDGET_OVER,
            b.category_id,
            b.name,
            amount_cents=-b.remaining_cents,
        )
        for b in over
    ]


def _budget_near(facts: TipFacts) -> list[Tip]:
    """2. Mes en curso: cerca del tope y con al menos 2 gastos."""
    if facts.finished:
        return []
    return [
        Tip(
            TipCode.BUDGET_NEAR,
            b.category_id,
            b.name,
            percent=b.used_percent,
            days_left=facts.days_left,
        )
        for b in by_usage(facts.budgets)
        if b.status is BudgetStatus.NEAR
        and facts.expense_counts.get(b.category_id, 0) >= NEAR_MIN_EXPENSES
    ]


def _overspent_month(facts: TipFacts) -> list[Tip]:
    """3. Mes terminado: gasté más de lo que entró."""
    excess = facts.expense_cents - facts.income_cents
    if not facts.finished or excess <= 0:
        return []
    return [Tip(TipCode.OVERSPENT_MONTH, amount_cents=excess)]


def _above_average(facts: TipFacts) -> list[Tip]:
    """4. Una categoría supera su promedio en 30 % y $ 20.000, o más.

    Se compara «meses × gasto» con la suma de esos meses: exacto, sin dividir.
    Si nunca gasté en ella no hay un hábito con qué comparar (A-1).
    """
    months = facts.months_used

    def excess(c: CategorySpending) -> int:
        return months * c.spent_cents - c.past_cents

    above = [
        c
        for c in facts.spending
        if c.past_cents > 0
        and 100 * excess(c) >= ABOVE_AVERAGE_MIN_PERCENT * c.past_cents
        and excess(c) >= months * ABOVE_AVERAGE_MIN_CENTS
    ]
    above.sort(key=lambda c: (-excess(c), alpha_key(c.name)))
    return [
        Tip(
            TipCode.ABOVE_AVERAGE,
            c.category_id,
            c.name,
            amount_cents=c.spent_cents - average(c.past_cents, months),
        )
        for c in above
    ]


def _outgoing_adjustments(facts: TipFacts) -> list[Tip]:
    """5. Ajusté bastante de salida: puede haber gastos sin registrar."""
    amount = facts.outgoing_adjustments_cents
    if amount < OUTGOING_ADJUSTMENTS_MIN_CENTS:
        return []
    return [Tip(TipCode.OUTGOING_ADJUSTMENTS, amount_cents=amount)]


def _month_saved(facts: TipFacts) -> list[Tip]:
    """6. Mes terminado: ahorré algo. Con 0 %, la web dice «menos del 1 %» (A-3)."""
    savings = facts.income_cents - facts.expense_cents
    if not facts.finished or savings <= 0:
        return []
    return [Tip(TipCode.MONTH_SAVED, percent=percent(savings, facts.income_cents))]


_RULES: tuple[Callable[[TipFacts], list[Tip]], ...] = (
    _budget_over,
    _budget_near,
    _overspent_month,
    _above_average,
    _outgoing_adjustments,
    _month_saved,
)


def build_tips(facts: TipFacts) -> list[Tip]:
    """Máximo 3, los más importantes, y uno solo por categoría."""
    tips: list[Tip] = []
    seen: set[uuid.UUID] = set()
    for tip in (tip for rule in _RULES for tip in rule(facts)):
        if tip.category_id in seen:
            continue
        if tip.category_id is not None:
            seen.add(tip.category_id)
        tips.append(tip)
    return tips[:MAX_TIPS]
