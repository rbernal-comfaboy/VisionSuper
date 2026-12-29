"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Database, Plus, Trash2, Search, RotateCcw, X, AlertTriangle, Download, ClipboardPaste, Link2 } from "lucide-react";
import { homologationAPI } from "@/lib/api";
import { Field, inputCls, Spinner, ErrorBanner, ToastStack, type Toast } from "@/components/connector-ui";

const KIND_LABELS: Record<string, string> = {
  validacion: "Lista de validez",
  homologacion: "Homologacion (traduce)",
};

function NewCategoryModal({ onClose, onCreated }: { onClose: () => void; onCreated: (kind: "ok" | "err", text: string) => void }) {
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [tableNumber, setTableNumber] = useState("");
  const [kind, setKind] = useState<"validacion" | "homologacion">("validacion");
  const [sourceCode, setSourceCode] = useState("");
  const [targetCode, setTargetCode] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleCreate = async () => {
    if (!category.trim() || !title.trim() || !sourceCode.trim() || !description.trim()) {
      setError("Completa categoria, titulo, codigo y descripcion");
      return;
    }
    setSaving(true);
    setError("");
    const normalizedCategory = category.trim().toUpperCase().replace(/\s+/g, "_");
    try {
      // Eje 5, T2: la tabla de referencia (metadata: a que tabla numerada del anexo
      // corresponde, si es lista de validez u homologacion) se crea junto con su primer
      // codigo -- antes una "categoria" era solo un string libre sin ningun contexto.
      await homologationAPI.createReferenceTable({
        category: normalizedCategory,
        title: title.trim(),
        table_number: tableNumber.trim() || null,
        kind,
      });
      await homologationAPI.create({
        category: normalizedCategory,
        source_code: sourceCode.trim(),
        target_code: kind === "homologacion" ? (targetCode.trim() || sourceCode.trim()) : sourceCode.trim(),
        description: description.trim(),
      });
      onCreated("ok", `Tabla '${title}' (${normalizedCategory}) creada con el primer codigo`);
      onClose();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error creando la tabla");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-lg w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">Nueva tabla de referencia</h2>
          <button onClick={onClose}><X className="w-4 h-4 text-slate-400" /></button>
        </div>
        <div className="p-4 space-y-3">
          <ErrorBanner error={error} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nombre interno (categoria)">
              <input className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="ej. TABLA_200_MI_TABLA" />
            </Field>
            <Field label="N° de tabla en el anexo (opcional)">
              <input className={inputCls} value={tableNumber} onChange={(e) => setTableNumber(e.target.value)} placeholder="ej. Tabla 4" />
            </Field>
          </div>
          <Field label="Titulo (lo que ve el administrador)">
            <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ej. Tipo de Identificacion" />
          </Field>
          <Field label="Tipo de tabla">
            <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as any)}>
              <option value="validacion">Lista de validez — solo exige que el codigo exista (ej. DIVIPOLA)</option>
              <option value="homologacion">Homologacion — traduce un codigo a otro (ej. CIIU: 0111 → A0111)</option>
            </select>
          </Field>
          <p className="text-xs text-slate-500">Se crea con su primer código. Después puedes agregar más desde la pantalla principal.</p>
          <div className={`grid gap-3 ${kind === "homologacion" ? "grid-cols-3" : "grid-cols-2"}`}>
            <Field label="Código">
              <input className={inputCls} value={sourceCode} onChange={(e) => setSourceCode(e.target.value)} placeholder="1" />
            </Field>
            {kind === "homologacion" && (
              <Field label="Código destino">
                <input className={inputCls} value={targetCode} onChange={(e) => setTargetCode(e.target.value)} placeholder="A0111" />
              </Field>
            )}
            <Field label="Descripción">
              <input className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Nombre del valor" />
            </Field>
          </div>
        </div>
        <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            onClick={handleCreate}
            disabled={saving}
            className="px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Spinner />} Crear
          </button>
        </div>
      </div>
    </div>
  );
}

