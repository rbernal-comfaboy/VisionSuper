"use client";

import React, { useEffect, useState } from "react";
import { FileUp, Terminal, Database, FileJson, Plus, X, Wand2, Save, Trash2, Layers, GitMerge, Search, Table, ShieldCheck, AlertTriangle, Maximize2, Minimize2, FileSpreadsheet } from "lucide-react";
import { multiSourceAPI, dataAssistantAPI, regulatorySpecAPI } from "@/lib/api";
import { Field, inputCls, Spinner, ConfirmDialog } from "@/components/connector-ui";
import SpreadsheetGrid, { type SpreadsheetGridHandle } from "@/components/SpreadsheetGrid";
import LargeSourceGrid from "@/components/multi-source/LargeSourceGrid";
import type { ColumnValidation } from "@/types/column-config";

// Por encima de este numero de filas, SpreadsheetGrid (jspreadsheet-ce, sin virtualizacion) se
// vuelve impractico -- se abre en LargeSourceGrid (AG Grid con Infinite Row Model) en su lugar.
const LARGE_SOURCE_THRESHOLD = 3000;

// Mapeo automatico de columnas: normaliza nombres (sin tildes, minusculas, solo letras/numeros)
// para comparar la columna de origen contra field_name/field_label de la plantilla, asi la
// mayoria de las columnas quedan mapeadas solas y el usuario solo revisa/corrige lo dudoso.
function _normalizeForMatch(s: string): string {
  // Se quitan los signos diacriticos (tildes) caracter por caracter en vez de con una clase de
  // regex [̀-ͯ] -- esa notacion es propensa a que un editor la reescriba como los
  // caracteres combinantes literales (invisibles/fragiles en el codigo fuente).
  const decomposed = s.normalize("NFD");
  let out = "";
  for (const ch of decomposed) {
    const code = ch.codePointAt(0) || 0;
    if (code >= 0x0300 && code <= 0x036f) continue;
    out += ch;
  }
  return out.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function _autoMatchColumn(
  column: string,
  fields: { field_name: string; field_label: string }[]
): string {
  const normCol = _normalizeForMatch(column);
  if (!normCol) return "";
  const byName = fields.find((f) => _normalizeForMatch(f.field_name) === normCol);
  if (byName) return byName.field_name;
  const byLabel = fields.find((f) => _normalizeForMatch(f.field_label) === normCol);
  if (byLabel) return byLabel.field_name;
  return "";
}

type Mode = "file" | "sql" | "etl" | "json" | "remap" | "grid" | null;

function _applyMappingLocally(record: Record<string, any>, mapping: Record<string, string>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(record)) {
    if (key in mapping) {
      const target = mapping[key];
      if (target) out[target] = value;
    } else {
      out[key] = value;
    }
  }
  return out;
}

