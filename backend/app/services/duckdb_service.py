import os
import threading
import logging

import duckdb

logger = logging.getLogger(__name__)

DUCKDB_PATH = os.getenv("DUCKDB_PATH", "/app/data/duckdb/visionsuper.duckdb")


class DuckDBService:
    def __init__(self):
        self._lock = threading.Lock()
        self._conn = None

    def _ensure(self):
        os.makedirs(os.path.dirname(DUCKDB_PATH), exist_ok=True)
        if self._conn is None:
            self._conn = duckdb.connect(DUCKDB_PATH)
        return self._conn

    def query(self, sql: str, params: list = None):
        with self._lock:
            conn = self._ensure()
            if params:
                return conn.execute(sql, params).fetchall()
            return conn.execute(sql).fetchall()

    def query_df(self, sql: str, params: list = None):
        with self._lock:
            conn = self._ensure()
            if params:
                return conn.execute(sql, params).df()
            return conn.execute(sql).df()

    def execute(self, sql: str):
        with self._lock:
            conn = self._ensure()
            conn.execute(sql)

    def register_df(self, table_name: str, df):
        with self._lock:
            conn = self._ensure()
            safe = f'"{table_name}"'
            conn.execute(f"CREATE OR REPLACE TABLE {safe} AS SELECT * FROM df")

    def register_temp_df(self, table_name: str, df):
        with self._lock:
            conn = self._ensure()
            safe = f'"{table_name}"'
            conn.execute(f"CREATE OR REPLACE TABLE {safe} AS SELECT * FROM df")

    def list_tables(self):
        rows = self.query(
            "SELECT table_name FROM information_schema.tables "
            "WHERE table_schema = 'main' ORDER BY table_name"
        )
        tables = []
        for (name,) in rows:
            cols = self.get_columns(name)
            try:
                (count,) = self.query(f'SELECT COUNT(*) FROM "{name}"')[0]
            except Exception:
                count = 0
            tables.append({"name": name, "rows": count, "columns": cols})
        return tables

    def get_columns(self, table_name: str) -> list:
        rows = self.query(
            f"SELECT column_name FROM information_schema.columns "
            f"WHERE table_schema = 'main' AND table_name = ? ORDER BY ordinal_position",
            [table_name],
        )
        return [r[0] for r in rows]

    def table_exists(self, table_name: str) -> bool:
        try:
            self.query(f'SELECT 1 FROM "{table_name}" LIMIT 1')
            return True
        except Exception:
            return False

    def preview(self, table_name: str, limit: int = 100):
        if not self.table_exists(table_name):
            return {"columns": [], "rows": [], "total": 0}
        columns = self.get_columns(table_name)
        (total,) = self.query(f'SELECT COUNT(*) FROM "{table_name}"')[0]
        rows = self.query_df(f'SELECT * FROM "{table_name}" LIMIT {int(limit)}').to_dict(orient="records")
        return {"columns": columns, "rows": rows, "total": total}

    def drop_table(self, table_name: str):
        with self._lock:
            conn = self._ensure()
            conn.execute(f'DROP TABLE IF EXISTS "{table_name}"')


duckdb_service = DuckDBService()
