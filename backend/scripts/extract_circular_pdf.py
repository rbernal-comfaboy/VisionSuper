"""Extrae del anexo tecnico de la Circular 2025-00008 (PDF) los metadatos que NO estan en los
XSD: etiqueta legible, descripcion, obligatoriedad y tabla de referencia de cada campo, y
periodicidad, dia limite y firmantes de cada estructura.

Uso (en una maquina con pdftotext / poppler):
    pdftotext -raw "CIRCULAR SSF.pdf" circular_raw.txt
    python scripts/extract_circular_pdf.py circular_raw.txt app/data/circular08_pdf_metadata.json

El PDF trae las tablas en columnas; con -raw el orden de lectura es por celda, pero no es
perfecto. Por eso el resultado es una PROPUESTA que se revisa en el Catalogo Regulatorio antes
de aplicarse. El XSD manda en orden y numero de campos: la seccion de cada estructura se parte
en tantos bloques como campos tiene su XSD, cortando en la celda "Tipo de dato + longitud".
"""
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XSD_DIR = os.path.join(BASE, "app", "data", "circular08_xsd")

NOISE = re.compile(
    r"ANEXO T.CNICO DE LA CIRCULAR|L.nea Atenci.n|L.nea Gratuita|PBX :|Portal Institucional|"
    r"Correo electr.nico|Carrera 69|Bogot. - Colombia|@Supersubsidio|P.gina \d+ de \d+|FO-COP-004"
)
TYPE_RE = re.compile(r"^(.*?)\b(Num[eé]rico|Alfanum[eé]rico|Texto|Fecha|Decimal|Car[aá]cter)\s*(\d+)?\s*$", re.I)
NUM_RE = re.compile(r"^\d{1,3}$")
TABLE_RE = re.compile(r"^Tabla\s+(S?\d+)\s*:?\s*(.*)$", re.I)
PERIOD_RE = re.compile(r"\b(Mensual|Trimestral|Semestral|Anual|Ocasional)\b", re.I)
SIGNERS = ["Director Administrativo", "Revisor Fiscal", "Contador", "Representante Legal"]


def xsd_fields():
    """{codigo: [(TAG, longitud), ...]} en el orden del XSD."""
    out = {}
    for fname in sorted(os.listdir(XSD_DIR)):
        code = fname.split("__")[0]
        xsd = open(os.path.join(XSD_DIR, fname), encoding="utf-8").read()
        items = re.findall(
            r'<xs:element name="([A-Z0-9_]+)"\s+minOccurs.*?value="(\d+)"', xsd, flags=re.S)
        out[code] = [(t, int(v)) for t, v in items]
    return out


def clean_lines(path):
    raw = open(path, "rb").read()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    return [l.strip() for l in text.splitlines() if l.strip() and not NOISE.search(l)]


def find_sections(lines, codes):
    """Ultima aparicion de cada encabezado de estructura (la primera es el indice)."""
    starts = {}
    for i, l in enumerate(lines):
        m = re.match(r"^([0-9PS7]-\d{3}[A-Z]?)\s*[-–]?\s+[A-ZÁÉÍÓÚÑ(]", l)
        if not m:
            continue
        code = m.group(1)
        cand = [c for c in codes if c == code or (len(code) == 5 and c.startswith(code))]
        for c in cand:
            starts[c] = i
    return starts


def split_blocks(section):
    """Corta la seccion en bloques que terminan en la celda 'Tipo de dato [+ longitud]'.
    Empieza despues del encabezado de la tabla (Dato / Descripcion / Tipo...)."""
    for i, line in enumerate(section):
        if line.startswith("Dato ") or line == "Dato":
            section = section[i + 1:]
            break
    blocks, cur = [], []
    i = 0
    while i < len(section):
        line = section[i]
        m = TYPE_RE.match(line)
        if m and len(line) <= 60:
            prefix, typ, length = m.group(1).strip(), m.group(2), m.group(3)
            if prefix:
                cur.append(prefix)
            if not length and i + 1 < len(section) and NUM_RE.match(section[i + 1]):
                length = section[i + 1]
                i += 1
            blocks.append({"lines": cur, "type": typ, "length": length})
            cur = []
        else:
            cur.append(line)
        i += 1
    return blocks


