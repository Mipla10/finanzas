"""003 T6 y T7: el reporte del mes y el detalle de una categoría (RF-1, RF-5 a RF-12).

MARCH es el ejemplo de plan 003 §3.8, con los valores calculados a mano.
"""

import uuid
from collections.abc import Iterable
from datetime import date

from finanzas.domain.budgets import BudgetEntry, BudgetStatus
from finanzas.domain.categories import CategoryKind
from finanzas.domain.months import Month
from finanzas.domain.movements import AdjustmentDirection, MovementType
from finanzas.domain.reports import (
    CategoryInfo,
    Change,
    MonthReport,
    MonthStatus,
    MonthSum,
    NoComparison,
    ReportData,
    build_category_report,
    build_month_report,
)
from finanzas.domain.tips import Tip, TipCode

T = MovementType
JAN, FEB, MAR = Month(2027, 1), Month(2027, 2), Month(2027, 3)
START = date(2027, 1, 1)
MARCH_10 = date(2027, 3, 10)
K = 100000  # mil pesos, en centavos


def category(
    name: str, kind: CategoryKind = CategoryKind.EXPENSE, archived: bool = False
) -> CategoryInfo:
    return CategoryInfo(uuid.uuid4(), name, kind, archived)


SALARY = category("Salario", CategoryKind.INCOME)
HOME, FOOD, TRANSPORT, CLOTHES, DELIVERY = (
    category(name)
    for name in ("Vivienda", "Alimentación", "Transporte", "Ropa", "Domicilios")
)


def spent(month: Month, info: CategoryInfo, amount: int, count: int = 1) -> MonthSum:
    return MonthSum(month, T.EXPENSE, info.id, None, amount, count)


def earned(month: Month, amount: int, info: CategoryInfo = SALARY) -> MonthSum:
    return MonthSum(month, T.INCOME, info.id, None, amount, 1)


def yielded(month: Month, amount: int) -> MonthSum:
    return MonthSum(month, T.YIELD, None, None, amount, 1)


def adjusted(month: Month, amount: int, direction: AdjustmentDirection) -> MonthSum:
    return MonthSum(month, T.ADJUSTMENT, None, direction, amount, 1)


TRANSFER = MonthSum(FEB, T.TRANSFER, None, None, 5000, 1)


def report(
    rows: Iterable[MonthSum],
    month: Month = FEB,
    *categories: CategoryInfo,
    today: date = MARCH_10,
    same_days: Iterable[MonthSum] = (),
    budgets: Iterable[BudgetEntry] = (),
    start: date | None = START,
) -> MonthReport:
    data = ReportData(
        sums=list(rows),
        same_days=list(same_days),
        categories=list(categories) or [SALARY, HOME, FOOD],
        budgets=list(budgets),
        earliest_start=start,
    )
    return build_month_report(month, today, data)


# --- Plan §3.8 (en miles de pesos) ---

PLAN = ReportData(
    sums=[
        *(earned(m, 2000 * K) for m in (JAN, FEB, MAR)),
        *(yielded(m, 10 * K) for m in (JAN, FEB)),
        *(spent(m, HOME, 800 * K) for m in (JAN, FEB, MAR)),
        spent(JAN, FOOD, 300 * K),
        spent(FEB, FOOD, 350 * K),
        spent(MAR, FOOD, 180 * K, count=2),
        spent(JAN, TRANSPORT, 100 * K),
        spent(FEB, TRANSPORT, 120 * K),
        spent(FEB, CLOTHES, 150 * K),
        spent(MAR, DELIVERY, 130 * K, count=2),
        adjusted(JAN, 45 * K, AdjustmentDirection.OUT),
    ],
    same_days=[  # del 1 al 10 de febrero
        earned(FEB, 2000 * K),
        spent(FEB, HOME, 800 * K),
        spent(FEB, FOOD, 120 * K),
        spent(FEB, TRANSPORT, 40 * K),
    ],
    categories=[SALARY, HOME, FOOD, TRANSPORT, CLOTHES, DELIVERY],
    budgets=[
        BudgetEntry(HOME.id, JAN, 800 * K),
        BudgetEntry(FOOD.id, JAN, 400 * K),
        BudgetEntry(FOOD.id, MAR, 200 * K),
        BudgetEntry(DELIVERY.id, MAR, 100 * K),
    ],
    earliest_start=START,
)


