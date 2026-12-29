import asyncio
import json
import logging

import httpx
import pandas as pd

logger = logging.getLogger(__name__)


def _safe_headers(headers):
    result = {}
    for k, v in (headers or {}).items():
        if k.lower() not in ("authorization", "x-api-key", "token"):
            result[k] = v
    return result


def _descend(obj, path):
    if not path:
        return obj
    parts = [p for p in path.split(".") if p]
    for part in parts:
        if isinstance(obj, list):
            result = []
            for item in obj:
                if isinstance(item, dict):
                    result.append(item.get(part))
                else:
                    result.append(None)
            obj = result
        elif isinstance(obj, dict):
            obj = obj.get(part)
        else:
            return None
    return obj


def _friendly_db_error(connector_type: str, exc: Exception) -> str:
    msg = str(exc)
    low = msg.lower()
    if "18456" in msg or "login failed" in low or "password authentication failed" in low or "28p01" in low or "access denied" in low:
        return "Login denegado: usuario o password incorrectos"
    if "connection refused" in low or "can't connect" in low or "could not connect" in low or "timed out" in low or "timeout" in low or "connection failed" in low:
        return "No se pudo conectar al servidor (revise host, puerto y red)"
    if ("does not exist" in low or "1049" in msg or "3d000" in low or "unknown database" in low) and "database" in low:
        return "La base de datos no existe"
    if "ssl" in low:
        return "Error SSL: revise las opciones de conexion"
    if "server name" in low or "driver" in low and "not found" in low:
        return "Controlador (driver) no configurado en el servidor"
    return msg


async def validate_connection(connector_type: str, config: dict, selected_table: str = None) -> tuple:
    try:
        if connector_type in ("postgres", "supabase"):
            return await _validate_postgres(config, selected_table)
        if connector_type == "mysql":
            return await _validate_mysql(config, selected_table)
        if connector_type == "sqlserver":
            return await _validate_sqlserver(config, selected_table)
        if connector_type == "informix":
            return await _validate_informix(config, selected_table)
        if connector_type == "rest":
            return await _validate_rest(config)
        if connector_type in ("url", "sheets"):
            return await _validate_url(config, is_sheets=(connector_type == "sheets"))
        if connector_type == "salesforce":
            return await _validate_salesforce(config)
        return False, f"Conector '{connector_type}' no soportado", None, None, None, None
    except Exception as e:
        logger.exception("validate_connection failed")
        return False, _friendly_db_error(connector_type, e), None, None, None, None


async def list_databases(connector_type: str, config: dict) -> tuple:
    try:
        if connector_type in ("postgres", "supabase"):
            import asyncpg
            conn = await asyncpg.connect(
                host=config.get("host", "localhost"),
                port=int(config.get("port", 5432)),
                user=config.get("user"),
                password=config.get("password"),
                database=config.get("database") or "postgres",
                timeout=8,
            )
            try:
                rows = await conn.fetch("SELECT datname FROM pg_database WHERE datistemplate = false ORDER BY datname")
                return True, "Bases de datos obtenidas", [r["datname"] for r in rows]
            finally:
                await conn.close()
        if connector_type == "mysql":
            import aiomysql
            conn = await aiomysql.connect(
                host=config.get("host", "localhost"),
                port=int(config.get("port", 3306)),
                user=config.get("user"),
                password=config.get("password"),
                connect_timeout=8,
            )
            try:
                cur = await conn.cursor()
                await cur.execute("SHOW DATABASES")
                dbs = [r[0] for r in await cur.fetchall()]
                await cur.close()
                return True, "Bases de datos obtenidas", dbs
            finally:
                conn.close()
        if connector_type == "sqlserver":
            import pymssql
            def _connect():
                return pymssql.connect(
                    host=config.get("host", "localhost"),
                    port=int(config.get("port", 1433)),
                    user=config.get("user"),
                    password=config.get("password"),
                    database=config.get("database") or "master",
                    login_timeout=8,
                )
            conn = await asyncio.to_thread(_connect)
            try:
                def _list():
                    cur = conn.cursor()
                    cur.execute("SELECT name FROM sys.databases ORDER BY name")
                    rows = [r[0] for r in cur.fetchall()]
                    cur.close()
                    return rows
                return True, "Bases de datos obtenidas", await asyncio.to_thread(_list)
            finally:
                conn.close()
        if connector_type == "informix":
            import pyodbc
            def _connect():
                dsn = config.get("dsn")
                driver = config.get("driver", "Informix")
                server = config.get("server") or f"{config.get('host', 'localhost')}:{config.get('port', 9088)}"
                db = config.get("database") or ""
                if dsn:
                    conn_str = f"DSN={dsn};UID={config.get('user')};PWD={config.get('password')}"
                else:
                    conn_str = (
                        f"DRIVER={{{driver}}};SERVER={server};DATABASE={db};"
                        f"UID={config.get('user')};PWD={config.get('password')}"
                    )
                return pyodbc.connect(conn_str, timeout=8)
            conn = await asyncio.to_thread(_connect)
            try:
                def _list():
                    cur = conn.cursor()
                    cur.execute("SELECT name FROM sysdatabases ORDER BY name")
                    rows = [r[0] for r in cur.fetchall()]
                    cur.close()
                    return rows
                return True, "Bases de datos obtenidas", await asyncio.to_thread(_list)
            finally:
                conn.close()
        return False, "El conector no admite listar bases de datos", []
    except Exception as e:
        logger.exception("list_databases failed")
        return False, _friendly_db_error(connector_type, e), []


