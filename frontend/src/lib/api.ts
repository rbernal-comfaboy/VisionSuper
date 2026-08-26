import axios from "axios";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

const api = axios.create({
  baseURL: API_BASE,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("vs_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (
      typeof window !== "undefined" &&
      error?.response?.status === 401 &&
      !error?.config?.url?.includes("/auth/login")
    ) {
      localStorage.removeItem("vs_token");
      if (!window.location.pathname.startsWith("/login")) {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  login: (username: string, password: string) =>
    api.post("/auth/login", { username, password }),
  register: (data: any) => api.post("/auth/register", data),
  me: () => api.get("/auth/me"),
};

export const reportsAPI = {
  list: () => api.get("/reports/"),
  get: (id: string) => api.get(`/reports/${id}`),
  create: (data: any) => api.post("/reports/", data),
  submit: (id: string) => api.post(`/reports/${id}/submit`),
  unlock: (id: string) => api.post(`/reports/${id}/unlock`),
};

export const ingestionAPI = {
  externalDBTest: (data: any) => api.post("/ingest/external-db/test", data),
  externalDB: (data: any) => api.post("/ingest/external-db", data),
};

export const consolidationAPI = {
  aggregate: (data: any) => api.post("/consolidation/aggregate", data),
  summary: (tpl: string, per: string, cols: string) =>
    api.get(`/consolidation/summary/${tpl}/${per}?sum_columns=${cols}`),
  reconcile: (reportId: string, controlTotal: number) =>
    api.post(`/consolidation/reconcile/${reportId}?control_total=${controlTotal}`),
  breakdown: (reportId: string) =>
    api.get(`/consolidation/breakdown/${reportId}`),
};

export const workflowAPI = {
  generateXML: (data: any) => api.post("/workflow/generate-xml", data),
  transition: (reportId: string, targetState: string, observations?: string) =>
    api.post(`/workflow/transition/${reportId}`, { target_state: targetState, observations }),
  status: (reportId: string) => api.get(`/workflow/status/${reportId}`),
  transitions: () => api.get("/workflow/transitions"),
};

export const columnConfigAPI = {
  getByTemplate: (templateCode: string) =>
    api.get(`/column-config/template/${templateCode}`),
  upsert: (templateCode: string, columns: any[]) =>
    api.post(`/column-config/template/${templateCode}`, { columns }),
  delete: (templateCode: string) =>
    api.delete(`/column-config/template/${templateCode}`),
  listAll: () => api.get("/column-config/all"),
};

export const wizardAPI = {
  init: (templateCode: string, periodo: string, anio: string, codCaja?: string, codArchivo?: string) =>
    api.post("/wizard/init", { template_code: templateCode, periodo, anio, cod_caja: codCaja || "CCF023", cod_archivo: codArchivo || "2-001A" }),
  get: (wizardId: string) => api.get(`/wizard/${wizardId}`),
  saveStep: (wizardId: string, step: number, data: any) =>
    api.post(`/wizard/${wizardId}/step/${step}`, { step, data }),
  finish: (wizardId: string, observations?: string) =>
    api.post(`/wizard/${wizardId}/finish`, { observations }),
  progress: (wizardId: string) => api.get(`/wizard/${wizardId}/progress`),
  parseFile: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.post("/wizard/parse-file", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
};

export const reportHistoryAPI = {
  listHeaders: (period?: string, status?: string) => {
    const params = new URLSearchParams();
    if (period) params.set("period", period);
    if (status) params.set("status", status);
    return api.get(`/report-history/headers?${params.toString()}`);
  },
  getHeader: (id: string) => api.get(`/report-history/headers/${id}`),
  createHeader: (data: any) => api.post("/report-history/headers", data),
  getDetails: (headerId: string) => api.get(`/report-history/${headerId}/details`),
  saveAuditLog: (data: any) => api.post("/report-history/audit-log", data),
  getAuditLogs: (reportId: string) => api.get(`/report-history/audit-log/${reportId}`),
};

export const signingAPI = {
  generateUnsigned: (reportId: string, data: any) =>
    api.post(`/signing/generate-unsigned/${reportId}`, data),
  downloadXml: (reportId: string) =>
    api.get(`/signing/download/${reportId}`, { responseType: "blob" }),
  verifyUpload: (reportId: string, file: File) => {
    const formData = new FormData();
    formData.append("signed_file", file);
    return api.post(`/signing/verify-upload/${reportId}`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  confirmLocal: (reportId: string, data: any) =>
    api.post(`/signing/confirm-local/${reportId}`, data),
  cloudInit: (reportId: string) =>
    api.post(`/signing/cloud-init/${reportId}`),
  cloudCallback: (data: any) =>
    api.post("/signing/cloud-callback", data),
  status: (reportId: string) =>
    api.get(`/signing/status/${reportId}`),
  verifyGse: (reportId: string) =>
    api.post(`/signing/verify-gse/${reportId}`),
};

export const taskAPI = {
  list: () => api.get("/tasks/"),
  transition: (reportId: string, targetState: string, observations?: string) =>
    api.post(`/tasks/${reportId}/transition`, null, {
      params: { target_state: targetState, observations },
    }),
};

export const notificationAPI = {
  listConfigs: () => api.get("/notifications/config"),
  getConfig: (type: string) => api.get(`/notifications/config/${type}`),
  saveConfig: (type: string, config: any, isActive: boolean) =>
    api.put(`/notifications/config/${type}`, { config, is_active: isActive }),
  test: (type: string, data: any) => api.post(`/notifications/test/${type}`, data),
  logs: (limit = 50, offset = 0) =>
    api.get(`/notifications/logs?limit=${limit}&offset=${offset}`),
};

export const dataAssistantAPI = {
  connections: (params?: any) => api.get("/data-assistant/connections", { params }),
  createConnection: (data: any) => api.post("/data-assistant/connections", data),
  updateConnection: (id: string, data: any) => api.put(`/data-assistant/connections/${id}`, data),
  deleteConnection: (id: string) => api.delete(`/data-assistant/connections/${id}`),
  batchDeleteConnections: (ids: string[]) => api.post("/data-assistant/connections/batch-delete", { ids }),
  duplicateConnection: (id: string, name: string) => api.post(`/data-assistant/connections/${id}/duplicate`, { name }),
  testConnection: (id: string) => api.post(`/data-assistant/connections/${id}/test`),
  testSource: (id: string, data: any) => api.post(`/data-assistant/connections/${id}/test-source`, data),
  testAllConnections: () => api.post("/data-assistant/connections/test-all"),
  testConnectionConfig: (connector_type: string, config: any) =>
    api.post("/data-assistant/connections/test-config", { connector_type, config }),
  listDatabases: (connector_type: string, config: any) =>
    api.post("/data-assistant/connections/databases", { connector_type, config }),
  importConnections: (connections: any[]) => api.post("/data-assistant/connections/import", { connections }),
  exportConnections: () => api.get("/data-assistant/connections/export"),
  connectionAudit: (limit = 50, offset = 0) =>
    api.get(`/data-assistant/connections/audit?limit=${limit}&offset=${offset}`),
  schedules: (connectionId?: string) =>
    api.get(`/data-assistant/schedules${connectionId ? `?connection_id=${connectionId}` : ""}`),
  createSchedule: (data: any) => api.post("/data-assistant/schedules", data),
  updateSchedule: (id: string, data: any) => api.put(`/data-assistant/schedules/${id}`, data),
  deleteSchedule: (id: string) => api.delete(`/data-assistant/schedules/${id}`),
  runSchedule: (id: string) => api.post(`/data-assistant/schedules/${id}/run`),
  regenerateToken: (id: string) => api.post(`/data-assistant/schedules/${id}/regenerate-token`),
  tables: () => api.get("/data-assistant/tables"),
  previewTable: (name: string, limit = 100) =>
    api.get(`/data-assistant/tables/${encodeURIComponent(name)}/preview?limit=${limit}`),
  pipelines: () => api.get("/data-assistant/pipelines"),
  createPipeline: (data: any) => api.post("/data-assistant/pipelines", data),
  updatePipeline: (id: string, data: any) => api.put(`/data-assistant/pipelines/${id}`, data),
  deletePipeline: (id: string) => api.delete(`/data-assistant/pipelines/${id}`),
  runPipeline: (id: string) => api.post(`/data-assistant/pipelines/${id}/run`),
  pipelineVersions: (id: string) => api.get(`/data-assistant/pipelines/${id}/versions`),
  restoreVersion: (id: string, versionId: string) =>
    api.post(`/data-assistant/pipelines/${id}/restore/${versionId}`),
  reports: () => api.get("/data-assistant/reports"),
  createReport: (data: any) => api.post("/data-assistant/reports", data),
  updateReport: (id: string, data: any) => api.put(`/data-assistant/reports/${id}`, data),
  deleteReport: (id: string) => api.delete(`/data-assistant/reports/${id}`),
  queryReportWidget: (id: string, widget: any) =>
    api.post(`/data-assistant/reports/${id}/query`, { widget }),
};

export const regulatorySpecAPI = {
  listStructures: () => api.get("/regulatory-spec/"),
  getStructure: (reportCode: string) => api.get(`/regulatory-spec/${reportCode}`),
  validate: (reportCode: string, records: any[], fieldNames?: string[]) =>
    api.post("/regulatory-spec/validate", { report_code: reportCode, records, field_names: fieldNames }),
  importXml: (data: { code: string; name: string; chapter: string; description?: string; xml_content: string }) =>
    api.post("/regulatory-spec/import-xml", data),
  domainCategories: () => api.get("/regulatory-spec/domain-categories/list"),
  createField: (reportCode: string, data: any) => api.post(`/regulatory-spec/${reportCode}/fields`, data),
  updateField: (reportCode: string, fieldName: string, data: any) =>
    api.put(`/regulatory-spec/${reportCode}/fields/${fieldName}`, data),
  deleteField: (reportCode: string, fieldName: string) =>
    api.delete(`/regulatory-spec/${reportCode}/fields/${fieldName}`),
  deleteStructure: (reportCode: string) => api.delete(`/regulatory-spec/${reportCode}`),
};

export const multiSourceAPI = {
  ingestSource: (data: any, onUploadProgress?: (percent: number) => void) =>
    api.post("/multi-source/sources", data, {
      onUploadProgress: onUploadProgress
        ? (evt) => onUploadProgress(evt.total ? Math.round((evt.loaded / evt.total) * 100) : 0)
        : undefined,
    }),
  matchPreview: (reportCode: string, period: string, matchFields: string[], records: any[], sourceType?: string) =>
    api.post(`/multi-source/sources/match-preview/${reportCode}/${period}`, { match_fields: matchFields, records, source_type: sourceType }),
  getStatsConfig: (reportCode: string) => api.get(`/multi-source/stats-config/${reportCode}`),
  setStatsConfig: (reportCode: string, sumFields: string[]) =>
    api.put(`/multi-source/stats-config/${reportCode}`, { sum_fields: sumFields }),
  getLiveStats: (reportCode: string, period: string) =>
    api.get(`/multi-source/live-stats/${reportCode}/${period}`),
  getSources: (reportCode: string, period: string) =>
    api.get(`/multi-source/sources/${reportCode}/${period}`),
  getSourceRecords: (reportCode: string, period: string, sourceType: string) =>
    api.get(`/multi-source/sources/${reportCode}/${period}/${sourceType}/records`),
  countSourceRecords: (reportCode: string, period: string, sourceType: string) =>
    api.get(`/multi-source/sources/${reportCode}/${period}/${sourceType}/records-count`),
  getSourceRecordsPage: (
    reportCode: string, period: string, sourceType: string,
    opts: { afterId?: string | null; offset?: number; limit?: number } = {}
  ) =>
    api.get(`/multi-source/sources/${reportCode}/${period}/${sourceType}/records-page`, {
      params: { after_id: opts.afterId || undefined, offset: opts.offset, limit: opts.limit ?? 1000 },
    }),
  updateSourceRecords: (reportCode: string, period: string, sourceType: string, updates: { id: string; record_data: Record<string, any> }[]) =>
    api.patch(`/multi-source/sources/${reportCode}/${period}/${sourceType}/records`, { updates }),
  getCompleteness: (reportCode: string, period: string) =>
    api.get(`/multi-source/completeness/${reportCode}/${period}`),
  consolidate: (reportCode: string, period: string, keyFields: string[], priorityRules?: any) =>
    api.post(`/multi-source/consolidate/${reportCode}/${period}`, { key_fields: keyFields, priority_rules: priorityRules }),
  getConsolidated: (reportCode: string, period: string) =>
    api.get(`/multi-source/consolidated/${reportCode}/${period}`),
  ingestFromEtl: (reportCode: string, period: string, data: any) =>
    api.post(`/multi-source/sources-from-etl/${reportCode}/${period}`, data),
  getView: (reportCode: string, period: string, params?: { only_invalid?: boolean; filter_field?: string; filter_value?: string }) =>
    api.get(`/multi-source/view/${reportCode}/${period}`, { params }),
  reconcile: (reportCode: string, period: string, fieldName: string, controlTotal: number) =>
    api.post(`/multi-source/reconcile/${reportCode}/${period}`, { field_name: fieldName, control_total: controlTotal }),
  submit: (reportCode: string, period: string, codCaja: string, anio: string, periodoMm: string) =>
    api.post(`/multi-source/submit/${reportCode}/${period}`, { cod_caja: codCaja, anio, periodo_mm: periodoMm }),
  downloadExcel: (reportId: string) =>
    api.get(`/multi-source/download-excel/${reportId}`, { responseType: "blob" }),
  getHistory: (reportCode: string) => api.get(`/multi-source/history/${reportCode}`),
  ingestFromFile: (
    reportCode: string, period: string, sourceType: string, sourceLabel: string, file: File,
    groupBy?: string[], sumFields?: string[], onUploadProgress?: (percent: number) => void
  ) => {
    const form = new FormData();
    form.append("source_type", sourceType);
    if (sourceLabel) form.append("source_label", sourceLabel);
    if (groupBy?.length) form.append("group_by", groupBy.join(","));
    if (sumFields?.length) form.append("sum_fields", sumFields.join(","));
    form.append("file", file);
    return api.post(`/multi-source/sources/upload/${reportCode}/${period}`, form, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: onUploadProgress
        ? (evt) => onUploadProgress(evt.total ? Math.round((evt.loaded / evt.total) * 100) : 0)
        : undefined,
    });
  },
  ingestFromSql: (reportCode: string, period: string, data: { source_type: string; source_label?: string; connection_id: string; sql: string; group_by?: string[]; sum_fields?: string[] }) =>
    api.post(`/multi-source/sources-from-sql/${reportCode}/${period}`, data),
  manualOverride: (reportCode: string, period: string, data: { key_fields: string[]; key_values: any; field_name: string; value: any }) =>
    api.post(`/multi-source/manual-override/${reportCode}/${period}`, data),
  getCompletionSummary: (reportCode: string, period: string) =>
    api.get(`/multi-source/completion-summary/${reportCode}/${period}`),
  getPriorityRules: (reportCode: string) => api.get(`/multi-source/priority-rules/${reportCode}`),
  setPriorityRules: (reportCode: string, rules: Record<string, string[]>) =>
    api.put(`/multi-source/priority-rules/${reportCode}`, { rules }),
  previewFile: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return api.post(`/multi-source/sources/preview-file`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  previewSql: (connectionId: string, sql: string) =>
    api.post(`/multi-source/sources/preview-sql`, { connection_id: connectionId, sql }),
  getColumnMapping: (reportCode: string, sourceType: string) =>
    api.get(`/multi-source/column-mapping/${reportCode}/${sourceType}`),
  setColumnMapping: (reportCode: string, sourceType: string, mapping: Record<string, string | null>) =>
    api.put(`/multi-source/column-mapping/${reportCode}/${sourceType}`, { mapping }),
  remapSource: (reportCode: string, period: string, sourceType: string, mapping: Record<string, string | null>) =>
    api.post(`/multi-source/sources/remap/${reportCode}/${period}/${sourceType}`, { mapping }),
  deleteSource: (reportCode: string, period: string, sourceType: string) =>
    api.delete(`/multi-source/sources/${reportCode}/${period}/${sourceType}`),
};

export const templateReportsAPI = {
  list: () => api.get("/template-reports/"),
  create: (data: any) => api.post("/template-reports/", data),
  update: (id: string, data: any) => api.put(`/template-reports/${id}`, data),
  delete: (id: string) => api.delete(`/template-reports/${id}`),
};

export const workflowDefinitionsAPI = {
  list: () => api.get("/workflow-definitions/"),
};

export const homologationAPI = {
  categoriesSummary: () => api.get("/homologation/categories/summary"),
  list: (category: string, includeInactive?: boolean) =>
    api.get("/homologation/", { params: { category, include_inactive: includeInactive || undefined } }),
  create: (data: any) => api.post("/homologation/", data),
  update: (id: string, data: any) => api.put(`/homologation/${id}`, data),
  delete: (id: string) => api.delete(`/homologation/${id}`),
};

export default api;