def plan_report(month: Month) -> MonthReport:
    return build_month_report(month, MARCH_10, PLAN)


def test_plan_march_totals_comparison_and_average() -> None:
    march = plan_report(MAR)
    assert (march.status, march.first_month) == (MonthStatus.IN_PROGRESS, JAN)
    assert (march.date_from, march.date_to) == (date(2027, 3, 1), MARCH_10)
    totals = march.totals
    assert (totals.income_cents, totals.expense_cents, totals.savings_cents) == (
        2000 * K,
        1110 * K,
        890 * K,
    )
    assert totals.savings_percent == 45

    comparison = march.comparison
    assert comparison is not None and march.no_comparison_reason is None
    assert comparison.period.same_days
    assert comparison.period.date_to == date(2027, 2, 10)
    assert comparison.income == Change(0, 0)
    assert comparison.expense == Change(150 * K, 16)
    assert comparison.savings == Change(-150 * K, None)

    average = march.average
    assert (average.months_used, average.months_missing) == (2, 0)
    assert (average.income_cents, average.expense_cents, average.savings_cents) == (
        2010 * K,
        1310 * K,
        700 * K,
    )


def test_plan_march_expenses_by_category() -> None:
    """Transporte bajó a cero; Ropa solo tuvo gasto después del día 10: no aparece."""
    assert [
        (e.name, e.amount_cents, e.share_percent, e.change, e.average_cents)
        for e in plan_report(MAR).expenses
    ] == [
        ("Vivienda", 800 * K, 72, Change(0, 0), 800 * K),
        ("Alimentación", 180 * K, 16, Change(60 * K, 50), 325 * K),
        ("Domicilios", 130 * K, 12, Change(130 * K, None), 0),
        ("Transporte", 0, 0, Change(-40 * K, -100), 110 * K),
    ]


def test_plan_march_budgets() -> None:
    budgets = plan_report(MAR).budgets
    assert [
        (b.name, b.used_percent, b.remaining_cents, b.status) for b in budgets.items
    ] == [
        ("Domicilios", 130, -30 * K, BudgetStatus.OVER),
        ("Vivienda", 100, 0, BudgetStatus.NEAR),
        ("Alimentación", 90, 20 * K, BudgetStatus.NEAR),
    ]
    assert (budgets.limit_cents, budgets.spent_cents) == (1100 * K, 1110 * K)
    assert budgets.unbudgeted_cents == 0


def test_plan_february_is_compared_complete_and_has_no_average() -> None:
    february = plan_report(FEB)
    assert february.date_to == date(2027, 2, 28)
    assert february.comparison is not None
    assert not february.comparison.period.same_days
    assert february.comparison.expense == Change(220 * K, 18)
    assert (february.average.months_used, february.average.months_missing) == (1, 1)
    assert february.average.expense_cents is None
    assert {e.average_cents for e in february.expenses} == {None}
    # Ropa y Transporte no tienen tope: 150 + 120.
    assert february.budgets.unbudgeted_cents == 270 * K


def test_plan_january_has_nothing_to_compare_with() -> None:
    january = plan_report(JAN)
    assert january.comparison is None
    assert january.no_comparison_reason is NoComparison.PREVIOUS_INCOMPLETE
    assert {e.change for e in january.expenses} == {None}
    assert january.totals.yield_cents == 10 * K
    assert [(i.category_id, i.name) for i in january.incomes] == [
        (SALARY.id, "Salario"),
        (None, "Rendimientos"),  # un renglón propio, que no es una categoría
    ]


# --- Casos límite ---


def test_s003_cl_1_exact_values_with_the_adjustment_aside() -> None:
    """La consulta no trae transferencias (T14); si llegara una, no contaría."""
    result = report(
        [
            TRANSFER,
            earned(FEB, 10000),
            yielded(FEB, 1000),
            spent(FEB, FOOD, 3000),
            adjusted(FEB, 500, AdjustmentDirection.OUT),
        ]
    )
    totals = result.totals
    assert (totals.income_cents, totals.yield_cents) == (11000, 1000)
    assert (totals.expense_cents, totals.savings_cents) == (3000, 8000)
    assert totals.savings_percent == 73
    assert (result.adjustments.in_cents, result.adjustments.out_cents) == (0, 500)


def test_incoming_adjustments_are_aside_too() -> None:
    result = report([adjusted(FEB, 700, AdjustmentDirection.IN)])
    assert (result.adjustments.in_cents, result.adjustments.out_cents) == (700, 0)


