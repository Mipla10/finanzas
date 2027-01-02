"""El reporte de un mes (003 RF-1 a RF-10, plan 003 §3).

La base entrega los movimientos vigentes YA sumados por mes; aquí se decide qué
significan: qué meses se comparan, cuánto es el promedio y cómo va cada categoría.
"""

import uuid
from collections import Counter
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date
from enum import StrEnum

from finanzas.domain.budgets import BudgetEntry, BudgetProgress, budget_in, by_usage
from finanzas.domain.categories import CategoryKind
from finanzas.domain.months import Month
from finanzas.domain.movements import AdjustmentDirection, MovementType
from finanzas.domain.ratios import average, percent
from finanzas.domain.text import alpha_key
from finanzas.domain.tips import CategorySpending, Tip, TipFacts, build_tips

AVERAGE_MAX_MONTHS = 6  # RF-9, D-6
AVERAGE_MIN_MONTHS = 2
EVOLUTION_MONTHS = 6  # el elegido y los 5 anteriores (RF-10)

YIELD_NAME = "Rendimientos"  # su renglón entre los ingresos: no es una categoría

# Lo que cuenta como entrar o gastar: ni transferencias ni ajustes (RF-1).
_RECORD_TYPES = {MovementType.EXPENSE, MovementType.INCOME, MovementType.YIELD}


@dataclass(frozen=True)
class MonthSum:
    """Los movimientos vigentes de un mes, tipo, categoría y dirección, sumados."""

    month: Month
    type: MovementType
    category_id: uuid.UUID | None
    adjustment_direction: AdjustmentDirection | None
    amount_cents: int
    count: int


# --- Meses comparables (RF-2, plan §3.4) ---


class MonthStatus(StrEnum):
    COMPLETE = "complete"  # el único que sirve para comparar
    IN_PROGRESS = "in_progress"
    INCOMPLETE = "incomplete"  # empezó antes que mis cuentas
    NO_RECORDS = "no_records"


@dataclass(frozen=True)
class ReportCalendar:
    """Qué se sabe de cada mes: si terminó, si está completo y si tiene registros."""

    today: date
    earliest_start: date | None  # inicio de mi cuenta más antigua
    recorded: frozenset[Month]

    @classmethod
    def build(
        cls, sums: Iterable[MonthSum], earliest_start: date | None, today: date
    ) -> "ReportCalendar":
        recorded = frozenset(s.month for s in sums if s.type in _RECORD_TYPES)
        return cls(today, earliest_start, recorded)

    @property
    def current(self) -> Month:
        return Month.of(self.today)

    @property
    def first_full_month(self) -> Month | None:
        """El primero cuyo día 1 no es anterior a mi cuenta más antigua (RF-2)."""
        if self.earliest_start is None:
            return None
        month = Month.of(self.earliest_start)
        return month if self.earliest_start == month.first_day else month.next

    def status(self, month: Month) -> MonthStatus:
        """Si cumple varios, gana el primero en este orden (plan §4.1)."""
        if month >= self.current:
            return MonthStatus.IN_PROGRESS
        if self.first_full_month is None or month < self.first_full_month:
            return MonthStatus.INCOMPLETE
        if month not in self.recorded:
            return MonthStatus.NO_RECORDS
        return MonthStatus.COMPLETE

    def is_comparable(self, month: Month) -> bool:
        return self.status(month) is MonthStatus.COMPLETE

    def average_months(self, chosen: Month) -> list[Month]:
        """Los últimos 6 comparables anteriores al elegido, o los que haya (RF-9)."""
        comparable = [m for m in self.recorded if m < chosen and self.is_comparable(m)]
        return sorted(comparable)[-AVERAGE_MAX_MONTHS:]


# --- Promedio (RF-9) ---


@dataclass(frozen=True)
class MonthlyAverage:
    months_used: int
    amount_cents: int | None  # None: aún no hay meses suficientes

    @property
    def months_missing(self) -> int:
        return max(0, AVERAGE_MIN_MONTHS - self.months_used)


