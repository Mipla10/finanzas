"""T51: aislamiento entre usuarios en cada operación (RNF-5, RF-22, CL-39, plan §8.3).

`owner_a` crea sus datos por la API; luego el cliente pasa a actuar como `owner_b`
y lo intenta todo sobre ellos. Lo ajeno debe responder exactamente igual que un id
que no existe, y nunca aparecer en listados, saldos ni comercios.

003 T23 añade los reportes, los topes y los saldos a una fecha (003 RNF-4, CL-44).

(La segunda línea de defensa, la FK compuesta, está en los tests de esquema.)
"""

import json
import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient
from support import log_in

from finanzas.api import deps
from finanzas.db.models import User

API = "/api/v1"


def act_as(client: TestClient, user: User) -> None:
    client.app.dependency_overrides[deps.get_owner_id] = lambda: user.id  # type: ignore[attr-defined]
    log_in(client)  # la sesión de otro usuario no sirve


def created(response: Any) -> dict[str, Any]:
    assert response.status_code == 201, response.text
    body: dict[str, Any] = response.json()
    return body


def set_budget(client: TestClient, category_id: str, amount: int) -> None:
    path = f"{API}/categories/{category_id}/budget"
    response = client.put(path, json={"amount_cents": amount})
    assert response.status_code == 204, response.text


def month_report(client: TestClient) -> dict[str, Any]:
    """El reporte del mes en curso (hoy: 23/11/2026)."""
    response = client.get(f"{API}/reports/2026-11")
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


@pytest.fixture
def ids(client: TestClient, owner_a: User, owner_b: User) -> dict[str, str]:
    """Datos de `owner_a` y recursos propios de `owner_b` para peticiones válidas.

    Al salir, el cliente actúa como `owner_b`.
    """
    lulo = created(
        client.post(
            f"{API}/accounts",
            json={"name": "Banco A", "type": "bank", "initial_balance_cents": 1000000},
        )
    )
    pocket = created(
        client.post(
            f"{API}/accounts",
            json={
                "name": "Bolsillo A",
                "type": "pocket",
                "parent_id": lulo["id"],
                "initial_balance_cents": 0,
            },
        )
    )
    category = created(
        client.post(f"{API}/categories", json={"name": "Comida A", "kind": "expense"})
    )
    movement = created(
        client.post(
            f"{API}/movements",
            json={
                "type": "expense",
                "amount_cents": 250000,
                "from_account_id": lulo["id"],
                "category_id": category["id"],
                "merchant": "Tienda Ajena Prueba",
            },
        )
    )["movement"]
    set_budget(client, category["id"], 400000)

    act_as(client, owner_b)
    own_account = created(
        client.post(
            f"{API}/accounts",
            json={"name": "Banco B", "type": "bank", "initial_balance_cents": 500000},
        )
    )
    own_category = created(
        client.post(f"{API}/categories", json={"name": "Comida B", "kind": "expense"})
    )
    own_movement = created(
        client.post(
            f"{API}/movements",
            json={
                "type": "expense",
                "amount_cents": 1000,
                "from_account_id": own_account["id"],
                "category_id": own_category["id"],
            },
        )
    )["movement"]
    return {
        "a_account": lulo["id"],
        "a_pocket": pocket["id"],
        "a_category": category["id"],
        "a_movement": movement["id"],
        "b_account": own_account["id"],
        "b_category": own_category["id"],
        "b_movement": own_movement["id"],
    }


