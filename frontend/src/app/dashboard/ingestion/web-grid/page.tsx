"use client";

import React, { useState, useCallback, useEffect } from "react";
import { DataGridWeb } from "@/components/DataGridWeb";
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Settings,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { columnConfigAPI } from "@/lib/api";
import type { ColumnValidation, ValidationError } from "@/types/column-config";

const FALLBACK_COLUMNS = [
  { headerName: "Entidad", field: "entidad", editable: true },
  { headerName: "Tipo Aporte", field: "tipo_aporte", editable: true },
  { headerName: "No. Afiliados", field: "num_afiliados", editable: true, type: "numericColumn" as const },
  { headerName: "Aporte Total", field: "aporte_total", editable: true, type: "numericColumn" as const },
  { headerName: "Razon Social", field: "razon_social", editable: true },
  { headerName: "NIT", field: "nit", editable: true },
];

const FALLBACK_CONFIGS: ColumnValidation[] = [
  { field: "entidad", header_name: "Entidad", required: true, default_value: "" },
  { field: "tipo_aporte", header_name: "Tipo Aporte", required: true, default_value: "1", validation: { type: "enum", params: { allowed_values: ["1", "2", "3"] }, message: "Solo se permite 1, 2 o 3" } },
  { field: "num_afiliados", header_name: "No. Afiliados", required: true, default_value: 0, validation: { type: "numeric_range", params: { min: 0, max: 999999, decimals: 0 } }, auto_format: { type: "pad_left", char: "0", length: 8 } },
  { field: "aporte_total", header_name: "Aporte Total", required: true, default_value: 0, validation: { type: "numeric_range", params: { min: 0, max: 999999999999, decimals: 2 } } },
  { field: "razon_social", header_name: "Razon Social", required: true, default_value: "", validation: { type: "text_length", params: { min_length: 2, max_length: 100 } }, auto_format: { type: "uppercase" } },
  { field: "nit", header_name: "NIT", required: true, default_value: "", validation: { type: "regex_pattern", params: { pattern: "^\\d{9}-\\d$" }, message: "Formato: 123456789-0" } },
];

