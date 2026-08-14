import logging
from typing import List, Dict, Any

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

logger = logging.getLogger(__name__)


async def execute_data_aggregation(
    session: AsyncSession,
    template_code: str,
    period: str,
    group_by_keys: List[str],
    sum_columns: List[str],
    text_priority_rules: Dict[str, List[str]],
) -> int:
    group_keys_str = ", ".join(group_by_keys)

    sum_clause = ", ".join(
        [f"SUM(CAST({col} AS numeric)) AS {col}" for col in sum_columns]
    )

    coalesce_clauses = []
    for field, priority_sources in text_priority_rules.items():
        case_when_statements = " ".join(
            [
                f"MAX(CASE WHEN source_type = '{source}' THEN {field} END)"
                for source in priority_sources
            ]
        )
        coalesce_clauses.append(
            f"COALESCE({case_when_statements}, MAX({field})) AS {field}"
        )

    text_resolution_str = ", ".join(coalesce_clauses) if coalesce_clauses else ""

    select_fields = f"{group_keys_str}, {sum_clause}"
    if text_resolution_str:
        select_fields += f", {text_resolution_str}"

    query = text(f"""
        INSERT INTO staging_consolidated (period, template_code, data_payload, is_valid)
        SELECT 
            :period,
            :template_code,
            jsonb_build_object(
                {', '.join([f"'{k}', {k}" for k in group_by_keys])},
                {', '.join([f"'{s}', {s}" for s in sum_columns])}
            ) AS data_payload,
            TRUE
        FROM staging_raw_records
        WHERE period = :period AND template_code = :template_code
        GROUP BY {group_keys_str}
    """)

    result = await session.execute(
        query, {"period": period, "template_code": template_code}
    )
    await session.commit()

    rowcount = result.rowcount
    logger.info(
        f"Aggregation completed: {rowcount} consolidated records for {template_code}/{period}"
    )
    return rowcount


async def get_aggregated_summary(
    session: AsyncSession,
    template_code: str,
    period: str,
    sum_columns: List[str],
) -> Dict[str, Any]:
    sum_clause = ", ".join(
        [f"SUM((data_payload->>'{col}')::numeric) AS {col}" for col in sum_columns]
    )

    query = text(f"""
        SELECT 
            COUNT(*) as total_records,
            {sum_clause}
        FROM staging_consolidated
        WHERE period = :period AND template_code = :template_code
    """)

    result = await session.execute(
        query, {"period": period, "template_code": template_code}
    )
    row = result.fetchone()

    if not row:
        return {"total_records": 0, "totals": {}}

    totals = {}
    for col in sum_columns:
        totals[col] = float(row[col] or 0)

    return {"total_records": row[0], "totals": totals}