def test_s003_cl_2_without_income_savings_are_negative_without_percent() -> None:
    totals = report([spent(FEB, FOOD, 3000)]).totals
    assert (totals.income_cents, totals.savings_cents) == (0, -3000)
    assert totals.savings_percent is None


def test_s003_cl_4_only_transfers_and_adjustments_is_a_month_without_records() -> None:
    result = report([TRANSFER, adjusted(FEB, 500, AdjustmentDirection.OUT)])
    assert not result.has_records
    assert (result.expenses, result.incomes) == ([], [])
    assert report([spent(FEB, FOOD, 1)]).has_records


def test_s003_cl_17_ties_go_in_alphabetical_order() -> None:
    names = ["Ropa", "ÉXITO", "ñapa", "educación", "Nómina"]
    infos = [category(name) for name in names]
    rows = [spent(FEB, info, 3000) for info in infos]
    assert [e.name for e in report(rows, FEB, *infos).expenses] == [
        "educación",
        "ÉXITO",
        "Nómina",
        "ñapa",
        "Ropa",
    ]


def test_s003_cl_19_an_archived_category_is_shown_and_marked() -> None:
    old = category("Vieja", archived=True)
    result = report([spent(FEB, old, 100), spent(FEB, FOOD, 50)], FEB, old, FOOD)
    assert [(e.name, e.archived) for e in result.expenses] == [
        ("Vieja", True),
        ("Alimentación", False),
    ]


def test_categories_down_to_zero_go_last() -> None:
    rows = [spent(JAN, HOME, 900), spent(JAN, DELIVERY, 5), spent(FEB, FOOD, 1)]
    result = report(rows, FEB, HOME, DELIVERY, FOOD)
    assert [(e.name, e.amount_cents, e.change) for e in result.expenses] == [
        ("Alimentación", 1, Change(1, None)),
        ("Domicilios", 0, Change(-5, -100)),
        ("Vivienda", 0, Change(-900, -100)),
    ]


def test_without_expenses_there_is_no_share() -> None:
    result = report([spent(JAN, FOOD, 900), earned(FEB, 100)])
    assert [(e.name, e.share_percent) for e in result.expenses] == [
        ("Alimentación", None)
    ]


def test_budget_sums_and_what_was_spent_outside_them() -> None:
    rows = [spent(FEB, FOOD, 300), spent(FEB, HOME, 50), earned(FEB, 999)]
    budgets = [BudgetEntry(FOOD.id, JAN, 200), BudgetEntry(DELIVERY.id, JAN, 100)]
    summary = report(rows, FEB, SALARY, FOOD, HOME, DELIVERY, budgets=budgets).budgets
    assert [(b.name, b.spent_cents) for b in summary.items] == [
        ("Alimentación", 300),
        ("Domicilios", 0),
    ]
    assert (summary.limit_cents, summary.spent_cents) == (300, 300)
    assert summary.unbudgeted_cents == 50


def test_without_accounts_the_first_month_is_the_current_one() -> None:
    result = report([], MAR, start=None)
    assert (result.first_month, result.has_records) == (MAR, False)


# --- T7: evolución (RF-10) ---


def test_plan_evolution_of_the_three_months() -> None:
    assert [
        (
            point.month,
            point.status,
            point.totals.income_cents,
            point.totals.expense_cents,
            point.totals.savings_cents,
        )
        for point in plan_report(MAR).evolution
    ] == [
        (JAN, MonthStatus.COMPLETE, 2010 * K, 1200 * K, 810 * K),
        (FEB, MonthStatus.COMPLETE, 2010 * K, 1420 * K, 590 * K),
        (MAR, MonthStatus.IN_PROGRESS, 2000 * K, 1110 * K, 890 * K),
    ]


def test_evolution_has_the_chosen_month_and_the_5_before() -> None:
    evolution = report([], Month(2027, 8), today=date(2027, 9, 1)).evolution
    assert [point.month.month for point in evolution] == [3, 4, 5, 6, 7, 8]


def test_evolution_does_not_go_before_the_first_month() -> None:
    assert [point.month for point in report([], FEB).evolution] == [JAN, FEB]
    before = report([], Month(2026, 11))  # anterior a mis cuentas (A-5)
    assert (before.evolution, before.has_records) == ([], False)
    assert before.status is MonthStatus.INCOMPLETE


