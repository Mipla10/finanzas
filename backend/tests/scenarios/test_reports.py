"""003 T24: tres meses por la API con los valores fijos del plan (003 RNF-1, §3.8).

Datos inventados, en miles de pesos. Hoy es 10 de marzo de 2027. Los resultados son
los calculados a mano en el plan: si uno no cuadra, se revisa el código, no el número.
"""

from datetime import date
from typing import Any

import pytest
from fastapi.testclient import TestClient
from support import log_in

from finanzas.domain.dates import FixedClock

API = "/api/v1"
THOUSAND = 100_000  # mil pesos, en centavos


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock("2027-01-01T08:00:00-05:00")


def thousands(cents: int | None) -> int | None:
    """Centavos → miles de pesos, exigiendo que sea exacto."""
    if cents is None:
        return None
    assert cents % THOUSAND == 0, cents
    return cents // THOUSAND


@pytest.fixture
def ids(client: TestClient, clock: FixedClock) -> dict[str, str]:
    """Registra el ejemplo de §3.8 como lo haría la app; devuelve los ids."""
    ids: dict[str, str] = {}

    def post(path: str, body: dict[str, Any]) -> Any:
        response = client.post(API + path, json=body)
        assert response.status_code == 201, response.text
        return response.json()

    def go_to(day: date) -> None:
        clock.advance(day - clock.today())
        log_in(client)  # la sesión dura 30 días

    def budget(name: str, amount: int) -> None:
        response = client.put(
            f"{API}/categories/{ids[name]}/budget",
            json={"amount_cents": amount * THOUSAND},
        )
        assert response.status_code == 204, response.text

    def movement(day: date, kind: str, amount: int, **extra: str) -> None:
        post(
            "/movements",
            {
                "type": kind,
                "amount_cents": amount * THOUSAND,
                "date": day.isoformat(),
                **extra,
            },
        )

    def salary(day: date) -> None:
        movement(
            day, "income", 2000, to_account_id=ids["Banco"], category_id=ids["Salario"]
        )

    def spend(day: date, name: str, amount: int) -> None:
        movement(
            day,
            "expense",
            amount,
            from_account_id=ids["Banco"],
            category_id=ids[name],
        )

    def interest(day: date) -> None:
        movement(day, "yield", 10, to_account_id=ids["Ahorro"])

    for name, kind, initial in [("Banco", "bank", 500), ("Ahorro", "pocket", 0)]:
        ids[name] = post(
            "/accounts",
            {
                "name": name,
                "type": kind,
                "initial_balance_cents": initial * THOUSAND,
                "start_date": "2027-01-01",
                "parent_id": ids.get("Banco"),
            },
        )["id"]
    for name in ("Vivienda", "Alimentación", "Transporte", "Ropa", "Domicilios"):
        ids[name] = post("/categories", {"name": name, "kind": "expense"})["id"]
    ids["Salario"] = post("/categories", {"name": "Salario", "kind": "income"})["id"]

    budget("Vivienda", 800)
    budget("Alimentación", 400)

    go_to(date(2027, 1, 31))
    salary(date(2027, 1, 1))
    interest(date(2027, 1, 31))
    spend(date(2027, 1, 5), "Vivienda", 800)
    spend(date(2027, 1, 12), "Alimentación", 300)
    spend(date(2027, 1, 20), "Transporte", 100)
    movement(
        date(2027, 1, 15),
        "transfer",
        300,
        from_account_id=ids["Banco"],
        to_account_id=ids["Ahorro"],
    )
    # 500 + 2.000 − 800 − 300 − 100 − 300 = 1.000; el banco dice 955.
    adjusted = post(
        f"/accounts/{ids['Banco']}/adjustments", {"real_balance_cents": 955 * THOUSAND}
    )["movement"]
    assert adjusted["adjustment_direction"] == "out"
    assert adjusted["amount_cents"] == 45 * THOUSAND

    go_to(date(2027, 3, 10))
    salary(date(2027, 2, 1))
    spend(date(2027, 2, 5), "Vivienda", 800)
    spend(date(2027, 2, 10), "Alimentación", 120)
    spend(date(2027, 2, 11), "Alimentación", 230)
    spend(date(2027, 2, 8), "Transporte", 40)
    spend(date(2027, 2, 25), "Transporte", 80)
    spend(date(2027, 2, 20), "Ropa", 150)
    interest(date(2027, 2, 28))

    salary(date(2027, 3, 1))
    spend(date(2027, 3, 5), "Vivienda", 800)
    spend(date(2027, 3, 2), "Alimentación", 100)
    spend(date(2027, 3, 10), "Alimentación", 80)
    spend(date(2027, 3, 6), "Domicilios", 70)
    spend(date(2027, 3, 7), "Domicilios", 60)
    budget("Alimentación", 200)
    budget("Domicilios", 100)
    return ids


