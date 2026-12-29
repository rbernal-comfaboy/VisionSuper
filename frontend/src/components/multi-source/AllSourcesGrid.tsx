"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import { ModuleRegistry, AllCommunityModule } from "ag-grid-community";
import type { IDatasource, IGetRowsParams } from "ag-grid-community";
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-alpine.css";
import { Save, X } from "lucide-react";
import { multiSourceAPI } from "@/lib/api";
import { Spinner } from "@/components/connector-ui";
import type { ColumnValidation } from "@/types/column-config";

// AG Grid v33+ requiere registrar los modulos explicitamente o el Infinite Row Model queda
// silenciosamente deshabilitado.
ModuleRegistry.registerModules([AllCommunityModule]);

const BLOCK_SIZE = 200;

interface AllSourcesGridProps {
  reportCode: string;
  period: string;
  totalCount: number;
  columnConfigs: ColumnValidation[];
  onClose: () => void;
  pushToast: (kind: "ok" | "err", text: string) => void;
}

/**
 * Vista "Ver" de Completitud por campo: muestra y permite editar TODOS los registros crudos
 * de un reporte/periodo combinados (de todas las fuentes cargadas), en una sola hoja con los
 * 16 campos de la plantilla -- a diferencia de "Ver" por fuente (LargeSourceGrid), que solo
 * muestra los registros y campos activos de una fuente puntual. Misma base tecnica (AG Grid +
 * Infinite Row Model, paginado por offset) para no traer el dataset completo al navegador.
 */
export default function AllSourcesGrid({
  reportCode,
  period,
  totalCount,
  columnConfigs,
  onClose,
  pushToast,
}: AllSourcesGridProps) {
  const [dirtyCount, setDirtyCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const pendingEditsRef = useRef<Map<string, Record<string, any>>>(new Map());

  const columnDefs = useMemo(
    () => [
      {
        field: "__source_type",
        headerName: "Fuente",
        editable: false,
        pinned: "left" as const,
        width: 160,
      },
      ...columnConfigs.map((c) => ({
        field: c.field,
        headerName: c.header_name + (c.required ? " *" : ""),
        editable: true,
        flex: 1,
        minWidth: 140,
      })),
    ],
    [columnConfigs]
  );

  const defaultColDef = useMemo(() => ({ sortable: false, filter: false, resizable: true }), []);

  const datasource: IDatasource = useMemo(
    () => ({
      rowCount: totalCount,
      getRows: async (params: IGetRowsParams) => {
        try {
          const limit = params.endRow - params.startRow;
          const res = await multiSourceAPI.getAllRecordsPage(reportCode, period, params.startRow, limit);
          const rows = res.data.records || [];
          const lastRow = rows.length < limit ? params.startRow + rows.length : -1;
          params.successCallback(rows, lastRow >= 0 ? lastRow : undefined);
        } catch {
          params.failCallback();
        }
      },
    }),
    [reportCode, period, totalCount]
  );

  const handleCellValueChanged = useCallback((event: any) => {
    const { id, __source_type, ...fields } = event.data;
    if (!id) return;
    pendingEditsRef.current.set(id, fields);
    setDirtyCount(pendingEditsRef.current.size);
  }, []);

  const handleSave = useCallback(async () => {
    const updates = Array.from(pendingEditsRef.current.entries()).map(([id, record_data]) => ({ id, record_data }));
    if (updates.length === 0) return;
    setSaving(true);
    try {
      const res = await multiSourceAPI.updateAnyRecords(reportCode, period, updates);
      pendingEditsRef.current.clear();
      setDirtyCount(0);
      pushToast("ok", `${res.data.updated} registro(s) actualizados`);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error guardando los cambios");
    } finally {
      setSaving(false);
    }
  }, [reportCode, period, pushToast]);

  return (
    <div className="fixed inset-0 z-[100] bg-white p-6 flex flex-col">
      <div className="flex items-center justify-between mb-3 shrink-0">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Todas las fuentes — {totalCount.toLocaleString("es-CO")} registro(s)
          </h2>
          <p className="text-xs text-slate-500">
            Registros de todas las fuentes cargadas, combinados. Se cargan por bloques a medida que te desplazas.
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
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>
      <div className="ag-theme-alpine rounded-lg border border-slate-200" style={{ height: "calc(100vh - 120px)" }}>
        <AgGridReact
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
