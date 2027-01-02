"""T42: saldos por cuenta, subtotal banco + bolsillos y total (RF-15, RF-16, CL-4).

Carga en la BD real el ejemplo de plan §2.4 y exige sus valores exactos.
Al final, 003 T21: los mismos saldos al terminar un día pasado (003 RF-15).
"""

from collections.abc import Callable
from datetime import date

import pytest
from sqlalchemy.orm import Session

from finanzas.db.models import Account, Movement, User
from finanzas.domain.accounts import AccountType
from finanzas.domain.dates import FixedClock
from finanzas.domain.errors import InvalidData
from finanzas.domain.movements import MovementType
from finanzas.services import balances as service


def test_plan_example_gives_the_exact_hand_calculated_values(
    db_session: Session, owner_a: User, month_scenario: dict[str, Account]
) -> None:
    accounts = month_scenario

    summary = service.get_balances(db_session, owner_a.id)

    assert [(a.name, a.balance_cents, a.archived) for a in summary.accounts] == [
        ("Lulo", 279300000, False),
        ("Ahorro", 351234567, False),
        ("Nequi", 17150000, False),
        ("Efectivo", 25000000, False),
    ]
    assert summary.accounts[1].parent_id == accounts["Lulo"].id
    assert [(g.bank_id, g.name, g.subtotal_cents) for g in summary.groups] == [
        (accounts["Lulo"].id, "Lulo", 630534567)
    ]
    assert summary.total_cents == 672684567


def test_archived_accounts_hidden_at_zero_shown_marked_otherwise(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_account: Callable[..., Account],
) -> None:
    at_zero = make_account(owner_a, name="Vieja Prueba", initial_balance_cents=0)
    with_money = make_account(
        owner_a, name="Olvidada Prueba", initial_balance_cents=700
    )
    active = make_account(owner_a, name="Activa Prueba", initial_balance_cents=300)
    at_zero.archived_at = with_money.archived_at = clock.now()
    db_session.flush()

    summary = service.get_balances(db_session, owner_a.id)

    shown = {a.account_id: a.archived for a in summary.accounts}
    assert shown == {with_money.id: True, active.id: False}
    assert summary.total_cents == 1000  # la de 0 no suma nada, pero cuenta


def test_only_my_accounts_and_empty_when_i_have_none(
    db_session: Session,
    owner_a: User,
    owner_b: User,
    make_account: Callable[..., Account],
) -> None:
    empty = service.get_balances(db_session, owner_a.id)
    assert (empty.accounts, empty.groups, empty.total_cents) == ([], [], 0)
    make_account(owner_b, initial_balance_cents=999)
    assert service.get_balances(db_session, owner_a.id).total_cents == 0


# --- 003 T21: al terminar un día pasado (hoy es 23 de noviembre de 2026) ---

MakeAccount = Callable[..., Account]
MakeMovement = Callable[..., Movement]


def nov(day: int) -> date:
    return date(2026, 11, day)


def balances_on(
    session: Session, owner: User, clock: FixedClock, on: date
) -> tuple[dict[str, int], int, int]:
    """({cuenta: saldo}, total, cuentas que aún no empezaban)."""
    past = service.get_balances_on(session, owner.id, clock, on)
    shown = {a.name: a.balance_cents for a in past.summary.accounts}
    return shown, past.summary.total_cents, past.accounts_not_started


def test_s003_cl_39_counts_the_movement_of_that_day_but_not_the_next(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_account: MakeAccount,
    make_movement: MakeMovement,
) -> None:
    cash = make_account(owner_a, name="Caja Prueba", initial_balance_cents=1000)
    make_movement(owner_a, from_account=cash, amount_cents=100, on=nov(15))
    make_movement(owner_a, from_account=cash, amount_cents=30, on=nov(16))
    for day, balance in [(14, 1000), (15, 900), (16, 870)]:
        assert balances_on(db_session, owner_a, clock, nov(day)) == (
            {"Caja Prueba": balance},
            balance,
            0,
        )