def get(client: TestClient, path: str) -> Any:
    response = client.get(f"{API}/reports/{path}")
    assert response.status_code == 200, response.text
    return response.json()


def totals(body: dict[str, Any]) -> tuple[Any, ...]:
    """(ingresos, rendimientos, gastos, ahorro, % ahorrado)."""
    t = body["totals"]
    amounts = (t[f"{k}_cents"] for k in ("income", "yield", "expense", "savings"))
    return (*map(thousands, amounts), t["savings_percent"])


def change(item: dict[str, Any] | None) -> tuple[int | None, int | None] | None:
    return item and (thousands(item["delta_cents"]), item["percent"])


def comparison(body: dict[str, Any]) -> dict[str, Any]:
    return {k: change(body["comparison"][k]) for k in ("income", "expense", "savings")}


def lines(items: list[dict[str, Any]]) -> list[tuple[Any, ...]]:
    """(nombre, monto, % del total, cambio, promedio) por categoría."""
    return [
        (
            i["name"],
            thousands(i["amount_cents"]),
            i["share_percent"],
            change(i["change"]),
            thousands(i["average_cents"]),
        )
        for i in items
    ]


def budgets(body: dict[str, Any]) -> list[tuple[Any, ...]]:
    """(nombre, gastado, tope, % usado, lo que queda, estado)."""
    return [
        (
            b["name"],
            thousands(b["spent_cents"]),
            thousands(b["limit_cents"]),
            b["used_percent"],
            thousands(b["remaining_cents"]),
            b["status"],
        )
        for b in body["budgets"]["items"]
    ]


def tips(body: dict[str, Any]) -> list[tuple[Any, ...]]:
    """(código, nombre, monto, porcentaje, días que faltan)."""
    return [
        (
            t["code"],
            t["name"],
            thousands(t["amount_cents"]),
            t["percent"],
            t["days_left"],
        )
        for t in body["tips"]
    ]


def test_rnf_1_march_in_progress(client: TestClient, ids: dict[str, str]) -> None:
    march = get(client, "2027-03")
    assert (march["status"], march["date_to"]) == ("in_progress", "2027-03-10")
    assert totals(march) == (2000, 0, 1110, 890, 45)
    assert march["adjustments"] == {"in_cents": 0, "out_cents": 0}

    period = march["comparison"]
    assert (period["date_from"], period["date_to"], period["same_days"]) == (
        "2027-02-01",
        "2027-02-10",
        True,
    )
    assert comparison(march) == {
        "income": (0, 0),
        "expense": (150, 16),
        "savings": (-150, None),
    }
    average = march["average"]
    assert (average["months_used"], average["months_missing"]) == (2, 0)
    assert [
        thousands(average[f"{k}_cents"]) for k in ("income", "expense", "savings")
    ] == [2010, 1310, 700]

    # Ropa no aparece: su gasto de febrero fue después del día 10.
    assert lines(march["expenses"]) == [
        ("Vivienda", 800, 72, (0, 0), 800),
        ("Alimentación", 180, 16, (60, 50), 325),
        ("Domicilios", 130, 12, (130, None), 0),
        ("Transporte", 0, 0, (-40, -100), 110),
    ]
    assert lines(march["incomes"]) == [("Salario", 2000, 100, (0, 0), 2000)]


