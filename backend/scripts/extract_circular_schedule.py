"""Extrae las TABLAS RESUMEN de plazos del anexo tecnico de la Circular 2025-00008.

Cada capitulo abre con tablas "ESTRUCTURA <grupo> <PERIODICIDAD>" de columnas:
Codigo | Archivo | Nombre archivo | Periodicidad | Dia limite de reporte | Firma digital requerida |
Obligacion de reporte. El texto viene de `pdftotext -layout`, asi que las celdas se recortan por
la posicion de los encabezados y cada bloque de texto se asigna al codigo mas cercano (las celdas
combinadas valen para todos los codigos del grupo).

Uso: python scripts/extract_circular_schedule.py <texto_layout_utf8.txt>
Salida: app/data/circular08_schedule.json
"""
import json
import os
import re
import sys
import unicodedata

OUT = os.path.join(os.path.dirname(__file__), "..", "app", "data", "circular08_schedule.json")
CODE = r"[2-7SP]-\d{3}[A-Z]"
HEADING = re.compile(r"^\s*ESTRUCTURAS?\b(.*)$")
PERIODS = [("MENSUAL", "mensual"), ("TRIMESTRAL", "trimestral"), ("SEMESTRAL", "semestral"),
           ("ANUAL", "anual"), ("OCASIONAL", "ocasional"), ("EVENTUAL", "ocasional")]
SIGNERS = [("director", "Director Administrativo"), ("revisor", "Revisor Fiscal"),
           ("contador", "Contador"), ("representante", "Representante Legal")]
MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
          "septiembre", "octubre", "noviembre", "diciembre"]
MONTHS_RE = "|".join(MONTHS)
END = re.compile(r"^\s*(Las siguientes|A continuaci|\d+\.\s+CAP[IÍ]TULO|" + CODE + r"\s+[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ ,.\-]{6,}$)")


