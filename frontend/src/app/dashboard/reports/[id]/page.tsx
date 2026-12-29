"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { DataGridWeb } from "@/components/DataGridWeb";
import AuditLog from "@/components/reports/AuditLog";
import {
  AlertCircle, CheckCircle2, Lock, ArrowLeft, History, FileText, ShieldCheck,
  Download, Loader2, Wand2,
} from "lucide-react";
import { reportsAPI, multiSourceAPI, signingAPI, complianceAPI } from "@/lib/api";
import CircularSignatures from "@/components/reports/CircularSignatures";

const STATUS_COLORS: Record<string, string> = {
  BORRADOR: "bg-slate-100 text-slate-700",
  EN_REVISION: "bg-blue-100 text-blue-700",
  APROBADO_LIDER: "bg-indigo-100 text-indigo-700",
  FIRMADO_DIRECTOR: "bg-purple-100 text-purple-700",
  REPORTADO: "bg-emerald-100 text-emerald-700",
  DEVUELTO: "bg-red-100 text-red-700",
  EN_AJUSTE_ADMIN: "bg-amber-100 text-amber-700",
};

function saveBlob(data: BlobPart, filename: string) {
  const url = window.URL.createObjectURL(new Blob([data]));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  window.URL.revokeObjectURL(url);
}

export default function ReportDetailPage({ params }: { params: { id: string } }) {
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"datos" | "historial" | "firma">("datos");

  useEffect(() => {
    reportsAPI.detail(params.id)
      .then((res) => setReport(res.data))
      .catch((e) => setError(e?.response?.data?.detail || "No se pudo cargar el reporte"))
      .finally(() => setLoading(false));
  }, [params.id]);

  const columnDefs = useMemo(
    () => [
      ...(report?.fields || []).map((f: any) => ({ headerName: f.field_label, field: f.field_name, editable: false })),
      { headerName: "Valido", field: "__valid", width: 90 },
    ],
    [report]
  );

  const rowData = useMemo(
    () => (report?.records || []).map((r: any, i: number) => ({ id: i + 1, ...r.data, __valid: r.is_valid ? "Si" : "No" })),
    [report]
  );

  const downloadExcel = async () => {
    try {
      const res = await multiSourceAPI.downloadExcel(params.id);
      saveBlob(res.data, `${report.report_code}_${report.period}.xlsx`);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "No se pudo descargar el Excel");
    }
  };

  const downloadXml = async () => {
    try {
      const res = await signingAPI.downloadXml(params.id);
      saveBlob(res.data, `${report.report_code}_${report.period}.xml`);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Este reporte todavia no tiene XML generado");
    }
  };

  const downloadPdf = async () => {
    try {
      const res = await complianceAPI.downloadPdf(params.id);
      saveBlob(res.data, report.pdf_filename || `${report.report_code}_${report.period}.pdf`);
    } catch (e: any) {
      setError("No se pudo descargar el PDF");
    }
  };

  if (loading) {
    return <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>;
  }
  if (!report) {
    return (
      <div className="p-8 max-w-3xl mx-auto">
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 p-4 rounded-xl text-sm text-red-700">
          <AlertCircle className="w-4 h-4" /> {error || "Reporte no encontrado"}
        </div>
      </div>
    );
  }

  const editable = report.status === "BORRADOR" || report.status === "DEVUELTO";

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-center bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3">
          <Link href="/dashboard/reports" className="p-2 hover:bg-slate-100 rounded-lg">
            <ArrowLeft className="w-5 h-5 text-slate-600" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {report.template_name || report.report_code} ({report.report_code})
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Periodo: {report.period} | Creado por: {report.created_by || "-"}
            </p>
          </div>
          <span className={`px-3 py-1 text-xs font-semibold rounded-full ${STATUS_COLORS[report.status] || "bg-slate-100 text-slate-700"}`}>
            {report.status}
          </span>
          {report.is_locked && (
            <span className="px-3 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-800 flex items-center gap-1">
              <Lock className="w-3 h-3" /> Inmutable
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {editable && report.delivery_format !== "PDF" && (
            <Link
              href={`/dashboard/wizard/step/3?wid=${report.id}`}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700"
            >
              <Wand2 className="w-4 h-4" /> Continuar en Wizard
            </Link>
          )}
          {report.has_pdf && (
            <button onClick={downloadPdf} className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">
              <Download className="w-4 h-4" /> PDF
            </button>
          )}
          {report.delivery_format !== "PDF" && <button onClick={downloadExcel} className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">
            <Download className="w-4 h-4" /> Excel
          </button>}
          <button
            onClick={downloadXml}
            disabled={!report.has_xml}
            title={report.has_xml ? "Descargar XML" : "Aun no se ha generado el XML"}
            className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="w-4 h-4" /> XML
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 p-3 rounded-lg text-sm text-red-700">
          <AlertCircle className="w-4 h-4" /> {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <p className="text-xs text-slate-500">Registros consolidados</p>
          <p className="text-2xl font-bold text-slate-900">{report.total_records.toLocaleString("es-CO")}</p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <p className="text-xs text-slate-500">Registros con error</p>
          <p className={`text-2xl font-bold ${report.invalid_records ? "text-red-600" : "text-emerald-600"}`}>
            {report.invalid_records.toLocaleString("es-CO")}
          </p>
        </div>
        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <p className="text-xs text-slate-500">Hash SHA-256</p>
          <p className="text-xs font-mono text-slate-700 break-all mt-1">{report.hash_sha256 || "Sin generar"}</p>
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {([
          ["datos", "Datos", FileText],
          ["historial", "Historial de aprobacion", History],
          ["firma", "Firma", ShieldCheck],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 ${
              activeTab === key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      {activeTab === "datos" && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-3">
          {report.total_records > report.records.length && (
            <p className="text-xs text-slate-500">
              Mostrando los primeros {report.records.length.toLocaleString("es-CO")} de {report.total_records.toLocaleString("es-CO")} registros.
              Descarga el Excel para verlos todos.
            </p>
          )}
          {report.records.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">
              Este reporte aun no tiene registros consolidados.
              {editable ? " Continua en el Wizard para cargar y consolidar los datos." : ""}
            </p>
          ) : (
            <div style={{ height: 520 }}>
              <DataGridWeb columnDefs={columnDefs} rowData={rowData} height="500px" onCellValueChanged={() => {}} />
            </div>
          )}
        </div>
      )}

      {activeTab === "historial" && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <AuditLog reportId={params.id} />
        </div>
      )}

      {activeTab === "firma" && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-2 text-sm">
          <p className="flex items-center gap-2">
            {report.signing_method ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <AlertCircle className="w-4 h-4 text-amber-500" />}
            Metodo de firma: <strong>{report.signing_method || "Pendiente"}</strong>
          </p>
          <p className="flex items-center gap-2">
            {report.has_xml ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <AlertCircle className="w-4 h-4 text-amber-500" />}
            XML generado: <strong>{report.has_xml ? "Si" : "No"}</strong>
          </p>
          {report.reported_at && <p>Reportado el: <strong>{new Date(report.reported_at).toLocaleString("es-CO")}</strong></p>}
          {report.observations && <p>Observaciones: {report.observations}</p>}
          <div className="pt-4 mt-2 border-t border-slate-100">
            <CircularSignatures reportId={params.id} status={report.status} />
          </div>
        </div>
      )}
    </div>
  );
}
