import json
import logging
import re

from app.services.duckdb_service import duckdb_service

logger = logging.getLogger(__name__)


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_]+", "_", name.lower()).strip("_")
    return slug or "pipeline"


def _quote(col: str) -> str:
    return f'"{col}"'


class EtlCompilerError(Exception):
    pass


class EtlCompiler:
    def __init__(self, nodes: list, pipeline_name: str):
        self.nodes = {n["id"]: n for n in nodes}
        self.pipeline_slug = slugify(pipeline_name)
        self._cte_sql = {}
        self._visiting = set()
        self._done = set()
        self._dlq_flags = set()

    def compile(self) -> dict:
        output_nodes = [n for n in self.nodes.values() if n.get("type") == "output"]
        if not output_nodes:
            raise EtlCompilerError("Falta un nodo de salida (output)")
        output = output_nodes[0]
        alias = output.get("config", {}).get("alias") or f"cache_{self.pipeline_slug}"
        alias = re.sub(r"[^a-zA-Z0-9_]+", "_", alias).strip("_")

        try:
            source_alias = self._compile_node(output)
        except EtlCompilerError:
            raise
        except Exception as e:
            raise EtlCompilerError(f"Error compilando nodos: {e}")

        ctes = [f"{a} AS ({body})" for a, body in self._cte_sql.items()]

        dlq_where = ""
        if self._dlq_flags:
            expr = " + ".join(f"COALESCE({_quote(f)}, 0)" for f in sorted(self._dlq_flags))
            dlq_where = f"WHERE ({expr}) = 0"

        exclude = ", ".join(_quote(f) for f in sorted(self._dlq_flags)) if self._dlq_flags else ""
        exclude_clause = f" EXCLUDE ({exclude})" if exclude else ""

        cache_table = f"cache_{alias}"
        dlq_table = f"dlq_{alias}"

        with_prefix = f"WITH {', '.join(ctes)} " if ctes else ""

        clean_sql = (
            f'CREATE OR REPLACE TABLE {_quote(cache_table)} AS '
            f"{with_prefix}SELECT *{exclude_clause} FROM {source_alias} {dlq_where}"
        )

        dlq_sql = None
        if self._dlq_flags:
            dlq_expr = " + ".join(f"COALESCE({_quote(f)}, 0)" for f in sorted(self._dlq_flags))
            dlq_sql = (
                f'CREATE OR REPLACE TABLE {_quote(dlq_table)} AS '
                f"{with_prefix}SELECT *{exclude_clause} FROM {source_alias} "
                f"WHERE ({dlq_expr}) > 0"
            )

        return {
            "cache_table": cache_table,
            "dlq_table": dlq_table,
            "clean_sql": clean_sql,
            "dlq_sql": dlq_sql,
        }

    def _compile_node(self, node) -> str:
        node_id = node["id"]
        if node_id in self._done:
            return f"n_{node_id}"
        if node_id in self._visiting:
            raise EtlCompilerError(f"Ciclo detectado en el nodo '{node_id}'")
        self._visiting.add(node_id)

        ntype = node.get("type")
        cfg = node.get("config", {}) or {}
        alias = f"n_{node_id}"

        if ntype == "source":
            table = cfg.get("table")
            if not table:
                raise EtlCompilerError(f"Nodo '{node.get('label') or node_id}' sin tabla origen")
            self._cte_sql[alias] = f"SELECT * FROM {_quote(table)}"

        elif ntype == "join":
            inputs = node.get("inputs") or []
            if len(inputs) < 2:
                raise EtlCompilerError(f"Join '{node.get('label') or node_id}' requiere 2 entradas")
            left_alias = self._compile_node(self._require(inputs[0]))
            right_alias = self._compile_node(self._require(inputs[1]))
            join_type = cfg.get("type", "inner").upper()
            left_key = cfg.get("left_key")
            right_key = cfg.get("right_key")
            if not left_key or not right_key:
                raise EtlCompilerError(f"Join '{node.get('label') or node_id}' sin llaves de union")
            self._cte_sql[alias] = (
                f"SELECT * FROM {left_alias} AS l "
                f"{join_type} JOIN {right_alias} AS r "
                f"ON l.{_quote(left_key)} = r.{_quote(right_key)}"
            )

        elif ntype == "function":
            inputs = node.get("inputs") or []
            if len(inputs) < 1:
                raise EtlCompilerError(f"Nodo '{node.get('label') or node_id}' sin entradas")
            input_alias = self._compile_node(self._require(inputs[0]))
            select_ops = []
            for op in cfg.get("operations") or []:
                col = op.get("column")
                if not col:
                    continue
                otype = op.get("op")
                qcol = _quote(col)
                if otype == "rename":
                    select_ops.append(f"{qcol} AS {_quote(op.get('param') or col)}")
                elif otype == "upper":
                    select_ops.append(f"UPPER(CAST({qcol} AS VARCHAR)) AS {qcol}")
                elif otype == "lower":
                    select_ops.append(f"LOWER(CAST({qcol} AS VARCHAR)) AS {qcol}")
                elif otype == "trim":
                    select_ops.append(f"TRIM(CAST({qcol} AS VARCHAR)) AS {qcol}")
                elif otype == "replace":
                    select_ops.append(
                        f"REPLACE(CAST({qcol} AS VARCHAR), {_lit(op.get('param'))}, {_lit(op.get('param2'))}) AS {qcol}"
                    )
                elif otype == "concat":
                    sep = op.get("param") or ""
                    other = op.get("param2") or ""
                    if other:
                        select_ops.append(
                            f"CONCAT(CAST({qcol} AS VARCHAR), {_lit(sep)}, CAST({_quote(other)} AS VARCHAR)) AS {qcol}"
                        )
                    else:
                        select_ops.append(f"CONCAT(CAST({qcol} AS VARCHAR), {_lit(sep)}) AS {qcol}")
                elif otype == "arith":
                    val = op.get("param")
                    operator = op.get("arith_op", "+")
                    select_ops.append(f"({qcol} {operator} {_num(val)}) AS {qcol}")
                elif otype == "cast":
                    target = (op.get("param") or "string").lower()
                    cast_expr = f"TRY_CAST({qcol} AS {_duck_type(target)})"
                    if cfg.get("dlq"):
                        flag = f"_dlq_{node_id}_{col}"
                        self._dlq_flags.add(flag)
                        select_ops.append(
                            f"CASE WHEN {qcol} IS NOT NULL AND {cast_expr} IS NULL THEN 1 ELSE 0 END AS {_quote(flag)}"
                        )
                    select_ops.append(f"{cast_expr} AS {qcol}")
                elif otype == "drop":
                    continue
            if not select_ops:
                self._cte_sql[alias] = f"SELECT * FROM {input_alias}"
            else:
                exclude_cols = [
                    op["column"]
                    for op in cfg.get("operations") or []
                    if op.get("column") and op.get("op") != "rename" and op.get("op") != "drop"
                ]
                if exclude_cols:
                    exclude_clause = f" EXCLUDE ({', '.join(_quote(c) for c in exclude_cols)})"
                else:
                    exclude_clause = ""
                self._cte_sql[alias] = (
                    f"SELECT *{exclude_clause}, {', '.join(select_ops)} FROM {input_alias}"
                )

        elif ntype == "filter":
            inputs = node.get("inputs") or []
            if len(inputs) < 1:
                raise EtlCompilerError(f"Nodo '{node.get('label') or node_id}' sin entradas")
            input_alias = self._compile_node(self._require(inputs[0]))
            conds = []
            for c in cfg.get("conditions") or []:
                col = c.get("column")
                if not col:
                    continue
                operator = c.get("operator", "eq")
                value = c.get("value")
                qcol = _quote(col)
                if operator == "is_null":
                    conds.append(f"{qcol} IS NULL")
                elif operator == "not_null":
                    conds.append(f"{qcol} IS NOT NULL")
                elif operator == "contains":
                    conds.append(f"CAST({qcol} AS VARCHAR) LIKE {_lit(f'%{value}%')}")
                elif operator == "ne":
                    conds.append(f"{qcol} != {_lit(value)}")
                elif operator == "gt":
                    conds.append(f"{qcol} > {_lit(value)}")
                elif operator == "lt":
                    conds.append(f"{qcol} < {_lit(value)}")
                elif operator == "gte":
                    conds.append(f"{qcol} >= {_lit(value)}")
                elif operator == "lte":
                    conds.append(f"{qcol} <= {_lit(value)}")
                else:
                    conds.append(f"{qcol} = {_lit(value)}")
            if not conds:
                raise EtlCompilerError(f"Filter '{node.get('label') or node_id}' sin condiciones")
            self._cte_sql[alias] = f"SELECT * FROM {input_alias} WHERE {' AND '.join(conds)}"

        elif ntype == "output":
            inputs = node.get("inputs") or []
            if len(inputs) < 1:
                raise EtlCompilerError("Nodo de salida sin entrada")
            input_alias = self._compile_node(self._require(inputs[0]))
            self._cte_sql[alias] = f"SELECT * FROM {input_alias}"

        else:
            raise EtlCompilerError(f"Tipo de nodo desconocido: {ntype}")

        self._visiting.discard(node_id)
        self._done.add(node_id)
        return alias

    def _require(self, node_id):
        node = self.nodes.get(node_id)
        if node is None:
            raise EtlCompilerError(f"Nodo conectado no encontrado: {node_id}")
        return node


