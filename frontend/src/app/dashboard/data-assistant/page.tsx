"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  Handle,
  Position,
  ReactFlowProvider,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type EdgeChange,
  type NodeProps,
} from "reactflow";
import "reactflow/dist/style.css";
import {
  Database, GitMerge, Filter as FilterIcon, FunctionSquare, LogOut as OutputIcon,
  Plus, Play, Save, Trash2, History, Loader2, ChevronDown, X, RefreshCw,
  AlertTriangle, CheckCircle2, Workflow,
} from "lucide-react";
import { dataAssistantAPI } from "@/lib/api";
import { Field, inputCls, Spinner, ErrorBanner, ConfirmDialog, ToastStack, type Toast } from "@/components/connector-ui";

type NodeType = "source" | "join" | "filter" | "function" | "output";

type EtlNodeData = {
  ntype: NodeType;
  label: string;
  config: Record<string, any>;
};

const NODE_STYLES: Record<NodeType, { icon: any; color: string; bg: string; border: string; title: string }> = {
  source: { icon: Database, color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-300", title: "Origen" },
  join: { icon: GitMerge, color: "text-violet-700", bg: "bg-violet-50", border: "border-violet-300", title: "Union" },
  filter: { icon: FilterIcon, color: "text-amber-700", bg: "bg-amber-50", border: "border-amber-300", title: "Filtro" },
  function: { icon: FunctionSquare, color: "text-sky-700", bg: "bg-sky-50", border: "border-sky-300", title: "Funcion" },
  output: { icon: OutputIcon, color: "text-rose-700", bg: "bg-rose-50", border: "border-rose-300", title: "Salida" },
};

function EtlNodeBox({ id, data, selected }: NodeProps<EtlNodeData>) {
  const style = NODE_STYLES[data.ntype];
  const Icon = style.icon;
  return (
    <div
      className={`min-w-[190px] rounded-xl border-2 ${style.border} ${style.bg} shadow-sm ${
        selected ? "ring-2 ring-indigo-500" : ""
      }`}
    >
      {data.ntype !== "source" && (
        <Handle type="target" position={Position.Left} className="!w-3 !h-3 !bg-slate-400" />
      )}
      <div className="px-3 py-2">
        <div className="flex items-center gap-2">
          <Icon className={`w-4 h-4 ${style.color}`} />
          <span className={`text-[10px] font-bold uppercase tracking-wide ${style.color}`}>{style.title}</span>
        </div>
        <p className="text-sm font-medium text-slate-800 truncate mt-0.5">{data.label || "(sin nombre)"}</p>
        <p className="text-[11px] text-slate-500 truncate">{nodeSummary(data)}</p>
      </div>
      {data.ntype !== "output" && (
        <Handle type="source" position={Position.Right} className="!w-3 !h-3 !bg-slate-400" />
      )}
    </div>
  );
}

function nodeSummary(data: EtlNodeData): string {
  const cfg = data.config || {};
  switch (data.ntype) {
    case "source":
      return cfg.table ? `tabla: ${cfg.table}` : "sin tabla";
    case "join":
      return cfg.left_key && cfg.right_key ? `${cfg.type || "inner"}: ${cfg.left_key} = ${cfg.right_key}` : "sin llaves";
    case "filter":
      return (cfg.conditions || []).length ? `${cfg.conditions.length} condicion(es)` : "sin condiciones";
    case "function":
      return (cfg.operations || []).length ? `${cfg.operations.length} operacion(es)` : "sin operaciones";
    case "output":
      return cfg.alias ? `alias: ${cfg.alias}` : "sin alias";
    default:
      return "";
  }
}

const nodeTypes = { etlNode: EtlNodeBox };

function newId() {
  return Math.random().toString(36).slice(2, 10);
}

// Ancho/alto declarados de forma fija: bajo React StrictMode (activo en next.config.js) el
// ResizeObserver que React Flow usa para auto-medir nodos no siempre dispara en desarrollo,
// lo que deja los nodos sin "measured" y por lo tanto sin aristas visibles. Declarar el tamano
// evita depender de esa medicion automatica.
const NODE_WIDTH = 200;
const NODE_HEIGHT = 92;

function nodesConfigToFlow(nodesConfig: any): { nodes: Node<EtlNodeData>[]; edges: Edge[] } {
  const rawNodes: any[] = (nodesConfig && nodesConfig.nodes) || [];
  const nodes: Node<EtlNodeData>[] = rawNodes.map((n) => ({
    id: n.id,
    type: "etlNode",
    position: { x: n.x || 0, y: n.y || 0 },
    data: { ntype: n.type, label: n.label || "", config: n.config || {} },
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
  }));
  const edges: Edge[] = [];
  rawNodes.forEach((n) => {
    (n.inputs || []).forEach((inputId: string, idx: number) => {
      edges.push({
        id: `e-${inputId}-${n.id}-${idx}`,
        source: inputId,
        target: n.id,
      });
    });
  });
  return { nodes, edges };
}

function flowToNodesConfig(nodes: Node<EtlNodeData>[], edges: Edge[]): any {
  const inputsByTarget: Record<string, string[]> = {};
  edges.forEach((e) => {
    if (!inputsByTarget[e.target]) inputsByTarget[e.target] = [];
    inputsByTarget[e.target].push(e.source);
  });
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.data.ntype,
      label: n.data.label,
      inputs: inputsByTarget[n.id] || [],
      config: n.data.config || {},
      x: n.position.x,
      y: n.position.y,
    })),
  };
}