async def _validate_postgres(config, selected_table=None):
    try:
        import asyncpg
    except ImportError:
        return False, "asyncpg no disponible", None, None, None, None
    conn = await asyncpg.connect(
        host=config.get("host", "localhost"),
        port=int(config.get("port", 5432)),
        user=config.get("user"),
        password=config.get("password"),
        database=config.get("database"),
        timeout=8,
    )
    schema = config.get("schema", "public")
    sql = config.get("sql")
    try:
        rows = await conn.fetch(
            "SELECT table_name FROM information_schema.tables WHERE table_schema=$1 ORDER BY table_name",
            schema,
        )
        tables = [r["table_name"] for r in rows]
        preview = []
        col_names = []
        row_count = None
        if sql:
            data = await conn.fetch(f"SELECT * FROM ({sql}) AS __src__ LIMIT 3")
            preview = [dict(r) for r in data]
            col_names = list(data[0].keys()) if data else []
            row_count = await conn.fetchval(f"SELECT COUNT(*) FROM ({sql}) AS __src__")
        elif tables:
            first = selected_table if selected_table in tables else tables[0]
            cols = await conn.fetch("SELECT column_name FROM information_schema.columns WHERE table_name=$1 AND table_schema=$2 ORDER BY ordinal_position", first, schema)
            col_names = [c["column_name"] for c in cols]
            data = await conn.fetch(f'SELECT * FROM "{schema}"."{first}" LIMIT 3')
            preview = [dict(r) for r in data]
            if selected_table in tables:
                row_count = await conn.fetchval(f'SELECT COUNT(*) FROM "{schema}"."{selected_table}"')
        return True, "Conexion PostgreSQL exitosa", tables, preview, col_names, row_count
    finally:
        await conn.close()


async def _validate_mysql(config, selected_table=None):
    import aiomysql
    conn = await aiomysql.connect(
        host=config.get("host", "localhost"),
        port=int(config.get("port", 3306)),
        user=config.get("user"),
        password=config.get("password"),
        db=config.get("database"),
        connect_timeout=8,
    )
    try:
        cur = await conn.cursor()
        await cur.execute("SHOW TABLES")
        tables = [r[0] for r in await cur.fetchall()]
        preview = []
        col_names = []
        row_count = None
        sql = config.get("sql")
        if sql:
            await cur.execute(f"SELECT * FROM ({sql}) AS __src__ LIMIT 3")
            cols = [d[0] for d in cur.description]
            preview = [dict(zip(cols, row)) for row in await cur.fetchall()]
            col_names = cols
            await cur.execute(f"SELECT COUNT(*) FROM ({sql}) AS __src__")
            row_count = (await cur.fetchone())[0]
        elif tables:
            first = selected_table if selected_table in tables else tables[0]
            await cur.execute(f"SHOW COLUMNS FROM `{first}`")
            col_names = [r[0] for r in await cur.fetchall()]
            await cur.execute(f"SELECT * FROM `{first}` LIMIT 3")
            cols = [d[0] for d in cur.description]
            preview = [dict(zip(cols, row)) for row in await cur.fetchall()]
            if selected_table in tables:
                await cur.execute(f"SELECT COUNT(*) FROM `{selected_table}`")
                row_count = (await cur.fetchone())[0]
        await cur.close()
        return True, f"Conexion MySQL exitosa ({len(tables)} tablas)", tables, preview, col_names, row_count
    finally:
        conn.close()