def monthly_average(total_cents: int, months: Sequence[Month]) -> MonthlyAverage:
    """Promedio de una cifra que sumó `total_cents` en esos meses.

    Un mes sin esa categoría no aporta a la suma, pero sí cuenta al dividir (CL-13).
    """
    used = len(months)
    enough = used >= AVERAGE_MIN_MONTHS
    return MonthlyAverage(used, average(total_cents, used) if enough else None)


# --- Comparación con el mes anterior (RF-8, plan §3.5) ---


class NoComparison(StrEnum):
    """Por qué no hay con qué comparar."""

    PREVIOUS_INCOMPLETE = "previous_incomplete"
    PREVIOUS_EMPTY = "previous_empty"


def no_comparison_reason(
    chosen: Month, calendar: ReportCalendar
) -> NoComparison | None:
    """None si el mes anterior es comparable."""
    match calendar.status(chosen.previous):
        case MonthStatus.COMPLETE:
            return None
        case MonthStatus.NO_RECORDS:
            return NoComparison.PREVIOUS_EMPTY
        case _:
            return NoComparison.PREVIOUS_INCOMPLETE


@dataclass(frozen=True)
class ComparisonPeriod:
    """Los días del mes anterior contra los que se compara."""

    date_from: date
    date_to: date
    same_days: bool


def previous_period(chosen: Month, today: date) -> ComparisonPeriod:
    """Mes terminado: el anterior completo. Mes en curso: solo los mismos días."""
    previous = chosen.previous
    last = previous.last_day
    in_progress = chosen == Month.of(today)
    if in_progress and today.day < last.day:
        last = last.replace(day=today.day)
    return ComparisonPeriod(previous.first_day, last, same_days=in_progress)


@dataclass(frozen=True)
class Change:
    delta_cents: int
    percent: int | None  # None: no aplica


def change(current_cents: int, previous_cents: int) -> Change:
    """El porcentaje solo existe si antes había algo mayor que cero."""
    delta = current_cents - previous_cents
    return Change(delta, percent(delta, previous_cents) if previous_cents > 0 else None)


def savings_change(current_cents: int, previous_cents: int) -> Change:
    """El ahorro puede ser negativo: se compara solo en pesos."""
    return Change(current_cents - previous_cents, None)


# --- Lo que entrega la base (plan §3.2) ---


@dataclass(frozen=True)
class CategoryInfo:
    """Lo que el reporte necesita saber de una categoría."""

    id: uuid.UUID
    name: str
    kind: CategoryKind
    archived: bool


@dataclass(frozen=True)
class ReportData:
    sums: Sequence[MonthSum]  # hasta el fin del mes elegido
    same_days: Sequence[MonthSum]  # del mes anterior; solo para el mes en curso
    categories: Sequence[CategoryInfo]
    budgets: Sequence[BudgetEntry]
    earliest_start: date | None


# --- Partes del reporte (plan §4.1) ---


@dataclass(frozen=True)
class MonthTotals:
    income_cents: int  # incluye los rendimientos
    yield_cents: int
    expense_cents: int

    @property
    def savings_cents(self) -> int:
        return self.income_cents - self.expense_cents

    @property
    def savings_percent(self) -> int | None:
        """Qué parte de lo que entró ahorré. Sin ingresos no aplica (RF-5)."""
        if self.income_cents <= 0:
            return None
        return percent(self.savings_cents, self.income_cents)


@dataclass(frozen=True)
class Adjustments:
    in_cents: int
    out_cents: int


@dataclass(frozen=True)
class Comparison:
    period: ComparisonPeriod
    income: Change
    expense: Change
    savings: Change


@dataclass(frozen=True)
class AverageTotals:
    """Los importes son None mientras falten meses comparables (RF-9)."""

    months_used: int
    months_missing: int
    income_cents: int | None
    expense_cents: int | None
    savings_cents: int | None


