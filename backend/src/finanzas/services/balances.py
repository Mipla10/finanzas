"""«¿Cuánto tengo?»: saldos, subtotales y total (RF-15, RF-16, plan §3.2)."""

import uuid
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date

from sqlalchemy.orm import Session

from finanzas.db.models import Account
from finanzas.db.repositories import accounts as accounts_repo
from finanzas.db.repositories.balances import balances_for_owner
from finanzas.domain.balances import AccountInfo, BalanceSummary, summarize_balances
from finanzas.domain.dates import Clock, validate_not_future


def _infos(accounts: Iterable[Account]) -> list[AccountInfo]:
    return [
        AccountInfo(
            a.id,
            a.name,
            a.type,
            a.parent_id,
            a.initial_balance_cents,
            archived=a.archived_at is not None,
        )
        for a in accounts
    ]


def get_balances(session: Session, owner_id: uuid.UUID) -> BalanceSummary:
    """Saldo de cada cuenta del dueño, subtotal «banco + bolsillos» y total.

    Incluye las archivadas: suman al total y se muestran solo si su saldo no
    es cero. Los saldos los calcula la BD en una consulta (DT-1).
    """
    accounts = accounts_repo.list_owned(session, owner_id, include_archived=True)
    return summarize_balances(_infos(accounts), balances_for_owner(session, owner_id))


@dataclass(frozen=True)
class PastBalances:
    summary: BalanceSummary
    accounts_not_started: int  # las que empezaron después: no están en el resumen


def get_balances_on(
    session: Session, owner_id: uuid.UUID, clock: Clock, on: date
) -> PastBalances:
    """Los mismos saldos, al terminar ese día (003 RF-15, plan 003 §4.3)."""
    validate_not_future(on, today=clock.today())
    accounts = accounts_repo.list_owned(session, owner_id, include_archived=True)
    started = [a for a in accounts if a.start_date <= on]
    balances = balances_for_owner(session, owner_id, until=on)
    return PastBalances(
        summary=summarize_balances(_infos(started), balances),
        accounts_not_started=len(accounts) - len(started),
    )
