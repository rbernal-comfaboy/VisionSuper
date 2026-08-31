"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";
import type { IDatasource, IGetRowsParams } from "ag-grid-community";
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-alpine.css";
import { Minimize2, Save, X } from "lucide-react";
import { multiSourceAPI } from "@/lib/api";
import { Spinner } from "@/components/connector-ui";
import type { ColumnValidation } from "@/types/column-config";

// AG Grid v33+ requiere registrar los modulos explicitamente o varias funciones (incluido el
// Infinite Row Model que usa este componente) quedan silenciosamente deshabilitadas.
ModuleRegistry.registerModules([AllCommunityModule]);

const BLOCK_SIZE = 200;

interface LargeSourceGridProps {
  reportCode: string;
  period: string;
  sourceType: string;
  sourceLabel?: string;
  totalCount: number;
  columnConfigs: ColumnValidation[];
  onClose: () => void;
  pushToast: (kind: "ok" | "err", text: string) => void;
}

/**
 * Vista para fuentes cargadas con muchas filas (potencialmente ~1M) que NO se pueden abrir
 * completas en SpreadsheetGrid (jspreadsheet-ce renderiza una tabla HTML real sin
 * virtualizacion -- inviable bastante antes de llegar a ese volumen). Usa AG Grid con Infinite
 * Row Model: solo pide del backend los bloques de filas que realmente entran en pantalla
 * (paginado por offset, ver GET .../records-page), y nunca mantiene el dataset completo en
 * memoria del navegador. Las celdas editadas se acumulan y se guardan en lote via
 * PATCH .../records, sin reenviar filas que no cambiaron.
 */
export default function LargeSourceGrid({
  reportCode,
  period,
  sourceType,
  sourceLabel,
  totalCount,
  columnConfigs,
  onClose,
  pushToast,
}: LargeSourceGridProps) {
  const [dirtyCount, setDirtyCount] = useState(0);
  const [saving, setSaving] = useState(false);
  // Cada entrada es el snapshot completo de los campos de esa fila (no solo el campo editado) --
  // el PATCH reemplaza record_data entero, asi que hay que mandar la fila completa tal como
  // quedo, no un delta.
  const pendingEditsRef = useRef<Map<string, Record<string, any>>>(new Map());

  const columnDefs = useMemo(
    () =>
      columnConfigs.map((c) => ({
        field: c.field,
        headerName: c.header_name + (c.required ? " *" : ""),
        editable: true,
        flex: 1,
        minWidth: 140,
      })),
    [columnConfigs]
  );

  const defaultColDef = useMemo(() => ({ sortable: false, filter: false, resizable: true }), []);

  const datasource: IDatasource = useMemo(
    () => ({
      rowCount: totalCount,
      getRows: async (params: IGetRowsParams) => {
        try {
          const limit = params.endRow - params.startRow;
          const res = await multiSourceAPI.getSourceRecordsPage(reportCode, period, sourceType, {
            offset: params.startRow,
            limit,
          });
          const rows = res.data.records || [];
          const lastRow = rows.length < limit ? params.startRow + rows.length : -1;
          params.successCallback(rows, lastRow >= 0 ? lastRow : undefined);
        } catch {
          params.failCallback();
        }
      },
    }),
    [reportCode, period, sourceType, totalCount]
  );

  const handleCellValueChanged = useCallback((event: any) => {
    const { id, ...fields } = event.data;
    if (!id) return;
    pendingEditsRef.current.set(id, fields);
    setDirtyCount(pendingEditsRef.current.size);
  }, []);

  const handleSave = useCallback(async () => {
    const updates = Array.from(pendingEditsRef.current.entries()).map(([id, record_data]) => ({ id, record_data }));
    if (updates.length === 0) return;
    setSaving(true);
    try {
      const res = await multiSourceAPI.updateSourceRecords(reportCode, period, sourceType, updates);
      pendingEditsRef.current.clear();
      setDirtyCount(0);
      pushToast("ok", `${res.data.updated} registro(s) actualizados`);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error guardando los cambios");
    } finally {
      setSaving(false);
    }
  }, [reportCode, period, sourceType, pushToast]);

  return (
    <div className="fixed inset-0 z-[100] bg-white p-6 flex flex-col">
      <div className="flex items-center justify-between mb-3 shrink-0">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            {sourceLabel || sourceType} — {totalCount.toLocaleString("es-CO")} registro(s)
          </h2>
          <p className="text-xs text-slate-500">
            Fuente grande: se cargan por bloques a medida que te desplazas, no todo de una vez.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleSave}
            disabled={saving || dirtyCount === 0}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? <Spinner /> : <Save className="w-3.5 h-3.5" />} Guardar cambios{dirtyCount > 0 ? ` (${dirtyCount})` : ""}
          </button>
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50"
          >
            <Minimize2 className="w-3.5 h-3.5" /> Cerrar
          </button>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>
      {/* AG Grid necesita una altura explicita en pixeles en toda la cadena de ancestros -- con
          solo flex-1 (sin una altura fija en algun punto) el grid termina midiendo un alto de
          pocos pixeles y no renderiza filas, aunque el datasource si haya respondido. */}
      <div className="ag-theme-alpine rounded-lg border border-slate-200" style={{ height: "calc(100vh - 120px)" }}>
        <AgGridReact
          // AG Grid v33+ trae una "Theming API" nueva que por defecto ignora el tema CSS
          // clasico (ag-theme-alpine.css) que se esta importando aqui -- sin esto, la grilla
          // se veia sin estilos (filas enormes, sin lineas, tipografia de navegador). "legacy"
          // reactiva el modo de temas via clase CSS.
          theme="legacy"
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          rowModelType="infinite"
          datasource={datasource}
          cacheBlockSize={BLOCK_SIZE}
          maxBlocksInCache={20}
          onCellValueChanged={handleCellValueChanged}
          getRowId={(params: any) => String(params.data.id)}
        />
      </div>
    </div>
  );
}
