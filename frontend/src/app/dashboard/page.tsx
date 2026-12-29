"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, CheckCircle2, AlertCircle, Clock, ArrowRight, Loader2, Wand2, Database } from "lucide-react";
import { reportsAPI } from "@/lib/api";

const STATUS_COLORS: Record<string, string> = {
  BORRADOR: "bg-slate-100 text-slate-700",
  EN_REVISION: "bg-blue-100 text-blue-700",
  APROBADO_LIDER: "bg-indigo-100 text-indigo-700",
  FIRMADO_DIRECTOR: "bg-purple-100 text-purple-700",
  REPORTADO: "bg-emerald-100 text-emerald-700",
  DEVUELTO: "bg-red-100 text-red-700",
  EN_AJUSTE_ADMIN: "bg-amber-100 text-amber-700",
};

const FLOW = ["BORRADOR", "EN_REVISION", "APROBADO_LIDER", "FIRMADO_DIRECTOR", "REPORTADO"];

export default function DashboardPage() {
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    reportsAPI.summary()
      .then((res) => setSummary(res.data))
      .catch(() => setSummary(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }

  const s = summary || { by_status: {}, total: 0, reported: 0, in_process: 0, returned: 0, consolidated_valid: 0, consolidated_invalid: 0, recent: [] };
  const cards = [
    { label: "Reportes diligenciados", value: s.total, icon: FileText, color: "text-blue-600", bg: "bg-blue-50" },
    { label: "Reportados a la SSF", value: s.reported, icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50" },
    { label: "En proceso", value: s.in_process, icon: Clock, color: "text-amber-600", bg: "bg-amber-50" },
    { label: "Devueltos", value: s.returned, icon: AlertCircle, color: "text-red-600", bg: "bg-red-50" },
  ];

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-slate-500 mt-1">Panel de control - VisionSSF</p>
        </div>
        <Link href="/dashboard/wizard" className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">
          <Wand2 className="w-4 h-4" /> Diligenciar reporte
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {cards.map((c) => (
          <div key={c.label} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-sm text-slate-500">{c.label}</p>
              <div className={`w-10 h-10 rounded-lg ${c.bg} flex items-center justify-center`}>
                <c.icon className={`w-5 h-5 ${c.color}`} />
              </div>
            </div>
            <p className="text-3xl font-bold text-slate-900 mt-3">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between p-6 border-b border-slate-100">
          <h2 className="text-lg font-semibold text-slate-900">Reportes recientes</h2>
          <Link href="/dashboard/reports" className="text-sm text-indigo-600 hover:text-indigo-800 flex items-center gap-1">
            Ver todos <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        {s.recent.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-10">
            Aun no hay reportes diligenciados. Empieza desde el Wizard.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {s.recent.map((r: any) => (
              <Link key={r.id} href={`/dashboard/reports/${r.id}`} className="flex items-center justify-between px-6 py-4 hover:bg-slate-50">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center">
                    <FileText className="w-5 h-5 text-indigo-600" />
                  </div>
                  <div>
                    <p className="font-medium text-slate-900">{r.template_name || r.report_code} {r.report_code}</p>
                    <p className="text-sm text-slate-500">
                      Periodo: {r.period} | {r.total_records.toLocaleString("es-CO")} registros consolidados
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <span className={`px-3 py-1 text-xs font-semibold rounded-full ${STATUS_COLORS[r.status] || "bg-slate-100 text-slate-700"}`}>
                    {r.status}
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
            <Database className="w-5 h-5 text-slate-400" /> Datos consolidados
          </h2>
          <div className="flex items-center gap-8">
            <div>
              <p className="text-xs text-slate-500">Registros validos</p>
              <p className="text-2xl font-bold text-emerald-600">{s.consolidated_valid.toLocaleString("es-CO")}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Registros con error</p>
              <p className={`text-2xl font-bold ${s.consolidated_invalid ? "text-red-600" : "text-slate-400"}`}>
                {s.consolidated_invalid.toLocaleString("es-CO")}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Flujo de aprobacion</h2>
          <div className="flex items-start justify-between">
            {FLOW.map((st, i) => (
              <div key={st} className="flex flex-col items-center flex-1">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ${
                  s.by_status[st] ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-400"
                }`}>
                  {s.by_status[st] || 0}
                </div>
                <span className="text-[10px] text-slate-500 mt-1.5 text-center">{st.replace("_", " ")}</span>
                {i < FLOW.length - 1 && <span className="sr-only">-</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
