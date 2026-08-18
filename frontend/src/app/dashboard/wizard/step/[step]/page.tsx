"use client";

import React, { useEffect, useState } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useWizard } from "@/components/wizard/WizardContext";
import {
  ArrowLeft, ArrowRight, CheckCircle2, AlertCircle,
  Loader2, Send, Upload, FileText, Database,
  ShieldCheck, Settings, BarChart3,
} from "lucide-react";
import { DataGridWeb } from "@/components/DataGridWeb";
import { columnConfigAPI, consolidationAPI, workflowAPI, regulatorySpecAPI, wizardAPI } from "@/lib/api";
import SigningPanel from "@/components/signing/SigningPanel";
import type { ColumnValidation } from "@/types/column-config";

const FALLBACK_CONFIGS: ColumnValidation[] = [
  { field: "entidad", header_name: "Entidad", required: true, default_value: "" },
  { field: "tipo_aporte", header_name: "Tipo Aporte", required: true, default_value: "1", validation: { type: "enum", params: { allowed_values: ["1", "2", "3"] } } },
  { field: "num_afiliados", header_name: "No. Afiliados", required: true, default_value: 0, validation: { type: "numeric_range", params: { min: 0, max: 999999 } } },
  { field: "aporte_total", header_name: "Aporte Total", required: true, default_value: 0, validation: { type: "numeric_range", params: { min: 0, max: 999999999999 } } },
  { field: "razon_social", header_name: "Razon Social", required: true, default_value: "", validation: { type: "text_length", params: { min_length: 2, max_length: 100 } } },
  { field: "nit", header_name: "NIT", required: true, default_value: "", validation: { type: "regex_pattern", params: { pattern: "^\\d{9}-\\d$" } } },
];

const STEP_LABELS = ["", "Seleccionar Reporte", "Configurar Columnas", "Cargar Datos", "Validar y Consolidar", "Revisar y Enviar"];
const STEP_ICONS = ["", FileText, Settings, Upload, BarChart3, Send];

