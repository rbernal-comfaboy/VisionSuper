"use client";

import React, { useEffect, useState } from "react";
import { BarChart3, Settings, Save, AlertTriangle } from "lucide-react";
import { multiSourceAPI } from "@/lib/api";
import { Spinner } from "@/components/connector-ui";

export default function LiveStats({
  reportCode,
  period,
  fields,
  refreshToken,
}: {
  reportCode: string;
  period: string;
  fields?: { field_name: string; field_label: string }[];
  refreshToken?: number | string;
}) {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [configuring, setConfiguring] = useState(false);
  const [selectedSumFields, setSelectedSumFields] = useState<string[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);

  const refresh = async () => {
    if (!reportCode || !period) return;
    setLoading(true);
    try {
      const res = await multiSourceAPI.getLiveStats(reportCode, period);
      setStats(res.data);
      setSelectedSumFields(res.data.sum_fields || []);
    } catch {
      setStats(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportCode, period, refreshToken]);

  const toggleSumField = (fieldName: string) => {
    setSelectedSumFields((prev) => (prev.includes(fieldName) ? prev.filter((f) => f !== fieldName) : [...prev, fieldName]));
  };

  const handleSaveConfig = async () => {
    setSavingConfig(true);
    try {
      await multiSourceAPI.setStatsConfig(reportCode, selectedSumFields);
      setConfiguring(false);
      refresh();
    } finally {
      setSavingConfig(false);
    }
  };

  if (!reportCode || !period) return null;

  return (
    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-fuchsia-50 flex items-center justify-center">
            <BarChart3 className="w-5 h-5 text-fuchsia-600" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900">Estadisticas en vivo</h3>
        </div>
        <button
          onClick={() => setConfiguring((c) => !c)}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
        >
          <Settings className="w-3.5 h-3.5" /> Elegir columnas a sumar
        </button>
      </div>

      {configuring && (
        <div className="mb-4 border border-slate-200 rounded-lg p-3 bg-slate-50/50">
          <div className="flex flex-wrap gap-2 mb-2">
            {(fields || []).map((f) => (
              <button
                key={f.field_name}
                onClick={() => toggleSumField(f.field_name)}
                className={`px-2.5 py-1 rounded-full text-xs border ${
                  selectedSumFields.includes(f.field_name) ? "bg-fuchsia-600 text-white border-fuchsia-600" : "bg-white text-slate-600 border-slate-300"
                }`}
              >
                {f.field_label}
              </button>
            ))}
          </div>
          <button
            onClick={handleSaveConfig}
            disabled={savingConfig}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-fuchsia-600 text-white hover:bg-fuchsia-700 disabled:opacity-50"
          >
            {savingConfig ? <Spinner /> : <Save className="w-3.5 h-3.5" />} Guardar
          </button>
        </div>
      )}

      {loading && !stats ? (
        <div className="flex justify-center py-4"><Spinner /></div>
      ) : !stats ? (
        <p className="text-sm text-slate-400">Sin datos todavia.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-4 mb-4 text-sm">
            <div className="px-3 py-2 bg-slate-50 rounded-lg">
              <span className="text-slate-400 text-xs block">Registros crudos</span>
              <span className="font-semibold text-slate-800">{stats.total_raw_records}</span>
            </div>
            <div className="px-3 py-2 bg-emerald-50 rounded-lg">
              <span className="text-emerald-500 text-xs block">Consolidados validos</span>
              <span className="font-semibold text-emerald-700">{stats.valid_consolidated}</span>
            </div>
            <div className="px-3 py-2 bg-red-50 rounded-lg">
              <span className="text-red-500 text-xs block">Consolidados con error</span>
              <span className="font-semibold text-red-700">{stats.total_consolidated - stats.valid_consolidated}</span>
            </div>
            {Object.entries(stats.sums || {}).map(([field, total]: [string, any]) => (
              <div key={field} className="px-3 py-2 bg-fuchsia-50 rounded-lg">
                <span className="text-fuchsia-500 text-xs block">
                  Suma {(fields || []).find((f) => f.field_name === field)?.field_label || field}
                </span>
                <span className="font-semibold text-fuchsia-700">{Number(total).toLocaleString("es-CO")}</span>
              </div>
            ))}
          </div>

          {stats.errors_by_field.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Errores por campo
              </p>
              <div className="max-h-48 overflow-y-auto space-y-1">
                {stats.errors_by_field.map((e: any) => (
                  <div key={e.field_name} className="flex items-center justify-between text-xs px-2 py-1 bg-amber-50 rounded">
                    <span className="text-slate-700">{e.field_label}</span>
                    <span className="font-semibold text-amber-700">{e.count} registro(s)</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
