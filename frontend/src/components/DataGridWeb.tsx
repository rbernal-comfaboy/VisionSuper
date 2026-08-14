"use client";

import React, { useMemo, useCallback, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import type { ColDef, CellValueChangedEvent } from "ag-grid-community";
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-alpine.css";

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
}

export const DataGridWeb: React.FC<DataGridProps> = ({
  rowData,
  columnDefs,
  onCellValueChanged,
  isReadOnly = false,
  columnConfigs = [],
  onValidationErrors,
}) => {
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({});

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

      if (cellErrors[errorKey]) {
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
    [cellErrors]
  );

  const getTooltip = useCallback(
    (params: any): string => {
      const field = params.colDef?.field;
      const rowId = params.node?.id;
      const errorKey = `${rowId}-${field}`;
      return cellErrors[errorKey] || "";
    },
    [cellErrors]
  );

  const handleCellValueChanged = useCallback(
    (event: CellValueChangedEvent) => {
      const field = event.colDef.field || "";
      const rowId = event.node.id;
      const config = getConfigForField(field);
      const errorKey = `${rowId}-${field}`;

      let newValue = event.newValue;

      const oldErrors = { ...cellErrors };
      delete oldErrors[errorKey];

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
        const allErrors: ValidationError[] = Object.entries(oldErrors).map(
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

  return (
    <div className="w-full">
      {Object.keys(cellErrors).length > 0 && (
        <div className="mb-3 flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-2">
          <span className="text-sm font-medium text-red-800">
            {Object.keys(cellErrors).length} celda(s) con error de validacion
          </span>
        </div>
      )}

      <div className="ag-theme-alpine w-full h-[600px] rounded-lg shadow-sm border border-slate-200">
        <AgGridReact
          rowData={rowData}
          columnDefs={processedColumnDefs}
          defaultColDef={defaultColDef}
          onCellValueChanged={handleCellValueChanged}
          animateRows={true}
          rowSelection="multiple"
          suppressCopyRowsToClipboard={false}
          enableCellTextSelection={true}
        />
      </div>
    </div>
  );
};
