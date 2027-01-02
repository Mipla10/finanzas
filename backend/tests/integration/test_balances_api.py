"""T49 y 003 T22: API de saldos y comercios (RF-13, RF-16, 003 RF-15)."""

from collections.abc import Callable
from datetime import date
from typing import Any

import pytest
from fastapi.testclient import TestClient

from finanzas.db.models import Account, Movement, User
from finanzas.domain.messages import MESSAGES
from finanzas.domain.movements import MovementType


def error_of(response: Any, status: int, error_type: str, field: str | None) -> None:
    assert response.status_code == status, response.text
    error = response.json()["error"]
    assert (error["type"], error["field"]) == (error_type, field)


# --- GET /balances ---


def test_balances_return_exactly_the_plan_example_json(
    client: TestClient, month_scenario: dict[str, Account]
) -> None:
    ids = {name: str(account.id) for name, account in month_scenario.items()}
    response = client.get("/api/v1/balances")
    assert response.status_code == 200
    assert response.json() == {
        "accounts": [
            {
                "id": ids["Lulo"],
                "name": "Lulo",
                "type": "bank",
                "parent_id": None,
                "archived": False,
                "balance_cents": 279300000,
            },
            {
                "id": ids["Ahorro"],
                "name": "Ahorro",
                "type": "pocket",
                "parent_id": ids["Lulo"],
                "archived": False,
                "balance_cents": 351234567,
            },
            {
                "id": ids["Nequi"],
                "name": "Nequi",
                "type": "digital_wallet",
                "parent_id": None,
                "archived": False,
                "balance_cents": 17150000,
            },
            {
                "id": ids["Efectivo"],
                "name": "Efectivo",
                "type": "cash",
                "parent_id": None,
                "archived": False,
                "balance_cents": 25000000,
            },
        ],
        "groups": [
            {"bank_id": ids["Lulo"], "name": "Lulo", "subtotal_cents": 630534567}
        ],
        "total_cents": 672684567,
    }


def test_balances_never_include_other_owner(
    client: TestClient, owner_b: User, make_account: Callable[..., Account]
) -> None:
    make_account(owner_b, initial_balance_cents=999)
    assert client.get("/api/v1/balances").json() == {
        "accounts": [],
        "groups": [],
        "total_cents": 0,
    }


# --- 003 T22: GET /balances?date= (hoy es 23 de noviembre de 2026) ---


def test_balances_of_a_past_day_say_how_many_accounts_had_not_started(
    client: TestClient, owner_a: User, make_account: Callable[..., Account]
) -> None:
    bank = make_account(
        owner_a,
        name="Banco Prueba",
        initial_balance_cents=500,
        start_date=date(2026, 11, 10),
    )
    make_account(owner_a, initial_balance_cents=70, start_date=date(2026, 11, 11))
    response = client.get("/api/v1/balances", params={"date": "2026-11-10"})
    assert response.status_code == 200, response.text
    assert response.json() == {
        "accounts": [
            {
                "id": str(bank.id),
                "name": "Banco Prueba",
                "type": "bank",
                "parent_id": None,
                "archived": False,
                "balance_cents": 500,
            }
        ],
        "groups": [],
        "total_cents": 500,
        "accounts_not_started": 1,
    }


def test_balances_of_a_past_day_ignore_later_movements(
    client: TestClient, month_scenario: dict[str, Account]
) -> None:
    def total(day: str) -> int:
        body = client.get("/api/v1/balances", params={"date": day}).json()
        return body["total_cents"]

    # Plan 001 §2.4: el 20 entra el rendimiento (M7) y el 23 sale el ajuste (M8).
    assert total("2026-11-19") == 671800000
    assert total("2026-11-20") == 673034567
    assert total("2026-11-23") == 672684567


def test_s003_cl_42_tomorrow_is_rejected(client: TestClient) -> None:
    response = client.get("/api/v1/balances", params={"date": "2026-11-24"})
    error_of(response, 422, "invalid_data", "date")
    assert response.json()["error"]["message"] == MESSAGES["date_in_future"]


@pytest.mark.parametrize("day", ["15/11/2026", "2026-11-31", "ayer", ""])
def test_a_misspelled_date_is_422(client: TestClient, day: str) -> None:
    response = client.get("/api/v1/balances", params={"date": day})
    error_of(response, 422, "invalid_data", "date")
    assert response.json()["error"]["message"] == MESSAGES["date_invalid"]


# --- GET /merchants ---


@pytest.fixture
def merchants(
    owner_a: User, owner_b: User, make_movement: Callable[..., Movement]
) -> None:
    for name, uses in [("Rappi", 3), ("D1", 2), ("Panadería Prueba", 1)]:
        for _ in range(uses):
            make_movement(owner_a, MovementType.EXPENSE, merchant=name)
    make_movement(owner_b, MovementType.EXPENSE, merchant="Ajeno Prueba")


def test_merchants_most_used_first_and_only_mine(
    client: TestClient, merchants: None
) -> None:
    response = client.get("/api/v1/merchants")
    assert response.status_code == 200
    assert response.json() == {
        "items": [
            {"merchant": "Rappi", "uses": 3},
            {"merchant": "D1", "uses": 2},
            {"merchant": "Panadería Prueba", "uses": 1},
        ]
    }


def test_merchants_respect_limit(client: TestClient, merchants: None) -> None:
    body = client.get("/api/v1/merchants", params={"limit": 2}).json()
    assert [item["merchant"] for item in body["items"]] == ["Rappi", "D1"]


@pytest.mark.parametrize("limit", [0, 201, "veinte"])
def test_merchants_limit_out_of_range_is_422(client: TestClient, limit: Any) -> None:
    response = client.get("/api/v1/merchants", params={"limit": limit})
    error_of(response, 422, "invalid_data", "limit")
