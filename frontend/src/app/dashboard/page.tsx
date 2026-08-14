"use client";

import React from "react";
import Link from "next/link";
import {
  FileText,
  CheckCircle2,
  AlertCircle,
  Clock,
  TrendingUp,
  ArrowRight,
} from "lucide-react";

const METRIC_CARDS = [
  { label: "Reportes Activos", value: "12", icon: FileText, color: "text-blue-600", bg: "bg-blue-50" },
  { label: "Completados", value: "8", icon: CheckCircle2, color: "text-emerald-600", bg: "bg-emerald-50" },
  { label: "Con Errores", value: "2", icon: AlertCircle, color: "text-red-600", bg: "bg-red-50" },
  { label: "En Proceso", value: "4", icon: Clock, color: "text-amber-600", bg: "bg-amber-50" },
];

const RECENT_REPORTS = [
  { id: "rpt-001", name: "Coberturas 2-006A", period: "2026-01", status: "EN_REVISION", progress: 88 },
  { id: "rpt-002", name: "Afiliados 3-002B", period: "2026-01", status: "BORRADOR", progress: 45 },
  { id: "rpt-003", name: "Aportes 1-001A", period: "2025-12", status: "REPORTADO", progress: 100 },
  { id: "rpt-004", name: "Portabilidad 4-003C", period: "2026-01", status: "APROBADO_LIDER", progress: 95 },
];

const STATUS_COLORS: Record<string, string> = {
  BORRADOR: "bg-slate-100 text-slate-700",
  EN_REVISION: "bg-blue-100 text-blue-700",
  APROBADO_LIDER: "bg-indigo-100 text-indigo-700",
  FIRMADO_DIRECTOR: "bg-purple-100 text-purple-700",
  REPORTADO: "bg-emerald-100 text-emerald-700",
  DEVUELTO: "bg-red-100 text-red-700",
};

export default function DashboardPage() {
  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Dashboard</h1>
        <p className="text-slate-500 mt-1">
          Panel de control - VisionSuper Enterprise
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {METRIC_CARDS.map((card) => (
          <div
            key={card.label}
            className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500 font-medium">
                {card.label}
              </span>
              <div className={`p-2 rounded-lg ${card.bg}`}>
                <card.icon className={`w-5 h-5 ${card.color}`} />
              </div>
            </div>
            <p className="text-3xl font-extrabold text-slate-900 mt-2">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="p-6 border-b border-slate-200 flex justify-between items-center">
          <h2 className="text-lg font-semibold text-slate-900">
            Reportes Recientes
          </h2>
          <Link
            href="/dashboard/reports"
            className="text-sm text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-1"
          >
            Ver todos <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
        <div className="divide-y divide-slate-100">
          {RECENT_REPORTS.map((report) => (
            <Link
              key={report.id}
              href={`/dashboard/reports/${report.id}`}
              className="flex items-center justify-between p-6 hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-4">
                <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-indigo-600" />
                </div>
                <div>
                  <p className="font-medium text-slate-900">{report.name}</p>
                  <p className="text-sm text-slate-500">
                    Periodo: {report.period}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="w-32">
                  <div className="flex justify-between text-xs text-slate-500 mb-1">
                    <span>{report.progress}%</span>
                  </div>
                  <div className="w-full bg-slate-100 h-1.5 rounded-full">
                    <div
                      className={`h-full rounded-full ${
                        report.progress === 100 ? "bg-emerald-500" : "bg-indigo-500"
                      }`}
                      style={{ width: `${report.progress}%` }}
                    />
                  </div>
                </div>
                <span
                  className={`px-3 py-1 text-xs font-semibold rounded-full ${
                    STATUS_COLORS[report.status] || "bg-slate-100 text-slate-700"
                  }`}
                >
                  {report.status}
                </span>
                <ArrowRight className="w-4 h-4 text-slate-400" />
              </div>
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">
            Conciliacion Contable
          </h3>
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <div className="flex justify-between text-sm mb-2">
                <span className="text-slate-500">Periodo 2026-01</span>
                <span className="font-medium text-emerald-600">Cuadrado</span>
              </div>
              <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: "100%" }} />
              </div>
              <p className="text-xs text-slate-500 mt-2">
                Delta = $0.00 - Todos los reportes cuadran con la contabilidad
              </p>
            </div>
            <CheckCircle2 className="w-12 h-12 text-emerald-500 flex-shrink-0" />
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">
            Flujo de Aprobacion
          </h3>
          <div className="flex items-center justify-between">
            {["BORRADOR", "EN_REVISION", "APROBADO", "REPORTADO"].map(
              (step, i) => (
                <React.Fragment key={step}>
                  <div className="text-center">
                    <div
                      className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold ${
                        i < 2
                          ? "bg-indigo-100 text-indigo-700"
                          : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      {i + 1}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 max-w-[80px]">
                      {step}
                    </p>
                  </div>
                  {i < 3 && (
                    <div className="flex-1 h-0.5 bg-slate-200 mx-2" />
                  )}
                </React.Fragment>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