def align(blocks, fields):
    """Alinea bloques del PDF con campos del XSD (programacion dinamica tipo Needleman-Wunsch)
    usando la longitud como senal: asi un bloque que no se detecto no corre todos los demas."""
    n, m = len(fields), len(blocks)
    score = [[0.0] * (m + 1) for _ in range(n + 1)]
    move = [[None] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        score[i][0], move[i][0] = score[i - 1][0] - 1, "F"
    for j in range(1, m + 1):
        score[0][j], move[0][j] = score[0][j - 1] - 1, "B"
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            bl = blocks[j - 1]["length"]
            same = bl is not None and fields[i - 1][1] is not None and int(bl) == int(fields[i - 1][1])
            options = [
                (score[i - 1][j - 1] + (2 if same else -0.5), "M"),
                (score[i - 1][j] - 1, "F"),
                (score[i][j - 1] - 1, "B"),
            ]
            score[i][j], move[i][j] = max(options, key=lambda o: o[0])
    pairs, i, j = {}, n, m
    while i > 0 or j > 0:
        mv = move[i][j]
        if mv == "M":
            pairs[i - 1] = j - 1
            i, j = i - 1, j - 1
        elif mv == "F":
            i -= 1
        else:
            j -= 1
    return pairs


def parse_block(block):
    lines = block["lines"]
    # descartar encabezados de tabla repetidos al cambiar de pagina
    lines = [l for l in lines if l not in ("Dato Descripción Tipo Dato", "Dato Descripción Tipo de Dato", "Longitud", "Máxima", "Longitud Máxima")
             and not l.startswith("Dato Descripci")]
    required = any("Campo Obligatorio" in l for l in lines)
    table_num, table_name, rest, k = None, [], [], 0
    while k < len(lines):
        m = TABLE_RE.match(lines[k])
        if m and table_num is None:
            table_num = m.group(1)
            if m.group(2):
                table_name.append(m.group(2))
            k += 1
            while k < len(lines) and lines[k].isupper() and len(lines[k]) < 45:
                table_name.append(lines[k])
                k += 1
            continue
        rest.append(lines[k])
        k += 1
    rest = [l for l in rest if "Campo Obligatorio" not in l]
    label = []
    # En la columna "Dato" el nombre ocupa celdas cortas (<= 28 caracteres por linea); la
    # descripcion empieza en la primera linea larga.
    for l in rest:
        if len(l) > 28 or len(label) >= 5:
            break
        label.append(l)
    description = " ".join(rest[len(label):]).strip()
    return {
        "field_label": " ".join(label).strip() or None,
        "description": description or None,
        "is_required": required,
        "table_number": table_num,
        "table_name": " ".join(table_name).strip() or None,
        "pdf_type": block["type"],
        "pdf_length": int(block["length"]) if block["length"] else None,
    }


def schedule(lines, code):
    """Periodicidad, dia limite y firmantes del cuadro resumen de cada capitulo."""
    for i, l in enumerate(lines):
        if f"Cod_Caja+{code}+" not in l.replace(" ", ""):
            continue
        window = [l]
        for nxt in lines[i + 1:i + 14]:
            if "Cod_Caja+" in nxt.replace(" ", "") or re.match(r"^[0-9PS]-\d{3}[A-Z]\s", nxt):
                break
            window.append(nxt)
        text = " ".join(window)
        per = PERIOD_RE.search(text)
        if not per:
            # El cuadro resumen de cada capitulo va bajo un titulo "ESTRUCTURA <TEMA> <PERIODICIDAD>".
            for back in range(i - 1, max(i - 120, 0), -1):
                if lines[back].upper().startswith("ESTRUCTURA") and PERIOD_RE.search(lines[back]):
                    per = PERIOD_RE.search(lines[back])
                    break
        months = r"(?:Enero|Febrero|Marzo|Abril|Mayo|Junio|Julio|Agosto|Septiembre|Octubre|Noviembre|Diciembre)"
        deadline = re.search(
            rf"(D[ií]a\s+\d+\s+del\s+mes(?:\s+siguiente)?|{months}\s+\d+(?:\s*(?:,|y)\s*{months}\s+\d+)*)",
            text.split("Cod_Caja", 1)[-1])
        signers = [s for s in SIGNERS if s.lower() in text.lower()]
        return {
            "periodicity": per.group(1).lower() if per else None,
            "deadline_text": deadline.group(1).strip() if deadline else None,
            "signers": signers or None,
            "source_text": text[:400],
        }
    return None


def main(src, dst):
    lines = clean_lines(src)
    fields_by_code = xsd_fields()
    starts = find_sections(lines, fields_by_code)
    ordered = sorted(starts.items(), key=lambda kv: kv[1])
    out = {"structures": {}, "pdf_only": []}

    last_signers = None
    for idx, (code, start) in enumerate(ordered):
        end = ordered[idx + 1][1] if idx + 1 < len(ordered) else len(lines)
        tags = fields_by_code[code]
        blocks = split_blocks(lines[start + 1:end])
        pairs = align(blocks, tags)
        sched = schedule(lines, code)
        if sched and sched["signers"]:
            last_signers = sched["signers"]
        elif sched:
            sched["signers"] = last_signers
            sched["signers_inferred"] = True
        out["structures"][code] = {
            "title": lines[start],
            "schedule": sched,
            "blocks_found": len(pairs),
            "fields_expected": len(tags),
            "fields": [
                dict(parse_block(blocks[pairs[i]]), xml_tag=tag, xsd_length=length,
                     length_matches=(blocks[pairs[i]]["length"] is not None and int(blocks[pairs[i]]["length"]) == length))
                if i in pairs else {"xml_tag": tag, "xsd_length": length, "not_found_in_pdf": True}
                for i, (tag, length) in enumerate(tags)
            ],
        }

    # Estructuras que se entregan en PDF/actas: estan en el indice pero no tienen XSD.
    for l in lines:
        m = re.match(r"^([0-9]-\d{3}[A-Z])\s+(.*?)(?:\.{3,}.*)?$", l)
        if m and m.group(1) not in fields_by_code and re.search(r"PDF|ACTA|DOCUMENTO|CERTIFICACI|INFORME|REVELACIONES|POL[IÍ]TICA|EVALUACI|SEGUIMIENTO|MANUAL|ESTATUTOS|PLAN ESTRAT|METODOLOG|C[OÓ]DIGO DE|REGLAMENTO|PROGRAMA|NORMA|CONVENIOS DE COOP|PACTO", m.group(2).upper()):
            if m.group(1) not in [p["code"] for p in out["pdf_only"]]:
                out["pdf_only"].append({"code": m.group(1), "title": m.group(2).strip()})

    with open(dst, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)

    ok = sum(1 for s in out["structures"].values() if s["blocks_found"] == s["fields_expected"])
    print(f"secciones: {len(out['structures'])}/{len(fields_by_code)}, con todos los campos: {ok}, "
          f"campos: {sum(len(s['fields']) for s in out['structures'].values())}, solo PDF: {len(out['pdf_only'])}")
    missing = sorted(set(fields_by_code) - set(out["structures"]))
    if missing:
        print("sin seccion:", missing)
    partial = {c: f"{s['blocks_found']}/{s['fields_expected']}" for c, s in out["structures"].items() if s["blocks_found"] != s["fields_expected"]}
    if partial:
        print("parciales:", partial)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
