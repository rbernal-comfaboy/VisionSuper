from typing import List, Optional, Dict, Any

from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text, select

from app.models.column_config import ColumnConfig


async def get_column_config(
    session: AsyncSession, template_code: str
) -> Optional[List[Dict[str, Any]]]:
    result = await session.execute(
        text("SELECT config_json FROM column_configs WHERE template_code = :tpl"),
        {"tpl": template_code},
    )
    row = result.fetchone()
    if row and row[0]:
        import json

        return json.loads(row[0])
    return None


async def upsert_column_config(
    session: AsyncSession, template_code: str, columns: List[Dict[str, Any]]
) -> Dict[str, Any]:
    import json

    config_json = json.dumps(columns, ensure_ascii=False, default=str)

    existing = await session.execute(
        text("SELECT id FROM column_configs WHERE template_code = :tpl"),
        {"tpl": template_code},
    )
    row = existing.fetchone()

    if row:
        await session.execute(
            text(
                "UPDATE column_configs SET config_json = :cfg, updated_at = NOW() "
                "WHERE template_code = :tpl"
            ),
            {"cfg": config_json, "tpl": template_code},
        )
    else:
        await session.execute(
            text(
                "INSERT INTO column_configs (template_code, config_json, created_at, updated_at) "
                "VALUES (:tpl, :cfg, NOW(), NOW())"
            ),
            {"tpl": template_code, "cfg": config_json},
        )

    await session.commit()

    return {
        "template_code": template_code,
        "columns": columns,
    }


async def delete_column_config(session: AsyncSession, template_code: str) -> bool:
    result = await session.execute(
        text("DELETE FROM column_configs WHERE template_code = :tpl"),
        {"tpl": template_code},
    )
    await session.commit()
    return result.rowcount > 0


async def list_all_configs(
    session: AsyncSession,
) -> List[Dict[str, Any]]:
    import json

    result = await session.execute(
        text(
            "SELECT template_code, config_json, created_at, updated_at "
            "FROM column_configs ORDER BY template_code"
        )
    )
    rows = result.fetchall()
    configs = []
    for row in rows:
        configs.append(
            {
                "template_code": row[0],
                "columns": json.loads(row[1]) if row[1] else [],
                "created_at": str(row[2]) if row[2] else None,
                "updated_at": str(row[3]) if row[3] else None,
            }
        )
    return configs
