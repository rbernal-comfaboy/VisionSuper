"""Regresion: para cada uno de los XSD oficiales de la Circular 2025-00008, el XML que genera
VisionSSF debe pasar la validacion del XSD, y un valor que viola el XSD debe ser detectado."""
import os

import pytest

from app.models.regulatory_spec import RegulatoryFieldSpec, RegulatoryReportStructure
from app.services import circular_xsd_service as svc

XSDS = sorted(f for f in os.listdir(svc.XSD_DIR) if f.endswith(".xsd"))


def _structure(fname):
    content = open(os.path.join(svc.XSD_DIR, fname), "rb").read()
    parsed = svc.parse_xsd(content)
    st = RegulatoryReportStructure(
        code=fname.split("__")[0], name="x", chapter="x",
        xml_root=parsed["xml_root"], xml_row_tag=parsed["xml_row_tag"],
        schema_version=parsed["schema_version"], xsd_content=content.decode("utf-8"),
    )
    st.fields = [
        RegulatoryFieldSpec(field_name=f["xml_tag"].lower(), field_label=f["xml_tag"], xml_tag=f["xml_tag"],
                            order_index=f["order_index"], data_type=f["data_type"], max_length=f["max_length"])
        for f in parsed["fields"]
    ]
    return st


def _sample(field):
    n = field.max_length or 1
    if field.data_type in ("NUMERICO", "DECIMAL"):
        return "1" * min(n, 9)
    return "A" * min(n, 10)


def test_all_xsds_present():
    assert len(XSDS) == 113


@pytest.mark.parametrize("fname", XSDS)
def test_generated_xml_matches_official_xsd(fname):
    st = _structure(fname)
    records = [{f.field_name: _sample(f) for f in st.fields} for _ in range(2)]
    xml = svc.build_official_xml(st, records)
    assert svc.validate_xml_against_xsd(st, xml) == []
    assert f"<{st.xml_root}>" in xml and f"<{st.xml_row_tag}>" in xml


def test_xsd_violation_is_reported_with_row_and_field():
    st = _structure(next(f for f in XSDS if f.startswith("2-001A")))
    rec = {f.field_name: _sample(f) for f in st.fields}
    rec["tip_identificacion"] = "ABC"  # entero segun el XSD
    errors = svc.validate_xml_against_xsd(st, svc.build_official_xml(st, [rec]))
    assert errors and errors[0]["row"] == 1 and errors[0]["field"] == "TIP_IDENTIFICACION"


@pytest.mark.parametrize("periodicity,period,expected", [
    ("mensual", "2026-08", ("08", "2026")),
    ("trimestral", "2026-09", ("22", "2026")),
    ("semestral", "2026-12", ("31", "2026")),
    ("anual", "2026-12", ("50", "2026")),
])
def test_period_codes(periodicity, period, expected):
    assert svc.period_code(periodicity, period) == expected


def test_official_filename():
    assert svc.official_filename("CCF023", "2-001A", "mensual", "2026-01") == "CCF0232-001A012026.xml"


def test_repeated_records_rule_1016():
    from app.services.regulatory_spec_service import find_repeated_records

    fields = [
        RegulatoryFieldSpec(field_name="tipo", data_type="NUMERICO", domain_category="TABLA_4"),
        RegulatoryFieldSpec(field_name="numero", data_type="ALFANUMERICO"),
        RegulatoryFieldSpec(field_name="aporte", data_type="NUMERICO"),
    ]
    recs = [
        {"tipo": "1", "numero": "10", "aporte": "100"},
        {"tipo": "1", "numero": "10", "aporte": "100"},   # (a) identico
        {"tipo": "1", "numero": "10", "aporte": "250"},   # (b) mismos descriptivos, otro valor
        {"tipo": "1", "numero": "11", "aporte": "100"},   # distinto
    ]
    errs = find_repeated_records(fields, recs)
    assert [e["row_index"] for e in errs] == [1, 2]
    assert "todos sus campos" in errs[0]["message"] and "descriptivas" in errs[1]["message"]
