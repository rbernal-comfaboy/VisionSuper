import xml.etree.ElementTree as ET
from xml.dom import minidom
from typing import Dict, List, Any


def generate_official_filename(
    cod_caja: str, cod_archivo: str, periodo: str, anio: str
) -> str:
    return f"{cod_caja}{cod_archivo}{periodo.zfill(2)}{anio}.xml"


def build_xml_tree(
    template_code: str,
    header_info: Dict[str, Any],
    records: List[Dict[str, Any]],
) -> str:
    root = ET.Element(
        "ReporteSuperIntendencia",
        {
            "codigoReporte": template_code,
            "cajaCompensacion": header_info["cod_caja"],
            "periodo": header_info["periodo"],
            "anio": header_info["anio"],
        },
    )

    registros_node = ET.SubElement(root, "Registros")

    for row in records:
        reg_node = ET.SubElement(registros_node, "Registro")
        for key, val in row.items():
            child = ET.SubElement(reg_node, key)
            if isinstance(val, (int, float)) and "valor" in key.lower():
                child.text = str(int(val))
            else:
                child.text = str(val) if val is not None else ""

    xml_str = (
        minidom.parseString(ET.tostring(root))
        .toprettyxml(indent="  ", encoding="UTF-8")
        .decode("utf-8")
    )
    return xml_str


def build_error_xml(
    template_code: str,
    header_info: Dict[str, Any],
    errors: List[str],
) -> str:
    root = ET.Element(
        "ReporteSuperIntendencia",
        {
            "codigoReporte": template_code,
            "cajaCompensacion": header_info.get("cod_caja", ""),
            "periodo": header_info.get("periodo", ""),
            "anio": header_info.get("anio", ""),
        },
    )

    errores_node = ET.SubElement(root, "ErroresValidacion")
    for err in errors:
        ET.SubElement(errores_node, "Error").text = err

    xml_str = (
        minidom.parseString(ET.tostring(root))
        .toprettyxml(indent="  ", encoding="UTF-8")
        .decode("utf-8")
    )
    return xml_str
