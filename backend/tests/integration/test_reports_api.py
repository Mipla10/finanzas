"""003 T18 y T19: API de reportes (RF-4 a RF-7, RF-12, RF-16, plan 003 §4.1, §4.2)."""

from collections.abc import Callable, Iterator
from datetime import date
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from finanzas.db.models import Account, Category, Movement, User
from finanzas.domain.categories import CategoryKind
from finanzas.domain.dates import FixedClock
from finanzas.domain.messages import MESSAGES
from finanzas.domain.movements import AdjustmentDirection, MovementType
from finanzas.services import budgets as budgets_service

REPORTS = "/api/v1/reports"
BAD_MONTHS = [
    ("2027-04", "month_in_future"),
    ("2027-13", "month_invalid"),
    ("2027-3", "month_invalid"),
    ("2027-03-01", "month_invalid"),
    ("marzo", "month_invalid"),
]


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock("2027-03-10T10:00:00-05:00")


@pytest.fixture
def categories(
    db_session: Session,
    owner_a: User,
    clock: FixedClock,
    make_account: Callable[..., Account],
    make_category: Callable[..., Category],
    make_movement: Callable[..., Movement],
) -> dict[str, Category]:
    """Enero, febrero y marzo con montos pequeños, fáciles de sumar a mano."""
    account = make_account(owner_a, start_date=date(2027, 1, 1))
    salary = make_category(owner_a, CategoryKind.INCOME, name="Salario Prueba")
    food = make_category(owner_a, name="Comida Prueba")
    clothes = make_category(owner_a, name="Ropa Prueba")

    def income(amount: int, on: date) -> None:
        make_movement(
            owner_a,
            MovementType.INCOME,
            to_account=account,
            category=salary,
            amount_cents=amount,
            on=on,
        )

    def expense(category: Category, amount: int, on: date) -> None:
        make_movement(
            owner_a,
            from_account=account,
            category=category,
            amount_cents=amount,
            on=on,
        )

    income(1000, date(2027, 1, 1))
    expense(food, 400, date(2027, 1, 5))
    income(1000, date(2027, 2, 1))
    expense(food, 500, date(2027, 2, 10))
    expense(food, 100, date(2027, 2, 11))  # después del día 10: no se compara
    income(2000, date(2027, 3, 1))
    expense(food, 600, date(2027, 3, 3))
    expense(clothes, 300, date(2027, 3, 4))
    make_movement(
        owner_a,
        MovementType.YIELD,
        to_account=account,
        amount_cents=100,
        on=date(2027, 3, 5),
    )
    for direction, amount in [
        (AdjustmentDirection.IN, 20),
        (AdjustmentDirection.OUT, 50),
    ]:
        make_movement(
            owner_a,
            MovementType.ADJUSTMENT,
            to_account=account if direction is AdjustmentDirection.IN else None,
            from_account=account if direction is AdjustmentDirection.OUT else None,
            adjustment_direction=direction,
            amount_cents=amount,
            on=date(2027, 3, 6),
        )
    budgets_service.set_budget(db_session, owner_a.id, clock, food.id, 500)
    clothes.archived_at = clock.now()
    db_session.flush()
    return {"salary": salary, "food": food, "clothes": clothes}


def cents(body: Any) -> Iterator[Any]:
    """Todo lo que la respuesta llama `…_cents`, a cualquier profundidad."""
    if isinstance(body, dict):
        for key, value in body.items():
            if key.endswith("_cents"):
                yield value
            yield from cents(value)
    elif isinstance(body, list):
        for item in body:
            yield from cents(item)


def expect_month_error(response: Any, code: str) -> None:
    assert response.status_code == 422, response.text
    error = response.json()["error"]
    assert (error["type"], error["field"]) == ("invalid_data", "month")
    assert error["message"] == MESSAGES[code]


# --- T18: GET /reports/{month} ---


