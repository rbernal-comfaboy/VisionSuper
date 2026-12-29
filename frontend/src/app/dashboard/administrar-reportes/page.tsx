"use client";

import React, { useEffect, useRef, useState } from "react";
import { Play, CheckCircle2, AlertCircle, Loader2, FileSpreadsheet, Workflow } from "lucide-react";
import ReportEtlView from "@/components/report-sources/ReportEtlView";
import { templateReportsAPI, multiSourceAPI } from "@/lib/api";
import { DataSourcesPanel } from "@/components/report-sources/DataSourcesPanel";
import { ToastStack, type Toast } from "@/components/connector-ui";

const MONTHS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"];

export default function AdministrarReportesPage() {
  const now = new Date();
  const [templates, setTemplates] = useState<any[]>([]);
  const [reportCode, setReportCode] = useState("");
  const [anio, setAnio] = useState(String(now.getFullYear()));
  const [mes, setMes] = useState(String(now.getMonth() + 1).padStart(2, "0"));
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<any>(null);
  const [completeness, setCompleteness] = useState<any>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [showEtl, setShowEtl] = useState(false);
  const toastId = useRef(0);

  const period = `${anio}-${mes}`;

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  useEffect(() => {
    templateReportsAPI.list().then((res) => {
      const active = (res.data || []).filter((t: any) => t.is_active);
      setTemplates(active);
      if (active.length && !reportCode) setReportCode(active[0].code);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadCompleteness = async () => {
    if (!reportCode) return;
    try {
      const res = await multiSourceAPI.getCompleteness(reportCode, period);
      setCompleteness(res.data);
    } catch {
      setCompleteness(null);
    }
  };

  useEffect(() => {
    setRunResult(null);
    loadCompleteness();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportCode, period]);

  const handleRun = async () => {
    setRunning(true);
    setRunResult(null);
    try {
      const res = await multiSourceAPI.runDataSources(reportCode, period);
      setRunResult(res.data);
      await loadCompleteness();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error ejecutando las fuentes");
    } finally {
      setRunning(false);
    }
  };

  const handleTemplate = async () => {
    try {
      const res = await multiSourceAPI.downloadTemplateExcel(reportCode);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement("a");
      a.href = url;
      a.download = `plantilla_${reportCode}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error descargando la plantilla");
    }
  };

  const sourcesInPeriod: string[] = (completeness?.sources || []).map((s: any) => s.source_type);

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <ToastStack toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      <div>
        <h1 className="text-3xl font-bold text-slate-900">Administrar reportes</h1>
        <p className="text-slate-500 mt-1">
          Selecciona las fuentes de datos que alimentan cada reporte. Al elegir el periodo en el Wizard se
          ejecutan solas; lo que falte se completa con la plantilla Excel del reporte.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-xs font-medium text-slate-500">Reporte</span>
          <select className="px-3 py-2 border border-slate-300 rounded-lg text-sm min-w-[260px]" value={reportCode} onChange={(e) => setReportCode(e.target.value)}>
            {templates.map((t) => <option key={t.code} value={t.code}>{t.name} ({t.code})</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-xs font-medium text-slate-500">Mes</span>
          <select className="px-3 py-2 border border-slate-300 rounded-lg text-sm" value={mes} onChange={(e) => setMes(e.target.value)}>
            {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-xs font-medium text-slate-500">Año</span>
          <select className="px-3 py-2 border border-slate-300 rounded-lg text-sm" value={anio} onChange={(e) => setAnio(e.target.value)}>
            {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <button
          onClick={handleRun}
          disabled={!reportCode || running}
          title="Ejecuta todas las fuentes activas para este periodo; reemplaza lo que cada fuente habia traido antes"
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />} Ejecutar para {period}
        </button>
        <button
          onClick={() => setShowEtl(true)}
          disabled={!reportCode}
          className="flex items-center gap-2 px-4 py-2 border border-indigo-300 text-indigo-700 rounded-lg text-sm font-medium hover:bg-indigo-50 disabled:opacity-50"
        >
          <Workflow className="w-4 h-4" /> ETL visual
        </button>
        <button
          onClick={handleTemplate}
          disabled={!reportCode}
          className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          <FileSpreadsheet className="w-4 h-4" /> Plantilla Excel
        </button>
      </div>

      {reportCode && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <DataSourcesPanel reportCode={reportCode} pushToast={pushToast} />
        </div>
      )}

      {showEtl && reportCode && <ReportEtlView reportCode={reportCode} period={period} onClose={() => setShowEtl(false)} />}

      {runResult && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-2">
          <p className="text-sm font-semibold text-slate-700">Resultado de la ejecucion ({period})</p>
          {runResult.sources_run === 0 ? (
            <p className="text-sm text-slate-400">No hay fuentes activas configuradas para este reporte.</p>
          ) : (
            runResult.results.map((r: any, i: number) => (
              <div key={i} className="flex items-center justify-between text-sm">
                <span className="text-slate-700">{r.label}</span>
                {r.ok ? (
                  <span className="flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-4 h-4" /> {r.inserted} registro(s)</span>
                ) : (
                  <span className="flex items-center gap-1 text-red-700 max-w-[60%] truncate" title={r.error}><AlertCircle className="w-4 h-4 shrink-0" /> {r.error}</span>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {completeness && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <p className="text-sm font-semibold text-slate-700 mb-1">Cobertura de campos en {period}</p>
          <p className="text-xs text-slate-500 mb-3">
            Que campo del reporte cubre cada fuente ya cargada en este periodo. Los campos requeridos sin cobertura
            deben completarse con la plantilla Excel o con otra fuente.
          </p>
          {sourcesInPeriod.length === 0 ? (
            <p className="text-sm text-slate-400">Todavia no hay datos cargados para este periodo.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-3 py-2">Campo</th>
                    {sourcesInPeriod.map((s) => <th key={s} className="text-right px-3 py-2">{s}</th>)}
                    <th className="text-right px-3 py-2">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {completeness.fields.map((f: any) => (
                    <tr key={f.field_name} className="border-t border-slate-100">
                      <td className={`px-3 py-1.5 ${f.is_required ? "font-semibold text-slate-700" : "text-slate-500"}`}>
                        {f.field_label}{f.is_required ? " *" : ""}
                      </td>
                      {sourcesInPeriod.map((s) => (
                        <td key={s} className="text-right px-3 py-1.5 text-slate-600">{f.by_source?.[s] ?? "-"}</td>
                      ))}
                      <td className={`text-right px-3 py-1.5 font-medium ${
                        f.coverage_pct === 100 ? "text-emerald-600" : f.coverage_pct === 0 ? (f.is_required ? "text-red-600" : "text-slate-400") : "text-amber-600"
                      }`}>
                        {f.coverage_pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
