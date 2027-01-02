"""Casos de uso de categorías (RF-6)."""

import uuid
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy.orm import Session

from finanzas.db.models import Category
from finanzas.db.repositories import budgets as budgets_repo
from finanzas.db.repositories import categories as repo
from finanzas.domain.budgets import budget_in
from finanzas.domain.categories import CategoryKind
from finanzas.domain.dates import Clock
from finanzas.domain.errors import Conflict, NotFound
from finanzas.domain.months import Month
from finanzas.domain.text import CATEGORY_NAME_MAX, alpha_key, normalize_name

USAGE_WINDOW_DAYS = 90  # contando hoy (plan 002 §5.3)
_KIND_ORDER = list(CategoryKind)  # gasto primero, luego ingreso


def get_category(
    session: Session, owner_id: uuid.UUID, category_id: uuid.UUID
) -> Category:
    category = repo.get_owned(session, owner_id, category_id)
    if category is None:
        raise NotFound("resource_not_found", field="category_id")
    return category


def get_category_for_update(
    session: Session, owner_id: uuid.UUID, category_id: uuid.UUID
) -> Category:
    """Como get_category, pero nadie más la cambia hasta que esto termine."""
    category = repo.get_owned_for_update(session, owner_id, category_id)
    if category is None:
        raise NotFound("resource_not_found", field="category_id")
    return category


def list_categories(
    session: Session,
    owner_id: uuid.UUID,
    kind: CategoryKind | None = None,
    include_archived: bool = False,
) -> list[Category]:
    return repo.list_owned(session, owner_id, kind, include_archived)


def _normalized_unique_name(
    session: Session,
    owner_id: uuid.UUID,
    kind: CategoryKind,
    name: str,
    exclude_id: uuid.UUID | None = None,
) -> tuple[str, str]:
    shown, name_key = normalize_name(name, field="name", max_length=CATEGORY_NAME_MAX)
    if repo.name_taken(session, owner_id, kind, name_key, exclude_id):
        raise Conflict("duplicate_category_name", field="name")
    return shown, name_key


def create_category(
    session: Session,
    owner_id: uuid.UUID,
    clock: Clock,
    *,
    name: str,
    kind: CategoryKind,
) -> Category:
    shown, name_key = _normalized_unique_name(session, owner_id, kind, name)
    category = Category(
        id=uuid.uuid4(),
        owner_id=owner_id,
        name=shown,
        name_key=name_key,
        kind=kind,
        created_at=clock.now(),
    )
    session.add(category)
    session.commit()
    return category


def rename_category(
    session: Session, owner_id: uuid.UUID, category_id: uuid.UUID, *, name: str
) -> Category:
    """Renombra (RF-6). La clase nunca cambia: alteraría los totales históricos."""
    category = get_category(session, owner_id, category_id)
    category.name, category.name_key = _normalized_unique_name(
        session, owner_id, category.kind, name, exclude_id=category.id
    )
    session.commit()
    return category


def archive_category(
    session: Session, owner_id: uuid.UUID, clock: Clock, category_id: uuid.UUID
) -> Category:
    """Deja de ofrecerse en movimientos nuevos; los existentes la conservan (RF-6).

    Si tiene tope, vale hasta el fin de este mes (003 RF-11).
    """
    category = get_category_for_update(session, owner_id, category_id)
    if category.archived_at is not None:
        raise Conflict("already_archived")
    now, current = clock.now(), Month.of(clock.today())
    category.archived_at = now
    budgets = budgets_repo.list_owned(session, owner_id)
    if budget_in(budgets, category.id, current) is not None:
        budgets_repo.save(session, owner_id, category.id, current.next, None, now)
    session.commit()
    return category


def unarchive_category(
    session: Session, owner_id: uuid.UUID, category_id: uuid.UUID
) -> Category:
    category = get_category(session, owner_id, category_id)
    if category.archived_at is None:
        raise Conflict("not_archived")
    category.archived_at = None
    session.commit()
    return category


def delete_category(
    session: Session, owner_id: uuid.UUID, category_id: uuid.UUID
) -> None:
    """Borra una categoría que NUNCA se usó (RF-6, plan §3.8). Si se usó, se archiva.

    Un tope no cuenta como uso: se borra con ella (003 RF-11).
    """
    category = get_category_for_update(session, owner_id, category_id)
    if repo.used_by_movements(session, owner_id, category.id):
        raise Conflict("category_in_use")
    budgets_repo.delete_all(session, owner_id, category.id)
    session.delete(category)
    session.commit()


@dataclass(frozen=True)
class CategoryUsage:
    id: uuid.UUID
    name: str
    kind: CategoryKind
    uses_last_90_days: int


def category_usage(
    session: Session,
    owner_id: uuid.UUID,
    clock: Clock,
    kind: CategoryKind | None = None,
) -> list[CategoryUsage]:
    """Categorías activas, las más usadas en los últimos 90 días primero (RF-28).

    Empates y sin uso: orden alfabético sin tildes ni mayúsculas; el id deja el
    orden fijo aunque dos nombres solo difieran en las tildes. Sin `kind`, ambas
    clases, cada una con su orden.
    """
    today = clock.today()
    since = today - timedelta(days=USAGE_WINDOW_DAYS - 1)
    rows = repo.usage_counts(session, owner_id, kind, since, today)
    items = [CategoryUsage(row.id, row.name, row.kind, row.uses) for row in rows]
    return sorted(
        items,
        key=lambda item: (
            _KIND_ORDER.index(item.kind),
            -item.uses_last_90_days,
            alpha_key(item.name),
            str(item.id),
        ),
    )
