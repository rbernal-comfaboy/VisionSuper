"use client";

import React, { useEffect, useState } from "react";
import { FileUp, Terminal, Database, FileJson, Plus, X } from "lucide-react";
import { multiSourceAPI, dataAssistantAPI } from "@/lib/api";
import { Field, inputCls, Spinner } from "@/components/connector-ui";

type Mode = "file" | "sql" | "etl" | "json" | null;

export default function SourceLoader({
  reportCode,
  period,
  sources,
  onIngested,
  pushToast,
}: {
  reportCode: string;
  period: string;
  sources: any;
  onIngested: () => void;
  pushToast: (kind: "ok" | "err", text: string) => void;
}) {
  const [mode, setMode] = useState<Mode>(null);
  const [sourceType, setSourceType] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [busy, setBusy] = useState(false);

  const [jsonText, setJsonText] = useState("[\n  {\n    \n  }\n]");

  const [file, setFile] = useState<File | null>(null);

  const [connections, setConnections] = useState<any[]>([]);
  const [sqlConnectionId, setSqlConnectionId] = useState("");
  const [sqlText, setSqlText] = useState("");

  const [pipelines, setPipelines] = useState<any[]>([]);
  const [pipelineTable, setPipelineTable] = useState("");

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
  };

  const handleSubmit = async () => {
    if (!sourceType.trim()) {
      pushToast("err", "Indica un tipo de fuente (ej. CONTABLE, GENESYS_2001A)");
      return;
    }
    setBusy(true);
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
          return;
        }
        const res = await multiSourceAPI.ingestSource({ report_code: reportCode, period, source_type: sourceType, source_label: sourceLabel || null, records });
        inserted = res.data.inserted;
      } else if (mode === "file") {
        if (!file) { pushToast("err", "Selecciona un archivo"); setBusy(false); return; }
        const res = await multiSourceAPI.ingestFromFile(reportCode, period, sourceType, sourceLabel, file);
        inserted = res.data.inserted;
      } else if (mode === "sql") {
        if (!sqlConnectionId || !sqlText.trim()) { pushToast("err", "Selecciona la conexion y escribe la consulta"); setBusy(false); return; }
        const res = await multiSourceAPI.ingestFromSql(reportCode, period, { source_type: sourceType, source_label: sourceLabel || undefined, connection_id: sqlConnectionId, sql: sqlText });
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
    }
  };

  const MODES: { key: Mode; label: string; icon: any }[] = [
    { key: "file", label: "Archivo (Excel/CSV/XML)", icon: FileUp },
    { key: "sql", label: "Consulta SQL", icon: Terminal },
    { key: "etl", label: "Pipeline ETL Visual", icon: Database },
    { key: "json", label: "JSON manual", icon: FileJson },
  ];

  return (
    <div>
      {sources && sources.sources && sources.sources.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {sources.sources.map((s: any, i: number) => (
            <span key={i} className="flex items-center gap-1.5 text-xs px-2.5 py-1 bg-slate-100 rounded-full text-slate-600">
              <span className="font-medium">{s.source_label || s.source_type}</span>
              <span className="text-slate-400">{s.records} reg.</span>
            </span>
          ))}
          <span className="text-xs px-2.5 py-1 text-slate-400">{sources.total_raw_records} registros en total</span>
        </div>
      )}

      {mode === null ? (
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
      ) : (
        <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
              {MODES.find((m) => m.key === mode)?.icon &&
                React.createElement(MODES.find((m) => m.key === mode)!.icon, { className: "w-3.5 h-3.5" })}
              {MODES.find((m) => m.key === mode)?.label}
            </p>
            <button onClick={reset} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 mb-2">
            <Field label="Tipo de fuente">
              <input className={inputCls} value={sourceType} onChange={(e) => setSourceType(e.target.value)} placeholder="CONTABLE" />
            </Field>
            <Field label="Etiqueta (opcional)">
              <input className={inputCls} value={sourceLabel} onChange={(e) => setSourceLabel(e.target.value)} placeholder="Reporte contable" />
            </Field>
          </div>

          {mode === "json" && (
            <Field label="Registros (JSON)">
              <textarea className={inputCls + " font-mono text-xs"} rows={6} value={jsonText} onChange={(e) => setJsonText(e.target.value)} />
            </Field>
          )}

          {mode === "file" && (
            <Field label="Archivo">
              <input type="file" accept=".xlsx,.xls,.csv,.xml" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm text-slate-500" />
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

          <button
            onClick={handleSubmit}
            disabled={busy}
            className="w-full mt-2 flex items-center justify-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? <Spinner /> : <Plus className="w-4 h-4" />} Cargar fuente
          </button>
        </div>
      )}
    </div>
  );
}
