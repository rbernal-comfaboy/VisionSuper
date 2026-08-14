"use client";

import React from "react";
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
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
      <div className="flex items-center justify-between mb-4">
        {STEPS.map((s, i) => {
          const isCompleted = completedSteps.includes(s.step);
          const isActive = s.step === currentStep;
          return (
            <React.Fragment key={s.step}>
              <div className="flex flex-col items-center">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold transition-all ${
                    isCompleted
                      ? "bg-emerald-100 text-emerald-700"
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
              </div>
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
