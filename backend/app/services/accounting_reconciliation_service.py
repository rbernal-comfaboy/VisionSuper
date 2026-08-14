from decimal import Decimal, ROUND_HALF_UP
from typing import Dict, Any

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text


async def validate_accounting_square(
    session: AsyncSession,
    report_id: str,
    accounting_control_total: Decimal,
) -> Dict[str, Any]:
    query = text("""
        SELECT COALESCE(SUM((data_payload->>'aporte_total')::numeric), 0) as total_xml
        FROM staging_consolidated
        WHERE report_id = :report_id
    """)

    result = await session.execute(query, {"report_id": report_id})
    total_xml = Decimal(str(result.scalar_one_or_none() or 0))

    total_xml = total_xml.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    accounting_control_total = accounting_control_total.quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )

    delta = abs(total_xml - accounting_control_total)

    is_squared = delta == Decimal("0")

    if not is_squared:
        return {
            "status": "DESCALCE_CONTABLE",
            "is_squared": False,
            "total_contabilidad": float(accounting_control_total),
            "total_reporte_xml": float(total_xml),
            "difference_delta": float(delta),
            "message": f"Error de Conciliacion: Existe una diferencia de ${delta:,.2f} entre la contabilidad y el desglose del reporte.",
        }

    return {
        "status": "CUADRE_EXITOSO",
        "is_squared": True,
        "total_contabilidad": float(accounting_control_total),
        "total_reporte_xml": float(total_xml),
        "difference_delta": 0.0,
        "message": "Conciliacion exitosa. Cierre financiero al 100% (Delta = 0).",
    }


async def get_accounting_breakdown(
    session: AsyncSession,
    report_id: str,
) -> Dict[str, Any]:
    query = text("""
        SELECT 
            (data_payload->>'entidad') as entidad,
            SUM((data_payload->>'aporte_total')::numeric) as total_aporte
        FROM staging_consolidated
        WHERE report_id = :report_id
        GROUP BY (data_payload->>'entidad')
        ORDER BY total_aporte DESC
    """)

    result = await session.execute(query, {"report_id": report_id})
    rows = result.fetchall()

    breakdown = []
    grand_total = Decimal("0")

    for row in rows:
        entidad = row[0] or "Sin entidad"
        total = Decimal(str(row[1] or 0))
        grand_total += total
        breakdown.append({"entidad": entidad, "total_aporte": float(total)})

    return {
        "report_id": report_id,
        "breakdown": breakdown,
        "grand_total": float(grand_total.quantize(Decimal("0.01"))),
    }
