"""GET /balances: «¿cuánto tengo?» (RF-15, RF-16, 003 RF-15, plan §4.2)."""

import datetime as dt
from typing import Any

from fastapi import APIRouter

from finanzas.api.deps import ClockDep, OwnerDep, SessionDep
from finanzas.api.schemas.balances import (
    AccountBalanceOut,
    BalancesOut,
    BankGroupOut,
    PastBalancesOut,
)
from finanzas.api.schemas.errors import error_responses
from finanzas.domain.balances import BalanceSummary
from finanzas.services.balances import get_balances, get_balances_on

router = APIRouter(tags=["saldos"])


def _summary_fields(summary: BalanceSummary) -> dict[str, Any]:
    return {
        "accounts": [
            AccountBalanceOut(
                id=a.account_id,
                name=a.name,
                type=a.type,
                parent_id=a.parent_id,
                archived=a.archived,
                balance_cents=a.balance_cents,
            )
            for a in summary.accounts
        ],
        "groups": [
            BankGroupOut(
                bank_id=g.bank_id, name=g.name, subtotal_cents=g.subtotal_cents
            )
            for g in summary.groups
        ],
        "total_cents": summary.total_cents,
    }


@router.get(
    "/balances",
    summary="Saldos por cuenta, subtotales y total",
    response_description="Saldos.",
    responses=error_responses(422),
)
def balances(
    session: SessionDep,
    owner_id: OwnerDep,
    clock: ClockDep,
    date: dt.date | None = None,
) -> PastBalancesOut | BalancesOut:
    """Saldo propio de cada cuenta, subtotal «banco + bolsillos» y total general (RF-15,
    RF-16). Las cuentas archivadas aparecen solo si su saldo no es cero. Con `date`, los
    saldos al terminar ese día y cuántas cuentas aún no empezaban; una fecha futura se
    rechaza.
    """
    if date is None:
        return BalancesOut(**_summary_fields(get_balances(session, owner_id)))
    past = get_balances_on(session, owner_id, clock, date)
    return PastBalancesOut(
        **_summary_fields(past.summary),
        accounts_not_started=past.accounts_not_started,
    )
