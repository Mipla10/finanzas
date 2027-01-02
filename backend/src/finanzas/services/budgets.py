"""Poner, cambiar y quitar el tope de una categoría (003 RF-11, plan 003 §2.3).

Todo rige desde el mes en curso: los meses terminados conservan el que tenían.
"""

import uuid

from sqlalchemy.orm import Session

from finanzas.db.repositories import budgets as repo
from finanzas.domain.categories import CategoryKind
from finanzas.domain.dates import Clock
from finanzas.domain.errors import Conflict, InvalidData
from finanzas.domain.money import validate_amount
from finanzas.domain.months import Month
from finanzas.services.categories import get_category_for_update


def _from_this_month(
    session: Session,
    owner_id: uuid.UUID,
    clock: Clock,
    category_id: uuid.UUID,
    amount_cents: int | None,
) -> None:
    """Una fila posterior solo viene de archivar: la decisión nueva la reemplaza."""
    current = Month.of(clock.today())
    repo.delete_after(session, owner_id, category_id, current)
    repo.save(session, owner_id, category_id, current, amount_cents, clock.now())
    session.commit()


def set_budget(
    session: Session,
    owner_id: uuid.UUID,
    clock: Clock,
    category_id: uuid.UUID,
    amount_cents: int,
) -> None:
    """Vale desde el mes en curso completo hasta que lo cambie o lo quite."""
    amount = validate_amount(amount_cents)
    category = get_category_for_update(session, owner_id, category_id)
    if category.kind is not CategoryKind.EXPENSE:
        raise InvalidData("budget_only_for_expense", field="category_id")
    if category.archived_at is not None:
        raise Conflict("category_archived", field="category_id")
    _from_this_month(session, owner_id, clock, category.id, amount)


def remove_budget(
    session: Session, owner_id: uuid.UUID, clock: Clock, category_id: uuid.UUID
) -> None:
    """Deja de valer desde el mes en curso. También si está archivada (A-4)."""
    category = get_category_for_update(session, owner_id, category_id)
    _from_this_month(session, owner_id, clock, category.id, None)
