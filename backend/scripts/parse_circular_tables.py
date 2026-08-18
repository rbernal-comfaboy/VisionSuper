"""Extrae todas las tablas de dominio (Tabla 1, Tabla 2, ... Tabla N) del texto completo de la
Circular SSF hacia un JSON intermedio, para cargarlas despues en master_homologations con
load_circular_catalog.py. Se ejecuta en el host (no dentro del contenedor), porque docs/ no
esta montado en el contenedor del backend.

Uso: python parse_circular_tables.py <ruta_salida.json>

Cada tabla queda marcada con "suspect_reason" si la extraccion parece haber mezclado columnas
(texto de fila muy largo, codigos fuera de orden) -- esas NO se deben cargar sin revisar el PDF
a mano, para no insertar codigos regulatorios incorrectos. Si se actualiza la Circular, correr
este script de nuevo y revisar el reporte de sospechosas antes de recargar el catalogo.
"""
import re
import json
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parents[2] / "docs" / "circular_ssf_texto_completo.txt"

FOOTER_PATTERNS = [
    r"^L[íi]nea Atenci[óo]n al Ciudadano",
    r"^L[íi]nea Gratuita Nacional",
    r"^PBX\s*:",
    r"^Portal Institucional",
    r"^Correo electr[óo]nico",
    r"^Carrera 69",
    r"^Bogot[áa] - Colombia",
    r"^P[áa]gina \d+ de \d+",
    r"^FO-COP-004",
    r"^@Supersubsidio",
    r"^ANEXO T[ÉE]CNICO DE LA CIRCULAR",
    r"^={5}\s*PAGINA",
]
FOOTER_RE = re.compile("|".join(FOOTER_PATTERNS))

TOC_ENTRY_RE = re.compile(r"^9\.\d+\.?\s+TABLA\s+(\d+)[:.]?\s*(.+)")
BODY_HEADER_RE = re.compile(r"^TABLA\s+(\d+)[:.]?\s*(.*)$")
CODE_HEADER_RE = re.compile(r"^C[óo]digo\b")
DATA_ROW_RE = re.compile(r"^(\d+)\s+(.*)$")

def clean(lines):
    out = []
    for line in lines:
        line = line.rstrip("\n")
        if not line.strip():
            continue
        if FOOTER_RE.match(line.strip()):
            continue
        out.append(line.strip())
    return out

def main():
    with open(SRC, encoding="utf-8") as f:
        raw_lines = f.readlines()

    # Build TOC index (number -> name), from the dotted-leader TOC section
    toc_index = {}
    for line in raw_lines:
        line = line.strip()
        m = TOC_ENTRY_RE.match(line)
        if m:
            num = int(m.group(1))
            name = m.group(2)
            name = re.sub(r"\.{3,}.*", "", name).strip()
            name = re.sub(r"\s+\d+\s*$", "", name).strip()
            if name and (num not in toc_index or len(name) > len(toc_index[num])):
                toc_index[num] = name

    lines = clean(raw_lines)

    tables = {}  # num -> {"name":..., "rows": [(code, text), ...]}
    current_num = None
    for line in lines:
        m_toc = TOC_ENTRY_RE.match(line)
        if m_toc:
            continue  # skip the "9.N. TABLA N: ..." intro line, we already indexed it
        m_body = BODY_HEADER_RE.match(line)
        if m_body:
            num = int(m_body.group(1))
            name = m_body.group(2).strip()
            current_num = num
            entry = tables.setdefault(num, {"name": "", "rows": []})
            if name and len(name) > len(entry["name"]):
                entry["name"] = name
            continue
        if CODE_HEADER_RE.match(line):
            continue
        if current_num is None:
            continue
        m_row = DATA_ROW_RE.match(line)
        entry = tables[current_num]
        if m_row:
            code = m_row.group(1)
            text = m_row.group(2).strip()
            entry["rows"].append([code, text])
        else:
            # continuation of previous row's text
            if entry["rows"]:
                entry["rows"][-1][1] = (entry["rows"][-1][1] + " " + line).strip()

    # merge TOC names in where body name missing
    for num, entry in tables.items():
        if not entry["name"] and num in toc_index:
            entry["name"] = toc_index[num]

    def is_suspect(rows):
        if not rows:
            return "sin filas"
        if any(len(text) > 220 for _, text in rows):
            return "texto de fila anormalmente largo (posible mezcla de columnas)"
        codes = []
        for code, _ in rows:
            try:
                codes.append(int(code))
            except ValueError:
                return f"codigo no numerico: {code}"
        if len(rows) >= 3 and codes != sorted(codes):
            return "codigos fuera de orden (posible mezcla de columnas)"
        return None

    result = {
        "toc_count": len(toc_index),
        "tables_found": len(tables),
        "tables": {
            str(num): {
                "name": tables[num]["name"],
                "row_count": len(tables[num]["rows"]),
                "rows": tables[num]["rows"],
                "suspect_reason": is_suspect(tables[num]["rows"]),
            }
            for num in sorted(tables)
        },
    }
    with open(sys.argv[1], "w", encoding="utf-8") as out:
        json.dump(result, out, ensure_ascii=False, indent=1)
    print(f"TOC entries: {len(toc_index)}, tables with body content: {len(tables)}")

if __name__ == "__main__":
    main()
