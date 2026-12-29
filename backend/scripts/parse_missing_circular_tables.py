"""Extrae del PDF (texto -raw) las tablas de referencia cortas que no se habian cargado:
46, 111, 115, 208, 210 y S1-S5. Genera un JSON para load_missing_circular_tables.py.

    pdftotext -raw "CIRCULAR SSF.pdf" circular_raw.txt
    python scripts/parse_missing_circular_tables.py circular_raw.txt app/data/circular08_missing_tables.json

Tabla 18 (Catalogo de cuentas) y 85 (Establecimientos educativos MEN-DANE) son catalogos
externos: el PDF solo remite a la fuente, asi que se cargan desde el archivo oficial con el
importador CSV de Tablas de Dominio.
"""
import json
import re
import sys

TABLES = {
    "46": "TABLA_46_CONCEPTOS_FOSFEC_ESTRUCTURA_C",
    "111": "TABLA_111_COMPONENTE_VIVIENDA",
    "115": "TABLA_115_TIPOS_DE_ACTIVIDAD_PROYECTOS",
    "208": "TABLA_208_TIPOLOGIA_SOLUCIONES_VIVIENDA_FOVIS",
    "210": "TABLA_210_MODALIDAD_DE_FOVIS",
    "S1": "TABLA_S1_ESTANDAR_PROTECCION_DE_DATOS",
    "S2": "TABLA_S2_ESTANDAR_POLITICA_DE_SEGURIDAD",
    "S3": "TABLA_S3_ESTANDAR_PROGRAMA_CIBERSEGURIDAD",
    "S4": "TABLA_S4_ESTANDAR_SEGURIDAD_SISTEMAS_INFORMACION",
    "S5": "TABLA_S5_CUMPLIMIENTO_DEL_ESTANDAR",
}
NOISE = re.compile(r"ANEXO T.CNICO|FO-COP-004|L.nea Atenci|L.nea Gratuita|PBX :|Portal Institucional|"
                   r"Correo electr|Carrera 69|Bogot. - Colombia|@Supersubsidio|P.gina \d+ de")
CODE = re.compile(r"^(\d{1,3}(?:-\d{2})?)(?:\s+(.*))?$")


def main(src, dst):
    raw = open(src, "rb").read()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    lines = [l.strip() for l in text.splitlines() if l.strip() and not NOISE.search(l)]
    out = {}
    for num, category in TABLES.items():
        head = re.compile(rf"^TABLA {num}\b\.?:")
        starts = [i for i, l in enumerate(lines) if head.match(l)]
        if not starts:
            print("no encontrada", num)
            continue
        i = starts[-1]
        title = lines[i].split(":", 1)[1].strip()
        rows, cur = [], None
        for l in lines[i + 1:]:
            if re.match(r"^(9\.\s?\d+\.|TABLA (S?\d+)\b)", l) and not l.startswith(f"TABLA {num}"):
                break
            if l.startswith("Tabla ") or l.startswith("Código") or l in ("Concepto Normatividad", "Concepto"):
                continue
            m = CODE.match(l)
            if m:
                cur = {"code": m.group(1), "description": (m.group(2) or "").strip()}
                rows.append(cur)
            elif cur is not None:
                cur["description"] = (cur["description"] + " " + l).strip()
        out[category] = {"table_number": f"Tabla {num}", "title": title, "rows": rows}
        print(f"Tabla {num}: {len(rows)} filas")
    json.dump(out, open(dst, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
