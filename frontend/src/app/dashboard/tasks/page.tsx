"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Inbox, AlertCircle, CheckCircle2, Loader2, Send,
  ArrowRight, Eye, FileText, X, PenTool, Shield,
} from "lucide-react";
import api from "@/lib/api";

// `api` (lib/api.ts) ya tiene baseURL=".../api/v1" -- esta constante duplicaba el prefijo
// ("/api/v1/api/v1/tasks", 404 siempre). Por eso la Bandeja aparecia vacia incluso despues de
// corregir el backend (#9): el frontend nunca habia logrado llegar al endpoint real.
const TASKS_API = "/tasks";

const STATE_LABELS: Record<string, string> = {
  BORRADOR: "Borrador",
  EN_REVISION: "En Revision",
  APROBADO_LIDER: "Aprobado Lider",
  DEVUELTO: "Devuelto",
  FIRMADO_DIRECTOR: "Firmado Director",
  REPORTADO: "Reportado",
};

const ACTION_TYPES: Record<string, { label: string; color: string }> = {
  sign: { label: "Firmar", color: "bg-amber-100 text-amber-700" },
  approve: { label: "Aprobar", color: "bg-emerald-100 text-emerald-700" },
};

export default function TasksPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [observations, setObservations] = useState("");
  const [tab, setTab] = useState<"mine" | "role" | "all">("all");

  const loadTasks = async () => {
    setLoading(true);
    try {
      const resp = await api.get(TASKS_API);
      setTasks(resp.data.tasks || []);
    } catch { setTasks([]); }
    finally { setLoading(false); }
  };

  useEffect(() => { loadTasks(); }, []);

  const handleAction = async (reportId: string, targetState: string, actionType?: string) => {
    if (actionType === "sign") {
      router.push(`/dashboard/reports/${reportId}`);
      return;
    }
    setActionLoading(reportId);
    setError("");
    setSuccess("");
    try {
      if (targetState === "DEVUELTO" && !observations.trim()) {
        setError("Para devolver un reporte debe indicar el motivo en las observaciones.");
        setActionLoading(null);
        return;
      }
      await api.post(`${TASKS_API}/${reportId}/transition`, null, {
        params: { target_state: targetState, observations },
      });
      setSuccess(`Reporte movido a ${STATE_LABELS[targetState] || targetState}`);
      setSelectedTask(null);
      setObservations("");
      await loadTasks();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error al ejecutar accion");
    } finally {
      setActionLoading(null);
    }
  };

  if (loading) return (
    <div className="p-8 max-w-7xl mx-auto flex items-center justify-center h-64">
      <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
    </div>
  );

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Bandeja de Tareas</h1>
          <p className="text-slate-500 mt-1">{tasks.length} tareas pendientes</p>
        </div>
        <button onClick={loadTasks} className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm hover:bg-slate-50">
          <Loader2 className="w-4 h-4" /> Recargar
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 p-3 rounded-lg text-sm text-red-700">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 p-3 rounded-lg text-sm text-emerald-700">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0" /> {success}
        </div>
      )}

      {/* Pestanas Eje 3 #17: antes la Bandeja era una lista plana y cada aprobador tenia que
          adivinar cuales le correspondian a el (asignado) vs. a su rol en general. */}
      <div className="flex gap-1 border-b border-slate-200">
        {([
          ["all", "Todas", tasks.length],
          ["mine", "Asignadas a mi", tasks.filter((t) => t.is_mine).length],
          ["role", "Disponibles para mi rol", tasks.filter((t) => !t.is_mine).length],
        ] as const).map(([key, label, count]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
              tab === key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            {label} <span className="text-xs text-slate-400">({count})</span>
          </button>
        ))}
      </div>

      {(() => {
        const visibleTasks = tasks.filter((t) => tab === "all" || (tab === "mine" ? t.is_mine : !t.is_mine));
        if (visibleTasks.length === 0) {
          return (
            <div className="text-center py-16 bg-white rounded-xl border border-slate-200">
              <Inbox className="w-12 h-12 mx-auto text-slate-300 mb-3" />
              <p className="text-slate-500 font-medium">No hay tareas pendientes en esta vista</p>
              <p className="text-slate-400 text-sm mt-1">Todos los reportes estan al dia</p>
            </div>
          );
        }
        return (
        <div className="space-y-3">
          {visibleTasks.map((task) => (
            <div key={task.report_id} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <FileText className="w-4 h-4 text-slate-400" />
                    <span className="font-semibold text-slate-900">{task.template_code}</span>
                    {task.template_name && <span className="text-sm text-slate-500">- {task.template_name}</span>}
                  </div>
                  <div className="flex items-center gap-3 text-sm text-slate-500">
                    <span>Periodo: {task.period}</span>
                    <span>Estado: <span className="font-medium text-slate-700">{STATE_LABELS[task.status] || task.status}</span></span>
                    {task.created_by && <span>Creado por: {task.created_by}</span>}
                    {task.assigned_to_name && (
                      <span className={task.is_mine ? "font-medium text-indigo-700" : ""}>
                        Asignado a: {task.is_mine ? "mi" : task.assigned_to_name}
                      </span>
                    )}
                  </div>
                  {task.signing_method && (
                    <div className="mt-2 flex items-center gap-2">
                      <PenTool className="w-3.5 h-3.5 text-amber-600" />
                      <span className="text-xs text-slate-500">
                        Firma: {task.signing_method === "firma_local" ? "Local" : task.signing_method === "firma_nube_gse" ? "GSE Nube" : task.signing_method}
                        {task.signing_status === "signed" ? " (Completada)" : task.signing_status === "pending" ? " (Pendiente)" : ""}
                      </span>
                    </div>
                  )}
                </div>
                <button onClick={() => setSelectedTask(selectedTask?.report_id === task.report_id ? null : task)}
                  className="p-1.5 hover:bg-slate-100 rounded-lg">
                  <Eye className="w-4 h-4 text-slate-400" />
                </button>
              </div>

              {selectedTask?.report_id === task.report_id && (
                <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {task.available_actions?.map((action: any, i: number) => {
                      const actionInfo = ACTION_TYPES[action.action_type] || { label: action.label || action.target_state, color: "bg-indigo-100 text-indigo-700" };
                      const isSignAction = action.action_type === "sign";
                      return (
                        <button key={i} onClick={() => handleAction(task.report_id, action.target_state, action.action_type)}
                          disabled={actionLoading === task.report_id}
                          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium ${
                            isSignAction
                              ? "bg-amber-500 text-white hover:bg-amber-600"
                              : "bg-indigo-600 text-white hover:bg-indigo-700"
                          } disabled:opacity-50`}
                        >
                          {actionLoading === task.report_id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : isSignAction ? (
                            <PenTool className="w-4 h-4" />
                          ) : (
                            <ArrowRight className="w-4 h-4" />
                          )}
                          {actionInfo.label}
                        </button>
                      );
                    })}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Observaciones
                      {task.available_actions?.some((a: any) => a.target_state === "DEVUELTO") && (
                        <span className="ml-1 text-amber-600 font-normal">(obligatorio si devuelve el reporte)</span>
                      )}
                    </label>
                    <textarea value={observations} onChange={(e) => setObservations(e.target.value)}
                      rows={2} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                      placeholder="Notas opcionales..." />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        );
      })()}
    </div>
  );
}
