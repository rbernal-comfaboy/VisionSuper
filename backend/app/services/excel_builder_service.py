import io
from typing import Any, Dict, List

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill


def build_report_excel(
    report_code: str,
    records: List[Dict[str, Any]],
    field_specs: List[Dict[str, Any]],
) -> bytes:
    """Genera el Excel de un reporte usando las mismas columnas (en el mismo orden) que el
    catalogo regulatorio de la circular, para que Excel y XML nunca queden desalineados."""
    wb = Workbook()
    ws = wb.active
    ws.title = report_code[:31] or "Reporte"

    header_font = Font(bold=True, color="FFFFFF")
    header_fill = PatternFill(start_color="4F46E5", end_color="4F46E5", fill_type="solid")

    for col_idx, field in enumerate(field_specs, start=1):
        cell = ws.cell(row=1, column=col_idx, value=field["field_label"])
        cell.font = header_font
        cell.fill = header_fill

    for row_idx, record in enumerate(records, start=2):
        for col_idx, field in enumerate(field_specs, start=1):
            ws.cell(row=row_idx, column=col_idx, value=record.get(field["field_name"]))

    for col_idx, field in enumerate(field_specs, start=1):
        ws.column_dimensions[ws.cell(row=1, column=col_idx).column_letter].width = max(
            14, len(field["field_label"]) + 2
        )

    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