function CanvasInner() {
  const [pipelines, setPipelines] = useState<any[]>([]);
  const [loadingPipelines, setLoadingPipelines] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pipelineName, setPipelineName] = useState("");
  const [nodes, setNodes] = useState<Node<EtlNodeData>[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<any>(null);
  const [tables, setTables] = useState<any[]>([]);
  const [versions, setVersions] = useState<any[]>([]);
  const [showVersions, setShowVersions] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [error, setError] = useState("");
  const toastId = useRef(0);

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  };

  const loadPipelines = useCallback(async () => {
    setLoadingPipelines(true);
    try {
      const res = await dataAssistantAPI.pipelines();
      const list = Array.isArray(res.data) ? res.data : [];
      setPipelines(list);
      return list;
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error cargando pipelines");
      return [];
    } finally {
      setLoadingPipelines(false);
    }
  }, []);

  useEffect(() => {
    loadPipelines().then((list) => {
      if (list.length > 0) selectPipeline(list[0]);
    });
    dataAssistantAPI.tables().then((res) => setTables(res.data || [])).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectPipeline = (p: any) => {
    setSelectedId(p.id);
    setPipelineName(p.name);
    const { nodes: n, edges: e } = nodesConfigToFlow(p.nodes_config);
    setNodes(n);
    setEdges(e);
    setSelectedNodeId(null);
    setRunResult(null);
    setDirty(false);
    setShowVersions(false);
  };

  const handleNew = async () => {
    try {
      const res = await dataAssistantAPI.createPipeline({ name: `Nuevo pipeline ${pipelines.length + 1}`, nodes_config: { nodes: [] } });
      const list = await loadPipelines();
      const created = list.find((p: any) => p.id === res.data.id) || res.data;
      selectPipeline(created);
      pushToast("ok", "Pipeline creado");
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error creando pipeline");
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    try {
      await dataAssistantAPI.deletePipeline(selectedId);
      pushToast("ok", "Pipeline eliminado");
      setConfirmDelete(false);
      const list = await loadPipelines();
      if (list.length > 0) selectPipeline(list[0]);
      else {
        setSelectedId(null);
        setNodes([]);
        setEdges([]);
      }
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error eliminando pipeline");
    }
  };

  const handleSave = async () => {
    if (!selectedId) return;
    setSaving(true);
    try {
      const nodes_config = flowToNodesConfig(nodes, edges);
      await dataAssistantAPI.updatePipeline(selectedId, { name: pipelineName, nodes_config });
      setDirty(false);
      pushToast("ok", "Pipeline guardado");
      loadPipelines();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error guardando pipeline");
    } finally {
      setSaving(false);
    }
  };

  const handleRun = async () => {
    if (!selectedId) return;
    if (dirty) {
      await handleSave();
    }
    setRunning(true);
    setRunResult(null);
    try {
      const res = await dataAssistantAPI.runPipeline(selectedId);
      setRunResult(res.data);
      if (res.data.ok) pushToast("ok", res.data.message);
      else pushToast("err", res.data.message);
    } catch (e: any) {
      const msg = e?.response?.data?.detail || "Error ejecutando pipeline";
      setRunResult({ ok: false, message: msg });
      pushToast("err", msg);
    } finally {
      setRunning(false);
    }
  };

  const loadVersions = async () => {
    if (!selectedId) return;
    try {
      const res = await dataAssistantAPI.pipelineVersions(selectedId);
      setVersions(res.data || []);
      setShowVersions(true);
    } catch (e: any) {
      pushToast("err", "Error cargando versiones");
    }
  };

  const restoreVersion = async (versionId: string) => {
    if (!selectedId) return;
    try {
      const res = await dataAssistantAPI.restoreVersion(selectedId, versionId);
      const { nodes: n, edges: e } = nodesConfigToFlow(res.data.nodes_config);
      setNodes(n);
      setEdges(e);
      setDirty(false);
      pushToast("ok", "Version restaurada");
      loadPipelines();
    } catch (e: any) {
      pushToast("err", "Error restaurando version");
    }
  };

  const addNode = (ntype: NodeType) => {
    const id = newId();
    const label = `${NODE_STYLES[ntype].title} ${nodes.filter((n) => n.data.ntype === ntype).length + 1}`;
    const defaultConfig: Record<string, any> =
      ntype === "join" ? { type: "inner" } : ntype === "output" ? { alias: pipelineName ? pipelineName.toLowerCase().replace(/[^a-z0-9]+/g, "_") : "" } : {};
    const node: Node<EtlNodeData> = {
      id,
      type: "etlNode",
      position: { x: 80 + Math.random() * 300, y: 80 + Math.random() * 300 },
      data: { ntype, label, config: defaultConfig },
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    };
    setNodes((nds) => [...nds, node]);
    setSelectedNodeId(id);
    setDirty(true);
  };

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    setNodes((nds) => applyNodeChanges(changes, nds));
    setDirty(true);
  }, []);

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    setEdges((eds) => applyEdgeChanges(changes, eds));
    setDirty(true);
  }, []);

  const onConnect = useCallback((connection: Connection) => {
    setEdges((eds) => addEdge(connection, eds));
    setDirty(true);
  }, []);

  const onNodeClick = useCallback((_: any, node: Node) => {
    setSelectedNodeId(node.id);
  }, []);

  const deleteSelectedNode = () => {
    if (!selectedNodeId) return;
    setNodes((nds) => nds.filter((n) => n.id !== selectedNodeId));
    setEdges((eds) => eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId));
    setSelectedNodeId(null);
    setDirty(true);
  };

  const updateSelectedNode = (patch: Partial<EtlNodeData>) => {
    if (!selectedNodeId) return;
    setNodes((nds) =>
      nds.map((n) => (n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n))
    );
    setDirty(true);
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  // Available columns: union of columns from tables referenced by upstream source nodes.
  const availableColumns = useMemo(() => {
    if (!selectedNode) return [] as string[];
    const nodeById: Record<string, Node<EtlNodeData>> = {};
    nodes.forEach((n) => (nodeById[n.id] = n));
    const inputsOf: Record<string, string[]> = {};
    edges.forEach((e) => {
      if (!inputsOf[e.target]) inputsOf[e.target] = [];
      inputsOf[e.target].push(e.source);
    });
    const visited = new Set<string>();
    const sourceTables = new Set<string>();
    const walk = (id: string) => {
      if (visited.has(id)) return;
      visited.add(id);
      const n = nodeById[id];
      if (!n) return;
      if (n.data.ntype === "source" && n.data.config?.table) sourceTables.add(n.data.config.table);
      (inputsOf[id] || []).forEach(walk);
    };
    (inputsOf[selectedNode.id] || []).forEach(walk);
    const cols = new Set<string>();
    tables.forEach((t) => {
      if (sourceTables.has(t.name)) (t.columns || []).forEach((c: string) => cols.add(c));
    });
    return Array.from(cols);
  }, [selectedNode, nodes, edges, tables]);

  return (
    <div className="flex h-screen bg-slate-50">
      <ToastStack toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      {/* Pipelines sidebar */}
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Workflow className="w-5 h-5 text-indigo-600" />
            <h1 className="font-bold text-slate-800 text-sm">ETL Visual</h1>
          </div>
          <button onClick={handleNew} title="Nuevo pipeline" className="p-1.5 rounded-lg hover:bg-indigo-50 text-indigo-600">
            <Plus className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {loadingPipelines ? (
            <div className="p-4 flex justify-center"><Spinner /></div>
          ) : pipelines.length === 0 ? (
            <p className="text-xs text-slate-400 text-center p-4">No hay pipelines aun. Crea uno.</p>
          ) : (
            pipelines.map((p) => (
              <button
                key={p.id}
                onClick={() => selectPipeline(p)}
                className={`w-full text-left px-3 py-2 rounded-lg text-sm truncate ${
                  p.id === selectedId ? "bg-indigo-50 text-indigo-700 border border-indigo-200" : "hover:bg-slate-50 text-slate-700"
                }`}
              >
                <p className="truncate font-medium">{p.name}</p>
                <p className="text-[11px] text-slate-400">
                  {p.last_run_status === "success" ? "OK" : p.last_run_status === "error" ? "Error" : "Sin ejecutar"} · v{p.version}
                </p>
              </button>
            ))
          )}
        </div>
        <ErrorBanner error={error} />
      </aside>

      {/* Canvas */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex items-center gap-3">
          <input
            value={pipelineName}
            onChange={(e) => {
              setPipelineName(e.target.value);
              setDirty(true);
            }}
            placeholder="Nombre del pipeline"
            className="text-sm font-semibold text-slate-800 border-none focus:outline-none focus:ring-1 focus:ring-indigo-300 rounded px-2 py-1 flex-1 max-w-xs"
            disabled={!selectedId}
          />
          {dirty && <span className="text-[11px] text-amber-600 font-medium">cambios sin guardar</span>}
          <div className="flex-1" />
          <button
            onClick={loadVersions}
            disabled={!selectedId}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
          >
            <History className="w-3.5 h-3.5" /> Versiones
          </button>
          <button
            onClick={() => setConfirmDelete(true)}
            disabled={!selectedId}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 className="w-3.5 h-3.5" /> Eliminar
          </button>
          <button
            onClick={handleSave}
            disabled={!selectedId || saving}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {saving ? <Spinner /> : <Save className="w-3.5 h-3.5" />} Guardar
          </button>
          <button
            onClick={handleRun}
            disabled={!selectedId || running}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40"
          >
            {running ? <Spinner /> : <Play className="w-3.5 h-3.5" />} Ejecutar
          </button>
        </div>

        {runResult && (
          <div
            className={`px-4 py-2 text-xs flex items-center gap-2 ${
              runResult.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
            }`}
          >
            {runResult.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
            {runResult.message}
            {runResult.ok && (
              <span className="ml-2 text-slate-500">
                ({runResult.rows} filas limpias{runResult.dlq_rows ? `, ${runResult.dlq_rows} en DLQ` : ""})
              </span>
            )}
          </div>
        )}

        <div className="flex-1 relative">
          {!selectedId ? (
            <div className="h-full flex items-center justify-center text-slate-400 text-sm">
              Selecciona o crea un pipeline para comenzar
            </div>
          ) : (
            <>
              {/* Node palette */}
              <div className="absolute top-3 left-3 z-10 bg-white rounded-xl border border-slate-200 shadow-sm p-2 flex flex-col gap-1">
                {(Object.keys(NODE_STYLES) as NodeType[]).map((t) => {
                  const Icon = NODE_STYLES[t].icon;
                  return (
                    <button
                      key={t}
                      onClick={() => addNode(t)}
                      title={`Agregar nodo ${NODE_STYLES[t].title}`}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-slate-50 ${NODE_STYLES[t].color}`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {NODE_STYLES[t].title}
                    </button>
                  );
                })}
              </div>

              <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onNodeClick={onNodeClick}
                onPaneClick={() => setSelectedNodeId(null)}
                nodeTypes={nodeTypes}
                fitView
              >
                <Background />
                <Controls />
                <MiniMap pannable zoomable />
              </ReactFlow>
            </>
          )}
        </div>
      </div>

      {/* Inspector panel */}
      {selectedNode && (
        <aside className="w-80 bg-white border-l border-slate-200 flex flex-col overflow-y-auto">
          <div className="p-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-semibold text-sm text-slate-800">Configurar nodo</h2>
            <button onClick={() => setSelectedNodeId(null)} className="p-1 rounded hover:bg-slate-100">
              <X className="w-4 h-4 text-slate-400" />
            </button>
          </div>
          <div className="p-4 space-y-3">
            <Field label="Nombre">
              <input
                className={inputCls}
                value={selectedNode.data.label}
                onChange={(e) => updateSelectedNode({ label: e.target.value })}
              />
            </Field>

            <NodeConfigEditor
              node={selectedNode}
              tables={tables}
              availableColumns={availableColumns}
              onChange={(config) => updateSelectedNode({ config })}
            />

            <button
              onClick={deleteSelectedNode}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 mt-2 text-xs font-medium rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> Eliminar nodo
            </button>
          </div>
        </aside>
      )}

      {showVersions && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setShowVersions(false)}>
          <div className="bg-white rounded-xl shadow-lg w-96 max-h-[70vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-semibold text-sm">Historial de versiones</h2>
              <button onClick={() => setShowVersions(false)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <div className="p-2">
              {versions.length === 0 && <p className="text-xs text-slate-400 p-3">Sin versiones ejecutadas todavia.</p>}
              {versions.map((v) => (
                <div key={v.id} className="flex items-center justify-between px-3 py-2 hover:bg-slate-50 rounded-lg">
                  <div>
                    <p className="text-sm font-medium">Version {v.version}</p>
                    <p className="text-[11px] text-slate-400">{new Date(v.created_at).toLocaleString()}</p>
                  </div>
                  <button
                    onClick={() => restoreVersion(v.id)}
                    className="text-xs font-medium text-indigo-600 hover:underline"
                  >
                    Restaurar
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Eliminar pipeline"
          message={`Se eliminara "${pipelineName}" permanentemente.`}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={handleDelete}
        />
      )}
    </div>
  );
}

function NodeConfigEditor({
  node,
  tables,
  availableColumns,
  onChange,
}: {
  node: Node<EtlNodeData>;
  tables: any[];
  availableColumns: string[];
  onChange: (config: Record<string, any>) => void;
}) {
  const cfg = node.data.config || {};
  const set = (patch: Record<string, any>) => onChange({ ...cfg, ...patch });
  const colListId = `cols-${node.id}`;

  if (node.data.ntype === "source") {
    return (
      <Field label="Tabla origen (DuckDB)">
        <input
          list={colListId}
          className={inputCls}
          value={cfg.table || ""}
          onChange={(e) => set({ table: e.target.value })}
          placeholder="nombre_tabla"
        />
        <datalist id={colListId}>
          {tables.map((t) => (
            <option key={t.name} value={t.name} />
          ))}
        </datalist>
      </Field>
    );
  }

  if (node.data.ntype === "join") {
    return (
      <div className="space-y-3">
        <Field label="Tipo de union">
          <select className={inputCls} value={cfg.type || "inner"} onChange={(e) => set({ type: e.target.value })}>
            <option value="inner">INNER</option>
            <option value="left">LEFT</option>
            <option value="right">RIGHT</option>
            <option value="full">FULL</option>
          </select>
        </Field>
        <Field label="Llave izquierda (1er nodo conectado)">
          <input className={inputCls} value={cfg.left_key || ""} onChange={(e) => set({ left_key: e.target.value })} placeholder="columna" />
        </Field>
        <Field label="Llave derecha (2do nodo conectado)">
          <input className={inputCls} value={cfg.right_key || ""} onChange={(e) => set({ right_key: e.target.value })} placeholder="columna" />
        </Field>
        <p className="text-[11px] text-slate-400">Conecta dos nodos de entrada en orden: el primero es izquierda, el segundo es derecha.</p>
      </div>
    );
  }

  if (node.data.ntype === "filter") {
    const conditions: any[] = cfg.conditions || [];
    const updateCond = (idx: number, patch: any) => {
      const next = conditions.map((c, i) => (i === idx ? { ...c, ...patch } : c));
      set({ conditions: next });
    };
    const removeCond = (idx: number) => set({ conditions: conditions.filter((_, i) => i !== idx) });
    return (
      <div className="space-y-3">
        <datalist id={colListId}>
          {availableColumns.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {conditions.map((c, idx) => (
          <div key={idx} className="border border-slate-200 rounded-lg p-2 space-y-1.5">
            <input
              list={colListId}
              className={inputCls}
              placeholder="columna"
              value={c.column || ""}
              onChange={(e) => updateCond(idx, { column: e.target.value })}
            />
            <select className={inputCls} value={c.operator || "eq"} onChange={(e) => updateCond(idx, { operator: e.target.value })}>
              <option value="eq">= igual</option>
              <option value="ne">!= distinto</option>
              <option value="gt">&gt;</option>
              <option value="lt">&lt;</option>
              <option value="gte">&gt;=</option>
              <option value="lte">&lt;=</option>
              <option value="contains">contiene</option>
              <option value="is_null">es nulo</option>
              <option value="not_null">no es nulo</option>
            </select>
            {c.operator !== "is_null" && c.operator !== "not_null" && (
              <input
                className={inputCls}
                placeholder="valor"
                value={c.value ?? ""}
                onChange={(e) => updateCond(idx, { value: e.target.value })}
              />
            )}
            <button onClick={() => removeCond(idx)} className="text-[11px] text-red-500 hover:underline">
              Quitar condicion
            </button>
          </div>
        ))}
        <button
          onClick={() => set({ conditions: [...conditions, { column: "", operator: "eq", value: "" }] })}
          className="w-full text-xs font-medium text-indigo-600 border border-dashed border-indigo-300 rounded-lg py-1.5 hover:bg-indigo-50"
        >
          + Agregar condicion
        </button>
      </div>
    );
  }

  if (node.data.ntype === "function") {
    const operations: any[] = cfg.operations || [];
    const updateOp = (idx: number, patch: any) => {
      const next = operations.map((o, i) => (i === idx ? { ...o, ...patch } : o));
      set({ operations: next });
    };
    const removeOp = (idx: number) => set({ operations: operations.filter((_, i) => i !== idx) });
    return (
      <div className="space-y-3">
        <datalist id={colListId}>
          {availableColumns.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        {operations.map((o, idx) => (
          <div key={idx} className="border border-slate-200 rounded-lg p-2 space-y-1.5">
            <input
              list={colListId}
              className={inputCls}
              placeholder="columna"
              value={o.column || ""}
              onChange={(e) => updateOp(idx, { column: e.target.value })}
            />
            <select className={inputCls} value={o.op || "upper"} onChange={(e) => updateOp(idx, { op: e.target.value })}>
              <option value="rename">renombrar</option>
              <option value="upper">mayusculas</option>
              <option value="lower">minusculas</option>
              <option value="trim">recortar espacios</option>
              <option value="replace">reemplazar texto</option>
              <option value="concat">concatenar</option>
              <option value="arith">operacion aritmetica</option>
              <option value="cast">convertir tipo</option>
              <option value="drop">eliminar columna</option>
            </select>
            {o.op === "rename" && (
              <input className={inputCls} placeholder="nuevo nombre" value={o.param || ""} onChange={(e) => updateOp(idx, { param: e.target.value })} />
            )}
            {o.op === "replace" && (
              <>
                <input className={inputCls} placeholder="buscar" value={o.param || ""} onChange={(e) => updateOp(idx, { param: e.target.value })} />
                <input className={inputCls} placeholder="reemplazar por" value={o.param2 || ""} onChange={(e) => updateOp(idx, { param2: e.target.value })} />
              </>
            )}
            {o.op === "concat" && (
              <>
                <input className={inputCls} placeholder="separador" value={o.param || ""} onChange={(e) => updateOp(idx, { param: e.target.value })} />
                <input className={inputCls} placeholder="otra columna (opcional)" value={o.param2 || ""} onChange={(e) => updateOp(idx, { param2: e.target.value })} />
              </>
            )}
            {o.op === "arith" && (
              <div className="flex gap-1.5">
                <select className={inputCls} value={o.arith_op || "+"} onChange={(e) => updateOp(idx, { arith_op: e.target.value })}>
                  <option value="+">+</option>
                  <option value="-">-</option>
                  <option value="*">*</option>
                  <option value="/">/</option>
                </select>
                <input className={inputCls} placeholder="valor" value={o.param || ""} onChange={(e) => updateOp(idx, { param: e.target.value })} />
              </div>
            )}
            {o.op === "cast" && (
              <>
                <select className={inputCls} value={o.param || "string"} onChange={(e) => updateOp(idx, { param: e.target.value })}>
                  <option value="string">texto</option>
                  <option value="integer">entero</option>
                  <option value="double">decimal</option>
                  <option value="date">fecha</option>
                  <option value="boolean">booleano</option>
                </select>
                <label className="flex items-center gap-1.5 text-xs text-slate-600">
                  <input type="checkbox" checked={!!cfg.dlq} onChange={(e) => set({ dlq: e.target.checked })} />
                  Enviar fallidos a cola de errores (DLQ)
                </label>
              </>
            )}
            <button onClick={() => removeOp(idx)} className="text-[11px] text-red-500 hover:underline">
              Quitar operacion
            </button>
          </div>
        ))}
        <button
          onClick={() => set({ operations: [...operations, { column: "", op: "upper" }] })}
          className="w-full text-xs font-medium text-indigo-600 border border-dashed border-indigo-300 rounded-lg py-1.5 hover:bg-indigo-50"
        >
          + Agregar operacion
        </button>
      </div>
    );
  }

  if (node.data.ntype === "output") {
    return (
      <Field label="Alias de la tabla de salida">
        <input className={inputCls} value={cfg.alias || ""} onChange={(e) => set({ alias: e.target.value })} placeholder="ej. empresas_consolidado" />
      </Field>
    );
  }

  return null;
}

export default function DataAssistantPage() {
  return (
    <ReactFlowProvider>
      <CanvasInner />
    </ReactFlowProvider>
  );
}
