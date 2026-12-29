"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Loader2, Upload, Wand2, ArrowRight, AlertTriangle } from "lucide-react";
import { complianceAPI } from "@/lib/api";
import { ToastStack, type Toast } from "@/components/connector-ui";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const SITUATION: Record<string, { label: string; cls: string }> = {
  CUMPLIDO: { label: "Reportado a tiempo", cls: "bg-emerald-100 text-emerald-700" },
  EXTEMPORANEO: { label: "Reportado extemporáneo", cls: "bg-orange-100 text-orange-700" },
  VENCIDO: { label: "Vencido", cls: "bg-red-100 text-red-700" },
  POR_VENCER: { label: "Por vencer", cls: "bg-amber-100 text-amber-700" },
  PENDIENTE: { label: "Pendiente", cls: "bg-slate-100 text-slate-600" },
};

export default function CalendarioPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploadFor, setUploadFor] = useState<any>(null);

  const pushToast = (kind: "ok" | "err", text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await complianceAPI.calendar(year, month);
      setData(res.data);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [year, month]);

  const shift = (d: number) => {
    let m = month + d, y = year;
    if (m < 1) { m = 12; y -= 1; }
    if (m > 12) { m = 1; y += 1; }
    setMonth(m); setYear(y);
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || !uploadFor) return;
    try {
      await complianceAPI.uploadPdf(uploadFor.code, uploadFor.period, f);
      pushToast("ok", `PDF de ${uploadFor.code} (${uploadFor.period}) cargado`);
      load();
    } catch (err: any) {
      pushToast("err", err?.response?.data?.detail || "Error subiendo el PDF");
    }
  };

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      <ToastStack toasts={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
      <input ref={fileInput} type="file" accept="application/pdf" className="hidden" onChange={onFile} />

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Calendario de vencimientos</h1>
          <p className="text-slate-500 mt-1">
            Fechas límite de la Circular 2025-00008. Hora límite 5:00 p. m.; si cae en día no hábil NO se traslada (1-010, 1-012).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => shift(-1)} className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50"><ChevronLeft className="w-4 h-4" /></button>
          <span className="w-40 text-center font-semibold text-slate-800">{MONTHS[month - 1]} {year}</span>
          <button onClick={() => shift(1)} className="p-2 border border-slate-300 rounded-lg hover:bg-slate-50"><ChevronRight className="w-4 h-4" /></button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-slate-400" /></div>
        ) : data.items.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-400">No hay vencimientos configurados en este mes.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-2">Vence</th>
                <th className="text-left px-4 py-2">Estructura</th>
                <th className="text-left px-4 py-2">Periodo</th>
                <th className="text-left px-4 py-2">Firmas</th>
                <th className="text-left px-4 py-2">Situación</th>
                <th></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((i: any) => {
                const s = SITUATION[i.situation];
                const editable = !i.report_status || ["BORRADOR", "DEVUELTO"].includes(i.report_status);
                return (
                  <tr key={`${i.code}-${i.deadline}`}>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {new Date(i.deadline).toLocaleDateString("es-CO", { day: "2-digit", month: "short" })} 5 p. m.
                      {i.days_left >= 0 && i.situation !== "CUMPLIDO" && <div className="text-[11px] text-slate-400">en {i.days_left} día(s)</div>}
                    </td>
                    <td className="px-4 py-2">
                      <span className="font-mono text-xs text-slate-500 mr-2">{i.code}</span>{i.name}
                      {i.delivery_format === "PDF" && <span className="ml-2 text-[10px] px-1.5 py-0.5 bg-amber-50 text-amber-700 rounded">PDF</span>}
                    </td>
                    <td className="px-4 py-2 text-slate-600">{i.period}</td>
                    <td className="px-4 py-2 text-xs text-slate-500">{i.signers.join(", ") || "—"}</td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${s.cls}`}>{s.label}</span>
                      {i.report_status && <div className="text-[11px] text-slate-400 mt-0.5">{i.report_status}</div>}
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      {i.delivery_format === "PDF" && editable && (
                        <button onClick={() => { setUploadFor(i); fileInput.current?.click(); }}
                          className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 rounded-lg text-xs mr-2">
                          <Upload className="w-3.5 h-3.5" /> Subir PDF
                        </button>
                      )}
                      {i.delivery_format === "XML" && !i.report_id && (
                        <Link href={`/dashboard/wizard?report=${i.code}&period=${i.period}`}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-indigo-600 text-white rounded-lg text-xs">
                          <Wand2 className="w-3.5 h-3.5" /> Diligenciar
                        </Link>
                      )}
                      {i.report_id && (
                        <Link href={`/dashboard/reports/${i.report_id}`} className="inline-flex items-center gap-1 text-indigo-600 text-xs">
                          Ver <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {data && data.by_event?.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100">
            <p className="font-semibold text-slate-800">Por evento ({data.by_event.length})</p>
            <p className="text-xs text-slate-500">Sin fecha fija: se reportan cuando ocurre el hecho (actas, modificaciones, pagos, novedades).</p>
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {data.by_event.map((i: any) => (
                <tr key={i.code}>
                  <td className="px-4 py-2">
                    <span className="font-mono text-xs text-slate-500 mr-2">{i.code}</span>{i.name}
                    {i.delivery_format === "PDF" && <span className="ml-2 text-[10px] px-1.5 py-0.5 bg-amber-50 text-amber-700 rounded">PDF</span>}
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-600">
                    {i.within_days ? `Dentro de los ${i.within_days} días siguientes al hecho` : (i.rule_text || "Cuando suceda")}, hasta las 5 p. m.
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-500">{i.signers.join(", ") || "—"}</td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    {i.delivery_format === "PDF" ? (
                      <button onClick={() => { setUploadFor({ code: i.code, period: `${year}-${String(month).padStart(2, "0")}` }); fileInput.current?.click(); }}
                        className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 rounded-lg text-xs">
                        <Upload className="w-3.5 h-3.5" /> Registrar y subir PDF
                      </button>
                    ) : (
                      <Link href={`/dashboard/wizard?report=${i.code}&period=${year}-${String(month).padStart(2, "0")}`}
                        className="inline-flex items-center gap-1 px-2 py-1 bg-indigo-600 text-white rounded-lg text-xs">
                        <Wand2 className="w-3.5 h-3.5" /> Registrar evento
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.without_deadline.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="w-4 h-4" /> {data.without_deadline.length} estructuras sin plazo definido</p>
          <p className="mt-1">
            No aparecen en el calendario hasta revisar su periodicidad y día límite en{" "}
            <Link href="/dashboard/admin/circular" className="underline">Circular 2025-00008</Link>.
          </p>
        </div>
      )}
    </div>
  );
}
