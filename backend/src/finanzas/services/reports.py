"""El reporte de un mes y el detalle de una categoría (003 RF-4 a RF-13).

Solo pide los datos y llama al dominio: no guarda ni calcula nada (plan 003 §3.1).
"""

import uuid
from datetime import date

from sqlalchemy.orm import Session

from finanzas.db.models import Category
from finanzas.db.repositories import budgets as budgets_repo
from finanzas.db.repositories import categories as categories_repo
from finanzas.db.repositories import reports as repo
from finanzas.domain.dates import Clock
from finanzas.domain.months import Month, validate_month
from finanzas.domain.reports import (
    CategoryInfo,
    CategoryReport,
    MonthReport,
    ReportData,
    build_category_report,
    build_month_report,
    previous_period,
)
from finanzas.services.categories import get_category


def _info(category: Category) -> CategoryInfo:
    return CategoryInfo(
        category.id,
        category.name,
        category.kind,
        archived=category.archived_at is not None,
    )


def _load(
    session: Session, owner_id: uuid.UUID, month: Month, today: date
) -> ReportData:
    """Las consultas de plan 003 §3.2, todas de lectura y del dueño."""
    same_days = []
    if month == Month.of(today):
        period = previous_period(month, today)
        same_days = repo.month_sums(
            session, owner_id, date_from=period.date_from, date_to=period.date_to
        )
    categories = categories_repo.list_owned(
        session, owner_id, kind=None, include_archived=True
    )
    return ReportData(
        sums=repo.month_sums(session, owner_id, date_to=month.last_day),
        same_days=same_days,
        categories=[_info(category) for category in categories],
        budgets=budgets_repo.list_owned(session, owner_id),
        earliest_start=repo.earliest_start(session, owner_id),
    )


def get_month_report(
    session: Session, owner_id: uuid.UUID, clock: Clock, month: Month
) -> MonthReport:
    """Se calcula cada vez: corregir un gasto viejo cambia el reporte de su mes."""
    today = clock.today()
    validate_month(month, today=today)
    return build_month_report(month, today, _load(session, owner_id, month, today))


def get_category_report(
    session: Session,
    owner_id: uuid.UUID,
    clock: Clock,
    month: Month,
    category_id: uuid.UUID,
) -> CategoryReport:
    today = clock.today()
    validate_month(month, today=today)
    category = _info(get_category(session, owner_id, category_id))
    data = _load(session, owner_id, month, today)
    return build_category_report(category, month, today, data)