def test_the_report_has_exactly_the_shape_of_the_plan(
    client: TestClient, categories: dict[str, Category]
) -> None:
    food, clothes, salary = (
        str(categories[name].id) for name in ("food", "clothes", "salary")
    )
    response = client.get(f"{REPORTS}/2027-03")
    assert response.status_code == 200, response.text
    assert response.json() == {
        "month": "2027-03",
        "first_month": "2027-01",
        "status": "in_progress",
        "date_from": "2027-03-01",
        "date_to": "2027-03-10",
        "has_records": True,
        "totals": {
            "income_cents": 2100,
            "yield_cents": 100,
            "expense_cents": 900,
            "savings_cents": 1200,
            "savings_percent": 57,
        },
        "adjustments": {"in_cents": 20, "out_cents": 50},
        "comparison": {
            "date_from": "2027-02-01",
            "date_to": "2027-02-10",
            "same_days": True,
            "income": {"delta_cents": 1100, "percent": 110},
            "expense": {"delta_cents": 400, "percent": 80},
            "savings": {"delta_cents": 700, "percent": None},
        },
        "no_comparison_reason": None,
        "average": {
            "months_used": 2,
            "months_missing": 0,
            "income_cents": 1000,
            "expense_cents": 500,
            "savings_cents": 500,
        },
        "expenses": [
            {
                "category_id": food,
                "name": "Comida Prueba",
                "archived": False,
                "amount_cents": 600,
                "share_percent": 67,
                "change": {"delta_cents": 100, "percent": 20},
                "average_cents": 500,
            },
            {
                "category_id": clothes,
                "name": "Ropa Prueba",
                "archived": True,
                "amount_cents": 300,
                "share_percent": 33,
                "change": {"delta_cents": 300, "percent": None},
                "average_cents": 0,
            },
        ],
        "incomes": [
            {
                "category_id": salary,
                "name": "Salario Prueba",
                "archived": False,
                "amount_cents": 2000,
                "share_percent": 95,
                "change": {"delta_cents": 1000, "percent": 100},
                "average_cents": 1000,
            },
            {
                "category_id": None,
                "name": "Rendimientos",
                "archived": False,
                "amount_cents": 100,
                "share_percent": 5,
                "change": {"delta_cents": 100, "percent": None},
                "average_cents": 0,
            },
        ],
        "budgets": {
            "items": [
                {
                    "category_id": food,
                    "name": "Comida Prueba",
                    "archived": False,
                    "spent_cents": 600,
                    "limit_cents": 500,
                    "used_percent": 120,
                    "remaining_cents": -100,
                    "status": "over",
                }
            ],
            "limit_cents": 500,
            "spent_cents": 600,
            "unbudgeted_cents": 300,
        },
        "evolution": [
            {
                "month": "2027-01",
                "status": "complete",
                "income_cents": 1000,
                "expense_cents": 400,
                "savings_cents": 600,
            },
            {
                "month": "2027-02",
                "status": "complete",
                "income_cents": 1000,
                "expense_cents": 600,
                "savings_cents": 400,
            },
            {
                "month": "2027-03",
                "status": "in_progress",
                "income_cents": 2100,
                "expense_cents": 900,
                "savings_cents": 1200,
            },
        ],
        "tips": [
            {
                "code": "budget_over",
                "category_id": food,
                "name": "Comida Prueba",
                "amount_cents": 100,
                "percent": None,
                "days_left": None,
            }
        ],
    }


def test_amounts_travel_as_whole_cents(
    client: TestClient, categories: dict[str, Category]
) -> None:
    amounts = list(cents(client.get(f"{REPORTS}/2027-03").json()))
    assert len(amounts) > 20
    assert {type(amount) for amount in amounts} == {int}


def test_the_first_month_says_what_is_missing(
    client: TestClient, categories: dict[str, Category]
) -> None:
    body = client.get(f"{REPORTS}/2027-01").json()
    assert (body["status"], body["date_to"]) == ("complete", "2027-01-31")
    assert body["comparison"] is None
    assert body["no_comparison_reason"] == "previous_incomplete"
    assert body["average"] == {
        "months_used": 0,
        "months_missing": 2,
        "income_cents": None,
        "expense_cents": None,
        "savings_cents": None,
    }
    [food] = body["expenses"]
    assert (food["change"], food["average_cents"]) == (None, None)


@pytest.mark.parametrize(("month", "code"), BAD_MONTHS)
def test_s003_cl_45_a_future_or_misspelled_month_is_422(
    client: TestClient, month: str, code: str
) -> None:
    expect_month_error(client.get(f"{REPORTS}/{month}"), code)


def test_a_5_a_month_before_the_first_has_no_records(
    client: TestClient, categories: dict[str, Category]
) -> None:
    response = client.get(f"{REPORTS}/2026-12")
    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["has_records"], body["first_month"]) == (False, "2027-01")
    assert (body["expenses"], body["incomes"], body["evolution"]) == ([], [], [])


def test_the_report_needs_a_session(client: TestClient) -> None:
    client.cookies.clear()
    response = client.get(f"{REPORTS}/2027-03")
    assert response.status_code == 401
    assert response.json()["error"]["type"] == "unauthorized"
