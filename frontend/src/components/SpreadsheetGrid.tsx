"use client";

import React, { useEffect, useImperativeHandle, useRef, forwardRef } from "react";
import jspreadsheet from "jspreadsheet-ce";
import "jspreadsheet-ce/dist/jspreadsheet.css";
import "jsuites/dist/jsuites.css";
import type { ColumnValidation } from "@/types/column-config";

export interface SpreadsheetGridHandle {
  /** Filas actuales de la hoja (una fila = un objeto con los field_name como llaves), sin
   * incluir filas totalmente en blanco (la fila de repuesto que jspreadsheet siempre agrega). */
  getRecords: () => Record<string, any>[];
}

interface SpreadsheetGridProps {
  /** Columnas reales de la plantilla (field/header_name/required/validation.max_length). */
  columnConfigs: ColumnValidation[];
  /** Filas iniciales -- solo se usan al montar la hoja, no se vuelven a aplicar en cada render
   * (jspreadsheet mantiene su propio estado interno de edicion). */
  initialRows?: Record<string, any>[];
  /** Errores calculados fuera de la hoja (ej. /regulatory-spec/validate), llave
   * "<rowIndex>-<field>" -> mensaje. Se pintan en rojo con tooltip via title. */
  externalErrors?: Record<string, string>;
  height?: string;
  /** Se dispara con cada cambio (edicion, pegado, insertar/eliminar fila) -- el padre debe leer
   * los datos actuales via el ref si los necesita (getRecords), esto solo avisa que cambiaron. */
  onChange?: () => void;
}

const SpreadsheetGrid = forwardRef<SpreadsheetGridHandle, SpreadsheetGridProps>(
  ({ columnConfigs, initialRows, externalErrors = {}, height = "600px", onChange }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const instanceRef = useRef<any>(null);
    const fieldOrderRef = useRef<string[]>([]);
    const paintedCellsRef = useRef<Set<string>>(new Set());
    const columnsKey = columnConfigs.map((c) => c.field).join(",");

    useImperativeHandle(ref, () => ({
      getRecords: () => {
        const inst = instanceRef.current;
        const fieldOrder = fieldOrderRef.current;
        if (!inst) return [];
        const rows: any[][] = inst.getData();
        return rows
          .map((row) => Object.fromEntries(fieldOrder.map((f, i) => [f, row[i]])))
          .filter((record) => Object.values(record).some((v) => v !== null && v !== undefined && String(v).trim() !== ""));
      },
    }));

    useEffect(() => {
      if (!containerRef.current) return;
      // En desarrollo, React StrictMode invoca este efecto dos veces (montar -> limpiar ->
      // montar) para detectar cleanups faltantes. jspreadsheet.destroy() no siempre remueve
      // todo su DOM (toolbar/buscador quedan como hijos sueltos), dejando una segunda hoja
      // encimada -- se fuerza a vaciar el contenedor antes de crear la instancia.
      containerRef.current.innerHTML = "";

      const fieldOrder = columnConfigs.map((c) => c.field);
      fieldOrderRef.current = fieldOrder;

      const columns = columnConfigs.map((c) => ({
        type: "text" as const,
        title: c.header_name + (c.required ? " *" : ""),
        name: c.field,
        width: 170,
      }));

      const data = (initialRows || []).map((row) => fieldOrder.map((f) => row[f] ?? ""));

      const instances = jspreadsheet(containerRef.current, {
        worksheets: [
          {
            data: data.length ? data : undefined,
            columns,
            minDimensions: [fieldOrder.length, Math.max(10, data.length + 3)],
            minSpareRows: 2,
            columnSorting: true,
            filters: true,
            search: true,
            toolbar: true,
            allowInsertRow: true,
            allowManualInsertRow: true,
            allowDeleteRow: true,
            allowInsertColumn: false,
            allowDeleteColumn: false,
            allowRenameColumn: false,
            freezeColumns: 1,
            tableOverflow: true,
            tableHeight: height,
            onafterchanges: () => onChange?.(),
            oninsertrow: () => onChange?.(),
            ondeleterow: () => onChange?.(),
          } as any,
        ],
      });
      instanceRef.current = instances[0];

      return () => {
        if (containerRef.current) {
          try {
            (jspreadsheet as any).destroy(containerRef.current, true);
          } catch {
            // ya destruida
          }
          containerRef.current.innerHTML = "";
        }
        instanceRef.current = null;
      };
      // Solo se reinicializa la hoja si cambia el set de columnas (ej. cambio de reporte) --
      // los datos y errores se actualizan por metodos imperativos para no perder la edicion en curso.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [columnsKey, height]);

    useEffect(() => {
      const inst = instanceRef.current;
      if (!inst) return;
      const helpers = (jspreadsheet as any).helpers;
      const fieldOrder = fieldOrderRef.current;

      if (paintedCellsRef.current.size > 0) {
        const toReset: Record<string, any> = {};
        for (const cellName of paintedCellsRef.current) toReset[cellName] = null;
        inst.resetStyle(toReset, true);
        paintedCellsRef.current.clear();
      }

      for (const [key, message] of Object.entries(externalErrors)) {
        if (!message) continue;
        const sep = key.indexOf("-");
        const rowIdx = Number(key.slice(0, sep));
        const field = key.slice(sep + 1);
        const colIdx = fieldOrder.indexOf(field);
        if (colIdx === -1 || Number.isNaN(rowIdx)) continue;
        const cellName = helpers.getCellNameFromCoords(colIdx, rowIdx);
        inst.setStyle(cellName, "background-color", "#fee2e2", true);
        inst.setStyle(cellName, "border", "1px solid #ef4444", true);
        inst.setStyle(cellName, "color", "#991b1b", true);
        const cellEl = inst.getCell(cellName);
        if (cellEl) cellEl.title = message;
        paintedCellsRef.current.add(cellName);
      }
    }, [externalErrors]);

    // jspreadsheet dimensiona su tabla interna (.jss_content) al ancho real de las columnas
    // (aqui, mas de 2700px con todas las columnas de la plantilla) y no la limita al ancho
    // disponible del contenedor padre -- sin este overflow-x propio, la tabla se desborda
    // silenciosamente fuera de la tarjeta en vez de generar una barra de desplazamiento.
    return <div ref={containerRef} className="w-full overflow-x-auto" />;
  }
);

SpreadsheetGrid.displayName = "SpreadsheetGrid";

export default SpreadsheetGrid;
