"""003 T14: la base entrega los movimientos ya sumados (RF-1, RNF-4, plan 003 §3.2)."""

import uuid
from collections.abc import Callable
from datetime import date

import pytest
from sqlalchemy.orm import Session

from finanzas.db.models import Account, Category, Movement, User
from finanzas.db.repositories import reports as repo
from finanzas.domain.categories import CategoryKind
from finanzas.domain.dates import FixedClock
from finanzas.domain.months import Month
from finanzas.domain.movements import AdjustmentDirection, MovementType
from finanzas.domain.reports import MonthSum

T, Way = MovementType, AdjustmentDirection
JAN, FEB = Month(2027, 1), Month(2027, 2)
MakeMovement = Callable[..., Movement]


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock("2027-03-10T10:00:00-05:00")


def by_key(
    rows: list[MonthSum],
) -> dict[tuple[Month, str, uuid.UUID | None, str | None], tuple[int, int]]:
    """{(mes, tipo, categoría, dirección): (suma, cuántos)}, sin repetidos."""
    result = {
        (r.month, r.type, r.category_id, r.adjustment_direction): (
            r.amount_cents,
            r.count,
        )
        for r in rows
    }
    assert len(result) == len(rows)
    return result


def test_sums_and_counts_by_month_type_category_and_direction(
    db_session: Session,
    owner_a: User,
    make_movement: MakeMovement,
    make_category: Callable[..., Category],
) -> None:
    food, rent = make_category(owner_a), make_category(owner_a)
    salary = make_category(owner_a, CategoryKind.INCOME)
    for day, amount in ((1, 100), (31, 250)):  # los dos extremos del mes
        make_movement(
            owner_a, category=food, amount_cents=amount, on=date(2027, 1, day)
        )
    make_movement(owner_a, category=food, amount_cents=7, on=date(2027, 2, 1))
    make_movement(owner_a, category=rent, amount_cents=900, on=date(2027, 1, 5))
    make_movement(
        owner_a, T.INCOME, category=salary, amount_cents=5000, on=date(2027, 1, 5)
    )
    make_movement(owner_a, T.YIELD, amount_cents=3, on=date(2027, 1, 5))
    for way, amount in ((Way.IN, 10), (Way.OUT, 20), (Way.OUT, 30)):
        make_movement(
            owner_a,
            T.ADJUSTMENT,
            amount_cents=amount,
            adjustment_direction=way,
            on=date(2027, 1, 5),
        )

    rows = repo.month_sums(db_session, owner_a.id, date_to=FEB.last_day)

    assert by_key(rows) == {
        (JAN, T.EXPENSE, food.id, None): (350, 2),
        (FEB, T.EXPENSE, food.id, None): (7, 1),
        (JAN, T.EXPENSE, rent.id, None): (900, 1),
        (JAN, T.INCOME, salary.id, None): (5000, 1),
        (JAN, T.YIELD, None, None): (3, 1),
        (JAN, T.ADJUSTMENT, None, Way.IN): (10, 1),
        (JAN, T.ADJUSTMENT, None, Way.OUT): (50, 2),
    }
    assert all(type(r.amount_cents) is int for r in rows)  # entero, nunca Decimal


def test_voided_transfers_and_later_months_are_left_out(
    db_session: Session, clock: FixedClock, owner_a: User, make_movement: MakeMovement
) -> None:
    make_movement(owner_a, on=date(2027, 1, 5)).voided_at = clock.now()
    make_movement(owner_a, T.TRANSFER, on=date(2027, 1, 5))
    make_movement(owner_a, on=date(2027, 2, 1))  # posterior al mes elegido
    db_session.flush()
    assert repo.month_sums(db_session, owner_a.id, date_to=JAN.last_day) == []


def test_the_same_days_are_cut_on_the_given_day(
    db_session: Session,
    owner_a: User,
    make_movement: MakeMovement,
    make_category: Callable[..., Category],
) -> None:
    food = make_category(owner_a)
    for day, amount in (
        (date(2027, 1, 31), 1),  # el día antes del periodo
        (date(2027, 2, 1), 10),
        (date(2027, 2, 10), 100),
        (date(2027, 2, 11), 1000),  # el día después
    ):
        make_movement(owner_a, category=food, amount_cents=amount, on=day)
    rows = repo.month_sums(
        db_session, owner_a.id, date_from=date(2027, 2, 1), date_to=date(2027, 2, 10)
    )
    assert rows == [MonthSum(FEB, T.EXPENSE, food.id, None, 110, 2)]


def test_earliest_start_also_counts_archived_accounts(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_account: Callable[..., Account],
) -> None:
    assert repo.earliest_start(db_session, owner_a.id) is None
    make_account(owner_a, start_date=date(2027, 2, 3))
    old = make_account(owner_a, start_date=date(2027, 1, 10))
    old.archived_at = clock.now()
    db_session.flush()
    assert repo.earliest_start(db_session, owner_a.id) == date(2027, 1, 10)


def test_each_user_only_gets_their_own(
    db_session: Session,
    owner_a: User,
    owner_b: User,
    make_movement: MakeMovement,
    make_account: Callable[..., Account],
) -> None:
    for owner, amount, start in (
        (owner_a, 100, date(2027, 1, 1)),
        (owner_b, 999, date(2026, 12, 1)),
    ):
        account = make_account(owner, start_date=start)
        make_movement(
            owner, from_account=account, amount_cents=amount, on=date(2027, 1, 5)
        )
    for owner, amount, start in (
        (owner_a, 100, date(2027, 1, 1)),
        (owner_b, 999, date(2026, 12, 1)),
    ):
        [row] = repo.month_sums(db_session, owner.id, date_to=JAN.last_day)
        assert row.amount_cents == amount
        assert repo.earliest_start(db_session, owner.id) == start
