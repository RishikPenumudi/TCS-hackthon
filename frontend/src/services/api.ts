const API_BASE = '/api';

let cachedSnapshot: any = null;
let staticMode = false;

async function getSnapshot() {
  if (cachedSnapshot) return cachedSnapshot;
  const baseUrl = import.meta.env.BASE_URL || '/';
  const res = await fetch(`${baseUrl}demo-data/snapshot.json`);
  if (!res.ok) throw new Error('Failed to load static snapshot');
  cachedSnapshot = await res.json();
  return cachedSnapshot;
}

async function tryBackend<T>(path: string, options?: RequestInit): Promise<{ ok: true; data: T } | { ok: false; httpError?: string }> {
  if (staticMode) return { ok: false };
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
      ...options,
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      staticMode = true;
      return { ok: false };
    }
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return { ok: false, httpError: err.detail || err.message || `Request failed (${res.status})` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    staticMode = true;
    return { ok: false };
  }
}

function evalOfferClient(
  unitPrice: number,
  unitCost: number,
  elasticity: number,
  baseUnits: number,
  discountPct: number,
  availStock: number,
  covDays: number,
  segSens: number,
  settings: any
) {
  const effPrice = Math.round(unitPrice * (1 - discountPct / 100) * 100) / 100;
  const marginPct = Math.round(((effPrice - unitCost) / Math.max(0.01, effPrice)) * 1000) / 10;
  const uplift = 1 + elasticity * (discountPct / 100) * (0.65 + segSens * 0.7);
  const expectedUnits = Math.max(1, Math.round(baseUnits * uplift));
  const revenue = Math.round(expectedUnits * effPrice * 100) / 100;
  const profit = Math.round(expectedUnits * (effPrice - unitCost) * 100) / 100;

  const violations: string[] = [];
  if (availStock <= 0) {
    violations.push('ZERO_STOCK: Available inventory is 0 units.');
  } else if (covDays < settings.safety_stock_days) {
    violations.push(`LOW_INVENTORY_COVERAGE: Only ${covDays.toFixed(1)}d stock cover (below ${settings.safety_stock_days}d safety threshold).`);
  } else if (expectedUnits > availStock * 0.92) {
    violations.push(`STOCKOUT_RISK: Projected 14d demand (${expectedUnits}u) consumes >92% of available stock (${availStock}u).`);
  }
  if (marginPct < settings.min_margin_pct) {
    violations.push(`MARGIN_VIOLATION: Post-discount margin (${marginPct.toFixed(1)}%) falls below minimum guardrail (${settings.min_margin_pct}%).`);
  }
  if (discountPct > settings.max_discount_pct) {
    violations.push(`MAX_DISCOUNT_EXCEEDED: ${discountPct}% exceeds configured cap (${settings.max_discount_pct}%).`);
  }

  return {
    discount_pct: discountPct,
    effective_price: effPrice,
    post_discount_margin_pct: marginPct,
    expected_units: expectedUnits,
    estimated_revenue: revenue,
    estimated_profit: profit,
    feasible: violations.length === 0,
    violations,
    inventory_consumption_pct: Math.round(Math.min(100, (expectedUnits / Math.max(1, availStock)) * 1000) / 10),
    stockout_risk: availStock <= 0 || expectedUnits > availStock ? 'Critical' : expectedUnits > availStock * 0.8 ? 'High' : expectedUnits > availStock * 0.5 ? 'Moderate' : 'Low',
  };
}

