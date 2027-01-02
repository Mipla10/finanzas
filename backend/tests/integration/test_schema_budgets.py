"""003 T10: tabla category_budgets (RF-11, RNF-4, plan 003 §2.1)."""

import uuid
from collections.abc import Callable
from datetime import date

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from finanzas.db.models import Category, CategoryBudget, User
from finanzas.domain.dates import FixedClock

JANUARY = date(2027, 1, 1)
MakeCategory = Callable[..., Category]


@pytest.fixture
def save(db_session: Session, clock: FixedClock) -> Callable[..., CategoryBudget]:
    def factory(
        owner: User,
        category: Category,
        amount_cents: int | None = 40000000,
        effective_from: date = JANUARY,
    ) -> CategoryBudget:
        budget = CategoryBudget(
            id=uuid.uuid4(),
            owner_id=owner.id,
            category_id=category.id,
            effective_from=effective_from,
            amount_cents=amount_cents,
            created_at=clock.now(),
            updated_at=clock.now(),
        )
        db_session.add(budget)
        db_session.flush()
        return budget

    return factory


Save = Callable[..., CategoryBudget]


def test_a_budget_is_stored_and_null_means_no_budget(
    db_session: Session, owner_a: User, make_category: MakeCategory, save: Save
) -> None:
    food = make_category(owner_a)
    budget = save(owner_a, food)
    ended = save(owner_a, food, None, date(2027, 6, 1))
    db_session.expire_all()
    assert (budget.amount_cents, budget.effective_from) == (40000000, JANUARY)
    assert ended.amount_cents is None


@pytest.mark.parametrize("amount", [0, -1])
def test_zero_or_negative_is_rejected(
    owner_a: User, make_category: MakeCategory, save: Save, amount: int
) -> None:
    category = make_category(owner_a)
    with pytest.raises(IntegrityError, match="ck_category_budgets_amount_positive"):
        save(owner_a, category, amount)


@pytest.mark.parametrize("day", [date(2027, 1, 2), date(2027, 1, 31)])
def test_it_must_start_on_the_first_day_of_a_month(
    owner_a: User, make_category: MakeCategory, save: Save, day: date
) -> None:
    category = make_category(owner_a)
    with pytest.raises(IntegrityError, match="ck_category_budgets_starts_on_day_1"):
        save(owner_a, category, effective_from=day)


def test_only_one_row_per_category_and_month(
    owner_a: User, make_category: MakeCategory, save: Save
) -> None:
    category = make_category(owner_a)
    save(owner_a, category)
    save(owner_a, make_category(owner_a))  # otra categoría, mismo mes: sí
    with pytest.raises(IntegrityError, match="uq_category_budgets"):
        save(owner_a, category, 999)


def test_a_budget_on_the_category_of_another_user_is_rejected(
    owner_a: User, owner_b: User, make_category: MakeCategory, save: Save
) -> None:
    foreign = make_category(owner_b)
    with pytest.raises(IntegrityError, match="fk_category_budgets_category_owner"):
        save(owner_a, foreign)