async def _validate_sqlserver(config, selected_table=None):
    import pymssql
    def _connect():
        return pymssql.connect(
            host=config.get("host", "localhost"),
            port=int(config.get("port", 1433)),
            user=config.get("user"),
            password=config.get("password"),
            database=config.get("database"),
            login_timeout=8,
        )
    conn = await asyncio.to_thread(_connect)
    try:
        def _inspect():
            cur = conn.cursor()
            cur.execute(
                "SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME"
            )
            tables = [r[0] for r in cur.fetchall()]
            preview = []
            col_names = []
            row_count = None
            sql = config.get("sql")
            if sql:
                cur.execute(f"SELECT TOP 3 * FROM ({sql}) AS __src__")
                cols = [d[0] for d in cur.description]
                preview = [dict(zip(cols, row)) for row in cur.fetchall()]
                col_names = cols
                cur.execute(f"SELECT COUNT(*) FROM ({sql}) AS __src__")
                row_count = cur.fetchone()[0]
            elif tables:
                first = selected_table if selected_table in tables else tables[0]
                cur.execute("SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME=%s", (first,))
                col_names = [r[0] for r in cur.fetchall()]
                cur.execute(f'SELECT TOP 3 * FROM "{first}"')
                cols = [d[0] for d in cur.description]
                preview = [dict(zip(cols, row)) for row in cur.fetchall()]
                if selected_table in tables:
                    cur.execute(f'SELECT COUNT(*) FROM "{selected_table}"')
                    row_count = cur.fetchone()[0]
            cur.close()
            return tables, preview, col_names, row_count
        tables, preview, col_names, row_count = await asyncio.to_thread(_inspect)
        return True, f"Conexion SQL Server exitosa ({len(tables)} tablas)", tables, preview, col_names, row_count
    finally:
        conn.close()


async def _validate_informix(config, selected_table=None):
    import pyodbc
    def _connect():
        dsn = config.get("dsn")
        driver = config.get("driver", "Informix")
        server = config.get("server") or f"{config.get('host', 'localhost')}:{config.get('port', 9088)}"
        db = config.get("database") or ""
        if dsn:
            conn_str = f"DSN={dsn};UID={config.get('user')};PWD={config.get('password')}"
        else:
            conn_str = (
                f"DRIVER={{{driver}}};SERVER={server};DATABASE={db};"
                f"UID={config.get('user')};PWD={config.get('password')}"
            )
        return pyodbc.connect(conn_str, timeout=8)
    conn = await asyncio.to_thread(_connect)
    try:
        def _inspect():
            cur = conn.cursor()
            cur.execute("SELECT tabname FROM systables WHERE tabtype='T' ORDER BY tabname")
            tables = [r[0] for r in cur.fetchall()]
            preview = []
            col_names = []
            row_count = None
            sql = config.get("sql")
            if sql:
                cur.execute(f"SELECT FIRST 3 * FROM ({sql}) AS __src__")
                cols = [d[0] for d in cur.description]
                preview = [dict(zip(cols, row)) for row in cur.fetchall()]
                col_names = cols
                cur.execute(f"SELECT COUNT(*) FROM ({sql}) AS __src__")
                row_count = cur.fetchone()[0]
            elif tables:
                first = selected_table if selected_table in tables else tables[0]
                cur.execute(
                    "SELECT c.colname FROM syscolumns c WHERE c.tabid = (SELECT tabid FROM systables WHERE tabname=?)",
                    (first,),
                )
                col_names = [r[0] for r in cur.fetchall()]
                cur.execute(f"SELECT FIRST 3 * FROM {first}")
                cols = [d[0] for d in cur.description]
                preview = [dict(zip(cols, row)) for row in cur.fetchall()]
                if selected_table in tables:
                    cur.execute(f"SELECT COUNT(*) FROM {selected_table}")
                    row_count = cur.fetchone()[0]
            cur.close()
            return tables, preview, col_names, row_count
        tables, preview, col_names, row_count = await asyncio.to_thread(_inspect)
        return True, f"Conexion Informix exitosa ({len(tables)} tablas)", tables, preview, col_names, row_count
    finally:
        conn.close()


async def _validate_rest(config):
    url = config.get("url")
    method = config.get("method", "GET").upper()
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.request(method, url, headers=config.get("headers") or {})
        resp.raise_for_status()
        data = resp.json()
    path = config.get("json_path", "")
    data = _descend(data, path)
    if isinstance(data, list) and data and isinstance(data[0], dict):
        columns = list(data[0].keys())
        return True, f"API REST exitosa ({len(data)} registros)", None, data[:3], columns, len(data)
    return True, "API REST respondio OK (formato no tabular)", None, [], [], None


