import pytest

from app.services.etl_engine import EtlCompiler, EtlCompilerError, slugify


def test_slugify_basic():
    assert slugify("Mi Pipeline 2024") == "mi_pipeline_2024"
    assert slugify("   ") == "pipeline"


def test_compile_requires_output_node():
    nodes = [{"id": "n1", "type": "source", "inputs": [], "config": {"table": "raw_iris"}}]
    with pytest.raises(EtlCompilerError, match="Falta un nodo de salida"):
        EtlCompiler(nodes, "test").compile()


def test_compile_simple_source_to_output():
    nodes = [
        {"id": "n1", "type": "source", "inputs": [], "config": {"table": "raw_iris"}},
        {"id": "n2", "type": "output", "inputs": ["n1"], "config": {"alias": "iris_clean"}},
    ]
    plan = EtlCompiler(nodes, "test").compile()
    assert plan["cache_table"] == "cache_iris_clean"
    assert plan["dlq_table"] == "dlq_iris_clean"
    assert '"raw_iris"' in plan["clean_sql"]
    assert plan["dlq_sql"] is None  # sin operaciones cast+dlq, no hay tabla de errores


def test_compile_join_requires_two_inputs():
    nodes = [
        {"id": "n1", "type": "source", "inputs": [], "config": {"table": "a"}},
        {"id": "n2", "type": "join", "inputs": ["n1"], "config": {"left_key": "id", "right_key": "id"}},
        {"id": "n3", "type": "output", "inputs": ["n2"], "config": {}},
    ]
    with pytest.raises(EtlCompilerError, match="requiere 2 entradas"):
        EtlCompiler(nodes, "test").compile()


def test_compile_join_produces_sql_with_both_sources():
    nodes = [
        {"id": "a", "type": "source", "inputs": [], "config": {"table": "empresas"}},
        {"id": "b", "type": "source", "inputs": [], "config": {"table": "aportes"}},
        {"id": "j", "type": "join", "inputs": ["a", "b"], "config": {"type": "left", "left_key": "nit", "right_key": "nit"}},
        {"id": "o", "type": "output", "inputs": ["j"], "config": {"alias": "consolidado"}},
    ]
    plan = EtlCompiler(nodes, "test").compile()
    assert "LEFT JOIN" in plan["clean_sql"]
    assert '"empresas"' in plan["clean_sql"]
    assert '"aportes"' in plan["clean_sql"]


def test_compile_filter_requires_conditions():
    nodes = [
        {"id": "a", "type": "source", "inputs": [], "config": {"table": "t"}},
        {"id": "f", "type": "filter", "inputs": ["a"], "config": {"conditions": []}},
        {"id": "o", "type": "output", "inputs": ["f"], "config": {}},
    ]
    with pytest.raises(EtlCompilerError, match="sin condiciones"):
        EtlCompiler(nodes, "test").compile()


def test_compile_filter_conditions_render_as_where():
    nodes = [
        {"id": "a", "type": "source", "inputs": [], "config": {"table": "t"}},
        {
            "id": "f",
            "type": "filter",
            "inputs": ["a"],
            "config": {"conditions": [{"column": "estado", "operator": "eq", "value": "activo"}]},
        },
        {"id": "o", "type": "output", "inputs": ["f"], "config": {}},
    ]
    plan = EtlCompiler(nodes, "test").compile()
    assert "WHERE" in plan["clean_sql"]
    assert "'activo'" in plan["clean_sql"]


def test_compile_cast_with_dlq_creates_dlq_table():
    nodes = [
        {"id": "a", "type": "source", "inputs": [], "config": {"table": "t"}},
        {
            "id": "fn",
            "type": "function",
            "inputs": ["a"],
            "config": {"dlq": True, "operations": [{"column": "monto", "op": "cast", "param": "integer"}]},
        },
        {"id": "o", "type": "output", "inputs": ["fn"], "config": {"alias": "salida"}},
    ]
    plan = EtlCompiler(nodes, "test").compile()
    assert plan["dlq_sql"] is not None
    assert "dlq_salida" in plan["dlq_sql"]


def test_compile_cycle_detection():
    nodes = [
        {"id": "a", "type": "filter", "inputs": ["b"], "config": {"conditions": [{"column": "x", "operator": "eq", "value": 1}]}},
        {"id": "b", "type": "filter", "inputs": ["a"], "config": {"conditions": [{"column": "x", "operator": "eq", "value": 1}]}},
        {"id": "o", "type": "output", "inputs": ["a"], "config": {}},
    ]
    with pytest.raises(EtlCompilerError, match="Ciclo detectado"):
        EtlCompiler(nodes, "test").compile()


def test_compile_unknown_node_type():
    nodes = [
        {"id": "a", "type": "misterioso", "inputs": [], "config": {}},
        {"id": "o", "type": "output", "inputs": ["a"], "config": {}},
    ]
    with pytest.raises(EtlCompilerError, match="Tipo de nodo desconocido"):
        EtlCompiler(nodes, "test").compile()