export default function WizardStepPage() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const stepNum = Number(params.step) || 1;
  const wid = searchParams.get("wid");
  const { state, setStep, setRowData, setValidationErrors, setConsolidated, setReconciled, setXmlGenerated, setSigned, saveStep, finishWizard, loadWizard } = useWizard();

  const [loading, setLoading] = useState(false);
  const [columnConfigs, setColumnConfigs] = useState<ColumnValidation[]>(FALLBACK_CONFIGS);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [controlTotal, setControlTotal] = useState("1000000");
  const [file, setFile] = useState<File | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [observations, setObservations] = useState("");

  useEffect(() => {
    if (wid) {
      loadWizard(wid);
    }
  }, [wid]);

  useEffect(() => {
    setStep(stepNum);
    if (stepNum >= 2 && state.template_code) loadColumnConfigs();
  }, [stepNum, state.template_code]);

  const loadColumnConfigs = async () => {
    // Las columnas reales del reporte vienen del catalogo regulatorio (RegulatoryFieldSpec),
    // que es el que tiene los campos oficiales de la circular (16/28/27 segun el reporte).
    // El modulo generico "Column Config" (columnConfigAPI) es para personalizaciones
    // adicionales por caja de compensacion, no para definir la estructura base del reporte.
    try {
      const resp = await regulatorySpecAPI.getStructure(state.template_code);
      const fields = resp.data?.fields || [];
      if (fields.length === 0) throw new Error("Sin campos en el catalogo regulatorio");
      const mapped: ColumnValidation[] = fields.map((f: any) => ({
        field: f.field_name,
        header_name: f.field_label,
        data_type: f.data_type === "NUMERICO" ? "decimal" : f.data_type === "FECHA" ? "date" : "string",
        required: f.is_required,
        default_value: "",
        validation: f.max_length
          ? { type: "text_length", params: { max_length: f.max_length } }
          : undefined,
      }));
      setColumnConfigs(mapped);
    } catch {
      try {
        const resp = await columnConfigAPI.getByTemplate(state.template_code);
        setColumnConfigs(resp.data.columns);
      } catch {
        setColumnConfigs(FALLBACK_CONFIGS);
      }
    }
  };

  const columns = columnConfigs.map((c) => ({
    headerName: c.header_name,
    field: c.field,
    editable: c.editable !== false,
    width: c.width || 150,
  }));

  const handleStepAction = async (nextStep: number) => {
    setError(null);
    if (stepNum === 1) {
      // Validar que haya wizard_id
      if (!state.wizard_id) {
        setError("Debe iniciar el wizard desde la pagina principal");
        return;
      }
    }
    if (stepNum === 3) {
      if (state.rowData.length === 0) {
        setError("Debe cargar al menos un registro antes de continuar");
        return;
      }
    }
    if (stepNum === 4) {
      if (!state.consolidated) {
        setError("Debe ejecutar la consolidacion antes de continuar");
        return;
      }
      if (!state.reconciled) {
        setError("Debe ejecutar el cuadre contable antes de continuar");
        return;
      }
    }
    setLoading(true);
    try {
      await saveStep(stepNum);
      if (nextStep > 5) return;
      router.push(`/dashboard/wizard/step/${nextStep}?wid=${state.wizard_id}`);
    } catch (e: any) {
      setError(e?.message || "Error al guardar paso");
    } finally {
      setLoading(false);
    }
  };

  const handleUploadFile = async () => {
    if (!file) return;
    setUploadingFile(true);
    setError(null);
    try {
      const resp = await wizardAPI.parseFile(file);
      const rows = (resp.data?.rows || []).map((row: any, i: number) => ({ id: Date.now() + i, ...row }));
      setRowData([...state.rowData, ...rows]);
      setSuccessMsg(`${rows.length} fila(s) cargadas desde '${file.name}'`);
      setFile(null);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error leyendo el archivo");
    } finally {
      setUploadingFile(false);
    }
  };

  const handleConsolidate = async () => {
    if (!state.wizard_id) return;
    setLoading(true);
    try {
      const resp = await consolidationAPI.aggregate({
        template_code: state.template_code,
        period: `${state.anio}-${state.periodo}`,
        group_by_keys: ["entidad", "tipo_aporte"],
        sum_columns: ["aporte_total", "num_afiliados"],
      });
      setConsolidated(true);
      setSuccessMsg(`Consolidacion ejecutada: ${resp.data.rows_consolidated} registros agrupados`);
    } catch {
      setError("Error al ejecutar consolidacion");
    } finally {
      setLoading(false);
    }
  };

  const handleReconcile = async () => {
    if (!state.wizard_id) return;
    setLoading(true);
    try {
      const total = parseFloat(controlTotal) || 0;
      const resp = await consolidationAPI.reconcile(state.wizard_id, total);
      setReconciled(true, 0);
      setSuccessMsg(resp.data.message);
    } catch (e: any) {
      const detail = e?.response?.data?.detail;
      if (detail?.is_squared === false) {
        setReconciled(false, detail.difference_delta);
        setError(detail.message);
      } else {
        setError("Error al ejecutar cuadre contable");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateXML = async () => {
    if (!state.wizard_id) return;
    setLoading(true);
    try {
      await workflowAPI.generateXML({
        report_id: state.wizard_id,
        template_code: state.template_code,
        cod_caja: state.cod_caja,
        cod_archivo: state.cod_archivo,
        periodo: state.periodo,
        anio: state.anio,
        records: state.rowData,
      });
      setXmlGenerated(true);
      setSuccessMsg("XML generado con nomenclatura oficial");
    } catch {
      setError("Error al generar XML");
    } finally {
      setLoading(false);
    }
  };

  const handleFinish = async () => {
    setLoading(true);
    try {
      await finishWizard();
      setSuccessMsg("Reporte enviado a aprobacion correctamente");
      setTimeout(() => router.push("/dashboard/reports"), 2000);
    } catch {
      setError("Error al enviar a aprobacion");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (successMsg) {
      const t = setTimeout(() => setSuccessMsg(null), 4000);
      return () => clearTimeout(t);
    }
  }, [successMsg]);

  const StepIcon = STEP_ICONS[stepNum] || FileText;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center">
            <StepIcon className="w-5 h-5 text-indigo-600" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Paso {stepNum}: {STEP_LABELS[stepNum]}</h2>
            <p className="text-sm text-slate-500">
              {stepNum === 1 && "Confirma los datos del reporte a diligenciar"}
              {stepNum === 2 && "Revisa las columnas y reglas de validacion configuradas"}
              {stepNum === 3 && "Carga los datos mediante Web Grid, Excel o BD Externa"}
              {stepNum === 4 && "Ejecuta validaciones, consolidacion y cuadre contable"}
              {stepNum === 5 && "Revisa el resumen, firma digitalmente y envia a aprobacion"}
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-center gap-2 bg-red-50 border border-red-200 p-3 rounded-lg">
            <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span className="text-sm text-red-700">{error}</span>
          </div>
        )}
        {successMsg && (
          <div className="mb-4 flex items-center gap-2 bg-emerald-50 border border-emerald-200 p-3 rounded-lg">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span className="text-sm text-emerald-700">{successMsg}</span>
          </div>
        )}

        {/* PASO 1: Confirmar Reporte */}
        {stepNum === 1 && (
          <div className="space-y-5">
            <div className="bg-slate-50 rounded-xl p-5 grid grid-cols-2 md:grid-cols-4 gap-4">
              <div><span className="text-xs text-slate-500">Template</span><p className="font-medium text-slate-900">{state.template_code}</p></div>
              <div><span className="text-xs text-slate-500">Cod. Caja</span><p className="font-medium text-slate-900">{state.cod_caja}</p></div>
              <div><span className="text-xs text-slate-500">Periodo</span><p className="font-medium text-slate-900">{state.anio}-{state.periodo}</p></div>
              <div><span className="text-xs text-slate-500">Estado</span><p className="font-medium text-slate-900">{state.status}</p></div>
            </div>
          </div>
        )}

        {/* PASO 2: Configurar Columnas */}
        {stepNum === 2 && (
          <div className="space-y-4">
            <div className="flex justify-between">
              <p className="text-sm text-slate-600">{columnConfigs.length} columnas configuradas</p>
              <Link href="/dashboard/admin/column-config" className="text-sm text-indigo-600 hover:text-indigo-800 font-medium">
                Ir a Configuracion
              </Link>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {columnConfigs.map((c, i) => (
                <div key={i} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <div className="w-7 h-7 rounded-md bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center">{i + 1}</div>
                  <div className="flex-1">
                    <p className="font-medium text-slate-900 text-sm">{c.header_name} ({c.field})</p>
                    <div className="flex gap-1 mt-0.5">
                      {c.required && <span className="text-[10px] px-1.5 py-0.5 bg-red-50 text-red-600 rounded">Requerido</span>}
                      {c.validation?.type && c.validation.type !== "required" && (
                        <span className="text-[10px] px-1.5 py-0.5 bg-blue-50 text-blue-600 rounded">{c.validation.type}</span>
                      )}
                      {c.default_value !== null && c.default_value !== "" && (
                        <span className="text-[10px] px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded">Default: {String(c.default_value)}</span>
                      )}
                    </div>
                  </div>
                  {c.validation ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <AlertCircle className="w-4 h-4 text-amber-500" />}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PASO 3: Carga de Datos */}
        {stepNum === 3 && (
          <div className="space-y-5">
            <div className="flex gap-3">
              <div className="flex-1 border-2 border-dashed border-slate-300 rounded-xl p-6 text-center hover:border-indigo-400 transition-colors">
                <input id="excel-input" type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                <div className="cursor-pointer" onClick={() => document.getElementById("excel-input")?.click()}>
                  <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm text-slate-600 font-medium">Excel / CSV</p>
                  <p className="text-xs text-slate-400">{file ? file.name : "Click para seleccionar archivo"}</p>
                </div>
                {file && (
                  <button
                    onClick={handleUploadFile}
                    disabled={uploadingFile}
                    className="mt-3 w-full px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {uploadingFile ? "Cargando..." : "Cargar a la grilla"}
                  </button>
                )}
              </div>
              <Link href="/dashboard/ingestion/external-db" className="flex-1 border-2 border-slate-300 rounded-xl p-6 text-center hover:border-indigo-400 transition-colors">
                <Database className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm text-slate-600 font-medium">BD Externa</p>
                <p className="text-xs text-slate-400">Conectar y extraer datos</p>
              </Link>
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <h3 className="text-sm font-semibold text-slate-900">Captura Manual (Web Grid)</h3>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      const newRow: Record<string, any> = { id: Date.now() };
                      for (const c of columnConfigs) newRow[c.field] = c.default_value ?? "";
                      setRowData([...state.rowData, newRow]);
                    }}
                    className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50">+ Fila</button>
                  <button onClick={() => { if (state.rowData.length > 0) setRowData(state.rowData.slice(0, -1)) }}
                    className="px-3 py-1.5 border border-red-300 text-red-600 rounded-lg text-xs font-medium hover:bg-red-50">- Eliminar</button>
                </div>
              </div>
              <DataGridWeb
                rowData={state.rowData}
                columnDefs={columns}
                onCellValueChanged={(e) => {
                  const newData = [...state.rowData];
                  const idx = newData.findIndex((r) => r.id === e.data.id);
                  if (idx !== -1) { newData[idx] = { ...e.data }; setRowData(newData); }
                }}
                columnConfigs={columnConfigs}
                onValidationErrors={setValidationErrors}
              />
              <p className="text-xs text-slate-400 text-center mt-2">{state.rowData.length} registros cargados</p>
            </div>
          </div>
        )}

        {/* PASO 4: Validar y Consolidar */}
        {stepNum === 4 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className={`p-5 rounded-xl border ${state.consolidated ? "bg-emerald-50 border-emerald-200" : "bg-slate-50 border-slate-200"}`}>
                <div className="flex items-center gap-2 mb-2">
                  {state.consolidated ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <AlertCircle className="w-5 h-5 text-amber-600" />}
                  <h3 className="font-semibold text-slate-900">Consolidacion</h3>
                </div>
                <p className="text-sm text-slate-600 mb-3">Agrupa registros por entidad y tipo de aporte</p>
                <button onClick={handleConsolidate} disabled={loading || state.consolidated}
                  className="w-full px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                  {loading ? "Ejecutando..." : state.consolidated ? "Completado" : "Ejecutar Consolidacion"}
                </button>
              </div>

              <div className={`p-5 rounded-xl border ${state.reconciled ? "bg-emerald-50 border-emerald-200" : "bg-slate-50 border-slate-200"}`}>
                <div className="flex items-center gap-2 mb-2">
                  {state.reconciled ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <AlertCircle className="w-5 h-5 text-amber-600" />}
                  <h3 className="font-semibold text-slate-900">Cuadre Contable</h3>
                </div>
                <div className="mb-3">
                  <label className="text-xs text-slate-500">Total Contabilidad (Semilla)</label>
                  <input type="number" value={controlTotal} onChange={(e) => setControlTotal(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm mt-1" />
                </div>
                <button onClick={handleReconcile} disabled={loading || !state.consolidated || state.reconciled}
                  className="w-full px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                  {loading ? "Validando..." : state.reconciled ? "Delta = $0" : "Validar Cuadre"}
                </button>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <h3 className="font-semibold text-slate-900 mb-3">Estado de Validaciones</h3>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm">
                    {state.rowData.length > 0 ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <AlertCircle className="w-4 h-4 text-slate-400" />}
                    <span>Datos cargados ({state.rowData.length} registros)</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    {state.validationErrors.length === 0 && state.rowData.length > 0 ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : state.rowData.length > 0 ? <AlertCircle className="w-4 h-4 text-red-500" /> : <AlertCircle className="w-4 h-4 text-slate-400" />}
                    <span>Validaciones: {state.validationErrors.length} errores</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    {state.consolidated ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <AlertCircle className="w-4 h-4 text-slate-400" />}
                    <span>Consolidacion ejecutada</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    {state.reconciled ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <AlertCircle className="w-4 h-4 text-slate-400" />}
                    <span>Cuadre contable {state.reconciled ? "OK" : "pendiente"}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PASO 5: Revision y Envio */}
        {stepNum === 5 && (
          <div className="space-y-5">
            <div className="bg-slate-50 rounded-xl p-6 grid grid-cols-2 md:grid-cols-4 gap-6">
              <div>
                <span className="text-xs text-slate-500">Template</span>
                <p className="text-lg font-bold text-slate-900">{state.template_code}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500">Registros</span>
                <p className="text-lg font-bold text-slate-900">{state.rowData.length}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500">Estado</span>
                <p className="text-lg font-bold text-emerald-600">{state.status}</p>
              </div>
              <div>
                <span className="text-xs text-slate-500">Delta Contable</span>
                <p className={`text-lg font-bold ${state.delta === 0 ? "text-emerald-600" : "text-red-600"}`}>
                  ${state.delta.toFixed(2)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-center gap-2 p-4 bg-white border border-slate-200 rounded-xl">
                {state.consolidated ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertCircle className="w-5 h-5 text-amber-500" />}
                <span className="text-sm font-medium">Consolidacion</span>
              </div>
              <div className="flex items-center gap-2 p-4 bg-white border border-slate-200 rounded-xl">
                {state.reconciled ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertCircle className="w-5 h-5 text-amber-500" />}
                <span className="text-sm font-medium">Cuadre Contable</span>
              </div>
              <div className="flex items-center gap-2 p-4 bg-white border border-slate-200 rounded-xl">
                {state.xml_generated ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertCircle className="w-5 h-5 text-amber-500" />}
                <span className="text-sm font-medium">XML Generado</span>
              </div>
              <div className="flex items-center gap-2 p-4 bg-white border border-slate-200 rounded-xl">
                {state.signed ? <CheckCircle2 className="w-5 h-5 text-emerald-500" /> : <AlertCircle className="w-5 h-5 text-amber-500" />}
                <span className="text-sm font-medium">Firma Digital</span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 mb-4">Firma Digital</h3>
              {state.wizard_id && (
                <SigningPanel
                  reportId={state.wizard_id}
                  templateCode={state.template_code}
                  periodo={state.periodo}
                  anio={state.anio}
                  codCaja={state.cod_caja}
                  codArchivo={state.cod_archivo}
                  rowData={state.rowData}
                  onSigned={(method) => {
                    setXmlGenerated(true);
                    setSigned(true);
                    setSuccessMsg(`Firma ${method === "cloud" ? "en la nube (GSE)" : method === "local" ? "local" : "sin firma"} completada`);
                  }}
                />
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Observaciones (opcional)</label>
              <textarea value={observations} onChange={(e) => setObservations(e.target.value)}
                rows={3} className="w-full px-4 py-3 border border-slate-300 rounded-xl text-sm"
                placeholder="Notas para el revisor..." />
            </div>

            <button onClick={handleFinish} disabled={loading}
              className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50">
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
              {loading ? "Enviando..." : "Enviar a Aprobacion (EN_REVISION)"}
            </button>
          </div>
        )}
      </div>

      {/* Botones de navegacion */}
      <div className="flex justify-between">
        {stepNum > 1 ? (
          <Link href={`/dashboard/wizard/step/${stepNum - 1}?wid=${state.wizard_id}`}
            className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4" /> Anterior
          </Link>
        ) : (
          <Link href="/dashboard/wizard"
            className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50">
            <ArrowLeft className="w-4 h-4" /> Volver
          </Link>
        )}

        {stepNum < 5 ? (
          <button onClick={() => handleStepAction(stepNum + 1)} disabled={loading}
            className="flex items-center gap-2 px-6 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
            {loading ? "Guardando..." : "Siguiente"} <ArrowRight className="w-4 h-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