function BulkPasteModal({ category, onClose, onDone }: { category: string; onClose: () => void; onDone: (kind: "ok" | "err", text: string) => void }) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleImport = async () => {
    const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) {
      setError("Pega al menos una linea");
      return;
    }
    const items = lines.map((line) => {
      const parts = line.split(/\t|\|/).map((p) => p.trim());
      return { source_code: parts[0], target_code: parts[1] || parts[0], description: parts[2] || parts[1] || "" };
    }).filter((it) => it.source_code);
    setSaving(true);
    setError("");
    try {
      const res = await homologationAPI.bulkCreate(category, items);
      onDone("ok", `${res.data.length} codigo(s) nuevo(s) agregado(s) a '${category}' (los repetidos se ignoraron)`);
      onClose();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error importando los codigos");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-lg w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800 flex items-center gap-2">
            <ClipboardPaste className="w-4 h-4" /> Pegar varios códigos — {category}
          </h2>
          <button onClick={onClose}><X className="w-4 h-4 text-slate-400" /></button>
        </div>
        <div className="p-4 space-y-2">
          <ErrorBanner error={error} />
          <p className="text-xs text-slate-500">
            Una fila por línea: <code>codigo [tab o |] descripcion</code>, o <code>codigo [tab o |] codigo_destino [tab o |] descripcion</code>
            si la tabla es de homologación. Útil para pegar directo desde el anexo técnico (ej. Tabla 15 con 44 filas).
          </p>
          <textarea
            className={inputCls + " font-mono text-xs"}
            rows={10}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"1\tCedula de Ciudadania\n2\tTarjeta de Identidad\n..."}
          />
        </div>
        <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            onClick={handleImport}
            disabled={saving}
            className="px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Spinner />} Importar
          </button>
        </div>
      </div>
    </div>
  );
}

