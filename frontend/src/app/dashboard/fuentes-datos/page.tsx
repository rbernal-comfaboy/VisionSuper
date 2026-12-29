"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Plus, Pencil, Trash2, X, Database, Play, Loader2, Search, Table2, AlertCircle, Plug, LayoutGrid, List, Eye } from "lucide-react";
import DataSourceViewer from "@/components/data-sources/DataSourceViewer";
import { dataSourcesAPI, dataAssistantAPI } from "@/lib/api";
import { Field, inputCls, Spinner, ErrorBanner, ConfirmDialog, ToastStack, relativeTime, ConnectorLogo, connectorLabel, CONNECTOR_BRAND, type Toast } from "@/components/connector-ui";

const SQL_TYPES = ["postgres", "sqlserver", "mysql", "supabase", "informix"];

// Que se pide en "consulta" segun el tipo de conector.
function queryMeta(type?: string) {
  if (!type) return null;
  if (SQL_TYPES.includes(type)) return { label: "Consulta SQL", required: true, rows: 7,
    placeholder: "SELECT * FROM aportes WHERE fecha BETWEEN '{fecha_inicio}' AND '{fecha_fin}'",
    help: "Marcadores: {fecha_inicio} y {fecha_fin} (AAAAMMDD, cubren el mes, trimestre, semestre o año del reporte según su periodicidad), {anio}, {periodo} (MM) y {period} (AAAA-MM)." };
  if (type === "salesforce") return { label: "Consulta SOQL", required: true, rows: 4,
    placeholder: "SELECT Id, Name FROM Account", help: "Se ejecuta contra la API de Salesforce de la conexión." };
  if (type === "rest") return { label: "Ruta JSON hasta la lista de registros (opcional)", required: false, rows: 1,
    placeholder: "data.items", help: "Si la API devuelve los registros dentro de un objeto, indica la ruta. La URL de la conexión admite {anio}/{periodo}." };
  return { label: "", required: false, rows: 0, placeholder: "",
    help: "Se lee el archivo u hoja completa de la conexión. Para filtrar por periodo, usa {anio}/{periodo} en la URL de la conexión." };
}

function StatusDot({ status }: { status?: string }) {
  const cls = status === "ok" ? "bg-emerald-500" : status === "error" ? "bg-red-500" : "bg-slate-300";
  return <span className={`inline-block w-2 h-2 rounded-full ${cls}`} />;
}

