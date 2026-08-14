"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  FileText, Plus, ArrowRight, Lock, Filter,
  ShieldCheck, Clock, Loader2,
} from "lucide-react";
import { reportHistoryAPI } from "@/lib/api";

const STATUS_COLORS: Record<string, string> = {
  BORRADOR: "bg-slate-100 text-slate-700",
  EN_REVISION: "bg-blue-100 text-blue-700",
  APROBADO_LIDER: "bg-indigo-100 text-indigo-700",
  FIRMADO_DIRECTOR: "bg-purple-100 text-purple-700",
  REPORTADO: "bg-emerald-100 text-emerald-700",
  DEVUELTO: "bg-red-100 text-red-700",
};

const SIGNING_METHOD_LABELS: Record<string, string> = {
  none: "Sin firma",
  local: "Firma Local",
  cloud: "GSE Nube",
};

export default function ReportsListPage() {
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("");

  useEffect(() => {
    loadReports();
  }, [statusFilter]);

  const loadReports = async () => {
    setLoading(true);
    try {
      const resp = await reportHistoryAPI.listHeaders("", statusFilter);
      setReports(resp.data.reports || []);
    } catch {
      setReports([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Reportes</h1>
          <p className="text-slate-500 mt-1">
            Gestion de reportes regulados Supersubsidio
          </p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
          >
            <option value="">Todos los estados</option>
            <option value="BORRADOR">Borrador</option>
            <option value="EN_REVISION">En Revision</option>
            <option value="APROBADO_LIDER">Aprobado Lider</option>
            <option value="FIRMADO_DIRECTOR">Firmado Director</option>
            <option value="REPORTADO">Reportado</option>
            <option value="DEVUELTO">Devuelto</option>
          </select>
          <Link
            href="/dashboard/wizard"
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" /> Nuevo Reporte
          </Link>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase">
                Reporte
              </th>
              <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase">
                Periodo
              </th>
              <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase">
                Registros
              </th>
              <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase">
                Estado
              </th>
              <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase">
                Firma
              </th>
              <th className="text-left px-6 py-3 text-xs font-semibold text-slate-500 uppercase">
                Inmut.
              </th>
              <th className="px-6 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="text-center py-8">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400 mx-auto" />
                </td>
              </tr>
            ) : reports.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-8 text-slate-500 text-sm">
                  No se encontraron reportes
                </td>
              </tr>
            ) : (
              reports.map((report) => (
                <tr key={report.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center">
                        <FileText className="w-4 h-4 text-indigo-600" />
                      </div>
                      <div>
                        <p className="font-medium text-slate-900">
                          {report.template_name || report.template_code}
                        </p>
                        <p className="text-xs text-slate-500">{report.report_code}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-600">
                    {report.period}
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-600">
                    {report.total_records}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`px-3 py-1 text-xs font-semibold rounded-full ${
                        STATUS_COLORS[report.status] || "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {report.status}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    {report.signing_method ? (
                      <div className="flex items-center gap-1 text-xs text-slate-600">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                        {SIGNING_METHOD_LABELS[report.signing_method] || report.signing_method}
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Pendiente</span>
                    )}
                  </td>
                  <td className="px-6 py-4">
                    {report.is_locked && (
                      <Lock className="w-4 h-4 text-red-500" />
                    )}
                  </td>
                  <td className="px-6 py-4">
                    <Link
                      href={`/dashboard/reports/${report.id}`}
                      className="text-indigo-600 hover:text-indigo-800"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
