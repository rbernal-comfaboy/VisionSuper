"use client";

import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import {
  PlugZap, Plus, Trash2, Loader2, RefreshCw, Eye, EyeOff, Link2, DatabaseZap,
  Cable, FileJson, Cloud, Server, CircleDot, LayoutGrid, List, Search, Star,
  Upload, Copy, Square, CheckSquare, ArrowUpDown, ChevronLeft, ChevronRight,
  Clock, Tag, History, FolderTree, FileText, Table2, CheckCircle2, XCircle,
  Boxes, Download,
} from "lucide-react";
import { dataAssistantAPI } from "@/lib/api";
import {
  CONNECTORS, DB_TYPES, Field, inputCls, Spinner, ErrorBanner, relativeTime,
  downloadFile, toCSV, SkeletonRow, ConfirmDialog, StatusPill, ConnectorIcon,
  sourceLabel, ToastStack, SecretField, StatCard, connectorLabel, ConnectorLogo,
} from "@/components/connector-ui";

function ConnectionForm({ editing, onClose, onSaved }: { editing: any; onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState(editing?.connector_type || "postgres");
  const [name, setName] = useState(editing?.name || "");
  const [config, setConfig] = useState<Record<string, any>>(editing?.config || {});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<any>(null);
  const [databases, setDatabases] = useState<string[]>([]);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbMsg, setDbMsg] = useState<any>(null);
  const [tagsInput, setTagsInput] = useState((editing?.tags || []).join(", "));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const connector = CONNECTORS.find((c) => c.type === type)!;
  const isDb = DB_TYPES.includes(type);
  const existingSource = editing?.config?.table || editing?.config?.sql;
  const defaultPort: Record<string, number> = { postgres: 5432, sqlserver: 1433, mysql: 3306, supabase: 5432, informix: 9088 };

  const setField = (key: string, value: any) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      const n = { ...prev };
      delete n[key];
      return n;
    });
  };

  const FieldErr = ({ k }: { k: string }) =>
    fieldErrors[k] ? <span className="text-xs text-red-600 mt-0.5 block">{fieldErrors[k]}</span> : null;

  const errCls = (k: string) => (fieldErrors[k] ? inputCls + " border-red-400" : inputCls);

  const validate = () => {
    const errors: Record<string, string> = {};
    if (!name.trim()) errors.name = "El nombre es obligatorio";
    if (isDb) {
      if (!config.host) errors.host = "Obligatorio";
      if (!config.user) errors.user = "Obligatorio";
      if (!config.database) errors.database = "Obligatorio";
    } else if (type === "rest" || type === "url" || type === "sheets") {
      if (!config.url) errors.url = "Obligatorio";
    } else if (type === "salesforce") {
      if (!config.instance_url) errors.instance_url = "Obligatorio";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const loadDatabases = async () => {
    setDbLoading(true);
    setDbMsg(null);
    try {
      const res = await dataAssistantAPI.listDatabases(type, config);
      setDbMsg(res.data);
      if (res.data.ok) {
        setDatabases(res.data.databases || []);
        if (res.data.databases.length === 1) setField("database", res.data.databases[0]);
      }
    } catch (e: any) {
      setDbMsg({ ok: false, message: e?.response?.data?.detail || "Error listando bases" });
    } finally {
      setDbLoading(false);
    }
  };

  const testConfig = async () => {
    setTesting(true);
    setTestMsg(null);
    setError("");
    try {
      const res = await dataAssistantAPI.testConnectionConfig(type, config);
      setTestMsg(res.data);
    } catch (e: any) {
      setError(e?.response?.data?.detail || e?.message || "Error probando conexion");
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    if (!validate()) return;
    setSaving(true);
    setError("");
    try {
      const tags = (tagsInput || "").split(",").map((s: string) => s.trim()).filter(Boolean);
      if (editing) {
        await dataAssistantAPI.updateConnection(editing.id, { name, config, tags });
      } else {
        await dataAssistantAPI.createConnection({ name, connector_type: type, config, tags });
      }
      onSaved();
    } catch (e: any) {
      setError(e?.response?.data?.detail || e?.message || "Error guardando");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="p-5 border-b border-slate-200 flex justify-between items-center">
          <h3 className="text-lg font-semibold text-slate-900">{editing ? "Editar conexion" : "Nueva conexion"}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">X</button>
        </div>
        <div className="p-5 space-y-4">
          <Field label="Nombre">
            <input className={errCls("name")} value={name} onChange={(e) => { setName(e.target.value); setFieldErrors((p) => { const n = { ...p }; delete n.name; return n; }); }} placeholder="Mi conexion" />
            <FieldErr k="name" />
          </Field>
          <Field label="Tags (separados por coma)">
            <input className={inputCls} value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} placeholder="ventas, prod, mssql" />
          </Field>
          {!editing && (
            <Field label="Tipo de conector">
              <div className="grid grid-cols-3 md:grid-cols-5 gap-2 mt-1">
                {CONNECTORS.map((c) => (
                  <button
                    key={c.type}
                    onClick={() => { setType(c.type); setConfig({}); setDatabases([]); setDbMsg(null); }}
                    className={`flex flex-col items-center gap-2 px-2 py-3 rounded-xl border text-xs font-medium transition ${type === c.type ? "border-indigo-500 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-200" : "border-slate-200 text-slate-600 hover:border-slate-300 hover:shadow-sm"}`}
                  >
                    <ConnectorLogo type={c.type} size="md" /> {c.label}
                  </button>
                ))}
              </div>
            </Field>
          )}

          {isDb && (
            <div className="grid grid-cols-2 gap-3 border border-slate-200 rounded-xl p-4">
              <Field label="Host">
                <input className={errCls("host")} value={config.host || ""} onChange={(e) => setField("host", e.target.value)} placeholder="localhost" />
                <FieldErr k="host" />
              </Field>
              <Field label="Puerto">
                <input className={inputCls} value={config.port || defaultPort[type]} onChange={(e) => setField("port", e.target.value)} />
              </Field>
              <Field label="Usuario">
                <input className={errCls("user")} value={config.user || ""} onChange={(e) => setField("user", e.target.value)} placeholder={type === "sqlserver" ? "sa" : "usuario"} />
                <FieldErr k="user" />
              </Field>
              <SecretField label="Password" value={config.password || ""} onChange={(e) => setField("password", e.target.value)} placeholder="••••••••" />
              <div className="col-span-2">
                <Field label="Base de datos">
                  <div className="flex gap-2 mt-1">
                    <input className={errCls("database") + " flex-1"} value={config.database || ""} onChange={(e) => setField("database", e.target.value)} placeholder={type === "sqlserver" ? "Northwind" : "ventas"} />
                    <button
                      type="button"
                      onClick={loadDatabases}
                      disabled={dbLoading}
                      title="Listar bases de datos del servidor"
                      className="px-3 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                    >
                      {dbLoading ? <Spinner /> : <DatabaseZap className="w-3.5 h-3.5" />} Listar
                    </button>
                  </div>
                  {dbMsg && <p className={`text-xs mt-1 ${dbMsg.ok ? "text-emerald-600" : "text-red-600"}`}>{dbMsg.message}</p>}
                  {databases.length > 0 && (
                    <select className={inputCls + " mt-1"} value={config.database || ""} onChange={(e) => setField("database", e.target.value)}>
                      <option value="">Seleccionar base...</option>
                      {databases.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  )}
                  <FieldErr k="database" />
                </Field>
              </div>
              {(type === "postgres" || type === "supabase") && (
                <Field label="Esquema">
                  <input className={inputCls} value={config.schema || "public"} onChange={(e) => setField("schema", e.target.value)} />
                </Field>
              )}
              {type === "informix" && (
                <>
                  <Field label="Servidor (Informix)"><input className={inputCls} value={config.server || ""} onChange={(e) => setField("server", e.target.value)} placeholder="ol_informix" /></Field>
                  <Field label="DSN (opcional)"><input className={inputCls} value={config.dsn || ""} onChange={(e) => setField("dsn", e.target.value)} placeholder="nombre_dsn" /></Field>
                </>
              )}
            </div>
          )}

          {type === "rest" && (
            <div className="space-y-3 border border-slate-200 rounded-xl p-4">
              <Field label="URL">
                <input className={errCls("url")} value={config.url || ""} onChange={(e) => setField("url", e.target.value)} placeholder="https://api.example.com/data" />
                <FieldErr k="url" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Metodo">
                  <select className={inputCls} value={config.method || "GET"} onChange={(e) => setField("method", e.target.value)}>
                    {["GET", "POST"].map((m) => <option key={m}>{m}</option>)}
                  </select>
                </Field>
                <Field label="Ruta JSON (json_path)"><input className={inputCls} value={config.json_path || ""} onChange={(e) => setField("json_path", e.target.value)} placeholder="data.items" /></Field>
              </div>
              <Field label="Headers (JSON)"><input className={inputCls} value={config.headers ? JSON.stringify(config.headers) : ""} onChange={(e) => { try { setField("headers", JSON.parse(e.target.value)); } catch {} }} placeholder='{"Authorization": "Bearer ..."}' /></Field>
              <Field label="Campos a extraer (coma)"><input className={inputCls} value={(config.fields || []).join(", ")} onChange={(e) => setField("fields", e.target.value.split(",").map((s: string) => s.trim()).filter(Boolean))} /></Field>
            </div>
          )}

          {(type === "url" || type === "sheets") && (
            <div className="space-y-3 border border-slate-200 rounded-xl p-4">
              <Field label="URL">
                <input className={errCls("url")} value={config.url || ""} onChange={(e) => setField("url", e.target.value)} placeholder="https://example.com/datos.csv" />
                <FieldErr k="url" />
              </Field>
              <Field label="Formato">
                <select className={inputCls} value={config.format || "csv"} onChange={(e) => setField("format", e.target.value)}>
                  <option value="csv">CSV</option>
                  <option value="json">JSON</option>
                </select>
              </Field>
            </div>
          )}

          {type === "salesforce" && (
            <div className="space-y-3 border border-slate-200 rounded-xl p-4">
              <Field label="Instance URL">
                <input className={errCls("instance_url")} value={config.instance_url || ""} onChange={(e) => setField("instance_url", e.target.value)} placeholder="https://my.salesforce.com" />
                <FieldErr k="instance_url" />
              </Field>
              <SecretField label="API Token" value={config.api_token || ""} onChange={(e) => setField("api_token", e.target.value)} />
              <Field label="SOQL"><input className={inputCls} value={config.soql || "SELECT Id, Name FROM Account LIMIT 100"} onChange={(e) => setField("soql", e.target.value)} /></Field>
            </div>
          )}

          {existingSource && isDb && (
            <div className="flex items-start gap-2 text-xs rounded-lg bg-indigo-50 border border-indigo-200 px-3 py-2 text-indigo-700">
              <Table2 className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
              <span>Fuente configurada: <b>{existingSource}</b>. Elige la tabla o SQL de esta conexion en el menu <b>Fuentes de Datos</b>.</span>
            </div>
          )}

          {(isDb || type === "rest" || type === "url" || type === "sheets" || type === "salesforce") && (
            <div className="border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-700">Prueba de conexion</p>
                <button
                  type="button"
                  onClick={testConfig}
                  disabled={testing}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  {testing ? <Spinner /> : <RefreshCw className="w-3 h-3" />}
                  {testing ? "Probando..." : "Probar conexion"}
                </button>
              </div>
              {testMsg && (
                <div className={`text-xs rounded-lg px-3 py-2 ${testMsg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>
                  {testMsg.message}
                  {testMsg.ok && testMsg.tables != null && (
                    <p className="mt-1 text-slate-500">{testMsg.tables.length} tablas disponibles</p>
                  )}
                  {testMsg.ok && testMsg.row_count != null && (
                    <p className="mt-1 text-slate-500">Filas de la fuente: {testMsg.row_count}</p>
                  )}
                </div>
              )}
            </div>
          )}

          <ErrorBanner error={error} />
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">Cancelar</button>
            <button onClick={save} disabled={saving || !name} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
              {saving && <Spinner />} Guardar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ConnectionsManager() {
  const [connections, setConnections] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [testingAll, setTestingAll] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, any>>({});
  const [view, setView] = useState<"list" | "cards">("list");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sortBy, setSortBy] = useState("name");
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [groupByType, setGroupByType] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmState, setConfirmState] = useState<null | { title: string; message: string; action: () => void }>(null);
  const [toasts, setToasts] = useState<{ id: number; kind: "ok" | "err"; text: string }[]>([]);
  const [showAudit, setShowAudit] = useState(false);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, kind, text }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params: any = { page, page_size: pageSize, sort: sortBy };
      if (debouncedSearch) params.search = debouncedSearch;
      if (typeFilter) params.connector_type = typeFilter;
      if (statusFilter) params.status = statusFilter;
      const res = await dataAssistantAPI.connections(params);
      const list = Array.isArray(res.data) ? res.data : Array.isArray(res.data?.items) ? res.data.items : [];
      setConnections(list);
      setTotal(res.data?.total ?? list.length);
    } catch (e: any) {
      setError(e?.response?.data?.detail || e?.message || "Error cargando conexiones");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, typeFilter, statusFilter, sortBy, page]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => { setPage(1); }, [debouncedSearch, typeFilter, statusFilter]);
  useEffect(() => { load(); }, [load]);

  const testConnection = async (id: string) => {
    setTesting(id);
    try {
      const res = await dataAssistantAPI.testConnection(id);
      setTestResults((prev) => ({ ...prev, [id]: res.data }));
      load();
    } catch (e: any) {
      setTestResults((prev) => ({ ...prev, [id]: { ok: false, message: e?.response?.data?.detail || "Error" } }));
    } finally {
      setTesting(null);
    }
  };

  const testAll = async () => {
    setTestingAll(true);
    try {
      const res = await dataAssistantAPI.testAllConnections();
      const okCount = (res.data.results || []).filter((r: any) => r.ok).length;
      pushToast("ok", `${res.data.checked} conexiones probadas (${okCount} ok)`);
      load();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error probando conexiones");
    } finally {
      setTestingAll(false);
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
      await dataAssistantAPI.duplicateConnection(c.id, `${c.name} (copia)`);
      pushToast("ok", `Conexion "${c.name}" duplicada`);
      load();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error duplicando conexion");
    }
  };

  const requestDelete = (c: any) => {
    setConfirmState({
      title: "Eliminar conexion",
      message: `Se eliminara la conexion "${c.name}". Esta accion no se puede deshacer.`,
      action: async () => {
        try {
          await dataAssistantAPI.deleteConnection(c.id);
          pushToast("ok", "Conexion eliminada");
          load();
        } catch (e: any) {
          pushToast("err", e?.response?.data?.detail || "Error eliminando");
        }
      },
    });
  };

  const requestBatchDelete = () => {
    setConfirmState({
      title: "Eliminar seleccionadas",
      message: `Se eliminaran ${selected.size} conexiones. Esta accion no se puede deshacer.`,
      action: async () => {
        try {
          await dataAssistantAPI.batchDeleteConnections(Array.from(selected));
          pushToast("ok", `${selected.size} conexiones eliminadas`);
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

  const allSelected = connections.length > 0 && connections.every((c) => selected.has(c.id));
  const toggleSelectAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(connections.map((c) => c.id)));
  };

  const exportCSV = () => {
    const rows = connections.map((c) => ({
      nombre: c.name,
      tipo: c.connector_type,
      estado: c.status,
      fuente: sourceLabel(c),
      tablas: c.table_count ?? "?",
      filas: c.row_count ?? "?",
      tags: (c.tags || []).join("; "),
      favorita: c.is_favorite ? "si" : "no",
      ultima_prueba: c.last_tested_at ? new Date(c.last_tested_at).toLocaleString() : "-",
    }));
    downloadFile("conexiones.csv", toCSV(rows), "text/csv;charset=utf-8");
  };

  const exportJSON = async () => {
    try {
      const res = await dataAssistantAPI.exportConnections();
      downloadFile("conexiones.json", JSON.stringify(res.data, null, 2), "application/json");
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error exportando");
    }
  };

  const onImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const arr = Array.isArray(data) ? data : data.connections || [];
      const res = await dataAssistantAPI.importConnections(arr);
      pushToast("ok", `Importadas: ${res.data.created}, con errores: ${res.data.errors.length}`);
      if (res.data.errors.length) pushToast("err", res.data.errors.slice(0, 3).join(" | "));
      load();
    } catch (err: any) {
      pushToast("err", err?.response?.data?.detail || "Archivo JSON invalido");
    } finally {
      e.target.value = "";
    }
  };

  const openAudit = async () => {
    setShowAudit(true);
    setAuditLoading(true);
    try {
      const res = await dataAssistantAPI.connectionAudit(100, 0);
      setAuditLogs(res.data);
    } catch {
      setAuditLogs([]);
    } finally {
      setAuditLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const grouped = useMemo(() => {
    if (!groupByType) return null;
    const map: Record<string, any[]> = {};
    for (const c of connections) (map[c.connector_type] = map[c.connector_type] || []).push(c);
    return map;
  }, [connections, groupByType]);

  const statusOpts = ["ok", "error", "pending"];
  const stats = useMemo(() => {
    const all = [...connections];
    return {
      total,
      ok: all.filter((c) => c.status === "ok").length,
      error: all.filter((c) => c.status === "error").length,
      sources: all.filter((c) => c.config?.table || c.config?.sql).length,
    };
  }, [connections, total]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Conexiones" value={stats.total} sub="total registradas" accent="bg-indigo-50 text-indigo-600" icon={<Server className="w-5 h-5" />} />
        <StatCard label="Disponibles" value={stats.ok} sub="conexion OK" accent="bg-emerald-50 text-emerald-600" icon={<CheckCircle2 className="w-5 h-5" />} />
        <StatCard label="Con error" value={stats.error} sub="revisar credenciales" accent="bg-red-50 text-red-600" icon={<XCircle className="w-5 h-5" />} />
        <StatCard label="Con fuente" value={stats.sources} sub="usan tabla/SQL" accent="bg-violet-50 text-violet-600" icon={<Boxes className="w-5 h-5" />} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Conexiones de datos</h2>
          <p className="text-sm text-slate-500">PostgreSQL, SQL Server, MySQL, Supabase, Informix, REST, URL y mas</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
            <button onClick={() => setView("list")} className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium ${view === "list" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
              <List className="w-3.5 h-3.5" /> Lista
            </button>
            <button onClick={() => setView("cards")} className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium ${view === "cards" ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
              <LayoutGrid className="w-3.5 h-3.5" /> Tarjetas
            </button>
          </div>
          <button onClick={testAll} disabled={testingAll} className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 bg-white">
            {testingAll ? <Spinner /> : <RefreshCw className="w-3.5 h-3.5" />} Probar todo
          </button>
          <button onClick={exportCSV} title="Exportar CSV" className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 bg-white">
            <FileText className="w-3.5 h-3.5" /> CSV
          </button>
          <button onClick={exportJSON} title="Exportar JSON" className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 bg-white">
            <Download className="w-3.5 h-3.5" /> JSON
          </button>
          <button onClick={() => fileInputRef.current?.click()} title="Importar JSON" className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 bg-white">
            <Upload className="w-3.5 h-3.5" /> Importar
          </button>
          <input ref={fileInputRef} type="file" accept="application/json,.json" className="hidden" onChange={onImportFile} />
          <button onClick={openAudit} title="Historial" className="flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 bg-white">
            <History className="w-3.5 h-3.5" /> Historial
          </button>
          <button onClick={() => { setEditing(null); setShowForm(true); }} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 shadow">
            <Plus className="w-4 h-4" /> Nueva conexion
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
            placeholder="Buscar por nombre..."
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
        <select className={inputCls + " w-auto"} value={sortBy} onChange={(e) => setSortBy(e.target.value)} title="Ordenar por">
          <option value="name">Orden: Nombre</option>
          <option value="created_at">Orden: Mas recientes</option>
          <option value="last_tested_at">Orden: Ultima prueba</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
          <input type="checkbox" checked={groupByType} onChange={(e) => setGroupByType(e.target.checked)} className="w-4 h-4" />
          <FolderTree className="w-3.5 h-3.5" /> Agrupar por tipo
        </label>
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
      ) : connections.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-slate-300">
          <PlugZap className="w-10 h-10 mx-auto text-slate-300" />
          <p className="mt-3 text-slate-500">{search || typeFilter || statusFilter ? "Sin resultados con los filtros actuales" : "Aun no hay conexiones"}</p>
        </div>
      ) : view === "cards" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {connections.map((c) => (
            <div key={c.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="min-w-0 flex items-center gap-3">
                  <ConnectorLogo type={c.connector_type} size="lg" />
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <span className="truncate">{c.name}</span>
                      {c.is_favorite && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 flex-shrink-0" />}
                    </p>
                    <p className="text-xs text-slate-500 uppercase tracking-wide">{connectorLabel(c.connector_type)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => toggleFavorite(c)} title={c.is_favorite ? "Quitar de favoritas" : "Marcar favorita"} className="text-slate-400 hover:text-amber-400">
                    <Star className={`w-4 h-4 ${c.is_favorite ? "fill-amber-400 text-amber-400" : ""}`} />
                  </button>
                  <StatusPill status={c.status} />
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-3 py-2">
                <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
                  <Server className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                  <span className="truncate">{c.config?.host || c.config?.url || c.config?.instance_url || "-"}</span>
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span className="flex items-center gap-1">
                  <Table2 className="w-3 h-3" /> {c.table_count != null ? `${c.table_count} tablas` : "-"}
                </span>
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> prueba: {relativeTime(c.last_tested_at)}</span>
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
                <button onClick={() => testConnection(c.id)} disabled={testing === c.id} className="flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                  {testing === c.id ? <Spinner /> : <RefreshCw className="w-3 h-3" />} Probar
                </button>
                <button onClick={() => { setEditing(c); setShowForm(true); }} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">Editar</button>
                <button onClick={() => duplicate(c)} title="Duplicar" className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Copy className="w-3 h-3" /></button>
                <button onClick={() => requestDelete(c)} className="px-2 py-1.5 text-xs rounded-lg border border-red-200 text-red-600 hover:bg-red-50"><Trash2 className="w-3 h-3" /></button>
              </div>
              {testResults[c.id] && (
                <div className={`mt-2 text-xs rounded-lg px-3 py-2 ${testResults[c.id].ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"}`}>
                  {testResults[c.id].message}
                  {testResults[c.id].ok && testResults[c.id].tables != null && (
                    <p className="mt-1 text-slate-500">{testResults[c.id].tables.length} tablas</p>
                  )}
                </div>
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
                <th className="px-4 py-3">Conexion</th>
                <th className="px-4 py-3">Servidor / URL</th>
                <th className="px-4 py-3">Tablas</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Ultima prueba</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {connections.map((c) => (
                <tr key={c.id} className={`border-b border-slate-100 hover:bg-slate-50 ${selected.has(c.id) ? "bg-indigo-50/50" : ""}`}>
                  <td className="px-4 py-3">
                    <input type="checkbox" className="w-4 h-4" checked={selected.has(c.id)} onChange={() => toggleSelect(c.id)} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <ConnectorLogo type={c.connector_type} size="md" />
                      <div>
                        <p className="font-medium text-slate-900 flex items-center gap-1.5">
                          {c.name}
                          {c.is_favorite && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                        </p>
                        <p className="text-xs text-slate-400 uppercase tracking-wide">{connectorLabel(c.connector_type)}</p>
                        {(c.tags || []).length > 0 && (
                          <p className="mt-0.5 flex flex-wrap gap-1">
                            {(c.tags || []).map((t: string) => (
                              <span key={t} className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500">{t}</span>
                            ))}
                          </p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{c.config?.host || c.config?.url || c.config?.instance_url || "-"}</td>
                  <td className="px-4 py-3">
                    <span className="text-xs font-medium text-indigo-600">{c.table_count != null ? `${c.table_count}` : "?"}</span>
                  </td>
                  <td className="px-4 py-3"><StatusPill status={c.status} /></td>
                  <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{relativeTime(c.last_tested_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1.5">
                      <button onClick={() => toggleFavorite(c)} title="Favorita" className="px-2 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50">
                        <Star className={`w-3 h-3 ${c.is_favorite ? "fill-amber-400 text-amber-400" : ""}`} />
                      </button>
                      <button onClick={() => testConnection(c.id)} disabled={testing === c.id} className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                        {testing === c.id ? <Spinner /> : <RefreshCw className="w-3 h-3" />} Probar
                      </button>
                      <button onClick={() => { setEditing(c); setShowForm(true); }} className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">Editar</button>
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

      {!loading && connections.length > 0 && totalPages > 1 && (
        <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm">
          <span className="text-slate-500">{total} conexiones</span>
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

      {grouped && (
        <div className="text-xs text-slate-500 -mt-2">
          {Object.entries(grouped).map(([t, items]) => (
            <span key={t} className="mr-4"><span className="font-medium">{connectorLabel(t)}</span>: {items.length}</span>
          ))}
        </div>
      )}

      {showForm && (
        <ConnectionForm
          editing={editing}
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); load(); }}
        />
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

      {showAudit && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-[60] p-4" onClick={() => setShowAudit(false)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-lg font-semibold text-slate-900">Historial de conexiones</h3>
              <button onClick={() => setShowAudit(false)} className="text-slate-400 hover:text-slate-600">X</button>
            </div>
            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {auditLoading ? <Spinner /> : auditLogs.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">Sin eventos registrados</p>
              ) : auditLogs.map((ev: any) => (
                <div key={ev.id} className="flex items-start justify-between gap-3 border border-slate-100 rounded-lg px-3 py-2 text-sm">
                  <div>
                    <span className="inline-block text-xs uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">{ev.action}</span>
                    <p className="mt-1 text-xs text-slate-500">{ev.detail ? JSON.stringify(ev.detail) : "—"}</p>
                  </div>
                  <span className="text-xs text-slate-400 whitespace-nowrap">{new Date(ev.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ToastStack toasts={toasts} onClose={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
    </div>
  );
}

export default function ConnectionsPage() {
  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="bg-gradient-to-r from-indigo-600 to-violet-600 rounded-2xl px-6 py-5 text-white shadow-lg flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Cable className="w-6 h-6" /> Conexiones</h1>
          <p className="text-indigo-100 text-sm mt-1">Administra credenciales y servidores: PostgreSQL, SQL Server, MySQL, Supabase, Informix, REST, URL y Google Sheets</p>
        </div>
        <div className="flex items-center gap-2 text-xs bg-white/10 rounded-lg px-3 py-2">
          <span>Luego crea tus fuentes en</span>
          <a href="/dashboard/sources" className="flex items-center gap-1 font-semibold underline underline-offset-2"><Boxes className="w-3.5 h-3.5" /> Fuentes de Datos</a>
        </div>
      </div>

      <ConnectionsManager />
    </div>
  );
}
