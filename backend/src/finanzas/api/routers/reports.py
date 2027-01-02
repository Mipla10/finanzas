"""Endpoints de reportes (003 RF-4 a RF-13, plan 003 §4)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Path

from finanzas.api.deps import ClockDep, OwnerDep, SessionDep
from finanzas.api.schemas.errors import error_responses
from finanzas.api.schemas.reports import CategoryReportOut, MonthReportOut
from finanzas.domain.months import Month
from finanzas.services import reports as service

router = APIRouter(prefix="/reports", tags=["reportes"])

# Texto y no fecha: el formato lo revisa el dominio, con su mensaje en español.
MonthPath = Annotated[
    str, Path(description="Mes con formato AAAA-MM.", examples=["2027-03"])
]


@router.get(
    "/{month}",
    summary="Reporte de un mes",
    response_description="El reporte.",
    responses=error_responses(422),
)
def month_report(
    month: MonthPath, session: SessionDep, owner_id: OwnerDep, clock: ClockDep
) -> MonthReportOut:
    """Lo que entró, lo gastado y lo ahorrado en el mes, por categoría y comparado con
    el mes anterior y con el promedio, con topes, evolución y consejos. Un mes futuro se
    rechaza; uno anterior al primero responde sin registros.
    """
    report = service.get_month_report(session, owner_id, clock, Month.parse(month))
    return MonthReportOut.of(report)


@router.get(
    "/{month}/categories/{category_id}",
    summary="Detalle de una categoría en un mes",
    response_description="El detalle.",
    responses=error_responses(404, 422),
)
def category_report(
    month: MonthPath,
    category_id: uuid.UUID,
    session: SessionDep,
    owner_id: OwnerDep,
    clock: ClockDep,
) -> CategoryReportOut:
    """Total de la categoría en el mes, su comparación, su promedio, su tope y su
    evolución (RF-7). Sus movimientos se piden a `GET /movements` con el mes y la
    categoría.
    """
    report = service.get_category_report(
        session, owner_id, clock, Month.parse(month), category_id
    )
    return CategoryReportOut.of(report)
