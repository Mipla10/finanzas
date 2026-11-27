"""002 T9: uso de categorías en los últimos 90 días (RF-28, plan 002 §5.3).

Hoy (reloj fijo) es 2026-11-23: la ventana va del 2026-08-26 (hoy − 89) a hoy.
"""

from collections.abc import Callable
from datetime import date, timedelta

from sqlalchemy.orm import Session

from finanzas.db.models import Account, Category, Movement, User
from finanzas.domain.accounts import AccountType
from finanzas.domain.categories import CategoryKind
from finanzas.domain.dates import FixedClock
from finanzas.domain.movements import MovementType
from finanzas.services.categories import category_usage

EXPENSE, INCOME = CategoryKind.EXPENSE, CategoryKind.INCOME
OLD_START = date(2026, 1, 1)  # cuentas que admiten movimientos viejos


def usage(
    session: Session, owner: User, clock: FixedClock, kind: CategoryKind | None = None
) -> list[tuple[str, int]]:
    return [
        (item.name, item.uses_last_90_days)
        for item in category_usage(session, owner.id, clock, kind)
    ]


def test_orders_by_uses_descending(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_category: Callable[..., Category],
    make_movement: Callable[..., Movement],
) -> None:
    food = make_category(owner_a, name="Alimentación")
    transport = make_category(owner_a, name="Transporte")
    for _ in range(3):
        make_movement(owner_a, category=transport)
    make_movement(owner_a, category=food)
    assert usage(db_session, owner_a, clock) == [("Transporte", 3), ("Alimentación", 1)]


def test_ties_and_unused_go_alphabetically_ignoring_accents_and_case(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_category: Callable[..., Category],
    make_movement: Callable[..., Movement],
) -> None:
    for name in ["entretenimiento", "Ñapa", "Educación", "Nómina", "Zapatos"]:
        make_category(owner_a, name=name)
    bills = make_category(owner_a, name="Servicios")
    home = make_category(owner_a, name="Arriendo")
    make_movement(owner_a, category=bills)
    make_movement(owner_a, category=home)
    assert usage(db_session, owner_a, clock) == [
        ("Arriendo", 1),
        ("Servicios", 1),
        ("Educación", 0),
        ("entretenimiento", 0),
        ("Nómina", 0),
        ("Ñapa", 0),
        ("Zapatos", 0),
    ]


def test_window_counts_89_days_ago_but_not_90(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_account: Callable[..., Account],
    make_category: Callable[..., Category],
    make_movement: Callable[..., Movement],
) -> None:
    bank = make_account(owner_a, AccountType.BANK, start_date=OLD_START)
    edge = make_category(owner_a, name="Borde")
    outside = make_category(owner_a, name="Fuera")
    today = clock.today()
    make_movement(owner_a, category=edge, from_account=bank, on=today)
    make_movement(
        owner_a, category=edge, from_account=bank, on=today - timedelta(days=89)
    )
    make_movement(
        owner_a, category=outside, from_account=bank, on=today - timedelta(days=90)
    )
    assert usage(db_session, owner_a, clock) == [("Borde", 2), ("Fuera", 0)]


def test_window_moves_with_the_clock(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_category: Callable[..., Category],
    make_movement: Callable[..., Movement],
) -> None:
    food = make_category(owner_a, name="Alimentación")
    make_movement(owner_a, category=food)
    clock.advance(timedelta(days=89))
    assert usage(db_session, owner_a, clock) == [("Alimentación", 1)]
    clock.advance(timedelta(days=1))
    assert usage(db_session, owner_a, clock) == [("Alimentación", 0)]


def test_voided_movements_do_not_count(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_category: Callable[..., Category],
    make_movement: Callable[..., Movement],
) -> None:
    food = make_category(owner_a, name="Alimentación")
    make_movement(owner_a, category=food)
    voided = make_movement(owner_a, category=food)
    voided.voided_at = clock.now()
    db_session.flush()
    assert usage(db_session, owner_a, clock) == [("Alimentación", 1)]


def test_archived_categories_do_not_appear(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_category: Callable[..., Category],
    make_movement: Callable[..., Movement],
) -> None:
    old = make_category(owner_a, name="Vieja")
    make_movement(owner_a, category=old)
    old.archived_at = clock.now()
    make_category(owner_a, name="Activa")
    db_session.flush()
    assert usage(db_session, owner_a, clock) == [("Activa", 0)]


def test_filter_by_kind_and_both_kinds_grouped(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_category: Callable[..., Category],
    make_movement: Callable[..., Movement],
) -> None:
    make_category(owner_a, EXPENSE, name="Alimentación")
    bonus = make_category(owner_a, INCOME, name="Bonos")
    make_category(owner_a, INCOME, name="Arriendos recibidos")
    make_movement(owner_a, MovementType.INCOME, category=bonus)

    assert usage(db_session, owner_a, clock, EXPENSE) == [("Alimentación", 0)]
    assert usage(db_session, owner_a, clock, INCOME) == [
        ("Bonos", 1),
        ("Arriendos recibidos", 0),
    ]
    # Sin kind: ambas clases, primero gasto y luego ingreso, cada una en su orden.
    assert usage(db_session, owner_a, clock) == [
        ("Alimentación", 0),
        ("Bonos", 1),
        ("Arriendos recibidos", 0),
    ]
    items = category_usage(db_session, owner_a.id, clock, None)
    assert [item.kind for item in items] == [EXPENSE, INCOME, INCOME]


def test_same_name_except_accents_has_a_stable_order(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_category: Callable[..., Category],
) -> None:
    first = make_category(owner_a, name="Educación")
    second = make_category(owner_a, name="Educacion")
    expected = sorted([first, second], key=lambda c: str(c.id))
    items = category_usage(db_session, owner_a.id, clock, None)
    assert [item.id for item in items] == [c.id for c in expected]


def test_without_active_categories_gives_an_empty_list(
    db_session: Session, clock: FixedClock, owner_a: User
) -> None:
    assert usage(db_session, owner_a, clock) == []


def test_only_the_owner_categories_and_movements_count(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    owner_b: User,
    make_category: Callable[..., Category],
    make_movement: Callable[..., Movement],
) -> None:
    mine = make_category(owner_a, name="Mía")
    make_category(owner_b, name="De otro")
    make_movement(owner_a, category=mine)
    assert usage(db_session, owner_a, clock) == [("Mía", 1)]
