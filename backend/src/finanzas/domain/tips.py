"""Consejos del mes con reglas simples (003 RF-13, plan 003 §3.7).

Cada regla es una función. El orden de _RULES es el de importancia. Un consejo es
un código con sus datos: la frase y el formato en pesos los pone la web (DT-5).
"""

import uuid
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from enum import StrEnum

from finanzas.domain.budgets import BudgetProgress, BudgetStatus, by_usage
from finanzas.domain.text import alpha_key

# Con un solo gasto, un pago fijo como el arriendo daría consejo todo el mes (D-10).
NEAR_MIN_EXPENSES = 2


class TipCode(StrEnum):
    BUDGET_OVER = "budget_over"
    BUDGET_NEAR = "budget_near"
    OVERSPENT_MONTH = "overspent_month"


@dataclass(frozen=True)
class Tip:
    code: TipCode
    category_id: uuid.UUID | None = None
    name: str | None = None
    amount_cents: int | None = None
    percent: int | None = None
    days_left: int | None = None  # 0 = es el último día


@dataclass(frozen=True)
class TipFacts:
    """Lo que las reglas necesitan saber del mes."""

    days_left: int | None  # None: el mes ya terminó
    income_cents: int
    expense_cents: int
    budgets: Sequence[BudgetProgress]
    expense_counts: Mapping[uuid.UUID, int]  # gastos vigentes por categoría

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


_RULES: tuple[Callable[[TipFacts], list[Tip]], ...] = (
    _budget_over,
    _budget_near,
    _overspent_month,
)


def build_tips(facts: TipFacts) -> list[Tip]:
    """Los consejos del mes, del más importante al menos importante."""
    return [tip for rule in _RULES for tip in rule(facts)]