def test_s003_cl_40_leaves_out_the_account_that_had_not_started(
    db_session: Session, clock: FixedClock, owner_a: User, make_account: MakeAccount
) -> None:
    make_account(owner_a, name="Vieja", initial_balance_cents=500, start_date=nov(10))
    make_account(owner_a, name="Nueva", initial_balance_cents=70, start_date=nov(11))
    assert balances_on(db_session, owner_a, clock, nov(10)) == ({"Vieja": 500}, 500, 1)
    # El día que empieza ya cuenta.
    assert balances_on(db_session, owner_a, clock, nov(11)) == (
        {"Vieja": 500, "Nueva": 70},
        570,
        0,
    )


def test_s003_cl_41_before_every_account_the_list_is_empty(
    db_session: Session, clock: FixedClock, owner_a: User, make_account: MakeAccount
) -> None:
    make_account(owner_a, initial_balance_cents=500)
    make_account(owner_a, initial_balance_cents=500)
    assert balances_on(db_session, owner_a, clock, date(2026, 10, 31)) == ({}, 0, 2)


def test_s003_cl_43_an_archived_account_shows_its_balance_of_that_day(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_account: MakeAccount,
    make_movement: MakeMovement,
) -> None:
    old = make_account(owner_a, name="Vieja Prueba", initial_balance_cents=800)
    make_movement(owner_a, from_account=old, amount_cents=800, on=nov(20))
    old.archived_at = clock.now()
    db_session.flush()

    past = service.get_balances_on(db_session, owner_a.id, clock, nov(19))
    [shown] = past.summary.accounts
    assert (shown.name, shown.balance_cents, shown.archived) == (
        "Vieja Prueba",
        800,
        True,
    )
    # Cuando ya estaba en cero, se oculta como siempre.
    assert balances_on(db_session, owner_a, clock, nov(20)) == ({}, 0, 0)


def test_a_later_transfer_moves_neither_of_its_accounts(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    make_account: MakeAccount,
    make_movement: MakeMovement,
) -> None:
    bank = make_account(owner_a, name="Banco", initial_balance_cents=1000)
    pocket = make_account(owner_a, AccountType.POCKET, name="Bolsillo", parent=bank)
    make_movement(
        owner_a,
        MovementType.TRANSFER,
        from_account=bank,
        to_account=pocket,
        amount_cents=400,
        on=nov(12),
    )
    before, after = (
        balances_on(db_session, owner_a, clock, nov(day)) for day in (11, 12)
    )
    assert before == ({"Banco": 1000, "Bolsillo": 0}, 1000, 0)
    assert after == ({"Banco": 600, "Bolsillo": 400}, 1000, 0)


def test_subtotals_and_voided_movements_work_as_they_do_today(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    month_scenario: dict[str, Account],
) -> None:
    """Plan 001 §2.4, al terminar el 10 de noviembre: faltan M7 y M8."""
    past = service.get_balances_on(db_session, owner_a.id, clock, nov(10))
    assert {a.name: a.balance_cents for a in past.summary.accounts} == {
        "Lulo": 279300000,
        "Ahorro": 350000000,
        "Nequi": 17500000,
        "Efectivo": 25000000,  # M6 está anulado
    }
    assert [g.subtotal_cents for g in past.summary.groups] == [629300000]
    assert past.summary.total_cents == 671800000


def test_with_the_date_of_today_it_is_the_current_balance(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    month_scenario: dict[str, Account],
) -> None:
    past = service.get_balances_on(db_session, owner_a.id, clock, clock.today())
    assert past.summary == service.get_balances(db_session, owner_a.id)
    assert past.accounts_not_started == 0


def test_a_future_date_is_rejected(
    db_session: Session, clock: FixedClock, owner_a: User
) -> None:
    with pytest.raises(InvalidData) as caught:
        service.get_balances_on(db_session, owner_a.id, clock, nov(24))
    assert (caught.value.code, caught.value.field) == ("date_in_future", "date")


def test_accounts_of_another_user_are_not_even_counted(
    db_session: Session,
    clock: FixedClock,
    owner_a: User,
    owner_b: User,
    make_account: MakeAccount,
) -> None:
    make_account(owner_b, initial_balance_cents=999)
    make_account(owner_b, start_date=nov(20))
    assert balances_on(db_session, owner_a, clock, nov(15)) == ({}, 0, 0)