async def _validate_url(config, is_sheets=False):
    url = config.get("url")
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(url, headers={"User-Agent": "VisionSuper-DataAssistant"})
        resp.raise_for_status()
        content = resp.content
    fmt = config.get("format", "csv").lower()
    try:
        if fmt == "json":
            data = json.loads(content)
            if isinstance(data, list) and data and isinstance(data[0], dict):
                columns = list(data[0].keys())
                return True, f"URL JSON exitosa ({len(data)} registros)", None, data[:3], columns, len(data)
            return True, "URL respondio JSON OK", None, [], [], None
        import io
        df = pd.read_csv(io.BytesIO(content), encoding="utf-8", nrows=3)
        return True, f"URL CSV exitosa ({len(df.columns)} columnas)", None, df.head(3).to_dict(orient="records"), list(df.columns), None
    except Exception as e:
        return False, f"No se pudo interpretar contenido: {e}", None, None, None, None


async def _validate_salesforce(config):
    instance_url = config.get("instance_url", "").rstrip("/")
    token = config.get("api_token")
    soql = config.get("soql", "SELECT Id FROM Account LIMIT 1")
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    async with httpx.AsyncClient(timeout=12) as client:
        resp = await client.post(f"{instance_url}/services/data/v58.0/query", json={"query": soql}, headers=headers)
        if resp.status_code in (200, 300):
            try:
                data = resp.json()
            except Exception:
                data = {}
        else:
            return False, f"Salesforce respondio {resp.status_code}: {resp.text[:300]}", None, None, None
    records = data.get("records") or []
    columns = list(records[0].keys()) if records else []
    return True, f"Salesforce OK ({len(records)} registros)", None, records[:3], columns, len(records)


async def extract_data(connector_type: str, config: dict, incremental_col: str = None, last_value=None) -> pd.DataFrame:
    if connector_type in ("postgres", "supabase"):
        return await _extract_postgres(config, incremental_col, last_value)
    if connector_type == "mysql":
        return await _extract_mysql(config, incremental_col, last_value)
    if connector_type == "sqlserver":
        return await _extract_sqlserver(config, incremental_col, last_value)
    if connector_type == "informix":
        return await _extract_informix(config, incremental_col, last_value)
    if connector_type == "rest":
        return await _extract_rest(config)
    if connector_type in ("url", "sheets"):
        return await _extract_url(config, is_sheets=(connector_type == "sheets"))
    if connector_type == "salesforce":
        return await _extract_salesforce(config)
    raise ValueError(f"Conector '{connector_type}' no soportado")


async def _extract_postgres(config, incremental_col, last_value):
    import asyncpg
    conn = await asyncpg.connect(
        host=config.get("host", "localhost"),
        port=int(config.get("port", 5432)),
        user=config.get("user"),
        password=config.get("password"),
        database=config.get("database"),
    )
    schema = config.get("schema", "public")
    table = config.get("table")
    sql = config.get("sql")
    if not table and not sql:
        await conn.close()
        raise ValueError("Tabla o SQL no especificado en la conexion")
    if sql:
        query = f"SELECT * FROM ({sql}) AS __src__"
    else:
        query = f'SELECT * FROM "{schema}"."{table}"'
    params = None
    if incremental_col and last_value is not None:
        query += f" WHERE {incremental_col} > $1"
        params = [last_value]
    try:
        df = await conn.fetch(query, *params) if params else await conn.fetch(query)
        records = [dict(r) for r in df]
    finally:
        await conn.close()
    import pandas as pd
    return pd.DataFrame(records)


async def _extract_mysql(config, incremental_col, last_value):
    import aiomysql
    conn = await aiomysql.connect(
        host=config.get("host", "localhost"),
        port=int(config.get("port", 3306)),
        user=config.get("user"),
        password=config.get("password"),
        db=config.get("database"),
    )
    table = config.get("table")
    sql = config.get("sql")
    if not table and not sql:
        await conn.close()
        raise ValueError("Tabla o SQL no especificado en la conexion")
    if sql:
        query = f"SELECT * FROM ({sql}) AS __src__"
    else:
        query = f"SELECT * FROM `{table}`"
    params = None
    if incremental_col and last_value is not None:
        query += f" WHERE {incremental_col} > %s"
        params = [last_value]
    try:
        cur = await conn.cursor()
        await cur.execute(query, params)
        cols = [d[0] for d in cur.description]
        rows = await cur.fetchall()
        records = [dict(zip(cols, row)) for row in rows]
        await cur.close()
    finally:
        conn.close()
    return pd.DataFrame(records)


