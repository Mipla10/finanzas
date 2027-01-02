"""003 T12 y T13: topes en el tiempo (RF-11, plan 003 §2.3)."""

import uuid
from collections.abc import Callable
from datetime import timedelta
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from finanzas.db.models import Category, CategoryBudget, Movement, User
from finanzas.db.repositories import budgets as repo
from finanzas.domain.budgets import budget_in
from finanzas.domain.categories import CategoryKind
from finanzas.domain.dates import FixedClock
from finanzas.domain.errors import Conflict, DomainError, InvalidData, NotFound
from finanzas.domain.months import Month
from finanzas.services import budgets as service
from finanzas.services import categories as categories_service

JAN, FEB, MAR, APR, DEC = (Month(2027, n) for n in (1, 2, 3, 4, 12))
MakeCategory = Callable[..., Category]


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock("2027-01-15T10:00:00-05:00")


@pytest.fixture
def food(owner_a: User, make_category: MakeCategory) -> Category:
    return make_category(owner_a, name="Comida Prueba")


@pytest.fixture
def go_to(clock: FixedClock) -> Callable[[Month], None]:
    """Avanza el reloj hasta el día 15 de ese mes."""

    def advance(month: Month) -> None:
        clock.advance(month.first_day.replace(day=15) - clock.today())

    return advance


GoTo = Callable[[Month], None]


def in_force(session: Session, category: Category, *months: Month) -> list[int | None]:
    """El tope que vale en cada mes, leído de la base."""
    session.expire_all()
    entries = repo.list_owned(session, category.owner_id)
    return [budget_in(entries, category.id, month) for month in months]


def rows(session: Session) -> list[tuple[Any, ...]]:
    session.expire_all()
    query = select(CategoryBudget).order_by(CategoryBudget.effective_from)
    return [(b.effective_from, b.amount_cents) for b in session.scalars(query)]


def expect(
    error: type[DomainError], code: str, field: str | None, call: Callable[[], Any]
) -> None:
    with pytest.raises(error) as caught:
        call()
    assert (caught.value.code, caught.value.field) == (code, field)


# --- T12: poner, cambiar y quitar ---


def test_a_budget_rules_from_the_current_month_on(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category
) -> None:
    service.set_budget(db_session, owner_a.id, clock, food.id, 40000000)
    assert in_force(db_session, food, Month(2026, 12), JAN, DEC) == [
        None,
        40000000,
        40000000,
    ]


@pytest.mark.parametrize("amount", [0, -1])
def test_s003_cl_26_zero_or_negative_is_rejected(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category, amount: int
) -> None:
    expect(
        InvalidData,
        "amount_not_positive",
        "amount_cents",
        lambda: service.set_budget(db_session, owner_a.id, clock, food.id, amount),
    )
    assert rows(db_session) == []


def test_s003_cl_26_an_income_category_is_rejected(
    db_session: Session, owner_a: User, clock: FixedClock, make_category: MakeCategory
) -> None:
    salary = make_category(owner_a, CategoryKind.INCOME)
    expect(
        InvalidData,
        "budget_only_for_expense",
        "category_id",
        lambda: service.set_budget(db_session, owner_a.id, clock, salary.id, 100),
    )
    assert rows(db_session) == []


def test_s003_cl_27_changing_it_in_march_keeps_january_and_february(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category, go_to: GoTo
) -> None:
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    go_to(MAR)
    service.set_budget(db_session, owner_a.id, clock, food.id, 200)
    assert in_force(db_session, food, JAN, FEB, MAR, APR) == [400, 400, 200, 200]


def test_s003_cl_28_twice_in_a_month_the_last_one_counts(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category
) -> None:
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    clock.advance(timedelta(hours=1))
    service.set_budget(db_session, owner_a.id, clock, food.id, 300)
    assert rows(db_session) == [(JAN.first_day, 300)]
    [budget] = db_session.scalars(select(CategoryBudget))
    assert budget.updated_at == clock.now() == budget.created_at + timedelta(hours=1)


def test_s003_cl_29_removing_it_in_march_keeps_january_and_february(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category, go_to: GoTo
) -> None:
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    go_to(MAR)
    service.remove_budget(db_session, owner_a.id, clock, food.id)
    service.remove_budget(db_session, owner_a.id, clock, food.id)  # repetir no falla
    assert in_force(db_session, food, JAN, FEB, MAR, APR) == [400, 400, None, None]


