import React, { useEffect, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../services/api';
import { Badge, Card, ErrorBanner, LoadingState, fmtCurrency, fmtInrAxis, fmtNum } from '../components/ui';

export const AnalyticsPage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getAnalytics()
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message);
        setLoading(false);
      });
  }, []);

  if (error) return <ErrorBanner message={error} />;
  if (loading || !data) return <LoadingState message="Compiling retail analytics & campaign ROI..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Analytics & Performance Reports</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Category profitability, customer segment CLV, regional inventory turnover, and campaign predicted-vs-actual ROI.
          </p>
        </div>
        <a
          href="/api/analytics/export"
          download="retailpulse_india_recommendations_inr.csv"
          className="inline-flex items-center gap-2 px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800"
        >
          <Download className="w-3.5 h-3.5" /> Export AI Recommendations (CSV)
        </a>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <BarChart3 className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">Category Revenue & Margin Profile</h2>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.category_performance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="category" tick={{ fontSize: 10 }} angle={-15} textAnchor="end" height={55} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={fmtInrAxis} />
                <Tooltip formatter={(v: any) => fmtCurrency(Number(v))} />
                <Bar dataKey="revenue" name="Revenue (INR)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">Campaign Projected vs Actual Revenue (INR)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.campaign_performance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-12} textAnchor="end" height={55} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={fmtInrAxis} />
                <Tooltip formatter={(v: any) => fmtCurrency(Number(v))} />
                <Legend />
                <Bar dataKey="projected_revenue" name="Projected (INR)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="actual_revenue" name="Actual Observed (INR)" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Regional Hub Inventory Coverage & Risk Summary</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-2 font-medium">Hub Location</th>
                <th className="py-2 font-medium">Region</th>
                <th className="py-2 font-medium text-right">Tracked SKUs</th>
                <th className="py-2 font-medium text-right">Total Stock Units</th>
                <th className="py-2 font-medium text-right">Avg Coverage</th>
                <th className="py-2 font-medium text-right">Critical / OOS SKUs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.location_inventory.map((loc: any) => (
                <tr key={loc.location_id} className="hover:bg-slate-50">
                  <td className="py-2.5 font-semibold text-slate-800">{loc.name}</td>
                  <td className="py-2.5 text-slate-600">{loc.region}</td>
                  <td className="py-2.5 text-right">{fmtNum(loc.tracked_skus)}</td>
                  <td className="py-2.5 text-right font-mono">{fmtNum(loc.total_stock)}</td>
                  <td className="py-2.5 text-right">{loc.avg_coverage_days} days</td>
                  <td className="py-2.5 text-right">
                    <Badge label={`${loc.risk_skus} at risk`} tone={loc.risk_skus > 25 ? 'rose' : 'amber'} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Customer Segment Performance Matrix</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-2 font-medium">Segment</th>
                <th className="py-2 font-medium text-right">Customers</th>
                <th className="py-2 font-medium text-right">Total Revenue</th>
                <th className="py-2 font-medium text-right">Avg Order Value</th>
                <th className="py-2 font-medium text-right">Avg Est. CLV</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.segment_performance.map((s: any) => (
                <tr key={s.segment} className="hover:bg-slate-50">
                  <td className="py-2.5 font-semibold text-slate-800">{s.segment}</td>
                  <td className="py-2.5 text-right">{fmtNum(s.customers)}</td>
                  <td className="py-2.5 text-right font-semibold">{fmtCurrency(s.revenue)}</td>
                  <td className="py-2.5 text-right">{fmtCurrency(s.aov)}</td>
                  <td className="py-2.5 text-right text-emerald-700 font-semibold">{fmtCurrency(s.avg_clv)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
