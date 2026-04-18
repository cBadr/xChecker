import axios from 'axios';
import type {
  EmailList, EmailEntry, SmtpAccount, ProxyConfig, ProxySource, AutoImportResult,
  TestTemplate, AppSettings, LogEntry, DomainMx
} from '../types';

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

api.interceptors.response.use(
  res => res,
  err => {
    const msg = err.response?.data?.error || err.message || 'Network error';
    return Promise.reject(new Error(msg));
  }
);

// Lists
export const listsApi = {
  getAll: () => api.get<{ success: true; data: EmailList[] }>('/lists').then(r => r.data.data),
  getOne: (id: string) => api.get<{ success: true; data: EmailList }>(`/lists/${id}`).then(r => r.data.data),
  upload: (formData: FormData) => api.post<{ success: true; data: EmailList }>('/lists/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
  }).then(r => r.data.data),
  verify: (id: string) => api.post(`/lists/${id}/verify`).then(r => r.data),
  finalize: (id: string) => api.post(`/lists/${id}/finalize`).then(r => r.data),
  pause: (id: string) => api.post(`/lists/${id}/pause`).then(r => r.data),
  resume: (id: string) => api.post(`/lists/${id}/resume`).then(r => r.data),
  stop: (id: string) => api.post(`/lists/${id}/stop`).then(r => r.data),
  delete: (id: string) => api.delete(`/lists/${id}`).then(r => r.data),
};

// Results
export const resultsApi = {
  getEmails: (listId: string, params: Record<string, string | number>) =>
    api.get(`/results/${listId}`, { params }).then(r => r.data),
  exportCsv: (listId: string, status = 'all') =>
    `/api/results/${listId}/export/csv?status=${status}`,
  exportExcel: (listId: string) =>
    `/api/results/${listId}/export/excel`,
};

// SMTP
export const smtpApi = {
  getAll: () => api.get<{ success: true; data: SmtpAccount[] }>('/smtp').then(r => r.data.data),
  create: (data: Partial<SmtpAccount>) => api.post<{ success: true; data: SmtpAccount }>('/smtp', data).then(r => r.data.data),
  update: (id: string, data: Partial<SmtpAccount>) => api.put<{ success: true; data: SmtpAccount }>(`/smtp/${id}`, data).then(r => r.data.data),
  delete: (id: string) => api.delete(`/smtp/${id}`).then(r => r.data),
  test: (id: string) => api.post<{ success: true; data: { ok: boolean; message: string } }>(`/smtp/${id}/test`).then(r => r.data.data),
  resetCounter: (id: string) => api.post(`/smtp/${id}/reset-counter`).then(r => r.data),
};

// Proxies
export const proxiesApi = {
  getAll: () => api.get<{ success: true; data: ProxyConfig[] }>('/proxies').then(r => r.data.data),
  create: (data: Partial<ProxyConfig>) => api.post<{ success: true; data: ProxyConfig }>('/proxies', data).then(r => r.data.data),
  bulkCreate: (proxies: string[]) => api.post('/proxies/bulk', { proxies }).then(r => r.data),
  update: (id: string, data: Partial<ProxyConfig>) => api.put(`/proxies/${id}`, data).then(r => r.data),
  delete: (id: string) => api.delete(`/proxies/${id}`).then(r => r.data),
  check: (id: string) =>
    api.post<{ success: true; data: { proxy: ProxyConfig; result: { ok: boolean; latency?: number; error?: string } } }>(
      `/proxies/${id}/check`, {}, { timeout: 15000 }
    ).then(r => r.data.data),
  // Fire-and-forget — returns {total} immediately, real updates come via socket
  checkAll: () =>
    api.post<{ success: true; total: number; running?: boolean }>('/proxies/check-all').then(r => r.data),
  stopCheck: () =>
    api.post('/proxies/stop-check').then(r => r.data),
  getCheckStatus: () =>
    api.get<{ success: true; data: { running: boolean } }>('/proxies/check-status').then(r => r.data.data),
  deleteAll: () =>
    api.delete<{ success: true; count: number }>('/proxies').then(r => r.data),
  getSources: () =>
    api.get<{ success: true; data: ProxySource[] }>('/proxies/sources').then(r => r.data.data),
  autoImport: (sourceIds: string[]) =>
    api.post<{ success: true; data: AutoImportResult }>('/proxies/auto-import', { sourceIds }, { timeout: 60000 }).then(r => r.data.data),
};

// Templates
export const templatesApi = {
  getAll: () => api.get<{ success: true; data: TestTemplate[] }>('/templates').then(r => r.data.data),
  create: (data: Partial<TestTemplate>) => api.post<{ success: true; data: TestTemplate }>('/templates', data).then(r => r.data.data),
  upload: (formData: FormData) => api.post('/templates/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }).then(r => r.data),
  update: (id: string, data: Partial<TestTemplate>) => api.put(`/templates/${id}`, data).then(r => r.data.data),
  delete: (id: string) => api.delete(`/templates/${id}`).then(r => r.data),
};

// Settings
export const settingsApi = {
  get: () => api.get<{ success: true; data: AppSettings }>('/settings').then(r => r.data.data),
  update: (data: Partial<AppSettings>) => api.put<{ success: true; data: AppSettings }>('/settings', data).then(r => r.data.data),
};

// Domain MX Whitelist
export const domainMxApi = {
  getAll: () => api.get<{ success: true; data: DomainMx[] }>('/domain-mx').then(r => r.data.data),
  create: (domain: string, mxHost: string) =>
    api.post<{ success: true; data: DomainMx }>('/domain-mx', { domain, mxHost }).then(r => r.data.data),
  bulkImport: (lines: string[]) =>
    api.post<{ success: true; imported: number; skipped: number }>('/domain-mx/bulk', { lines }).then(r => r.data),
  update: (id: string, data: Partial<DomainMx>) =>
    api.put<{ success: true; data: DomainMx }>(`/domain-mx/${id}`, data).then(r => r.data.data),
  delete: (id: string) => api.delete(`/domain-mx/${id}`).then(r => r.data),
  deleteAll: () => api.delete<{ success: true; count: number }>('/domain-mx').then(r => r.data),
};

// Logs
export const logsApi = {
  get: (params?: Record<string, string | number>) =>
    api.get<{ success: true; data: LogEntry[] }>('/logs', { params }).then(r => r.data.data),
  clear: () => api.delete('/logs').then(r => r.data),
};
