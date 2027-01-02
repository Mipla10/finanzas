"""003 T15: el reporte completo, desde la base (RF-1, RF-5, RF-7, plan 003 §3.1)."""

from collections.abc import Callable
from datetime import date

import pytest
from sqlalchemy.orm import Session

from finanzas.db.models import Account, Category, Movement, User
from finanzas.domain.dates import FixedClock
from finanzas.domain.errors import InvalidData, NotFound
from finanzas.domain.months import Month
from finanzas.domain.movements import MovementType
from finanzas.domain.reports import Change, MonthStatus, NoComparison
from finanzas.domain.tips import TipCode
from finanzas.services import budgets as budgets_service
from finanzas.services import categories as categories_service
from finanzas.services import movements as movements_service
from finanzas.services import reports as service

JAN, FEB, MAR = Month(2027, 1), Month(2027, 2), Month(2027, 3)
Spend = Callable[..., Movement]


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock("2027-03-10T10:00:00-05:00")


@pytest.fixture
def food(owner_a: User, make_category: Callable[..., Category]) -> Category:
    return make_category(owner_a, name="Comida Prueba")


@pytest.fixture
def spend(
    owner_a: User,
    food: Category,
    make_account: Callable[..., Account],
    make_movement: Callable[..., Movement],
) -> Spend:
    """Un gasto de Comida desde una cuenta que existe desde el 1 de enero de 2027."""
    account = make_account(owner_a, start_date=date(2027, 1, 1))

    def factory(amount: int, month: int, day: int = 5) -> Movement:
        return make_movement(
            owner_a,
            category=food,
            from_account=account,
            amount_cents=amount,
            on=date(2027, month, day),
        )

    return factory


def expenses(session: Session, owner: User, clock: FixedClock) -> list[int]:
    """Gastos de enero, febrero y marzo."""
    return [
        service.get_month_report(session, owner.id, clock, m).totals.expense_cents
        for m in (JAN, FEB, MAR)
    ]


def test_s003_cl_3_the_first_month_has_a_summary_and_says_what_is_missing(
    db_session: Session, owner_a: User, spend: Spend
) -> None:
    clock = FixedClock("2027-01-20T10:00:00-05:00")
    spend(3000, 1)
    report = service.get_month_report(db_session, owner_a.id, clock, JAN)
    assert (report.first_month, report.status) == (JAN, MonthStatus.IN_PROGRESS)
    assert report.date_to == date(2027, 1, 20)
    assert report.totals.expense_cents == 3000
    assert [(e.name, e.share_percent) for e in report.expenses] == [
        ("Comida Prueba", 100)
    ]
    assert report.comparison is None
    assert report.no_comparison_reason is NoComparison.PREVIOUS_INCOMPLETE
    assert (report.average.expense_cents, report.average.months_missing) == (None, 2)


def test_the_current_month_is_compared_with_the_same_days(
    db_session: Session, owner_a: User, clock: FixedClock, spend: Spend
) -> None:
    spend(100, 2, day=10)
    spend(900, 2, day=11)  # después del día 10: no entra en la comparación
    spend(150, 3)
    report = service.get_month_report(db_session, owner_a.id, clock, MAR)
    assert report.comparison is not None
    assert report.comparison.expense == Change(50, 50)
    february = service.get_month_report(db_session, owner_a.id, clock, FEB)
    assert february.totals.expense_cents == 1000


def test_budgets_and_tips_reach_the_report(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category, spend: Spend
) -> None:
    budgets_service.set_budget(db_session, owner_a.id, clock, food.id, 1000)
    spend(1500, 3)
    report = service.get_month_report(db_session, owner_a.id, clock, MAR)
    assert [(b.spent_cents, b.limit_cents) for b in report.budgets.items] == [
        (1500, 1000)
    ]
    assert [(t.code, t.amount_cents) for t in report.tips] == [
        (TipCode.BUDGET_OVER, 500)
    ]


