const API_BASE = '/api';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err.detail || err.message || msg;
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  getHealth: () => request<any>('/health'),
  getDashboard: () => request<any>('/dashboard/summary'),
  getSegments: () => request<any>('/customers/segments'),
  getCustomers: (params: Record<string, string | number>) => {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    return request<any>(`/customers?${qs}`);
  },
  getProducts: (params: Record<string, string | number>) => {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    return request<any>(`/products?${qs}`);
  },
  getAffinity: (productId?: string) =>
    request<any>(productId ? `/products/affinity?product_id=${encodeURIComponent(productId)}` : '/products/affinity'),
  getInventory: (params: Record<string, string | number>) => {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    return request<any>(`/inventory?${qs}`);
  },
  getInventoryRisks: () => request<any>('/inventory/risks'),
  getForecast: (productId?: string) =>
    request<any>(productId ? `/forecast?product_id=${encodeURIComponent(productId)}` : '/forecast'),
  getRecommendations: (params?: Record<string, string>) => {
    const qs = params ? new URLSearchParams(params).toString() : '';
    return request<any>(qs ? `/recommendations?${qs}` : '/recommendations');
  },
  refreshAI: (triggerSource = 'manual_ui_refresh') =>
    request<any>(`/recommendations/refresh?trigger_source=${encodeURIComponent(triggerSource)}`, { method: 'POST' }),
  getCampaigns: (status?: string) =>
    request<any>(status && status !== 'All' ? `/campaigns?status=${encodeURIComponent(status)}` : '/campaigns'),
  createCampaign: (payload: any) =>
    request<any>('/campaigns', { method: 'POST', body: JSON.stringify(payload) }),
  updateCampaignStatus: (id: number, payload: { new_status: string; actor_role: string; decision_notes?: string }) =>
    request<any>(`/campaigns/${id}/status`, { method: 'PATCH', body: JSON.stringify(payload) }),
  simulateScenarios: (payload: any) =>
    request<any>('/scenarios/simulate', { method: 'POST', body: JSON.stringify(payload) }),
  getAnalytics: () => request<any>('/analytics'),
  getDataQuality: () => request<any>('/data/quality'),
  getSettings: () => request<any>('/settings'),
  updateSettings: (payload: any) =>
    request<any>('/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  getAlerts: () => request<any>('/alerts'),
  uploadCSV: async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${API_BASE}/data/upload`, { method: 'POST', body: form });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Upload failed');
    }
    return res.json();
  },
};