def test_rnf_1_march_budgets_and_tips(client: TestClient, ids: dict[str, str]) -> None:
    march = get(client, "2027-03")
    assert budgets(march) == [
        ("Domicilios", 130, 100, 130, -30, "over"),
        ("Vivienda", 800, 800, 100, 0, "near"),
        ("Alimentación", 180, 200, 90, 20, "near"),
    ]
    summary = march["budgets"]
    assert [
        thousands(summary[f"{k}_cents"]) for k in ("limit", "spent", "unbudgeted")
    ] == [1100, 1110, 0]
    # Vivienda está cerca, pero con un solo gasto no da consejo (CL-48).
    assert tips(march) == [
        ("budget_over", "Domicilios", 30, None, None),
        ("budget_near", "Alimentación", None, 90, 21),
    ]


def test_rnf_1_evolution(client: TestClient, ids: dict[str, str]) -> None:
    assert [
        (
            e["month"],
            e["status"],
            *(thousands(e[f"{k}_cents"]) for k in ("income", "expense", "savings")),
        )
        for e in get(client, "2027-03")["evolution"]
    ] == [
        ("2027-01", "complete", 2010, 1200, 810),
        ("2027-02", "complete", 2010, 1420, 590),
        ("2027-03", "in_progress", 2000, 1110, 890),
    ]


def test_rnf_1_february_finished(client: TestClient, ids: dict[str, str]) -> None:
    february = get(client, "2027-02")
    assert february["status"] == "complete"
    assert totals(february) == (2010, 10, 1420, 590, 29)
    assert february["comparison"]["date_to"] == "2027-01-31"
    assert february["comparison"]["same_days"] is False
    assert comparison(february) == {
        "income": (0, 0),
        "expense": (220, 18),
        "savings": (-220, None),
    }
    average = february["average"]
    assert (average["months_missing"], average["expense_cents"]) == (1, None)
    assert lines(february["expenses"]) == [
        ("Vivienda", 800, 56, (0, 0), None),
        ("Alimentación", 350, 25, (50, 17), None),
        ("Ropa", 150, 11, (150, None), None),
        ("Transporte", 120, 8, (20, 20), None),
    ]
    # Conserva el tope de Alimentación que tenía, no el de marzo.
    assert budgets(february) == [
        ("Vivienda", 800, 800, 100, 0, "near"),
        ("Alimentación", 350, 400, 88, 50, "near"),
    ]
    assert tips(february) == [("month_saved", None, None, 29, None)]


def test_rnf_1_january_the_first_month(client: TestClient, ids: dict[str, str]) -> None:
    january = get(client, "2027-01")
    assert totals(january) == (2010, 10, 1200, 810, 40)
    assert thousands(january["adjustments"]["out_cents"]) == 45
    assert january["comparison"] is None
    assert january["no_comparison_reason"] == "previous_incomplete"
    assert lines(january["expenses"]) == [
        ("Vivienda", 800, 67, None, None),
        ("Alimentación", 300, 25, None, None),
        ("Transporte", 100, 8, None, None),
    ]
    assert tips(january) == [
        ("outgoing_adjustments", None, 45, None, None),
        ("month_saved", None, None, 40, None),
    ]


def test_rnf_1_detail_of_food_in_march(client: TestClient, ids: dict[str, str]) -> None:
    detail = get(client, f"2027-03/categories/{ids['Alimentación']}")
    assert (thousands(detail["amount_cents"]), detail["share_percent"]) == (180, 16)
    assert change(detail["change"]) == (60, 50)
    average = detail["average"]
    assert (average["months_used"], thousands(average["amount_cents"])) == (2, 325)
    budget = detail["budget"]
    assert (thousands(budget["limit_cents"]), budget["used_percent"]) == (200, 90)
    assert (thousands(budget["remaining_cents"]), budget["status"]) == (20, "near")
    assert [
        (e["month"], thousands(e["amount_cents"])) for e in detail["evolution"]
    ] == [("2027-01", 300), ("2027-02", 350), ("2027-03", 180)]