export default function WebGridPage() {
  const [templateCode, setTemplateCode] = useState("CE_2025_00008");
  const [columnConfigs, setColumnConfigs] = useState<ColumnValidation[]>(FALLBACK_CONFIGS);
  const [columns, setColumns] = useState<any[]>(FALLBACK_COLUMNS);
  const [rowData, setRowData] = useState<any[]>([]);
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>([]);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [configLoaded, setConfigLoaded] = useState(false);

  useEffect(() => {
    loadConfig();
  }, [templateCode]);

  const loadConfig = async () => {
    setLoading(true);
    try {
      const resp = await columnConfigAPI.getByTemplate(templateCode);
      const cfgs: ColumnValidation[] = resp.data.columns;
      setColumnConfigs(cfgs);

      const cols = cfgs.map((c) => ({
        headerName: c.header_name,
        field: c.field,
        editable: c.editable !== false,
        type: c.data_type === "integer" || c.data_type === "decimal" ? ("numericColumn" as const) : undefined,
        width: c.width || 150,
      }));
      setColumns(cols);
      setConfigLoaded(true);
    } catch {
      setColumnConfigs(FALLBACK_CONFIGS);
      setColumns(FALLBACK_COLUMNS);
      setConfigLoaded(false);
    } finally {
      setLoading(false);
    }
  };

  const addRow = () => {
    const newId = Math.max(...rowData.map((r) => r.id), 0) + 1;
    const newRow: any = { id: newId };
    columnConfigs.forEach((cfg) => {
      newRow[cfg.field] = cfg.default_value !== null && cfg.default_value !== undefined
        ? cfg.default_value
        : "";
    });
    setRowData([...rowData, newRow]);
  };

  const removeLastRow = () => {
    if (rowData.length > 1) {
      setRowData(rowData.slice(0, -1));
    }
  };

  const validateAll = () => {
    const errors: ValidationError[] = [];
    rowData.forEach((row, idx) => {
      columnConfigs.forEach((cfg) => {
        const val = row[cfg.field];
        const strVal = val === null || val === undefined ? "" : String(val).trim();
        if (cfg.required && strVal === "") {
          errors.push({
            field: cfg.field,
            rowId: idx,
            message: `"${cfg.header_name}" es requerido`,
            value: val,
          });
        }
      });
    });
    setValidationErrors(errors);
    return errors;
  };

  const handleSave = () => {
    const errors = validateAll();
    if (errors.length > 0) return;
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  const handleCellValueChanged = useCallback((event: any) => {
    const newData = [...rowData];
    const idx = newData.findIndex((r) => r.id === event.data.id);
    if (idx !== -1) {
      newData[idx] = { ...event.data };
      setRowData(newData);
    }
  }, [rowData]);

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/dashboard/ingestion" className="p-2 hover:bg-slate-100 rounded-lg">
          <ArrowLeft className="w-5 h-5 text-slate-600" />
        </Link>
        <div className="flex-1">
          <h1 className="text-3xl font-bold text-slate-900">Web Grid (Captura Manual)</h1>
          <p className="text-slate-500 mt-1">Captura directa en tabla interactiva con validacion</p>
        </div>
      </div>

      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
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
              className="flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
              Recargar Config
            </button>
          </div>
          <div className="flex items-center gap-2">
            {configLoaded ? (
              <span className="text-xs text-emerald-600 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> Configuracion cargada desde BD
              </span>
            ) : (
              <span className="text-xs text-amber-600 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" /> Usando configuracion por defecto
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-semibold text-slate-900">Tabla de Captura</h2>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 mr-2">{rowData.length} filas</span>
            <button onClick={addRow} className="flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50">
              <Plus className="w-3 h-3" /> Agregar Fila
            </button>
            <button onClick={removeLastRow} className="flex items-center gap-1 px-3 py-1.5 border border-red-300 text-red-600 rounded-lg text-xs font-medium hover:bg-red-50">
              <Trash2 className="w-3 h-3" /> Eliminar
            </button>
            <button onClick={validateAll} className="flex items-center gap-1 px-3 py-1.5 border border-amber-300 text-amber-700 rounded-lg text-xs font-medium hover:bg-amber-50">
              <AlertCircle className="w-3 h-3" /> Validar Todo
            </button>
            <button
              onClick={handleSave}
              disabled={validationErrors.length > 0}
              className="flex items-center gap-1 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="w-3 h-3" /> Guardar
            </button>
          </div>
        </div>

        {saved && (
          <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 p-3 rounded-lg">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span className="text-sm text-emerald-800">Datos guardados correctamente</span>
          </div>
        )}

        {validationErrors.length > 0 && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 space-y-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-red-600" />
              <span className="text-sm font-medium text-red-800">
                {validationErrors.length} error(es) de validacion encontrado(s):
              </span>
            </div>
            <div className="max-h-32 overflow-y-auto space-y-1">
              {validationErrors.slice(0, 10).map((err, i) => (
                <p key={i} className="text-xs text-red-700">
                  Fila {err.rowId + 1}, Campo "{err.field}": {err.message}
                </p>
              ))}
              {validationErrors.length > 10 && (
                <p className="text-xs text-red-500">
                  ... y {validationErrors.length - 10} errores mas
                </p>
              )}
            </div>
          </div>
        )}

        <DataGridWeb
          rowData={rowData}
          columnDefs={columns}
          onCellValueChanged={handleCellValueChanged}
          columnConfigs={columnConfigs}
          onValidationErrors={setValidationErrors}
        />

        <p className="text-xs text-slate-400 text-center">
          Doble clic en una celda para editar | Ctrl+C / Ctrl+V desde Excel | Los valores vacios se completan con el valor por defecto
        </p>
      </div>
    </div>
  );
}
