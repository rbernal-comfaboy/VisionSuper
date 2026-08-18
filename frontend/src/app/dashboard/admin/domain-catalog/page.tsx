"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Database, Plus, Trash2, Search, RotateCcw, X } from "lucide-react";
import { homologationAPI } from "@/lib/api";
import { Field, inputCls, Spinner, ErrorBanner, ToastStack, type Toast } from "@/components/connector-ui";

function NewCategoryModal({ onClose, onCreated }: { onClose: () => void; onCreated: (kind: "ok" | "err", text: string) => void }) {
  const [category, setCategory] = useState("");
  const [sourceCode, setSourceCode] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleCreate = async () => {
    if (!category.trim() || !sourceCode.trim() || !description.trim()) {
      setError("Completa categoria, codigo y descripcion");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await homologationAPI.create({
        category: category.trim().toUpperCase().replace(/\s+/g, "_"),
        source_code: sourceCode.trim(),
        target_code: sourceCode.trim(),
        description: description.trim(),
      });
      onCreated("ok", `Categoria '${category}' creada con el primer codigo`);
      onClose();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error creando la categoria");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-lg w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">Nueva tabla de dominio</h2>
          <button onClick={onClose}><X className="w-4 h-4 text-slate-400" /></button>
        </div>
        <div className="p-4 space-y-3">
          <ErrorBanner error={error} />
          <Field label="Nombre de la categoria">
            <input className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="ej. TABLA_200_MI_TABLA" />
          </Field>
          <p className="text-xs text-slate-500">
            Se crea con su primer código. Después puedes agregar más códigos desde la pantalla principal.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Código">
              <input className={inputCls} value={sourceCode} onChange={(e) => setSourceCode(e.target.value)} placeholder="1" />
            </Field>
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

function ValueRow({
  value,
  onChanged,
}: {
  value: any;
  onChanged: (kind: "ok" | "err", text: string) => void;
}) {
  const [local, setLocal] = useState(value);
  const [saving, setSaving] = useState(false);
  const dirty = local.source_code !== value.source_code || local.description !== value.description;

  const handleSave = async () => {
    setSaving(true);
    try {
      await homologationAPI.update(value.id, {
        source_code: local.source_code,
        target_code: local.source_code,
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
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [values, setValues] = useState<any[]>([]);
  const [loadingValues, setLoadingValues] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [error, setError] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const [newCode, setNewCode] = useState("");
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
      const res = await homologationAPI.categoriesSummary();
      setCategories(res.data || []);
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
    () => categories.filter((c) => c.category.toLowerCase().includes(search.toLowerCase())),
    [categories, search]
  );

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
        target_code: newCode.trim(),
        description: newDesc.trim(),
      });
      pushToast("ok", `Código '${newCode}' agregado a '${selected}'`);
      setNewCode("");
      setNewDesc("");
      refreshValues();
      refreshCategories();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error agregando el código");
    } finally {
      setAddingValue(false);
    }
  };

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
              filteredCategories.map((c) => (
                <button
                  key={c.category}
                  onClick={() => setSelected(c.category)}
                  className={`w-full flex items-center justify-between px-4 py-2.5 text-left text-sm border-b border-slate-50 hover:bg-slate-50 ${
                    selected === c.category ? "bg-indigo-50 text-indigo-700" : "text-slate-700"
                  }`}
                >
                  <span className="truncate">{c.category}</span>
                  <span className="text-xs text-slate-400 shrink-0 ml-2">{c.active}/{c.total}</span>
                </button>
              ))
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
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-slate-800">{selected}</h3>
                <label className="flex items-center gap-1.5 text-xs text-slate-600">
                  <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Mostrar inactivos
                </label>
              </div>

              {loadingValues ? (
                <div className="p-6 flex justify-center"><Spinner /></div>
              ) : (
                <div className="overflow-x-auto max-h-96 overflow-y-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-400 uppercase sticky top-0">
                      <tr>
                        <th className="text-left px-2 py-1.5">Código</th>
                        <th className="text-left px-2 py-1.5">Descripción</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {values.map((v) => (
                        <ValueRow key={v.id} value={v} onChanged={(k, t) => { pushToast(k, t); refreshValues(); refreshCategories(); }} />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="mt-3 flex items-end gap-2">
                <Field label="Código nuevo">
                  <input className={inputCls} value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="16" />
                </Field>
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
    </div>
  );
}
