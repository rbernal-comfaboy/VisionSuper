"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { WizardProgress } from "@/components/wizard/WizardProgress";
import { WizardProvider, useWizard } from "@/components/wizard/WizardContext";
import { ArrowLeft, ArrowRight } from "lucide-react";

function WizardContent({ children }: { children: React.ReactNode }) {
  const { state } = useWizard();
  const completedSteps = [];
  for (let i = 1; i < state.current_step; i++) completedSteps.push(i);
  if (state.current_step > 1 && state.progreso === 100) {
    // Add current if fully done
  }

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/dashboard/wizard" className="p-2 hover:bg-slate-100 rounded-lg">
          <ArrowLeft className="w-5 h-5 text-slate-600" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Wizard: {state.template_code} - Periodo {state.anio}-{state.periodo}
          </h1>
          <p className="text-sm text-slate-500">
            Estado: {state.status} | ID: {state.report_id || "Nuevo"}
          </p>
        </div>
      </div>

      <WizardProgress
        currentStep={state.current_step}
        progreso={state.progreso}
        completedSteps={completedSteps}
      />

      {children}
    </div>
  );
}

export default function WizardLayout({ children }: { children: React.ReactNode }) {
  return (
    <WizardProvider>
      <WizardContent>{children}</WizardContent>
    </WizardProvider>
  );
}
