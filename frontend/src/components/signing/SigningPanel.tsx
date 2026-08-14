"use client";

import React, { useState } from "react";
import {
  FileText, Upload, Cloud, CheckCircle2, AlertCircle,
  Loader2, Download, ShieldCheck, XCircle,
} from "lucide-react";
import { signingAPI } from "@/lib/api";

interface SigningPanelProps {
  reportId: string;
  templateCode: string;
  periodo: string;
  anio: string;
  codCaja: string;
  codArchivo: string;
  rowData: any[];
  onSigned: (method: string) => void;
}

type SignMethod = "none" | "local" | "cloud";

export default function SigningPanel({
  reportId, templateCode, periodo, anio,
  codCaja, codArchivo, rowData,
  onSigned,
}: SigningPanelProps) {
  const [method, setMethod] = useState<SignMethod>("none");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [xmlHash, setXmlHash] = useState<string | null>(null);
  const [signedFile, setSignedFile] = useState<File | null>(null);
  const [verifyResult, setVerifyResult] = useState<any>(null);
  const [signedContent, setSignedContent] = useState<string | null>(null);
  const [localConfirmed, setLocalConfirmed] = useState(false);

  const [cloudStep, setCloudStep] = useState<"idle" | "signing" | "done">("idle");

  const showError = (msg: string) => {
    setError(msg);
    setSuccess(null);
  };
  const showSuccess = (msg: string) => {
    setSuccess(msg);
    setError(null);
  };

  const handleGenerateXml = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await signingAPI.generateUnsigned(reportId, {
        report_id: reportId,
        template_code: templateCode,
        cod_caja: codCaja,
        cod_archivo: codArchivo,
        periodo,
        anio,
        records: rowData,
      });
      setXmlHash(resp.data.sha256_hash);
      showSuccess("XML generado correctamente");
    } catch {
      showError("Error al generar XML");
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadXml = async () => {
    try {
      const resp = await signingAPI.downloadXml(reportId);
      const url = URL.createObjectURL(new Blob([resp.data], { type: "application/xml" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `reporte_${reportId}.xml`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      showError("Error al descargar XML");
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setSignedFile(file);
    setVerifyResult(null);
    if (file) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setSignedContent(ev.target?.result as string);
      };
      reader.readAsText(file);
    }
  };

  const handleVerify = async () => {
    if (!signedFile) return;
    setLoading(true);
    try {
      const resp = await signingAPI.verifyUpload(reportId, signedFile);
      setVerifyResult(resp.data);
    } catch {
      showError("Error al verificar firma");
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmLocal = async () => {
    if (!signedContent || !verifyResult?.is_valid) return;
    setLoading(true);
    try {
      await signingAPI.confirmLocal(reportId, {
        report_id: reportId,
        signed_xml_content: signedContent,
        signature_hash: verifyResult.extracted_hash,
        certificate_info: null,
      });
      setLocalConfirmed(true);
      onSigned("local");
      showSuccess("Firma local confirmada y almacenada");
    } catch {
      showError("Error al confirmar firma local");
    } finally {
      setLoading(false);
    }
  };

  const handleCloudSign = async () => {
    setCloudStep("signing");
    setLoading(true);
    try {
      await signingAPI.cloudInit(reportId);
      setCloudStep("done");
      onSigned("cloud");
      showSuccess("Documento firmado con GSE exitosamente");
    } catch {
      setCloudStep("idle");
      showError("Error al firmar con GSE");
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadSignedXml = async () => {
    try {
      const resp = await signingAPI.downloadXml(reportId);
      const url = URL.createObjectURL(new Blob([resp.data], { type: "application/xml" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `reporte_${reportId}_firmado.xml`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      showError("Error al descargar XML firmado");
    }
  };

  return (
    <div className="space-y-5">
      {/* Seleccion de metodo */}
      <div>
        <h3 className="text-sm font-semibold text-slate-900 mb-3">Metodo de Firmado</h3>
        <div className="grid grid-cols-3 gap-3">
          <button
            onClick={() => setMethod("none")}
            className={`p-4 rounded-xl border text-center transition-all ${
              method === "none"
                ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <FileText className="w-6 h-6 mx-auto mb-1 text-slate-600" />
            <p className="text-sm font-medium text-slate-900">Sin Firma</p>
            <p className="text-[10px] text-slate-500">Solo descarga XML</p>
          </button>
          <button
            onClick={() => setMethod("local")}
            className={`p-4 rounded-xl border text-center transition-all ${
              method === "local"
                ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <Upload className="w-6 h-6 mx-auto mb-1 text-slate-600" />
            <p className="text-sm font-medium text-slate-900">Firma Local</p>
            <p className="text-[10px] text-slate-500">Descargar &rarr; Firmar &rarr; Subir</p>
          </button>
          <button
            onClick={() => setMethod("cloud")}
            className={`p-4 rounded-xl border text-center transition-all ${
              method === "cloud"
                ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200"
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <Cloud className="w-6 h-6 mx-auto mb-1 text-slate-600" />
            <p className="text-sm font-medium text-slate-900">GSE Nube</p>
            <p className="text-[10px] text-slate-500">Firma automatica en la nube</p>
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 p-3 rounded-lg">
          <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
          <span className="text-sm text-red-700">{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 p-3 rounded-lg">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          <span className="text-sm text-emerald-700">{success}</span>
        </div>
      )}

      {/* Opcion 1: Sin Firma */}
      {method === "none" && (
        <div className="space-y-4">
          <div className="bg-slate-50 rounded-xl p-5 text-center">
            <FileText className="w-10 h-10 text-slate-400 mx-auto mb-2" />
            <p className="text-sm text-slate-600">
              El reporte se generara sin firma digital. Puede descargar el XML directamente.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={handleGenerateXml}
              disabled={loading || !!xmlHash}
              className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              {xmlHash ? "XML Generado" : "Generar XML"}
            </button>
            {xmlHash && (
              <button
                onClick={handleDownloadXml}
                className="flex items-center gap-2 px-4 py-3 border border-slate-300 rounded-xl text-sm font-semibold hover:bg-slate-50"
              >
                <Download className="w-4 h-4" /> Descargar
              </button>
            )}
          </div>
          {xmlHash && (
            <div className="text-xs text-slate-500 text-center">
              SHA-256: <span className="font-mono text-slate-700">{xmlHash}</span>
            </div>
          )}
        </div>
      )}

      {/* Opcion 2: Firma Local */}
      {method === "local" && (
        <div className="space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-amber-800">
                <p className="font-medium mb-1">Proceso de firma local:</p>
                <ol className="list-decimal list-inside space-y-1 text-amber-700">
                  <li>Genere y descargue el XML original</li>
                  <li>Firmelo en su PC con su certificado digital (.p12)</li>
                  <li>Use herramientas como XMLSigner, OpenSSL o Adobe</li>
                  <li>Sube el archivo firmado (.xml, .p7s, .p7z)</li>
                </ol>
              </div>
            </div>
          </div>

          <div className="flex gap-3">
            <button
              onClick={handleGenerateXml}
              disabled={loading || !!xmlHash}
              className="flex items-center gap-2 px-4 py-3 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              {xmlHash ? "Listo" : "1. Generar XML"}
            </button>
            {xmlHash && (
              <button
                onClick={handleDownloadXml}
                className="flex items-center gap-2 px-4 py-3 border border-slate-300 rounded-xl text-sm font-semibold hover:bg-slate-50"
              >
                <Download className="w-4 h-4" /> 2. Descargar XML
              </button>
            )}
          </div>

          {xmlHash && (
            <>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">
                  3. Subir archivo firmado
                </label>
                <input
                  type="file"
                  accept=".xml,.p7s,.p7z,.sig"
                  onChange={handleFileSelect}
                  className="w-full text-sm file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                />
              </div>

              {signedFile && !verifyResult && (
                <button
                  onClick={handleVerify}
                  disabled={loading}
                  className="flex items-center justify-center gap-2 px-4 py-3 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                  4. Verificar Integridad
                </button>
              )}

              {verifyResult && (
                <div className={`p-4 rounded-xl border ${
                  verifyResult.is_valid
                    ? "bg-emerald-50 border-emerald-200"
                    : "bg-red-50 border-red-200"
                }`}>
                  <div className="flex items-center gap-2 mb-2">
                    {verifyResult.is_valid
                      ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      : <XCircle className="w-5 h-5 text-red-600" />
                    }
                    <span className={`font-semibold ${
                      verifyResult.is_valid ? "text-emerald-800" : "text-red-800"
                    }`}>
                      {verifyResult.is_valid ? "Firma verificada correctamente" : "Error de integridad"}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                    <div className="text-slate-600">Hash original:</div>
                    <div className="text-slate-900 truncate">{verifyResult.original_hash}</div>
                    <div className="text-slate-600">Hash firmado:</div>
                    <div className="text-slate-900 truncate">{verifyResult.extracted_hash}</div>
                  </div>
                  {verifyResult.is_valid && !localConfirmed && (
                    <button
                      onClick={handleConfirmLocal}
                      disabled={loading}
                      className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      Confirmar y Guardar Firma
                    </button>
                  )}
                  {localConfirmed && (
                    <div className="mt-3 flex items-center gap-2 text-emerald-700 text-sm font-medium">
                      <CheckCircle2 className="w-4 h-4" /> Firma guardada en el sistema
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Opcion 3: Firma en Nube GSE */}
      {method === "cloud" && (
        <div className="space-y-4">
          <div className="bg-slate-50 rounded-xl p-5 text-center">
            <Cloud className="w-10 h-10 text-indigo-400 mx-auto mb-2" />
            <p className="text-sm text-slate-600">
              El documento sera firmado digitalmente a traves del servicio en la nube de GSE
              (Gestion de Seguridad Electronica). Se aplicara firma XAdES con sellado de tiempo TSA.
            </p>
          </div>

          <div className="flex gap-3">
            <button
              onClick={handleGenerateXml}
              disabled={loading || !!xmlHash}
              className="flex items-center gap-2 px-4 py-3 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
              {xmlHash ? "XML Listo" : "Generar XML"}
            </button>
            {xmlHash && cloudStep === "idle" && (
              <button
                onClick={handleCloudSign}
                disabled={loading}
                className="flex items-center gap-2 px-4 py-3 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Cloud className="w-4 h-4" />}
                Firmar con GSE
              </button>
            )}
          </div>

          {xmlHash && (
            <>
              {cloudStep === "signing" && (
                <div className="flex items-center gap-3 p-4 bg-indigo-50 border border-indigo-200 rounded-xl">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                  <div>
                    <p className="text-sm font-medium text-indigo-800">Firmando con GSE...</p>
                    <p className="text-xs text-indigo-600">Aplicando firma XAdES y sello de tiempo TSA</p>
                  </div>
                </div>
              )}
              {cloudStep === "done" && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <div className="flex items-center gap-2 mb-2">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    <span className="font-semibold text-emerald-800">Documento firmado exitosamente con GSE</span>
                  </div>
                  <div className="text-xs text-emerald-700 space-y-1">
                    <p>Firma: XAdES con sello de tiempo TSA</p>
                    <p>Validez legal: Ley 527/1999 y Decreto 2364/2012</p>
                  </div>
                  <button
                    onClick={handleDownloadSignedXml}
                    className="mt-3 flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-semibold hover:bg-emerald-700"
                  >
                    <Download className="w-4 h-4" /> Descargar XML Firmado
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