@dataclass(frozen=True)
class CategoryLine:
    """Un renglón de «en qué se fue» o «de dónde entró»."""

    category_id: uuid.UUID | None  # None: los rendimientos
    name: str
    archived: bool
    amount_cents: int
    share_percent: int | None  # None: el total es cero
    change: Change | None  # None: no hay con qué comparar
    average_cents: int | None


@dataclass(frozen=True)
class BudgetSummary:
    items: list[BudgetProgress]
    limit_cents: int
    spent_cents: int
    unbudgeted_cents: int  # lo gastado en categorías sin tope


@dataclass(frozen=True)
class EvolutionPoint:
    month: Month
    status: MonthStatus
    totals: MonthTotals


@dataclass(frozen=True)
class MonthReport:
    month: Month
    first_month: Month
    status: MonthStatus
    date_from: date
    date_to: date
    has_records: bool
    totals: MonthTotals
    adjustments: Adjustments
    comparison: Comparison | None
    no_comparison_reason: NoComparison | None
    average: AverageTotals
    expenses: list[CategoryLine]
    incomes: list[CategoryLine]
    budgets: BudgetSummary
    evolution: list[EvolutionPoint]
    tips: list[Tip]


@dataclass(frozen=True)
class CategoryPoint:
    month: Month
    status: MonthStatus
    amount_cents: int


@dataclass(frozen=True)
class CategoryReport:
    """El detalle de una categoría en un mes (RF-7, plan §4.2)."""

    category: CategoryInfo
    month: Month
    status: MonthStatus
    date_from: date
    date_to: date
    amount_cents: int
    share_percent: int | None
    change: Change | None
    period: ComparisonPeriod | None
    no_comparison_reason: NoComparison | None
    average: MonthlyAverage
    budget: BudgetProgress | None  # None: sin tope, o de ingreso
    evolution: list[CategoryPoint]


# --- Cómo se arma ---


class _Tally:
    """Suma unas filas, sean de un mes, de unos días o de varios meses."""

    def __init__(self, rows: Iterable[MonthSum]) -> None:
        self._amounts: Counter[tuple[MovementType, uuid.UUID | None]] = Counter()
        self._adjustments: Counter[AdjustmentDirection | None] = Counter()
        self.expense_counts: Counter[uuid.UUID | None] = Counter()
        for row in rows:
            if row.type in _RECORD_TYPES:
                self._amounts[row.type, row.category_id] += row.amount_cents
                if row.type is MovementType.EXPENSE:
                    self.expense_counts[row.category_id] += row.count
            elif row.type is MovementType.ADJUSTMENT:
                self._adjustments[row.adjustment_direction] += row.amount_cents

    def amount(self, movement_type: MovementType, category_id: uuid.UUID | None) -> int:
        return self._amounts[movement_type, category_id]

    def _total(self, movement_type: MovementType) -> int:
        return sum(
            amount
            for (kind, _), amount in self._amounts.items()
            if kind is movement_type
        )

    @property
    def totals(self) -> MonthTotals:
        yields = self._total(MovementType.YIELD)
        return MonthTotals(
            income_cents=self._total(MovementType.INCOME) + yields,
            yield_cents=yields,
            expense_cents=self._total(MovementType.EXPENSE),
        )

    @property
    def adjustments(self) -> Adjustments:
        return Adjustments(
            in_cents=self._adjustments[AdjustmentDirection.IN],
            out_cents=self._adjustments[AdjustmentDirection.OUT],
        )


