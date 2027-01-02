"""Consultas de topes, siempre limitadas al dueño (RNF-5, plan 003 §2)."""

import uuid
from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from finanzas.db.models import CategoryBudget
from finanzas.domain.budgets import BudgetEntry
from finanzas.domain.months import Month


def list_owned(session: Session, owner_id: uuid.UUID) -> list[BudgetEntry]:
    """Todas las decisiones del dueño; el dominio elige cuál vale en cada mes."""
    query = select(
        CategoryBudget.category_id,
        CategoryBudget.effective_from,
        CategoryBudget.amount_cents,
    ).where(CategoryBudget.owner_id == owner_id)
    return [
        BudgetEntry(category_id, Month.of(effective_from), amount)
        for category_id, effective_from, amount in session.execute(query)
    ]


def save(
    session: Session,
    owner_id: uuid.UUID,
    category_id: uuid.UUID,
    month: Month,
    amount_cents: int | None,
    now: datetime,
) -> None:
    """Crea o reemplaza la fila de ese mes. None = sin tope desde ese mes."""
    budget = session.scalar(
        select(CategoryBudget).where(
            CategoryBudget.owner_id == owner_id,
            CategoryBudget.category_id == category_id,
            CategoryBudget.effective_from == month.first_day,
        )
    )
    if budget is None:
        budget = CategoryBudget(
            id=uuid.uuid4(),
            owner_id=owner_id,
            category_id=category_id,
            effective_from=month.first_day,
            created_at=now,
        )
        session.add(budget)
    budget.amount_cents = amount_cents
    budget.updated_at = now


def delete_after(
    session: Session, owner_id: uuid.UUID, category_id: uuid.UUID, month: Month
) -> None:
    """Borra lo decidido para meses posteriores. Nunca toca los anteriores."""
    session.execute(
        delete(CategoryBudget).where(
            CategoryBudget.owner_id == owner_id,
            CategoryBudget.category_id == category_id,
            CategoryBudget.effective_from > month.first_day,
        )
    )


def delete_all(session: Session, owner_id: uuid.UUID, category_id: uuid.UUID) -> None:
    """Todas las filas de la categoría: solo cuando ella misma se va a borrar."""
    session.execute(
        delete(CategoryBudget).where(
            CategoryBudget.owner_id == owner_id,
            CategoryBudget.category_id == category_id,
        )
    )
