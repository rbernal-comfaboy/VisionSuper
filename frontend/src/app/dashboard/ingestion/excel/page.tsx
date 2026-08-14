"use client";

import React, { useState, useCallback } from "react";
import { DataGridWeb } from "@/components/DataGridWeb";
import {
  ArrowLeft,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from "lucide-react";
import Link from "next/link";

const SAMPLE_COLUMNS = [
  { headerName: "Entidad", field: "entidad", editable: true },
  { headerName: "Tipo Aporte", field: "tipo_aporte", editable: true },
  { headerName: "No. Afiliados", field: "num_afiliados", editable: true, type: "numericColumn" as const },
  { headerName: "Aporte Total", field: "aporte_total", editable: true, type: "numericColumn" as const },
  { headerName: "Razon Social", field: "razon_social", editable: true },
  { headerName: "NIT", field: "nit", editable: true },
];

export default function ExcelIngestionPage() {
  const [file, setFile] = useState<File | null>(null);
  const [rowData, setRowData] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (selected) {
      setFile(selected);
      setUploadResult(null);
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    setTimeout(() => {
      setRowData([
        { id: 1, entidad: "Caja Compensacion", tipo_aporte: "Cuota", num_afiliados: 1250, aporte_total: 45000000, razon_social: "ABC Corp", nit: "900123456-7" },
        { id: 2, entidad: "Fondo Pensiones", tipo_aporte: "Aporte", num_afiliados: 830, aporte_total: 28500000, razon_social: "XYZ Industrias", nit: "900987654-3" },
      ]);
      setUploadResult("Archivo procesado correctamente. 2 registros cargados.");
      setUploading(false);
    }, 2000);
  };

  const handleCellValueChanged = useCallback((event: any) => {
    console.log("Celda editada:", event.data);
  }, []);

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/dashboard/ingestion" className="p-2 hover:bg-slate-100 rounded-lg">
          <ArrowLeft className="w-5 h-5 text-slate-600" />
        </Link>
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Carga de Excel / CSV</h1>
          <p className="text-slate-500 mt-1">Sube archivos para carga masiva via Celery</p>
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div className="border-2 border-dashed border-slate-300 rounded-xl p-8 text-center hover:border-indigo-400 transition-colors">
          <FileSpreadsheet className="w-12 h-12 text-slate-400 mx-auto mb-4" />
          <p className="text-slate-600 font-medium">
            Arrastra un archivo Excel o CSV aqui
          </p>
          <p className="text-sm text-slate-400 mt-1">o selecciona un archivo</p>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="mt-4 block mx-auto text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
          />
        </div>

        {file && (
          <div className="mt-4 flex items-center justify-between bg-slate-50 p-4 rounded-lg">
            <div className="flex items-center gap-3">
              <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
              <div>
                <p className="font-medium text-slate-900">{file.name}</p>
                <p className="text-xs text-slate-500">{(file.size / 1024).toFixed(1)} KB</p>
              </div>
            </div>
            <button
              onClick={handleUpload}
              disabled={uploading}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Upload className="w-4 h-4" />
              )}
              {uploading ? "Procesando..." : "Cargar Archivo"}
            </button>
          </div>
        )}

        {uploadResult && (
          <div className="mt-4 flex items-center gap-2 bg-emerald-50 border border-emerald-200 p-4 rounded-lg">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <span className="text-sm text-emerald-800">{uploadResult}</span>
          </div>
        )}
      </div>

      {rowData.length > 0 && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-semibold text-slate-900">Vista Previa de Datos</h2>
            <span className="text-xs text-slate-500">{rowData.length} registros cargados</span>
          </div>
          <DataGridWeb
            rowData={rowData}
            columnDefs={SAMPLE_COLUMNS}
            onCellValueChanged={handleCellValueChanged}
          />
        </div>
      )}
    </div>
  );
}
