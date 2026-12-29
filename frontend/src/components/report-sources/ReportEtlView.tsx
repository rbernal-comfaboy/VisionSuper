"use client";

import React, { useEffect, useMemo, useState } from "react";
import ReactFlow, { Background, Controls, MiniMap, MarkerType, type Edge, type Node } from "reactflow";
import "reactflow/dist/style.css";
import { X, Loader2, Plug, Table2, FileSpreadsheet, FileText, Layers, Play, AlertCircle, CheckCircle2, Link2 } from "lucide-react";
import { dataSourcesAPI } from "@/lib/api";
import { relativeTime, ConnectorLogo, connectorLabel, CONNECTOR_BRAND } from "@/components/connector-ui";

// Grafico de linaje del reporte: Conexiones -> Fuentes de datos -> Reporte -> Consolidado.
// Cada nodo abre su detalle a la derecha (consulta, campos, mapeo, muestra de datos).

const COL_X = { conn: 0, src: 340, report: 720, cons: 1060 };
const ROW_H = 120;

function NodeBox({ icon, title, subtitle, badge, tone, accent = "#6366F1", kicker, status }: {
  icon: React.ReactNode; title: string; subtitle?: string; badge?: string; tone: string; accent?: string;
  kicker?: string; status?: "ok" | "warn" | "error" | "idle";
}) {
  const dot = status === "ok" ? "bg-emerald-500" : status === "warn" ? "bg-amber-500" : status === "error" ? "bg-red-500" : "bg-slate-300";
  return (
    <div className={`text-left rounded-xl border bg-white w-[240px] overflow-hidden shadow-sm hover:shadow-md transition ${tone}`}>
      <div className="h-1" style={{ background: accent }} />
      <div className="px-3 py-2.5 flex items-start gap-2.5">
        {icon}
        <div className="min-w-0 flex-1">
          {kicker && <div className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">{kicker}</div>}
          <div className="text-[12px] font-semibold text-slate-800 truncate">{title}</div>
          {subtitle && <div className="text-[10px] text-slate-500 truncate">{subtitle}</div>}
          {badge && <div className="text-[10px] mt-1 font-medium text-slate-600 flex items-center gap-1"><span className={`w-1.5 h-1.5 rounded-full ${dot}`} />{badge}</div>}
        </div>
      </div>
    </div>
  );
}

function ManualLogo() {
  return (
    <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl shrink-0" style={{ background: "#FEF3C7", boxShadow: "inset 0 0 0 1px #FDE68A" }}>
      <FileSpreadsheet className="w-6 h-6 text-amber-600" />
    </span>
  );
}

function Tile({ children, bg, ring }: { children: React.ReactNode; bg: string; ring: string }) {
  return <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl shrink-0" style={{ background: bg, boxShadow: `inset 0 0 0 1px ${ring}` }}>{children}</span>;
}

function Sample({ columns, rows }: { columns: string[]; rows: any[] }) {
  return (
    <div className="overflow-auto max-h-80 border border-slate-200 rounded-lg">
      <table className="text-[11px] w-full">
        <thead className="bg-slate-50 sticky top-0">
          <tr>{columns.map((c) => <th key={c} className="text-left px-2 py-1 font-medium text-slate-600 whitespace-nowrap">{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-100">
              {columns.map((c) => <td key={c} className="px-2 py-1 whitespace-nowrap max-w-[200px] truncate">{r[c] == null ? "" : String(r[c])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SourceDetail({ src, period, periodicity }: { src: any; period: string; periodicity?: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    if (!src.data_source_id) return;
    setLoading(true);
    setError("");
    try {
      setData((await dataSourcesAPI.preview(src.data_source_id, period, periodicity)).data);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "No se pudo consultar la fuente");
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="bg-slate-50 rounded p-2"><p className="text-slate-500">Cargado en {period}</p><p className="text-lg font-bold">{src.loaded_rows.toLocaleString("es-CO")}</p></div>
        <div className="bg-slate-50 rounded p-2"><p className="text-slate-500">Última carga</p><p className="font-medium">{src.last_loaded_at ? relativeTime(src.last_loaded_at) : "—"}</p></div>
      </div>
      <p className="text-xs text-slate-600">
        Origen: {src.kind === "manual" ? "carga manual / Excel en el Wizard" : `${src.data_source_name || "consulta propia"} · ${src.connection_name || ""}`}
        {src.kind !== "manual" && !src.is_active && <span className="text-amber-600"> (inactiva)</span>}
      </p>
      {src.sql_template && <pre className="bg-slate-900 text-slate-100 text-[11px] rounded-lg p-3 whitespace-pre-wrap">{src.sql_template}</pre>}
      {src.fields?.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-slate-600 mb-1">Campos de la fuente ({src.fields.length})</p>
          <div className="flex flex-wrap gap-1">{src.fields.map((f: any) => <span key={f.name} className="px-1.5 py-0.5 bg-slate-100 rounded text-[10px]">{f.name} <span className="text-slate-400">{f.type}</span></span>)}</div>
        </div>
      )}
      <div>
        <p className="text-xs font-semibold text-slate-600 mb-1">Mapeo hacia el reporte ({src.mapping.length})</p>
        {src.mapping.length === 0 ? <p className="text-xs text-slate-400">Sin columnas mapeadas todavía (se mapean al cargar en el Wizard).</p> : (
          <table className="w-full text-[11px]">
            <tbody>
              {src.mapping.map((m: any) => (
                <tr key={m.column} className="border-t border-slate-100">
                  <td className="py-1 font-mono text-slate-700">{m.column}</td><td className="text-slate-400">→</td><td className="py-1 text-indigo-700">{m.field}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {src.data_source_id && (
        <div className="space-y-2">
          <button onClick={run} disabled={loading} className="flex items-center gap-2 px-3 py-1.5 border border-slate-300 rounded-lg text-xs hover:bg-slate-50 disabled:opacity-50">
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />} Ver datos de la fuente ({period})
          </button>
          {error && <p className="text-xs text-red-600">{error}</p>}
          {data && <><p className="text-[11px] text-slate-500">{data.total_rows} fila(s) entre {data.placeholders?.fecha_inicio} y {data.placeholders?.fecha_fin}; muestra de {data.sample_rows.length}</p><Sample columns={data.columns} rows={data.sample_rows} /></>}
        </div>
      )}
    </div>
  );
}

export default function ReportEtlView({ reportCode, period, onClose }: { reportCode: string; period: string; onClose: () => void }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    dataSourcesAPI.lineage(reportCode, period).then((r) => setData(r.data)).catch((e) => setError(e?.response?.data?.detail || "Error cargando el linaje"));
  }, [reportCode, period]);

  const { nodes, edges } = useMemo(() => {
    if (!data) return { nodes: [] as Node[], edges: [] as Edge[] };
    const n: Node[] = [];
    const e: Edge[] = [];
    const srcCount = Math.max(data.sources.length, 1);
    const center = ((srcCount - 1) * ROW_H) / 2;
    data.connections.forEach((c: any, i: number) => {
      const offset = center - ((data.connections.length - 1) * ROW_H) / 2;
      n.push({ id: `conn:${c.id}`, position: { x: COL_X.conn, y: offset + i * ROW_H }, sourcePosition: "right" as any, targetPosition: "left" as any,
        data: { label: <NodeBox icon={<ConnectorLogo type={c.connector_type} size="md" />} title={c.name} subtitle={connectorLabel(c.connector_type)}
          kicker="Conexión" accent={CONNECTOR_BRAND[c.connector_type]?.color}
          badge={c.status === "ok" ? "Conexión OK" : c.status === "error" ? "No responde" : "Sin probar"}
          status={c.status === "ok" ? "ok" : c.status === "error" ? "error" : "idle"}
          tone={c.status === "error" ? "border-red-300" : "border-slate-200"} /> },
        type: "input", style: { padding: 0, border: "none", width: 240, background: "transparent" } });
    });
    data.sources.forEach((s: any, i: number) => {
      const id = `src:${s.id}`;
      const manual = s.kind === "manual";
      n.push({ id, position: { x: COL_X.src, y: i * ROW_H }, sourcePosition: "right" as any, targetPosition: "left" as any,
        data: { label: <NodeBox icon={manual ? <ManualLogo /> : <Tile bg="#EEF2FF" ring="#C7D2FE"><Table2 className="w-6 h-6 text-indigo-600" /></Tile>}
          kicker={manual ? "Carga manual" : "Fuente de datos"} accent={manual ? "#F59E0B" : "#6366F1"}
          title={s.data_source_name || s.label} subtitle={manual ? "Excel / Wizard" : s.label}
          badge={`${s.loaded_rows.toLocaleString("es-CO")} filas · ${s.mapping.length} col. mapeadas`}
          status={s.loaded_rows ? "ok" : "idle"}
          tone={s.loaded_rows ? "border-emerald-200" : "border-slate-200"} /> },
        style: { padding: 0, border: "none", width: 240, background: "transparent" } });
      if (s.connection_id) e.push({ id: `e-c-${s.id}`, source: `conn:${s.connection_id}`, target: id,
        markerEnd: { type: MarkerType.ArrowClosed, color: "#94a3b8" }, style: { stroke: "#94a3b8", strokeWidth: 1.5 } });
      e.push({ id: `e-s-${s.id}`, source: id, target: "report", animated: s.loaded_rows > 0,
        label: s.loaded_rows ? `${s.loaded_rows.toLocaleString("es-CO")} filas` : "sin datos",
        labelStyle: { fontSize: 10, fill: s.loaded_rows ? "#047857" : "#94a3b8", fontWeight: 600 },
        labelBgStyle: { fill: "#ffffff" }, labelBgPadding: [4, 2] as [number, number], labelBgBorderRadius: 4,
        markerEnd: { type: MarkerType.ArrowClosed, color: s.loaded_rows ? "#10b981" : "#cbd5e1" },
        style: { stroke: s.loaded_rows ? "#10b981" : "#cbd5e1", strokeWidth: s.loaded_rows ? 2 : 1.5 } });
    });
    (data.dependencies || []).forEach((d: string, i: number) => {
      n.push({ id: `dep:${d}`, position: { x: COL_X.report, y: center - 140 - i * 90 }, sourcePosition: "bottom" as any,
        data: { label: <NodeBox icon={<Tile bg="#F1F5F9" ring="#CBD5E1"><Link2 className="w-5 h-5 text-slate-500" /></Tile>} kicker="Depende de" accent="#94A3B8"
          title={d} subtitle="Integridad referencial" tone="border-dashed border-slate-300" /> },
        style: { padding: 0, border: "none", width: 240, background: "transparent" } });
      e.push({ id: `e-d-${d}`, source: `dep:${d}`, target: "report", style: { strokeDasharray: "4 4" } });
    });
    const r = data.report;
    n.push({ id: "report", position: { x: COL_X.report, y: center }, sourcePosition: "right" as any, targetPosition: "left" as any,
      data: { label: <NodeBox icon={<Tile bg="#EEF2FF" ring="#A5B4FC"><FileText className="w-6 h-6 text-indigo-700" /></Tile>} kicker={`Reporte ${r.code}`} accent="#4F46E5"
        title={r.name} subtitle={`${r.covered_fields}/${r.fields} campos con fuente`}
        badge={r.missing_required.length ? `${r.missing_required.length} obligatorio(s) sin fuente` : "Obligatorios cubiertos"}
        status={r.missing_required.length ? "warn" : "ok"}
        tone={r.missing_required.length ? "border-amber-300 ring-2 ring-amber-100" : "border-indigo-300 ring-2 ring-indigo-100"} /> },
      style: { padding: 0, border: "none", width: 240, background: "transparent" } });
    n.push({ id: "cons", position: { x: COL_X.cons, y: center }, targetPosition: "left" as any, type: "output",
      data: { label: <NodeBox icon={<Tile bg="#ECFDF5" ring="#A7F3D0"><Layers className="w-6 h-6 text-emerald-600" /></Tile>} kicker="Salida" accent="#10B981"
        title="Consolidado" subtitle={`Periodo ${period}`}
        badge={`${data.consolidated.rows.toLocaleString("es-CO")} filas · ${data.consolidated.valid.toLocaleString("es-CO")} válidas`}
        status={data.consolidated.rows ? (data.consolidated.valid === data.consolidated.rows ? "ok" : "warn") : "idle"}
        tone={data.consolidated.rows ? "border-emerald-300" : "border-slate-200"} /> },
      style: { padding: 0, border: "none", width: 240, background: "transparent" } });
    e.push({ id: "e-r-c", source: "report", target: "cons", animated: data.consolidated.rows > 0,
      markerEnd: { type: MarkerType.ArrowClosed, color: "#10b981" }, style: { stroke: data.consolidated.rows ? "#10b981" : "#cbd5e1", strokeWidth: 2 } });
    return { nodes: n, edges: e };
  }, [data, period]);

  const detail = useMemo(() => {
    if (!data || !selected) return null;
    if (selected.startsWith("src:")) {
      const s = data.sources.find((x: any) => `src:${x.id}` === selected);
      return s && { title: s.data_source_name || s.label, body: <SourceDetail src={s} period={period} periodicity={data.report.periodicity} /> };
    }
    if (selected.startsWith("conn:")) {
      const c = data.connections.find((x: any) => `conn:${x.id}` === selected);
      return c && { title: c.name, body: (
        <div className="text-xs space-y-1 text-slate-600">
          <div className="flex items-center gap-3 mb-2"><ConnectorLogo type={c.connector_type} size="lg" /><span className="font-medium">{connectorLabel(c.connector_type)}</span></div>
          {c.status === "error" && <p className="text-red-600 mb-1">La conexión no responde. Si el servidor es interno, revisa que este equipo esté en la red de la Caja o en la VPN.</p>}
          <p>Tipo: {c.connector_type}</p>
          <p>Estado: {c.status === "ok" ? "OK" : c.status === "error" ? "con error" : "sin probar"}</p>
          <p>Última prueba: {c.last_tested_at ? relativeTime(c.last_tested_at) : "—"}</p>
          <p>Fuentes de este reporte que la usan: {data.sources.filter((s: any) => s.connection_id === c.id).map((s: any) => s.data_source_name || s.label).join(", ")}</p>
        </div>) };
    }
    if (selected === "report") {
      const r = data.report;
      return { title: `${r.code} ${r.name}`, body: (
        <div className="text-xs space-y-2 text-slate-600">
          <p>{r.fields} campos ({r.required} obligatorios); {r.covered_fields} reciben datos de alguna fuente.</p>
          {r.missing_required.length > 0 ? (
            <div><p className="font-semibold text-amber-700 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" /> Obligatorios sin fuente</p>
              <ul className="list-disc ml-5">{r.missing_required.map((m: string) => <li key={m}>{m}</li>)}</ul>
              <p className="mt-1">Complétalos con otra fuente o con la plantilla Excel.</p></div>
          ) : <p className="text-emerald-700 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Todos los obligatorios tienen fuente.</p>}
        </div>) };
    }
    if (selected === "cons") {
      return { title: "Consolidado", body: (
        <p className="text-xs text-slate-600">{data.consolidated.rows} filas consolidadas en {period}, {data.consolidated.valid} válidas. Es lo que se convierte en el XML oficial.</p>) };
    }
    return null;
  }, [data, selected, period]);

  return (
    <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl w-full h-full max-w-[1400px] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-slate-900">ETL visual · {reportCode} · {period}</h2>
            <p className="text-xs text-slate-500">De dónde salen los datos del reporte. Haz clic en un nodo para ver su información.</p>
            {data && (
              <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-slate-600">
                <span className="flex items-center gap-1"><Plug className="w-3.5 h-3.5" /> {data.connections.length} conexión(es)</span>
                <span className="flex items-center gap-1"><Table2 className="w-3.5 h-3.5" /> {data.sources.length} fuente(s)</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> con datos</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> incompleto</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" /> con error</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-slate-300" /> sin datos</span>
              </div>
            )}
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 flex min-h-0">
          <div className="flex-1 min-w-0">
            {error ? <p className="p-6 text-sm text-red-600">{error}</p> : !data ? (
              <div className="h-full flex items-center justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
            ) : (
              <ReactFlow nodes={nodes} edges={edges} fitView nodesDraggable nodesConnectable={false} onNodeClick={(_, node) => setSelected(node.id)} proOptions={{ hideAttribution: true }}>
                <Background gap={18} color="#e2e8f0" />
                <MiniMap pannable zoomable nodeStrokeWidth={3} maskColor="rgba(241,245,249,0.7)" />
                <Controls showInteractive={false} />
              </ReactFlow>
            )}
          </div>
          {detail && (
            <div className="w-[440px] border-l border-slate-200 overflow-y-auto p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-slate-800 text-sm">{detail.title}</p>
                <button onClick={() => setSelected(null)}><X className="w-4 h-4 text-slate-400" /></button>
              </div>
              {detail.body}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
