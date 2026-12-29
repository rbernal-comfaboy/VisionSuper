"use client";

import React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Circle, ArrowRight } from "lucide-react";

const STEPS = [
  { step: 1, label: "Reporte y Periodo" },
  { step: 2, label: "Configurar Columnas" },
  { step: 3, label: "Carga de Datos" },
  { step: 4, label: "Validar y Consolidar" },
  { step: 5, label: "Revisar y Enviar" },
];

interface WizardProgressProps {
  currentStep: number;
  progreso: number;
  completedSteps: number[];
}

export const WizardProgress: React.FC<WizardProgressProps> = ({
  currentStep,
  progreso,
  completedSteps,
}) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const wid = searchParams.get("wid");

  // Solo se puede saltar a un paso ya completado o al actual -- no tiene sentido ir hacia
  // adelante a un paso que todavia depende de datos que no existen (ej. Validar sin haber
  // cargado datos primero).
  const goToStep = (step: number) => {
    if (!wid || (step !== currentStep && !completedSteps.includes(step))) return;
    router.push(`/dashboard/wizard/step/${step}?wid=${wid}`);
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <div className="flex items-center justify-between mb-4">
        {STEPS.map((s, i) => {
          const isCompleted = completedSteps.includes(s.step);
          const isActive = s.step === currentStep;
          const isClickable = isCompleted || isActive;
          return (
            <React.Fragment key={s.step}>
              <button
                type="button"
                onClick={() => goToStep(s.step)}
                disabled={!isClickable}
                className={`flex flex-col items-center ${isClickable ? "cursor-pointer" : "cursor-not-allowed"}`}
                title={isClickable ? `Ir al paso ${s.step}: ${s.label}` : "Completa los pasos anteriores primero"}
              >
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                    isCompleted
                      ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                      : isActive
                      ? "bg-indigo-100 text-indigo-700 ring-2 ring-indigo-400"
                      : "bg-slate-100 text-slate-400"
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <span>{s.step}</span>
                  )}
                </div>
                <span
                  className={`text-xs mt-1.5 text-center max-w-[80px] ${
                    isActive
                      ? "text-indigo-700 font-semibold"
                      : isCompleted
                      ? "text-emerald-700"
                      : "text-slate-400"
                  }`}
                >
                  {s.label}
                </span>
              </button>
              {i < STEPS.length - 1 && (
                <div className="flex-1 mx-2 mb-6">
                  <div
                    className={`h-1 rounded-full ${
                      completedSteps.includes(s.step)
                        ? "bg-emerald-400"
                        : "bg-slate-200"
                    }`}
                  />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            progreso === 100 ? "bg-emerald-500" : "bg-indigo-500"
          }`}
          style={{ width: `${progreso}%` }}
        />
      </div>
      <p className="text-xs text-slate-500 text-center mt-2">
        Progreso general: {progreso}% | Paso {currentStep} de {STEPS.length}
      </p>
    </div>
  );
};
