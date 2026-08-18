from app.services.xml_builder_service import (
    build_error_xml,
    build_xml_tree,
    generate_official_filename,
)


def test_generate_official_filename_pads_period():
    filename = generate_official_filename("CCF023", "2-001A", "1", "2026")
    assert filename == "CCF0232-001A012026.xml"


def test_generate_official_filename_no_padding_needed():
    filename = generate_official_filename("CCF023", "2-001A", "12", "2026")
    assert filename == "CCF0232-001A122026.xml"


def test_build_xml_tree_has_required_header_attributes():
    header = {"cod_caja": "CCF023", "periodo": "01", "anio": "2026"}
    xml = build_xml_tree("2-001A", header, [])
    assert 'codigoReporte="2-001A"' in xml
    assert 'cajaCompensacion="CCF023"' in xml
    assert 'periodo="01"' in xml
    assert 'anio="2026"' in xml
    assert "<Registros" in xml


def test_build_xml_tree_serializes_records_as_child_elements():
    header = {"cod_caja": "CCF023", "periodo": "01", "anio": "2026"}
    records = [{"nombre": "EMPRESA DEMO SAS", "numero_identificacion": "900123456"}]
    xml = build_xml_tree("2-001A", header, records)
    assert "<Registro>" in xml
    assert "<nombre>EMPRESA DEMO SAS</nombre>" in xml
    assert "<numero_identificacion>900123456</numero_identificacion>" in xml


def test_build_xml_tree_none_values_become_empty_elements():
    header = {"cod_caja": "CCF023", "periodo": "01", "anio": "2026"}
    records = [{"direccion": None}]
    xml = build_xml_tree("2-001A", header, records)
    assert "<direccion" in xml


def test_build_xml_tree_multiple_records():
    header = {"cod_caja": "CCF023", "periodo": "01", "anio": "2026"}
    records = [{"nombre": "A"}, {"nombre": "B"}]
    xml = build_xml_tree("2-001A", header, records)
    assert xml.count("<Registro>") == 2


def test_build_error_xml_includes_all_errors():
    header = {"cod_caja": "CCF023", "periodo": "01", "anio": "2026"}
    errors = ["Falta el campo nombre", "Codigo de tabla de dominio invalido"]
    xml = build_error_xml("2-001A", header, errors)
    assert "<ErroresValidacion>" in xml
    for err in errors:
        assert err in xml
