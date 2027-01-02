"""Topes de gasto: cuál vale en un mes y cómo va (003 RF-12, plan 003 §2.2, §3.6)."""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from enum import StrEnum
from functools import cmp_to_key

from finanzas.domain.months import Month
from finanzas.domain.ratios import percent
from finanzas.domain.text import alpha_key

NEAR_PERCENT = 80  # desde aquí, «cerca del tope» (D-7)


@dataclass(frozen=True)
class BudgetEntry:
    """Desde `effective_from` vale este tope; None = sin tope desde ese mes."""

    category_id: uuid.UUID
    effective_from: Month
    amount_cents: int | None


def budget_in(
    entries: Iterable[BudgetEntry], category_id: uuid.UUID, month: Month
) -> int | None:
    """El tope de la categoría en ese mes: la última decisión que ya regía."""
    ruling = [
        entry
        for entry in entries
        if entry.category_id == category_id and entry.effective_from <= month
    ]
    if not ruling:
        return None
    return max(ruling, key=lambda entry: entry.effective_from).amount_cents


class BudgetStatus(StrEnum):
    ON_TRACK = "on_track"  # vas bien
    NEAR = "near"  # cerca del tope
    OVER = "over"  # te pasaste


@dataclass(frozen=True)
class BudgetProgress:
    """Lo gastado en una categoría frente a su tope del mes."""

    category_id: uuid.UUID
    name: str
    archived: bool
    spent_cents: int
    limit_cents: int  # siempre mayor que cero

    @property
    def used_percent(self) -> int:
        return percent(self.spent_cents, self.limit_cents)

    @property
    def remaining_cents(self) -> int:
        """Lo que queda; negativo = por cuánto me pasé."""
        return self.limit_cents - self.spent_cents

    @property
    def status(self) -> BudgetStatus:
        """Con centavos exactos, nunca con el porcentaje redondeado (RF-3)."""
        if self.spent_cents > self.limit_cents:
            return BudgetStatus.OVER
        if self.spent_cents * 100 >= self.limit_cents * NEAR_PERCENT:
            return BudgetStatus.NEAR
        return BudgetStatus.ON_TRACK


def _compare_usage(a: BudgetProgress, b: BudgetProgress) -> int:
    """a/tope_a contra b/tope_b sin dividir: se multiplica en cruz."""
    return a.spent_cents * b.limit_cents - b.spent_cents * a.limit_cents


def by_usage(items: Iterable[BudgetProgress]) -> list[BudgetProgress]:
    """De mayor a menor porcentaje usado; los empates, en orden alfabético."""
    by_name = sorted(items, key=lambda item: alpha_key(item.name))
    return sorted(by_name, key=cmp_to_key(_compare_usage), reverse=True)
