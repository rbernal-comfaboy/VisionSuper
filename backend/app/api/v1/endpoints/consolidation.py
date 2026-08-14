from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.auth_and_templates import User
from app.schemas.consolidation import (
    AggregationRequest,
    AggregationResponse,
    ReconciliationResponse,
    AccountingBreakdownResponse,
)
from app.services.auth_service import get_current_user
from app.services.aggregation_service import (
    execute_data_aggregation,
    get_aggregated_summary,
)
from app.services.accounting_reconciliation_service import (
    validate_accounting_square,
    get_accounting_breakdown,
)

router = APIRouter(
    prefix="/consolidation", tags=["Consolidacion y Cuadre Contable"]
)


@router.post("/aggregate", response_model=AggregationResponse)
async def run_aggregation(
    request: AggregationRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows_consolidated = await execute_data_aggregation(
        session=db,
        template_code=request.template_code,
        period=request.period,
        group_by_keys=request.group_by_keys,
        sum_columns=request.sum_columns,
        text_priority_rules=request.text_priority_rules or {},
    )

    return AggregationResponse(
        status="ok",
        rows_consolidated=rows_consolidated,
        template_code=request.template_code,
        period=request.period,
    )


@router.get("/summary/{template_code}/{period}")
async def get_summary(
    template_code: str,
    period: str,
    sum_columns: str = "aporte_total",
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    columns = [c.strip() for c in sum_columns.split(",")]
    summary = await get_aggregated_summary(db, template_code, period, columns)
    return summary


@router.post("/reconcile/{report_id}", response_model=ReconciliationResponse)
async def reconcile_report_accounting(
    report_id: str,
    control_total: float,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    result = await validate_accounting_square(
        db, report_id, Decimal(str(control_total))
    )

    if not result["is_squared"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=result
        )

    return result


@router.get("/breakdown/{report_id}", response_model=AccountingBreakdownResponse)
async def get_report_breakdown(
    report_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return await get_accounting_breakdown(db, report_id)
