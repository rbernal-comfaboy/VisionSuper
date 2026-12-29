"use client";

import React, { useEffect, useRef, useState } from "react";
import { FileText, Plus, Pencil, Trash2, X, ChevronDown, ChevronRight } from "lucide-react";
import { templateReportsAPI, workflowDefinitionsAPI, regulatorySpecAPI } from "@/lib/api";
import { DataSourcesPanel } from "@/components/report-sources/DataSourcesPanel";
import { Field, inputCls, Spinner, ErrorBanner, ConfirmDialog, ToastStack, type Toast } from "@/components/connector-ui";

const PERIODICITIES = ["mensual", "trimestral", "semestral", "anual"];

function TemplateForm({
  editing,
  workflows,
  structures,
  onClose,
  onSaved,
}: {
  editing: any | null;
  workflows: any[];
  structures: any[];
  onClose: () => void;
  onSaved: (kind: "ok" | "err", text: string) => void;
}) {
  const [code, setCode] = useState(editing?.code || "");
  const [name, setName] = useState(editing?.name || "");
  const [description, setDescription] = useState(editing?.description || "");
  const [periodicity, setPeriodicity] = useState(editing?.periodicity || "mensual");
  const [workflowId, setWorkflowId] = useState(editing?.workflow_id || "");
  const [regulatoryCode, setRegulatoryCode] = useState(editing?.regulatory_report_code || "");
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    if (!code.trim() || !name.trim()) {
      setError("Codigo y nombre son obligatorios");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (editing) {
        await templateReportsAPI.update(editing.id, {
          name,
          description: description || null,
          periodicity,
          workflow_id: workflowId || null,
          regulatory_report_code: regulatoryCode || null,
          is_active: isActive,
        });
        onSaved("ok", `Plantilla '${code}' actualizada`);
      } else {
        await templateReportsAPI.create({
          code,
          name,
          description: description || null,
          periodicity,
          workflow_id: workflowId || null,
          regulatory_report_code: regulatoryCode || null,
          is_active: isActive,
        });
        onSaved("ok", `Plantilla '${code}' creada`);
      }
      onClose();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error guardando la plantilla");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-lg w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">{editing ? "Editar plantilla" : "Nueva plantilla de reporte"}</h2>
          <button onClick={onClose}><X className="w-4 h-4 text-slate-400" /></button>
        </div>
        <div className="p-4 space-y-3">
          <ErrorBanner error={error} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Codigo">
              <input className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} disabled={!!editing} placeholder="2-001A o CE_2025_00008" />
            </Field>
            <Field label="Periodicidad">
              <select className={inputCls} value={periodicity} onChange={(e) => setPeriodicity(e.target.value)}>
                {PERIODICITIES.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Nombre">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Empresas y Aportantes" />
          </Field>
          <Field label="Descripcion (opcional)">
            <textarea className={inputCls} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <Field label="Estructura regulatoria asociada (opcional)">
            <select className={inputCls} value={regulatoryCode} onChange={(e) => setRegulatoryCode(e.target.value)}>
              <option value="">Ninguna (reporte libre)</option>
              {structures.map((s) => (
                <option key={s.code} value={s.code}>{s.code} - {s.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Workflow de aprobacion (opcional)">
            <select className={inputCls} value={workflowId} onChange={(e) => setWorkflowId(e.target.value)}>
              <option value="">Sin workflow personalizado (usa el flujo por defecto)</option>
              {workflows.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Activa
          </label>
        </div>
        <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Spinner />} Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ReportTemplatesPage() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [structures, setStructures] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [toDelete, setToDelete] = useState<any | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  const refresh = async () => {
    setLoading(true);
    try {
      const [tplRes, wfRes, structRes] = await Promise.all([
        templateReportsAPI.list(),
        workflowDefinitionsAPI.list().catch(() => ({ data: { workflows: [] } })),
        regulatorySpecAPI.listStructures().catch(() => ({ data: [] })),
      ]);
      setTemplates(tplRes.data || []);
      setWorkflows(wfRes.data?.workflows || []);
      setStructures(structRes.data || []);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error cargando plantillas");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const handleDelete = async () => {
    if (!toDelete) return;
    try {
      await templateReportsAPI.delete(toDelete.id);
      pushToast("ok", `Plantilla '${toDelete.code}' eliminada`);
      setToDelete(null);
      refresh();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error eliminando la plantilla");
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6">
      <ToastStack toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Plantillas de Reporte</h1>
          <p className="text-slate-500 mt-1">
            Registra aqui los reportes (codigo, periodicidad, workflow de aprobacion) antes de diligenciarlos
            desde el Wizard o de consolidarlos en Ingesta Multi-Fuente.
          </p>
        </div>
        <button
          onClick={() => { setEditing(null); setShowForm(true); }}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700"
        >
          <Plus className="w-4 h-4" /> Nueva plantilla
        </button>
      </div>

      <ErrorBanner error={error} onRetry={refresh} />

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-8 flex justify-center"><Spinner /></div>
        ) : templates.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-10">
            No hay plantillas registradas todavia. Crea la primera con "Nueva plantilla".
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-2">Codigo</th>
                <th className="text-left px-4 py-2">Nombre</th>
                <th className="text-left px-4 py-2">Periodicidad</th>
                <th className="text-left px-4 py-2">Estructura</th>
                <th className="text-left px-4 py-2">Workflow</th>
                <th className="text-left px-4 py-2">Estado</th>
                <th className="text-right px-4 py-2">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {templates.map((t) => (
                <React.Fragment key={t.id}>
                  <tr className="border-t border-slate-100">
                    <td className="px-4 py-2 font-medium text-slate-700">
                      <button
                        onClick={() => setExpanded(expanded === t.code ? null : t.code)}
                        className="flex items-center gap-2 hover:text-indigo-600"
                      >
                        {expanded === t.code ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                        <FileText className="w-4 h-4 text-slate-400" /> {t.code}
                      </button>
                    </td>
                    <td className="px-4 py-2 text-slate-600">{t.name}</td>
                    <td className="px-4 py-2 text-slate-500">{t.periodicity}</td>
                    <td className="px-4 py-2 text-slate-500">{t.regulatory_report_code || "-"}</td>
                    <td className="px-4 py-2 text-slate-500">{t.workflow_name || "por defecto"}</td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${t.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                        {t.is_active ? "Activa" : "Inactiva"}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button onClick={() => { setEditing(t); setShowForm(true); }} className="text-slate-400 hover:text-indigo-600 mr-2">
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => setToDelete(t)} className="text-slate-400 hover:text-red-600">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                  {expanded === t.code && (
                    <tr>
                      <td colSpan={7} className="p-0">
                        <DataSourcesPanel reportCode={t.code} pushToast={pushToast} />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showForm && (
        <TemplateForm
          editing={editing}
          workflows={workflows}
          structures={structures}
          onClose={() => setShowForm(false)}
          onSaved={(kind, text) => { pushToast(kind, text); refresh(); }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Eliminar plantilla"
          message={`Se eliminara la plantilla '${toDelete.code}'. Los reportes ya generados con ella no se veran afectados.`}
          onCancel={() => setToDelete(null)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}
