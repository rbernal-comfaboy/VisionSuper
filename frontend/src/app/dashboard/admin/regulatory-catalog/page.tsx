"use client";

import React, { useEffect, useRef, useState } from "react";
import { BookOpen, Upload, Plus, Trash2, ChevronDown, ChevronRight, X, Save } from "lucide-react";
import { regulatorySpecAPI } from "@/lib/api";
import { Field, inputCls, Spinner, ErrorBanner, ConfirmDialog, ToastStack, type Toast } from "@/components/connector-ui";

const DATA_TYPES = ["ALFANUMERICO", "NUMERICO", "DECIMAL", "TEXTO", "FECHA"];

function ImportXmlModal({ onClose, onImported }: { onClose: () => void; onImported: (kind: "ok" | "err", text: string) => void }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [chapter, setChapter] = useState("Otro");
  const [xmlContent, setXmlContent] = useState("");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");

  const handleFile = async (file: File) => {
    const text = await file.text();
    setXmlContent(text);
  };

  const handleImport = async () => {
    if (!code.trim() || !name.trim() || !xmlContent.trim()) {
      setError("Codigo, nombre y el contenido del XML son obligatorios");
      return;
    }
    setImporting(true);
    setError("");
    try {
      const res = await regulatorySpecAPI.importXml({ code, name, chapter, xml_content: xmlContent });
      onImported("ok", res.data.message);
      onClose();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error importando el XML");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-lg w-full max-w-xl" onClick={(e) => e.stopPropagation()}>
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">Importar estructura desde XML</h2>
          <button onClick={onClose}><X className="w-4 h-4 text-slate-400" /></button>
        </div>
        <div className="p-4 space-y-3">
          <ErrorBanner error={error} />
          <p className="text-xs text-slate-500">
            Sube un XML de ejemplo con al menos un <code>&lt;Registro&gt;</code> (el mismo formato que genera el
            sistema). Se crean los campos automaticamente en modo borrador: revisa y completa cada uno despues
            (obligatoriedad, longitud, tabla de dominio) antes de usarlo para validar reportes reales.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Codigo del reporte">
              <input className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} placeholder="ej. 2-004A" maxLength={20} />
            </Field>
            <Field label="Capitulo">
              <input className={inputCls} value={chapter} onChange={(e) => setChapter(e.target.value)} placeholder="II" maxLength={10} />
            </Field>
          </div>
          <Field label="Nombre">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre del reporte" />
          </Field>
          <Field label="Archivo XML">
            <input
              type="file"
              accept=".xml"
              onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
              className="block w-full text-sm text-slate-500"
            />
          </Field>
          <Field label="O pega el contenido del XML directamente">
            <textarea
              className={inputCls + " font-mono text-xs"}
              rows={6}
              value={xmlContent}
              onChange={(e) => setXmlContent(e.target.value)}
            />
          </Field>
        </div>
        <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50">
            Cancelar
          </button>
          <button
            onClick={handleImport}
            disabled={importing}
            className="px-4 py-2 text-sm rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
          >
            {importing && <Spinner />} <Upload className="w-4 h-4" /> Importar
          </button>
        </div>
      </div>
    </div>
  );
}