class _MonthFacts:
    """El mes elegido, su mes anterior y su promedio: la base de todo reporte."""

    def __init__(self, month: Month, today: date, data: ReportData) -> None:
        self.month = month
        self.data = data
        self.calendar = ReportCalendar.build(data.sums, data.earliest_start, today)
        self.status = self.calendar.status(month)
        in_progress = self.status is MonthStatus.IN_PROGRESS
        self.date_to = today if in_progress else month.last_day
        self.chosen = self.tally_of(month)

        self.average_months = self.calendar.average_months(month)
        self.history = self.tally_of(*self.average_months)

        self.no_comparison_reason = no_comparison_reason(month, self.calendar)
        self.period: ComparisonPeriod | None = None
        self.previous: _Tally | None = None
        if self.no_comparison_reason is None:
            self.period = previous_period(month, today)
            self.previous = (
                _Tally(data.same_days)
                if self.period.same_days
                else self.tally_of(month.previous)
            )

    def tally_of(self, *months: Month) -> _Tally:
        return _Tally(row for row in self.data.sums if row.month in months)

    @property
    def first_month(self) -> Month:
        """El primero que se ofrece (RF-4). Sin cuentas, solo el mes en curso."""
        start = self.data.earliest_start
        return Month.of(start) if start else self.calendar.current

    @property
    def evolution_months(self) -> list[Month]:
        """El elegido y los 5 anteriores, sin pasar del primero (RF-10)."""
        months = []
        month = self.month
        while month >= self.first_month and len(months) < EVOLUTION_MONTHS:
            months.append(month)
            month = month.previous
        return months[::-1]

    def average(self, total_cents: int) -> int | None:
        return monthly_average(total_cents, self.average_months).amount_cents

    def line(
        self,
        movement_type: MovementType,
        category: CategoryInfo | None,
        total_cents: int,
    ) -> CategoryLine:
        category_id = category.id if category else None
        amount = self.chosen.amount(movement_type, category_id)
        return CategoryLine(
            category_id=category_id,
            name=category.name if category else YIELD_NAME,
            archived=category.archived if category else False,
            amount_cents=amount,
            share_percent=percent(amount, total_cents) if total_cents else None,
            change=(
                change(amount, self.previous.amount(movement_type, category_id))
                if self.previous
                else None
            ),
            average_cents=self.average(self.history.amount(movement_type, category_id)),
        )

    def budget(self, category: CategoryInfo) -> BudgetProgress | None:
        if category.kind is not CategoryKind.EXPENSE:
            return None
        limit = budget_in(self.data.budgets, category.id, self.month)
        if limit is None:
            return None
        spent = self.chosen.amount(MovementType.EXPENSE, category.id)
        return BudgetProgress(
            category.id, category.name, category.archived, spent, limit
        )


def _sorted_lines(lines: Iterable[CategoryLine]) -> list[CategoryLine]:
    """Con algo en alguno de los dos periodos, de mayor a menor (RF-6, RF-8).

    Una que bajó a cero también es un cambio: queda al final.
    """
    moved = [
        line
        for line in lines
        if line.amount_cents or (line.change and line.change.delta_cents)
    ]
    return sorted(moved, key=lambda line: (-line.amount_cents, alpha_key(line.name)))


def _comparison(facts: _MonthFacts) -> Comparison | None:
    if facts.period is None or facts.previous is None:
        return None
    now, before = facts.chosen.totals, facts.previous.totals
    return Comparison(
        period=facts.period,
        income=change(now.income_cents, before.income_cents),
        expense=change(now.expense_cents, before.expense_cents),
        savings=savings_change(now.savings_cents, before.savings_cents),
    )


def _average_totals(facts: _MonthFacts) -> AverageTotals:
    sums = facts.history.totals
    expense = monthly_average(sums.expense_cents, facts.average_months)
    return AverageTotals(
        months_used=expense.months_used,
        months_missing=expense.months_missing,
        income_cents=facts.average(sums.income_cents),
        expense_cents=expense.amount_cents,
        savings_cents=facts.average(sums.savings_cents),
    )


def _budget_summary(facts: _MonthFacts) -> BudgetSummary:
    items = by_usage(
        item for category in facts.data.categories if (item := facts.budget(category))
    )
    spent = sum(item.spent_cents for item in items)
    return BudgetSummary(
        items=items,
        limit_cents=sum(item.limit_cents for item in items),
        spent_cents=spent,
        unbudgeted_cents=facts.chosen.totals.expense_cents - spent,
    )


