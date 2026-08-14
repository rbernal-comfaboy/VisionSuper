"use client";

import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Save,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Settings,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import Link from "next/link";
import { columnConfigAPI } from "@/lib/api";
import type { ColumnValidation } from "@/types/column-config";

const VALIDATION_TYPES = [
  { value: "enum", label: "Lista de Valores (Enum)" },
  { value: "date", label: "Fecha (YYYY-MM-DD)" },
  { value: "numeric_range", label: "Rango Numerico" },
  { value: "text_length", label: "Longitud de Texto" },
  { value: "regex_pattern", label: "Expresion Regular" },
  { value: "required", label: "Solo Requerido" },
];

const AUTO_FORMAT_TYPES = [
  { value: "pad_left", label: "Relleno Izquierda (0000)" },
  { value: "pad_right", label: "Relleno Derecha" },
  { value: "uppercase", label: "Mayusculas" },
  { value: "lowercase", label: "Minusculas" },
  { value: "remove_spaces", label: "Sin Espacios" },
];

const DATA_TYPES = [
  { value: "string", label: "Texto" },
  { value: "integer", label: "Entero" },
  { value: "decimal", label: "Decimal" },
  { value: "date", label: "Fecha" },
  { value: "boolean", label: "Booleano" },
];

interface ColumnForm extends ColumnValidation {
  validationType: string;
  enumValues: string;
  textMin: string;
  textMax: string;
  textExact: string;
  padChar: string;
  padLength: string;
  numMin: string;
  numMax: string;
  numDecimals: string;
  dateMin: string;
  dateMax: string;
  regexPattern: string;
  regexMessage: string;
}

function newColumnForm(): ColumnForm {
  return {
    field: "",
    header_name: "",
    data_type: "string",
    width: 150,
    editable: true,
    required: true,
    default_value: "",
    validationType: "required",
    enumValues: "",
    textMin: "",
    textMax: "",
    textExact: "",
    padChar: "0",
    padLength: "10",
    numMin: "0",
    numMax: "999999",
    numDecimals: "0",
    dateMin: "2020-01-01",
    dateMax: "2030-12-31",
    regexPattern: "",
    regexMessage: "",
  };
}

function configToForm(cfg: ColumnValidation): ColumnForm {
  const v = cfg.validation;
  let validationType = "required";
  const form: ColumnForm = {
    ...cfg,
    validationType: "required",
    enumValues: "",
    textMin: "",
    textMax: "",
    textExact: "",
    padChar: cfg.auto_format?.char || "0",
    padLength: String(cfg.auto_format?.length || 10),
    numMin: "0",
    numMax: "999999",
    numDecimals: "0",
    dateMin: "",
    dateMax: "",
    regexPattern: "",
    regexMessage: "",
  };

  if (v) {
    validationType = v.type;
    form.validationType = v.type;
    switch (v.type) {
      case "enum":
        form.enumValues = (v.params.allowed_values || []).join(", ");
        break;
      case "text_length":
        form.textMin = String(v.params.min_length || "");
        form.textMax = String(v.params.max_length || "");
        form.textExact = String(v.params.exact || "");
        break;
      case "numeric_range":
        form.numMin = String(v.params.min ?? "");
        form.numMax = String(v.params.max ?? "");
        form.numDecimals = String(v.params.decimals ?? "0");
        break;
      case "date":
        form.dateMin = String(v.params.min || "");
        form.dateMax = String(v.params.max || "");
        break;
      case "regex_pattern":
        form.regexPattern = v.params.pattern || "";
        form.regexMessage = v.message || "";
        break;
    }
  }

  if (cfg.auto_format) {
    form.padChar = cfg.auto_format.char || "0";
    form.padLength = String(cfg.auto_format.length || 10);
  }

  return form;
}

function formToConfig(form: ColumnForm): ColumnValidation {
  let validation: ColumnValidation["validation"] = undefined;

  switch (form.validationType) {
    case "enum":
      validation = {
        type: "enum",
        params: { allowed_values: form.enumValues.split(",").map((s) => s.trim()).filter(Boolean) },
        message: `Valores permitidos: ${form.enumValues}`,
      };
      break;
    case "text_length":
      validation = {
        type: "text_length",
        params: {
          min_length: form.textMin ? Number(form.textMin) : undefined,
          max_length: form.textMax ? Number(form.textMax) : undefined,
          exact: form.textExact ? Number(form.textExact) : undefined,
        },
      };
      break;
    case "numeric_range":
      validation = {
        type: "numeric_range",
        params: {
          min: form.numMin ? Number(form.numMin) : undefined,
          max: form.numMax ? Number(form.numMax) : undefined,
          decimals: form.numDecimals ? Number(form.numDecimals) : undefined,
        },
      };
      break;
    case "date":
      validation = {
        type: "date",
        params: {
          format: "YYYY-MM-DD",
          min: form.dateMin || undefined,
          max: form.dateMax || undefined,
        },
      };
      break;
    case "regex_pattern":
      validation = {
        type: "regex_pattern",
        params: { pattern: form.regexPattern },
        message: form.regexMessage || "Formato no valido",
      };
      break;
    default:
      validation = { type: "required", params: {} };
  }

  return {
    field: form.field,
    header_name: form.header_name,
    data_type: form.data_type,
    width: Number(form.width) || 150,
    editable: form.editable,
    required: form.required,
    default_value: form.default_value,
    validation,
    auto_format:
      form.validationType !== "required"
        ? { type: form.padChar ? "pad_left" : "uppercase" as const, char: form.padChar, length: Number(form.padLength) || 10 }
        : undefined,
  };
}