export const api = {
  getHealth: async () => {
    const live = await tryBackend<any>('/health');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    return { status: 'ok', mode: 'static_github_pages', last_ai_refresh: s.dashboard.last_model_run };
  },

  getDashboard: async () => {
    const live = await tryBackend<any>('/dashboard/summary');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    return s.dashboard;
  },

  getSegments: async () => {
    const live = await tryBackend<any>('/customers/segments');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    return s.segments;
  },

  getCustomers: async (params: Record<string, string | number>) => {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    const live = await tryBackend<any>(`/customers?${qs}`);
    if (live.ok) return live.data;
    const s = await getSnapshot();
    let list = [...s.customers];
    if (params.segment && params.segment !== 'All') list = list.filter((c) => c.segment === params.segment);
    if (params.state && params.state !== 'All') list = list.filter((c) => c.state === params.state);
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter(
        (c) =>
          c.anon_label.toLowerCase().includes(q) ||
          (c.city || '').toLowerCase().includes(q) ||
          (c.state || '').toLowerCase().includes(q) ||
          c.preferred_category.toLowerCase().includes(q)
      );
    }
    const page = Number(params.page || 1);
    const pageSize = Number(params.page_size || 20);
    return { total: list.length, page, page_size: pageSize, states: s.states || [], items: list.slice((page - 1) * pageSize, page * pageSize) };
  },

  getProducts: async (params: Record<string, string | number>) => {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    const live = await tryBackend<any>(`/products?${qs}`);
    if (live.ok) return live.data;
    const s = await getSnapshot();
    let list = [...s.products];
    if (params.category && params.category !== 'All') list = list.filter((p) => p.category === params.category);
    if (params.trend && params.trend !== 'All') list = list.filter((p) => p.demand_trend === params.trend);
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q) || p.product_id.toLowerCase().includes(q));
    }
    const page = Number(params.page || 1);
    const pageSize = Number(params.page_size || 18);
    return {
      total: list.length,
      page,
      page_size: pageSize,
      categories: s.categories,
      items: list.slice((page - 1) * pageSize, page * pageSize),
    };
  },

  getAffinity: async (productId?: string) => {
    const live = await tryBackend<any>(productId ? `/products/affinity?product_id=${encodeURIComponent(productId)}` : '/products/affinity');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    const rules = productId
      ? s.affinity.rules.filter((r: any) => r.product_a_id === productId || r.product_b_id === productId)
      : s.affinity.rules;
    return { ...s.affinity, total: rules.length, rules };
  },

  getInventory: async (params: Record<string, string | number>) => {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    const live = await tryBackend<any>(`/inventory?${qs}`);
    if (live.ok) return live.data;
    const s = await getSnapshot();
    let list = [...s.inventory];
    if (params.location_id && params.location_id !== 'All') list = list.filter((i) => i.location_id === params.location_id);
    if (params.state && params.state !== 'All') list = list.filter((i) => i.state === params.state);
    if (params.category && params.category !== 'All') list = list.filter((i) => i.category === params.category);
    if (params.status && params.status !== 'All') list = list.filter((i) => i.status === params.status);
    if (params.search) {
      const q = String(params.search).toLowerCase();
      list = list.filter((i) => i.product_name.toLowerCase().includes(q) || i.product_id.toLowerCase().includes(q) || (i.city || '').toLowerCase().includes(q));
    }
    const page = Number(params.page || 1);
    const pageSize = Number(params.page_size || 20);
    return { total: list.length, page, page_size: pageSize, locations: s.locations, states: s.states || [], categories: s.categories || [], items: list.slice((page - 1) * pageSize, page * pageSize) };
  },

  getInventoryRisks: async () => {
    const live = await tryBackend<any>('/inventory/risks');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    return s.risks;
  },

  getForecast: async (productId?: string) => {
    const live = await tryBackend<any>(productId ? `/forecast?product_id=${encodeURIComponent(productId)}` : '/forecast');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    const pid = productId && s.forecasts[productId] ? productId : s.default_forecast_pid;
    return s.forecasts[pid] || Object.values(s.forecasts)[0];
  },

  getRecommendations: async (params?: Record<string, string>) => {
    const qs = params ? new URLSearchParams(params).toString() : '';
    const live = await tryBackend<any>(qs ? `/recommendations?${qs}` : '/recommendations');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    let items = [...s.recommendations.items];
    if (params?.segment && params.segment !== 'All') items = items.filter((r) => r.target_segment === params.segment);
    if (params?.constraint_status && params.constraint_status !== 'All') items = items.filter((r) => r.constraint_status === params.constraint_status);
    if (params?.state && params.state !== 'All') items = items.filter((r) => r.state === params.state);
    return { ...s.recommendations, total: items.length, items };
  },

  refreshAI: async (triggerSource = 'manual_ui_refresh') => {
    const live = await tryBackend<any>(`/recommendations/refresh?trigger_source=${encodeURIComponent(triggerSource)}`, { method: 'POST' });
    if (live.ok) return live.data;
    const s = await getSnapshot();
    const now = new Date().toISOString();
    s.recommendations.last_refreshed = now;
    return {
      status: 'refreshed',
      summary: {
        recommendations_generated: s.recommendations.items.length,
        blocked_by_guardrails: s.recommendations.items.filter((r: any) => r.constraint_status === 'BLOCKED_BY_GUARDRAIL').length,
        ran_at: now,
      },
    };
  },

  getCampaigns: async (status?: string) => {
    const live = await tryBackend<any>(status && status !== 'All' ? `/campaigns?status=${encodeURIComponent(status)}` : '/campaigns');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    const items = status && status !== 'All' ? s.campaigns.filter((c: any) => c.status === status) : s.campaigns;
    return { items };
  },

  createCampaign: async (payload: any) => {
    const live = await tryBackend<any>('/campaigns', { method: 'POST', body: JSON.stringify(payload) });
    if (live.ok) return live.data;
    if (live.httpError) throw new Error(live.httpError);

    const s = await getSnapshot();
    const prod = s.products.find((p: any) => p.product_id === payload.product_id) || s.products[0];
    const loc = s.locations.find((l: any) => l.location_id === payload.location_id);
    if (payload.discount_pct > s.settings.max_discount_pct) {
      throw new Error(`Discount ${payload.discount_pct}% exceeds configured maximum guardrail (${s.settings.max_discount_pct}%).`);
    }
    const effPrice = prod.unit_price * (1 - payload.discount_pct / 100);
    const postMargin = ((effPrice - prod.unit_cost) / Math.max(0.01, effPrice)) * 100;
    if (postMargin < s.settings.min_margin_pct) {
      throw new Error(`Post-discount margin (${postMargin.toFixed(1)}%) violates minimum margin guardrail (${s.settings.min_margin_pct}%).`);
    }
    const sim = evalOfferClient(prod.unit_price, prod.unit_cost, prod.discount_elasticity || 1.4, 140, payload.discount_pct, 400, 30, 0.6, s.settings);
    const now = new Date().toISOString();
    const newCamp = {
      campaign_id: Date.now(),
      name: payload.name,
      product_id: prod.product_id,
      product_name: prod.name,
      target_segment: payload.target_segment,
      location_id: payload.location_id,
      location_name: loc ? loc.name : payload.location_id,
      discount_pct: payload.discount_pct,
      campaign_type: payload.campaign_type,
      start_date: payload.start_date,
      end_date: payload.end_date,
      status: payload.submit_for_approval ? 'Pending Approval' : 'Draft',
      projected_units: sim.expected_units,
      projected_revenue: sim.estimated_revenue,
      projected_profit: sim.estimated_profit,
      actual_units: null,
      actual_revenue: null,
      created_by_role: payload.created_by_role,
      approved_by_role: null,
      decision_notes: payload.submit_for_approval ? 'Submitted for manager review.' : 'Saved as draft.',
      created_at: now,
      updated_at: now,
    };
    s.campaigns.unshift(newCamp);
    return { status: 'created', campaign: newCamp };
  },

  updateCampaignStatus: async (id: number, payload: { new_status: string; actor_role: string; decision_notes?: string }) => {
    const live = await tryBackend<any>(`/campaigns/${id}/status`, { method: 'PATCH', body: JSON.stringify(payload) });
    if (live.ok) return live.data;
    if (live.httpError) throw new Error(live.httpError);

    if ((payload.new_status === 'Approved' || payload.new_status === 'Rejected') && payload.actor_role !== 'Retail Business Manager') {
      throw new Error(`Role '${payload.actor_role}' is not authorized to approve/reject campaigns. Switch to 'Retail Business Manager'.`);
    }
    const s = await getSnapshot();
    const camp = s.campaigns.find((c: any) => c.campaign_id === id);
    if (!camp) throw new Error('Campaign not found');
    camp.status = payload.new_status;
    if (payload.new_status === 'Approved' || payload.new_status === 'Rejected') camp.approved_by_role = payload.actor_role;
    camp.updated_at = new Date().toISOString();
    return { status: 'updated', campaign: camp };
  },

  simulateScenarios: async (payload: any) => {
    const live = await tryBackend<any>('/scenarios/simulate', { method: 'POST', body: JSON.stringify(payload) });
    if (live.ok) return live.data;
    if (live.httpError) throw new Error(live.httpError);

    const s = await getSnapshot();
    const prod = s.products.find((p: any) => p.product_id === payload.product_id) || s.products[0];
    const inv = s.inventory.find((i: any) => i.product_id === prod.product_id && i.location_id === payload.location_id) || s.inventory.find((i: any) => i.product_id === prod.product_id);
    const avail = inv ? inv.available_stock : 250;
    const dailyD = inv ? inv.avg_daily_demand : 10;
    const covDays = inv ? inv.stock_coverage_days : 25;
    const locObj = s.locations.find((l: any) => l.location_id === payload.location_id);
    const discounts: number[] = payload.discounts || [0, 5, 10, 15, 20, 25];
    const baseUnits = Math.max(2, dailyD * (payload.duration_days || 14));
    const scenarios = discounts.map((d) =>
      evalOfferClient(prod.unit_price, prod.unit_cost, prod.discount_elasticity || 1.4, baseUnits, d, avail, covDays, 0.6, s.settings)
    );
    const feasible = scenarios.filter((x) => x.feasible);
    const best = feasible.length > 0 ? feasible.reduce((a, b) => (b.estimated_profit > a.estimated_profit ? b : a)).discount_pct : null;
    return {
      product_id: prod.product_id,
      product_name: prod.name,
      category: prod.category,
      unit_price: prod.unit_price,
      unit_cost: prod.unit_cost,
      base_margin_pct: prod.margin_pct,
      location_id: payload.location_id,
      location_name: locObj ? locObj.name : payload.location_id,
      available_stock: avail,
      stock_coverage_days: covDays,
      target_segment: payload.target_segment,
      duration_days: payload.duration_days || 14,
      guardrails: s.settings,
      recommended_optimal_discount: best,
      uplift_methodology: 'modeled_elasticity',
      scenarios,
    };
  },

  getAnalytics: async () => {
    const live = await tryBackend<any>('/analytics');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    return s.analytics;
  },

  getDataQuality: async () => {
    const live = await tryBackend<any>('/data/quality');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    return s.data_quality;
  },

  getSettings: async () => {
    const live = await tryBackend<any>('/settings');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    return s.settings;
  },

  updateSettings: async (payload: any) => {
    const live = await tryBackend<any>('/settings', { method: 'PUT', body: JSON.stringify(payload) });
    if (live.ok) return live.data;
    const s = await getSnapshot();
    s.settings = { ...payload };
    return { status: 'updated', settings: s.settings };
  },

  getAlerts: async () => {
    const live = await tryBackend<any>('/alerts');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    return { items: s.alerts };
  },

  getFestivals: async () => {
    const live = await tryBackend<any>('/festivals');
    if (live.ok) return live.data;
    const s = await getSnapshot();
    return { items: s.festivals || [] };
  },

  createFestival: async (payload: any) => {
    const live = await tryBackend<any>('/festivals', { method: 'POST', body: JSON.stringify(payload) });
    if (live.ok) return live.data;
    if (live.httpError) throw new Error(live.httpError);
    const s = await getSnapshot();
    const item = { festival_id: Date.now(), ...payload, is_active: payload.is_active ? 1 : 0 };
    s.festivals = [...(s.festivals || []), item];
    return { status: 'created', festival: item };
  },

  uploadCSV: async (file: File) => {
    if (!staticMode) {
      try {
        const form = new FormData();
        form.append('file', file);
        const res = await fetch(`${API_BASE}/data/upload`, { method: 'POST', body: form });
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || 'Upload failed');
          }
          return res.json();
        }
        staticMode = true;
      } catch (e: any) {
        if (e.message && !e.message.includes('Failed to fetch')) throw e;
        staticMode = true;
      }
    }
    const txt = await file.text();
    const lines = txt.trim().split(/\r?\n/);
    if (lines.length < 2) throw new Error('CSV file must include a header and at least 1 data row.');
    const header = lines[0].split(',').map((h) => h.trim());
    for (const reqCol of ['InvoiceNo', 'StockCode', 'Description', 'Quantity', 'UnitPrice']) {
      if (!header.includes(reqCol)) throw new Error(`Missing required column: ${reqCol}`);
    }
    const s = await getSnapshot();
    return {
      filename: file.name,
      total_rows: lines.length - 1,
      valid_rows: lines.length - 1,
      inserted_rows: lines.length - 1,
      duplicates_removed: 0,
      ai_refresh: { recommendations_generated: s.recommendations.items.length },
    };
  },
};
