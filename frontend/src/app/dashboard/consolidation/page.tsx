"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Boxes, Upload, CheckCircle2, XCircle, AlertTriangle, Layers, GitMerge,
  Loader2, RefreshCw, ChevronDown, ChevronRight, Database, Scale, Send, Filter,
  FileSpreadsheet, FileCode, History, FileUp, Terminal, ListOrdered, ClipboardCheck, Pencil, Check, X,
} from "lucide-react";
import { regulatorySpecAPI, multiSourceAPI, signingAPI, dataAssistantAPI } from "@/lib/api";
import { Field, inputCls, Spinner, ErrorBanner, ToastStack, type Toast } from "@/components/connector-ui";

type FieldSpec = {
  field_name: string;
  field_label: string;
  is_required: boolean;
  data_type: string;
  domain_category: string | null;
  fk_field_of_report_code: string | null;
};

type Structure = {
  code: string;
  name: string;
  fields: FieldSpec[];
};

export default function ConsolidationPage() {
  const [structures, setStructures] = useState<Structure[]>([]);
  const [loadingStructures, setLoadingStructures] = useState(true);
  const [reportCode, setReportCode] = useState("");
  const [period, setPeriod] = useState("01-2026");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const [error, setError] = useState("");

  const [sourceType, setSourceType] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [recordsJson, setRecordsJson] = useState("[\n  {\n    \n  }\n]");
  const [ingesting, setIngesting] = useState(false);

  const [sources, setSources] = useState<any>(null);
  const [completeness, setCompleteness] = useState<any>(null);
  const [consolidated, setConsolidated] = useState<any>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const [keyFields, setKeyFields] = useState<string[]>([]);
  const [consolidating, setConsolidating] = useState(false);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);

  const [pipelines, setPipelines] = useState<any[]>([]);
  const [etlPipelineTable, setEtlPipelineTable] = useState("");
  const [etlSourceType, setEtlSourceType] = useState("");
  const [etlSourceLabel, setEtlSourceLabel] = useState("");
  const [ingestingEtl, setIngestingEtl] = useState(false);

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadSourceType, setUploadSourceType] = useState("");
  const [uploadSourceLabel, setUploadSourceLabel] = useState("");
  const [uploading, setUploading] = useState(false);

  const [connections, setConnections] = useState<any[]>([]);
  const [sqlConnectionId, setSqlConnectionId] = useState("");
  const [sqlText, setSqlText] = useState("");
  const [sqlSourceType, setSqlSourceType] = useState("");
  const [sqlSourceLabel, setSqlSourceLabel] = useState("");
  const [sqlIngesting, setSqlIngesting] = useState(false);

  const [priorityRules, setPriorityRules] = useState<Record<string, string[]>>({});
  const [savingPriority, setSavingPriority] = useState(false);

  const [completionSummary, setCompletionSummary] = useState<any>(null);
  const [loadingCompletion, setLoadingCompletion] = useState(false);
  const [editingCell, setEditingCell] = useState<{ recordIdx: number; field: string } | null>(null);
  const [editValue, setEditValue] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [view, setView] = useState<any>(null);
  const [loadingView, setLoadingView] = useState(false);
  const [filterField, setFilterField] = useState("");
  const [filterValue, setFilterValue] = useState("");
  const [onlyInvalid, setOnlyInvalid] = useState(false);

  const [reconcileField, setReconcileField] = useState("");
  const [controlTotal, setControlTotal] = useState("");
  const [reconciling, setReconciling] = useState(false);
  const [reconcileResult, setReconcileResult] = useState<any>(null);

  const [codCaja, setCodCaja] = useState("CCF023");
  const [submitAnio, setSubmitAnio] = useState("2026");
  const [submitPeriodoMm, setSubmitPeriodoMm] = useState("01");
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<any>(null);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [downloadingXml, setDownloadingXml] = useState(false);

  const [history, setHistory] = useState<any>(null);

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  useEffect(() => {
    (async () => {
      setLoadingStructures(true);
      try {
        const res = await regulatorySpecAPI.listStructures();
        setStructures(res.data || []);
        if (res.data?.length) setReportCode(res.data[0].code);
      } catch (e: any) {
        setError(e?.response?.data?.detail || "Error cargando estructuras regulatorias");
      } finally {
        setLoadingStructures(false);
      }
    })();
    dataAssistantAPI.pipelines().then((res) => {
      setPipelines((res.data || []).filter((p: any) => p.cache_table));
    }).catch(() => {});
    dataAssistantAPI.connections().then((res) => {
      const list = Array.isArray(res.data) ? res.data : Array.isArray(res.data?.items) ? res.data.items : [];
      setConnections(list);
    }).catch(() => {});
  }, []);

  const structure = useMemo(() => structures.find((s) => s.code === reportCode) || null, [structures, reportCode]);

  useEffect(() => {
    setKeyFields([]);
    setSources(null);
    setCompleteness(null);
    setConsolidated(null);
    setView(null);
    setFilterField("");
    setFilterValue("");
    setReconcileResult(null);
    setSubmitResult(null);
    setCompletionSummary(null);
    if (reportCode) {
      multiSourceAPI.getPriorityRules(reportCode).then((res) => setPriorityRules(res.data || {})).catch(() => setPriorityRules({}));
    }
  }, [reportCode]);

  const refreshHistory = async () => {
    if (!reportCode) return;
    try {
      const res = await multiSourceAPI.getHistory(reportCode);
      setHistory(res.data);
    } catch {
      setHistory(null);
    }
  };

  useEffect(() => {
    if (reportCode) refreshHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportCode]);

  const refreshView = async () => {
    if (!reportCode || !period) return;
    setLoadingView(true);
    try {
      const res = await multiSourceAPI.getView(reportCode, period, {
        only_invalid: onlyInvalid || undefined,
        filter_field: filterField || undefined,
        filter_value: filterField ? filterValue : undefined,
      });
      setView(res.data);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error consultando el consolidado");
    } finally {
      setLoadingView(false);
    }
  };

  const refreshStatus = async () => {
    if (!reportCode || !period) return;
    setLoadingStatus(true);
    try {
      const [srcRes, compRes, consRes] = await Promise.all([
        multiSourceAPI.getSources(reportCode, period),
        multiSourceAPI.getCompleteness(reportCode, period),
        multiSourceAPI.getConsolidated(reportCode, period).catch(() => ({ data: null })),
      ]);
      setSources(srcRes.data);
      setCompleteness(compRes.data);
      setConsolidated(consRes.data);
      await Promise.all([refreshView(), refreshCompletionSummary()]);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error consultando estado");
    } finally {
      setLoadingStatus(false);
    }
  };

  const refreshCompletionSummary = async () => {
    if (!reportCode || !period) return;
    setLoadingCompletion(true);
    try {
      const res = await multiSourceAPI.getCompletionSummary(reportCode, period);
      setCompletionSummary(res.data);
    } catch {
      setCompletionSummary(null);
    } finally {
      setLoadingCompletion(false);
    }
  };

  useEffect(() => {
    if (reportCode && period) refreshStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportCode, period]);

  const handleIngestFromEtl = async () => {
    if (!etlPipelineTable) {
      pushToast("err", "Selecciona un pipeline de ETL Visual con tabla generada");
      return;
    }
    if (!etlSourceType.trim()) {
      pushToast("err", "Indica un tipo de fuente para este pipeline");
      return;
    }
    setIngestingEtl(true);
    try {
      const res = await multiSourceAPI.ingestFromEtl(reportCode, period, {
        source_type: etlSourceType,
        source_label: etlSourceLabel || null,
        cache_table: etlPipelineTable,
      });
      pushToast("ok", `${res.data.inserted} registro(s) traidos desde el pipeline`);
      refreshStatus();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error traendo datos del pipeline");
    } finally {
      setIngestingEtl(false);
    }
  };

  const handleReconcile = async () => {
    if (!reconcileField || !controlTotal) {
      pushToast("err", "Selecciona el campo y el total de control");
      return;
    }
    setReconciling(true);
    try {
      const res = await multiSourceAPI.reconcile(reportCode, period, reconcileField, parseFloat(controlTotal));
      setReconcileResult(res.data);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error en el cuadre contable");
    } finally {
      setReconciling(false);
    }
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setSubmitResult(null);
    try {
      const res = await multiSourceAPI.submit(reportCode, period, codCaja, submitAnio, submitPeriodoMm);
      setSubmitResult(res.data);
      pushToast("ok", `Reporte enviado a aprobacion (${res.data.records_sent} registros)`);
      refreshHistory();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error enviando el reporte a aprobacion");
    } finally {
      setSubmitting(false);
    }
  };

  const triggerBlobDownload = (data: BlobPart, filename: string, mime: string) => {
    const blob = new Blob([data], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadExcel = async (reportId: string) => {
    setDownloadingExcel(true);
    try {
      const res = await multiSourceAPI.downloadExcel(reportId);
      triggerBlobDownload(
        res.data,
        `${reportCode}_${period}.xlsx`,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
    } catch (e: any) {
      pushToast("err", "Error descargando el Excel");
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleDownloadXml = async (reportId: string) => {
    setDownloadingXml(true);
    try {
      const res = await signingAPI.downloadXml(reportId);
      triggerBlobDownload(res.data, `${reportCode}_${period}.xml`, "application/xml");
    } catch (e: any) {
      pushToast("err", "Error descargando el XML");
    } finally {
      setDownloadingXml(false);
    }
  };

  const handleIngest = async () => {
    let records: any[];
    try {
      records = JSON.parse(recordsJson);
      if (!Array.isArray(records)) throw new Error("Debe ser un arreglo de objetos");
    } catch (e: any) {
      pushToast("err", "El JSON de registros no es valido: " + e.message);
      return;
    }
    if (!sourceType.trim()) {
      pushToast("err", "Indica un tipo de fuente (ej. rrhh_manual, contabilidad)");
      return;
    }
    setIngesting(true);
    try {
      const res = await multiSourceAPI.ingestSource({
        report_code: reportCode,
        period,
        source_type: sourceType,
        source_label: sourceLabel || null,
        records,
      });
      pushToast("ok", `${res.data.inserted} registro(s) cargados desde '${sourceType}'`);
      setRecordsJson("[\n  {\n    \n  }\n]");
      refreshStatus();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error cargando la fuente");
    } finally {
      setIngesting(false);
    }
  };

  const handleUploadFile = async () => {
    if (!uploadFile) {
      pushToast("err", "Selecciona un archivo (.xlsx, .csv o .xml)");
      return;
    }
    if (!uploadSourceType.trim()) {
      pushToast("err", "Indica un tipo de fuente (ej. CONTABLE, GENESYS_2001A)");
      return;
    }
    setUploading(true);
    try {
      const res = await multiSourceAPI.ingestFromFile(reportCode, period, uploadSourceType, uploadSourceLabel, uploadFile);
      pushToast("ok", `${res.data.inserted} registro(s) cargados desde '${uploadFile.name}'`);
      setUploadFile(null);
      refreshStatus();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error cargando el archivo");
    } finally {
      setUploading(false);
    }
  };

  const handleIngestFromSql = async () => {
    if (!sqlConnectionId) {
      pushToast("err", "Selecciona una conexion");
      return;
    }
    if (!sqlText.trim()) {
      pushToast("err", "Escribe la consulta SQL");
      return;
    }
    if (!sqlSourceType.trim()) {
      pushToast("err", "Indica un tipo de fuente (ej. SQL_DIRECTA)");
      return;
    }
    setSqlIngesting(true);
    try {
      const res = await multiSourceAPI.ingestFromSql(reportCode, period, {
        source_type: sqlSourceType,
        source_label: sqlSourceLabel || undefined,
        connection_id: sqlConnectionId,
        sql: sqlText,
      });
      pushToast("ok", `${res.data.inserted} registro(s) cargados desde la consulta SQL`);
      refreshStatus();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error ejecutando la consulta");
    } finally {
      setSqlIngesting(false);
    }
  };

  const sourceTypesSeen: string[] = sources?.sources?.map((s: any) => s.source_type) || [];

  const setFieldPriority = (fieldName: string, order: string[]) => {
    setPriorityRules((p) => ({ ...p, [fieldName]: order }));
  };

  const toggleSourceInPriority = (fieldName: string, sourceType: string) => {
    const current = priorityRules[fieldName] || [];
    const next = current.includes(sourceType) ? current.filter((s) => s !== sourceType) : [...current, sourceType];
    setFieldPriority(fieldName, next);
  };

  const handleSavePriority = async () => {
    setSavingPriority(true);
    try {
      await multiSourceAPI.setPriorityRules(reportCode, priorityRules);
      pushToast("ok", "Reglas de prioridad guardadas — se aplicaran en cada consolidacion de este reporte");
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error guardando las reglas de prioridad");
    } finally {
      setSavingPriority(false);
    }
  };

  const startEditCell = (recordIdx: number, field: string, currentValue: any) => {
    setEditingCell({ recordIdx, field });
    setEditValue(currentValue != null ? String(currentValue) : "");
  };

  const handleSaveManualEdit = async () => {
    if (!editingCell || keyFields.length === 0) {
      pushToast("err", "Define primero los campos llave en 'Consolidar y cruzar' para poder ubicar el registro");
      return;
    }
    const record = view?.records?.[editingCell.recordIdx]?.data;
    if (!record) return;
    const keyValues: Record<string, any> = {};
    for (const kf of keyFields) keyValues[kf] = record[kf];

    setSavingEdit(true);
    try {
      await multiSourceAPI.manualOverride(reportCode, period, {
        key_fields: keyFields,
        key_values: keyValues,
        field_name: editingCell.field,
        value: editValue,
      });
      await multiSourceAPI.consolidate(reportCode, period, keyFields);
      pushToast("ok", `Campo '${editingCell.field}' corregido y re-consolidado`);
      setEditingCell(null);
      refreshStatus();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error guardando la correccion manual");
    } finally {
      setSavingEdit(false);
    }
  };

  const toggleKeyField = (name: string) => {
    setKeyFields((kf) => (kf.includes(name) ? kf.filter((f) => f !== name) : [...kf, name]));
  };

  const handleConsolidate = async () => {
    if (keyFields.length === 0) {
      pushToast("err", "Selecciona al menos un campo llave para agrupar los registros");
      return;
    }
    setConsolidating(true);
    try {
      const res = await multiSourceAPI.consolidate(reportCode, period, keyFields);
      pushToast(
        res.data.invalid_records === 0 ? "ok" : "err",
        `Consolidado: ${res.data.consolidated_records} registro(s) (${res.data.valid_records} validos, ${res.data.invalid_records} con errores)`
      );
      refreshStatus();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error consolidando");
    } finally {
      setConsolidating(false);
    }
  };

  const requiredIncomplete: string[] = completeness?.required_fields_incomplete || [];

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <ToastStack toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      <div>
        <h1 className="text-3xl font-bold text-slate-900">Ingesta Multi-Fuente y Consolidacion</h1>
        <p className="text-slate-500 mt-1">
          Carga la informacion de empresas, afiliados y afiliados a cargo desde distintas fuentes manuales,
          y consolidala aplicando las reglas y cruces de la Circular SSF.
        </p>
      </div>

      <ErrorBanner error={error} />

      <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-end gap-4">
        <Field label="Estructura (reporte)" className="w-64">
          <select className={inputCls} value={reportCode} onChange={(e) => setReportCode(e.target.value)} disabled={loadingStructures}>
            {structures.map((s) => (
              <option key={s.code} value={s.code}>{s.code} - {s.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Periodo" className="w-40">
          <input className={inputCls} value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="MM-AAAA" />
        </Field>
        <button
          onClick={refreshStatus}
          disabled={loadingStatus}
          className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
        >
          {loadingStatus ? <Spinner /> : <RefreshCw className="w-3.5 h-3.5" />} Actualizar
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center">
              <Upload className="w-5 h-5 text-emerald-600" />
            </div>
            <h3 className="text-lg font-semibold text-slate-900">Cargar fuente</h3>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tipo de fuente">
                <input className={inputCls} value={sourceType} onChange={(e) => setSourceType(e.target.value)} placeholder="rrhh_manual" />
              </Field>
              <Field label="Etiqueta (opcional)">
                <input className={inputCls} value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} placeholder="Excel RRHH" />
              </Field>
            </div>
            <Field label={`Registros (JSON) - campos de ${reportCode || "..."}: ${structure ? structure.fields.map((f) => f.field_name).join(", ") : ""}`}>
              <textarea
                className={inputCls + " font-mono text-xs"}
                rows={8}
                value={recordsJson}
                onChange={(e) => setRecordsJson(e.target.value)}
              />
            </Field>
            <button
              onClick={handleIngest}
              disabled={ingesting}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
            >
              {ingesting ? <Spinner /> : <Upload className="w-4 h-4" />} Cargar registros
            </button>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2 flex items-center gap-1.5">
              <FileUp className="w-3.5 h-3.5" /> O subir un archivo (Excel, CSV o XML)
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tipo de fuente">
                <input className={inputCls} value={uploadSourceType} onChange={(e) => setUploadSourceType(e.target.value)} placeholder="CONTABLE" />
              </Field>
              <Field label="Etiqueta (opcional)">
                <input className={inputCls} value={uploadSourceLabel} onChange={(e) => setUploadSourceLabel(e.target.value)} placeholder="Reporte contable Excel" />
              </Field>
              <Field label="Archivo" className="col-span-2">
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.xml"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="block w-full text-sm text-slate-500"
                />
              </Field>
            </div>
            <button
              onClick={handleUploadFile}
              disabled={uploading}
              className="w-full mt-2 flex items-center justify-center gap-2 px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 disabled:opacity-50"
            >
              {uploading ? <Spinner /> : <FileUp className="w-4 h-4" />} Subir archivo
            </button>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2 flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5" /> O ejecutar una consulta SQL
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Conexion" className="col-span-2">
                <select className={inputCls} value={sqlConnectionId} onChange={(e) => setSqlConnectionId(e.target.value)}>
                  <option value="">Seleccionar...</option>
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.connector_type})</option>
                  ))}
                </select>
              </Field>
              <Field label="Tipo de fuente">
                <input className={inputCls} value={sqlSourceType} onChange={(e) => setSqlSourceType(e.target.value)} placeholder="SQL_DIRECTA" />
              </Field>
              <Field label="Etiqueta (opcional)">
                <input className={inputCls} value={sqlSourceLabel} onChange={(e) => setSqlSourceLabel(e.target.value)} placeholder="Empresas faltantes" />
              </Field>
              <Field label="Consulta SQL" className="col-span-2">
                <textarea
                  className={inputCls + " font-mono text-xs"}
                  rows={4}
                  value={sqlText}
                  onChange={(e) => setSqlText(e.target.value)}
                  placeholder="SELECT nit AS numero_identificacion, razon_social AS nombre FROM empresas WHERE ..."
                />
              </Field>
            </div>
            <button
              onClick={handleIngestFromSql}
              disabled={sqlIngesting}
              className="w-full mt-2 flex items-center justify-center gap-2 px-4 py-2 bg-cyan-600 text-white rounded-lg text-sm font-medium hover:bg-cyan-700 disabled:opacity-50"
            >
              {sqlIngesting ? <Spinner /> : <Terminal className="w-4 h-4" />} Ejecutar y cargar
            </button>
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5" /> O traer desde un pipeline de ETL Visual
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Pipeline (con tabla generada)" className="col-span-2">
                <select className={inputCls} value={etlPipelineTable} onChange={(e) => setEtlPipelineTable(e.target.value)}>
                  <option value="">Seleccionar...</option>
                  {pipelines.map((p) => (
                    <option key={p.id} value={p.cache_table}>{p.name} ({p.cache_table})</option>
                  ))}
                </select>
              </Field>
              <Field label="Tipo de fuente">
                <input className={inputCls} value={etlSourceType} onChange={(e) => setEtlSourceType(e.target.value)} placeholder="core_bd" />
              </Field>
              <Field label="Etiqueta (opcional)">
                <input className={inputCls} value={etlSourceLabel} onChange={(e) => setEtlSourceLabel(e.target.value)} placeholder="Core financiero" />
              </Field>
            </div>
            <button
              onClick={handleIngestFromEtl}
              disabled={ingestingEtl}
              className="w-full mt-2 flex items-center justify-center gap-2 px-4 py-2 bg-sky-600 text-white rounded-lg text-sm font-medium hover:bg-sky-700 disabled:opacity-50"
            >
              {ingestingEtl ? <Spinner /> : <Database className="w-4 h-4" />} Traer del pipeline
            </button>
          </div>

          {sources && (
            <div className="mt-5 pt-4 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-500 uppercase mb-2">Fuentes cargadas ({sources.total_raw_records} registros)</p>
              {sources.sources.length === 0 ? (
                <p className="text-sm text-slate-400">Sin fuentes cargadas todavia para este periodo.</p>
              ) : (
                <div className="space-y-1">
                  {sources.sources.map((s: any, i: number) => (
                    <div key={i} className="flex items-center justify-between text-sm px-3 py-1.5 bg-slate-50 rounded-lg">
                      <span className="font-medium text-slate-700">{s.source_label || s.source_type}</span>
                      <span className="text-slate-400 text-xs">{s.source_type} · {s.records} reg.</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-indigo-50 flex items-center justify-center">
              <Layers className="w-5 h-5 text-indigo-600" />
            </div>
            <h3 className="text-lg font-semibold text-slate-900">Completitud por campo</h3>
          </div>
          {!completeness ? (
            <p className="text-sm text-slate-400">Sin datos todavia.</p>
          ) : (
            <>
              <div
                className={`mb-3 text-xs font-medium px-3 py-2 rounded-lg flex items-center gap-2 ${
                  completeness.ready_to_consolidate ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                }`}
              >
                {completeness.ready_to_consolidate ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                {completeness.ready_to_consolidate
                  ? "Todos los campos obligatorios tienen cobertura en al menos una fuente."
                  : `${requiredIncomplete.length} campo(s) obligatorios sin cobertura total en las fuentes actuales.`}
              </div>
              <div className="max-h-72 overflow-y-auto space-y-1">
                {completeness.fields.map((f: any) => (
                  <div key={f.field_name} className="flex items-center gap-2 text-xs">
                    <span className={`w-40 truncate ${f.is_required ? "font-semibold text-slate-700" : "text-slate-500"}`}>
                      {f.field_label}
                    </span>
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
            </>
          )}
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-violet-50 flex items-center justify-center">
            <GitMerge className="w-5 h-5 text-violet-600" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900">Consolidar y cruzar</h3>
        </div>
        <p className="text-sm text-slate-500 mb-3">
          Selecciona los campos que identifican de forma unica cada registro (llave de cruce entre fuentes).
          Se completara cada registro combinando todas las fuentes cargadas, se validara contra las reglas
          de la Circular y, si aplica, contra los reportes de los que depende (ej. que la empresa del afiliado
          ya este consolidada en 2-001A).
        </p>
        <div className="flex flex-wrap gap-2 mb-4">
          {structure?.fields.map((f) => (
            <button
              key={f.field_name}
              onClick={() => toggleKeyField(f.field_name)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border ${
                keyFields.includes(f.field_name)
                  ? "bg-violet-600 text-white border-violet-600"
                  : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
              }`}
            >
              {f.field_label}
            </button>
          ))}
        </div>
        {sourceTypesSeen.length > 0 && (
          <div className="mb-4 border border-slate-200 rounded-lg p-3">
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2 flex items-center gap-1.5">
              <ListOrdered className="w-3.5 h-3.5" /> Prioridad por campo (que fuente manda si hay conflicto)
            </p>
            <p className="text-xs text-slate-400 mb-2">
              Ej.: 'aporte_total_mensual' solo desde CONTABLE. Se guarda una vez y se aplica en cada consolidacion futura.
            </p>
            <div className="max-h-56 overflow-y-auto space-y-2">
              {structure?.fields.map((f) => (
                <div key={f.field_name} className="flex items-center gap-2 text-xs">
                  <span className="w-44 truncate text-slate-600">{f.field_label}</span>
                  <div className="flex flex-wrap gap-1">
                    {sourceTypesSeen.map((st) => {
                      const order = priorityRules[f.field_name] || [];
                      const idx = order.indexOf(st);
                      return (
                        <button
                          key={st}
                          onClick={() => toggleSourceInPriority(f.field_name, st)}
                          className={`px-2 py-0.5 rounded-full border text-[11px] ${
                            idx >= 0 ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-500 border-slate-300"
                          }`}
                          title={idx >= 0 ? `Prioridad ${idx + 1}` : "Sin usar"}
                        >
                          {st}{idx >= 0 ? ` #${idx + 1}` : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <button
              onClick={handleSavePriority}
              disabled={savingPriority}
              className="mt-2 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-violet-100 text-violet-700 hover:bg-violet-200"
            >
              {savingPriority ? <Spinner /> : <ListOrdered className="w-3.5 h-3.5" />} Guardar reglas de prioridad
            </button>
          </div>
        )}
        <button
          onClick={handleConsolidate}
          disabled={consolidating}
          className="flex items-center gap-2 px-4 py-2 bg-violet-600 text-white rounded-lg text-sm font-medium hover:bg-violet-700 disabled:opacity-50"
        >
          {consolidating ? <Spinner /> : <GitMerge className="w-4 h-4" />} Consolidar {reportCode}
        </button>

        {consolidated && consolidated.total > 0 && (
          <div className="mt-6 pt-4 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
              Resultado consolidado: {consolidated.valid} validos / {consolidated.invalid} con errores (de {consolidated.total})
            </p>
            <div className="space-y-1.5 max-h-96 overflow-y-auto">
              {consolidated.records.map((r: any, idx: number) => (
                <div key={idx} className="border border-slate-200 rounded-lg overflow-hidden">
                  <button
                    onClick={() => setExpandedRow(expandedRow === idx ? null : idx)}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50"
                  >
                    {expandedRow === idx ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                    {r.is_valid ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                    )}
                    <span className="truncate text-slate-700">
                      {Object.entries(r.data)
                        .filter(([, v]) => v)
                        .slice(0, 4)
                        .map(([k, v]) => `${k}=${v}`)
                        .join("  ·  ")}
                    </span>
                    {!r.is_valid && (
                      <span className="ml-auto text-xs text-red-500 shrink-0">{r.errors?.length} error(es)</span>
                    )}
                  </button>
                  {expandedRow === idx && (
                    <div className="px-4 pb-3 space-y-2">
                      {!r.is_valid && (
                        <ul className="text-xs text-red-600 space-y-0.5 bg-red-50 rounded-lg p-2">
                          {r.errors.map((e: any, i: number) => (
                            <li key={i}>• {e.message}</li>
                          ))}
                        </ul>
                      )}
                      <pre className="text-[11px] bg-slate-50 rounded-lg p-2 overflow-x-auto text-slate-600">
                        {JSON.stringify(r.data, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {completionSummary && completionSummary.total > 0 && (
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-orange-50 flex items-center justify-center">
              <ClipboardCheck className="w-5 h-5 text-orange-600" />
            </div>
            <h3 className="text-lg font-semibold text-slate-900">Avance del diligenciamiento</h3>
          </div>
          <p className="text-sm text-slate-600 mb-3">
            <strong>{completionSummary.complete}</strong> de <strong>{completionSummary.total}</strong> registros completos —{" "}
            <strong className={completionSummary.incomplete > 0 ? "text-amber-600" : "text-emerald-600"}>
              {completionSummary.incomplete}
            </strong>{" "}
            con campos faltantes.
          </p>
          {completionSummary.incomplete_records.length > 0 && (
            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {completionSummary.incomplete_records.map((r: any, idx: number) => (
                <div key={idx} className="border border-amber-200 bg-amber-50 rounded-lg p-2 text-xs">
                  <p className="font-medium text-slate-700 mb-1">
                    {Object.entries(r.record).filter(([, v]) => v).slice(0, 3).map(([k, v]: any) => `${k}=${v}`).join("  ·  ")}
                  </p>
                  <ul className="text-amber-700 space-y-0.5">
                    {r.missing_fields.map((mf: any, i: number) => (
                      <li key={i}>• {mf.message}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center">
            <Filter className="w-5 h-5 text-blue-600" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900">Ver y verificar</h3>
        </div>
        <p className="text-xs text-slate-400 mb-2">
          Haz clic en una celda vacia o con error para completarla a mano (requiere haber definido los campos llave arriba).
        </p>
        <div className="flex flex-wrap items-end gap-3 mb-4">
          <Field label="Filtrar por campo" className="w-56">
            <select className={inputCls} value={filterField} onChange={(e) => setFilterField(e.target.value)}>
              <option value="">Sin filtro</option>
              {structure?.fields.map((f) => (
                <option key={f.field_name} value={f.field_name}>{f.field_label}</option>
              ))}
            </select>
          </Field>
          <Field label="Contiene" className="w-48">
            <input className={inputCls} value={filterValue} onChange={(e) => setFilterValue(e.target.value)} disabled={!filterField} />
          </Field>
          <label className="flex items-center gap-1.5 text-xs text-slate-600 pb-2">
            <input type="checkbox" checked={onlyInvalid} onChange={(e) => setOnlyInvalid(e.target.checked)} /> Solo con errores
          </label>
          <button
            onClick={refreshView}
            disabled={loadingView}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
          >
            {loadingView ? <Spinner /> : <RefreshCw className="w-3.5 h-3.5" />} Aplicar
          </button>
        </div>

        {view && (
          <>
            <div className="flex flex-wrap gap-4 mb-4 text-sm">
              <div className="px-3 py-2 bg-slate-50 rounded-lg">
                <span className="text-slate-400 text-xs block">Registros</span>
                <span className="font-semibold text-slate-800">{view.total}</span>
              </div>
              <div className="px-3 py-2 bg-emerald-50 rounded-lg">
                <span className="text-emerald-500 text-xs block">Validos</span>
                <span className="font-semibold text-emerald-700">{view.valid}</span>
              </div>
              <div className="px-3 py-2 bg-red-50 rounded-lg">
                <span className="text-red-500 text-xs block">Con errores</span>
                <span className="font-semibold text-red-700">{view.invalid}</span>
              </div>
              {Object.entries(view.totals || {}).map(([field, total]: [string, any]) => (
                <div key={field} className="px-3 py-2 bg-indigo-50 rounded-lg">
                  <span className="text-indigo-500 text-xs block">
                    Suma {structure?.fields.find((f) => f.field_name === field)?.field_label || field}
                  </span>
                  <span className="font-semibold text-indigo-700">{total.toLocaleString("es-CO")}</span>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto max-h-80 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="text-xs w-full">
                <thead className="bg-slate-50 text-slate-500 uppercase sticky top-0">
                  <tr>
                    <th className="px-2 py-1.5 text-left">Estado</th>
                    {structure?.fields.slice(0, 6).map((f) => (
                      <th key={f.field_name} className="px-2 py-1.5 text-left whitespace-nowrap">{f.field_label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.records.map((r: any, idx: number) => (
                    <tr key={idx} className="border-t border-slate-100">
                      <td className="px-2 py-1.5">
                        {r.is_valid ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-red-500" />
                        )}
                      </td>
                      {structure?.fields.slice(0, 6).map((f) => {
                        const isEditing = editingCell?.recordIdx === idx && editingCell.field === f.field_name;
                        const value = r.data[f.field_name];
                        const hasFieldError = (r.errors || []).some((e: any) => e.field_name === f.field_name);
                        if (isEditing) {
                          return (
                            <td key={f.field_name} className="px-2 py-1">
                              <div className="flex items-center gap-1">
                                <input
                                  autoFocus
                                  className="border border-violet-300 rounded px-1 py-0.5 text-xs w-24"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  onKeyDown={(e) => e.key === "Enter" && handleSaveManualEdit()}
                                />
                                <button onClick={handleSaveManualEdit} disabled={savingEdit} className="text-emerald-600">
                                  {savingEdit ? <Spinner /> : <Check className="w-3.5 h-3.5" />}
                                </button>
                                <button onClick={() => setEditingCell(null)} className="text-slate-400">
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          );
                        }
                        return (
                          <td
                            key={f.field_name}
                            onClick={() => startEditCell(idx, f.field_name, value)}
                            className={`px-2 py-1.5 whitespace-nowrap cursor-pointer group ${
                              hasFieldError || value == null || value === "" ? "text-amber-600 bg-amber-50/50" : "text-slate-600"
                            }`}
                          >
                            {value != null ? String(value) : <span className="italic text-slate-300">vacio</span>}
                            <Pencil className="w-2.5 h-2.5 inline ml-1 opacity-0 group-hover:opacity-60" />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              {view.records.length === 0 && (
                <p className="text-sm text-slate-400 text-center py-6">Sin registros que coincidan.</p>
              )}
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center">
              <Scale className="w-5 h-5 text-amber-600" />
            </div>
            <h3 className="text-lg font-semibold text-slate-900">Cuadre contable</h3>
          </div>
          <p className="text-sm text-slate-500 mb-3">
            Compara la suma de un campo ya consolidado contra el total que Contabilidad registro por separado.
          </p>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <Field label="Campo numerico">
              <select className={inputCls} value={reconcileField} onChange={(e) => setReconcileField(e.target.value)}>
                <option value="">Seleccionar...</option>
                {structure?.fields.filter((f) => f.data_type === "NUMERICO" || Object.keys(view?.totals || {}).includes(f.field_name)).map((f) => (
                  <option key={f.field_name} value={f.field_name}>{f.field_label}</option>
                ))}
              </select>
            </Field>
            <Field label="Total de control (contabilidad)">
              <input className={inputCls} value={controlTotal} onChange={(e) => setControlTotal(e.target.value)} placeholder="2000000" />
            </Field>
          </div>
          <button
            onClick={handleReconcile}
            disabled={reconciling}
            className="flex items-center gap-2 px-4 py-2 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700 disabled:opacity-50"
          >
            {reconciling ? <Spinner /> : <Scale className="w-4 h-4" />} Cuadrar
          </button>
          {reconcileResult && (
            <div
              className={`mt-3 text-sm px-3 py-2 rounded-lg ${
                reconcileResult.is_squared ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
              }`}
            >
              {reconcileResult.message} (consolidado: {reconcileResult.total_consolidado.toLocaleString("es-CO")},
              control: {reconcileResult.total_control.toLocaleString("es-CO")})
            </div>
          )}
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-rose-50 flex items-center justify-center">
              <Send className="w-5 h-5 text-rose-600" />
            </div>
            <h3 className="text-lg font-semibold text-slate-900">Enviar a aprobacion</h3>
          </div>
          <p className="text-sm text-slate-500 mb-3">
            Genera el XML oficial con los registros validos y envia el reporte al workflow de aprobacion.
            Requiere que la consolidacion no tenga registros con errores.
          </p>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <Field label="Cod. Caja">
              <input className={inputCls} value={codCaja} onChange={(e) => setCodCaja(e.target.value)} />
            </Field>
            <Field label="Periodo (MM)">
              <input className={inputCls} value={submitPeriodoMm} onChange={(e) => setSubmitPeriodoMm(e.target.value)} />
            </Field>
            <Field label="Anio">
              <input className={inputCls} value={submitAnio} onChange={(e) => setSubmitAnio(e.target.value)} />
            </Field>
          </div>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-rose-600 text-white rounded-lg text-sm font-medium hover:bg-rose-700 disabled:opacity-50"
          >
            {submitting ? <Spinner /> : <Send className="w-4 h-4" />} Enviar {reportCode} a aprobacion
          </button>
          {submitResult && (
            <div className="mt-3 space-y-2">
              <div className="text-sm px-3 py-2 rounded-lg bg-emerald-50 text-emerald-700">
                Reporte {submitResult.report_id} enviado — estado: <strong>{submitResult.status}</strong>,{" "}
                {submitResult.records_sent} registros, archivo {submitResult.filename}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleDownloadExcel(submitResult.report_id)}
                  disabled={downloadingExcel}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
                >
                  {downloadingExcel ? <Spinner /> : <FileSpreadsheet className="w-3.5 h-3.5" />} Descargar Excel
                </button>
                <button
                  onClick={() => handleDownloadXml(submitResult.report_id)}
                  disabled={downloadingXml}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50"
                >
                  {downloadingXml ? <Spinner /> : <FileCode className="w-3.5 h-3.5" />} Descargar XML
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center">
            <History className="w-5 h-5 text-slate-600" />
          </div>
          <h3 className="text-lg font-semibold text-slate-900">Historico de {reportCode}</h3>
        </div>
        {!history || history.items.length === 0 ? (
          <p className="text-sm text-slate-400">Sin reportes generados todavia para esta estructura.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="text-sm w-full">
              <thead className="text-slate-500 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="text-left py-2 pr-4">Periodo</th>
                  <th className="text-left py-2 pr-4">Estado</th>
                  <th className="text-left py-2 pr-4">Creado por</th>
                  <th className="text-left py-2 pr-4">Fecha</th>
                  <th className="text-left py-2 pr-4">Bloqueado</th>
                  <th className="text-left py-2">Descargar</th>
                </tr>
              </thead>
              <tbody>
                {history.items.map((h: any) => (
                  <tr key={h.report_id} className="border-b border-slate-50">
                    <td className="py-2 pr-4 font-medium text-slate-700">{h.period}</td>
                    <td className="py-2 pr-4">
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                        {h.status}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-slate-500">{h.created_by || "-"}</td>
                    <td className="py-2 pr-4 text-slate-500">{h.created_at ? new Date(h.created_at).toLocaleString("es-CO") : "-"}</td>
                    <td className="py-2 pr-4">{h.is_locked ? "Si" : "No"}</td>
                    <td className="py-2 flex gap-2">
                      <button onClick={() => handleDownloadExcel(h.report_id)} title="Descargar Excel" className="text-slate-400 hover:text-emerald-600">
                        <FileSpreadsheet className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleDownloadXml(h.report_id)} title="Descargar XML" className="text-slate-400 hover:text-indigo-600">
                        <FileCode className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
