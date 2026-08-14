"use client";

import React, { useEffect, useState } from "react";
import {
  History, Clock, User, FileText, ShieldCheck,
  Send, CheckCircle2, XCircle, RefreshCw, Lock, Unlock,
  Loader2, AlertCircle,
} from "lucide-react";
import { reportHistoryAPI } from "@/lib/api";

const ACTION_ICONS: Record<string, React.ReactNode> = {
  CREAR: <FileText className="w-4 h-4" />,
  GENERAR_XML: <FileText className="w-4 h-4 text-indigo-600" />,
  FIRMAR: <ShieldCheck className="w-4 h-4 text-emerald-600" />,
  FIRMA_LOCAL: <ShieldCheck className="w-4 h-4 text-emerald-600" />,
  FIRMA_CLOUD: <ShieldCheck className="w-4 h-4 text-blue-600" />,
  ENVIAR_REVISION: <Send className="w-4 h-4 text-indigo-600" />,
  APROBAR: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
  DEVOLVER: <XCircle className="w-4 h-4 text-red-600" />,
  REPORTAR: <Lock className="w-4 h-4 text-slate-600" />,
  REVALIDAR: <RefreshCw className="w-4 h-4 text-amber-600" />,
  DESBLOQUEAR: <Unlock className="w-4 h-4 text-orange-600" />,
};

const ACTION_LABELS: Record<string, string> = {
  CREAR: "Reporte creado",
  GENERAR_XML: "XML generado",
  FIRMAR: "Documento firmado",
  FIRMA_LOCAL: "Firma local registrada",
  FIRMA_CLOUD: "Firma GSE en la nube",
  ENVIAR_REVISION: "Enviado a revision",
  APROBAR: "Aprobado",
  DEVOLVER: "Devuelto para ajustes",
  REPORTAR: "Reportado a Supersubsidio",
  REVALIDAR: "Revalidacion ejecutada",
  DESBLOQUEAR: "Reporte desbloqueado por admin",
};

interface AuditLogProps {
  reportId: string;
}

export default function AuditLog({ reportId }: AuditLogProps) {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadLogs();
  }, [reportId]);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const resp = await reportHistoryAPI.getAuditLogs(reportId);
      setLogs(resp.data.audit_logs || []);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="text-center py-8 text-slate-500">
        <History className="w-8 h-8 mx-auto mb-2 text-slate-300" />
        <p className="text-sm">No hay eventos registrados</p>
      </div>
    );
  }

  return (
    <div className="space-y-0">
      {logs.map((log, i) => (
        <div key={log.id || i} className="flex gap-4 pb-5 last:pb-0 relative">
          <div className="flex flex-col items-center">
            <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center ring-2 ring-white z-10">
              {ACTION_ICONS[log.action] || <Clock className="w-4 h-4 text-slate-400" />}
            </div>
            {i < logs.length - 1 && (
              <div className="w-px h-full bg-slate-200 absolute top-8" />
            )}
          </div>
          <div className="flex-1 min-w-0 pt-1">
            <p className="text-sm font-medium text-slate-900">
              {ACTION_LABELS[log.action] || log.action}
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
              {log.user_name && (
                <span className="flex items-center gap-1">
                  <User className="w-3 h-3" /> {log.user_name}
                </span>
              )}
              {log.created_at && (
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(log.created_at).toLocaleString("es-CO")}
                </span>
              )}
            </div>
            {log.previous_status && log.new_status && (
              <div className="flex items-center gap-1 mt-1 text-xs">
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                  {log.previous_status}
                </span>
                <ArrowRightIcon />
                <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-medium">
                  {log.new_status}
                </span>
              </div>
            )}
            {log.extra_data && Object.keys(log.extra_data).length > 0 && (
              <p className="text-xs text-slate-400 mt-1 truncate">
                {JSON.stringify(log.extra_data).slice(0, 120)}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function ArrowRightIcon() {
  return (
    <svg className="w-3 h-3 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
    </svg>
  );
}
