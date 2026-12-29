"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Circle, Loader2, PenLine, AlertTriangle } from "lucide-react";
import { complianceAPI, getCurrentUserRole } from "@/lib/api";

// Firmas que exige la Circular 2025-00008 (1-014) para la estructura del reporte. Cada firma
// queda atada al hash del contenido (XML o PDF): si el contenido cambia, hay que volver a firmar.
export default function CircularSignatures({ reportId, status }: { reportId: string; status: string }) {
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const role = getCurrentUserRole();

  const load = () => complianceAPI.signatures(reportId).then((r) => setData(r.data)).catch(() => setData(null));
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [reportId]);

  const sign = async (title: string) => {
    setBusy(title);
    setError("");
    try {
      const r = await complianceAPI.sign(reportId, title);
      setData(r.data);
    } catch (e: any) {
      setError(e?.response?.data?.detail || "No se pudo firmar");
    } finally {
      setBusy(null);
    }
  };

  if (!data) return <Loader2 className="w-4 h-4 animate-spin text-slate-400" />;
  const canSignNow = ["APROBADO_LIDER", "FIRMADO_DIRECTOR"].includes(status);

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-slate-700">Firmas exigidas por la Circular (1-014)</p>
      {data.required.length === 0 ? (
        <p className="text-sm text-slate-500">Esta estructura no tiene firmantes configurados en el catálogo.</p>
      ) : (
        <ul className="space-y-2">
          {data.required.map((r: any) => (
            <li key={r.title} className="flex items-center justify-between border border-slate-200 rounded-lg px-3 py-2 text-sm">
              <span className="flex items-center gap-2">
                {r.signed ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Circle className="w-4 h-4 text-slate-300" />}
                {r.title} <span className="text-xs text-slate-400">(rol {r.role})</span>
              </span>
              {!r.signed && canSignNow && (role === r.role || role === "ADMIN") && (
                <button onClick={() => sign(r.title)} disabled={!!busy}
                  className="flex items-center gap-1 px-2.5 py-1 bg-indigo-600 text-white rounded-lg text-xs disabled:opacity-50">
                  {busy === r.title ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PenLine className="w-3.5 h-3.5" />} Firmar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!canSignNow && data.required.some((r: any) => !r.signed) && (
        <p className="text-xs text-slate-500">Las firmas se registran cuando el reporte está aprobado por el líder.</p>
      )}
      {data.signatures.some((s: any) => !s.valid) && (
        <p className="flex items-center gap-1 text-xs text-amber-700">
          <AlertTriangle className="w-3.5 h-3.5" /> Hay firmas sobre una versión anterior del contenido; ya no cuentan.
        </p>
      )}
      {data.signatures.length > 0 && (
        <div className="text-xs text-slate-500 space-y-0.5">
          {data.signatures.map((s: any, i: number) => (
            <p key={i}>{s.signer_title}: {s.user_name} · {new Date(s.signed_at).toLocaleString("es-CO")} {s.valid ? "" : "(versión anterior)"}</p>
          ))}
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