def test_an_archived_category_rejects_a_budget_but_lets_it_be_removed(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category
) -> None:
    """A-4: lo que se rechaza es ponerlo o cambiarlo."""
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    food.archived_at = clock.now()
    db_session.commit()
    expect(
        Conflict,
        "category_archived",
        "category_id",
        lambda: service.set_budget(db_session, owner_a.id, clock, food.id, 500),
    )
    assert in_force(db_session, food, JAN) == [400]
    service.remove_budget(db_session, owner_a.id, clock, food.id)
    assert in_force(db_session, food, JAN) == [None]


def test_s003_cl_44_the_category_of_another_user_does_not_exist(
    db_session: Session, owner_a: User, owner_b: User, clock: FixedClock, food: Category
) -> None:
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    for category_id in (food.id, uuid.uuid4()):  # ajena e inexistente: igual
        expect(
            NotFound,
            "resource_not_found",
            "category_id",
            lambda target=category_id: service.set_budget(
                db_session, owner_b.id, clock, target, 1
            ),
        )
        expect(
            NotFound,
            "resource_not_found",
            "category_id",
            lambda target=category_id: service.remove_budget(
                db_session, owner_b.id, clock, target
            ),
        )
    assert rows(db_session) == [(JAN.first_day, 400)]
    assert repo.list_owned(db_session, owner_b.id) == []


def test_each_operation_is_a_single_transaction(
    db_session: Session,
    owner_a: User,
    clock: FixedClock,
    food: Category,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    commits: list[str] = []
    real = db_session.commit
    monkeypatch.setattr(db_session, "commit", lambda: (commits.append("x"), real()))
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    assert len(commits) == 1
    service.remove_budget(db_session, owner_a.id, clock, food.id)
    assert len(commits) == 2


# --- T13: archivar y borrar la categoría ---


def test_s003_cl_30_archived_in_march_it_ends_with_the_month(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category, go_to: GoTo
) -> None:
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    go_to(MAR)
    categories_service.archive_category(db_session, owner_a.id, clock, food.id)
    assert in_force(db_session, food, JAN, MAR, APR, DEC) == [400, 400, None, None]


def test_unarchiving_does_not_bring_it_back(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category, go_to: GoTo
) -> None:
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    categories_service.archive_category(db_session, owner_a.id, clock, food.id)
    categories_service.unarchive_category(db_session, owner_a.id, food.id)
    assert in_force(db_session, food, JAN, FEB) == [400, None]
    # Archivarla otra vez el mismo mes reemplaza la fila, no choca con ella.
    categories_service.archive_category(db_session, owner_a.id, clock, food.id)
    assert rows(db_session) == [(JAN.first_day, 400), (FEB.first_day, None)]


def test_s003_cl_31_a_new_budget_after_unarchiving_also_rules_in_april(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category, go_to: GoTo
) -> None:
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    go_to(MAR)
    categories_service.archive_category(db_session, owner_a.id, clock, food.id)
    categories_service.unarchive_category(db_session, owner_a.id, food.id)
    service.set_budget(db_session, owner_a.id, clock, food.id, 250)
    assert in_force(db_session, food, FEB, MAR, APR, DEC) == [400, 250, 250, 250]


def test_s003_cl_32_an_unused_category_is_deleted_with_its_budgets(
    db_session: Session,
    owner_a: User,
    clock: FixedClock,
    food: Category,
    make_category: MakeCategory,
    go_to: GoTo,
) -> None:
    other = make_category(owner_a)
    service.set_budget(db_session, owner_a.id, clock, other.id, 999)
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    go_to(MAR)
    service.set_budget(db_session, owner_a.id, clock, food.id, 200)
    food_id = food.id
    categories_service.delete_category(db_session, owner_a.id, food_id)
    assert db_session.get(Category, food_id) is None
    assert rows(db_session) == [(JAN.first_day, 999)]  # el de la otra sigue


def test_a_used_category_keeps_its_budgets_when_deleting_is_rejected(
    db_session: Session,
    owner_a: User,
    clock: FixedClock,
    food: Category,
    make_movement: Callable[..., Movement],
) -> None:
    make_movement(owner_a, category=food)
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    expect(
        Conflict,
        "category_in_use",
        None,
        lambda: categories_service.delete_category(db_session, owner_a.id, food.id),
    )
    assert in_force(db_session, food, JAN) == [400]


def test_archiving_without_a_budget_creates_no_rows(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category, go_to: GoTo
) -> None:
    categories_service.archive_category(db_session, owner_a.id, clock, food.id)
    assert rows(db_session) == []
    categories_service.unarchive_category(db_session, owner_a.id, food.id)
    service.set_budget(db_session, owner_a.id, clock, food.id, 400)
    service.remove_budget(db_session, owner_a.id, clock, food.id)
    categories_service.archive_category(db_session, owner_a.id, clock, food.id)
    assert rows(db_session) == [(JAN.first_day, None)]  # ya no tenía tope
