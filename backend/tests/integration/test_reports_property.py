"""003 T25: lo mismo sumado por dos caminos da igual (003 RNF-2, plan 003 §7).

Movimientos al azar con semilla fija, también corregidos y anulados. El reporte se
compara con los totales de GET /movements, que usan otra consulta.
"""

import random
from collections.abc import Callable
from datetime import date, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from finanzas.db.models import Account, Category, Movement, User
from finanzas.domain.accounts import AccountType
from finanzas.domain.categories import CategoryKind
from finanzas.domain.dates import FixedClock
from finanzas.domain.movements import AdjustmentDirection, MovementType

API = "/api/v1"
START = date(2026, 12, 15)
TODAY = date(2027, 3, 10)
MONTHS = {  # mes → (primer día, último día)
    "2026-12": ("2026-12-01", "2026-12-31"),
    "2027-01": ("2027-01-01", "2027-01-31"),
    "2027-02": ("2027-02-01", "2027-02-28"),
    "2027-03": ("2027-03-01", "2027-03-31"),
}
MOVEMENTS = 250  # suficientes para que cada mes tenga de todo


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock(f"{TODAY}T10:00:00-05:00")


@pytest.fixture(params=[1, 2, 3])
def categories(
    request: pytest.FixtureRequest,
    client: TestClient,
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_account: Callable[..., Account],
    make_category: Callable[..., Category],
    make_movement: Callable[..., Movement],
) -> list[Category]:
    """Registra movimientos de todo tipo; corrige unos y anula otros por la API."""
    rng = random.Random(request.param)
    bank = make_account(owner_a, initial_balance_cents=10**9, start_date=START)
    accounts = [
        bank,
        make_account(owner_a, AccountType.POCKET, parent=bank, start_date=START),
        make_account(owner_a, AccountType.CASH, start_date=date(2026, 12, 20)),
    ]
    by_kind = {
        MovementType.EXPENSE: [make_category(owner_a) for _ in range(4)],
        MovementType.INCOME: [
            make_category(owner_a, CategoryKind.INCOME) for _ in range(2)
        ],
    }

    def any_day() -> date:
        first = date(2026, 12, 20)
        return first + timedelta(days=rng.randint(0, (TODAY - first).days))

    done = []
    for _ in range(MOVEMENTS):
        kind = rng.choices(list(MovementType), weights=[3, 1, 1, 1, 1])[0]
        source, target = rng.sample(accounts, 2)
        direction = rng.choice(list(AdjustmentDirection))
        adjusts = kind is MovementType.ADJUSTMENT
        leaves = kind in {MovementType.EXPENSE, MovementType.TRANSFER} or (
            adjusts and direction is AdjustmentDirection.OUT
        )
        enters = kind is not MovementType.EXPENSE and not (adjusts and leaves)
        done.append(
            make_movement(
                owner_a,
                kind,
                amount_cents=rng.randint(1, 50_000_000),
                on=any_day(),
                from_account=source if leaves else None,
                to_account=target if enters else None,
                category=rng.choice(by_kind[kind]) if kind in by_kind else None,
                adjustment_direction=direction if adjusts else None,
            )
        )

    for movement in rng.sample(done, 40):
        path = f"{API}/movements/{movement.id}"
        if rng.random() < 0.5:
            response = client.post(f"{path}/void")
        elif movement.type is MovementType.ADJUSTMENT:
            continue  # los ajustes no se corrigen
        else:
            fields = {
                "amount_cents": rng.randint(1, 50_000_000),
                "date": any_day().isoformat(),
            }
            if movement.type in by_kind:
                fields["category_id"] = str(rng.choice(by_kind[movement.type]).id)
            response = client.patch(path, json=fields)
        assert response.status_code == 200, response.text

    everything = [c for group in by_kind.values() for c in group]
    everything[0].archived_at = clock.now()  # archivar no cambia las sumas
    db_session.flush()
    return everything


def get(client: TestClient, path: str, **params: Any) -> Any:
    response = client.get(API + path, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def listed(client: TestClient, first: str, last: str, **params: Any) -> dict[str, int]:
    """Los totales del listado de movimientos (001 RF-17)."""
    body = get(client, "/movements", date_from=first, date_to=last, limit=1, **params)
    totals: dict[str, int] = body["totals"]
    return totals


def test_rnf_2_the_report_matches_the_list_of_movements(
    client: TestClient, categories: list[Category]
) -> None:
    evolution = {p["month"]: p for p in get(client, "/reports/2027-03")["evolution"]}
    assert list(evolution) == list(MONTHS)
    for month, (first, last) in MONTHS.items():
        report, expected = (
            get(client, f"/reports/{month}"),
            listed(client, first, last),
        )
        assert expected["expense_cents"] > 0 and expected["yield_cents"] > 0
        totals = report["totals"]
        for key in ("income_cents", "yield_cents", "expense_cents"):
            assert totals[key] == expected[key], (month, key)
        assert totals["savings_cents"] == expected["net_cents"]
        for key in ("income_cents", "expense_cents", "savings_cents"):
            assert evolution[month][key] == totals[key], (month, key)


def test_rnf_2_the_categories_add_up_to_the_total(
    client: TestClient, categories: list[Category]
) -> None:
    client.put(
        f"{API}/categories/{categories[1].id}/budget", json={"amount_cents": 10**7}
    )
    for month, (first, last) in MONTHS.items():
        report = get(client, f"/reports/{month}")
        for side, total in [("expenses", "expense_cents"), ("incomes", "income_cents")]:
            assert (
                sum(line["amount_cents"] for line in report[side])
                == report["totals"][total]
            ), (month, side)
        budgets = report["budgets"]
        assert (
            budgets["spent_cents"] + budgets["unbudgeted_cents"]
            == report["totals"]["expense_cents"]
        )
        # Y cada detalle, con el listado filtrado por esa categoría.
        for category in categories:
            detail = get(client, f"/reports/{month}/categories/{category.id}")
            expected = listed(client, first, last, category_id=str(category.id))
            assert detail["amount_cents"] == (
                expected["expense_cents"] + expected["income_cents"]
            ), (month, category.name)


def test_rnf_2_the_comparison_matches_the_same_days_of_the_list(
    client: TestClient, categories: list[Category]
) -> None:
    now = listed(client, "2027-03-01", "2027-03-10")
    before = listed(client, "2027-02-01", "2027-02-10")
    comparison = get(client, "/reports/2027-03")["comparison"]
    for key, total in [
        ("income", "income_cents"),
        ("expense", "expense_cents"),
        ("savings", "net_cents"),
    ]:
        assert comparison[key]["delta_cents"] == now[total] - before[total], key


def test_rnf_2_balances_with_the_date_of_today_are_the_current_ones(
    client: TestClient, categories: list[Category]
) -> None:
    current = get(client, "/balances")
    today = get(client, "/balances", date=TODAY.isoformat())
    assert len(current["accounts"]) == 3
    assert today == {**current, "accounts_not_started": 0}
