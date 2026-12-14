import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  DollarSign,
  Megaphone,
  Package,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import { Badge, Card, ErrorBanner, InfoBanner, KpiCard, LoadingState, ProvenanceTag, fmtCurrency, fmtCurrencyPrecise, fmtInrAxis, fmtNum } from '../components/ui';
import type { DashboardSummary, ModuleKey } from '../types';

const COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#64748b', '#ef4444'];

export const DashboardPage: React.FC<{
  onNavigate: (mod: ModuleKey) => void;
  onRefreshAI: () => Promise<void>;
  refreshing: boolean;
}> = ({ onNavigate, onRefreshAI, refreshing }) => {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getDashboard();
      setData(res);
    } catch (e: any) {
      setError(e.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <LoadingState message="Loading executive retail intelligence..." />;
  if (error || !data) return <ErrorBanner message={error || 'No data'} onRetry={load} />;

  const { kpis } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Executive Retail Intelligence (India)</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            INR financial performance, South Indian regional demand, inventory availability, and festival promotion alignment.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {data.last_model_run && (
            <span className="text-xs text-slate-500 bg-white border border-slate-200 px-3 py-1.5 rounded-lg">
              AI Refreshed: {new Date(data.last_model_run.ran_at).toLocaleString()}
            </span>
          )}
          <button
            onClick={async () => {
              await onRefreshAI();
              await load();
            }}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Refreshing AI...' : 'Refresh AI Models'}
          </button>
        </div>
      </div>

      {data.data_provenance && (
        <InfoBanner
          title="Data Provenance & Transparency"
          body={data.data_provenance.source_note}
          tone="indigo"
        />
      )}

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Total Revenue (INR)"
          value={fmtCurrency(kpis.total_revenue)}
          subtitle={`AOV: ${fmtCurrencyPrecise(kpis.average_order_value)}`}
          icon={<DollarSign className="w-5 h-5" />}
          accent="indigo"
        />
        <KpiCard
          title="Total Orders"
          value={fmtNum(kpis.total_orders)}
          subtitle={`${fmtNum(kpis.active_customers)} active customers`}
          icon={<ShoppingCart className="w-5 h-5" />}
          accent="emerald"
        />
        <KpiCard
          title="Estimated Gross Profit"
          value={fmtCurrency(kpis.estimated_gross_profit)}
          subtitle={`Avg Margin: ${kpis.estimated_margin_pct}%`}
          icon={<TrendingUp className="w-5 h-5" />}
          accent="emerald"
        />
        <KpiCard
          title="Available Inventory"
          value={`${fmtNum(kpis.available_inventory_units)} u`}
          subtitle={`${fmtNum(kpis.total_products)} catalog SKUs`}
          icon={<Boxes className="w-5 h-5" />}
          accent="slate"
        />
        <KpiCard
          title="Active Customers"
          value={fmtNum(kpis.active_customers)}
          subtitle="8 K-Means RFM segments"
          icon={<Users className="w-5 h-5" />}
          accent="indigo"
        />
        <KpiCard
          title="Catalog Products"
          value={fmtNum(kpis.total_products)}
          subtitle="Indian FMCG, Electronics & Apparel"
          icon={<Package className="w-5 h-5" />}
          accent="slate"
        />
        <KpiCard
          title="Low / Critical Stock Alerts"
          value={fmtNum(kpis.low_stock_alerts_count)}
          subtitle="Protected by AI guardrails"
          icon={<AlertTriangle className="w-5 h-5" />}
          accent="rose"
        />
        <KpiCard
          title="Active / Approved Campaigns"
          value={fmtNum(kpis.active_campaigns)}
          subtitle="Human-in-the-loop governed"
          icon={<Megaphone className="w-5 h-5" />}
          accent="amber"
        />
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Monthly Revenue & Festival Seasonality (INR)</h2>
              <p className="text-xs text-slate-500">Transaction revenue across South Indian retail hubs</p>
            </div>
            <ProvenanceTag source="synthetic_india_sim" />
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.revenue_trend}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={fmtInrAxis} />
                <Tooltip formatter={(v: any) => fmtCurrency(Number(v))} />
                <Area type="monotone" dataKey="revenue" stroke="#4f46e5" strokeWidth={2} fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Inventory Health Mix</h2>
              <p className="text-xs text-slate-500">Tracked SKU-location stock status</p>
            </div>
            <ProvenanceTag source="synthetic_sim" />
          </div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.inventory_health} dataKey="count" nameKey="status" innerRadius={48} outerRadius={78} paddingAngle={2}>
                  {data.inventory_health.map((entry, i) => {
                    const color =
                      entry.status === 'Healthy'
                        ? '#10b981'
                        : entry.status === 'Overstock'
                        ? '#4f46e5'
                        : entry.status === 'Low Stock'
                        ? '#f59e0b'
                        : '#ef4444';
                    return <Cell key={entry.status || i} fill={color} />;
                  })}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-2 justify-center mt-2">
            {data.inventory_health.map((h) => (
              <span key={h.status} className="text-xs text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                {h.status}: <b>{h.count}</b>
              </span>
            ))}
          </div>
        </Card>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Revenue by Product Category</h2>
              <p className="text-xs text-slate-500">Top merchandising categories and demand share</p>
            </div>
            <button onClick={() => onNavigate('products')} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1 cursor-pointer">
              Explore Catalog <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.sales_by_category} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={fmtInrAxis} />
                <YAxis type="category" dataKey="category" width={150} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: any) => fmtCurrency(Number(v))} />
                <Bar dataKey="revenue" fill="#4f46e5" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Customer RFM Segment Distribution</h2>
              <p className="text-xs text-slate-500">K-Means++ behavioral clustering across {fmtNum(kpis.active_customers)} customers</p>
            </div>
            <button onClick={() => onNavigate('customers')} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1 cursor-pointer">
              Segment Drill-Down <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.segment_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="segment" tick={{ fontSize: 10 }} angle={-18} textAnchor="end" height={55} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {data.segment_distribution.map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Bottom Actionable Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">AI Promotion Highlights</h2>
            </div>
            <button onClick={() => onNavigate('studio')} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer">
              Open AI Studio →
            </button>
          </div>
          <div className="space-y-3">
            {data.ai_insights.map((ins) => (
              <div key={ins.rec_id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">{ins.product_name}</span>
                  {ins.constraint_status === 'APPROVED_FEASIBLE' ? (
                    <Badge label={`${ins.recommended_discount}% Off · Score ${ins.suitability_score}`} tone="emerald" />
                  ) : (
                    <Badge label="Blocked by Guardrail" tone="rose" />
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-1 line-clamp-2">{ins.reason_summary}</p>
                <div className="flex items-center gap-3 mt-1.5 text-[11px] text-slate-500">
                  <span>Segment: <b>{ins.target_segment}</b></span>
                  <span>Est. Profit: <b>{fmtCurrency(ins.estimated_profit)}</b></span>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <h2 className="text-sm font-semibold text-slate-900">Priority Low-Stock & Stockout Risks</h2>
            </div>
            <button onClick={() => onNavigate('inventory')} className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer">
              Inventory Center →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-2 font-medium">Product</th>
                  <th className="py-2 font-medium">Location</th>
                  <th className="py-2 font-medium text-right">Stock</th>
                  <th className="py-2 font-medium text-right">Cover</th>
                  <th className="py-2 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.low_stock_alerts.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="py-2 pr-2 font-medium text-slate-800 max-w-[160px] truncate">{row.name}</td>
                    <td className="py-2 pr-2 text-slate-600 max-w-[120px] truncate">{row.location_name}</td>
                    <td className="py-2 text-right font-mono">{row.available_stock}</td>
                    <td className="py-2 text-right">{row.stock_coverage_days}d</td>
                    <td className="py-2 text-right">
                      <Badge
                        label={row.status}
                        tone={row.status === 'Out of Stock' || row.status === 'Critical' ? 'rose' : 'amber'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
};
