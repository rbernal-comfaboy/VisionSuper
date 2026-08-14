import logging
import re

from app.services.duckdb_service import duckdb_service

logger = logging.getLogger(__name__)


def _quote(col: str) -> str:
    return f'"{col}"'


def _agg(col: str, agg: str) -> str:
    a = (agg or "sum").lower()
    if a == "count":
        return "COUNT(*)"
    if a == "count_distinct":
        return f"COUNT(DISTINCT {_quote(col)})"
    if a == "avg":
        return f"AVG({_quote(col)})"
    if a == "min":
        return f"MIN({_quote(col)})"
    if a == "max":
        return f"MAX({_quote(col)})"
    return f"SUM({_quote(col)})"


def query_widget(cache_table: str, widget: dict) -> dict:
    wtype = widget.get("type")
    try:
        if wtype == "kpi":
            col = widget.get("metric") or widget.get("column")
            agg = widget.get("agg") or "sum"
            if widget.get("dimension"):
                result = _query_grouped(cache_table, widget.get("dimension"), col, agg)
                return {"ok": True, "type": "kpi", "rows": result}
            if not col or col == "*":
                sql = f'SELECT COUNT(*) FROM "{cache_table}"'
                value = duckdb_service.query(sql)[0][0]
            else:
                sql = f'SELECT {_agg(col, agg)} FROM "{cache_table}"'
                value = duckdb_service.query(sql)[0][0]
            return {"ok": True, "type": "kpi", "value": value, "sql": sql}

        if wtype in ("bar", "line", "pie", "table"):
            dimension = widget.get("dimension")
            col = widget.get("metric")
            agg = widget.get("agg") or "sum"
            if not dimension or not col:
                return {"ok": True, "type": wtype, "rows": [], "columns": []}
            group_by = _quote(dimension)
            select_expr = _agg(col, agg)
            sql = f'SELECT {group_by} AS __dim, {select_expr} AS __value FROM "{cache_table}" GROUP BY {group_by} ORDER BY __value DESC LIMIT {int(widget.get("limit") or 100)}'
            rows = duckdb_service.query_df(sql).to_dict(orient="records")
            return {"ok": True, "type": wtype, "rows": rows, "columns": ["__dim", "__value"], "sql": sql}

        return {"ok": False, "error": f"Tipo de widget no soportado: {wtype}"}
    except Exception as e:
        logger.exception("query_widget failed")
        return {"ok": False, "error": str(e)}


def _query_grouped(cache_table, dimension, col, agg):
    if col and col != "*":
        sql = f'SELECT {_quote(dimension)} AS __dim, {_agg(col, agg)} AS __value FROM "{cache_table}" GROUP BY {_quote(dimension)} ORDER BY __value DESC LIMIT 50'
    else:
        sql = f'SELECT {_quote(dimension)} AS __dim, COUNT(*) AS __value FROM "{cache_table}" GROUP BY {_quote(dimension)} ORDER BY __value DESC LIMIT 50'
    return duckdb_service.query_df(sql).to_dict(orient="records")


def sanitize_table(name: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_]+", "_", name).strip("_")