def _tips(facts: _MonthFacts, budgets: BudgetSummary) -> list[Tip]:
    """Le cuenta a las reglas solo lo que necesitan saber (RF-13)."""
    totals = facts.chosen.totals
    in_progress = facts.status is MonthStatus.IN_PROGRESS
    months_used = len(facts.average_months)
    spending = [
        CategorySpending(
            category.id,
            category.name,
            spent_cents=facts.chosen.amount(MovementType.EXPENSE, category.id),
            past_cents=facts.history.amount(MovementType.EXPENSE, category.id),
        )
        for category in facts.data.categories
        if months_used >= AVERAGE_MIN_MONTHS
    ]
    return build_tips(
        TipFacts(
            days_left=(
                (facts.month.last_day - facts.date_to).days if in_progress else None
            ),
            income_cents=totals.income_cents,
            expense_cents=totals.expense_cents,
            budgets=budgets.items,
            expense_counts=facts.chosen.expense_counts,
            outgoing_adjustments_cents=facts.chosen.adjustments.out_cents,
            spending=spending,
            months_used=months_used,
        )
    )


def build_month_report(month: Month, today: date, data: ReportData) -> MonthReport:
    """Todo el reporte de un mes que no es futuro (RF-4)."""
    facts = _MonthFacts(month, today, data)
    totals = facts.chosen.totals
    budgets = _budget_summary(facts)
    expense, income = MovementType.EXPENSE, MovementType.INCOME
    return MonthReport(
        month=month,
        first_month=facts.first_month,
        status=facts.status,
        date_from=month.first_day,
        date_to=facts.date_to,
        has_records=month in facts.calendar.recorded,
        totals=totals,
        adjustments=facts.chosen.adjustments,
        comparison=_comparison(facts),
        no_comparison_reason=facts.no_comparison_reason,
        average=_average_totals(facts),
        expenses=_sorted_lines(
            facts.line(expense, category, totals.expense_cents)
            for category in data.categories
            if category.kind is CategoryKind.EXPENSE
        ),
        incomes=_sorted_lines(
            [
                *(
                    facts.line(income, category, totals.income_cents)
                    for category in data.categories
                    if category.kind is CategoryKind.INCOME
                ),
                facts.line(MovementType.YIELD, None, totals.income_cents),
            ]
        ),
        budgets=budgets,
        evolution=[
            EvolutionPoint(m, facts.calendar.status(m), facts.tally_of(m).totals)
            for m in facts.evolution_months
        ],
        tips=_tips(facts, budgets),
    )


def build_category_report(
    category: CategoryInfo, month: Month, today: date, data: ReportData
) -> CategoryReport:
    """El detalle de una categoría en un mes que no es futuro (RF-7)."""
    facts = _MonthFacts(month, today, data)
    totals = facts.chosen.totals
    if category.kind is CategoryKind.EXPENSE:
        movement_type, total = MovementType.EXPENSE, totals.expense_cents
    else:
        movement_type, total = MovementType.INCOME, totals.income_cents
    line = facts.line(movement_type, category, total)
    return CategoryReport(
        category=category,
        month=month,
        status=facts.status,
        date_from=month.first_day,
        date_to=facts.date_to,
        amount_cents=line.amount_cents,
        share_percent=line.share_percent,
        change=line.change,
        period=facts.period,
        no_comparison_reason=facts.no_comparison_reason,
        average=monthly_average(
            facts.history.amount(movement_type, category.id), facts.average_months
        ),
        budget=facts.budget(category),
        evolution=[
            CategoryPoint(
                m,
                facts.calendar.status(m),
                facts.tally_of(m).amount(movement_type, category.id),
            )
            for m in facts.evolution_months
        ],
    )
