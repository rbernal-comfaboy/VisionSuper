"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FileCode2, FileText, RefreshCw, CheckCircle2, XCircle, Loader2, Search, ChevronRight, X, Upload, ClipboardCheck, CalendarClock,
} from "lucide-react";
import { regulatorySpecAPI, complianceAPI } from "@/lib/api";
import { ToastStack, type Toast } from "@/components/connector-ui";

const PERIODICITIES = ["mensual", "trimestral", "semestral", "anual", "ocasional"];
const SIGNERS = ["Director Administrativo", "Revisor Fiscal", "Contador", "Representante Legal"];

function deadlineText(rule: any) {
  if (!rule) return "";
  return rule.text || (rule.type === "monthly" ? `Día ${rule.day} del mes` : "");
}

function ReviewDrawer({ code, onClose, pushToast, onChanged }: {
  code: string; onClose: () => void; pushToast: (k: "ok" | "err", t: string) => void; onChanged: () => void;
}) {
  const [data, setData] = useState<any>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [meta, setMeta] = useState<any>(null);

  const load = async () => {
    const [p, s] = await Promise.all([regulatorySpecAPI.proposals(code), regulatorySpecAPI.getStructure(code)]);
    setData(p.data);
    setMeta({
      periodicity: s.data.periodicity || "",
      deadline_text: deadlineText(s.data.deadline_rule),
      signers: s.data.signers || [],
      applies_to_ccf: s.data.applies_to_ccf !== false,
      exception_note: s.data.exception_note || "",
      delivery_format: s.data.delivery_format || "XML",
    });
    setSelected(new Set(p.data.items.filter((i: any) => i.status === "PENDIENTE" && i.proposal.length_matches !== false).map((i: any) => i.id)));
  };
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [code]);

  const resolve = async (action: "apply" | "reject", ids: string[] | null) => {
    setBusy(true);
    try {
      const res = await regulatorySpecAPI.resolveProposals(code, action, ids);
      pushToast("ok", `${res.data.resolved} propuesta(s) ${action === "apply" ? "aplicadas" : "rechazadas"}; quedan ${res.data.pending}`);
      await load();
      onChanged();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error");
    } finally {
      setBusy(false);
    }
  };

  const saveMeta = async () => {
    setBusy(true);
    try {
      await regulatorySpecAPI.updateMeta(code, {
        periodicity: meta.periodicity || null,
        deadline_text: meta.deadline_text || null,
        signers: meta.signers,
        applies_to_ccf: meta.applies_to_ccf,
        exception_note: meta.exception_note || null,
      });
      pushToast("ok", "Datos de la estructura guardados");
      onChanged();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error guardando");
    } finally {
      setBusy(false);
    }
  };

  const pending = (data?.items || []).filter((i: any) => i.status === "PENDIENTE");

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/20" onClick={onClose}>
      <div className="w-full max-w-4xl h-full bg-white shadow-xl overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Revisión {code}</h2>
            <p className="text-xs text-slate-500">Propuestas extraídas del anexo técnico (PDF). Compare con lo actual y aplique lo correcto.</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg"><X className="w-5 h-5" /></button>
        </div>

        {!data || !meta ? (
          <div className="p-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
        ) : (
          <div className="p-6 space-y-6">
            <div className="border border-slate-200 rounded-xl p-4 space-y-3">
              <p className="text-sm font-semibold text-slate-700">Datos de la estructura</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-500">Periodicidad</span>
                  <select className="px-2 py-1.5 border border-slate-300 rounded-lg" value={meta.periodicity}
                    onChange={(e) => setMeta({ ...meta, periodicity: e.target.value })}>
                    <option value="">Sin definir</option>
                    {PERIODICITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-slate-500">Día límite (ej. "Día 20 del mes" o "Enero 25 y Julio 25")</span>
                  <input className="px-2 py-1.5 border border-slate-300 rounded-lg" value={meta.deadline_text}
                    onChange={(e) => setMeta({ ...meta, deadline_text: e.target.value })} />
                </label>
                <label className="flex items-center gap-2 mt-5">
                  <input type="checkbox" checked={meta.applies_to_ccf} onChange={(e) => setMeta({ ...meta, applies_to_ccf: e.target.checked })} />
                  <span>Aplica a la Caja</span>
                </label>
              </div>
              <div className="flex flex-wrap gap-3 text-sm">
                <span className="text-xs text-slate-500 w-full">Firmas requeridas (1-014)</span>
                {SIGNERS.map((s) => (
                  <label key={s} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={meta.signers.includes(s)}
                      onChange={(e) => setMeta({ ...meta, signers: e.target.checked ? [...meta.signers, s] : meta.signers.filter((x: string) => x !== s) })} />
                    {s}
                  </label>
                ))}
              </div>
              {!meta.applies_to_ccf && (
                <input className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-sm" placeholder="Motivo / número de autorización de la excepción (1-011)"
                  value={meta.exception_note} onChange={(e) => setMeta({ ...meta, exception_note: e.target.value })} />
              )}
              <button onClick={saveMeta} disabled={busy} className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm disabled:opacity-50">Guardar</button>
            </div>

            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-slate-700">
                Propuestas del PDF ({pending.length} pendientes{data.metadata_reviewed ? " · estructura revisada" : ""})
              </p>
              <div className="flex gap-2">
                <button disabled={busy || selected.size === 0} onClick={() => resolve("apply", Array.from(selected))}
                  className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-sm disabled:opacity-50">
                  <CheckCircle2 className="w-4 h-4" /> Aplicar seleccionadas ({selected.size})
                </button>
                <button disabled={busy || selected.size === 0} onClick={() => resolve("reject", Array.from(selected))}
                  className="flex items-center gap-1 px-3 py-1.5 border border-slate-300 rounded-lg text-sm disabled:opacity-50">
                  <XCircle className="w-4 h-4" /> Rechazar
                </button>
              </div>
            </div>

            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-2 py-2 w-6"></th>
                  <th className="text-left px-2 py-2">Campo XML</th>
                  <th className="text-left px-2 py-2">Actual</th>
                  <th className="text-left px-2 py-2">Propuesta del PDF</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((i: any) => {
                  const p = i.proposal;
                  const c = i.current || {};
                  const isStruct = i.field_name === null;
                  return (
                    <tr key={i.id} className={`border-t border-slate-100 align-top ${i.status !== "PENDIENTE" ? "opacity-50" : ""}`}>
                      <td className="px-2 py-2">
                        {i.status === "PENDIENTE" && (
                          <input type="checkbox" checked={selected.has(i.id)} onChange={(e) => {
                            const n = new Set(selected);
                            if (e.target.checked) n.add(i.id); else n.delete(i.id);
                            setSelected(n);
                          }} />
                        )}
                      </td>
                      <td className="px-2 py-2 font-mono text-[11px] text-slate-700">
                        {isStruct ? "(estructura)" : i.field_name}
                        <div className="text-[10px] font-sans text-slate-400">{i.status}</div>
                      </td>
                      <td className="px-2 py-2 text-slate-500">
                        {isStruct ? (
                          <>{c.periodicity || "—"} · {deadlineText(c.deadline_rule) || "sin plazo"} · {(c.signers || []).join(", ") || "sin firmantes"}</>
                        ) : (
                          <>{c.field_label} {c.is_required ? "· obligatorio" : ""} {c.domain_category ? `· ${c.domain_category}` : ""}</>
                        )}
                      </td>
                      <td className="px-2 py-2 text-slate-800">
                        {isStruct ? (
                          <>
                            {p.periodicity || "—"} · {deadlineText(p.deadline_rule) || "sin plazo"} · {(p.signers || []).join(", ") || "sin firmantes"}
                            {p.signers_inferred && <span className="text-amber-600"> (firmantes inferidos)</span>}
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Origen: {p.origin || "ficha"}
                              {p.obligation && <> · Obligación: {p.obligation}</>}
                              {p.sheet_periodicity && p.sheet_periodicity !== p.periodicity && (
                                <span className="text-red-600"> · la ficha dice {p.sheet_periodicity}</span>)}
                              {p.incomplete && <span className="text-red-600"> · plazo incompleto: revisar</span>}
                              {p.verified && <span className="text-emerald-700"> · verificada</span>}
                            </div>
                          </>
                        ) : (
                          <>
                            <span className="font-medium">{p.field_label || "(sin etiqueta)"}</span>
                            {p.is_required ? " · obligatorio" : " · opcional"}
                            {p.table_number && <> · Tabla {p.table_number}{p.domain_category ? "" : <span className="text-amber-600"> (tabla no cargada)</span>}</>}
                            {p.length_matches === false && <span className="text-red-600"> · longitud distinta al XSD: revisar</span>}
                            {p.description && <div className="text-slate-500 mt-0.5 line-clamp-2">{p.description}</div>}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function CircularPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [onlyNoDeadline, setOnlyNoDeadline] = useState(false);
  const [editing, setEditing] = useState<Record<string, { periodicity: string; deadline_text: string }>>({});
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const xsdInput = useRef<HTMLInputElement>(null);

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  };

  const load = async () => {
    try {
      const res = await regulatorySpecAPI.reviewSummary();
      setRows(res.data);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const run = async (key: string, fn: () => Promise<any>, msg: (d: any) => string) => {
    setBusy(key);
    try {
      const res = await fn();
      pushToast("ok", msg(res.data));
      await load();
    } catch (e: any) {
      pushToast("err", e?.response?.data?.detail || "Error");
    } finally {
      setBusy(null);
    }
  };

  const visible = useMemo(() => rows.filter((r) =>
    (!filter || `${r.code} ${r.name}`.toLowerCase().includes(filter.toLowerCase())) && (!onlyPending || r.pending > 0) &&
    (!onlyNoDeadline || (!r.deadline_rule && r.applies_to_ccf))
  ), [rows, filter, onlyPending, onlyNoDeadline]);

  const saveInline = async (code: string) => {
    const e = editing[code];
    try {
      await regulatorySpecAPI.updateMeta(code, { periodicity: e.periodicity || null, deadline_text: e.deadline_text || null });
      setEditing((x) => { const n = { ...x }; delete n[code]; return n; });
      pushToast("ok", `${code}: plazo guardado`);
      load();
    } catch (err: any) {
      pushToast("err", err?.response?.data?.detail || "Error guardando");
    }
  };

  const totals = useMemo(() => ({
    xml: rows.filter((r) => r.delivery_format === "XML").length,
    pdf: rows.filter((r) => r.delivery_format === "PDF").length,
    reviewed: rows.filter((r) => r.metadata_reviewed).length,
    pending: rows.reduce((a, r) => a + r.pending, 0),
    applies: rows.filter((r) => r.applies_to_ccf).length,
    noDeadline: rows.filter((r) => r.applies_to_ccf && !r.deadline_rule).length,
    verified: rows.filter((r) => r.schedule_proposal?.verified).length,
  }), [rows]);

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <ToastStack toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Circular Externa 2025-00008</h1>
        <p className="text-slate-500 mt-1">
          Estructuras oficiales cargadas desde los XSD de la Superintendencia y metadatos del anexo técnico pendientes de revisión.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[
          ["Estructuras XML", totals.xml], ["Entregas en PDF", totals.pdf], ["Aplican a la Caja", totals.applies],
          ["Sin plazo", totals.noDeadline], ["Propuestas pendientes", totals.pending],
        ].map(([l, v]) => (
          <div key={l as string} className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">{l}</p>
            <p className="text-2xl font-bold text-slate-900">{v}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-2">
        <button disabled={!!busy} onClick={() => run("xsd", regulatorySpecAPI.importBundledXsd, (d) => `${d.structures} XSD importados: ${d.created} nuevas, ${d.fields_added} campos nuevos, ${d.fields_updated} actualizados`)}
          className="flex items-center gap-2 px-3 py-2 bg-indigo-600 text-white rounded-lg text-sm disabled:opacity-50">
          {busy === "xsd" ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCode2 className="w-4 h-4" />} Recargar XSD oficiales
        </button>
        <button disabled={!!busy} onClick={() => xsdInput.current?.click()}
          className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:opacity-50">
          <Upload className="w-4 h-4" /> Subir XSD nuevo
        </button>
        <input ref={xsdInput} type="file" accept=".xsd" className="hidden" onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          const code = window.prompt("Código de la estructura (ej. 2-001A)", f.name.match(/^[0-9PS]-\d{3}[A-Z]/)?.[0] || "") || undefined;
          run("upload", () => regulatorySpecAPI.importXsdFile(f, code), (d) => `${d.code}: versión ${d.schema_version}, ${d.fields_added} campos nuevos`);
        }} />
        <button disabled={!!busy} onClick={() => run("pdf", regulatorySpecAPI.loadPdfProposals, (d) => `${d.proposals} propuestas cargadas del PDF${d.pdf_structures_created ? `, ${d.pdf_structures_created} entregas PDF creadas` : ""}`)}
          className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:opacity-50">
          {busy === "pdf" ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />} Recargar propuestas del PDF
        </button>
        <button disabled={!!busy} onClick={() => run("sched", regulatorySpecAPI.loadScheduleProposals, (d) => `${d.schedule_proposals} propuestas de plazo (${d.verified} verificadas)`)}
          className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:opacity-50">
          {busy === "sched" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarClock className="w-4 h-4" />} Cargar plazos de las tablas resumen
        </button>
        <button disabled={!!busy || totals.verified === 0} onClick={() => run("applysched", regulatorySpecAPI.applyVerifiedSchedules, (d) => `${d.applied} plazos verificados aplicados`)}
          className="flex items-center gap-2 px-3 py-2 bg-emerald-600 text-white rounded-lg text-sm disabled:opacity-50">
          {busy === "applysched" ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Aplicar plazos verificados ({totals.verified})
        </button>
        <button disabled={!!busy} onClick={() => run("tpl", complianceAPI.syncTemplates, (d) => `Plantillas: ${d.created} creadas, ${d.updated} actualizadas`)}
          className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm disabled:opacity-50">
          {busy === "tpl" ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Sincronizar plantillas
        </button>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg text-sm" placeholder="Buscar código o nombre"
            value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} /> Solo con pendientes
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={onlyNoDeadline} onChange={(e) => setOnlyNoDeadline(e.target.checked)} /> Solo sin plazo
        </label>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-2">Código</th>
                <th className="text-left px-4 py-2">Estructura</th>
                <th className="text-left px-4 py-2">Cap.</th>
                <th className="text-left px-4 py-2">Entrega</th>
                <th className="text-left px-4 py-2">Periodicidad / plazo</th>
                <th className="text-right px-4 py-2">Campos</th>
                <th className="text-right px-4 py-2">Con tabla</th>
                <th className="text-left px-4 py-2">Revisión</th>
                <th></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((r) => (
                <tr key={r.code} className={`hover:bg-slate-50 cursor-pointer ${r.applies_to_ccf ? "" : "opacity-50"}`} onClick={() => setReviewing(r.code)}>
                  <td className="px-4 py-2 font-mono text-xs">{r.code}</td>
                  <td className="px-4 py-2 text-slate-800">{r.name}{!r.applies_to_ccf && <span className="ml-2 text-[10px] text-slate-500">(no aplica)</span>}</td>
                  <td className="px-4 py-2 text-slate-500">{r.chapter}</td>
                  <td className="px-4 py-2"><span className={`px-2 py-0.5 rounded text-[11px] font-medium ${r.delivery_format === "PDF" ? "bg-amber-50 text-amber-700" : "bg-indigo-50 text-indigo-700"}`}>{r.delivery_format}</span></td>
                  <td className="px-4 py-2 text-slate-600" onClick={(e) => e.stopPropagation()}>
                    {editing[r.code] ? (
                      <div className="flex items-center gap-1">
                        <select className="px-1 py-1 border border-slate-300 rounded text-xs" value={editing[r.code].periodicity}
                          onChange={(e) => setEditing({ ...editing, [r.code]: { ...editing[r.code], periodicity: e.target.value } })}>
                          <option value="">—</option>
                          {PERIODICITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                        <input className="w-36 px-1 py-1 border border-slate-300 rounded text-xs" placeholder="Día 20 del mes"
                          value={editing[r.code].deadline_text}
                          onChange={(e) => setEditing({ ...editing, [r.code]: { ...editing[r.code], deadline_text: e.target.value } })} />
                        <button onClick={() => saveInline(r.code)} className="px-2 py-1 bg-indigo-600 text-white rounded text-xs">OK</button>
                      </div>
                    ) : (
                      <button className="text-left hover:underline" title="Editar periodicidad y plazo"
                        onClick={() => setEditing({ ...editing, [r.code]: {
                          periodicity: r.periodicity || r.schedule_proposal?.periodicity || "",
                          deadline_text: deadlineText(r.deadline_rule) || deadlineText(r.schedule_proposal?.deadline_rule) || "" } })}>
                        {r.deadline_rule ? (
                          <>
                            {r.periodicity || "—"} · {deadlineText(r.deadline_rule)}
                            <div className="text-[10px] text-slate-400">{r.deadline_rule.source || "manual"}</div>
                          </>
                        ) : r.schedule_proposal?.deadline_rule ? (
                          <span className="text-amber-700">
                            Propuesto: {r.schedule_proposal.periodicity || "—"} · {deadlineText(r.schedule_proposal.deadline_rule)}
                            {r.schedule_proposal.verified ? " ✓" : ""}
                          </span>
                        ) : (
                          <span className="text-red-600">Sin plazo</span>
                        )}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right text-slate-600">{r.fields}</td>
                  <td className="px-4 py-2 text-right text-slate-600">{r.fields_with_domain}</td>
                  <td className="px-4 py-2">
                    {r.metadata_reviewed ? (
                      <span className="flex items-center gap-1 text-emerald-700 text-xs"><ClipboardCheck className="w-3.5 h-3.5" /> Revisada</span>
                    ) : r.pending ? (
                      <span className="text-amber-700 text-xs">{r.pending} pendientes</span>
                    ) : (
                      <span className="text-slate-400 text-xs">Sin propuestas</span>
                    )}
                  </td>
                  <td className="px-4 py-2"><ChevronRight className="w-4 h-4 text-slate-400" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {reviewing && <ReviewDrawer code={reviewing} onClose={() => setReviewing(null)} pushToast={pushToast} onChanged={load} />}
    </div>
  );
}