# (método, ruta, cuerpo, parámetros). `{target}` es el id ajeno bajo prueba; las demás
# claves son recursos propios de `owner_b`, para que la petición sea válida en lo demás.
OPERATIONS: dict[str, tuple[str, str, str, Any, Any]] = {
    # Cuentas
    "leer cuenta": ("a_account", "GET", "/accounts/{target}", None, None),
    "editar cuenta": ("a_account", "PATCH", "/accounts/{target}", {"name": "X"}, None),
    "archivar cuenta": ("a_pocket", "POST", "/accounts/{target}/archive", None, None),
    "desarchivar cuenta": (
        "a_pocket",
        "POST",
        "/accounts/{target}/unarchive",
        None,
        None,
    ),
    "borrar cuenta": ("a_pocket", "DELETE", "/accounts/{target}", None, None),
    "ajustar cuenta": (
        "a_account",
        "POST",
        "/accounts/{target}/adjustments",
        {"real_balance_cents": 0},
        None,
    ),
    "bolsillo en banco ajeno": (
        "a_account",
        "POST",
        "/accounts",
        {
            "name": "Bolsillo B",
            "type": "pocket",
            "parent_id": "{target}",
            "initial_balance_cents": 0,
        },
        None,
    ),
    # Categorías
    "renombrar categoría": (
        "a_category",
        "PATCH",
        "/categories/{target}",
        {"name": "X"},
        None,
    ),
    "archivar categoría": (
        "a_category",
        "POST",
        "/categories/{target}/archive",
        None,
        None,
    ),
    "desarchivar categoría": (
        "a_category",
        "POST",
        "/categories/{target}/unarchive",
        None,
        None,
    ),
    "borrar categoría": ("a_category", "DELETE", "/categories/{target}", None, None),
    # Movimientos
    "leer movimiento": ("a_movement", "GET", "/movements/{target}", None, None),
    "corregir movimiento": (
        "a_movement",
        "PATCH",
        "/movements/{target}",
        {"amount_cents": 1},
        None,
    ),
    "anular movimiento": (
        "a_movement",
        "POST",
        "/movements/{target}/void",
        {"reason": "X"},
        None,
    ),
    "ver historial": ("a_movement", "GET", "/movements/{target}/history", None, None),
    # Usar recursos ajenos dentro de un movimiento propio
    "gasto desde cuenta ajena": (
        "a_account",
        "POST",
        "/movements",
        {
            "type": "expense",
            "amount_cents": 1000,
            "from_account_id": "{target}",
            "category_id": "{b_category}",
        },
        None,
    ),
    "ingreso a cuenta ajena": (
        "a_account",
        "POST",
        "/movements",
        {"type": "yield", "amount_cents": 1000, "to_account_id": "{target}"},
        None,
    ),
    "transferencia a cuenta ajena": (
        "a_account",
        "POST",
        "/movements",
        {
            "type": "transfer",
            "amount_cents": 1000,
            "from_account_id": "{b_account}",
            "to_account_id": "{target}",
        },
        None,
    ),
    "gasto con categoría ajena": (
        "a_category",
        "POST",
        "/movements",
        {
            "type": "expense",
            "amount_cents": 1000,
            "from_account_id": "{b_account}",
            "category_id": "{target}",
        },
        None,
    ),
    "corregir hacia cuenta ajena": (
        "a_account",
        "PATCH",
        "/movements/{b_movement}",
        {"from_account_id": "{target}"},
        None,
    ),
    "corregir hacia categoría ajena": (
        "a_category",
        "PATCH",
        "/movements/{b_movement}",
        {"category_id": "{target}"},
        None,
    ),
    # Filtros del listado con ids ajenos
    "filtrar por cuenta ajena": (
        "a_account",
        "GET",
        "/movements",
        None,
        {"account_id": "{target}"},
    ),
    "filtrar por categoría ajena": (
        "a_category",
        "GET",
        "/movements",
        None,
        {"category_id": "{target}"},
    ),
}

# 003: se comprueban aparte, con el nombre de su caso límite.
REPORT_OPERATIONS: dict[str, tuple[str, str, str, Any, Any]] = {
    "ver detalle de categoría": (
        "a_category",
        "GET",
        "/reports/2026-11/categories/{target}",
        None,
        None,
    ),
    "poner tope": (
        "a_category",
        "PUT",
        "/categories/{target}/budget",
        {"amount_cents": 1},
        None,
    ),
    "quitar tope": ("a_category", "DELETE", "/categories/{target}/budget", None, None),
}
ALL_OPERATIONS = OPERATIONS | REPORT_OPERATIONS


