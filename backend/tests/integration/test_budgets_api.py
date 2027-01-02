"""003 T20: poner y quitar topes por la API (RF-11, CL-26, plan 003 §4)."""

import uuid
from collections.abc import Callable
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from finanzas.db.models import Category, User
from finanzas.domain.categories import CategoryKind
from finanzas.domain.dates import FixedClock
from finanzas.domain.messages import MESSAGES

MakeCategory = Callable[..., Category]


def budget_path(category_id: uuid.UUID) -> str:
    return f"/api/v1/categories/{category_id}/budget"


@pytest.fixture
def food(owner_a: User, make_category: MakeCategory) -> Category:
    return make_category(owner_a, name="Comida Prueba")


def budgets(client: TestClient, month: str = "2026-11") -> dict[str, int]:
    """{categoría: tope} del mes, como los muestra el reporte (hoy: 23/11/2026)."""
    response = client.get(f"/api/v1/reports/{month}")
    assert response.status_code == 200, response.text
    items = response.json()["budgets"]["items"]
    return {item["name"]: item["limit_cents"] for item in items}


def expect(
    response: Any, status: int, error_type: str, field: str | None, code: str
) -> None:
    assert response.status_code == status, response.text
    error = response.json()["error"]
    assert (error["type"], error["field"]) == (error_type, field)
    assert error["message"] == MESSAGES[code]


def test_put_sets_and_changes_the_budget_of_the_current_month(
    client: TestClient, food: Category
) -> None:
    for amount in (40000000, 30000000):
        response = client.put(budget_path(food.id), json={"amount_cents": amount})
        assert (response.status_code, response.content) == (204, b"")
        assert budgets(client) == {"Comida Prueba": amount}
    assert budgets(client, "2026-10") == {}


def test_delete_removes_it_and_repeating_is_not_an_error(
    client: TestClient, food: Category
) -> None:
    client.put(budget_path(food.id), json={"amount_cents": 40000000})
    for _ in range(2):
        response = client.delete(budget_path(food.id))
        assert (response.status_code, response.content) == (204, b"")
        assert budgets(client) == {}


@pytest.mark.parametrize(
    ("amount", "code"),
    [
        (0, "amount_not_positive"),
        (-1, "amount_not_positive"),
        (2500.5, "int_type"),
        ("2500000", "int_type"),
        (None, "int_type"),
    ],
)
def test_s003_cl_26_an_invalid_amount_is_422(
    client: TestClient, food: Category, amount: Any, code: str
) -> None:
    response = client.put(budget_path(food.id), json={"amount_cents": amount})
    expect(response, 422, "invalid_data", "amount_cents", code)
    assert budgets(client) == {}


def test_s003_cl_26_an_income_category_is_422(
    client: TestClient, owner_a: User, make_category: MakeCategory
) -> None:
    salary = make_category(owner_a, CategoryKind.INCOME)
    response = client.put(budget_path(salary.id), json={"amount_cents": 100})
    expect(response, 422, "invalid_data", "category_id", "budget_only_for_expense")


def test_an_archived_category_is_409_but_its_budget_can_be_removed(
    client: TestClient, db_session: Session, clock: FixedClock, food: Category
) -> None:
    client.put(budget_path(food.id), json={"amount_cents": 400})
    food.archived_at = clock.now()
    db_session.flush()
    response = client.put(budget_path(food.id), json={"amount_cents": 500})
    expect(response, 409, "conflict", "category_id", "category_archived")
    assert budgets(client) == {"Comida Prueba": 400}
    assert client.delete(budget_path(food.id)).status_code == 204  # A-4
    assert budgets(client) == {}


@pytest.mark.parametrize("method", ["PUT", "DELETE"])
def test_a_missing_category_is_404(client: TestClient, method: str) -> None:
    body = {"amount_cents": 100} if method == "PUT" else None
    response = client.request(method, budget_path(uuid.uuid4()), json=body)
    expect(response, 404, "not_found", "category_id", "resource_not_found")


@pytest.mark.parametrize("method", ["PUT", "DELETE"])
def test_without_a_session_401_and_from_another_page_403(
    client: TestClient, food: Category, method: str
) -> None:
    client.put(budget_path(food.id), json={"amount_cents": 400})
    body = {"amount_cents": 999} if method == "PUT" else None
    response = client.request(
        method,
        budget_path(food.id),
        json=body,
        headers={"Origin": "https://evil.example"},
    )
    expect(response, 403, "forbidden", None, "origin_not_allowed")
    cookies = dict(client.cookies)
    client.cookies.clear()
    response = client.request(method, budget_path(food.id), json=body)
    expect(response, 401, "unauthorized", None, "unauthorized")
    client.cookies.update(cookies)
    assert budgets(client) == {"Comida Prueba": 400}  # nada cambió
