"use client";

import React, { useEffect, useState } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useWizard } from "@/components/wizard/WizardContext";
import {
  ArrowLeft, ArrowRight, CheckCircle2, AlertCircle,
  Loader2, Send, Upload, FileText,
  ShieldCheck, Settings, BarChart3, FileSpreadsheet,
} from "lucide-react";
import { columnConfigAPI, regulatorySpecAPI, multiSourceAPI, getCurrentUserRole } from "@/lib/api";
import SigningPanel from "@/components/signing/SigningPanel";
import SourceLoader from "@/components/multi-source/SourceLoader";
import LiveStats from "@/components/multi-source/LiveStats";
import AllSourcesGrid from "@/components/multi-source/AllSourcesGrid";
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

  // Permisos reflejados en UI (el backend es quien realmente los exige en cada transicion/
  // endpoint -- esto solo evita que el usuario intente algo que de todos modos va a rechazarse).
  const userRole = React.useMemo(() => getCurrentUserRole(), []);
  const canSubmitToReview = userRole === "OPERADOR_AREA" || userRole === "ADMIN";
  const isEditableState = state.status === "BORRADOR" || state.status === "DEVUELTO";

  const [msSources, setMsSources] = useState<any>(null);
  const [msCompleteness, setMsCompleteness] = useState<any>(null);
  const [showAllSourcesGrid, setShowAllSourcesGrid] = useState(false);
  const [msKeyFields, setMsKeyFields] = useState<string[]>([]);
  const [msConsolidating, setMsConsolidating] = useState(false);
  const [msCompletionSummary, setMsCompletionSummary] = useState<any>(null);
  const [msReconcileField, setMsReconcileField] = useState("");
  const [msControlTotal, setMsControlTotal] = useState("1000000");
  const [msReconciling, setMsReconciling] = useState(false);
  const [msReconcileResult, setMsReconcileResult] = useState<any>(null);
  const [dependencies, setDependencies] = useState<any[] | null>(null);
  const [autoSourcesResult, setAutoSourcesResult] = useState<any>(null);
  const [autoSourcesRunning, setAutoSourcesRunning] = useState(false);
  const autoSourcesRanFor = React.useRef<string | null>(null);

  useEffect(() => {
    if (stepNum !== 1 || !reportCode || !period) return;
    multiSourceAPI.getDependencies(reportCode, period)
      .then((res) => setDependencies(res.data.dependencies || []))
      .catch(() => setDependencies(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepNum, reportCode, period]);

  useEffect(() => {
    // Al llegar al paso 1 con un reporte+periodo elegidos, se ejecutan solas las fuentes de
    // datos ya configuradas para ese reporte (si alguien configuro alguna en Admin > Plantillas
    // de Reporte) -- una sola vez por periodo, para no reconsultar cada vez que se repinta el
    // paso 1 (ej. al volver atras desde el paso 2).
    if (stepNum !== 1 || !reportCode || !period) return;
    const key = `${reportCode}|${period}`;
    if (autoSourcesRanFor.current === key) return;
    autoSourcesRanFor.current = key;
    setAutoSourcesRunning(true);
    multiSourceAPI.runDataSources(reportCode, period, true)
      .then((res) => setAutoSourcesResult(res.data))
      .catch(() => setAutoSourcesResult(null))
      .finally(() => setAutoSourcesRunning(false));
  }, [stepNum, reportCode, period]);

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
      if (msCompleteness?.unmapped_sources?.length) {
        setError(`Hay fuentes sin mapear: ${msCompleteness.unmapped_sources.join(", ")}. Mapealas antes de continuar.`);
        return;
      }
      if (msCompleteness?.required_fields_incomplete?.length) {
        const labels = msCompleteness.fields
          .filter((f: any) => msCompleteness.required_fields_incomplete.includes(f.field_name))
          .map((f: any) => f.field_label);
        setError(`Campos obligatorios incompletos: ${labels.join(", ")}`);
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

  const [remappingSource, setRemappingSource] = useState<string | null>(null);
  const handleAutoRemap = async (sourceType: string) => {
    setRemappingSource(sourceType);
    setError(null);
    try {
      const res = await multiSourceAPI.autoRemapSource(reportCode, period, sourceType);
      setSuccessMsg(`Fuente '${sourceType}' mapeada: ${res.data.mapped_columns} columna(s), ${res.data.remapped} registro(s)`);
      await refreshMsStatus();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "No se pudo mapear la fuente automaticamente");
    } finally {
      setRemappingSource(null);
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
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error al enviar a aprobacion");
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

            {autoSourcesRunning && (
              <div className="flex items-center gap-2 text-sm text-slate-500 bg-slate-50 rounded-xl p-3">
                <Loader2 className="w-4 h-4 animate-spin" /> Consultando fuentes de datos configuradas para este periodo...
              </div>
            )}
            {!autoSourcesRunning && autoSourcesResult && autoSourcesResult.sources_run > 0 && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4">
                <p className="text-sm font-semibold text-indigo-800 mb-2">
                  Fuentes de datos automaticas ({autoSourcesResult.sources_run})
                </p>
                <div className="space-y-1">
                  {autoSourcesResult.results.map((r: any, i: number) => (
                    <div key={i} className="flex items-center justify-between text-sm">
                      <span className="text-indigo-700">{r.label}</span>
                      {r.ok && r.skipped ? (
                        <span className="flex items-center gap-1 text-slate-500 font-medium">
                          <CheckCircle2 className="w-4 h-4" /> Ya cargada para este periodo
                        </span>
                      ) : r.ok ? (
                        <span className="flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-4 h-4" /> {r.inserted} registro(s) traidos
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-red-700 font-medium" title={r.error}>
                          <AlertCircle className="w-4 h-4" /> Error: {r.error}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {dependencies && dependencies.length > 0 && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                <p className="text-sm font-semibold text-amber-800 mb-2">
                  Este reporte depende de otros ya consolidados
                </p>
                <div className="space-y-1.5">
                  {dependencies.map((d) => (
                    <div key={d.report_code} className="flex items-center justify-between text-sm">
                      <span className="text-amber-700">
                        {d.report_code} ({d.label}) — para cruzar {d.label}
                      </span>
                      {d.is_consolidated ? (
                        <span className="flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-4 h-4" /> Consolidado ({d.consolidated_records} registros)
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-red-700 font-medium">
                          <AlertCircle className="w-4 h-4" /> Sin consolidar para {period} todavia
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                {dependencies.some((d) => !d.is_consolidated) && (
                  <p className="text-xs text-amber-600 mt-2">
                    Si avanzas sin consolidar estos reportes primero, el cruce de integridad referencial
                    rechazara los registros que no coincidan al validar.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* PASO 2: Configurar Columnas */}
        {stepNum === 2 && (
          <div className="space-y-4">
            <div className="flex justify-between">
              <p className="text-sm text-slate-600">{columnConfigs.length} columnas configuradas</p>
              <Link href="/dashboard/admin/regulatory-catalog" className="text-sm text-indigo-600 hover:text-indigo-800 font-medium">
                Ir al Catalogo Regulatorio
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
            {!isEditableState && (
              <div className="flex items-center gap-2 bg-slate-100 border border-slate-200 rounded-xl p-3 text-sm text-slate-600">
                <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
                Este reporte ya esta en estado <strong className="mx-1">{state.status}</strong> y fue enviado a flujo de aprobacion --
                los datos de origen quedan de solo lectura hasta que se devuelva o un administrador lo reabra.
              </div>
            )}
            {isEditableState && (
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
            )}

            {msCompleteness?.sources?.filter((src: any) => src.unmapped).map((src: any) => (
              <div key={src.source_type} className="flex items-start justify-between gap-3 bg-amber-50 border border-amber-200 rounded-lg p-3">
                <div className="text-xs text-amber-800">
                  <p className="font-semibold">
                    La fuente &quot;{src.source_type}&quot; ({src.records.toLocaleString("es-CO")} registros) no esta mapeada a los campos del reporte
                  </p>
                  <p className="mt-0.5">
                    Se cargo con sus encabezados originales ({src.unmapped_columns.slice(0, 4).join(", ")}
                    {src.unmapped_columns.length > 4 ? "..." : ""}), por eso la completitud aparece en 0%.
                  </p>
                </div>
                <button
                  onClick={() => handleAutoRemap(src.source_type)}
                  disabled={remappingSource === src.source_type}
                  className="shrink-0 px-3 py-1.5 bg-amber-600 text-white rounded-lg text-xs font-medium hover:bg-amber-700 disabled:opacity-50"
                >
                  {remappingSource === src.source_type ? "Mapeando..." : "Mapear ahora"}
                </button>
              </div>
            ))}

            {msCompleteness && (
              <div className="pt-4 border-t border-slate-100">
                {(() => {
                  const missing = msCompleteness.fields.filter((f: any) => f.is_required && f.coverage_pct < 100);
                  if (missing.length === 0) return null;
                  return (
                    <div className="mb-3 flex items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      <p className="text-xs text-amber-800">
                        Faltan datos en {missing.length} campo(s) requerido(s): {missing.slice(0, 4).map((f: any) => f.field_label).join(", ")}
                        {missing.length > 4 ? "..." : ""}. Completa cargando el Excel con la plantilla del reporte.
                      </p>
                    </div>
                  );
                })()}
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-slate-500 uppercase">Completitud por campo</p>
                  <button
                    onClick={() => setShowAllSourcesGrid(true)}
                    disabled={!msSources?.total_raw_records}
                    title="Ver y editar los registros de todas las fuentes en una hoja"
                    className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Ver
                  </button>
                </div>
                <div className="max-h-56 overflow-y-auto space-y-1">
                  {msCompleteness.fields.map((f: any) => (
                    <div
                      key={f.field_name}
                      className="flex items-center gap-2 text-xs"
                      title={Object.entries(f.by_source || {}).map(([k, v]) => `${k}: ${v}`).join(" | ")}
                    >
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

            {showAllSourcesGrid && msSources && (
              <AllSourcesGrid
                reportCode={reportCode}
                period={period}
                totalCount={msSources.total_raw_records}
                columnConfigs={columnConfigs}
                onClose={() => setShowAllSourcesGrid(false)}
                pushToast={(kind, text) => (kind === "ok" ? setSuccessMsg(text) : setError(text))}
              />
            )}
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

            {canSubmitToReview ? (
              <button onClick={handleFinish} disabled={loading}
                className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50">
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                {loading ? "Enviando..." : "Enviar a Aprobacion (EN_REVISION)"}
              </button>
            ) : (
              <p className="text-sm text-slate-400 text-center bg-slate-50 rounded-xl p-4">
                Tu rol no tiene permiso para enviar este reporte a aprobacion. Pide a un OPERADOR_AREA o ADMIN que lo haga.
              </p>
            )}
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
