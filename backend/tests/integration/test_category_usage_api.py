"""002 T10: GET /categories/usage (RF-28, plan 002 §5.3)."""

from typing import Any

from fastapi.testclient import TestClient

API = "/api/v1"


def created(response: Any) -> dict[str, Any]:
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


def category(client: TestClient, name: str, kind: str = "expense") -> str:
    return str(
        created(client.post(f"{API}/categories", json={"name": name, "kind": kind}))[
            "id"
        ]
    )


def test_usage_returns_items_in_the_expected_order(client: TestClient) -> None:
    bank = created(
        client.post(
            f"{API}/accounts",
            json={"name": "Banco Demo", "type": "bank", "initial_balance_cents": 0},
        )
    )["id"]
    food = category(client, "Alimentación")
    category(client, "Educación")
    category(client, "entretenimiento")
    transport = category(client, "Transporte")
    salary = category(client, "Nómina", "income")
    for cat, times in ((transport, 2), (food, 1)):
        for _ in range(times):
            created(
                client.post(
                    f"{API}/movements",
                    json={
                        "type": "expense",
                        "amount_cents": 1000,
                        "from_account_id": bank,
                        "category_id": cat,
                    },
                )
            )

    response = client.get(f"{API}/categories/usage", params={"kind": "expense"})
    assert response.status_code == 200
    items = response.json()["items"]
    assert [(i["name"], i["uses_last_90_days"]) for i in items] == [
        ("Transporte", 2),
        ("Alimentación", 1),
        ("Educación", 0),
        ("entretenimiento", 0),
    ]
    assert set(items[0]) == {"id", "name", "kind", "uses_last_90_days"}
    assert items[0] == {
        "id": transport,
        "name": "Transporte",
        "kind": "expense",
        "uses_last_90_days": 2,
    }

    income = client.get(f"{API}/categories/usage", params={"kind": "income"})
    assert [i["id"] for i in income.json()["items"]] == [salary]

    both = client.get(f"{API}/categories/usage").json()["items"]
    assert [i["kind"] for i in both] == ["expense"] * 4 + ["income"]


def test_invalid_kind_is_422(client: TestClient) -> None:
    response = client.get(f"{API}/categories/usage", params={"kind": "otro"})
    assert response.status_code == 422
    error = response.json()["error"]
    assert (error["type"], error["field"]) == ("invalid_data", "kind")


def test_without_session_is_401(client: TestClient) -> None:
    response = client.get(
        f"{API}/categories/usage", headers={"Cookie": "finanzas_session=otra-cosa"}
    )
    assert response.status_code == 401


def test_without_active_categories_gives_an_empty_list(client: TestClient) -> None:
    archived = category(client, "Archivada")
    assert client.post(f"{API}/categories/{archived}/archive").status_code == 200
    response = client.get(f"{API}/categories/usage")
    assert response.status_code == 200
    assert response.json() == {"items": []}