async def _extract_sqlserver(config, incremental_col, last_value):
    import pymssql
    def _connect():
        return pymssql.connect(
            host=config.get("host", "localhost"),
            port=int(config.get("port", 1433)),
            user=config.get("user"),
            password=config.get("password"),
            database=config.get("database"),
        )
    conn = await asyncio.to_thread(_connect)
    table = config.get("table")
    sql = config.get("sql")
    if not table and not sql:
        conn.close()
        raise ValueError("Tabla o SQL no especificado en la conexion")
    def _fetch():
        cur = conn.cursor()
        # Sin filtro incremental la consulta se ejecuta tal cual: envolverla en un
        # SELECT * FROM (...) rompe las consultas con CTE (WITH ...), que SQL Server no
        # admite dentro de una tabla derivada.
        incremental = bool(incremental_col and last_value is not None)
        if sql:
            query = f"SELECT * FROM ({sql}) AS __src__" if incremental else sql
        else:
            query = f"SELECT * FROM [{table}]"
        params = None
        if incremental:
            query += f" WHERE {incremental_col} > %s"
            params = [last_value]
        cur.execute(query, params)
        cols = [d[0] for d in cur.description]
        rows = cur.fetchall()
        cur.close()
        return [dict(zip(cols, row)) for row in rows]
    try:
        records = await asyncio.to_thread(_fetch)
    finally:
        conn.close()
    return pd.DataFrame(records)


async def _extract_informix(config, incremental_col, last_value):
    import pyodbc
    def _connect():
        dsn = config.get("dsn")
        driver = config.get("driver", "Informix")
        server = config.get("server") or f"{config.get('host', 'localhost')}:{config.get('port', 9088)}"
        db = config.get("database") or ""
        if dsn:
            conn_str = f"DSN={dsn};UID={config.get('user')};PWD={config.get('password')}"
        else:
            conn_str = (
                f"DRIVER={{{driver}}};SERVER={server};DATABASE={db};"
                f"UID={config.get('user')};PWD={config.get('password')}"
            )
        return pyodbc.connect(conn_str)
    conn = await asyncio.to_thread(_connect)
    table = config.get("table")
    sql = config.get("sql")
    if not table and not sql:
        conn.close()
        raise ValueError("Tabla o SQL no especificado en la conexion")
    def _fetch():
        cur = conn.cursor()
        query = f"SELECT * FROM ({sql}) AS __src__" if sql else f"SELECT * FROM {table}"
        params = None
        if incremental_col and last_value is not None:
            query += f" WHERE {incremental_col} > ?"
            params = [last_value]
        cur.execute(query, params)
        cols = [d[0] for d in cur.description]
        rows = cur.fetchall()
        cur.close()
        return [dict(zip(cols, row)) for row in rows]
    try:
        records = await asyncio.to_thread(_fetch)
    finally:
        conn.close()
    return pd.DataFrame(records)


async def _extract_rest(config):
    url = config.get("url")
    method = config.get("method", "GET").upper()
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.request(method, url, headers=config.get("headers") or {})
        resp.raise_for_status()
        data = resp.json()
    data = _descend(data, config.get("json_path", ""))
    if isinstance(data, dict):
        data = [data]
    import pandas as pd
    df = pd.DataFrame(data)
    fields = config.get("fields") or []
    if fields and len(df.columns) > 0:
        df = df[[f for f in fields if f in df.columns]]
    return df


async def _extract_url(config, is_sheets=False):
    import io
    import pandas as pd
    url = config.get("url")
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.get(url, headers={"User-Agent": "VisionSuper-DataAssistant"})
        resp.raise_for_status()
        content = resp.content
    fmt = config.get("format", "csv").lower()
    if fmt == "json":
        data = json.loads(content)
        if isinstance(data, dict):
            data = [data]
        return pd.DataFrame(data)
    df = pd.read_csv(io.BytesIO(content), encoding="utf-8")
    return df


async def _extract_salesforce(config):
    instance_url = config.get("instance_url", "").rstrip("/")
    token = config.get("api_token")
    soql = config.get("soql", "SELECT Id FROM Account LIMIT 1")
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(f"{instance_url}/services/data/v58.0/query", json={"query": soql}, headers=headers)
        resp.raise_for_status()
        data = resp.json()
    records = data.get("records") or []
    import pandas as pd
    return pd.DataFrame(records)
