"""Consultas del reporte, siempre limitadas al dueño (RNF-4, plan 003 §3.2).

La base solo suma; qué significa cada suma lo decide domain/reports.py (DT-2).
"""

import uuid
from datetime import date

from sqlalchemy import BigInteger, Integer, cast, extract, func, select
from sqlalchemy.orm import Session

from finanzas.db.models import Account, Movement
from finanzas.domain.months import Month
from finanzas.domain.movements import MovementType
from finanzas.domain.reports import MonthSum


def month_sums(
    session: Session,
    owner_id: uuid.UUID,
    *,
    date_to: date,
    date_from: date | None = None,
) -> list[MonthSum]:
    """Movimientos vigentes sumados por mes, tipo, categoría y dirección.

    Sin transferencias: no son gasto ni ingreso. Los extremos se incluyen.
    """
    year = cast(extract("year", Movement.date), Integer)
    month = cast(extract("month", Movement.date), Integer)
    group = (
        year,
        month,
        Movement.type,
        Movement.category_id,
        Movement.adjustment_direction,
    )
    # SUM de BIGINT devuelve NUMERIC en PostgreSQL: se vuelve a BIGINT (entero exacto).
    total = cast(func.sum(Movement.amount_cents), BigInteger)
    query = (
        select(*group, total, func.count())
        .where(
            Movement.owner_id == owner_id,
            Movement.voided_at.is_(None),
            Movement.type != MovementType.TRANSFER,
            Movement.date <= date_to,
        )
        .group_by(*group)
    )
    if date_from is not None:
        query = query.where(Movement.date >= date_from)
    return [MonthSum(Month(row[0], row[1]), *row[2:]) for row in session.execute(query)]


def earliest_start(session: Session, owner_id: uuid.UUID) -> date | None:
    """Inicio de la cuenta más antigua, también si está archivada (RF-2)."""
    return session.scalar(
        select(func.min(Account.start_date)).where(Account.owner_id == owner_id)
    )