def norm(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()


def col_starts(header):
    """Posiciones de las columnas desde la fila de encabezado."""
    h = norm(header)
    pos = {}
    for key, pat in (("per", r"periodicidad"), ("dl", r"d.a\s+l.mite|d.a\b"), ("sig", r"firma"), ("obl", r"obligaci")):
        m = re.search(pat, h)
        if m:
            pos[key] = m.start()
    return pos


def cells(line, pos):
    keys = sorted(pos, key=pos.get)
    out = {}
    for i, k in enumerate(keys):
        a = max(0, pos[k] - 4)
        b = pos[keys[i + 1]] - 4 if i + 1 < len(keys) else len(line)
        out[k] = line[a:b].strip()
    return out


def blocks(rows, key):
    """Agrupa lineas consecutivas con texto en la columna -> [(linea_central, texto)]."""
    out, cur = [], []
    for i, c in enumerate(rows):
        t = c.get(key, "")
        if t:
            cur.append((i, t))
        elif cur:
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return [((b[0][0] + b[-1][0]) / 2, " ".join(t for _, t in b)) for b in out]


def nearest(blks, i):
    if not blks:
        return None
    return min(blks, key=lambda b: abs(b[0] - i))[1]


def periodicity_of(txt, default):
    t = norm(txt or "")
    for k, v in (("mensual", "mensual"), ("trimestral", "trimestral"), ("semestral", "semestral"),
                 ("anual", "anual"), ("ocasional", "ocasional"), ("cuando suceda", "ocasional"),
                 ("cada que", "ocasional"), ("cada vez", "ocasional")):
        if k in t:
            return v
    return default


def parse(path):
    lines = open(path, encoding="utf-8").read().splitlines()
    result = {}
    prev = {}  # grupo -> plazos de la tabla anterior (tablas que siguen en la pagina siguiente)
    i = 0
    while i < len(lines):
        m = HEADING.match(lines[i])
        if not m:
            i += 1
            continue
        group = m.group(1).strip() or "GENERAL"
        last = (group.upper().split() or [""])[-1]
        default = next((v for p, v in PERIODS if p in last), None)
        # fila de encabezado de columnas
        j = i + 1
        while j < len(lines) and "periodicidad" not in norm(lines[j]):
            j += 1
        if j - i > 4:
            i += 1
            continue
        pos = col_starts(lines[j])
        k = j + 1
        body = []
        while k < len(lines) and not HEADING.match(lines[k]) and not END.match(lines[k]):
            if "ANEXO TÉCNICO" not in lines[k] and "ANEXO TECNICO" not in lines[k]:
                body.append(lines[k])
            k += 1
        left = max(0, pos.get("per", 60) - 8)
        right = [norm(l[left:]) for l in body]
        joined, offs = "", []
        for n, r in enumerate(right):
            offs.append(len(joined))
            joined += r + "\n"

        def line_of(ix):
            return max(n for n, o in enumerate(offs) if o <= ix)

        def find(pattern):
            return [(line_of(m.start()), m) for m in re.finditer(pattern, joined)]

        codes = {}
        flat = "\n".join(body)
        for m2 in re.finditer(r"Cod_Caja\+\s*([2-7SPsp])-\s*(?:\S*\n\s*.*?)?(\d{3}[A-Z])", flat):
            pass
        for n, l in enumerate(body):
            for c in re.findall(r"Cod_Caja\+(" + CODE + ")", l.replace(" ", "")):
                codes.setdefault(c.upper(), n)
            for c in re.findall(r"^(" + CODE + r")(?=\s|$)", l.strip()):
                codes.setdefault(c, n)
            # "Cod_Caja+P-" y en la linea siguiente "050A+Periodo+año"
            if re.search(r"Cod_Caja\+[2-7SP]-\s*$", l[:60].rstrip()) or re.search(r"Cod_Caja\+([2-7SP])-\s{2,}", l):
                pre = re.search(r"Cod_Caja\+([2-7SP])-", l).group(1)
                if n + 1 < len(body):
                    m3 = re.search(r"(\d{3}[A-Z])\+Periodo", body[n + 1])
                    if m3:
                        codes.setdefault(f"{pre}-{m3.group(1)}", n)

        # plazos: cada coincidencia es un "evento" con su linea; se agrupan por cercania
        dl_hits = []
        for n, m in find(r"dia\s+(\d{1,2})\s+de(?:l\s+mes|\b(?!\s+(?:" + MONTHS_RE + r")))"):
            dl_hits.append((n, ("day", int(m.group(1)))))
        for n, m in find(r"dia\s+fin\s+del\s+mes|ultimo\s+dia\s+del\s+mes|ultimo\s+dia\s+habil"):
            dl_hits.append((n, ("day", 31)))
        for n, m in find(r"(" + MONTHS_RE + r")\s+(?:y\s+)?(\d{1,2})\b"):
            dl_hits.append((n, ("date", (MONTHS.index(m.group(1)) + 1, int(m.group(2))))))
        for n, m in find(r"dentro\s+de\s+los\s+[a-z]*\s*\(?(\d+)\)?\s+dias"):
            dl_hits.append((n, ("within", int(m.group(1)))))
        for n, m in find(r"cuando\s+suceda|cada\s+(?:que|vez)"):
            dl_hits.append((n, ("event", None)))
        sig_hits = [(n, name) for kw, name in SIGNERS for n, _ in find(kw)]
        obl_hits = [(n, m.group(0)) for n, m in find(r"todas\s+las\s+(?:ccf|cajas)|las\s+ccf\s+que[^\n]*")]
        per_hits = [(n, m.group(0)) for n, m in find(r"mensual|trimestral|semestral|anual|ocasional")]

        def clusters(hits, gap):
            hits = sorted(hits, key=lambda h: h[0])
            out = []
            for h in hits:
                if out and h[0] - out[-1][-1][0] <= gap:
                    out[-1].append(h)
                else:
                    out.append([h])
            return out

        def nearest_cluster(cl, n):
            if not cl:
                return []
            return min(cl, key=lambda c: min(abs(h[0] - n) for h in c))

        if not dl_hits and group.upper() in prev:
            dl_hits = prev[group.upper()]
            codes_line_shift = True
        elif dl_hits:
            prev[group.upper()] = [(0, h[1]) for h in dl_hits if h[1][0] in ("day", "date")] or dl_hits
        dl_cl, sig_cl, obl_cl = clusters(dl_hits, 2), clusters(sig_hits, 3), clusters(obl_hits, 2)
        for c, n in codes.items():
            hits = [h[1] for h in nearest_cluster(dl_cl, n)]
            days = [v for t, v in hits if t == "day"]
            dates = sorted({v for t, v in hits if t == "date"})
            within = [v for t, v in hits if t == "within"]
            if days:
                text_ = "Ultimo dia del mes" if days[0] == 31 else f"Dia {days[0]} del mes"
                rule = {"type": "monthly", "day": days[0]}
            elif dates:
                text_ = ", ".join(f"{MONTHS[mo - 1].capitalize()} {d}" for mo, d in dates)
                rule = {"type": "dates", "dates": [list(x) for x in dates]}
            elif within:
                text_, rule = f"Dentro de los {within[0]} dias siguientes al evento", {"type": "event", "within_days": within[0]}
            elif hits:
                text_, rule = "Cuando suceda", {"type": "event"}
            else:
                text_, rule = None, None
            signers = list(dict.fromkeys(h[1] for h in nearest_cluster(sig_cl, n)))
            obl = " ".join(dict.fromkeys(h[1] for h in nearest_cluster(obl_cl, n))) or None
            per_txt = min(per_hits, key=lambda h: abs(h[0] - n))[1] if per_hits else ""
            per = default or ("mensual" if rule and rule["type"] == "monthly" else None)
            if rule and rule["type"] == "event":
                per = "ocasional"
            elif per_txt and abs(min(per_hits, key=lambda h: abs(h[0] - n))[0] - n) <= 3:
                per = periodicity_of(per_txt, default)
            if not per and rule and rule["type"] == "dates":
                per = {1: "anual", 2: "semestral", 4: "trimestral"}.get(len(rule["dates"]))
            expected = {"trimestral": 4, "semestral": 2}.get(per)
            incomplete = bool(rule and rule["type"] == "dates" and expected and len(rule["dates"]) < expected)
            # anual/semestral/trimestral con "ultimo dia del mes": falta saber de que mes(es)
            if rule and rule["type"] == "monthly" and per in ("anual", "semestral", "trimestral"):
                incomplete = True
            if per == "ocasional" and not rule:
                text_, rule = "Cuando suceda", {"type": "event"}
            result[c] = {
                "incomplete": incomplete,
                "group": group, "periodicity": per, "deadline_text": text_, "deadline_rule": rule,
                "signers": signers, "obligation": obl,
                "applies_all": (obl is not None and "todas" in obl),
                "pdf": bool(re.search(re.escape(c) + r"\+Periodo\+a.o\.pdf", " ".join(body))),
                "source_line": i + 1,
            }
        i = k
    groups = {}
    for c, v in result.items():
        if v["deadline_rule"] and v["deadline_rule"]["type"] == "dates":
            groups.setdefault((v["group"].upper(), v["periodicity"]), set()).update(map(tuple, v["deadline_rule"]["dates"]))
    for c, v in result.items():
        if not v["incomplete"] and v["deadline_rule"]:
            continue
        if v["deadline_rule"] and v["deadline_rule"]["type"] != "dates":
            continue
        allg = sorted(groups.get((v["group"].upper(), v["periodicity"]), set()))
        expected = {"trimestral": 4, "semestral": 2, "anual": 1}.get(v["periodicity"])
        if expected and len(allg) == expected:
            v["deadline_rule"] = {"type": "dates", "dates": [list(x) for x in allg]}
            v["deadline_text"] = ", ".join(f"{MONTHS[mo - 1].capitalize()} {d}" for mo, d in allg)
            v["incomplete"] = False
            v["merged_from_group"] = True
    return result


if __name__ == "__main__":
    data = parse(sys.argv[1])
    json.dump(data, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(len(data), "estructuras;",
          sum(1 for v in data.values() if v["deadline_text"]), "con plazo;",
          sum(1 for v in data.values() if v["periodicity"] == "ocasional"), "ocasionales;",
          sum(1 for v in data.values() if v["signers"]), "con firmantes")