def test_s003_cl_20_renaming_a_category_changes_every_month(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category, spend: Spend
) -> None:
    for month in (1, 2, 3):
        spend(100, month)
    categories_service.rename_category(db_session, owner_a.id, food.id, name="Mercado")
    for month in (JAN, FEB, MAR):
        report = service.get_month_report(db_session, owner_a.id, clock, month)
        assert [e.name for e in report.expenses] == ["Mercado"]


def test_s003_cl_21_moving_an_expense_to_february_changes_both_months(
    db_session: Session, owner_a: User, clock: FixedClock, spend: Spend
) -> None:
    moved = spend(700, 1)
    spend(100, 1)
    spend(200, 2)
    assert expenses(db_session, owner_a, clock) == [800, 200, 0]
    movements_service.correct_movement(
        db_session, owner_a.id, clock, moved.id, on=date(2027, 2, 8)
    )
    assert expenses(db_session, owner_a, clock) == [100, 900, 0]


def test_s003_cl_22_voiding_an_expense_of_a_finished_month_changes_the_average(
    db_session: Session, owner_a: User, clock: FixedClock, spend: Spend
) -> None:
    spend(30000, 1)
    mistake = spend(40000, 1)
    spend(50000, 2)

    def average() -> int | None:
        report = service.get_month_report(db_session, owner_a.id, clock, MAR)
        return report.average.expense_cents

    assert average() == 60000
    movements_service.void_movement(db_session, owner_a.id, clock, mistake.id)
    assert expenses(db_session, owner_a, clock) == [30000, 50000, 0]
    assert average() == 40000


@pytest.mark.parametrize("month", [Month(2026, 12), Month(1, 1)])
def test_a_5_a_month_before_the_first_is_a_report_without_records(
    db_session: Session, owner_a: User, clock: FixedClock, spend: Spend, month: Month
) -> None:
    spend(100, 1)
    report = service.get_month_report(db_session, owner_a.id, clock, month)
    assert (report.has_records, report.first_month) == (False, JAN)
    assert (report.expenses, report.evolution, report.tips) == ([], [], [])


def test_a_future_month_is_rejected(
    db_session: Session, owner_a: User, clock: FixedClock, food: Category
) -> None:
    for call in (
        lambda: service.get_month_report(db_session, owner_a.id, clock, Month(2027, 4)),
        lambda: service.get_category_report(
            db_session, owner_a.id, clock, Month(2027, 4), food.id
        ),
    ):
        with pytest.raises(InvalidData) as caught:
            call()
        assert (caught.value.code, caught.value.field) == ("month_in_future", "month")


def test_detail_of_a_category(
    db_session: Session,
    owner_a: User,
    clock: FixedClock,
    food: Category,
    spend: Spend,
    make_movement: Callable[..., Movement],
) -> None:
    budgets_service.set_budget(db_session, owner_a.id, clock, food.id, 1000)
    spend(100, 2)
    spend(300, 3)
    make_movement(owner_a, amount_cents=100, on=date(2027, 3, 1))  # otra categoría
    detail = service.get_category_report(db_session, owner_a.id, clock, MAR, food.id)
    assert (detail.category.id, detail.category.name) == (food.id, "Comida Prueba")
    assert (detail.amount_cents, detail.share_percent) == (300, 75)
    assert detail.budget is not None and detail.budget.used_percent == 30


def test_nothing_of_another_user_is_counted_nor_found(
    db_session: Session,
    owner_a: User,
    owner_b: User,
    clock: FixedClock,
    food: Category,
    spend: Spend,
    make_movement: Callable[..., Movement],
) -> None:
    spend(100, 3)
    make_movement(owner_b, MovementType.INCOME, amount_cents=999, on=date(2027, 3, 2))
    mine = service.get_month_report(db_session, owner_a.id, clock, MAR)
    assert (mine.totals.income_cents, mine.totals.expense_cents) == (0, 100)
    theirs = service.get_month_report(db_session, owner_b.id, clock, MAR)
    assert (theirs.totals.income_cents, theirs.totals.expense_cents) == (999, 0)
    with pytest.raises(NotFound) as caught:
        service.get_category_report(db_session, owner_b.id, clock, MAR, food.id)
    assert caught.value.code == "resource_not_found"
