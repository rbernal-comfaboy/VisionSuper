"use client";

import React, { useState } from "react";
import { DataGridWeb } from "@/components/DataGridWeb";
import AuditLog from "@/components/reports/AuditLog";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Send,
  RefreshCw,
  ArrowLeft,
  History,
  FileText,
  ShieldCheck,
  Download,
} from "lucide-react";
import Link from "next/link";

const MOCK_COLUMNS = [
  { headerName: "ID", field: "id", width: 80 },
  { headerName: "Entidad", field: "entidad", editable: true },
  { headerName: "Tipo Aporte", field: "tipo_aporte", editable: true },
  { headerName: "No. Afiliados", field: "num_afiliados", editable: true, type: "numericColumn" },
  { headerName: "Aporte Total", field: "aporte_total", editable: true, type: "numericColumn" },
  { headerName: "Razon Social", field: "razon_social", editable: true },
  { headerName: "NIT", field: "nit", editable: true },
  { headerName: "Estado", field: "estado" },
];

const MOCK_ROWS = [
  { id: 1, entidad: "Caja de Compensacion", tipo_aporte: "Cuota Moderadora", num_afiliados: 1250, aporte_total: 45000000, razon_social: "ABC Corp S.A.", nit: "900123456-7", estado: "Valido" },
  { id: 2, entidad: "Fondo Pensiones", tipo_aporte: "Aporte Voluntario", num_afiliados: 830, aporte_total: 28500000, razon_social: "XYZ Industrias", nit: "900987654-3", estado: "Valido" },
  { id: 3, entidad: "EPS", tipo_aporte: "Cuota Salud", num_afiliados: 2100, aporte_total: 67000000, razon_social: "Salud Total S.A.", nit: "860045678-1", estado: "Pendiente", errores: { aporte_total: "Valor no cuadra con contabilidad" } },
];

export default function ReportDetailPage({ params }: { params: { id: string } }) {
  const [completitud, setCompletitud] = useState(88);
  const [deltaContable, setDeltaContable] = useState(0);
  const [estadoWorkflow, setEstadoWorkflow] = useState("EN_REVISION");
  const [isLocked, setIsLocked] = useState(true);
  const [activeTab, setActiveTab] = useState<"datos" | "historial" | "firma">("datos");

  const handleCellValueChanged = (event: any) => {
    console.log("Celda actualizada:", event.data);
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-center bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <div className="flex items-center space-x-3">
            <Link
              href="/dashboard/reports"
              className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-5 h-5 text-slate-600" />
            </Link>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                Reporte Coberturas 2-006A
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                ID: {params.id} | Periodo: 2026-01
              </p>
            </div>
            <span className="px-3 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-800">
              CE_2025_00008
            </span>
            {isLocked && (
              <span className="px-3 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800 flex items-center gap-1">
                <Lock className="w-3 h-3" /> REPORTADO (Inmutable)
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <button className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">
            <Download className="w-4 h-4" /> Descargar XML
          </button>
          <button className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">
            <RefreshCw className="w-4 h-4" /> Revalidar Reglas
          </button>
          <button
            disabled={completitud < 100 || deltaContable !== 0 || isLocked}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" /> Enviar a Aprobacion
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <span className="text-sm text-slate-500 font-medium">
            Salud y Completitud
          </span>
          <div className="flex items-baseline space-x-2 mt-2">
            <span className="text-3xl font-extrabold text-slate-900">
              {completitud}%
            </span>
          </div>
          <div className="w-full bg-slate-100 h-2 rounded-full mt-3 overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${
                completitud === 100 ? "bg-emerald-500" : "bg-amber-500"
              }`}
              style={{ width: `${completitud}%` }}
            />
          </div>
          <p className="text-xs text-slate-400 mt-1">campos requeridos validos</p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <span className="text-sm text-slate-500 font-medium">
            Conciliacion Contable
          </span>
          <div className="flex items-center gap-2 mt-2">
            {deltaContable === 0 ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-500 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
            )}
            <div>
              <span className="text-lg font-bold text-slate-900">
                {deltaContable === 0 ? "Cuadre OK" : "Descalce"}
              </span>
              <p className="text-xs text-slate-500">Delta = ${deltaContable}</p>
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <span className="text-sm text-slate-500 font-medium">
            Estado del Flujo
          </span>
          <div className="mt-2">
            <span className="text-sm font-bold text-indigo-900 bg-indigo-50 px-3 py-1 rounded-md border border-indigo-200 inline-block">
              {estadoWorkflow}
            </span>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <span className="text-sm text-slate-500 font-medium">
            Firma Digital
          </span>
          <div className="flex items-center gap-2 mt-2">
            <ShieldCheck className="w-5 h-5 text-emerald-500 flex-shrink-0" />
            <div>
              <span className="text-sm font-bold text-slate-900">Firmado</span>
              <p className="text-xs text-slate-500">Metodo: Local</p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        <button
          onClick={() => setActiveTab("datos")}
          className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "datos"
              ? "border-indigo-600 text-indigo-600"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <FileText className="w-4 h-4 inline mr-1.5" />
          Datos del Reporte
        </button>
        <button
          onClick={() => setActiveTab("historial")}
          className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "historial"
              ? "border-indigo-600 text-indigo-600"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <History className="w-4 h-4 inline mr-1.5" />
          Historial
        </button>
        <button
          onClick={() => setActiveTab("firma")}
          className={`px-5 py-3 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "firma"
              ? "border-indigo-600 text-indigo-600"
              : "border-transparent text-slate-500 hover:text-slate-700"
          }`}
        >
          <ShieldCheck className="w-4 h-4 inline mr-1.5" />
          Detalle de Firma
        </button>
      </div>

      {activeTab === "datos" && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold text-slate-900">
              Captura de Datos Tabular
            </h2>
            <span className="text-xs text-slate-500">
              Doble clic en una celda para editar | Ctrl+C y Ctrl+V desde Excel
            </span>
          </div>
          <DataGridWeb
            rowData={MOCK_ROWS}
            columnDefs={MOCK_COLUMNS}
            onCellValueChanged={handleCellValueChanged}
            isReadOnly={isLocked}
          />
        </div>
      )}

      {activeTab === "historial" && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">
            Historial de Eventos
          </h2>
          <AuditLog reportId={params.id} />
        </div>
      )}

      {activeTab === "firma" && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">
            Detalle de Firma Digital
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">Metodo de Firma</span>
              <p className="font-medium text-slate-900 mt-1">Firma Local</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">Hash SHA-256</span>
              <p className="font-mono text-xs text-slate-900 mt-1 truncate">a1b2c3d4e5f6...</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">Certificado</span>
              <p className="font-medium text-slate-900 mt-1">GSE S.A. - NIT 900.123.456-7</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl">
              <span className="text-xs text-slate-500">Valido hasta</span>
              <p className="font-medium text-slate-900 mt-1">2027-06-30</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