function ValueRow({
  value,
  isHomologacion,
  onChanged,
}: {
  value: any;
  isHomologacion: boolean;
  onChanged: (kind: "ok" | "err", text: string) => void;
}) {
  const [local, setLocal] = useState(value);
  const [saving, setSaving] = useState(false);
  const dirty = local.source_code !== value.source_code || local.target_code !== value.target_code || local.description !== value.description;

  const handleSave = async () => {
    setSaving(true);
    try {
      await homologationAPI.update(value.id, {
        source_code: local.source_code,
        target_code: isHomologacion ? local.target_code : local.source_code,
        description: local.description,
      });
      onChanged("ok", `Código '${local.source_code}' actualizado`);
    } catch (e: any) {
      onChanged("err", e?.response?.data?.detail || "Error guardando el código");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async () => {
    try {
      if (value.is_active) {
        await homologationAPI.delete(value.id);
        onChanged("ok", `Código '${value.source_code}' desactivado`);
      } else {
        await homologationAPI.update(value.id, { is_active: true });
        onChanged("ok", `Código '${value.source_code}' reactivado`);
      }
    } catch (e: any) {
      onChanged("err", e?.response?.data?.detail || "Error cambiando el estado");
    }
  };

  return (
    <tr className={`border-t border-slate-100 ${!value.is_active ? "opacity-50" : ""}`}>
      <td className="px-2 py-1.5 w-24">
        <input className={inputCls + " text-xs py-1"} value={local.source_code} onChange={(e) => setLocal({ ...local, source_code: e.target.value })} disabled={!value.is_active} />
      </td>
      {isHomologacion && (
        <td className="px-2 py-1.5 w-24">
          <input className={inputCls + " text-xs py-1"} value={local.target_code} onChange={(e) => setLocal({ ...local, target_code: e.target.value })} disabled={!value.is_active} />
        </td>
      )}
      <td className="px-2 py-1.5">
        <input className={inputCls + " text-xs py-1"} value={local.description || ""} onChange={(e) => setLocal({ ...local, description: e.target.value })} disabled={!value.is_active} />
      </td>
      <td className="px-2 py-1.5 flex items-center gap-2 justify-end">
        {dirty && value.is_active && (
          <button onClick={handleSave} disabled={saving} className="text-xs font-medium text-indigo-600 hover:underline">
            {saving ? "..." : "Guardar"}
          </button>
        )}
        <button onClick={toggleActive} title={value.is_active ? "Desactivar" : "Reactivar"} className={value.is_active ? "text-slate-400 hover:text-red-600" : "text-slate-400 hover:text-emerald-600"}>
          {value.is_active ? <Trash2 className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
        </button>
      </td>
    </tr>
  );
}

export default function DomainCatalogPage() {
  const [categories, setCategories] = useState<any[]>([]);
  const [refTables, setRefTables] = useState<Record<string, any>>({});
  const [duplicates, setDuplicates] = useState<any[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [values, setValues] = useState<any[]>([]);
  const [loadingValues, setLoadingValues] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [error, setError] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const [newCode, setNewCode] = useState("");
  const [newTargetCode, setNewTargetCode] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [addingValue, setAddingValue] = useState(false);

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  const refreshCategories = async () => {
    setLoadingCategories(true);
    try {
      const [summaryRes, refRes, dupRes] = await Promise.all([
        homologationAPI.categoriesSummary(),
        homologationAPI.referenceTables().catch(() => ({ data: [] })),
        homologationAPI.duplicates().catch(() => ({ data: { duplicates: [] } })),
      ]);
      setCategories(summaryRes.data || []);
      const byCategory: Record<string, any> = {};
      (refRes.data || []).forEach((r: any) => { byCategory[r.category] = r; });
      setRefTables(byCategory);
      setDuplicates(dupRes.data?.duplicates || []);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error cargando categorias");
    } finally {
      setLoadingCategories(false);
    }
  };

  useEffect(() => {
    refreshCategories();
  }, []);

  const refreshValues = async () => {
    if (!selected) return;
    setLoadingValues(true);
    try {
      const res = await homologationAPI.list(selected, showInactive);
      setValues(res.data || []);
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error cargando los valores");
    } finally {
      setLoadingValues(false);
    }
  };

  useEffect(() => {
    refreshValues();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, showInactive]);

  const filteredCategories = useMemo(
    () =>
      categories.filter((c) => {
        const title = refTables[c.category]?.title || "";
        const needle = search.toLowerCase();
        return c.category.toLowerCase().includes(needle) || title.toLowerCase().includes(needle);
      }),
    [categories, refTables, search]
  );

  const selectedMeta = selected ? refTables[selected] : null;
  const isHomologacion = selectedMeta?.kind === "homologacion";

  const handleAddValue = async () => {
    if (!selected || !newCode.trim() || !newDesc.trim()) {
      pushToast("err", "Indica el código y la descripción");
      return;
    }
    setAddingValue(true);
    try {
      await homologationAPI.create({
        category: selected,
        source_code: newCode.trim(),
        target_code: isHomologacion ? (newTargetCode.trim() || newCode.trim()) : newCode.trim(),
        description: newDesc.trim(),
      });
      pushToast("ok", `Código '${newCode}' agregado a '${selected}'`);
      setNewCode("");
      setNewTargetCode("");
      setNewDesc("");
      refreshValues();
      refreshCategories();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error agregando el código");
    } finally {
      setAddingValue(false);
    }
  };

  const handleExportCsv = async () => {
    if (!selected) return;
    try {
      const res = await homologationAPI.exportCsv(selected);
      const url = URL.createObjectURL(new Blob([res.data], { type: "text/csv" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${selected}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      pushToast("err", "Error exportando el CSV");
    }
  };

  const relevantDuplicates = duplicates.filter((d) => d.category_a === selected || d.category_b === selected);

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <ToastStack toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Catálogo de Tablas de Dominio</h1>
          <p className="text-slate-500 mt-1">
            Administra los códigos y descripciones de cada tabla de dominio de la Circular SSF
            (los valores que usa Consolidación para validar los campos de un reporte).
          </p>
        </div>
        <button
          onClick={() => setShowNewCategory(true)}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700"
        >
          <Plus className="w-4 h-4" /> Nueva tabla
        </button>
      </div>

      <ErrorBanner error={error} onRetry={refreshCategories} />

      {duplicates.length > 0 && !selected && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
          <p className="font-semibold flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> {duplicates.length} posible(s) tabla(s) duplicada(s)</p>
          <p className="mt-1">
            Tienen varias descripciones iguales con códigos distintos — asi se detectó que &apos;TIPO_DOC&apos; y &apos;TABLA_4_TIPO_IDENTIFICACION&apos; representaban lo mismo.
            {" "}Revisa:{" "}
            {duplicates.slice(0, 5).map((d, i) => (
              <span key={i}>
                <button onClick={() => setSelected(d.category_a)} className="underline hover:text-amber-900">{d.category_a}</button>
                {" vs "}
                <button onClick={() => setSelected(d.category_b)} className="underline hover:text-amber-900">{d.category_b}</button>
                {" "}({d.overlap_pct}%){i < Math.min(4, duplicates.length - 1) ? ", " : ""}
              </span>
            ))}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden lg:col-span-1">
          <div className="p-3 border-b border-slate-200">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                className={inputCls + " pl-8"}
                placeholder="Buscar tabla..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="max-h-[600px] overflow-y-auto">
            {loadingCategories ? (
              <div className="p-6 flex justify-center"><Spinner /></div>
            ) : filteredCategories.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-8">Sin resultados.</p>
            ) : (
              filteredCategories.map((c) => {
                const meta = refTables[c.category];
                return (
                  <button
                    key={c.category}
                    onClick={() => setSelected(c.category)}
                    className={`w-full flex items-center justify-between px-4 py-2.5 text-left text-sm border-b border-slate-50 hover:bg-slate-50 ${
                      selected === c.category ? "bg-indigo-50 text-indigo-700" : "text-slate-700"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{meta?.title || c.category}</span>
                      <span className="block truncate text-[11px] text-slate-400">
                        {meta?.table_number ? `${meta.table_number} · ` : ""}{c.category}
                      </span>
                    </span>
                    <span className="text-xs text-slate-400 shrink-0 ml-2">{c.active}/{c.total}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 lg:col-span-2">
          {!selected ? (
            <div className="h-full flex items-center justify-center text-slate-400 text-sm py-20">
              <Database className="w-5 h-5 mr-2" /> Selecciona una tabla para ver sus códigos
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between mb-2">
                <div>
                  <h3 className="font-semibold text-slate-800">{selectedMeta?.title || selected}</h3>
                  <p className="text-xs text-slate-400">
                    {selectedMeta?.table_number ? `${selectedMeta.table_number} · ` : ""}{selected}
                    {selectedMeta?.anexo_report_code ? ` · especifica de ${selectedMeta.anexo_report_code}` : ""}
                  </p>
                </div>
                <span className={`shrink-0 text-[11px] px-2 py-1 rounded-full font-medium ${isHomologacion ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-600"}`}>
                  {KIND_LABELS[selectedMeta?.kind] || "Lista de validez"}
                </span>
              </div>

              {selectedMeta?.used_by_fields?.length > 0 && (
                <p className="text-xs text-slate-500 mb-3 flex items-start gap-1.5">
                  <Link2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  Usada por: {selectedMeta.used_by_fields.join(", ")}
                </p>
              )}
              {selectedMeta && !selectedMeta.used_by_fields?.length && (
                <p className="text-xs text-amber-600 mb-3">Ningún campo del catálogo regulatorio usa esta tabla todavía.</p>
              )}

              {relevantDuplicates.length > 0 && (
                <div className="mb-3 bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-xs text-amber-800">
                  Posible duplicado de{" "}
                  {relevantDuplicates.map((d, i) => (
                    <button
                      key={i}
                      onClick={() => setSelected(d.category_a === selected ? d.category_b : d.category_a)}
                      className="underline hover:text-amber-900"
                    >
                      {d.category_a === selected ? d.category_b : d.category_a}
                    </button>
                  ))}
                  {" "}— comparten descripciones iguales con códigos distintos.
                </div>
              )}

              <div className="flex items-center justify-between mb-2">
                <label className="flex items-center gap-1.5 text-xs text-slate-600">
                  <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Mostrar inactivos
                </label>
                <div className="flex items-center gap-2">
                  <button onClick={() => setShowBulkPaste(true)} className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline">
                    <ClipboardPaste className="w-3.5 h-3.5" /> Pegar varios
                  </button>
                  <button onClick={handleExportCsv} className="flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline">
                    <Download className="w-3.5 h-3.5" /> Exportar CSV
                  </button>
                </div>
              </div>

              {loadingValues ? (
                <div className="p-6 flex justify-center"><Spinner /></div>
              ) : (
                <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-400 uppercase sticky top-0">
                      <tr>
                        <th className="text-left px-2 py-1.5">Código</th>
                        {isHomologacion && <th className="text-left px-2 py-1.5">Código destino</th>}
                        <th className="text-left px-2 py-1.5">Descripción</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {values.map((v) => (
                        <ValueRow key={v.id} value={v} isHomologacion={isHomologacion} onChanged={(k, t) => { pushToast(k, t); refreshValues(); refreshCategories(); }} />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="mt-3 flex items-end gap-2">
                <Field label="Código nuevo">
                  <input className={inputCls} value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="16" />
                </Field>
                {isHomologacion && (
                  <Field label="Código destino">
                    <input className={inputCls} value={newTargetCode} onChange={(e) => setNewTargetCode(e.target.value)} placeholder="A0111" />
                  </Field>
                )}
                <Field label="Descripción">
                  <input className={inputCls} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Nombre del valor" />
                </Field>
                <button
                  onClick={handleAddValue}
                  disabled={addingValue}
                  className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50"
                >
                  {addingValue ? <Spinner /> : <Plus className="w-3.5 h-3.5" />} Agregar
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {showNewCategory && (
        <NewCategoryModal
          onClose={() => setShowNewCategory(false)}
          onCreated={(k, t) => { pushToast(k, t); refreshCategories(); }}
        />
      )}

      {showBulkPaste && selected && (
        <BulkPasteModal
          category={selected}
          onClose={() => setShowBulkPaste(false)}
          onDone={(k, t) => { pushToast(k, t); refreshValues(); refreshCategories(); }}
        />
      )}
    </div>
  );
}
