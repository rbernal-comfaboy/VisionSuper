"use client";

import React, { useMemo, useCallback, useState, useRef, useEffect } from "react";
import { AgGridReact } from "ag-grid-react";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";
import type { ColDef, CellValueChangedEvent } from "ag-grid-community";
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-alpine.css";
import { Download, Rows3, Rows2 } from "lucide-react";

// AG Grid v33+ usa una arquitectura modular: si no se registran los modulos, funciones como
// cellStyle, tooltipValueGetter, cell editors personalizados, seleccion de filas, filtros y
// api.refreshCells quedan silenciosamente deshabilitadas (sin error visible en la UI, solo un
// aviso en consola). Se registra una sola vez, a nivel de modulo, para toda la app.
ModuleRegistry.registerModules([AllCommunityModule]);

import { DropdownCellEditor } from "./grid/editors/DropdownCellEditor";
import { TextMaskCellEditor } from "./grid/editors/TextMaskCellEditor";
import { DateCellEditor } from "./grid/editors/DateCellEditor";

import {
  ColumnValidation,
  ValidationError,
  validateCell,
  autoFormatValue,
  applyDefaultIfEmpty,
} from "@/types/column-config";

interface DataGridProps {
  rowData: any[];
  columnDefs: any[];
  onCellValueChanged: (event: CellValueChangedEvent) => void;
  isReadOnly?: boolean;
  columnConfigs?: ColumnValidation[];
  onValidationErrors?: (errors: ValidationError[]) => void;
  /** Errores calculados fuera de la grilla (ej. respuesta de /regulatory-spec/validate), llave
   * "<rowIndex>-<field>" -> mensaje. Se combinan con los errores de edicion en vivo para pintar
   * las celdas en rojo y mostrar el tooltip, sin duplicar la logica de estilo/tooltip. */
  externalErrors?: Record<string, string>;
  /** Se dispara al pegar un bloque de celdas (Ctrl+V) copiado de Excel/Sheets sobre la grilla.
   * DataGridWeb solo detecta y parsea el pegado -- quien tiene el estado real de las filas
   * (el padre) decide como aplicarlo, incluyendo crear filas nuevas si hacen falta. */
  onPasteRows?: (startRowIndex: number, startField: string, pastedGrid: string[][]) => void;
  /** Alto de la grilla (ej. "600px" o "calc(100vh - 220px)" en modo pantalla completa). */
  height?: string;
}

