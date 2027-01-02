"""Esquemas de los reportes (003 RF-4 a RF-13, plan 003 §4.1, §4.2)."""

import datetime as dt
import uuid
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict

from finanzas.domain.budgets import BudgetStatus
from finanzas.domain.categories import CategoryKind
from finanzas.domain.reports import (
    CategoryReport,
    Comparison,
    EvolutionPoint,
    MonthReport,
    MonthStatus,
    NoComparison,
)
from finanzas.domain.tips import TipCode

MonthText = Annotated[str, BeforeValidator(str)]  # el mes viaja como «2027-03»


class ReportModel(BaseModel):
    """Se lee directo de las piezas del dominio, que usan los mismos nombres."""

    model_config = ConfigDict(from_attributes=True)


class MonthTotalsOut(ReportModel):
    income_cents: int  # incluye los rendimientos
    yield_cents: int
    expense_cents: int
    savings_cents: int  # puede ser negativo
    savings_percent: int | None  # null: no entró nada


class AdjustmentsOut(ReportModel):
    """No cuentan como ingreso ni como gasto (RF-5)."""

    in_cents: int
    out_cents: int


class ChangeOut(ReportModel):
    delta_cents: int
    percent: int | None  # null: antes no había nada, o es el ahorro


class PeriodOut(ReportModel):
    """Los días del mes anterior contra los que se compara (RF-8)."""

    date_from: dt.date
    date_to: dt.date
    same_days: bool


class ComparisonOut(PeriodOut):
    income: ChangeOut
    expense: ChangeOut
    savings: ChangeOut

    @classmethod
    def of(cls, comparison: Comparison) -> "ComparisonOut":
        period = comparison.period
        return cls(
            date_from=period.date_from,
            date_to=period.date_to,
            same_days=period.same_days,
            income=ChangeOut.model_validate(comparison.income),
            expense=ChangeOut.model_validate(comparison.expense),
            savings=ChangeOut.model_validate(comparison.savings),
        )


class AverageTotalsOut(ReportModel):
    """Los importes son null mientras falten meses comparables (RF-9)."""

    months_used: int
    months_missing: int
    income_cents: int | None
    expense_cents: int | None
    savings_cents: int | None


class CategoryLineOut(ReportModel):
    category_id: uuid.UUID | None  # null: los rendimientos
    name: str
    archived: bool
    amount_cents: int
    share_percent: int | None
    change: ChangeOut | None
    average_cents: int | None


class BudgetProgressOut(ReportModel):
    category_id: uuid.UUID
    name: str
    archived: bool
    spent_cents: int
    limit_cents: int
    used_percent: int
    remaining_cents: int  # negativo: por cuánto me pasé
    status: BudgetStatus


class BudgetSummaryOut(ReportModel):
    items: list[BudgetProgressOut]
    limit_cents: int
    spent_cents: int
    unbudgeted_cents: int  # lo gastado en categorías sin tope


class EvolutionPointOut(BaseModel):
    month: MonthText
    status: MonthStatus
    income_cents: int
    expense_cents: int
    savings_cents: int

    @classmethod
    def of(cls, point: EvolutionPoint) -> "EvolutionPointOut":
        return cls(
            month=point.month,
            status=point.status,
            income_cents=point.totals.income_cents,
            expense_cents=point.totals.expense_cents,
            savings_cents=point.totals.savings_cents,
        )


class TipOut(ReportModel):
    """Código y datos: la frase la arma la web (DT-5)."""

    code: TipCode
    category_id: uuid.UUID | None
    name: str | None
    amount_cents: int | None
    percent: int | None
    days_left: int | None  # 0 = es el último día


class MonthReportOut(BaseModel):
    month: MonthText
    first_month: MonthText  # el primero que se puede consultar
    status: MonthStatus
    date_from: dt.date
    date_to: dt.date  # hoy, si el mes no ha terminado
    has_records: bool
    totals: MonthTotalsOut
    adjustments: AdjustmentsOut
    comparison: ComparisonOut | None
    no_comparison_reason: NoComparison | None
    average: AverageTotalsOut
    expenses: list[CategoryLineOut]
    incomes: list[CategoryLineOut]
    budgets: BudgetSummaryOut
    evolution: list[EvolutionPointOut]
    tips: list[TipOut]

    @classmethod
    def of(cls, report: MonthReport) -> "MonthReportOut":
        return cls(
            month=report.month,
            first_month=report.first_month,
            status=report.status,
            date_from=report.date_from,
            date_to=report.date_to,
            has_records=report.has_records,
            totals=MonthTotalsOut.model_validate(report.totals),
            adjustments=AdjustmentsOut.model_validate(report.adjustments),
            comparison=ComparisonOut.of(report.comparison)
            if report.comparison is not None
            else None,
            no_comparison_reason=report.no_comparison_reason,
            average=AverageTotalsOut.model_validate(report.average),
            expenses=[CategoryLineOut.model_validate(e) for e in report.expenses],
            incomes=[CategoryLineOut.model_validate(i) for i in report.incomes],
            budgets=BudgetSummaryOut.model_validate(report.budgets),
            evolution=[EvolutionPointOut.of(point) for point in report.evolution],
            tips=[TipOut.model_validate(tip) for tip in report.tips],
        )


class CategoryInfoOut(ReportModel):
    id: uuid.UUID
    name: str
    kind: CategoryKind
    archived: bool


class MonthlyAverageOut(ReportModel):
    months_used: int
    months_missing: int
    amount_cents: int | None  # null mientras falten meses comparables


class CategoryPointOut(ReportModel):
    month: MonthText
    status: MonthStatus
    amount_cents: int


class CategoryReportOut(BaseModel):
    """El detalle de una categoría. Sus movimientos se piden a GET /movements."""

    category: CategoryInfoOut
    month: MonthText
    status: MonthStatus
    date_from: dt.date
    date_to: dt.date
    amount_cents: int
    share_percent: int | None
    change: ChangeOut | None
    comparison: PeriodOut | None  # contra qué días es `change`
    no_comparison_reason: NoComparison | None
    average: MonthlyAverageOut
    budget: BudgetProgressOut | None  # null: sin tope, o de ingreso
    evolution: list[CategoryPointOut]

    @classmethod
    def of(cls, report: CategoryReport) -> "CategoryReportOut":
        return cls(
            category=CategoryInfoOut.model_validate(report.category),
            month=report.month,
            status=report.status,
            date_from=report.date_from,
            date_to=report.date_to,
            amount_cents=report.amount_cents,
            share_percent=report.share_percent,
            change=ChangeOut.model_validate(report.change) if report.change else None,
            comparison=PeriodOut.model_validate(report.period)
            if report.period
            else None,
            no_comparison_reason=report.no_comparison_reason,
            average=MonthlyAverageOut.model_validate(report.average),
            budget=BudgetProgressOut.model_validate(report.budget)
            if report.budget
            else None,
            evolution=[CategoryPointOut.model_validate(p) for p in report.evolution],
        )
