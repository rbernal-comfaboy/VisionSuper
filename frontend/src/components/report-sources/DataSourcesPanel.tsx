"use client";

import React, { useEffect, useState } from "react";
import { Plus, Pencil, Trash2, X, Database } from "lucide-react";
import Link from "next/link";
import { multiSourceAPI, dataSourcesAPI } from "@/lib/api";
import { Field, inputCls, Spinner, ErrorBanner, ConfirmDialog, ConnectorLogo, connectorLabel } from "@/components/connector-ui";

function DataSourceForm({
  reportCode,
  catalog,
  linkedIds,
  editing,
  onClose,
  onSaved,
}: {
  reportCode: string;
  catalog: any[];
  linkedIds: string[];
  editing: any | null;
  onClose: () => void;
  onSaved: (kind: "ok" | "err", text: string) => void;
}) {
  const [dataSourceId, setDataSourceId] = useState(editing?.data_source_id || "");
  const [label, setLabel] = useState(editing?.label || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const options = catalog.filter((c) => c.id === editing?.data_source_id || !linkedIds.includes(c.id));
  const chosen = catalog.find((c) => c.id === dataSourceId);

  const handleSave = async () => {
    if (!dataSourceId) {
      setError("Selecciona una fuente de datos");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (editing) {
        await multiSourceAPI.updateDataSource(editing.id, { data_source_id: dataSourceId, label: label || chosen?.name });
      } else {
        await multiSourceAPI.createDataSource({ report_code: reportCode, data_source_id: dataSourceId, label: label || undefined });
      }
      onSaved("ok", `Fuente '${label || chosen?.name}' vinculada a ${reportCode}`);
      onClose();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error vinculando la fuente");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-lg w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">{editing ? "Cambiar fuente de datos" : `Agregar fuente de datos a ${reportCode}`}</h2>
          <button onClick={onClose}><X className="w-4 h-4 text-slate-400" /></button>
        </div>
        <div className="p-4 space-y-3">
          <ErrorBanner error={error} />
          {catalog.length === 0 ? (
            <p className="text-sm text-slate-600">
              Aún no hay fuentes de datos. Créalas primero en{" "}
              <Link href="/dashboard/fuentes-datos" className="text-indigo-600 underline">Fuentes de datos</Link>.
            </p>
          ) : (
            <>
              <p className="text-xs font-medium text-slate-600">Selecciona la fuente de datos</p>
              <div className="grid grid-cols-1 gap-2 max-h-64 overflow-y-auto pr-1">
                {options.length === 0 && <p className="text-xs text-slate-400">Todas las fuentes ya están vinculadas a este reporte.</p>}
                {options.map((c) => (
                  <button key={c.id} onClick={() => setDataSourceId(c.id)}
                    className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition ${dataSourceId === c.id ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200" : "border-slate-200 hover:border-slate-300"}`}>
                    <ConnectorLogo type={c.connector_type} size="md" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-slate-800 truncate">{c.name}</span>
                      <span className="block text-[11px] text-slate-500 truncate">{c.connection_name} · {connectorLabel(c.connector_type)} · {(c.fields || []).length} campos</span>
                    </span>
                  </button>
                ))}
              </div>
              {chosen && (
                <div className="text-xs text-slate-500 space-y-1">
                  {chosen.query_sql && <pre className="bg-slate-50 border border-slate-200 rounded p-2 whitespace-pre-wrap font-mono text-[11px] max-h-32 overflow-auto">{chosen.query_sql}</pre>}
                  <p>{(chosen.fields || []).length} campo(s) detectados · usada también en: {chosen.reports.filter((r: string) => r !== reportCode).join(", ") || "ningún otro reporte"}</p>
                </div>
              )}
              <Field label="Etiqueta en este reporte (opcional)">
                <input className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)} placeholder={chosen?.name || ""} />
              </Field>
              <Link href="/dashboard/fuentes-datos" className="text-xs text-indigo-600 underline">Crear una fuente de datos nueva</Link>
            </>
          )}
        </div>
        <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !dataSourceId}
            className="px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Spinner />} Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

export function DataSourcesPanel({ reportCode, pushToast }: { reportCode: string; pushToast: (k: "ok" | "err", t: string) => void }) {
  const [sources, setSources] = useState<any[]>([]);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [toDelete, setToDelete] = useState<any | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const [srcRes, connRes] = await Promise.all([
        multiSourceAPI.listDataSources(reportCode),
        dataSourcesAPI.list().catch(() => ({ data: [] })),
      ]);
      setSources(srcRes.data?.items || []);
      setCatalog(connRes.data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { refresh(); }, [reportCode]);

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await multiSourceAPI.deleteDataSource(toDelete.id);
      pushToast("ok", "Fuente de datos eliminada");
      setToDelete(null);
      refresh();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error eliminando la fuente");
    }
  };

  return (
    <div className="bg-slate-50 border-t border-slate-200 p-4 space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-slate-600 uppercase">
          Fuentes de datos del reporte -- se ejecutan solas al elegir el periodo en el Wizard
        </p>
        <button
          onClick={() => { setEditing(null); setShowForm(true); }}
          className="flex items-center gap-1.5 px-2.5 py-1 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700"
        >
          <Plus className="w-3.5 h-3.5" /> Agregar fuente
        </button>
      </div>
      {loading ? (
        <Spinner />
      ) : sources.length === 0 ? (
        <p className="text-xs text-slate-400">Sin fuentes configuradas. La carga seguira siendo 100% manual en el Wizard.</p>
      ) : (
        <div className="space-y-2">
          {sources.map((s) => (
            <div key={s.id} className="flex items-center justify-between bg-white rounded-lg border border-slate-200 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                {s.connector_type ? <ConnectorLogo type={s.connector_type} size="sm" /> : <Database className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                <span className="font-medium text-slate-700">{s.data_source_name || s.label}</span>
                {s.data_source_name && s.label !== s.data_source_name && <span className="text-slate-500">"{s.label}"</span>}
                <span className="text-slate-400">({s.connection_name || "sin conexión"})</span>
                {!s.data_source_id && <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700">consulta propia: muévala a Fuentes de datos</span>}
                <span className={`px-1.5 py-0.5 rounded-full ${s.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                  {s.is_active ? "activa" : "inactiva"}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button onClick={() => { setEditing(s); setShowForm(true); }} className="text-slate-400 hover:text-indigo-600">
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => setToDelete(s)} className="text-slate-400 hover:text-red-600">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {showForm && (
        <DataSourceForm
          reportCode={reportCode}
          catalog={catalog}
          linkedIds={sources.map((x) => x.data_source_id).filter(Boolean)}
          editing={editing}
          onClose={() => setShowForm(false)}
          onSaved={(k, t) => { pushToast(k, t); refresh(); }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Quitar fuente del reporte"
          message={`Se desvinculará '${toDelete.label}' de este reporte. La fuente sigue en el catálogo y no se borran datos ya cargados.`}
          onCancel={() => setToDelete(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}