export const DataGridWeb: React.FC<DataGridProps> = ({
  rowData,
  columnDefs,
  onCellValueChanged,
  isReadOnly = false,
  columnConfigs = [],
  onValidationErrors,
  externalErrors = {},
  onPasteRows,
  height = "600px",
}) => {
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({});
  const [quickFilter, setQuickFilter] = useState("");
  // Eje 3, item 25: densidad opcional -- grillas con muchas columnas (ej. 2-002A con 28 campos)
  // se ven mas comodas compactas, pero por defecto se mantiene la altura normal.
  const [compact, setCompact] = useState(false);
  const gridApiRef = useRef<any>(null);
  const mergedErrors = useMemo(() => ({ ...externalErrors, ...cellErrors }), [externalErrors, cellErrors]);

  // ag-grid no vuelve a evaluar cellStyle/tooltip solo porque cambio la funcion (mergedErrors
  // cambia por referencia en cada render) -- hay que forzar el refresco de las celdas ya
  // pintadas para que la validacion externa (ej. /regulatory-spec/validate) se refleje en rojo.
  useEffect(() => {
    gridApiRef.current?.refreshCells({ force: true });
  }, [mergedErrors]);

  const getConfigForField = useCallback(
    (field: string): ColumnValidation | undefined => {
      return columnConfigs.find((c) => c.field === field);
    },
    [columnConfigs]
  );

  const defaultColDef = useMemo(
    () => ({
      sortable: true,
      filter: true,
      resizable: true,
      editable: !isReadOnly,
      flex: 1,
      minWidth: 120,
    }),
    [isReadOnly]
  );

  const getCellEditor = useCallback(
    (config: ColumnValidation | undefined) => {
      if (!config || !config.validation) return undefined;

      const rule = config.validation;

      switch (rule.type) {
        case "enum":
          return DropdownCellEditor;
        case "text_length":
          return TextMaskCellEditor;
        case "date":
          return DateCellEditor;
        default:
          return undefined;
      }
    },
    []
  );

  const getCellEditorParams = useCallback(
    (config: ColumnValidation | undefined) => {
      if (!config || !config.validation) return {};

      const rule = config.validation;

      switch (rule.type) {
        case "enum":
          return {
            allowedValues: rule.params.allowed_values || [],
            valueMap: {},
          };
        case "text_length":
          return {
            exactLength: rule.params.exact,
            padChar: rule.params.pad_char,
            padSide: rule.params.pad_side,
            maxLength: rule.params.max_length,
            pattern: rule.params.pattern,
          };
        case "date":
          return {
            minDate: rule.params.min as string,
            maxDate: rule.params.max as string,
          };
        default:
          return {};
      }
    },
    []
  );

  const getCellStyle = useCallback(
    (params: any) => {
      const field = params.colDef?.field;
      const rowId = params.node?.id;
      const errorKey = `${rowId}-${field}`;

      if (mergedErrors[errorKey]) {
        return {
          backgroundColor: "#fee2e2",
          border: "1px solid #ef4444",
          color: "#991b1b",
        };
      }

      if (params.data?.errores && params.data.errores[field]) {
        return {
          backgroundColor: "#fee2e2",
          border: "1px solid #ef4444",
          color: "#991b1b",
        };
      }

      return null;
    },
    [mergedErrors]
  );

  const getTooltip = useCallback(
    (params: any): string => {
      const field = params.colDef?.field;
      const rowId = params.node?.id;
      const errorKey = `${rowId}-${field}`;
      return mergedErrors[errorKey] || "";
    },
    [mergedErrors]
  );

  const handleCellValueChanged = useCallback(
    (event: CellValueChangedEvent) => {
      const field = event.colDef.field || "";
      const rowId = event.node.id;
      const config = getConfigForField(field);
      const errorKey = `${rowId}-${field}`;

      let newValue = event.newValue;

      const oldErrors = { ...cellErrors };
      // String vacio (no "delete") para que siempre gane sobre un externalError desactualizado
      // de esa misma celda -- si el usuario corrige el valor, la celda deja de verse en rojo de
      // inmediato en vez de esperar a la proxima corrida de /regulatory-spec/validate.
      oldErrors[errorKey] = "";

      if (newValue === null || newValue === undefined || String(newValue).trim() === "") {
        if (config?.required && config.default_value !== null && config.default_value !== undefined) {
          newValue = config.default_value;
          event.data[field] = newValue;
        }
      }

      if (config?.auto_format && newValue !== null && newValue !== undefined) {
        const formatted = autoFormatValue(newValue, config.auto_format);
        if (formatted !== newValue) {
          newValue = formatted;
          event.data[field] = newValue;
        }
      }

      const validationError = validateCell(newValue, config || { field, header_name: field, required: false });
      if (validationError) {
        oldErrors[errorKey] = validationError;
      }

      setCellErrors(oldErrors);

      if (onValidationErrors) {
        const allErrors: ValidationError[] = Object.entries(oldErrors).filter(([, message]) => !!message).map(
          ([key, message]) => {
            const [rId, f] = key.split("-");
            return {
              field: f,
              rowId: Number(rId),
              message,
              value: event.data[f],
            };
          }
        );
        onValidationErrors(allErrors);
      }

      onCellValueChanged(event);
    },
    [cellErrors, getConfigForField, onCellValueChanged, onValidationErrors]
  );

  const processedColumnDefs = useMemo(() => {
    return columnDefs.map((col) => {
      const config = getConfigForField(col.field);
      const cellEditor = getCellEditor(config);
      const cellEditorParams = getCellEditorParams(config);

      return {
        ...col,
        cellStyle: getCellStyle,
        tooltipValueGetter: getTooltip,
        ...(cellEditor ? { cellEditor, cellEditorParams } : {}),
      };
    });
  }, [columnDefs, getConfigForField, getCellEditor, getCellEditorParams, getCellStyle, getTooltip]);

  const errorCellCount = Object.values(mergedErrors).filter(Boolean).length;

  const onGridReady = useCallback((params: any) => {
    gridApiRef.current = params.api;
  }, []);

  // Eje 3, item 24: exportar directo a CSV (se abre en Excel) sin tener que pasar por el
  // backend -- usa la API nativa de AG Grid sobre los datos ya renderizados/filtrados.
  const handleExportCsv = useCallback(() => {
    gridApiRef.current?.exportDataAsCsv({ fileName: `exportacion_${Date.now()}.csv` });
  }, []);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      if (!onPasteRows || !gridApiRef.current) return;
      const focused = gridApiRef.current.getFocusedCell();
      if (!focused) return;
      const text = e.clipboardData.getData("text/plain");
      if (!text) return;
      e.preventDefault();
      const rows = text.replace(/\r/g, "").split("\n");
      while (rows.length && rows[rows.length - 1] === "") rows.pop();
      const pastedGrid = rows.map((r) => r.split("\t"));
      if (pastedGrid.length === 0) return;
      const startField = focused.column.getColId();
      onPasteRows(focused.rowIndex, startField, pastedGrid);
    },
    [onPasteRows]
  );

  return (
    <div className="w-full h-full flex flex-col">
      <div className="flex items-center justify-between gap-3 mb-2">
        <input
          type="text"
          value={quickFilter}
          onChange={(e) => setQuickFilter(e.target.value)}
          placeholder="Buscar en toda la hoja..."
          className="w-64 px-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-200"
        />
        <div className="flex items-center gap-2 shrink-0">
          {errorCellCount > 0 && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
              <span className="text-xs font-medium text-red-800">
                {errorCellCount} celda(s) con error de validacion
              </span>
            </div>
          )}
          <button
            onClick={() => setCompact((c) => !c)}
            title={compact ? "Densidad normal" : "Densidad compacta"}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
          >
            {compact ? <Rows3 className="w-3.5 h-3.5" /> : <Rows2 className="w-3.5 h-3.5" />}
            {compact ? "Normal" : "Compacta"}
          </button>
          <button
            onClick={handleExportCsv}
            title="Exportar a Excel (CSV)"
            className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Exportar
          </button>
        </div>
      </div>

      <div className="ag-theme-alpine w-full flex-1 rounded-lg shadow-sm border border-slate-200" style={{ height }} onPaste={handlePaste}>
        <AgGridReact
          // AG Grid v33+ ignora por defecto el tema CSS clasico (ag-theme-alpine.css) a favor
          // de su nueva Theming API -- sin esto la grilla se ve sin estilos (filas enormes,
          // sin lineas). "legacy" reactiva el modo de temas via clase CSS.
          theme="legacy"
          rowData={rowData}
          columnDefs={processedColumnDefs}
          defaultColDef={defaultColDef}
          rowHeight={compact ? 26 : undefined}
          headerHeight={compact ? 28 : undefined}
          onCellValueChanged={handleCellValueChanged}
          onGridReady={onGridReady}
          getRowId={(params: any) => String(params.data.id)}
          quickFilterText={quickFilter}
          animateRows={true}
          rowSelection="multiple"
          suppressCopyRowsToClipboard={false}
          enableCellTextSelection={true}
        />
      </div>
    </div>
  );
};
