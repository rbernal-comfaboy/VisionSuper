"use client";

import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import {
  Boxes, Plus, RefreshCw, Search, Star, Trash2, Copy, Eye, Pencil,
  Table2, DatabaseZap, Clock, Tag, Loader2, ChevronLeft, ChevronRight,
  LayoutGrid, List, FileText, Download, CheckCircle2, XCircle, Server,
  FolderTree, Database, Square, CheckSquare, X,
} from "lucide-react";
import { dataAssistantAPI } from "@/lib/api";
import {
  CONNECTORS, DB_TYPES, Field, inputCls, Spinner, ErrorBanner, relativeTime,
  downloadFile, toCSV, SkeletonRow, ConfirmDialog, StatusPill, ConnectorIcon,
  sourceLabel, ToastStack, SecretField, StatCard, connectorLabel,
} from "@/components/connector-ui";

function PreviewTable({ columns, rows }: { columns: string[]; rows: any[] }) {
  if (!rows.length) return <p className="text-sm text-slate-500 text-center py-6">Sin datos de muestra</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 max-h-72 overflow-y-auto">
      <table className="text-xs w-full">
        <thead className="bg-slate-50 text-slate-500 uppercase sticky top-0">
          <tr>
            {columns.map((c) => <th key={c} className="px-2 py-1.5 text-left whitespace-nowrap font-semibold">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row: any, i: number) => (
            <tr key={i} className="border-t border-slate-100">
              {columns.map((c) => (
                <td key={c} className="px-2 py-1.5 text-slate-600 whitespace-nowrap">{row[c] != null ? String(row[c]) : ""}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SourceForm({ editing, onClose, onSaved }: { editing: any; onClose: () => void; onSaved: () => void }) {
  const [connections, setConnections] = useState<any[]>([]);
  const [connLoading, setConnLoading] = useState(true);
  const [connId, setConnId] = useState(editing?.id || "");
  const [mode, setMode] = useState<"table" | "sql">(editing?.config?.sql && !editing?.config?.table ? "sql" : "table");
  const [table, setTable] = useState(editing?.config?.table || "");
  const [sql, setSql] = useState(editing?.config?.sql || "");
  const [tables, setTables] = useState<string[]>([]);
  const [tableFilter, setTableFilter] = useState("");
  const [testing, setTesting] = useState(false);
  const [loadingTables, setLoadingTables] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const selectedConn = useMemo(() => connections.find((c) => c.id === connId) || null, [connections, connId]);
  const isDb = selectedConn ? DB_TYPES.includes(selectedConn.connector_type) : false;

  useEffect(() => {
    (async () => {
      setConnLoading(true);
      try {
        const res = await dataAssistantAPI.connections({ page: 1, page_size: 200 });
        const list = Array.isArray(res.data) ? res.data : Array.isArray(res.data?.items) ? res.data.items : [];
        setConnections(list);
        if (!editing && list.length > 0) setConnId(list[0].id);
      } catch (e: any) {
        setError(e?.response?.data?.detail || "Error cargando conexiones");
      } finally {
        setConnLoading(false);
      }
    })();
  }, [editing]);

  const loadTables = async () => {
    if (!connId) return;
    setLoadingTables(true);
    setResult(null);
    try {
      const res = await dataAssistantAPI.testSource(connId, {});
      setResult(res.data);
      if (res.data.ok) setTables(res.data.tables || []);
    } catch (e: any) {
      setResult({ ok: false, message: e?.response?.data?.detail || "Error cargando tablas" });
    } finally {
      setLoadingTables(false);
    }
  };

  const runTest = async () => {
    if (!connId) return;
    setTesting(true);
    setResult(null);
    try {
      const payload: any = mode === "table" ? { table } : { sql };
      const res = await dataAssistantAPI.testSource(connId, payload);
      setResult(res.data);
    } catch (e: any) {
      setResult({ ok: false, message: e?.response?.data?.detail || "Error probando fuente" });
    } finally {
      setTesting(false);
    }
  };

  const filteredTables = useMemo(
    () => tables.filter((t) => t.toLowerCase().includes(tableFilter.toLowerCase())),
    [tables, tableFilter]
  );

  const save = async () => {
    if (!connId) return;
    if (isDb && !table.trim() && !sql.trim()) {
      setError("Selecciona una tabla o escribe una consulta SQL");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const cfgPatch: any = mode === "table" ? { table } : { sql };
      if (mode === "table") cfgPatch.sql = null;
      else cfgPatch.table = null;
      await dataAssistantAPI.updateConnection(connId, { config: cfgPatch });
      onSaved();
    } catch (e: any) {
      setError(e?.response?.data?.detail || e?.message || "Error guardando fuente");
    } finally {
      setSaving(false);
    }
  };

  const autoIsSource = selectedConn && !DB_TYPES.includes(selectedConn.connector_type);

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-slate-200 flex justify-between items-center">
          <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Boxes className="w-5 h-5 text-indigo-600" />
            {editing ? "Editar fuente de datos" : "Crear fuente de datos"}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">X</button>
        </div>
        <div className="p-5 space-y-4">
          {!editing && (
            <Field label="Conexion">
              <select className={inputCls} value={connId} onChange={(e) => { setConnId(e.target.value); setTables([]); setResult(null); setTable(""); setSql(""); }} disabled={connLoading}>
                <option value="">{connLoading ? "Cargando conexiones..." : "Selecciona una conexion"}</option>
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({connectorLabel(c.connector_type)})</option>
                ))}
              </select>
            </Field>
          )}

          {editing && selectedConn && (
            <div className="flex items-center gap-3 border border-slate-200 rounded-xl px-4 py-3 bg-slate-50">
              <ConnectorIcon type={selectedConn.connector_type} className="w-5 h-5 text-indigo-600" />
              <div>
                <p className="font-medium text-slate-900 text-sm">{selectedConn.name}</p>
                <p className="text-xs text-slate-500">{connectorLabel(selectedConn.connector_type)} · {selectedConn.config?.host || selectedConn.config?.url}</p>
              </div>
            </div>
          )}

          {!selectedConn && !editing && <p className="text-sm text-slate-500 text-center py-4">No hay conexiones disponibles. Crea una en el menu <b>Conexiones</b>.</p>}

          {selectedConn && !isDb && (
            <div className="rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 text-xs px-3 py-2 flex items-start gap-2">
              <DatabaseZap className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
              <span>Este conector es una fuente automatica: su URL, SOQL o API define el contenido. Usa <b>Probar fuente</b> para ver una vista previa.</span>
            </div>
          )}

          {selectedConn && isDb && (
            <div className="space-y-3 border border-slate-200 rounded-xl p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-700">Definir fuente (tabla o SQL)</p>
                <button
                  type="button"
                  onClick={loadTables}
                  disabled={loadingTables}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  {loadingTables ? <Spinner /> : <DatabaseZap className="w-3.5 h-3.5" />} Cargar tablas
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <button type="button" onClick={() => setMode("table")} className={`px-3 py-1.5 rounded-lg border font-medium ${mode === "table" ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                  Elegir tabla
                </button>
                <button type="button" onClick={() => setMode("sql")} className={`px-3 py-1.5 rounded-lg border font-medium ${mode === "sql" ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                  SQL personalizado
                </button>
              </div>

              {mode === "table" ? (
                <div>
                  {tables.length > 20 && (
                    <Field label="Buscar tabla">
                      <input className={inputCls} value={tableFilter} onChange={(e) => setTableFilter(e.target.value)} placeholder="filtrar tablas..." />
                    </Field>
                  )}
                  <Field label="Tabla">
                    <select
                      className={inputCls}
                      value={table}
                      onChange={(e) => { setTable(e.target.value); setResult(null); }}
                    >
                      <option value="">{tables.length ? "Selecciona una tabla..." : "Pulsa 'Cargar tablas' para verlas"}</option>
                      {filteredTables.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </Field>
                </div>
              ) : (
                <Field label="Consulta SQL">
                  <textarea
                    className={inputCls + " font-mono text-xs"}
                    rows={4}
                    value={sql}
                    onChange={(e) => { setSql(e.target.value); setResult(null); }}
                    placeholder="SELECT * FROM Clientes WHERE Estado = 'A'"
                  />
                </Field>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={runTest}
                  disabled={testing || (mode === "table" && !table)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {testing ? <Spinner /> : <RefreshCw className="w-3 h-3" />}
                  {testing ? "Probando..." : "Probar fuente"}
                </button>
              </div>
            </div>
          )}

          {selectedConn && autoIsSource && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={runTest}
                disabled={testing}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50"
              >
                {testing ? <Spinner /> : <RefreshCw className="w-3 h-3" />}
                {testing ? "Probando..." : "Probar fuente"}
              </button>
            </div>
          )}

          {result && (
            <div className={`text-xs rounded-lg px-3 py-2 ${result.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>
              {result.message}
              {result.ok && result.row_count != null && <p className="mt-1 text-slate-500">Filas: {result.row_count}</p>}
              {result.ok && result.columns?.length > 0 && <p className="mt-1 text-slate-500">Columnas: {result.columns.length}</p>}
            </div>
          )}
          {result?.ok && result.columns?.length > 0 && (
            <div>
              <p className="text-xs font-medium text-slate-600 mb-1.5">Vista previa</p>
              <PreviewTable columns={result.columns} rows={result.preview_rows || []} />
            </div>
          )}

          <ErrorBanner error={error} />
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">Cancelar</button>
            {isDb ? (
              <button onClick={save} disabled={saving || !connId} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                {saving && <Spinner />} Guardar fuente
              </button>
            ) : (
              <button onClick={onClose} className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700">Listo</button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SourcesManager() {
  const [sources, setSources] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [view, setView] = useState<"list" | "cards">("list");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [testing, setTesting] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, any>>({});
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [preview, setPreview] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [confirmState, setConfirmState] = useState<null | { title: string; message: string; action: () => void }>(null);
  const [toasts, setToasts] = useState<{ id: number; kind: "ok" | "err"; text: string }[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, kind, text }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params: any = { page, page_size: pageSize, only_sources: true, sort: "name" };
      if (debouncedSearch) params.search = debouncedSearch;
      if (typeFilter) params.connector_type = typeFilter;
      if (statusFilter) params.status = statusFilter;
      const res = await dataAssistantAPI.connections(params);
      const list = Array.isArray(res.data) ? res.data : Array.isArray(res.data?.items) ? res.data.items : [];
      setSources(list);
      setTotal(res.data?.total ?? list.length);
    } catch (e: any) {
      setError(e?.response?.data?.detail || e?.message || "Error cargando fuentes");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, typeFilter, statusFilter, page]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => { setPage(1); }, [debouncedSearch, typeFilter, statusFilter]);
  useEffect(() => { load(); }, [load]);

  const testSource = async (c: any) => {
    setTesting(c.id);
    try {
      const payload: any = c.config?.table ? { table: c.config.table } : c.config?.sql ? { sql: c.config.sql } : {};
      const res = await dataAssistantAPI.testSource(c.id, payload);
      setTestResults((prev) => ({ ...prev, [c.id]: res.data }));
      load();
    } catch (e: any) {
      setTestResults((prev) => ({ ...prev, [c.id]: { ok: false, message: e?.response?.data?.detail || "Error" } }));
    } finally {
      setTesting(null);
    }
  };

  const openPreview = async (c: any) => {
    setPreview({ source: c, columns: [], rows: [] });
    setPreviewLoading(true);
    try {
      const payload: any = c.config?.table ? { table: c.config.table } : c.config?.sql ? { sql: c.config.sql } : {};
      const res = await dataAssistantAPI.testSource(c.id, payload);
      setPreview({ source: c, columns: res.data.columns || [], rows: res.data.preview_rows || [], row_count: res.data.row_count, message: res.data.message, ok: res.data.ok });
    } catch (e: any) {
      setPreview({ source: c, columns: [], rows: [], ok: false, message: e?.response?.data?.detail || "Error" });
    } finally {
      setPreviewLoading(false);
    }
  };

  const toggleFavorite = async (c: any) => {
    try {
      await dataAssistantAPI.updateConnection(c.id, { is_favorite: !c.is_favorite });
      load();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error actualizando favorito");
    }
  };

  const duplicate = async (c: any) => {
    try {
      await dataAssistantAPI.duplicateConnection(c.id, `${c.name} (fuente)`);
      pushToast("ok", `Fuente "${c.name}" duplicada`);
      load();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error duplicando fuente");
    }
  };

  const requestDelete = (c: any) => {
    setConfirmState({
      title: "Eliminar fuente",
      message: `Se eliminara la fuente "${c.name}". Esta accion no se puede deshacer.`,
      action: async () => {
        try {
          await dataAssistantAPI.deleteConnection(c.id);
          pushToast("ok", "Fuente eliminada");
          load();
        } catch (e: any) {
          pushToast("err", e?.response?.data?.detail || "Error eliminando");
        }
      },
    });
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = sources.length > 0 && sources.every((c) => selected.has(c.id));
  const toggleSelectAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(sources.map((c) => c.id)));
  };

  const requestBatchDelete = () => {
    setConfirmState({
      title: "Eliminar seleccionadas",
      message: `Se eliminaran ${selected.size} fuentes. Esta accion no se puede deshacer.`,
      action: async () => {
        try {
          await dataAssistantAPI.batchDeleteConnections(Array.from(selected));
          pushToast("ok", `${selected.size} fuentes eliminadas`);
          load();
        } catch (e: any) {
          pushToast("err", e?.response?.data?.detail || "Error eliminando");
        }
      },
    });
  };

  const exportCSV = () => {
    const rows = sources.map((c) => ({
      nombre: c.name,
      tipo: c.connector_type,
      fuente: sourceLabel(c),
      estado: c.status,
      filas: c.row_count ?? "?",
      tags: (c.tags || []).join("; "),
      favorita: c.is_favorite ? "si" : "no",
      ultima_prueba: c.last_tested_at ? new Date(c.last_tested_at).toLocaleString() : "-",
    }));
    downloadFile("fuentes.csv", toCSV(rows), "text/csv;charset=utf-8");
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const statusOpts = ["ok", "error", "pending"];
  const stats = useMemo(() => {
    return {
      total,
      ok: sources.filter((c) => c.status === "ok").length,
      error: sources.filter((c) => c.status === "error").length,
      rows: sources.reduce((acc: number, c: any) => acc + (c.row_count || 0), 0),
    };
  }, [sources, total]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Fuentes" value={total} sub="total configuradas" accent="bg-indigo-50 text-indigo-600" icon={<Boxes className="w-5 h-5" />} />
        <StatCard label="Disponibles" value={stats.ok} sub="conexion OK" accent="bg-emerald-50 text-emerald-600" icon={<CheckCircle2 className="w-5 h-5" />} />
        <StatCard label="Con error" value={stats.error} sub="revisar conexion" accent="bg-red-50 text-red-600" icon={<XCircle className="w-5 h-5" />} />
        <StatCard label="Filas totales" value={stats.rows.toLocaleString("es")} sub="suma de filas" accent="bg-violet-50 text-violet-600" icon={<Database className="w-5 h-5" />} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
            <button onClick={() => setView("list")} className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium ${view === "list" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
              <List className="w-3.5 h-3.5" /> Lista
            </button>
            <button onClick={() => setView("cards")} className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium ${view === "cards" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
              <LayoutGrid className="w-3.5 h-3.5" /> Tarjetas
            </button>
          </div>
          <button onClick={() => { setEditing(null); setShowForm(true); }} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 shadow">
            <Plus className="w-4 h-4" /> Crear fuente
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={exportCSV} className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 bg-white">
            <FileText className="w-3.5 h-3.5" /> CSV
          </button>
          <button onClick={load} className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 bg-white">
            <RefreshCw className="w-3.5 h-3.5" /> Refrescar
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-xl p-3">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            className="pl-9 w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar fuente..."
          />
        </div>
        <select className={inputCls + " w-auto"} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="">Todos los tipos</option>
          {CONNECTORS.map((c) => <option key={c.type} value={c.type}>{c.label}</option>)}
        </select>
        <select className={inputCls + " w-auto"} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">Todos los estados</option>
          {statusOpts.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {selected.size > 0 && (
          <button onClick={requestBatchDelete} className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-red-200 text-red-600 hover:bg-red-50">
            <Trash2 className="w-3.5 h-3.5" /> Eliminar ({selected.size})
          </button>
        )}
      </div>

      <ErrorBanner error={error} onRetry={load} />

      {loading ? (
        view === "cards" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="animate-pulse bg-white rounded-xl border border-slate-200 p-4">
                <div className="h-4 w-32 bg-slate-200 rounded mb-3" />
                <div className="h-4 w-full bg-slate-200 rounded mb-2" />
                <div className="h-4 w-2/3 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"><SkeletonRow /></div>
        )
      ) : sources.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-slate-300">
          <Boxes className="w-10 h-10 mx-auto text-slate-300" />
          <p className="mt-3 text-slate-500">{search || typeFilter || statusFilter ? "Sin resultados con los filtros actuales" : "Aun no hay fuentes de datos configuradas"}</p>
          <button onClick={() => { setEditing(null); setShowForm(true); }} className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700">
            <Plus className="w-4 h-4" /> Crear la primera fuente
          </button>
        </div>
      ) : view === "cards" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sources.map((c) => (
            <div key={c.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                    {c.name}
                    {c.is_favorite && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 flex-shrink-0" />}
                  </p>
                  <p className="text-xs text-slate-500 uppercase tracking-wide flex items-center gap-1">
                    <ConnectorIcon type={c.connector_type} /> {connectorLabel(c.connector_type)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => toggleFavorite(c)} className="text-slate-400 hover:text-amber-400">
                    <Star className={`w-4 h-4 ${c.is_favorite ? "fill-amber-400 text-amber-400" : ""}`} />
                  </button>
                  <StatusPill status={c.status} />
                </div>
              </div>

              <div className="mt-3 bg-slate-50 rounded-lg px-3 py-2 flex items-center gap-2 text-xs text-slate-600">
                <Table2 className="w-3.5 h-3.5 text-indigo-500 flex-shrink-0" />
                <span className="font-mono truncate">{sourceLabel(c)}</span>
              </div>

              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1"><Database className="w-3 h-3" /> {c.row_count != null ? `${c.row_count.toLocaleString("es")} filas` : "-"}</span>
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {relativeTime(c.last_tested_at)}</span>
              </div>

              {(c.tags || []).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {(c.tags || []).map((t: string) => (
                    <span key={t} className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600"><Tag className="w-2.5 h-2.5" />{t}</span>
                  ))}
                </div>
              )}

              {c.error_message && <p className="mt-2 text-xs text-red-600">{c.error_message}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={() => testSource(c)} disabled={testing === c.id} className="flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                  {testing === c.id ? <Spinner /> : <RefreshCw className="w-3 h-3" />} Probar
                </button>
                <button onClick={() => openPreview(c)} className="flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                  <Eye className="w-3 h-3" /> Vista
                </button>
                <button onClick={() => { setEditing(c); setShowForm(true); }} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Pencil className="w-3 h-3" /></button>
                <button onClick={() => duplicate(c)} className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Copy className="w-3 h-3" /></button>
                <button onClick={() => requestDelete(c)} className="px-2 py-1.5 text-xs rounded-lg border border-red-200 text-red-600 hover:bg-red-50"><Trash2 className="w-3 h-3" /></button>
              </div>
              {testResults[c.id] && (
                <p className={`mt-2 text-xs ${testResults[c.id].ok ? "text-emerald-600" : "text-red-600"}`}>{testResults[c.id].message}</p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-3 w-8">
                  <input type="checkbox" className="w-4 h-4" checked={allSelected} onChange={toggleSelectAll} />
                </th>
                <th className="px-4 py-3">Fuente</th>
                <th className="px-4 py-3">Tabla / SQL</th>
                <th className="px-4 py-3">Filas</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Ultima prueba</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((c) => (
                <tr key={c.id} className={`border-b border-slate-100 hover:bg-slate-50 ${selected.has(c.id) ? "bg-indigo-50/50" : ""}`}>
                  <td className="px-4 py-3">
                    <input type="checkbox" className="w-4 h-4" checked={selected.has(c.id)} onChange={() => toggleSelect(c.id)} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <ConnectorIcon type={c.connector_type} className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                      <div>
                        <p className="font-medium text-slate-900 flex items-center gap-1.5">
                          {c.name}
                          {c.is_favorite && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                        </p>
                        <p className="text-xs text-slate-400 uppercase tracking-wide">{connectorLabel(c.connector_type)}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-xs text-slate-700">{sourceLabel(c)}</span>
                    {(c.tags || []).length > 0 && (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {(c.tags || []).map((t: string) => (
                          <span key={t} className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500">{t}</span>
                        ))}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{c.row_count != null ? c.row_count.toLocaleString("es") : "-"}</td>
                  <td className="px-4 py-3"><StatusPill status={c.status} /></td>
                  <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{relativeTime(c.last_tested_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <button onClick={() => toggleFavorite(c)} title="Favorita" className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">
                        <Star className={`w-3 h-3 ${c.is_favorite ? "fill-amber-400 text-amber-400" : ""}`} />
                      </button>
                      <button onClick={() => testSource(c)} disabled={testing === c.id} className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                        {testing === c.id ? <Spinner /> : <RefreshCw className="w-3 h-3" />} Probar
                      </button>
                      <button onClick={() => openPreview(c)} title="Vista previa" className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Eye className="w-3 h-3" /></button>
                      <button onClick={() => { setEditing(c); setShowForm(true); }} title="Editar fuente" className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Pencil className="w-3 h-3" /></button>
                      <button onClick={() => duplicate(c)} title="Duplicar" className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Copy className="w-3 h-3" /></button>
                      <button onClick={() => requestDelete(c)} title="Eliminar" className="px-2 py-1.5 text-xs rounded-lg border border-red-200 text-red-600 hover:bg-red-50"><Trash2 className="w-3 h-3" /></button>
                    </div>
                    {testResults[c.id] && (
                      <p className={`mt-1 text-right text-xs ${testResults[c.id].ok ? "text-emerald-600" : "text-red-600"}`}>{testResults[c.id].message}</p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && sources.length > 0 && totalPages > 1 && (
        <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm">
          <span className="text-slate-500">{total} fuentes</span>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40 hover:bg-slate-50">
              <ChevronLeft className="w-4 h-4" /> Anterior
            </button>
            <span className="text-xs text-slate-500">Pagina {page} de {totalPages}</span>
            <button disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40 hover:bg-slate-50">
              Siguiente <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {showForm && (
        <SourceForm
          editing={editing}
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); load(); }}
        />
      )}

      {preview && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60] p-4" onClick={() => setPreview(null)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-slate-200 flex justify-between items-center">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <Table2 className="w-5 h-5 text-indigo-600" /> {preview.source.name}
                </h3>
                <p className="text-xs text-slate-500 font-mono">{sourceLabel(preview.source)}</p>
              </div>
              <button onClick={() => setPreview(null)} className="text-slate-400 hover:text-slate-600"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4 space-y-3 flex-1 overflow-y-auto">
              {previewLoading ? (
                <div className="flex items-center justify-center py-10"><Spinner /></div>
              ) : (
                <>
                  {preview.ok === false && <ErrorBanner error={preview.message || "Error cargando vista previa"} />}
                  {preview.ok && (
                    <div className="flex flex-wrap gap-3 text-xs">
                      {preview.row_count != null && (
                        <span className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700"><Database className="w-3 h-3" /> {preview.row_count.toLocaleString("es")} filas</span>
                      )}
                      <span className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700"><FolderTree className="w-3 h-3" /> {preview.columns.length} columnas</span>
                      {preview.message && <span className="text-slate-500">{preview.message}</span>}
                    </div>
                  )}
                  {preview.columns.length > 0 && <PreviewTable columns={preview.columns} rows={preview.rows} />}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {confirmState && (
        <ConfirmDialog
          title={confirmState.title}
          message={confirmState.message}
          onCancel={() => setConfirmState(null)}
          onConfirm={async () => {
            const fn = confirmState.action;
            setConfirmState(null);
            await fn();
          }}
        />
      )}

      <ToastStack toasts={toasts} onClose={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}

export default function SourcesPage() {
  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="bg-gradient-to-r from-violet-600 to-fuchsia-600 rounded-2xl px-6 py-5 text-white shadow-lg flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Boxes className="w-6 h-6" /> Fuentes de Datos</h1>
          <p className="text-violet-100 text-sm mt-1">Define que consumir de cada conexion: elige la tabla o escribe una consulta SQL y previsualiza los datos</p>
        </div>
        <div className="flex items-center gap-2 text-xs bg-white/10 rounded-lg px-3 py-2">
          <span>Las credenciales se gestionan en</span>
          <a href="/dashboard/connections" className="flex items-center gap-1 font-semibold underline underline-offset-2"><Server className="w-3.5 h-3.5" /> Conexiones</a>
        </div>
      </div>

      <SourcesManager />
    </div>
  );
}
