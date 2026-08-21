"use client";

import React, { useEffect, useState } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useWizard } from "@/components/wizard/WizardContext";
import {
  ArrowLeft, ArrowRight, CheckCircle2, AlertCircle,
  Loader2, Send, Upload, FileText,
  ShieldCheck, Settings, BarChart3,
} from "lucide-react";
import { columnConfigAPI, regulatorySpecAPI, multiSourceAPI } from "@/lib/api";
import SigningPanel from "@/components/signing/SigningPanel";
import SourceLoader from "@/components/multi-source/SourceLoader";
import LiveStats from "@/components/multi-source/LiveStats";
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
  const { state, setStep, setRowData, setConsolidated, setReconciled, setXmlGenerated, setSigned, saveStep, finishWizard, loadWizard } = useWizard();

  const [loading, setLoading] = useState(false);
  const [columnConfigs, setColumnConfigs] = useState<ColumnValidation[]>(FALLBACK_CONFIGS);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [observations, setObservations] = useState("");

  // El motor de ingesta/consolidacion es el mismo que usa la pantalla de Consolidacion
  // (multi-source): el wizard solo scopea report_code/period al reporte que se esta
  // diligenciando, para no duplicar la logica de cruce, homologacion y validacion.
  const reportCode = state.template_code;
  const period = `${state.anio}-${state.periodo}`;

  const [msSources, setMsSources] = useState<any>(null);
  const [msCompleteness, setMsCompleteness] = useState<any>(null);
  const [msKeyFields, setMsKeyFields] = useState<string[]>([]);
  const [msConsolidating, setMsConsolidating] = useState(false);
  const [msCompletionSummary, setMsCompletionSummary] = useState<any>(null);
  const [msReconcileField, setMsReconcileField] = useState("");
  const [msControlTotal, setMsControlTotal] = useState("1000000");
  const [msReconciling, setMsReconciling] = useState(false);
  const [msReconcileResult, setMsReconcileResult] = useState<any>(null);

  const refreshMsStatus = async () => {
    if (!reportCode || !period) return;
    try {
      const [srcRes, compRes] = await Promise.all([
        multiSourceAPI.getSources(reportCode, period),
        multiSourceAPI.getCompleteness(reportCode, period),
      ]);
      setMsSources(srcRes.data);
      setMsCompleteness(compRes.data);
    } catch {
      // sin fuentes cargadas todavia, se deja en null
    }
  };

  useEffect(() => {
    if (stepNum === 3 || stepNum === 4) refreshMsStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepNum, reportCode, period]);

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
      if (!msSources || msSources.total_raw_records === 0) {
        setError("Debe cargar al menos una fuente de datos antes de continuar");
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

  const toggleMsKeyField = (name: string) => {
    setMsKeyFields((kf) => (kf.includes(name) ? kf.filter((f) => f !== name) : [...kf, name]));
  };

  const handleMsConsolidate = async () => {
    if (msKeyFields.length === 0) {
      setError("Selecciona al menos un campo llave para cruzar los registros (ej. Tipo y Numero de Identificacion)");
      return;
    }
    setMsConsolidating(true);
    setError(null);
    try {
      const res = await multiSourceAPI.consolidate(reportCode, period, msKeyFields);
      setConsolidated(true);
      setSuccessMsg(
        `Consolidado: ${res.data.consolidated_records} registro(s) (${res.data.valid_records} validos, ${res.data.invalid_records} con errores)`
      );
      // Los registros validos consolidados alimentan el resumen (Paso 5) y la firma digital,
      // que necesita los datos finales del reporte, no la fuente cruda.
      const viewRes = await multiSourceAPI.getView(reportCode, period);
      setRowData(viewRes.data.records.filter((r: any) => r.is_valid).map((r: any, i: number) => ({ id: i, ...r.data })));
      const summaryRes = await multiSourceAPI.getCompletionSummary(reportCode, period);
      setMsCompletionSummary(summaryRes.data);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error consolidando");
    } finally {
      setMsConsolidating(false);
    }
  };

  const handleMsReconcile = async () => {
    if (!msReconcileField || !msControlTotal) {
      setError("Selecciona el campo y el total de control");
      return;
    }
    setMsReconciling(true);
    setError(null);
    try {
      const res = await multiSourceAPI.reconcile(reportCode, period, msReconcileField, parseFloat(msControlTotal));
      setMsReconcileResult(res.data);
      setReconciled(res.data.is_squared, res.data.difference_delta);
      if (res.data.is_squared) setSuccessMsg(res.data.message);
      else setError(res.data.message);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error en el cuadre contable");
    } finally {
      setMsReconciling(false);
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

        {/* PASO 3: Carga de Datos (motor multi-fuente, igual que Consolidacion) */}
        {stepNum === 3 && (
          <div className="space-y-5">
            <SourceLoader
              reportCode={reportCode}
              period={period}
              sources={msSources}
              fields={columnConfigs.map((c) => ({
                field_name: c.field,
                field_label: c.header_name,
                is_required: c.required,
                data_type: c.data_type === "decimal" ? "NUMERICO" : c.data_type === "date" ? "FECHA" : "ALFANUMERICO",
                max_length: c.validation?.params?.max_length ?? null,
              }))}
              onIngested={refreshMsStatus}
              pushToast={(kind, text) => (kind === "ok" ? setSuccessMsg(text) : setError(text))}
            />

            {msCompleteness && (
              <div className="pt-4 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Completitud por campo</p>
                <div className="max-h-56 overflow-y-auto space-y-1">
                  {msCompleteness.fields.map((f: any) => (
                    <div key={f.field_name} className="flex items-center gap-2 text-xs">
                      <span className={`w-44 truncate ${f.is_required ? "font-semibold text-slate-700" : "text-slate-500"}`}>{f.field_label}</span>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full ${f.coverage_pct === 100 ? "bg-emerald-500" : f.coverage_pct === 0 ? "bg-slate-300" : "bg-amber-500"}`}
                          style={{ width: `${f.coverage_pct}%` }}
                        />
                      </div>
                      <span className="w-10 text-right text-slate-400">{f.coverage_pct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <LiveStats
              reportCode={reportCode}
              period={period}
              fields={columnConfigs.map((c) => ({ field_name: c.field, field_label: c.header_name }))}
              refreshToken={msSources?.total_raw_records}
            />
          </div>
        )}

        {/* PASO 4: Validar y Consolidar (motor multi-fuente) */}
        {stepNum === 4 && (
          <div className="space-y-5">
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <h3 className="font-semibold text-slate-900 mb-2">Campos llave para cruzar las fuentes</h3>
              <p className="text-sm text-slate-500 mb-3">Selecciona los campos que identifican de forma unica cada registro (ej. Tipo y Numero de Identificacion).</p>
              <div className="flex flex-wrap gap-2 mb-3">
                {columnConfigs.map((c) => (
                  <button
                    key={c.field}
                    onClick={() => toggleMsKeyField(c.field)}
                    className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                      msKeyFields.includes(c.field) ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    {c.header_name}
                  </button>
                ))}
              </div>
              <button onClick={handleMsConsolidate} disabled={msConsolidating}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                {msConsolidating ? "Consolidando..." : "Ejecutar Consolidacion y Cruce"}
              </button>
            </div>

            {msCompletionSummary && (
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <h3 className="font-semibold text-slate-900 mb-2">Avance del diligenciamiento</h3>
                <p className="text-sm text-slate-600">
                  <strong>{msCompletionSummary.complete}</strong> de <strong>{msCompletionSummary.total}</strong> registros completos
                  {msCompletionSummary.incomplete > 0 && (
                    <> — <strong className="text-amber-600">{msCompletionSummary.incomplete}</strong> con campos faltantes (
                    <Link href="/dashboard/consolidation" className="text-indigo-600 hover:underline">completar en Consolidacion</Link>).</>
                  )}
                </p>
              </div>
            )}

            <LiveStats
              reportCode={reportCode}
              period={period}
              fields={columnConfigs.map((c) => ({ field_name: c.field, field_label: c.header_name }))}
              refreshToken={msCompletionSummary?.total}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className={`p-5 rounded-xl border ${state.reconciled ? "bg-emerald-50 border-emerald-200" : "bg-slate-50 border-slate-200"}`}>
                <div className="flex items-center gap-2 mb-2">
                  {state.reconciled ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <AlertCircle className="w-5 h-5 text-amber-600" />}
                  <h3 className="font-semibold text-slate-900">Cuadre Contable</h3>
                </div>
                <div className="grid grid-cols-2 gap-2 mb-3">
                  <div>
                    <label className="text-xs text-slate-500">Campo numerico</label>
                    <select value={msReconcileField} onChange={(e) => setMsReconcileField(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm mt-1">
                      <option value="">Seleccionar...</option>
                      {columnConfigs.filter((c) => c.data_type === "decimal").map((c) => (
                        <option key={c.field} value={c.field}>{c.header_name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">Total de control</label>
                    <input type="number" value={msControlTotal} onChange={(e) => setMsControlTotal(e.target.value)}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm mt-1" />
                  </div>
                </div>
                <button onClick={handleMsReconcile} disabled={msReconciling || !state.consolidated}
                  className="w-full px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50">
                  {msReconciling ? "Validando..." : state.reconciled ? `Cuadrado (delta $${state.delta.toFixed(2)})` : "Validar Cuadre"}
                </button>
              </div>

              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
                <h3 className="font-semibold text-slate-900 mb-3">Estado de Validaciones</h3>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-sm">
                    {msSources && msSources.total_raw_records > 0 ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <AlertCircle className="w-4 h-4 text-slate-400" />}
                    <span>Fuentes cargadas ({msSources?.total_raw_records || 0} registros)</span>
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