def _lit(value):
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def _num(value):
    if value is None:
        return "0"
    return str(value).replace(",", ".")


def _duck_type(target: str) -> str:
    mapping = {
        "int": "INTEGER",
        "integer": "INTEGER",
        "bigint": "BIGINT",
        "double": "DOUBLE",
        "float": "DOUBLE",
        "decimal": "DOUBLE",
        "string": "VARCHAR",
        "text": "VARCHAR",
        "varchar": "VARCHAR",
        "date": "DATE",
        "boolean": "BOOLEAN",
        "bool": "BOOLEAN",
    }
    return mapping.get(target, "VARCHAR")


def run_pipeline(pipeline) -> dict:
    nodes = pipeline.nodes_config.get("nodes") or []
    if isinstance(nodes, str):
        try:
            nodes = json.loads(nodes)
        except Exception:
            nodes = []
    if not nodes:
        return {"ok": False, "message": "El lienzo no tiene nodos", "cache_table": None, "dlq_table": None, "rows": 0, "dlq_rows": 0, "sql": None}

    compiler = EtlCompiler(nodes, pipeline.name)
    plan = compiler.compile()

    try:
        duckdb_service.execute(plan["clean_sql"])
        (rows,) = duckdb_service.query(f'SELECT COUNT(*) FROM "{plan["cache_table"]}"')[0]
        dlq_rows = 0
        if plan.get("dlq_sql"):
            duckdb_service.execute(plan["dlq_sql"])
            (dlq_rows,) = duckdb_service.query(f'SELECT COUNT(*) FROM "{plan["dlq_table"]}"')[0]
        return {
            "ok": True,
            "message": f"Tabla cache '{plan['cache_table']}' generada con {rows} filas",
            "cache_table": plan["cache_table"],
            "dlq_table": plan.get("dlq_table"),
            "rows": rows,
            "dlq_rows": dlq_rows,
            "sql": plan["clean_sql"],
        }
    except Exception as e:
        logger.exception("run_pipeline failed")
        return {"ok": False, "message": f"Error ejecutando pipeline: {e}", "cache_table": plan["cache_table"], "dlq_table": plan.get("dlq_table"), "rows": 0, "dlq_rows": 0, "sql": plan["clean_sql"]}
