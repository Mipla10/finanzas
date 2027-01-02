"""003 T26: el reporte con 10.000 movimientos, p95 < 300 ms (003 RNF-3, R-3).

Se mide en local con `uv run pytest -m perf -s`; la CI no lo corre porque su máquina
varía. Son tres años de datos sintéticos: el reporte resume todo el historial.
"""

import random
import uuid
from collections.abc import Callable
from datetime import date, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, insert, select
from sqlalchemy.orm import Session
from support import p95_ms

from finanzas.db.models import Account, Category, Movement, User
from finanzas.domain.accounts import AccountType
from finanzas.domain.categories import CategoryKind
from finanzas.domain.dates import FixedClock
from finanzas.domain.movements import AdjustmentDirection, MovementType

pytestmark = pytest.mark.perf

STORED = 10_000
P95_LIMIT_MS = 300
START = date(2027, 1, 1)
TODAY = date(2029, 12, 20)


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock(f"{TODAY}T10:00:00-05:00")


@pytest.fixture
def category_id(
    client: TestClient,
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_account: Callable[..., Account],
    make_category: Callable[..., Category],
) -> uuid.UUID:
    """10.000 movimientos de todo tipo y 12 topes; devuelve una categoría con tope."""
    rng = random.Random(3)
    bank = make_account(owner_a, name="Banco Perf", start_date=START)
    accounts = [
        bank,
        make_account(owner_a, AccountType.POCKET, parent=bank, start_date=START),
        make_account(owner_a, AccountType.DIGITAL_WALLET, start_date=START),
        make_account(owner_a, AccountType.CASH, start_date=START),
    ]
    expense = [make_category(owner_a) for _ in range(12)]
    income = [make_category(owner_a, CategoryKind.INCOME) for _ in range(3)]
    for category in expense:
        response = client.put(
            f"/api/v1/categories/{category.id}/budget",
            json={"amount_cents": 500_000_000},
        )
        assert response.status_code == 204

    now = clock.now()
    rows = []
    for _ in range(STORED):
        kind = rng.choices(list(MovementType), weights=[80, 8, 8, 2, 2])[0]
        source, target = rng.sample(accounts, 2)
        adjusts = kind is MovementType.ADJUSTMENT  # aquí, siempre de salida
        leaves = adjusts or kind in {MovementType.EXPENSE, MovementType.TRANSFER}
        enters = kind is not MovementType.EXPENSE and not adjusts
        chosen = {MovementType.EXPENSE: expense, MovementType.INCOME: income}.get(kind)
        rows.append(
            {
                "id": uuid.uuid4(),
                "owner_id": owner_a.id,
                "type": kind,
                "adjustment_direction": AdjustmentDirection.OUT if adjusts else None,
                "amount_cents": rng.randint(100, 50_000_000),
                "date": START + timedelta(days=rng.randint(0, (TODAY - START).days)),
                "from_account_id": source.id if leaves else None,
                "to_account_id": target.id if enters else None,
                "category_id": rng.choice(chosen).id if chosen else None,
                "created_at": now,
                "updated_at": now,
                "current_version": 1,
            }
        )
    db_session.execute(insert(Movement), rows)
    db_session.flush()
    return expense[0].id


def test_s003_rnf_3_report_detail_and_past_balances_p95_under_300_ms(
    client: TestClient, db_session: Session, category_id: uuid.UUID
) -> None:
    assert db_session.scalar(select(func.count()).select_from(Movement)) >= STORED

    def measure(path: str, **params: Any) -> float:
        def call() -> None:
            response = client.get(f"/api/v1{path}", params=params)
            assert response.status_code == 200, response.text

        return p95_ms(call)

    # El mes en curso es el más caro: pide además los mismos días del anterior.
    results = {
        "reporte": measure("/reports/2029-12"),
        "detalle": measure(f"/reports/2029-12/categories/{category_id}"),
        "saldos a una fecha": measure("/balances", date="2029-06-30"),
    }
    print(
        f"\n003 RNF-3 con {STORED} movimientos, p95: "
        + ", ".join(f"{name} = {ms:.1f} ms" for name, ms in results.items())
    )
    assert max(results.values()) < P95_LIMIT_MS, results
