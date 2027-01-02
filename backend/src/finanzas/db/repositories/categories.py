"""Consultas de categorías, siempre limitadas al dueño (RNF-5)."""

import uuid
from datetime import date

from sqlalchemy import Row, and_, exists, func, select
from sqlalchemy.orm import Session

from finanzas.db.models import Category, Movement, MovementVersion
from finanzas.domain.categories import CategoryKind


def get_owned(
    session: Session, owner_id: uuid.UUID, category_id: uuid.UUID
) -> Category | None:
    """La categoría si existe Y es del dueño; si es de otro, como si no existiera."""
    return session.scalar(
        select(Category).where(
            Category.id == category_id, Category.owner_id == owner_id
        )
    )


def get_owned_for_update(
    session: Session, owner_id: uuid.UUID, category_id: uuid.UUID
) -> Category | None:
    """Como get_owned, pero bloquea la fila hasta el fin de la transacción.

    Cambiar su tope, archivarla y borrarla esperan su turno (DT-6).
    """
    return session.scalar(
        select(Category)
        .where(Category.id == category_id, Category.owner_id == owner_id)
        .with_for_update()
    )


def name_taken(
    session: Session,
    owner_id: uuid.UUID,
    kind: CategoryKind,
    name_key: str,
    exclude_id: uuid.UUID | None = None,
) -> bool:
    """¿Otra categoría del dueño, de esa clase, usa ese nombre?"""
    query = select(Category.id).where(
        Category.owner_id == owner_id,
        Category.kind == kind,
        Category.name_key == name_key,
    )
    if exclude_id is not None:
        query = query.where(Category.id != exclude_id)
    return bool(session.scalar(select(exists(query))))


def list_owned(
    session: Session,
    owner_id: uuid.UUID,
    kind: CategoryKind | None,
    include_archived: bool,
) -> list[Category]:
    """Categorías del dueño (activas, salvo que se pidan también las archivadas)."""
    query = select(Category).where(Category.owner_id == owner_id)
    if not include_archived:
        query = query.where(Category.archived_at.is_(None))
    if kind is not None:
        query = query.where(Category.kind == kind)
    return list(session.scalars(query.order_by(Category.name_key, Category.kind)))


def used_by_movements(
    session: Session, owner_id: uuid.UUID, category_id: uuid.UUID
) -> bool:
    """¿Algún movimiento (anulados incluidos) o versión anterior la usa? (plan §3.8)"""
    in_movements = select(Movement.id).where(
        Movement.owner_id == owner_id, Movement.category_id == category_id
    )
    in_versions = select(MovementVersion.id).where(
        MovementVersion.owner_id == owner_id,
        MovementVersion.category_id == category_id,
    )
    return bool(session.scalar(select(exists(in_movements) | exists(in_versions))))


def usage_counts(
    session: Session,
    owner_id: uuid.UUID,
    kind: CategoryKind | None,
    date_from: date,
    date_to: date,
) -> list[Row[tuple[uuid.UUID, str, CategoryKind, int]]]:
    """Categorías activas del dueño con sus movimientos vigentes en el rango.

    LEFT JOIN: las que no se usaron salen con 0 (plan 002 §5.3).
    """
    uses = func.count(Movement.id).label("uses")
    query = (
        select(Category.id, Category.name, Category.kind, uses)
        .outerjoin(
            Movement,
            and_(
                Movement.category_id == Category.id,
                Movement.owner_id == owner_id,  # solo movimientos del dueño
                Movement.voided_at.is_(None),  # solo vigentes
                Movement.date.between(date_from, date_to),
            ),
        )
        .where(Category.owner_id == owner_id, Category.archived_at.is_(None))
        .group_by(Category.id, Category.name, Category.kind)
    )
    if kind is not None:
        query = query.where(Category.kind == kind)
    return list(session.execute(query).all())