def fill(template: Any, values: dict[str, str]) -> Any:
    if template is None:
        return None
    text = json.dumps(template)
    for key, value in values.items():
        text = text.replace("{" + key + "}", value)
    return json.loads(text)


def send(client: TestClient, operation: str, ids: dict[str, str], target: str) -> Any:
    _, method, path, body, params = ALL_OPERATIONS[operation]
    values = {**ids, "target": target}
    return client.request(
        method,
        API + fill(path, values),
        json=fill(body, values),
        params=fill(params, values),
    )


def expect_foreign_like_missing(
    client: TestClient, ids: dict[str, str], operation: str
) -> None:
    foreign = send(client, operation, ids, ids[ALL_OPERATIONS[operation][0]])
    missing = send(client, operation, ids, str(uuid.uuid4()))
    assert foreign.status_code == 404, foreign.text
    assert foreign.json()["error"]["type"] == "not_found"
    assert foreign.json() == missing.json()


@pytest.mark.parametrize("operation", list(OPERATIONS))
def test_cl_39_foreign_resource_is_404_identical_to_a_missing_one(
    client: TestClient, ids: dict[str, str], operation: str
) -> None:
    expect_foreign_like_missing(client, ids, operation)


@pytest.mark.parametrize("operation", list(REPORT_OPERATIONS))
def test_s003_cl_44_report_or_budget_of_a_foreign_category_is_404(
    client: TestClient, ids: dict[str, str], operation: str
) -> None:
    expect_foreign_like_missing(client, ids, operation)


def test_failed_attempts_leave_owner_a_data_untouched(
    client: TestClient, ids: dict[str, str], owner_a: User
) -> None:
    for operation, (key, *_rest) in ALL_OPERATIONS.items():
        send(client, operation, ids, ids[key])

    act_as(client, owner_a)
    account = client.get(f"{API}/accounts/{ids['a_account']}").json()
    assert (account["name"], account["archived"]) == ("Banco A", False)
    pocket = client.get(f"{API}/accounts/{ids['a_pocket']}").json()
    assert pocket["archived"] is False
    names = [c["name"] for c in client.get(f"{API}/categories").json()["items"]]
    assert "Comida A" in names
    movement = client.get(f"{API}/movements/{ids['a_movement']}").json()
    assert movement["amount_cents"] == 250000
    assert movement["voided_at"] is None
    history = client.get(f"{API}/movements/{ids['a_movement']}/history").json()
    assert len(history["versions"]) == 1
    balances = client.get(f"{API}/balances").json()
    assert balances["total_cents"] == 1000000 - 250000
    [budget] = month_report(client)["budgets"]["items"]
    assert (budget["name"], budget["limit_cents"]) == ("Comida A", 400000)


def test_lists_balances_and_merchants_show_nothing_of_owner_a(
    client: TestClient, ids: dict[str, str]
) -> None:
    foreign = {ids[k] for k in ("a_account", "a_pocket", "a_category", "a_movement")}

    def listed(path: str, **params: Any) -> set[str]:
        response = client.get(API + path, params=params)
        assert response.status_code == 200, response.text
        return {item["id"] for item in response.json()["items"]}

    assert listed("/accounts", include_archived=True) == {ids["b_account"]}
    assert not listed("/categories", include_archived=True) & foreign
    assert listed("/movements", include_voided=True) == {ids["b_movement"]}

    totals = client.get(f"{API}/movements").json()["totals"]
    assert totals["expense_cents"] == 1000

    balances = client.get(f"{API}/balances").json()
    assert [a["id"] for a in balances["accounts"]] == [ids["b_account"]]
    assert balances["groups"] == []  # el bolsillo ajeno no forma grupo con nada
    assert balances["total_cents"] == 499000

    merchants = client.get(f"{API}/merchants").json()["items"]
    assert "Tienda Ajena Prueba" not in [m["merchant"] for m in merchants]


