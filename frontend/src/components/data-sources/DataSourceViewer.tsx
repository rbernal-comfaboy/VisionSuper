"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  X, Loader2, Play, Search, Download, Table2, Grid3x3, ArrowUp, ArrowDown, ChevronLeft, ChevronRight, Filter, RotateCcw,
} from "lucide-react";
import { dataSourcesAPI } from "@/lib/api";
import { ConnectorLogo } from "@/components/connector-ui";

type Agg = "count" | "sum" | "avg" | "min" | "max" | "distinct";
const AGG_LABEL: Record<Agg, string> = {
  count: "Conteo de registros", sum: "Suma", avg: "Promedio", min: "Mínimo", max: "Máximo", distinct: "Conteo de distintos",
};
const PAGE = 100;
const nf = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

function previousPeriod() {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function toNum(v: any): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const key = (v: any) => (v === null || v === undefined || v === "" ? "(vacío)" : String(v));

function fmt(v: any) {
  if (typeof v === "number") return nf.format(v);
  return v === null || v === undefined ? "" : String(v);
}

function downloadCsv(name: string, header: string[], rows: any[][]) {
  const esc = (v: any) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "﻿" + [header, ...rows].map((r) => r.map(esc).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function aggregate(values: any[], agg: Agg): number {
  if (agg === "count") return values.length;
  if (agg === "distinct") return new Set(values.map(key)).size;
  const nums = values.map(toNum).filter((n): n is number => n !== null);
  if (!nums.length) return 0;
  if (agg === "sum") return nums.reduce((a, b) => a + b, 0);
  if (agg === "avg") return nums.reduce((a, b) => a + b, 0) / nums.length;
  if (agg === "min") return Math.min(...nums);
  return Math.max(...nums);
}

export default function DataSourceViewer({ source, onClose }: { source: any; onClose: () => void }) {
  const [period, setPeriod] = useState(previousPeriod());
  const [periodicity, setPeriodicity] = useState("mensual");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<"records" | "pivot">("records");

  // Filtros comunes a Registros y Tabla dinamica
  const [search, setSearch] = useState("");
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);

  // Tabla dinamica
  const [rowFields, setRowFields] = useState<string[]>([]);
  const [colField, setColField] = useState("");
  const [valueField, setValueField] = useState("");
  const [agg, setAgg] = useState<Agg>("count");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await dataSourcesAPI.records(source.id, period, periodicity);
      const d = res.data;
      setData(d);
      setPage(0);
      setSort(null);
      // Valores por defecto de la tabla dinamica
      const cols: string[] = d.columns;
      const numeric = (d.fields || []).filter((f: any) => ["entero", "decimal", "numero"].includes(f.type)).map((f: any) => f.name);
      const pick = (patterns: RegExp[], pool: string[]) => {
        for (const re of patterns) { const c = pool.find((x) => re.test(x)); if (c) return c; }
        return "";
      };
      const firstRow = pick([/^TIP_APORTANTE$/i, /^TIP_/i, /^EST_/i, /TIPO/i], cols) || cols[0];
      setRowFields((prev) => (prev.length && prev.every((p) => cols.includes(p)) ? prev : firstRow ? [firstRow] : []));
      const money = pick([/^APO_TOTAL/i, /^VAL_/i, /TOTAL|MONTO|VALOR/i], numeric.length ? numeric : cols) || numeric.find((c: string) => !/^TIP_|^EST_|^COD_/i.test(c)) || "";
      setValueField((prev) => (prev && cols.includes(prev) ? prev : money));
      setAgg((prev) => (prev === "count" && money ? "sum" : prev));
    } catch (e: any) {
      setError(e?.response?.data?.detail || "No se pudo ejecutar la fuente");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const columns: string[] = data?.columns || [];
  const idx = (c: string) => columns.indexOf(c);

  const filtered: any[][] = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const active = Object.entries(colFilters).filter(([, v]) => v.trim() !== "").map(([c, v]) => [columns.indexOf(c), v.trim().toLowerCase()] as const);
    let rows: any[][] = data.rows;
    if (q || active.length) {
      rows = rows.filter((r) => {
        for (const [i, v] of active) {
          const cell = key(r[i]).toLowerCase();
          if (v.startsWith("=") ? cell !== v.slice(1) : !cell.includes(v)) return false;
        }
        return !q || r.some((cell) => cell !== null && String(cell).toLowerCase().includes(q));
      });
    }
    if (sort) {
      const { col, dir } = sort;
      rows = [...rows].sort((a, b) => {
        const na = toNum(a[col]), nb = toNum(b[col]);
        if (na !== null && nb !== null) return (na - nb) * dir;
        return key(a[col]).localeCompare(key(b[col]), "es") * dir;
      });
    }
    return rows;
  }, [data, search, colFilters, sort, columns]);

  const pivot = useMemo(() => {
    if (!data || !rowFields.length) return null;
    const ri = rowFields.map(idx);
    const ci = colField ? idx(colField) : -1;
    const vi = valueField ? idx(valueField) : -1;
    const groups = new Map<string, { labels: string[]; cells: Map<string, any[]>; all: any[] }>();
    const colKeys = new Set<string>();
    const colAll = new Map<string, any[]>();
    const grand: any[] = [];
    for (const r of filtered) {
      const labels = ri.map((i) => key(r[i]));
      const gk = labels.join("\u0001");
      let g = groups.get(gk);
      if (!g) groups.set(gk, (g = { labels, cells: new Map(), all: [] }));
      const v = agg === "count" || vi < 0 ? 1 : r[vi];
      g.all.push(v);
      grand.push(v);
      if (ci >= 0) {
        const ck = key(r[ci]);
        colKeys.add(ck);
        if (!g.cells.has(ck)) g.cells.set(ck, []);
        g.cells.get(ck)!.push(v);
        if (!colAll.has(ck)) colAll.set(ck, []);
        colAll.get(ck)!.push(v);
      }
    }
    const cols = Array.from(colKeys).sort((a, b) => {
      const na = toNum(a), nb = toNum(b);
      return na !== null && nb !== null ? na - nb : a.localeCompare(b, "es");
    }).slice(0, 60);
    const body = Array.from(groups.values())
      .map((g) => ({
        labels: g.labels,
        cells: cols.map((c) => (g.cells.has(c) ? aggregate(g.cells.get(c)!, agg) : null)),
        total: aggregate(g.all, agg),
      }))
      .sort((a, b) => {
        for (let i = 0; i < a.labels.length; i++) {
          const na = toNum(a.labels[i]), nb = toNum(b.labels[i]);
          const d = na !== null && nb !== null ? na - nb : a.labels[i].localeCompare(b.labels[i], "es");
          if (d) return d;
        }
        return 0;
      });
    return {
      cols, body, truncatedCols: colKeys.size > cols.length,
      colTotals: cols.map((c) => aggregate(colAll.get(c) || [], agg)),
      grand: aggregate(grand, agg),
    };
  }, [data, filtered, rowFields, colField, valueField, agg]); // eslint-disable-line react-hooks/exhaustive-deps

  const pageRows = filtered.slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const filtersOn = search.trim() !== "" || Object.values(colFilters).some((v) => v.trim() !== "");
  const valueLabel = agg === "count" ? AGG_LABEL.count : `${AGG_LABEL[agg]} de ${valueField || "—"}`;
  const fileBase = `${(source.name || "fuente").replace(/[^\w-]+/g, "_")}_${period}`;

  const exportPivot = () => {
    if (!pivot) return;
    const header = [...rowFields, ...(colField ? pivot.cols : []), "Total"];
    const rows = pivot.body.map((b) => [...b.labels, ...(colField ? b.cells : []), b.total]);
    rows.push([...rowFields.map((_, i) => (i === 0 ? "Total general" : "")), ...(colField ? pivot.colTotals : []), pivot.grand]);
    downloadCsv(`${fileBase}_dinamica.csv`, header, rows);
  };

  const toggleRowField = (c: string) =>
    setRowFields((prev) => (prev.includes(c) ? prev.filter((p) => p !== c) : [...prev, c]));

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-stretch justify-center p-3 md:p-6" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[1500px] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        {/* Encabezado */}
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
          <ConnectorLogo type={source.connector_type} size="md" />
          <div className="min-w-0 flex-1">
            <p className="text-xs uppercase tracking-wide text-slate-400">Ver registros de la fuente</p>
            <h2 className="text-lg font-semibold text-slate-900 truncate">{source.name}</h2>
            <p className="text-xs text-slate-500 truncate">{source.connection_name}</p>
          </div>
          <div className="flex items-end gap-2">
            <label className="text-xs text-slate-500">
              Periodo (mes de corte)
              <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)}
                className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5 text-sm" />
            </label>
            <label className="text-xs text-slate-500">
              Periodicidad
              <select value={periodicity} onChange={(e) => setPeriodicity(e.target.value)}
                className="block mt-0.5 border border-slate-300 rounded-lg px-2 py-1.5 text-sm">
                {["mensual", "trimestral", "semestral", "anual"].map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
            <button onClick={load} disabled={loading || !period}
              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {data ? "Volver a consultar" : "Consultar"}
            </button>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-700" title="Cerrar"><X className="w-5 h-5" /></button>
        </div>

        {error && <div className="mx-5 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

        {!data && !loading && !error && (
          <div className="flex-1 flex flex-col items-center justify-center text-center text-slate-500 gap-2 p-10">
            <Table2 className="w-10 h-10 text-slate-300" />
            <p className="font-medium text-slate-700">Elige el periodo y pulsa Consultar</p>
            <p className="text-sm max-w-md">Se ejecuta la consulta de la fuente contra la conexión y se traen todos los registros para revisarlos. No se carga nada en el reporte.</p>
          </div>
        )}
        {loading && !data && (
          <div className="flex-1 flex items-center justify-center text-slate-500 gap-2"><Loader2 className="w-5 h-5 animate-spin" /> Consultando la fuente…</div>
        )}

        {data && (
          <>
            {/* Resumen + pestañas */}
            <div className="px-5 pt-3 flex flex-wrap items-center gap-3">
              <div className="flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                <button onClick={() => setTab("records")} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm ${tab === "records" ? "bg-white shadow text-indigo-700 font-medium" : "text-slate-600"}`}>
                  <Table2 className="w-4 h-4" /> Registros
                </button>
                <button onClick={() => setTab("pivot")} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm ${tab === "pivot" ? "bg-white shadow text-indigo-700 font-medium" : "text-slate-600"}`}>
                  <Grid3x3 className="w-4 h-4" /> Tabla dinámica
                </button>
              </div>
              <p className="text-sm text-slate-600">
                <b className="text-slate-900">{nf.format(data.total_rows)}</b> registros entre {data.placeholders?.fecha_inicio} y {data.placeholders?.fecha_fin}
                {filtersOn && <> · <b className="text-indigo-700">{nf.format(filtered.length)}</b> con los filtros</>}
                <span className="text-slate-400"> · {data.elapsed_seconds}s</span>
              </p>
              {data.truncated && <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">Se muestran los primeros {nf.format(data.rows.length)}</span>}
              <div className="flex-1" />
              <div className="relative">
                <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-slate-400" />
                <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Buscar en todos los campos"
                  className="pl-8 pr-3 py-2 border border-slate-300 rounded-lg text-sm w-64" />
              </div>
              {filtersOn && (
                <button onClick={() => { setSearch(""); setColFilters({}); setPage(0); }} className="flex items-center gap-1 text-sm text-slate-600 hover:text-indigo-700">
                  <RotateCcw className="w-4 h-4" /> Quitar filtros
                </button>
              )}
              <button
                onClick={() => (tab === "pivot" ? exportPivot() : downloadCsv(`${fileBase}.csv`, columns, filtered))}
                className="flex items-center gap-1.5 border border-slate-300 hover:bg-slate-50 text-sm px-3 py-2 rounded-lg">
                <Download className="w-4 h-4" /> {tab === "pivot" ? "Exportar tabla dinámica" : "Exportar CSV"}
              </button>
            </div>

            {tab === "records" ? (
              <>
                <div className="flex-1 overflow-auto mx-5 mt-3 border border-slate-200 rounded-lg">
                  <table className="text-xs w-max min-w-full">
                    <thead className="sticky top-0 z-10 bg-slate-100">
                      <tr>
                        <th className="px-2 py-2 text-right text-slate-400 font-normal">#</th>
                        {columns.map((c, i) => (
                          <th key={c} className="px-2 py-2 text-left font-semibold text-slate-700 whitespace-nowrap">
                            <button className="flex items-center gap-1 hover:text-indigo-700"
                              onClick={() => setSort((s) => (s?.col === i ? (s.dir === 1 ? { col: i, dir: -1 } : null) : { col: i, dir: 1 }))}>
                              {c}
                              {sort?.col === i && (sort.dir === 1 ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                            </button>
                          </th>
                        ))}
                      </tr>
                      <tr className="bg-slate-50">
                        <th />
                        {columns.map((c) => (
                          <th key={c} className="px-1 pb-1.5">
                            <input value={colFilters[c] || ""} placeholder="Filtrar…" title="Contiene el texto; usa =valor para igualdad exacta"
                              onChange={(e) => { setColFilters((f) => ({ ...f, [c]: e.target.value })); setPage(0); }}
                              className="w-full min-w-[80px] border border-slate-200 rounded px-1.5 py-0.5 text-[11px] font-normal" />
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((r, n) => (
                        <tr key={n} className="border-t border-slate-100 hover:bg-indigo-50/40">
                          <td className="px-2 py-1 text-right text-slate-400">{page * PAGE + n + 1}</td>
                          {r.map((v, i) => (
                            <td key={i} className={`px-2 py-1 whitespace-nowrap ${typeof v === "number" ? "text-right tabular-nums" : ""}`}>{fmt(v)}</td>
                          ))}
                        </tr>
                      ))}
                      {!pageRows.length && <tr><td colSpan={columns.length + 1} className="px-3 py-8 text-center text-slate-400">Ningún registro cumple los filtros</td></tr>}
                    </tbody>
                  </table>
                </div>
                <div className="px-5 py-3 flex items-center justify-end gap-2 text-sm text-slate-600">
                  Página {page + 1} de {nf.format(pages)}
                  <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="p-1.5 border rounded disabled:opacity-40"><ChevronLeft className="w-4 h-4" /></button>
                  <button disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)} className="p-1.5 border rounded disabled:opacity-40"><ChevronRight className="w-4 h-4" /></button>
                </div>
              </>
            ) : (
              <div className="flex-1 min-h-0 flex gap-4 px-5 py-3">
                {/* Configuracion de la tabla dinamica */}
                <aside className="w-64 shrink-0 overflow-auto space-y-4 text-sm">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">Filas</p>
                    <p className="text-[11px] text-slate-400 mb-1.5">Marca uno o varios campos para agrupar</p>
                    <div className="space-y-0.5 max-h-56 overflow-auto border border-slate-200 rounded-lg p-1.5">
                      {columns.map((c) => (
                        <label key={c} className="flex items-center gap-2 px-1 py-0.5 rounded hover:bg-slate-50 cursor-pointer">
                          <input type="checkbox" checked={rowFields.includes(c)} onChange={() => toggleRowField(c)} />
                          <span className="truncate text-xs">{c}</span>
                          {rowFields.includes(c) && <span className="ml-auto text-[10px] text-indigo-600">{rowFields.indexOf(c) + 1}</span>}
                        </label>
                      ))}
                    </div>
                  </div>
                  <label className="block">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Columnas</span>
                    <select value={colField} onChange={(e) => setColField(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs">
                      <option value="">(ninguna)</option>
                      {columns.filter((c) => !rowFields.includes(c)).map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Valores</span>
                    <select value={agg} onChange={(e) => setAgg(e.target.value as Agg)} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs">
                      {(Object.keys(AGG_LABEL) as Agg[]).map((a) => <option key={a} value={a}>{AGG_LABEL[a]}</option>)}
                    </select>
                    {agg !== "count" && (
                      <select value={valueField} onChange={(e) => setValueField(e.target.value)} className="mt-1.5 w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs">
                        <option value="">Elige un campo…</option>
                        {columns.map((c) => <option key={c}>{c}</option>)}
                      </select>
                    )}
                  </label>
                  <p className="text-[11px] text-slate-500 flex gap-1.5"><Filter className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    Usa la búsqueda o los filtros por columna de la pestaña Registros para limitar los datos de la tabla dinámica.</p>
                </aside>

                {/* Resultado */}
                <div className="flex-1 min-w-0 overflow-auto border border-slate-200 rounded-lg">
                  {!pivot ? (
                    <div className="p-10 text-center text-slate-400 text-sm">Marca al menos un campo en Filas</div>
                  ) : (
                    <table className="text-xs w-max min-w-full">
                      <thead className="sticky top-0 bg-indigo-50 z-10">
                        <tr>
                          {rowFields.map((f) => <th key={f} className="px-3 py-2 text-left font-semibold text-indigo-900 whitespace-nowrap">{f}</th>)}
                          {colField && pivot.cols.map((c) => (
                            <th key={c} className="px-3 py-2 text-right font-semibold text-indigo-900 whitespace-nowrap">
                              <span className="block text-[10px] font-normal text-indigo-500">{colField}</span>{c}
                            </th>
                          ))}
                          <th className="px-3 py-2 text-right font-semibold text-indigo-900 whitespace-nowrap bg-indigo-100">
                            <span className="block text-[10px] font-normal text-indigo-500">{valueLabel}</span>Total
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {pivot.body.map((b, n) => (
                          <tr key={n} className="border-t border-slate-100 hover:bg-indigo-50/40">
                            {b.labels.map((l, i) => <td key={i} className="px-3 py-1.5 whitespace-nowrap">{l}</td>)}
                            {colField && b.cells.map((c, i) => <td key={i} className="px-3 py-1.5 text-right tabular-nums">{c === null ? "" : nf.format(c)}</td>)}
                            <td className="px-3 py-1.5 text-right tabular-nums font-medium bg-slate-50">{nf.format(b.total)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="sticky bottom-0 bg-indigo-100 font-semibold text-indigo-950">
                        <tr>
                          <td colSpan={rowFields.length} className="px-3 py-2">Total general · {nf.format(pivot.body.length)} grupo(s)</td>
                          {colField && pivot.colTotals.map((c, i) => <td key={i} className="px-3 py-2 text-right tabular-nums">{nf.format(c)}</td>)}
                          <td className="px-3 py-2 text-right tabular-nums">{nf.format(pivot.grand)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                  {pivot?.truncatedCols && <p className="px-3 py-2 text-[11px] text-amber-700">Se muestran las primeras 60 columnas; elige un campo con menos valores.</p>}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