function FieldRow({
  reportCode,
  field,
  domainCategories,
  onChanged,
}: {
  reportCode: string;
  field: any;
  domainCategories: string[];
  onChanged: (kind: "ok" | "err", text: string) => void;
}) {
  const [local, setLocal] = useState(field);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(local) !== JSON.stringify(field);

  const handleSave = async () => {
    setSaving(true);
    try {
      await regulatorySpecAPI.updateField(reportCode, field.field_name, {
        field_label: local.field_label,
        xml_tag: local.xml_tag || null,
        data_type: local.data_type,
        max_length: local.max_length ? Number(local.max_length) : null,
        is_required: local.is_required,
        domain_category: local.domain_category || null,
      });
      onChanged("ok", `Campo '${field.field_name}' actualizado`);
    } catch (e: any) {
      onChanged("err", e?.response?.data?.detail || "Error guardando el campo");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await regulatorySpecAPI.deleteField(reportCode, field.field_name);
      onChanged("ok", `Campo '${field.field_name}' eliminado`);
    } catch (e: any) {
      onChanged("err", e?.response?.data?.detail || "Error eliminando el campo");
    }
  };

  return (
    <tr className="border-t border-slate-100">
      <td className="px-2 py-1.5 text-xs text-slate-400 font-mono">{field.field_name}</td>
      <td className="px-2 py-1.5">
        <input className={inputCls + " text-xs py-1"} value={local.field_label} onChange={(e) => setLocal({ ...local, field_label: e.target.value })} />
      </td>
      <td className="px-2 py-1.5">
        <input
          className={inputCls + " text-xs py-1 font-mono"}
          value={local.xml_tag || ""}
          onChange={(e) => setLocal({ ...local, xml_tag: e.target.value.toUpperCase() })}
          placeholder="TAG_XML_SSF"
        />
      </td>
      <td className="px-2 py-1.5">
        <select className={inputCls + " text-xs py-1"} value={local.data_type} onChange={(e) => setLocal({ ...local, data_type: e.target.value })}>
          {DATA_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </td>
      <td className="px-2 py-1.5">
        <input type="number" className={inputCls + " text-xs py-1 w-20"} value={local.max_length || ""} onChange={(e) => setLocal({ ...local, max_length: e.target.value })} />
      </td>
      <td className="px-2 py-1.5">
        <select className={inputCls + " text-xs py-1"} value={local.domain_category || ""} onChange={(e) => setLocal({ ...local, domain_category: e.target.value })}>
          <option value="">Ninguna</option>
          {domainCategories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </td>
      <td className="px-2 py-1.5 text-center">
        <input type="checkbox" checked={local.is_required} onChange={(e) => setLocal({ ...local, is_required: e.target.checked })} />
      </td>
      <td className="px-2 py-1.5 flex items-center gap-1.5 justify-end">
        {dirty && (
          <button onClick={handleSave} disabled={saving} title="Guardar" className="text-indigo-500 hover:text-indigo-700">
            {saving ? <Spinner /> : <Save className="w-3.5 h-3.5" />}
          </button>
        )}
        <button onClick={handleDelete} title="Eliminar campo" className="text-slate-400 hover:text-red-600">
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </td>
    </tr>
  );
}

export default function RegulatoryCatalogPage() {
  const [structures, setStructures] = useState<any[]>([]);
  const [domainCategories, setDomainCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [toDelete, setToDelete] = useState<any | null>(null);
  const [addingFieldFor, setAddingFieldFor] = useState<string | null>(null);
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  const refresh = async () => {
    setLoading(true);
    try {
      const [structRes, catRes] = await Promise.all([
        regulatorySpecAPI.listStructures(),
        regulatorySpecAPI.domainCategories().catch(() => ({ data: [] })),
      ]);
      setStructures(structRes.data || []);
      setDomainCategories(catRes.data || []);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Error cargando el catalogo regulatorio");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const handleDeleteStructure = async () => {
    if (!toDelete) return;
    try {
      await regulatorySpecAPI.deleteStructure(toDelete.code);
      pushToast("ok", `Estructura '${toDelete.code}' eliminada`);
      setToDelete(null);
      refresh();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error eliminando la estructura");
    }
  };

  const handleAddField = async (reportCode: string) => {
    if (!newFieldName.trim() || !newFieldLabel.trim()) {
      pushToast("err", "Nombre tecnico y etiqueta son obligatorios");
      return;
    }
    try {
      await regulatorySpecAPI.createField(reportCode, {
        field_name: newFieldName.trim(),
        field_label: newFieldLabel.trim(),
      });
      pushToast("ok", `Campo '${newFieldName}' agregado`);
      setAddingFieldFor(null);
      setNewFieldName("");
      setNewFieldLabel("");
      refresh();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error agregando el campo");
    }
  };

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <ToastStack toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Catalogo Regulatorio</h1>
          <p className="text-slate-500 mt-1">
            Estructuras y campos de la Circular SSF que usa Consolidacion para validar y cruzar la informacion.
            Importa una estructura nueva desde un XML de ejemplo, o completa/edita los campos existentes.
          </p>
        </div>
        <button
          onClick={() => setShowImport(true)}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700"
        >
          <Upload className="w-4 h-4" /> Importar desde XML
        </button>
      </div>

      <ErrorBanner error={error} onRetry={refresh} />

      {loading ? (
        <div className="p-8 flex justify-center"><Spinner /></div>
      ) : structures.length === 0 ? (
        <p className="text-sm text-slate-400 text-center py-10 bg-white rounded-xl border border-slate-200">
          Sin estructuras cargadas todavia.
        </p>
      ) : (
        <div className="space-y-3">
          {structures.map((s) => (
            <div key={s.code} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setExpanded(expanded === s.code ? null : s.code)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setExpanded(expanded === s.code ? null : s.code); }}
                className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 cursor-pointer"
              >
                {expanded === s.code ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                <BookOpen className="w-4 h-4 text-indigo-500" />
                <span className="font-semibold text-slate-800">{s.code}</span>
                <span className="text-slate-500">{s.name}</span>
                <span className="ml-auto text-xs text-slate-400">{s.fields.length} campo(s)</span>
                <button
                  onClick={(e) => { e.stopPropagation(); setToDelete(s); }}
                  className="text-slate-400 hover:text-red-600 ml-3"
                  title="Eliminar estructura"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {expanded === s.code && (
                <div className="border-t border-slate-100 p-4">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-xs text-slate-400 uppercase">
                        <tr>
                          <th className="text-left px-2 py-1">Campo</th>
                          <th className="text-left px-2 py-1">Etiqueta</th>
                          <th className="text-left px-2 py-1">Etiqueta XML</th>
                          <th className="text-left px-2 py-1">Tipo</th>
                          <th className="text-left px-2 py-1">Long. max</th>
                          <th className="text-left px-2 py-1">Tabla de dominio</th>
                          <th className="text-center px-2 py-1">Obligatorio</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.fields.map((f: any) => (
                          <FieldRow key={f.field_name} reportCode={s.code} field={f} domainCategories={domainCategories} onChanged={(k, t) => { pushToast(k, t); if (k === "ok") refresh(); }} />
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {addingFieldFor === s.code ? (
                    <div className="mt-3 flex items-end gap-2">
                      <Field label="Nombre tecnico">
                        <input className={inputCls} value={newFieldName} onChange={(e) => setNewFieldName(e.target.value)} placeholder="mi_campo" />
                      </Field>
                      <Field label="Etiqueta">
                        <input className={inputCls} value={newFieldLabel} onChange={(e) => setNewFieldLabel(e.target.value)} placeholder="Mi Campo" />
                      </Field>
                      <button onClick={() => handleAddField(s.code)} className="px-3 py-2 text-xs bg-indigo-600 text-white rounded-lg">Agregar</button>
                      <button onClick={() => setAddingFieldFor(null)} className="px-3 py-2 text-xs border border-slate-300 rounded-lg">Cancelar</button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setAddingFieldFor(s.code)}
                      className="mt-3 flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" /> Agregar campo
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showImport && (
        <ImportXmlModal onClose={() => setShowImport(false)} onImported={(k, t) => { pushToast(k, t); refresh(); }} />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Eliminar estructura"
          message={`Se eliminara '${toDelete.code}' y sus ${toDelete.fields.length} campo(s). Los registros ya consolidados con esta estructura no se veran afectados.`}
          onCancel={() => setToDelete(null)}
          onConfirm={handleDeleteStructure}
        />
      )}
    </div>
  );
}