function previousPeriod() {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function SampleTable({ columns, rows }: { columns: string[]; rows: any[] }) {
  return (
    <div className="overflow-auto max-h-72 border border-slate-200 rounded-lg">
      <table className="text-xs w-full">
        <thead className="bg-slate-50 sticky top-0">
          <tr>{columns.map((c) => <th key={c} className="text-left px-2 py-1.5 font-medium text-slate-600 whitespace-nowrap">{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-slate-100">
              {columns.map((c) => <td key={c} className="px-2 py-1 text-slate-700 whitespace-nowrap max-w-[220px] truncate">{r[c] === null || r[c] === undefined ? "" : String(r[c])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DataSourceEditor({ editing, connections, onClose, onSaved }: {
  editing: any | null; connections: any[]; onClose: () => void; onSaved: (msg: string) => void;
}) {
  const [name, setName] = useState(editing?.name || "");
  const [description, setDescription] = useState(editing?.description || "");
  const [connectionId, setConnectionId] = useState(editing?.connection_id || "");
  const [sql, setSql] = useState(editing?.query_sql || "");
  const [period, setPeriod] = useState(previousPeriod());
  const [periodicity, setPeriodicity] = useState("mensual");
  const [preview, setPreview] = useState<any>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const conn = connections.find((c) => c.id === connectionId);
  const meta = queryMeta(conn?.connector_type);

  const runPreview = async () => {
    setTesting(true);
    setError("");
    setPreview(null);
    try {
      const res = await dataSourcesAPI.previewQuery(connectionId, sql, period, periodicity);
      setPreview(res.data);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "La consulta falló");
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    if (!name.trim() || !connectionId || (meta?.required && !sql.trim())) {
      setError(meta?.required ? `Nombre, conexión y ${meta.label.toLowerCase()} son obligatorios` : "Nombre y conexión son obligatorios");
      return;
    }
    setSaving(true);
    setError("");
    const payload: any = { name, description, connection_id: connectionId, query_sql: sql };
    if (preview?.fields) payload.fields = preview.fields;
    try {
      if (editing) await dataSourcesAPI.update(editing.id, payload);
      else await dataSourcesAPI.create(payload);
      onSaved(`Fuente de datos '${name}' guardada`);
      onClose();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error guardando");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-lg w-full max-w-4xl max-h-[92vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">{editing ? `Editar ${editing.name}` : "Nueva fuente de datos"}</h2>
          <button onClick={onClose}><X className="w-4 h-4 text-slate-400" /></button>
        </div>
        <div className="p-4 space-y-3 overflow-y-auto">
          <ErrorBanner error={error} />
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2">1. Elige la conexión</p>
            {connections.length === 0 ? (
              <p className="text-sm text-slate-500">No hay conexiones. <Link href="/dashboard/connections" className="text-indigo-600 underline">Crea una conexión</Link> primero.</p>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {connections.map((c) => {
                  const on = c.id === connectionId;
                  return (
                    <button key={c.id} onClick={() => { setConnectionId(c.id); setPreview(null); }}
                      className={`flex flex-col items-center text-center gap-1.5 p-3 rounded-xl border transition ${on ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200" : "border-slate-200 hover:border-slate-300 hover:shadow-sm"}`}>
                      <ConnectorLogo type={c.connector_type} size="lg" />
                      <span className="text-xs font-medium text-slate-800 line-clamp-2">{c.name}</span>
                      <span className="flex items-center gap-1 text-[10px] text-slate-500"><StatusDot status={c.status} /> {connectorLabel(c.connector_type)}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {conn?.status === "error" && (
              <p className="mt-2 text-xs text-red-600 flex items-start gap-1"><AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                Esta conexión no responde{conn.error_message ? `: ${conn.error_message}` : ""}. Si es un servidor interno, revisa que el equipo esté en la red de la Caja o en la VPN.</p>
            )}
          </div>
          <p className="text-xs font-semibold text-slate-500 uppercase pt-2">2. Define la fuente</p>
          <Field label="Nombre">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Afiliados ERP" />
          </Field>
          <Field label="Descripción (opcional)">
            <input className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Qué datos trae y de dónde" />
          </Field>
          {meta && meta.rows > 0 && (
            <Field label={meta.label}>
              {meta.rows === 1 ? (
                <input className={inputCls + " font-mono text-xs"} value={sql} onChange={(e) => setSql(e.target.value)} placeholder={meta.placeholder} />
              ) : (
                <textarea className={inputCls + " font-mono text-xs"} rows={meta.rows} value={sql} onChange={(e) => setSql(e.target.value)} placeholder={meta.placeholder} />
              )}
            </Field>
          )}
          {meta && <p className="text-[11px] text-slate-500 -mt-1">{meta.help}</p>}
          <div className="flex items-end gap-2">
            <Field label="Periodo de prueba (mes de corte)">
              <input className={inputCls + " w-32"} value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="AAAA-MM" />
            </Field>
            <Field label="Periodicidad">
              <select className={inputCls} value={periodicity} onChange={(e) => setPeriodicity(e.target.value)}>
                {["mensual", "trimestral", "semestral", "anual"].map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
            <button onClick={runPreview} disabled={testing || !connectionId || (!!meta?.required && !sql.trim())}
              className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm hover:bg-slate-50 disabled:opacity-50">
              {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />} Probar y ver datos
            </button>
          </div>
          {preview && (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">
                {preview.total_rows} fila(s) entre {preview.placeholders?.fecha_inicio} y {preview.placeholders?.fecha_fin} · {preview.fields.length} campo(s) detectados. Se guardan con la fuente.
              </p>
              <div className="flex flex-wrap gap-1">
                {preview.fields.map((f: any) => (
                  <span key={f.name} className="px-2 py-0.5 bg-slate-100 rounded text-[11px] text-slate-700">{f.name} <span className="text-slate-400">{f.type}</span></span>
                ))}
              </div>
              <SampleTable columns={preview.columns} rows={preview.sample_rows} />
            </div>
          )}
        </div>
        <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50">Cancelar</button>
          <button onClick={save} disabled={saving} className="px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2">
            {saving && <Spinner />} Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

function DataSourceDetail({ ds, onClose }: { ds: any; onClose: () => void }) {
  const [period, setPeriod] = useState(previousPeriod());
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setLoading(true);
    setError("");
    try {
      setData((await dataSourcesAPI.preview(ds.id, period)).data);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "No se pudo consultar");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { run(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/20" onClick={onClose}>
      <div className="w-full max-w-4xl h-full bg-white shadow-xl overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ConnectorLogo type={ds.connector_type} size="lg" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">{ds.name}</h2>
              <p className="text-xs text-slate-500">{ds.connection_name} · {connectorLabel(ds.connector_type)}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-6 space-y-4">
          {ds.query_sql ? <pre className="bg-slate-900 text-slate-100 text-xs rounded-lg p-3 whitespace-pre-wrap">{ds.query_sql}</pre>
            : <p className="text-xs text-slate-500">Lee el archivo u hoja completa de la conexión.</p>}
          {(ds.fields || []).length > 0 && (
            <div className="flex flex-wrap gap-1">{ds.fields.map((f: any) => <span key={f.name} className="px-2 py-0.5 bg-slate-100 rounded text-[11px]">{f.name} <span className="text-slate-400">{f.type}</span></span>)}</div>
          )}
          <p className="text-sm text-slate-600">Usada en: {ds.reports.length ? ds.reports.join(", ") : "ningún reporte"}</p>
          <div className="flex items-end gap-2">
            <Field label="Periodo">
              <input className={inputCls + " w-32"} value={period} onChange={(e) => setPeriod(e.target.value)} />
            </Field>
            <button onClick={run} disabled={loading} className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm hover:bg-slate-50 disabled:opacity-50">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />} Consultar
            </button>
          </div>
          <ErrorBanner error={error} />
          {data && (
            <>
              <p className="text-xs text-slate-500">{data.total_rows} fila(s) en {data.period}; muestra de {data.sample_rows.length}.</p>
              <SampleTable columns={data.columns} rows={data.sample_rows} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function FuentesDatosPage() {
  const [items, setItems] = useState<any[]>([]);
  const [connections, setConnections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  // Vista por tarjetas o por listado; se recuerda en el navegador.
  const [view, setView] = useState<"cards" | "list">("cards");
  useEffect(() => {
    const v = window.localStorage.getItem("fuentes-datos-view");
    if (v === "cards" || v === "list") setView(v);
  }, []);
  const changeView = (v: "cards" | "list") => {
    setView(v);
    window.localStorage.setItem("fuentes-datos-view", v);
  };
  const [editing, setEditing] = useState<any | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [viewing, setViewing] = useState<any | null>(null);
  const [toDelete, setToDelete] = useState<any | null>(null);
  const [inspecting, setInspecting] = useState<any | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  const load = async () => {
    setLoading(true);
    try {
      const [ds, conns] = await Promise.all([
        dataSourcesAPI.list(),
        dataAssistantAPI.connections().catch(() => ({ data: { items: [] } })),
      ]);
      setItems(ds.data || []);
      const all = conns.data?.items || conns.data || [];
      setConnections(all.filter((c: any) => c.is_active !== false));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const visible = useMemo(() => items.filter((i) =>
    !q || `${i.name} ${i.connection_name} ${i.description || ""}`.toLowerCase().includes(q.toLowerCase())), [items, q]);

  const remove = async () => {
    try {
      await dataSourcesAPI.remove(toDelete.id);
      pushToast("ok", "Fuente eliminada");
      setToDelete(null);
      load();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "No se pudo eliminar");
      setToDelete(null);
    }
  };

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <ToastStack toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Fuentes de datos</h1>
          <p className="text-slate-500 mt-1">
            Consultas guardadas sobre una <Link href="/dashboard/connections" className="underline">conexión</Link>. Se crean una vez
            y se seleccionan en <Link href="/dashboard/administrar-reportes" className="underline">Administrar reportes</Link>.
          </p>
        </div>
        <button onClick={() => { setEditing(null); setShowEditor(true); }}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 shrink-0">
          <Plus className="w-4 h-4" /> Nueva fuente de datos
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ["Fuentes de datos", items.length, "text-indigo-700"],
          ["Conexiones usadas", new Set(items.map((i) => i.connection_id)).size, "text-slate-800"],
          ["Reportes alimentados", new Set(items.flatMap((i) => i.reports)).size, "text-emerald-700"],
          ["Con problemas", items.filter((i) => i.last_error || i.connection_status === "error").length, "text-red-600"],
        ].map(([l, v, c]) => (
          <div key={l as string} className="bg-white rounded-xl border border-slate-200 p-3">
            <p className="text-[11px] text-slate-500">{l}</p>
            <p className={`text-2xl font-bold ${c}`}>{v as number}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="Buscar fuente o conexión" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
          {([["cards", LayoutGrid, "Tarjetas"], ["list", List, "Listado"]] as const).map(([v, Icon, label]) => (
            <button key={v} onClick={() => changeView(v)} title={`Ver como ${label.toLowerCase()}`}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition ${view === v ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}>
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center p-10"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
      ) : visible.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
          <Database className="w-8 h-8 mx-auto text-slate-300 mb-2" />
          Aún no hay fuentes de datos. Crea la primera a partir de una conexión.
        </div>
      ) : (
        view === "list" ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-2.5">Fuente de datos</th>
                <th className="text-left px-4 py-2.5">Conexión</th>
                <th className="text-right px-4 py-2.5">Campos</th>
                <th className="text-right px-4 py-2.5">Filas (prueba)</th>
                <th className="text-left px-4 py-2.5">Reportes</th>
                <th className="text-left px-4 py-2.5">Última prueba</th>
                <th className="px-4 py-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((ds) => {
                const problem = ds.last_error || ds.connection_status === "error";
                return (
                  <tr key={ds.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => setViewing(ds)}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <ConnectorLogo type={ds.connector_type} size="md" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 truncate">{ds.name}</p>
                          {ds.description && <p className="text-xs text-slate-400 truncate max-w-xs">{ds.description}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      <p className="flex items-center gap-1.5"><StatusDot status={ds.connection_status} /> {ds.connection_name}</p>
                      <p className="text-[11px] text-slate-400">{connectorLabel(ds.connector_type)}</p>
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-700">{(ds.fields || []).length || "–"}</td>
                    <td className="px-4 py-2.5 text-right text-slate-700">{ds.sample_rows != null ? ds.sample_rows.toLocaleString("es-CO") : "–"}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {ds.reports.length ? ds.reports.map((r: string) => (
                          <span key={r} className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-mono">{r}</span>
                        )) : <span className="text-xs text-slate-400">—</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {problem ? <span className="text-red-600 flex items-center gap-1" title={ds.last_error || ""}><AlertCircle className="w-3.5 h-3.5" /> {ds.last_error ? "Error" : "No responde"}</span>
                        : <span className="text-slate-500">{ds.last_checked_at ? relativeTime(ds.last_checked_at) : "Sin probar"}</span>}
                    </td>
                    <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                      <button onClick={() => setInspecting(ds)} title="Ver registros y tabla dinámica" className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100"><Eye className="w-3.5 h-3.5" /> Ver</button>
                      <button onClick={() => { setEditing(ds); setShowEditor(true); }} className="p-1 text-slate-400 hover:text-indigo-600"><Pencil className="w-4 h-4" /></button>
                        <button onClick={() => setToDelete(ds)} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visible.map((ds) => {
            const brand = CONNECTOR_BRAND[ds.connector_type] || { color: "#64748B", bg: "#F1F5F9" };
            return (
              <div key={ds.id} className="group bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-md hover:border-slate-300 transition flex flex-col">
                <div className="h-1.5" style={{ background: brand.color }} />
                <div className="p-4 space-y-3 flex-1 flex flex-col">
                  <div className="flex items-start gap-3">
                    <ConnectorLogo type={ds.connector_type} size="lg" />
                    <button onClick={() => setViewing(ds)} className="text-left min-w-0 flex-1">
                      <p className="font-semibold text-slate-900 truncate group-hover:text-indigo-700">{ds.name}</p>
                      <p className="text-xs text-slate-500 truncate flex items-center gap-1"><StatusDot status={ds.connection_status} /> {ds.connection_name}</p>
                      {ds.description && <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">{ds.description}</p>}
                    </button>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setInspecting(ds)} title="Ver registros y tabla dinámica" className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100"><Eye className="w-3.5 h-3.5" /> Ver</button>
                      <button onClick={() => { setEditing(ds); setShowEditor(true); }} className="p-1 text-slate-400 hover:text-indigo-600"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => setToDelete(ds)} className="p-1 text-slate-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-slate-50 rounded-lg py-1.5"><p className="text-base font-bold text-slate-800">{(ds.fields || []).length || "–"}</p><p className="text-[10px] text-slate-500">campos</p></div>
                    <div className="bg-slate-50 rounded-lg py-1.5"><p className="text-base font-bold text-slate-800">{ds.sample_rows != null ? ds.sample_rows.toLocaleString("es-CO") : "–"}</p><p className="text-[10px] text-slate-500">filas (prueba)</p></div>
                    <div className="bg-slate-50 rounded-lg py-1.5"><p className="text-base font-bold text-slate-800">{ds.reports.length}</p><p className="text-[10px] text-slate-500">reportes</p></div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(ds.fields || []).slice(0, 6).map((f: any) => <span key={f.name} className="px-1.5 py-0.5 bg-slate-100 rounded text-[10px] text-slate-600">{f.name}</span>)}
                    {(ds.fields || []).length > 6 && <span className="text-[10px] text-slate-400">+{ds.fields.length - 6}</span>}
                    {!(ds.fields || []).length && <span className="text-[11px] text-slate-400">Campos sin detectar: ábrela para probarla</span>}
                  </div>
                  <div className="mt-auto pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {ds.reports.length ? ds.reports.map((r: string) => (
                        <span key={r} className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-mono">{r}</span>
                      )) : <span className="text-[11px] text-slate-400">Sin reportes</span>}
                    </div>
                    <span className="text-[10px] text-slate-400 whitespace-nowrap">{ds.last_checked_at ? `Probada ${relativeTime(ds.last_checked_at)}` : "Sin probar"}</span>
                  </div>
                  {(ds.last_error || ds.connection_status === "error") && (
                    <p className="text-[11px] text-red-600 flex items-start gap-1"><AlertCircle className="w-3.5 h-3.5 mt-px shrink-0" /> {ds.last_error || "La conexión no responde (revisa red/VPN)"}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        )
      )}

      {showEditor && <DataSourceEditor editing={editing} connections={connections} onClose={() => setShowEditor(false)} onSaved={(m) => { pushToast("ok", m); load(); }} />}
      {viewing && <DataSourceDetail ds={viewing} onClose={() => { setViewing(null); load(); }} />}
      {inspecting && <DataSourceViewer source={inspecting} onClose={() => setInspecting(null)} />}
      {toDelete && (
        <ConfirmDialog title="Eliminar fuente de datos"
          message={`Se eliminará '${toDelete.name}'. Si algún reporte la usa, primero hay que desvincularla.`}
          onCancel={() => setToDelete(null)} onConfirm={remove} />
      )}
    </div>
  );
}