export default function ColumnConfigAdminPage() {
  const [templateCode, setTemplateCode] = useState("CE_2025_00008");
  const [columns, setColumns] = useState<ColumnForm[]>([]);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveResult, setSaveResult] = useState<"ok" | "error" | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadConfig();
  }, [templateCode]);

  const loadConfig = async () => {
    setLoading(true);
    try {
      const resp = await columnConfigAPI.getByTemplate(templateCode);
      const cfgs: ColumnValidation[] = resp.data.columns;
      setColumns(cfgs.map(configToForm));
    } catch {
      setColumns([]);
    } finally {
      setLoading(false);
    }
  };

  const addColumn = () => {
    setColumns([...columns, newColumnForm()]);
    setExpandedIdx(columns.length);
  };

  const removeColumn = (idx: number) => {
    setColumns(columns.filter((_, i) => i !== idx));
    if (expandedIdx === idx) setExpandedIdx(null);
  };

  const updateColumn = (idx: number, updates: Partial<ColumnForm>) => {
    const newCols = [...columns];
    newCols[idx] = { ...newCols[idx], ...updates };
    setColumns(newCols);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveResult(null);
    try {
      const configs = columns.map(formToConfig);
      await columnConfigAPI.upsert(templateCode, configs);
      setSaveResult("ok");
    } catch {
      setSaveResult("error");
    } finally {
      setSaving(false);
      setTimeout(() => setSaveResult(null), 4000);
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/dashboard" className="p-2 hover:bg-slate-100 rounded-lg">
          <ArrowLeft className="w-5 h-5 text-slate-600" />
        </Link>
        <div className="flex-1">
          <h1 className="text-3xl font-bold text-slate-900">Configuracion de Columnas</h1>
          <p className="text-slate-500 mt-1">Define las reglas de validacion y autoformato por columna</p>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
        <label className="text-sm font-medium text-slate-700">Template:</label>
        <select
          value={templateCode}
          onChange={(e) => setTemplateCode(e.target.value)}
          className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
        >
          <option value="CE_2025_00008">CE_2025_00008</option>
        </select>
        <button
          onClick={loadConfig}
          disabled={loading}
          className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
        >
          {loading ? "Cargando..." : "Cargar"}
        </button>
        <div className="flex-1" />
        <button onClick={addColumn} className="flex items-center gap-1 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">
          <Plus className="w-4 h-4" /> Agregar Columna
        </button>
        <button
          onClick={handleSave}
          disabled={saving || columns.length === 0}
          className="flex items-center gap-1 px-4 py-1.5 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Guardar
        </button>
      </div>

      {saveResult === "ok" && (
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 p-3 rounded-lg">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span className="text-sm text-emerald-800">Configuracion guardada correctamente</span>
        </div>
      )}
      {saveResult === "error" && (
        <div className="flex items-center gap-2 bg-red-50 border border-red-200 p-3 rounded-lg">
          <AlertCircle className="w-4 h-4 text-red-600" />
          <span className="text-sm text-red-800">Error al guardar la configuracion</span>
        </div>
      )}

      <div className="space-y-3">
        {columns.map((col, idx) => (
          <div key={idx} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div
              className="flex items-center justify-between p-4 cursor-pointer hover:bg-slate-50"
              onClick={() => setExpandedIdx(expandedIdx === idx ? null : idx)}
            >
              <div className="flex items-center gap-4">
                <span className="w-6 h-6 rounded bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center">
                  {idx + 1}
                </span>
                <div>
                  <span className="font-medium text-slate-900">
                    {col.header_name || "Sin nombre"} ({col.field || "sin campo"})
                  </span>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs px-2 py-0.5 bg-slate-100 text-slate-600 rounded">{col.data_type}</span>
                    {col.required && <span className="text-xs px-2 py-0.5 bg-red-50 text-red-600 rounded">Requerido</span>}
                    <span className="text-xs px-2 py-0.5 bg-blue-50 text-blue-600 rounded">{col.validationType}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={(e) => { e.stopPropagation(); removeColumn(idx); }} className="p-1 hover:bg-red-50 rounded">
                  <Trash2 className="w-4 h-4 text-red-500" />
                </button>
                {expandedIdx === idx ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
              </div>
            </div>

            {expandedIdx === idx && (
              <div className="border-t border-slate-200 p-4 space-y-4 bg-slate-50">
                <div className="grid grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Campo (key)</label>
                    <input value={col.field} onChange={(e) => updateColumn(idx, { field: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" placeholder="entidad" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Titulo Columna</label>
                    <input value={col.header_name} onChange={(e) => updateColumn(idx, { header_name: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" placeholder="Entidad" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Tipo Dato</label>
                    <select value={col.data_type} onChange={(e) => updateColumn(idx, { data_type: e.target.value as any })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm">
                      {DATA_TYPES.map((dt) => <option key={dt.value} value={dt.value}>{dt.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Ancho (px)</label>
                    <input type="number" value={col.width} onChange={(e) => updateColumn(idx, { width: Number(e.target.value) })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Validacion</label>
                    <select value={col.validationType} onChange={(e) => updateColumn(idx, { validationType: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm">
                      {VALIDATION_TYPES.map((vt) => <option key={vt.value} value={vt.value}>{vt.label}</option>)}
                    </select>
                  </div>
                  <div className="flex items-end gap-4">
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={col.required} onChange={(e) => updateColumn(idx, { required: e.target.checked })} className="rounded" />
                      Requerido
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={col.editable} onChange={(e) => updateColumn(idx, { editable: e.target.checked })} className="rounded" />
                      Editable
                    </label>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Valor por Defecto</label>
                    <input value={col.default_value ?? ""} onChange={(e) => updateColumn(idx, { default_value: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" placeholder="0" />
                  </div>
                </div>

                {col.validationType === "enum" && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Valores Permitidos (separados por coma)</label>
                    <input value={col.enumValues} onChange={(e) => updateColumn(idx, { enumValues: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" placeholder="1, 2, 3" />
                  </div>
                )}

                {col.validationType === "numeric_range" && (
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Minimo</label>
                      <input type="number" value={col.numMin} onChange={(e) => updateColumn(idx, { numMin: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Maximo</label>
                      <input type="number" value={col.numMax} onChange={(e) => updateColumn(idx, { numMax: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Decimales</label>
                      <input type="number" value={col.numDecimals} onChange={(e) => updateColumn(idx, { numDecimals: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
                    </div>
                  </div>
                )}

                {col.validationType === "text_length" && (
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Min Longitud</label>
                      <input type="number" value={col.textMin} onChange={(e) => updateColumn(idx, { textMin: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Max Longitud</label>
                      <input type="number" value={col.textMax} onChange={(e) => updateColumn(idx, { textMax: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Longitud Exacta</label>
                      <input type="number" value={col.textExact} onChange={(e) => updateColumn(idx, { textExact: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
                    </div>
                  </div>
                )}

                {col.validationType === "regex_pattern" && (
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Expresion Regular</label>
                      <input value={col.regexPattern} onChange={(e) => updateColumn(idx, { regexPattern: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm font-mono" placeholder="^\d{9}-\d$" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Mensaje de Error</label>
                      <input value={col.regexMessage} onChange={(e) => updateColumn(idx, { regexMessage: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" placeholder="Formato: 123456789-0" />
                    </div>
                  </div>
                )}

                {col.validationType === "date" && (
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Fecha Minima</label>
                      <input type="date" value={col.dateMin} onChange={(e) => updateColumn(idx, { dateMin: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">Fecha Maxima</label>
                      <input type="date" value={col.dateMax} onChange={(e) => updateColumn(idx, { dateMax: e.target.value })} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Auto-Formato</label>
                    <select value={col.padChar ? "pad_left" : ""} onChange={(e) => {}} className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm" disabled>
                      <option value="">Ninguno</option>
                      {AUTO_FORMAT_TYPES.map((af) => <option key={af.value} value={af.value}>{af.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Relleno con (char + length)</label>
                    <div className="flex gap-2">
                      <input value={col.padChar} onChange={(e) => updateColumn(idx, { padChar: e.target.value })} className="w-16 px-3 py-1.5 border border-slate-300 rounded-lg text-sm" placeholder="0" />
                      <input type="number" value={col.padLength} onChange={(e) => updateColumn(idx, { padLength: e.target.value })} className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-sm" placeholder="10" />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}

        {columns.length === 0 && !loading && (
          <div className="bg-white p-12 rounded-xl border border-slate-200 shadow-sm text-center">
            <Settings className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500">No hay columnas configuradas para este template</p>
            <button onClick={addColumn} className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700">
              Agregar Primera Columna
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
