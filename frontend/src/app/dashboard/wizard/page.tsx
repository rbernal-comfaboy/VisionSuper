"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useWizard } from "@/components/wizard/WizardContext";
import { FileText, Plus, ArrowRight, Clock, CheckCircle2, Play } from "lucide-react";
import { templateReportsAPI } from "@/lib/api";

export default function WizardHomePage() {
  const router = useRouter();
  const { state, initWizard, loadWizard, resetWizard } = useWizard();
  const [templates, setTemplates] = useState<any[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [templateCode, setTemplateCode] = useState("");
  const [mes, setMes] = useState("01");
  const [anio, setAnio] = useState("2026");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoadingTemplates(true);
      try {
        const res = await templateReportsAPI.list();
        const active = (res.data || []).filter((t: any) => t.is_active);
        setTemplates(active);
        if (active.length > 0) setTemplateCode(active[0].code);
      } catch (e) {
        setTemplates([]);
      } finally {
        setLoadingTemplates(false);
      }
    })();
  }, []);

  const handleStart = async () => {
    setLoading(true);
    setError(null);
    try {
      const wiz = await initWizard(templateCode, mes, anio);
      router.push(`/dashboard/wizard/step/1?wid=${wiz.wizard_id}`);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error al iniciar wizard");
    } finally {
      setLoading(false);
    }
  };

  const handleContinue = async () => {
    if (state.wizard_id) {
      router.push(`/dashboard/wizard/step/${state.current_step}?wid=${state.wizard_id}`);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Iniciar Nuevo Diligenciamiento</h2>
        <p className="text-slate-500 mt-1">Selecciona el reporte y periodo a diligenciar</p>
      </div>

      {state.wizard_id && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Clock className="w-6 h-6 text-indigo-600" />
            <div>
              <p className="font-medium text-indigo-900">
                Wizard en progreso: {state.template_code} ({state.anio}-{state.periodo})
              </p>
              <p className="text-sm text-indigo-600">
                Paso {state.current_step} de {state.total_steps} | {state.progreso}% completado
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={handleContinue} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">
              Continuar <ArrowRight className="w-4 h-4" />
            </button>
            <button onClick={resetWizard} className="px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">
              Nueva
            </button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Reporte (Template)</label>
            {loadingTemplates ? (
              <p className="text-sm text-slate-400">Cargando plantillas...</p>
            ) : templates.length === 0 ? (
              <p className="text-sm text-amber-600 bg-amber-50 rounded-lg px-3 py-2">
                No hay plantillas de reporte registradas. Ve a{" "}
                <Link href="/dashboard/admin/report-templates" className="underline font-medium">
                  Plantillas de Reporte
                </Link>{" "}
                para crear la primera.
              </p>
            ) : (
              <select
                value={templateCode}
                onChange={(e) => setTemplateCode(e.target.value)}
                className="w-full px-4 py-3 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500"
              >
                {templates.map((t) => (
                  <option key={t.code} value={t.code}>{t.name} ({t.code})</option>
                ))}
              </select>
            )}
            <p className="text-xs text-slate-400 mt-1">Selecciona el tipo de reporte a diligenciar</p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Periodo</label>
            <div className="grid grid-cols-2 gap-3">
              <select value={mes} onChange={(e) => setMes(e.target.value)} className="px-4 py-3 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500">
                {["01","02","03","04","05","06","07","08","09","10","11","12"].map((m) => (
                  <option key={m} value={m}>Mes {m}</option>
                ))}
              </select>
              <select value={anio} onChange={(e) => setAnio(e.target.value)} className="px-4 py-3 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500">
                {["2025","2026","2027","2028"].map((a) => (
                  <option key={a} value={a}>Año {a}</option>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-400 mt-1">Periodo contable del reporte</p>
          </div>
        </div>

        {error && (
          <div className="mt-4 bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">{error}</div>
        )}

        <button
          onClick={handleStart}
          disabled={loading || !templateCode}
          className="mt-8 w-full flex items-center justify-center gap-2 px-6 py-3 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
        >
          {loading ? "Iniciando..." : <><Play className="w-5 h-5" /> Iniciar Diligenciamiento</>}
        </button>
      </div>
    </div>
  );
}