def test_s003_cl_10_evolution_tells_why_a_month_is_not_comparable() -> None:
    """Gana el primero: en curso, incompleto, sin registros (plan §4.1)."""
    rows = [spent(JAN, FOOD, 1), spent(MAR, FOOD, 1)]
    result = report(rows, MAR, start=date(2027, 1, 10))
    assert [point.status for point in result.evolution] == [
        MonthStatus.INCOMPLETE,
        MonthStatus.NO_RECORDS,
        MonthStatus.IN_PROGRESS,
    ]
    # Incompleto y además sin registros; en curso y además incompleto y vacío.
    empty = report([], FEB, start=date(2027, 1, 10))
    assert empty.evolution[0].status is MonthStatus.INCOMPLETE
    first = report([], MAR, start=date(2027, 3, 5))
    assert first.status is MonthStatus.IN_PROGRESS


# --- T7: detalle de una categoría (RF-7) ---


def test_plan_detail_of_food_in_march() -> None:
    detail = build_category_report(FOOD, MAR, MARCH_10, PLAN)
    assert detail.category == FOOD
    assert (detail.month, detail.status) == (MAR, MonthStatus.IN_PROGRESS)
    assert (detail.date_from, detail.date_to) == (date(2027, 3, 1), MARCH_10)
    assert (detail.amount_cents, detail.share_percent) == (180 * K, 16)
    assert detail.change == Change(60 * K, 50)
    assert detail.period is not None and detail.period.same_days
    assert detail.no_comparison_reason is None
    assert (detail.average.months_used, detail.average.amount_cents) == (2, 325 * K)
    assert detail.budget is not None
    assert (detail.budget.limit_cents, detail.budget.used_percent) == (200 * K, 90)
    assert [(p.month, p.status, p.amount_cents) for p in detail.evolution] == [
        (JAN, MonthStatus.COMPLETE, 300 * K),
        (FEB, MonthStatus.COMPLETE, 350 * K),
        (MAR, MonthStatus.IN_PROGRESS, 180 * K),
    ]


def test_detail_of_an_income_category_has_no_budget() -> None:
    wrong = ReportData(
        sums=PLAN.sums,
        same_days=PLAN.same_days,
        categories=PLAN.categories,
        budgets=[BudgetEntry(SALARY.id, JAN, 1)],  # la app nunca lo permite
        earliest_start=START,
    )
    detail = build_category_report(SALARY, FEB, MARCH_10, wrong)
    assert detail.budget is None
    assert (detail.amount_cents, detail.share_percent) == (2000 * K, 100)
    assert detail.change == Change(0, 0)


def test_detail_without_movements_comparison_nor_average() -> None:
    detail = build_category_report(CLOTHES, JAN, MARCH_10, PLAN)
    assert (detail.amount_cents, detail.share_percent) == (0, 0)
    assert (detail.change, detail.period) == (None, None)
    assert detail.no_comparison_reason is NoComparison.PREVIOUS_INCOMPLETE
    assert (detail.average.months_missing, detail.average.amount_cents) == (2, None)
    assert detail.budget is None


# --- T9: consejos del reporte (plan §3.8) ---


def test_plan_tips_of_each_month() -> None:
    """Vivienda llegó al 100 % con un solo gasto: no da consejo (CL-48)."""
    assert plan_report(MAR).tips == [
        Tip(TipCode.BUDGET_OVER, DELIVERY.id, "Domicilios", amount_cents=30 * K),
        Tip(TipCode.BUDGET_NEAR, FOOD.id, "Alimentación", percent=90, days_left=21),
    ]
    assert plan_report(FEB).tips == [Tip(TipCode.MONTH_SAVED, percent=29)]
    assert plan_report(JAN).tips == [
        Tip(TipCode.OUTGOING_ADJUSTMENTS, amount_cents=45 * K),
        Tip(TipCode.MONTH_SAVED, percent=40),
    ]


def test_above_average_tip_needs_two_comparable_months() -> None:
    rows = [spent(JAN, FOOD, 100), spent(FEB, FOOD, 100), spent(MAR, FOOD, 9000 * K)]
    [tip] = report(rows, MAR).tips
    assert (tip.code, tip.category_id) == (TipCode.ABOVE_AVERAGE, FOOD.id)
    assert report(rows[1:], MAR).tips == []  # solo febrero es comparable
