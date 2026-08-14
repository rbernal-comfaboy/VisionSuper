"use client";

import React from "react";
import { BarChart3, CheckCircle2, AlertCircle, TrendingUp } from "lucide-react";

export default function ConsolidationPage() {
  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Consolidacion</h1>
        <p className="text-slate-500 mt-1">
          Agrupacion, sumarizacion y conciliacion contable
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center">
              <BarChart3 className="w-5 h-5 text-indigo-600" />
            </div>
            <h3 className="text-lg font-semibold text-slate-900">Agrupacion de Datos</h3>
          </div>
          <p className="text-sm text-slate-500 mb-4">
            Ejecuta agregaciones dinamicas con SUM, GROUP BY y resolucion de conflictos por prioridad de fuente.
          </p>
          <button className="w-full px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">
            Ejecutar Agregacion
          </button>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            </div>
            <h3 className="text-lg font-semibold text-slate-900">Conciliacion Contable</h3>
          </div>
          <p className="text-sm text-slate-500 mb-4">
            Valida que SUM(aportes) - Total_Contabilidad == 0 antes de generar el XML.
          </p>
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 mb-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <span className="text-sm font-medium text-emerald-800">
                Delta = $0.00 - Cuadre Exitoso
              </span>
            </div>
          </div>
          <button className="w-full px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700">
            Validar Cuadre
          </button>
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <h3 className="text-lg font-semibold text-slate-900 mb-4">Historial de Consolidaciones</h3>
        <div className="text-center py-8 text-slate-400">
          <TrendingUp className="w-12 h-12 mx-auto mb-3 opacity-50" />
          <p className="text-sm">No hay consolidaciones recientes</p>
        </div>
      </div>
    </div>
  );
}