@pytest.mark.parametrize("params", [{}, {"kind": "expense"}])
def test_category_usage_shows_and_counts_only_own_data(
    client: TestClient, ids: dict[str, str], owner_a: User, params: dict[str, str]
) -> None:
    """002 T10 (RNF-10): las categorías de B no aparecen en A, ni al revés, y los
    movimientos de uno no suman en los conteos del otro."""

    def usage() -> dict[str, int]:
        response = client.get(f"{API}/categories/usage", params=params)
        assert response.status_code == 200, response.text
        return {i["id"]: i["uses_last_90_days"] for i in response.json()["items"]}

    assert usage() == {ids["b_category"]: 1}  # el cliente actúa como owner_b
    act_as(client, owner_a)
    assert usage() == {ids["a_category"]: 1}


# --- 003 T23: reportes y saldos a una fecha ---


@pytest.fixture
def old_data_of_a(client: TestClient, ids: dict[str, str], owner_a: User) -> None:
    """`owner_a` empezó en septiembre y tiene de todo; al salir, actúa `owner_b`."""
    act_as(client, owner_a)
    old = created(
        client.post(
            f"{API}/accounts",
            json={
                "name": "Antigua A",
                "type": "cash",
                "initial_balance_cents": 7000000,
                "start_date": "2026-09-01",
            },
        )
    )["id"]
    salary = created(
        client.post(f"{API}/categories", json={"name": "Sueldo A", "kind": "income"})
    )["id"]
    for month in ("09", "10", "11"):
        for body in (
            {"type": "income", "to_account_id": old, "category_id": salary},
            {"type": "yield", "to_account_id": old},
            {
                "type": "expense",
                "from_account_id": old,
                "category_id": ids["a_category"],
            },
        ):
            body |= {"amount_cents": 300000, "date": f"2026-{month}-02"}
            created(client.post(f"{API}/movements", json=body))
    created(
        client.post(f"{API}/accounts/{old}/adjustments", json={"real_balance_cents": 0})
    )


@pytest.fixture
def as_b(client: TestClient, old_data_of_a: None, owner_b: User) -> TestClient:
    act_as(client, owner_b)
    return client


def test_my_report_adds_nothing_of_another_user(
    as_b: TestClient, ids: dict[str, str]
) -> None:
    report = month_report(as_b)
    assert report["first_month"] == "2026-11"  # no septiembre, cuando empezó A
    assert report["totals"] == {
        "income_cents": 0,
        "yield_cents": 0,
        "expense_cents": 1000,
        "savings_cents": -1000,
        "savings_percent": None,
    }
    assert report["adjustments"] == {"in_cents": 0, "out_cents": 0}
    assert (report["comparison"], report["average"]["months_used"]) == (None, 0)
    assert [e["category_id"] for e in report["expenses"]] == [ids["b_category"]]
    assert report["incomes"] == []
    assert report["budgets"] == {
        "items": [],
        "limit_cents": 0,
        "spent_cents": 0,
        "unbudgeted_cents": 1000,
    }
    assert [e["expense_cents"] for e in report["evolution"]] == [1000]
    assert report["tips"] == []


def test_my_category_detail_adds_nothing_of_another_user(
    as_b: TestClient, ids: dict[str, str]
) -> None:
    path = f"{API}/reports/2026-11/categories/{ids['b_category']}"
    detail = as_b.get(path).json()
    assert (detail["amount_cents"], detail["share_percent"]) == (1000, 100)
    assert (detail["budget"], detail["average"]["months_used"]) == (None, 0)
    assert len(detail["evolution"]) == 1


def test_my_past_balances_add_nothing_of_another_user(
    as_b: TestClient, ids: dict[str, str]
) -> None:
    def on(day: str) -> tuple[list[str], int, int]:
        response = as_b.get(f"{API}/balances", params={"date": day})
        assert response.status_code == 200, response.text
        body = response.json()
        return (
            [a["id"] for a in body["accounts"]],
            body["total_cents"],
            body["accounts_not_started"],
        )

    assert on("2026-11-23") == ([ids["b_account"]], 499000, 0)
    # Ayer B no tenía cuentas; las de A ni siquiera se cuentan.
    assert on("2026-11-22") == ([], 0, 1)
