"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { wizardAPI } from "@/lib/api";

export interface WizardState {
  wizard_id: string | null;
  report_id: string | null;
  template_code: string;
  periodo: string;
  anio: string;
  cod_caja: string;
  cod_archivo: string;
  current_step: number;
  total_steps: number;
  progreso: number;
  status: string;
  rowData: any[];
  validationErrors: { field: string; rowId: number; message: string }[];
  consolidated: boolean;
  reconciled: boolean;
  delta: number;
  xml_generated: boolean;
  signed: boolean;
  signing_method: string;
}

interface WizardContextType {
  state: WizardState;
  setStep: (step: number) => void;
  setRowData: (data: any[]) => void;
  setValidationErrors: (errors: any[]) => void;
  setConsolidated: (v: boolean) => void;
  setReconciled: (v: boolean, delta?: number) => void;
  setXmlGenerated: (v: boolean) => void;
  setSigned: (v: boolean, method?: string) => void;
  saveStep: (step: number, extraData?: any) => Promise<void>;
  finishWizard: () => Promise<void>;
  initWizard: (tpl: string, per: string, anio: string) => Promise<any>;
  loadWizard: (id: string) => Promise<void>;
  resetWizard: () => void;
}

const defaultState: WizardState = {
  wizard_id: null,
  report_id: null,
  template_code: "CE_2025_00008",
  periodo: "01",
  anio: "2026",
  cod_caja: "CCF023",
  cod_archivo: "2-001A",
  current_step: 1,
  total_steps: 5,
  progreso: 0,
  status: "BORRADOR",
  rowData: [],
  validationErrors: [],
  consolidated: false,
  reconciled: false,
  delta: 0,
  xml_generated: false,
  signed: false,
  signing_method: "none",
};

const WizardContext = createContext<WizardContextType>(null!);

export function WizardProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<WizardState>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("vs_wizard");
      if (saved) {
        try {
          return { ...defaultState, ...JSON.parse(saved) };
        } catch {}
      }
    }
    return defaultState;
  });

  useEffect(() => {
    localStorage.setItem("vs_wizard", JSON.stringify(state));
  }, [state]);

  const setStep = useCallback((step: number) => {
    setState((s) => ({ ...s, current_step: Math.min(step, s.total_steps) }));
  }, []);

  const setRowData = useCallback((data: any[]) => {
    setState((s) => ({ ...s, rowData: data }));
  }, []);

  const setValidationErrors = useCallback((errors: any[]) => {
    setState((s) => ({ ...s, validationErrors: errors }));
  }, []);

  const setConsolidated = useCallback((v: boolean) => {
    setState((s) => ({ ...s, consolidated: v }));
  }, []);

  const setReconciled = useCallback((v: boolean, delta = 0) => {
    setState((s) => ({ ...s, reconciled: v, delta }));
  }, []);

  const setXmlGenerated = useCallback((v: boolean) => {
    setState((s) => ({ ...s, xml_generated: v }));
  }, []);

  const setSigned = useCallback((v: boolean, method?: string) => {
    setState((s) => ({ ...s, signed: v, signing_method: method || s.signing_method }));
  }, []);

  const saveStep = useCallback(async (step: number, extraData?: any) => {
    if (!state.wizard_id) return;
    const data = {
      rowData: state.rowData,
      validationErrors: state.validationErrors,
      consolidated: state.consolidated,
      reconciled: state.reconciled,
      delta: state.delta,
      xml_generated: state.xml_generated,
      signed: state.signed,
      signing_method: state.signing_method,
      ...extraData,
    };
    await wizardAPI.saveStep(state.wizard_id, step, data);
    setState((s) => ({
      ...s,
      current_step: step,
      progreso: Math.round((step / state.total_steps) * 100),
    }));
  }, [state.wizard_id, state.rowData, state.validationErrors, state.consolidated, state.reconciled, state.delta, state.xml_generated, state.signed, state.signing_method, state.total_steps]);

  const finishWizard = useCallback(async () => {
    if (!state.wizard_id) return;
    await wizardAPI.finish(state.wizard_id);
    setState((s) => ({ ...s, status: "EN_REVISION", progreso: 100, current_step: 5 }));
  }, [state.wizard_id]);

  const initWizard = useCallback(async (tpl: string, per: string, anio: string) => {
    const resp = await wizardAPI.init(tpl, per, anio, state.cod_caja, state.cod_archivo);
    const wiz = resp.data;
    setState((s) => ({
      ...s,
      wizard_id: wiz.wizard_id,
      report_id: wiz.report_id,
      template_code: tpl,
      periodo: per,
      anio,
      current_step: 1,
      progreso: 0,
      status: "BORRADOR",
      rowData: [],
      validationErrors: [],
      consolidated: false,
      reconciled: false,
      delta: 0,
      xml_generated: false,
      signed: false,
      signing_method: "none",
    }));
    return wiz;
  }, [state.cod_caja, state.cod_archivo]);

  const loadWizard = useCallback(async (id: string) => {
    const resp = await wizardAPI.get(id);
    const wiz = resp.data;
    const payload = wiz.metadata || {};
    setState((s) => ({
      ...s,
      wizard_id: wiz.wizard_id,
      report_id: wiz.report_id,
      template_code: wiz.template_code || payload.template_code || s.template_code,
      periodo: payload.periodo || "01",
      anio: payload.anio || "2026",
      cod_caja: payload.cod_caja || s.cod_caja,
      cod_archivo: payload.cod_archivo || s.cod_archivo,
      current_step: wiz.current_step || 1,
      progreso: wiz.progreso || 0,
      status: wiz.status || "BORRADOR",
    }));
  }, []);

  const resetWizard = useCallback(() => {
    setState(defaultState);
    localStorage.removeItem("vs_wizard");
  }, []);

  return (
    <WizardContext.Provider
      value={{
        state,
        setStep,
        setRowData,
        setValidationErrors,
        setConsolidated,
        setReconciled,
        setXmlGenerated,
        setSigned,
        saveStep,
        finishWizard,
        initWizard,
        loadWizard,
        resetWizard,
      }}
    >
      {children}
    </WizardContext.Provider>
  );
}

export function useWizard() {
  return useContext(WizardContext);
}