export default function SourceLoader({
  reportCode,
  period,
  sources,
  fields,
  onIngested,
  pushToast,
}: {
  reportCode: string;
  period: string;
  sources: any;
  fields?: { field_name: string; field_label: string; is_required?: boolean; max_length?: number | null; data_type?: string }[];
  onIngested: () => void;
  pushToast: (kind: "ok" | "err", text: string) => void;
}) {
  const [mode, setMode] = useState<Mode>(null);
  const [sourceType, setSourceType] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [busy, setBusy] = useState(false);
  // Porcentaje de subida durante "Cargar"/"Guardar avance" (null = sin progreso medible, ej.
  // Consulta SQL/Pipeline ETL, donde el trabajo pesado ocurre del lado del servidor y no hay
  // bytes que subir para medir).
  const [submitProgress, setSubmitProgress] = useState<number | null>(null);

  const [jsonText, setJsonText] = useState("[\n  {\n    \n  }\n]");

  const [file, setFile] = useState<File | null>(null);

  const [connections, setConnections] = useState<any[]>([]);
  const [sqlConnectionId, setSqlConnectionId] = useState("");
  const [sqlText, setSqlText] = useState("");

  const [pipelines, setPipelines] = useState<any[]>([]);
  const [pipelineTable, setPipelineTable] = useState("");

  const [detectedColumns, setDetectedColumns] = useState<string[] | null>(null);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [analyzing, setAnalyzing] = useState(false);
  const [savingMapping, setSavingMapping] = useState(false);
  const [remapTarget, setRemapTarget] = useState<{ source_type: string } | null>(null);
  const [toDelete, setToDelete] = useState<{ source_type: string; records: number } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [loadMode, setLoadMode] = useState<"append" | "aggregate" | "match">("append");
  const [groupByFields, setGroupByFields] = useState<string[]>([]);
  const [sumFields, setSumFields] = useState<string[]>([]);
  const [matchFields, setMatchFields] = useState<string[]>([]);
  const [matchPreviewResult, setMatchPreviewResult] = useState<any>(null);
  const [previewing, setPreviewing] = useState(false);

  const [gridRecordCount, setGridRecordCount] = useState(0);
  const spreadsheetRef = React.useRef<SpreadsheetGridHandle>(null);
  const [gridInitialRows, setGridInitialRows] = useState<Record<string, any>[] | undefined>(undefined);
  // Cuando se abre el grid para editar una fuente ya cargada, "Cargar" debe reemplazar esos
  // registros (borrarlos y volver a insertarlos) en vez de duplicarlos. "Guardar avance"
  // tambien activa este modo para el resto de la sesion (para no duplicar en el siguiente
  // guardado), pero eso NO debe remontar la hoja -- por eso el key de SpreadsheetGrid usa
  // gridInstanceKey (que solo cambia al abrir una fuente distinta), no editingSourceType
  // directamente; de lo contrario, el primer "Guardar avance" de una fuente nueva cambiaria el
  // key (null -> sourceType) y jspreadsheet se recrearia vacio, perdiendo lo ya escrito.
  const [editingSourceType, setEditingSourceType] = useState<string | null>(null);
  const [gridInstanceKey, setGridInstanceKey] = useState<string>("new");
  const [loadingSourceRecords, setLoadingSourceRecords] = useState(false);
  // Fuente grande abierta en la vista virtualizada (AG Grid) en vez de SpreadsheetGrid.
  const [largeSource, setLargeSource] = useState<{ sourceType: string; sourceLabel: string; totalCount: number } | null>(null);

  const [validating, setValidating] = useState(false);
  const [gridValidation, setGridValidation] = useState<any>(null);
  const [externalErrors, setExternalErrors] = useState<Record<string, string>>({});
  const [gridFullScreen, setGridFullScreen] = useState(false);

  // Al abrir "Ver" sobre una fuente ya cargada con mapeo (archivo/SQL/JSON), la hoja y la
  // validacion se restringen a los campos que esa fuente realmente mapeo -- null significa "sin
  // restriccion" (captura manual nueva, sin mapeo de por medio: se ven/validan los 16 campos).
  const [gridActiveFields, setGridActiveFields] = useState<string[] | null>(null);

  const gridColumnConfigs: ColumnValidation[] = (fields || [])
    .filter((f) => gridActiveFields === null || gridActiveFields.includes(f.field_name))
    .map((f) => ({
      field: f.field_name,
      header_name: f.field_label,
      data_type: f.data_type === "NUMERICO" ? "decimal" : f.data_type === "FECHA" ? "date" : "string",
      required: f.is_required,
      default_value: "",
      validation: f.max_length ? { type: "text_length", params: { max_length: f.max_length } } : undefined,
    }));

  useEffect(() => {
    if (mode === "sql" && connections.length === 0) {
      dataAssistantAPI.connections().then((res) => {
        const list = Array.isArray(res.data) ? res.data : Array.isArray(res.data?.items) ? res.data.items : [];
        setConnections(list);
      }).catch(() => {});
    }
    if (mode === "etl" && pipelines.length === 0) {
      dataAssistantAPI.pipelines().then((res) => {
        setPipelines((res.data || []).filter((p: any) => p.cache_table));
      }).catch(() => {});
    }
  }, [mode]);

  const reset = () => {
    setMode(null);
    setSourceType("");
    setSourceLabel("");
    setJsonText("[\n  {\n    \n  }\n]");
    setFile(null);
    setSqlText("");
    setSqlConnectionId("");
    setPipelineTable("");
    setDetectedColumns(null);
    setColumnMapping({});
    setRemapTarget(null);
    setLoadMode("append");
    setGroupByFields([]);
    setSumFields([]);
    setMatchFields([]);
    setMatchPreviewResult(null);
    setGridRecordCount(0);
    setGridValidation(null);
    setExternalErrors({});
    setGridFullScreen(false);
    setGridInitialRows(undefined);
    setEditingSourceType(null);
    setGridInstanceKey("new");
    setGridActiveFields(null);
  };

  const openGridEdit = async (sourceTypeToEdit: string, sourceLabelToEdit: string) => {
    setLoadingSourceRecords(true);
    try {
      const countRes = await multiSourceAPI.countSourceRecords(reportCode, period, sourceTypeToEdit);
      const totalCount = countRes.data.count as number;

      // Fuentes grandes (archivo/SQL/ETL con muchas filas) no caben comodas en SpreadsheetGrid
      // (jspreadsheet-ce no virtualiza filas) -- se abren en la vista con AG Grid + paginado en
      // vez de traer todo el dataset al navegador de una vez.
      if (totalCount > LARGE_SOURCE_THRESHOLD) {
        setLargeSource({ sourceType: sourceTypeToEdit, sourceLabel: sourceLabelToEdit || "", totalCount });
        return;
      }

      const res = await multiSourceAPI.getSourceRecords(reportCode, period, sourceTypeToEdit);

      // Si esta fuente tiene un mapeo de columnas guardado (archivo/SQL/JSON), solo esos
      // campos son "activos" para ella -- la hoja y "Validar" se restringen a esos, en vez de
      // mostrar/exigir los 16 campos de la plantilla completa.
      let activeFields: string[] | null = null;
      try {
        const mappingRes = await multiSourceAPI.getColumnMapping(reportCode, sourceTypeToEdit);
        const mapped = Array.from(new Set(Object.values(mappingRes.data || {}).filter(Boolean))) as string[];
        if (mapped.length > 0) activeFields = mapped;
      } catch {
        // sin mapeo guardado (ej. fuente cargada por captura manual) -- se ven/validan todos los campos
      }

      setMode("grid");
      setSourceType(sourceTypeToEdit);
      setSourceLabel(sourceLabelToEdit || "");
      setGridInitialRows(res.data || []);
      setEditingSourceType(sourceTypeToEdit);
      setGridInstanceKey(sourceTypeToEdit);
      setGridActiveFields(activeFields);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error cargando los registros de la fuente");
    } finally {
      setLoadingSourceRecords(false);
    }
  };

  const handleGridChange = () => {
    setGridRecordCount(spreadsheetRef.current?.getRecords().length || 0);
    // Una edicion posterior a validar invalida las celdas ya pintadas -- se limpian para no
    // dejar rojo desactualizado hasta la proxima corrida de Validar.
    if (Object.keys(externalErrors).length > 0) setExternalErrors({});
  };

  const handleValidateGrid = async () => {
    const records = spreadsheetRef.current?.getRecords() || [];
    setGridRecordCount(records.length);
    if (records.length === 0) {
      pushToast("err", "Agrega al menos una fila para validar");
      return;
    }
    setValidating(true);
    try {
      const res = await regulatorySpecAPI.validate(reportCode, records, gridActiveFields || undefined);
      const errorsByField: Record<string, number> = {};
      const cellErrs: Record<string, string> = {};
      for (const err of res.data.errors || []) {
        errorsByField[err.field_name] = (errorsByField[err.field_name] || 0) + 1;
        cellErrs[`${err.row_index}-${err.field_name}`] = err.message;
      }
      const rowsWithError = new Set((res.data.errors || []).map((e: any) => e.row_index)).size;
      setGridValidation({
        total: res.data.total_records,
        rowsWithError,
        isValid: res.data.is_valid,
        errorsByField: Object.entries(errorsByField)
          .map(([field_name, count]) => ({
            field_name,
            count,
            field_label: gridColumnConfigs.find((c) => c.field === field_name)?.header_name || field_name,
          }))
          .sort((a, b) => b.count - a.count),
      });
      setExternalErrors(cellErrs);
      pushToast(
        res.data.is_valid ? "ok" : "err",
        res.data.is_valid ? "Sin errores de validacion" : `${rowsWithError} de ${res.data.total_records} registro(s) con error`
      );
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error validando los registros");
    } finally {
      setValidating(false);
    }
  };

  // closeAfter=true: "Cargar"/"Guardar cambios" -- termina y cierra el editor.
  // closeAfter=false: "Guardar" -- guarda el avance sin salir, para poder seguir
  // diligenciando la hoja (ej. en una sesion larga de captura manual) sin perder lo ya escrito
  // si el navegador se cierra o falla. Cada guardado de avance reemplaza el guardado anterior
  // de esta misma fuente (no lo duplica): despues del primer guardado, "editingSourceType" queda
  // fijo en este source_type, igual que el flujo de "Ver/editar".
  const persistGrid = async (closeAfter: boolean) => {
    if (!sourceType.trim()) {
      pushToast("err", "Indica un tipo de fuente (ej. CAPTURA_MANUAL)");
      return;
    }
    const records = spreadsheetRef.current?.getRecords() || [];
    if (records.length === 0) {
      pushToast("err", "Agrega al menos una fila");
      return;
    }
    setBusy(true);
    setSubmitProgress(0);
    try {
      // Si se abrio el grid desde "Ver/editar" de una fuente ya cargada (o ya se guardo un
      // avance antes en esta misma sesion), se reemplazan sus registros (se borran los
      // anteriores) en vez de duplicarlos.
      if (editingSourceType && editingSourceType === sourceType) {
        await multiSourceAPI.deleteSource(reportCode, period, editingSourceType);
      }
      const res = await multiSourceAPI.ingestSource(
        { report_code: reportCode, period, source_type: sourceType, source_label: sourceLabel || null, records },
        setSubmitProgress
      );
      pushToast(
        "ok",
        closeAfter ? `${res.data.inserted} registro(s) cargados desde '${sourceType}'` : `Avance guardado: ${res.data.inserted} registro(s)`
      );
      if (closeAfter) {
        reset();
      } else {
        setEditingSourceType(sourceType);
        setLastSavedAt(Date.now());
      }
      onIngested();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error guardando los registros");
    } finally {
      setBusy(false);
      setSubmitProgress(null);
    }
  };

  const handleSubmitGrid = () => persistGrid(true);
  const handleSaveProgress = () => persistGrid(false);

  const handleDownloadTemplate = async () => {
    try {
      const res = await multiSourceAPI.downloadTemplateExcel(reportCode);
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement("a");
      a.href = url;
      a.download = `plantilla_${reportCode}.xlsx`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error descargando la plantilla");
    }
  };

  // Eje 3, item 23: antes "Guardar avance" solo mostraba un toast que desaparecia a los
  // segundos -- si el usuario volvia a la hoja mas tarde no tenia forma de saber si de verdad
  // se habia guardado la ultima vez que escribio algo. Texto en vivo tipo "guardado hace Xs".
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [savedAgoLabel, setSavedAgoLabel] = useState<string>("");
  useEffect(() => {
    if (!lastSavedAt) return;
    const update = () => {
      const secs = Math.round((Date.now() - lastSavedAt) / 1000);
      setSavedAgoLabel(
        secs < 5 ? "Guardado ahora mismo" : secs < 60 ? `Guardado hace ${secs}s` : `Guardado hace ${Math.round(secs / 60)} min`
      );
    };
    update();
    const interval = setInterval(update, 5000);
    return () => clearInterval(interval);
  }, [lastSavedAt]);

  const renderSubmitProgress = () => {
    if (!busy) return null;
    return (
      <div className="mt-2">
        <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
          {submitProgress !== null ? (
            <div className="bg-indigo-600 h-2 transition-all" style={{ width: `${submitProgress}%` }} />
          ) : (
            <div className="bg-indigo-600 h-2 w-1/3 animate-pulse" />
          )}
        </div>
        <p className="text-xs text-slate-400 mt-1 text-center">
          {submitProgress !== null
            ? submitProgress < 100
              ? `Subiendo... ${submitProgress}%`
              : "Procesando en el servidor..."
            : "Procesando..."}
        </p>
      </div>
    );
  };

  const mappedTargetFields = Array.from(new Set(Object.values(columnMapping).filter(Boolean))) as string[];

  const toggleFieldIn = (list: string[], setList: (v: string[]) => void, field: string) => {
    setList(list.includes(field) ? list.filter((f) => f !== field) : [...list, field]);
  };

  const handleMatchPreview = async () => {
    if (matchFields.length === 0) {
      pushToast("err", "Selecciona al menos una columna clave");
      return;
    }
    if (mode !== "json") {
      pushToast("err", "La vista previa de coincidencias solo esta disponible para JSON manual por ahora");
      return;
    }
    setPreviewing(true);
    try {
      let records: any[] = JSON.parse(jsonText);
      records = records.map((r) => _applyMappingLocally(r, columnMapping));
      const res = await multiSourceAPI.matchPreview(reportCode, period, matchFields, records, sourceType);
      setMatchPreviewResult(res.data);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error generando la vista previa");
    } finally {
      setPreviewing(false);
    }
  };

  const loadSavedMapping = async (columns: string[]) => {
    let saved: Record<string, string | null> = {};
    try {
      const res = await multiSourceAPI.getColumnMapping(reportCode, sourceType);
      saved = res.data || {};
    } catch {
      // sin mapeo guardado todavia
    }

    // Primero se respeta el mapeo ya guardado para esta fuente (si lo hay); las columnas sin
    // mapeo guardado se intentan mapear automaticamente comparando su nombre contra los campos
    // de la plantilla -- el usuario solo revisa/corrige lo que quede en "Ignorar columna".
    const merged: Record<string, string> = {};
    const usedTargets = new Set<string>();
    for (const c of columns) {
      if (saved[c]) {
        merged[c] = saved[c] as string;
        usedTargets.add(saved[c] as string);
      }
    }
    let autoMatched = 0;
    for (const c of columns) {
      if (merged[c]) continue;
      const auto = _autoMatchColumn(c, fields || []);
      if (auto && !usedTargets.has(auto)) {
        merged[c] = auto;
        usedTargets.add(auto);
        autoMatched++;
      } else {
        merged[c] = "";
      }
    }
    setColumnMapping(merged);
    if (autoMatched > 0) {
      pushToast("ok", `${autoMatched} columna(s) mapeada(s) automaticamente — revisa las demas`);
    }
  };

  const handleAnalyze = async () => {
    if (!sourceType.trim()) {
      pushToast("err", "Indica el tipo de fuente antes de analizar columnas");
      return;
    }
    setAnalyzing(true);
    try {
      let columns: string[] = [];
      if (mode === "file") {
        if (!file) { pushToast("err", "Selecciona un archivo primero"); setAnalyzing(false); return; }
        const res = await multiSourceAPI.previewFile(file);
        columns = res.data.columns;
      } else if (mode === "sql") {
        if (!sqlConnectionId || !sqlText.trim()) { pushToast("err", "Selecciona la conexion y escribe la consulta"); setAnalyzing(false); return; }
        const res = await multiSourceAPI.previewSql(sqlConnectionId, sqlText);
        columns = res.data.columns;
      } else if (mode === "json") {
        try {
          const parsed = JSON.parse(jsonText);
          if (!Array.isArray(parsed) || parsed.length === 0) throw new Error("vacio");
          columns = Object.keys(parsed[0]);
        } catch {
          pushToast("err", "El JSON no es valido o esta vacio");
          setAnalyzing(false);
          return;
        }
      }
      if (columns.length === 0) {
        pushToast("err", "No se detectaron columnas");
        setAnalyzing(false);
        return;
      }
      setDetectedColumns(columns);
      await loadSavedMapping(columns);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error analizando la fuente");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveMapping = async () => {
    const targetSourceType = remapTarget?.source_type || sourceType;
    setSavingMapping(true);
    try {
      const mappingPayload: Record<string, string | null> = {};
      for (const [col, target] of Object.entries(columnMapping)) {
        mappingPayload[col] = target || null;
      }
      if (remapTarget) {
        const res = await multiSourceAPI.remapSource(reportCode, period, targetSourceType, mappingPayload);
        pushToast("ok", `Mapeo corregido: ${res.data.remapped} registro(s) actualizados`);
        onIngested();
        reset();
      } else {
        await multiSourceAPI.setColumnMapping(reportCode, targetSourceType, mappingPayload);
        pushToast("ok", "Mapeo guardado — se aplicara al cargar y en futuras cargas de esta misma fuente");
      }
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error guardando el mapeo");
    } finally {
      setSavingMapping(false);
    }
  };

  const handleDeleteSource = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      const res = await multiSourceAPI.deleteSource(reportCode, period, toDelete.source_type);
      pushToast("ok", `Fuente '${toDelete.source_type}' eliminada (${res.data.deleted} registro(s))`);
      setToDelete(null);
      onIngested();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error eliminando la fuente");
    } finally {
      setDeleting(false);
    }
  };

  const openRemap = async (sourceTypeToFix: string) => {
    setMode("remap");
    setSourceType(sourceTypeToFix);
    setRemapTarget({ source_type: sourceTypeToFix });
    setAnalyzing(true);
    try {
      // Se toma una muestra de lo ya cargado consultando el resumen de fuentes existentes
      // no hay endpoint dedicado de "una fila de muestra"; se reutiliza el mapeo ya guardado
      // como base y se listan sus columnas conocidas para poder corregirlas.
      const res = await multiSourceAPI.getColumnMapping(reportCode, sourceTypeToFix);
      const cols = Object.keys(res.data || {});
      if (cols.length === 0) {
        pushToast("err", "No hay columnas conocidas para esta fuente; usa 'Analizar' con un archivo/consulta de referencia");
      }
      setDetectedColumns(cols);
      await loadSavedMapping(cols);
    } catch {
      setDetectedColumns([]);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = async () => {
    if (!sourceType.trim()) {
      pushToast("err", "Indica un tipo de fuente (ej. CONTABLE, GENESYS_2001A)");
      return;
    }
    if (loadMode === "aggregate" && (groupByFields.length === 0 || sumFields.length === 0)) {
      pushToast("err", "Selecciona las columnas para agrupar y las columnas a sumar");
      return;
    }
    if (loadMode === "match" && matchFields.length === 0) {
      pushToast("err", "Selecciona al menos una columna clave para buscar coincidencias");
      return;
    }
    const aggGroupBy = loadMode === "aggregate" ? groupByFields : undefined;
    const aggSumFields = loadMode === "aggregate" ? sumFields : undefined;

    setBusy(true);
    setSubmitProgress(mode === "json" || mode === "file" ? 0 : null);
    try {
      let inserted = 0;
      if (mode === "json") {
        let records: any[];
        try {
          records = JSON.parse(jsonText);
          if (!Array.isArray(records)) throw new Error("Debe ser un arreglo de objetos");
        } catch (e: any) {
          pushToast("err", "El JSON no es valido: " + e.message);
          setBusy(false);
          setSubmitProgress(null);
          return;
        }
        const res = await multiSourceAPI.ingestSource(
          { report_code: reportCode, period, source_type: sourceType, source_label: sourceLabel || null, records, group_by: aggGroupBy, sum_fields: aggSumFields },
          setSubmitProgress
        );
        inserted = res.data.inserted;
      } else if (mode === "file") {
        if (!file) { pushToast("err", "Selecciona un archivo"); setBusy(false); setSubmitProgress(null); return; }
        const res = await multiSourceAPI.ingestFromFile(reportCode, period, sourceType, sourceLabel, file, aggGroupBy, aggSumFields, setSubmitProgress);
        inserted = res.data.inserted;
      } else if (mode === "sql") {
        if (!sqlConnectionId || !sqlText.trim()) { pushToast("err", "Selecciona la conexion y escribe la consulta"); setBusy(false); return; }
        const res = await multiSourceAPI.ingestFromSql(reportCode, period, {
          source_type: sourceType, source_label: sourceLabel || undefined, connection_id: sqlConnectionId, sql: sqlText,
          group_by: aggGroupBy, sum_fields: aggSumFields,
        });
        inserted = res.data.inserted;
      } else if (mode === "etl") {
        if (!pipelineTable) { pushToast("err", "Selecciona un pipeline"); setBusy(false); return; }
        const res = await multiSourceAPI.ingestFromEtl(reportCode, period, { source_type: sourceType, source_label: sourceLabel || null, cache_table: pipelineTable });
        inserted = res.data.inserted;
      }
      pushToast("ok", `${inserted} registro(s) cargados desde '${sourceType}'`);
      reset();
      onIngested();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error cargando la fuente");
    } finally {
      setBusy(false);
      setSubmitProgress(null);
    }
  };

  const MODES: { key: Mode; label: string; icon: any }[] = [
    { key: "grid", label: "Captura manual (grid)", icon: Table },
    { key: "file", label: "Archivo (Excel/CSV/XML)", icon: FileUp },
    { key: "sql", label: "Consulta SQL", icon: Terminal },
    { key: "etl", label: "Pipeline ETL Visual", icon: Database },
    { key: "json", label: "JSON manual", icon: FileJson },
  ];

  const canAnalyze = mode === "file" || mode === "sql" || mode === "json";

  const renderGridEditor = (fullscreen: boolean) => (
    <div className={fullscreen ? "flex flex-col h-full" : ""}>
      {editingSourceType && (
        <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 mb-2">
          Editando los registros ya cargados de <strong>{sourceLabel || editingSourceType}</strong>. Al cargar, se
          reemplazan los registros anteriores de esta fuente por los que queden en la hoja.
        </p>
      )}
      <div className="flex justify-between items-center mb-2">
        <p className="text-xs text-slate-500">
          Las columnas son exactamente los campos de la plantilla — no hace falta mapear. Hoja de calculo completa:
          pegar/copiar desde Excel (crea filas si hacen falta), ordenar, filtrar, buscar en toda la hoja, insertar/
          eliminar filas por clic derecho, deshacer/rehacer.
        </p>
        <div className="flex gap-2 shrink-0 ml-2 items-center">
          {savedAgoLabel && !busy && (
            <span className="text-xs text-emerald-600 whitespace-nowrap">{savedAgoLabel}</span>
          )}
          <button
            onClick={handleSaveProgress}
            disabled={busy}
            title="Guarda lo escrito hasta ahora sin cerrar la hoja, para no perderlo"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-700 text-white rounded-lg text-xs font-medium hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            {busy ? <Spinner /> : <Save className="w-3.5 h-3.5" />} Guardar avance
          </button>
          <button
            onClick={handleValidateGrid}
            disabled={validating}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-medium hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
          >
            {validating ? <Spinner /> : <ShieldCheck className="w-3.5 h-3.5" />} Validar
          </button>
          <button
            onClick={() => setGridFullScreen((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50 whitespace-nowrap"
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            {fullscreen ? "Salir de pantalla completa" : "Pantalla completa"}
          </button>
        </div>
      </div>
      <div className={fullscreen ? "flex-1 min-h-0" : ""}>
        <SpreadsheetGrid
          key={gridInstanceKey}
          ref={spreadsheetRef}
          columnConfigs={gridColumnConfigs}
          initialRows={gridInitialRows}
          externalErrors={externalErrors}
          height={fullscreen ? "calc(100vh - 260px)" : "500px"}
          onChange={handleGridChange}
        />
      </div>
      <p className="text-xs text-slate-400 mt-1">{gridRecordCount} fila(s) con datos</p>

      {gridValidation && (
        <div className="mt-3 border-t border-slate-200 pt-3">
          <div className={`flex items-center gap-2 text-xs font-medium px-3 py-2 rounded-lg mb-2 ${gridValidation.isValid ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
            {gridValidation.isValid ? <ShieldCheck className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
            {gridValidation.isValid
              ? `Los ${gridValidation.total} registro(s) pasaron la validacion.`
              : `${gridValidation.rowsWithError} de ${gridValidation.total} registro(s) con error.`}
          </div>
          {gridValidation.errorsByField.length > 0 && (
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {gridValidation.errorsByField.map((e: any) => (
                <div key={e.field_name} className="flex items-center justify-between text-xs px-2 py-1 bg-red-50 rounded">
                  <span className="text-slate-700">{e.field_label}</span>
                  <span className="font-semibold text-red-700">{e.count} registro(s)</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div>
      {sources && sources.sources && sources.sources.length > 0 && (
        <div className="mb-4 border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3 py-1.5 flex items-center justify-between bg-slate-50 border-b border-slate-200">
            <span className="text-xs font-semibold text-slate-500 uppercase">Fuentes cargadas</span>
            <span className="text-xs text-slate-400">{sources.total_raw_records} registro(s) en total</span>
          </div>
          <div className="divide-y divide-slate-100">
            {sources.sources.map((s: any, i: number) => (
              <div key={i} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-700 truncate">{s.source_label || s.source_type}</p>
                  <p className="text-xs text-slate-400 truncate">
                    {s.source_label ? `${s.source_type} — ` : ""}
                    {s.records} registro(s)
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => openGridEdit(s.source_type, s.source_label)}
                    disabled={loadingSourceRecords}
                    title="Ver esta fuente en la hoja de calculo"
                    className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                  >
                    {loadingSourceRecords ? <Spinner /> : <Table className="w-3.5 h-3.5" />} Ver
                  </button>
                  <button
                    onClick={() => openRemap(s.source_type)}
                    title="Corregir mapeo de columnas de esta fuente"
                    className="text-slate-400 hover:text-indigo-600 p-1"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setToDelete({ source_type: s.source_type, records: s.records })}
                    title="Eliminar esta fuente"
                    className="text-slate-400 hover:text-red-600 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {mode === null ? (
        <div>
          <p className="text-xs font-semibold text-slate-500 uppercase mb-2">
            {sources?.sources?.length ? "Agregar otra fuente" : "Agregar fuente"}
          </p>
          <div className="flex flex-wrap gap-2">
            {MODES.map((m) => (
              <button
                key={m.key}
                onClick={() => setMode(m.key)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-dashed border-slate-300 text-slate-600 hover:border-indigo-400 hover:text-indigo-600"
              >
                <Plus className="w-3.5 h-3.5" /> {m.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              {mode === "remap" ? (
                <><Wand2 className="w-3.5 h-3.5" /> Corregir mapeo</>
              ) : (
                <>
                  {MODES.find((m) => m.key === mode)?.icon &&
                    React.createElement(MODES.find((m) => m.key === mode)!.icon, { className: "w-3.5 h-3.5" })}
                  {MODES.find((m) => m.key === mode)?.label}
                </>
              )}
            </p>
            <button onClick={reset} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>

          {mode === "remap" ? (
            <p className="text-xs text-slate-500 mb-2">
              Corrigiendo el mapeo de columnas de <strong>{sourceType}</strong> — se aplicara a los registros ya
              cargados de esta fuente, sin tener que volver a subir nada.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-2 mb-2">
              <Field label="Tipo de fuente">
                <input
                  className={inputCls}
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value)}
                  placeholder="CONTABLE"
                  readOnly={!!editingSourceType}
                />
              </Field>
              <Field label="Etiqueta (opcional)">
                <input className={inputCls} value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} placeholder="Reporte contable" />
              </Field>
            </div>
          )}

          {mode === "json" && (
            <Field label="Registros (JSON)">
              <textarea className={inputCls + " font-mono text-xs"} rows={6} value={jsonText} onChange={(e) => setJsonText(e.target.value)} />
            </Field>
          )}

          {mode === "file" && (
            <Field label="Archivo">
              <div className="flex items-center gap-3">
                <input type="file" accept=".xlsx,.xls,.csv,.xml" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm text-slate-500" />
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  title="Descarga un Excel en blanco con las mismas columnas y el mismo orden que el reporte -- al subirlo de vuelta se mapea automatico"
                  className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Descargar plantilla
                </button>
              </div>
            </Field>
          )}

          {mode === "sql" && (
            <div className="space-y-2">
              <Field label="Conexion">
                <select className={inputCls} value={sqlConnectionId} onChange={(e) => setSqlConnectionId(e.target.value)}>
                  <option value="">Seleccionar...</option>
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.connector_type})</option>
                  ))}
                </select>
              </Field>
              <Field label="Consulta SQL">
                <textarea className={inputCls + " font-mono text-xs"} rows={3} value={sqlText} onChange={(e) => setSqlText(e.target.value)} placeholder="SELECT nit AS numero_identificacion, ... FROM ..." />
              </Field>
            </div>
          )}

          {mode === "etl" && (
            <Field label="Pipeline (con tabla generada)">
              <select className={inputCls} value={pipelineTable} onChange={(e) => setPipelineTable(e.target.value)}>
                <option value="">Seleccionar...</option>
                {pipelines.map((p) => (
                  <option key={p.id} value={p.cache_table}>{p.name} ({p.cache_table})</option>
                ))}
              </select>
            </Field>
          )}

          {mode === "grid" && !gridFullScreen && (
            <div className="mt-2">
              {editingSourceType && (
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 mb-3">
                  Editando los registros ya cargados de <strong>{sourceLabel || editingSourceType}</strong>. Al
                  guardar, se reemplazan los registros anteriores de esta fuente por los que queden en la hoja.
                </p>
              )}
              <button
                onClick={() => setGridFullScreen(true)}
                className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700"
              >
                <Maximize2 className="w-4 h-4" /> Agregar informacion
              </button>
              {gridRecordCount > 0 && (
                <p className="text-xs text-slate-400 mt-2 text-center">{gridRecordCount} fila(s) guardada(s) hasta ahora</p>
              )}
            </div>
          )}
          {mode === "grid" && gridFullScreen && (
            <div className="flex items-center justify-between bg-slate-50 border border-dashed border-slate-300 rounded-lg px-4 py-3">
              <span className="text-sm text-slate-500">El editor esta abierto en pantalla completa.</span>
              <button
                onClick={() => setGridFullScreen(false)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 hover:bg-white"
              >
                <Minimize2 className="w-3.5 h-3.5" /> Volver aqui
              </button>
            </div>
          )}

          {canAnalyze && detectedColumns === null && (
            <button
              onClick={handleAnalyze}
              disabled={analyzing}
              className="w-full mt-2 flex items-center justify-center gap-2 px-4 py-2 border border-indigo-300 text-indigo-600 rounded-lg text-sm font-medium hover:bg-indigo-50 disabled:opacity-50"
            >
              {analyzing ? <Spinner /> : <Wand2 className="w-4 h-4" />} Analizar columnas y mapear
            </button>
          )}

          {detectedColumns !== null && detectedColumns.length > 0 && (
            <div className="mt-3 border-t border-slate-200 pt-3">
              <p className="text-xs font-semibold text-slate-600 mb-2">
                Mapea cada columna de origen al campo real del reporte (queda guardado para la proxima vez)
              </p>
              <div className="max-h-64 overflow-y-auto space-y-1.5">
                {detectedColumns.map((col) => (
                  // Fila apilada (nombre arriba, selector abajo) en vez de una fila horizontal:
                  // con nombres de columna largos, un layout horizontal obligaba a elegir entre
                  // truncar el nombre o dejar que el selector (que trae w-full de inputCls,
                  // ganando el conflicto de ancho contra cualquier w-XX que se le agregue) se
                  // comiera todo el espacio y aplastara el nombre a una sola letra por linea.
                  <div key={col} className="border border-slate-200 rounded-lg px-2.5 py-2">
                    <p className="font-mono text-xs text-slate-600 break-words mb-1" title={col}>
                      {col}
                    </p>
                    <select
                      className={inputCls + " text-xs py-1 mt-0"}
                      value={columnMapping[col] || ""}
                      onChange={(e) => setColumnMapping((m) => ({ ...m, [col]: e.target.value }))}
                    >
                      <option value="">Ignorar columna</option>
                      {(fields || []).map((f) => (
                        <option key={f.field_name} value={f.field_name}>{f.field_label}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <button
                onClick={handleSaveMapping}
                disabled={savingMapping}
                className="w-full mt-2 flex items-center justify-center gap-2 px-4 py-2 bg-teal-600 text-white rounded-lg text-sm font-medium hover:bg-teal-700 disabled:opacity-50"
              >
                {savingMapping ? <Spinner /> : <Save className="w-4 h-4" />}
                {mode === "remap" ? "Aplicar correccion a lo ya cargado" : "Guardar mapeo"}
              </button>
            </div>
          )}

          {mode !== "remap" && mappedTargetFields.length > 0 && (
            <div className="mt-3 border-t border-slate-200 pt-3">
              <p className="text-xs font-semibold text-slate-600 mb-2">Modo de carga — como se aplica esta fuente a la plantilla</p>
              <div className="flex flex-wrap gap-2 mb-3">
                <button
                  onClick={() => setLoadMode("append")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${loadMode === "append" ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-600 border-slate-300"}`}
                >
                  <Plus className="w-3.5 h-3.5" /> Agregar registros
                </button>
                <button
                  onClick={() => setLoadMode("aggregate")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${loadMode === "aggregate" ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-600 border-slate-300"}`}
                >
                  <Layers className="w-3.5 h-3.5" /> Agrupar y sumar
                </button>
                <button
                  onClick={() => setLoadMode("match")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${loadMode === "match" ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-slate-600 border-slate-300"}`}
                >
                  <GitMerge className="w-3.5 h-3.5" /> Buscar coincidencia
                </button>
              </div>

              {loadMode === "append" && (
                <p className="text-xs text-slate-400 mb-2">Cada fila entra tal cual, ya con el mapeo aplicado.</p>
              )}

              {loadMode === "aggregate" && (
                <div className="space-y-2 mb-2">
                  <p className="text-xs text-violet-700 bg-violet-50 border border-violet-100 rounded-lg p-2">
                    Ejemplo: si agrupas por &quot;Numero de Identificacion&quot; y sumas &quot;Aporte total mensual&quot;,
                    un mismo NIT que aparece 3 veces en el archivo original queda en <strong>una sola fila</strong> con
                    el aporte de las 3 sumado. Sin esto activado, cada fila del archivo entra tal cual (3 filas, no 1).
                  </p>
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Agrupar por:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {mappedTargetFields.map((tf) => (
                        <button
                          key={tf}
                          onClick={() => toggleFieldIn(groupByFields, setGroupByFields, tf)}
                          className={`px-2 py-1 rounded-full text-[11px] border ${groupByFields.includes(tf) ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-500 border-slate-300"}`}
                        >
                          {(fields || []).find((f) => f.field_name === tf)?.field_label || tf}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Sumar:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {mappedTargetFields.map((tf) => (
                        <button
                          key={tf}
                          onClick={() => toggleFieldIn(sumFields, setSumFields, tf)}
                          className={`px-2 py-1 rounded-full text-[11px] border ${sumFields.includes(tf) ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-500 border-slate-300"}`}
                        >
                          {(fields || []).find((f) => f.field_name === tf)?.field_label || tf}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-slate-400">Varias filas con el mismo valor en las columnas de agrupar se colapsan en una sola, sumando las columnas elegidas.</p>
                </div>
              )}

              {loadMode === "match" && (
                <div className="space-y-2 mb-2">
                  <div>
                    <p className="text-xs text-slate-500 mb-1">Columnas clave (para ubicar el registro existente):</p>
                    <div className="flex flex-wrap gap-1.5">
                      {mappedTargetFields.map((tf) => (
                        <button
                          key={tf}
                          onClick={() => toggleFieldIn(matchFields, setMatchFields, tf)}
                          className={`px-2 py-1 rounded-full text-[11px] border ${matchFields.includes(tf) ? "bg-violet-600 text-white border-violet-600" : "bg-white text-slate-500 border-slate-300"}`}
                        >
                          {(fields || []).find((f) => f.field_name === tf)?.field_label || tf}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-slate-400">
                    Las demas columnas mapeadas se usaran para completar los registros que coincidan por estas claves
                    (las columnas marcadas como "Ignorar columna" no se cargan).
                  </p>
                  <button
                    onClick={handleMatchPreview}
                    disabled={previewing}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-violet-300 text-violet-700 hover:bg-violet-50 disabled:opacity-50"
                  >
                    {previewing ? <Spinner /> : <Search className="w-3.5 h-3.5" />} Vista previa de coincidencias
                  </button>
                  {matchPreviewResult && (
                    <p className="text-xs text-slate-600">
                      De <strong>{matchPreviewResult.total}</strong> registros: <strong className="text-emerald-600">{matchPreviewResult.matched}</strong> coinciden
                      con datos ya cargados y <strong className="text-indigo-600">{matchPreviewResult.new}</strong> son nuevos.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {mode !== "remap" && mode !== "grid" && (
            <button
              onClick={handleSubmit}
              disabled={busy}
              className="w-full mt-2 flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy ? <Spinner /> : <Plus className="w-4 h-4" />} Cargar fuente
            </button>
          )}
          {mode !== "remap" && mode !== "grid" && renderSubmitProgress()}
        </div>
      )}

      {toDelete && (
        <ConfirmDialog
          title="Eliminar fuente"
          message={`Se eliminaran los ${toDelete.records} registro(s) cargados de '${toDelete.source_type}'. Si ya consolidaste con esta fuente incluida, vuelve a consolidar despues para que el resultado deje de reflejarla.`}
          onCancel={() => setToDelete(null)}
          onConfirm={handleDeleteSource}
        />
      )}

      {mode === "grid" && gridFullScreen && (
        <div className="fixed inset-0 z-[100] bg-white p-6 flex flex-col">
          <div className="flex items-center justify-between mb-3 shrink-0">
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Table className="w-5 h-5 text-indigo-600" /> Captura manual — {reportCode} ({period})
            </h2>
          </div>
          <div className="flex-1 min-h-0">
            {renderGridEditor(true)}
          </div>
          <div className="pt-3 shrink-0">
            <button
              onClick={handleSubmitGrid}
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy ? <Spinner /> : <Plus className="w-4 h-4" />}
          {editingSourceType ? `Guardar cambios (${gridRecordCount} registro(s))` : `Cargar ${gridRecordCount} registro(s)`}
            </button>
            {renderSubmitProgress()}
          </div>
        </div>
      )}

      {largeSource && (
        <LargeSourceGrid
          reportCode={reportCode}
          period={period}
          sourceType={largeSource.sourceType}
          sourceLabel={largeSource.sourceLabel}
          totalCount={largeSource.totalCount}
          columnConfigs={gridColumnConfigs}
          onClose={() => setLargeSource(null)}
          pushToast={pushToast}
        />
      )}
    </div>
  );
}
