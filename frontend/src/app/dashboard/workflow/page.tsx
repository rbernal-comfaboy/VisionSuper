"use client";

import React, { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Shield, ArrowRight, Lock, FileText, Plus, Pencil,
  Trash2, CheckCircle2, AlertCircle, Loader2, Save,
  X, Settings, Users, ToggleLeft, ToggleRight, PenTool,
} from "lucide-react";
import api from "@/lib/api";
import { UserManager, RoleManager } from "@/components/admin/UserRoleManagers";

const WORKFLOW_API = "/workflow-definitions";
const MODULES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "wizard", label: "Wizard" },
  { id: "reports", label: "Reportes" },
  { id: "ingestion", label: "Ingesta de Datos" },
  { id: "consolidation", label: "Consolidacion" },
  { id: "workflow", label: "Workflow" },
  { id: "admin-columns", label: "Admin Columnas" },
  { id: "settings", label: "Configuracion" },
  { id: "users", label: "Usuarios" },
  { id: "roles", label: "Roles" },
];

const CRUD_ACTIONS = ["crear", "leer", "actualizar", "eliminar"];

export default function WorkflowManagementPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"flujos" | "usuarios" | "roles">("flujos");

  useEffect(() => {
    const tab = searchParams.get("tab");
    if (tab === "usuarios") setActiveTab("usuarios");
    else if (tab === "roles") setActiveTab("roles");
    else setActiveTab("flujos");
  }, [searchParams]);

  const switchTab = (tab: "flujos" | "usuarios" | "roles") => {
    setActiveTab(tab);
    const params = tab === "flujos" ? "" : `?tab=${tab}`;
    router.replace(`/dashboard/workflow${params}`);
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Administracion</h1>
          <p className="text-slate-500 mt-1">Gestion de flujos, usuarios y roles</p>
        </div>
      </div>

      <div className="flex border-b border-slate-200">
        <TabButton active={activeTab === "flujos"} onClick={() => switchTab("flujos")}>
          <Settings className="w-4 h-4" /> Flujos de Trabajo
        </TabButton>
        <TabButton active={activeTab === "usuarios"} onClick={() => switchTab("usuarios")}>
          <Users className="w-4 h-4" /> Usuarios
        </TabButton>
        <TabButton active={activeTab === "roles"} onClick={() => switchTab("roles")}>
          <Shield className="w-4 h-4" /> Roles y Permisos
        </TabButton>
      </div>

      {activeTab === "flujos" && <WorkflowBuilder />}
      {activeTab === "usuarios" && <UserManager />}
      {activeTab === "roles" && <RoleManager />}
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
        active
          ? "border-indigo-600 text-indigo-600"
          : "border-transparent text-slate-500 hover:text-slate-700"
      }`}
    >
      {children}
    </button>
  );
}

// ==================== WORKFLOW BUILDER ====================

function WorkflowBuilder() {
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [error, setError] = useState("");

  const loadWorkflows = async () => {
    setLoading(true);
    try {
      const resp = await api.get(WORKFLOW_API);
      setWorkflows(resp.data.workflows || []);
    } catch { setWorkflows([]) }
    finally { setLoading(false) }
  };

  useEffect(() => { loadWorkflows() }, []);

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <p className="text-sm text-slate-500">{workflows.length} flujos configurados</p>
        <button
          onClick={() => { setEditing(null); setShowForm(true); setError(""); }}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700"
        >
          <Plus className="w-4 h-4" /> Nuevo Flujo
        </button>
      </div>

      {showForm && (
        <WorkflowForm
          editing={editing}
          onSave={async () => { setShowForm(false); await loadWorkflows(); }}
          onCancel={() => setShowForm(false)}
        />
      )}

      {loading ? (
        <div className="text-center py-8"><Loader2 className="w-5 h-5 animate-spin text-slate-400 mx-auto" /></div>
      ) : workflows.length === 0 ? (
        <div className="text-center py-8 text-slate-500">
          <Settings className="w-8 h-8 mx-auto mb-2 text-slate-300" />
          <p className="text-sm">No hay flujos definidos</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {workflows.map((wf) => (
            <WorkflowCard key={wf.id} workflow={wf} onEdit={(w) => { setEditing(w); setShowForm(true); }} onDelete={loadWorkflows} />
          ))}
        </div>
      )}
    </div>
  );
}

function WorkflowCard({ workflow, onEdit, onDelete }: { workflow: any; onEdit: (w: any) => void; onDelete: () => void }) {
  const config = workflow.steps_config || {};
  const steps = config.steps || [];
  const transitions = config.transitions || [];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">{workflow.name}</h3>
          {workflow.description && (
            <p className="text-sm text-slate-500 mt-0.5">{workflow.description}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${
            workflow.is_active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"
          }`}>
            {workflow.is_active ? "Activo" : "Inactivo"}
          </span>
          <button onClick={() => onEdit(workflow)} className="p-1.5 hover:bg-slate-100 rounded-lg">
            <Pencil className="w-4 h-4 text-slate-500" />
          </button>
          <button onClick={async () => { await api.delete(`${WORKFLOW_API}/${workflow.id}`); onDelete(); }} className="p-1.5 hover:bg-red-50 rounded-lg">
            <Trash2 className="w-4 h-4 text-red-500" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto pb-2">
        {steps.map((step: any, i: number) => (
          <React.Fragment key={step.id}>
            <div className="flex flex-col items-center min-w-[80px]">
              <div className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold relative"
                style={{ backgroundColor: step.color || "#64748b" }}>
                {i + 1}
                {step.requires_signing && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-amber-400 rounded-full flex items-center justify-center">
                    <PenTool className="w-2.5 h-2.5 text-white" />
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-slate-700 mt-1 text-center">{step.name}</p>
            </div>
            {i < steps.length - 1 && <ArrowRight className="w-4 h-4 text-slate-300 flex-shrink-0" />}
          </React.Fragment>
        ))}
      </div>

      {transitions.length > 0 && (
        <div className="mt-3 pt-3 border-t border-slate-100">
          <p className="text-xs text-slate-500 mb-2">Transiciones ({transitions.length}):</p>
          <div className="flex flex-wrap gap-2">
            {transitions.map((t: any, i: number) => (
              <span key={i} className="text-xs px-2 py-1 bg-slate-50 rounded-md border border-slate-200 flex items-center gap-1">
                {t.from || t.from_step} <ArrowRight className="w-3 h-3 inline text-indigo-500" /> {t.to}
                {t.action === "sign" && (
                  <span className="ml-1 px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded text-[10px] font-medium flex items-center gap-0.5">
                    <PenTool className="w-3 h-3" /> Firma
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function WorkflowForm({ editing, onSave, onCancel }: { editing: any; onSave: () => void; onCancel: () => void }) {
  const [name, setName] = useState(editing?.name || "");
  const [description, setDescription] = useState(editing?.description || "");
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);
  const config = editing?.steps_config || {};
  const [steps, setSteps] = useState<any[]>(config.steps || [
    { id: "borrador", name: "Borrador", order: 0, color: "#64748b", requires_signing: false, assigned_user_ids: [] },
    { id: "en_revision", name: "En Revision", order: 1, color: "#3b82f6", requires_signing: false, assigned_user_ids: [] },
    { id: "aprobado", name: "Aprobado", order: 2, color: "#6366f1", requires_signing: false, assigned_user_ids: [] },
    { id: "reportado", name: "Reportado", order: 3, color: "#10b981", requires_signing: false, assigned_user_ids: [] },
  ]);
  const [transitions, setTransitions] = useState<any[]>(config.transitions || []);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [users, setUsers] = useState<any[]>([]);

  useEffect(() => {
    api.get("/admin/users").then(r => setUsers(r.data.users || [])).catch(() => {});
  }, []);

  const addStep = () => {
    const palette = ["#64748b","#3b82f6","#6366f1","#10b981","#f59e0b","#ef4444","#06b6d4","#8b5cf6"];
    const idx = steps.length;
    const newStep = { id: `step_${idx}`, name: `Paso ${idx + 1}`, order: idx, color: palette[idx % palette.length], requires_signing: false, assigned_user_ids: [] };
    setSteps([...steps, newStep]);
    setSelectedIdx(idx);
  };

  const removeStep = (idx: number) => {
    const removedId = steps[idx].id;
    setSteps(steps.filter((_, i) => i !== idx));
    setTransitions(transitions.filter(t => (t.from || t.from_step) !== removedId && t.to !== removedId));
    setSelectedIdx(null);
  };

  const updateStep = (idx: number, field: string, value: any) => {
    const updated = [...steps];
    updated[idx] = { ...updated[idx], [field]: value };
    if (field === "name") updated[idx].id = value.toLowerCase().replace(/[\s-]+/g, "_");
    setSteps(updated);
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= steps.length) return;
    const arr = [...steps];
    [arr[idx], arr[newIdx]] = [arr[newIdx], arr[idx]];
    arr[idx].order = idx;
    arr[newIdx].order = newIdx;
    setSteps(arr);
    setSelectedIdx(newIdx);
  };

  const handleDragStart = (i: number) => { setDragIdx(i); };
  const handleDragOver = (e: React.DragEvent, i: number) => {
    e.preventDefault();
    if (dragIdx === null || dragIdx === i) return;
    const arr = [...steps];
    [arr[dragIdx], arr[i]] = [arr[i], arr[dragIdx]];
    arr[dragIdx].order = dragIdx;
    arr[i].order = i;
    setSteps(arr);
    setDragIdx(i);
  };
  const handleDragEnd = () => { setDragIdx(null); };

  const addTransitionFrom = (fromId: string) => {
    const targets = steps.filter(s => s.id !== fromId);
    if (!targets.length) return;
    setTransitions([...transitions, { from: fromId, to: targets[0].id, allowed_roles: [], action: undefined }]);
  };

  const removeTransition = (idx: number) => {
    setTransitions(transitions.filter((_, i) => i !== idx));
  };

  const updateTransition = (idx: number, field: string, value: any) => {
    const updated = [...transitions];
    updated[idx] = { ...updated[idx], [field]: value };
    setTransitions(updated);
  };

  const handleSave = async () => {
    if (!name.trim()) { setError("El nombre es requerido"); return; }
    if (steps.length < 2) { setError("Debe haber al menos 2 pasos"); return; }
    setSaving(true);
    setError("");
    try {
      const payload = { name, description, steps, transitions, is_active: isActive };
      if (editing) {
        await api.put(`${WORKFLOW_API}/${editing.id}`, payload);
      } else {
        await api.post(WORKFLOW_API, payload);
      }
      onSave();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  const selectedStep = selectedIdx !== null ? steps[selectedIdx] : null;
  const selectedTransitions = selectedStep
    ? transitions.filter(t => (t.from || t.from_step) === selectedStep.id).map((t, i) => ({ ...t, origIdx: transitions.indexOf(t) }))
    : [];

  return (
    <div className="bg-white rounded-xl border border-indigo-200 shadow-sm">
      {error && (
        <div className="m-5 mb-0 flex items-center gap-2 bg-red-50 border border-red-200 p-3 rounded-lg">
          <AlertCircle className="w-4 h-4 text-red-600" />
          <span className="text-sm text-red-700">{error}</span>
        </div>
      )}

      <div className="p-5 pb-3 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-4 flex-1">
          <input value={name} onChange={(e) => setName(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-lg font-semibold w-64" placeholder="Nombre del flujo" />
          <input value={description} onChange={(e) => setDescription(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm flex-1" placeholder="Descripcion (opcional)" />
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-600">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600" /> Activo
          </label>
          <button onClick={onCancel} className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm hover:bg-slate-50">Cancelar</button>
          <button onClick={handleSave} disabled={saving}
            className="flex items-center gap-2 px-4 py-1.5 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {editing ? "Actualizar" : "Crear"}
          </button>
        </div>
      </div>

      <div className="flex" style={{ minHeight: "420px" }}>
        {/* === CANVAS === */}
        <div className="flex-1 p-6 overflow-x-auto bg-[#f8fafc]">
          <div className="flex items-start gap-0 min-w-max">
            {steps.map((step, i) => (
              <React.Fragment key={step.id}>
                <div className="flex flex-col items-center mx-1">
                  <div
                    onClick={() => setSelectedIdx(i)}
                    draggable
                    onDragStart={() => handleDragStart(i)}
                    onDragOver={(e) => handleDragOver(e, i)}
                    onDragEnd={handleDragEnd}
                    className={`relative cursor-grab active:cursor-grabbing rounded-xl border-2 p-3 transition-all hover:shadow-md whitespace-nowrap ${
                      dragIdx === i ? "opacity-50" : ""
                    } ${
                      selectedIdx === i ? "border-indigo-500 shadow-lg bg-white" : "border-transparent bg-white shadow-sm"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xs font-bold"
                        style={{ backgroundColor: step.color }}>
                        {i + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-800">{step.name}</p>
                      </div>
                      <button onClick={(e) => { e.stopPropagation(); removeStep(i); }}
                        className="p-0.5 hover:bg-red-50 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                        style={{ opacity: steps.length > 2 ? undefined : 0 }}>
                        <X className="w-3 h-3 text-red-400" />
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {step.requires_signing && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded text-[10px] font-medium">
                          <PenTool className="w-2.5 h-2.5" /> Firma
                        </span>
                      )}
                      {step.assigned_user_ids?.[0] && (() => {
                        const u = users.find((u: any) => u.id === step.assigned_user_ids[0]);
                        return u ? (
                          <span className="inline-flex items-center px-1.5 py-0.5 bg-indigo-100 text-indigo-700 rounded text-[10px] font-medium truncate max-w-24">
                            {u.full_name}
                          </span>
                        ) : null;
                      })()}
                    </div>
                    {/* Transition count badge */}
                    {(() => {
                      const outCount = transitions.filter(t => (t.from || t.from_step) === step.id).length;
                      return outCount > 0 ? (
                        <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 bg-slate-100 rounded-full text-[9px] text-slate-500 font-medium whitespace-nowrap">
                          {outCount} salida{outCount > 1 ? "s" : ""}
                        </div>
                      ) : null;
                    })()}
                  </div>
                  {/* Arrow to next node visual */}
                </div>
                {i < steps.length - 1 && (
                  <div className="flex items-center mx-0 mt-4">
                    <svg width="48" height="36" className="overflow-visible">
                      <line x1="0" y1="18" x2="44" y2="18" stroke="#cbd5e1" strokeWidth="2" strokeDasharray="4,3" />
                      <polygon points="44,14 48,18 44,22" fill="#94a3b8" />
                    </svg>
                  </div>
                )}
              </React.Fragment>
            ))}

            <div className="flex items-center ml-2 mt-4">
              <button onClick={addStep}
                className="min-w-[120px] h-24 border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center gap-1 text-slate-400 hover:border-indigo-400 hover:text-indigo-500 transition-colors">
                <Plus className="w-5 h-5" />
                <span className="text-xs font-medium">Agregar Paso</span>
              </button>
            </div>
          </div>
        </div>

        {/* === CONFIG PANEL === */}
        <div className="w-80 border-l border-slate-200 p-5 overflow-y-auto bg-white" style={{ maxHeight: "500px" }}>
          {selectedStep ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-800">
                  <span className="w-5 h-5 inline-flex items-center justify-center rounded text-white text-xs font-bold mr-2"
                    style={{ backgroundColor: selectedStep.color }}>{selectedIdx! + 1}</span>
                  Configurar Paso
                </h4>
                <div className="flex gap-1">
                  <button onClick={() => moveStep(selectedIdx!, -1)} disabled={selectedIdx === 0}
                    className="p-1 hover:bg-slate-100 rounded disabled:opacity-30">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                  </button>
                  <button onClick={() => moveStep(selectedIdx!, 1)} disabled={selectedIdx === steps.length - 1}
                    className="p-1 hover:bg-slate-100 rounded disabled:opacity-30">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Nombre</label>
                <input value={selectedStep.name} onChange={(e) => updateStep(selectedIdx!, "name", e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Color</label>
                <div className="flex gap-1.5 flex-wrap">
                  {["#64748b","#3b82f6","#6366f1","#10b981","#f59e0b","#ef4444","#06b6d4","#8b5cf6"].map(c => (
                    <button key={c} onClick={() => updateStep(selectedIdx!, "color", c)}
                      className={`w-7 h-7 rounded-lg border-2 transition-all ${selectedStep.color === c ? "border-indigo-500 scale-110" : "border-transparent"}`}
                      style={{ backgroundColor: c }} />
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-sm">
                <input type="checkbox" checked={!!selectedStep.requires_signing}
                  onChange={(e) => updateStep(selectedIdx!, "requires_signing", e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-amber-500" />
                <PenTool className="w-3.5 h-3.5 text-amber-500" />
                <span className="text-slate-700">Requiere Firma Digital</span>
              </label>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Responsable</label>
                <select value={selectedStep.assigned_user_ids?.[0] || ""}
                  onChange={(e) => updateStep(selectedIdx!, "assigned_user_ids", e.target.value ? [e.target.value] : [])}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm">
                  <option value="">Cualquier usuario del rol</option>
                  {users.map((u: any) => <option key={u.id} value={u.id}>{u.full_name} ({u.email})</option>)}
                </select>
              </div>

              <hr className="border-slate-200" />

              <div>
                <div className="flex items-center justify-between mb-2">
                  <h5 className="text-xs font-semibold text-slate-700">Transiciones de salida</h5>
                  <button onClick={() => addTransitionFrom(selectedStep.id)}
                    className="text-xs px-2 py-1 bg-indigo-50 text-indigo-700 rounded font-medium hover:bg-indigo-100">
                    + Agregar
                  </button>
                </div>
                {selectedTransitions.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">Sin transiciones de salida</p>
                ) : (
                  <div className="space-y-2">
                    {selectedTransitions.map((t) => {
                      const toStep = steps.find(s => s.id === t.to);
                      return (
                        <div key={t.origIdx} className="p-2 bg-slate-50 rounded-lg border border-slate-200 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1 text-xs font-medium text-slate-700">
                              <ArrowRight className="w-3 h-3 text-indigo-500" />
                              <span>{toStep?.name || t.to}</span>
                              {t.action === "sign" && (
                                <span className="px-1 py-0.5 bg-amber-100 text-amber-700 rounded text-[9px] font-medium">Firma</span>
                              )}
                            </div>
                            <button onClick={() => removeTransition(t.origIdx)} className="p-0.5 hover:bg-red-50 rounded">
                              <X className="w-3 h-3 text-red-400" />
                            </button>
                          </div>
                          <div className="flex gap-1.5">
                            <select value={t.to} onChange={(e) => updateTransition(t.origIdx, "to", e.target.value)}
                              className="flex-1 px-2 py-1 border border-slate-300 rounded text-xs">
                              {steps.filter(s => s.id !== selectedStep.id).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                            <select value={t.action || ""} onChange={(e) => updateTransition(t.origIdx, "action", e.target.value || undefined)}
                              className="px-2 py-1 border border-slate-300 rounded text-xs">
                              <option value="">Normal</option>
                              <option value="sign">Firma</option>
                            </select>
                          </div>
                          <input value={t.allowed_roles?.join(", ") || ""}
                            onChange={(e) => updateTransition(t.origIdx, "allowed_roles", e.target.value.split(",").map((r: string) => r.trim()).filter(Boolean))}
                            className="w-full px-2 py-1 border border-slate-300 rounded text-xs" placeholder="Roles: ADMIN, OPERADOR_AREA" />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-2">
              <Settings className="w-8 h-8" />
              <p className="text-sm font-medium">Selecciona un paso</p>
              <p className="text-xs text-center">Haz clic en un paso del canvas para configurar su nombre, color, firma, responsable y transiciones de salida</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
