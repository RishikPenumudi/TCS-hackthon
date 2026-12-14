import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, ShieldAlert, SlidersHorizontal, Sparkles, ArrowRight } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../services/api';
import { Badge, Card, ErrorBanner, LoadingState, ProvenanceTag, fmtCurrency } from '../components/ui';
import type { RecommendationItem } from '../types';

export const PromotionStudioPage: React.FC<{
  onSendToCampaign: (rec: RecommendationItem) => void;
  onSimulateRec: (rec: RecommendationItem) => void;
  onRefreshAI: () => Promise<void>;
  refreshing: boolean;
}> = ({ onSendToCampaign, onSimulateRec, onRefreshAI, refreshing }) => {
  const [recs, setRecs] = useState<RecommendationItem[]>([]);
  const [selected, setSelected] = useState<RecommendationItem | null>(null);
  const [lastRefreshed, setLastRefreshed] = useState<string | null>(null);
  const [filterSegment, setFilterSegment] = useState('All');
  const [filterState, setFilterState] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getRecommendations({
        segment: filterSegment,
        state: filterState,
        constraint_status: filterStatus,
      });
      setRecs(res.items);
      setLastRefreshed(res.last_refreshed);
      if (res.items.length > 0) {
        setSelected((prev) => res.items.find((r: RecommendationItem) => r.rec_id === prev?.rec_id) || res.items[0]);
      } else {
        setSelected(null);
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load recommendations');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [filterSegment, filterState, filterStatus]);

  if (error) return <ErrorBanner message={error} onRetry={load} />;

  const contribData = selected
    ? Object.entries(selected.feature_contributions).map(([name, points]) => ({ name, points }))
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">AI Promotion Studio</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Inventory-aware, margin-safe personalized promotion recommendations with full feature-contribution explainability.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {lastRefreshed && (
            <span className="text-xs text-slate-500 bg-white border border-slate-200 px-3 py-1.5 rounded-lg">
              Updated: {new Date(lastRefreshed).toLocaleString()}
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
            {refreshing ? 'Recomputing...' : 'Recompute Recommendations'}
          </button>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
            <SlidersHorizontal className="w-3.5 h-3.5" /> Filters:
          </div>
          <select
            value={filterSegment}
            onChange={(e) => setFilterSegment(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
          >
            <option value="All">All Segments</option>
            {['Champions', 'High Value', 'Loyal Customers', 'Potential Loyalists', 'Price Sensitive', 'At Risk'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select
            value={filterState}
            onChange={(e) => setFilterState(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
          >
            <option value="All">All South Indian States</option>
            {['Andhra Pradesh', 'Telangana', 'Karnataka', 'Tamil Nadu', 'Kerala'].map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
          >
            <option value="All">All Guardrail Statuses</option>
            <option value="APPROVED_FEASIBLE">Feasible & Approved</option>
            <option value="BLOCKED_BY_GUARDRAIL">Blocked by Guardrails</option>
          </select>
        </div>
        <div className="text-xs text-slate-500">
          Showing <b>{recs.length}</b> evaluated offers (Hard constraints enforced independently of AI score)
        </div>
      </Card>

      {loading ? (
        <LoadingState message="Evaluating personalized offers against inventory & margin guardrails..." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Recommendation Queue */}
          <div className="lg:col-span-5 space-y-2.5 max-h-[760px] overflow-y-auto pr-1">
            {recs.map((rec) => {
              const isSelected = selected?.rec_id === rec.rec_id;
              const isBlocked = rec.constraint_status === 'BLOCKED_BY_GUARDRAIL';
              return (
                <button
                  key={rec.rec_id}
                  onClick={() => setSelected(rec)}
                  className={`w-full text-left p-4 rounded-xl border transition cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-50/70 border-indigo-500 ring-2 ring-indigo-200'
                      : 'bg-white border-slate-200 hover:border-indigo-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{rec.product_name}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {rec.target_segment} · {rec.location_name}
                      </p>
                    </div>
                    {isBlocked ? (
                      <Badge label="Blocked" tone="rose" />
                    ) : (
                      <Badge label={`${rec.recommended_discount}% Off`} tone="emerald" />
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-2 mt-3 pt-2.5 border-t border-slate-100 text-[11px]">
                    <div>
                      <span className="text-slate-400 block">Suitability</span>
                      <span className="font-bold text-indigo-700">{rec.suitability_score}/100</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Est. Profit</span>
                      <span className="font-semibold text-slate-800">{fmtCurrency(rec.estimated_profit)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Stock Cover</span>
                      <span className={`font-semibold ${rec.inventory_risk === 'Critical' ? 'text-rose-600' : 'text-slate-800'}`}>
                        {rec.stock_coverage_days}d ({rec.available_stock}u)
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Confidence</span>
                      <span className="font-semibold text-slate-800">{Math.round(rec.confidence_score * 100)}%</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Explainable AI Inspector Panel */}
          <div className="lg:col-span-7">
            {selected ? (
              <Card className="p-6 space-y-5 sticky top-4">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-indigo-600" />
                      <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                        {selected.campaign_type}
                      </span>
                      <ProvenanceTag source={selected.data_source} />
                    </div>
                    <h2 className="text-xl font-bold text-slate-900 mt-1">{selected.product_name}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Target Segment: <b>{selected.target_segment}</b> · Hub: <b>{selected.location_name}</b>
                    </p>
                  </div>
                  <div className="text-right">
                    {selected.constraint_status === 'APPROVED_FEASIBLE' ? (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                        <CheckCircle2 className="w-4 h-4" />
                        Recommended: {selected.recommended_discount}% Discount
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                        <ShieldAlert className="w-4 h-4" />
                        Blocked by Business Guardrails
                      </div>
                    )}
                  </div>
                </div>

                {/* Guardrail Violations if blocked */}
                {selected.constraint_violations.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
                    <p className="font-bold">Hard Constraint Violations Detected:</p>
                    {selected.constraint_violations.map((v, i) => (
                      <p key={i}>• {v}</p>
                    ))}
                  </div>
                )}

                {/* Key Projected Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-[11px] text-slate-500">14d Expected Demand</p>
                    <p className="text-lg font-bold text-slate-900">{selected.expected_demand_units} u</p>
                    <p className="text-[11px] text-slate-400">Base: {selected.baseline_demand_units} u</p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-[11px] text-slate-500">Est. Revenue</p>
                    <p className="text-lg font-bold text-slate-900">{fmtCurrency(selected.estimated_revenue)}</p>
                    <p className="text-[11px] text-slate-400">Modeled elasticity</p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-[11px] text-slate-500">Est. Gross Profit</p>
                    <p className="text-lg font-bold text-emerald-700">{fmtCurrency(selected.estimated_profit)}</p>
                    <p className="text-[11px] text-slate-400">Post-disc margin: {selected.post_discount_margin_pct}%</p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-[11px] text-slate-500">Inventory Cover</p>
                    <p className="text-lg font-bold text-slate-900">{selected.stock_coverage_days}d</p>
                    <p className="text-[11px] text-slate-400">Risk: {selected.inventory_risk}</p>
                  </div>
                </div>

                {/* Plain-language Explainable AI */}
                <div className="space-y-2.5 text-xs">
                  <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                    <p className="font-bold text-indigo-950 mb-1">Why This Decision Was Made (Explainable AI)</p>
                    <p className="text-indigo-900 leading-relaxed">{selected.reason_summary}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                    <p className="font-bold text-amber-950 mb-0.5">What Happens If Ignored?</p>
                    <p className="text-amber-900">{selected.if_ignored_risk}</p>
                  </div>
                </div>

                {/* Feature Contributions Chart */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Weighted Suitability Breakdown ({selected.suitability_score} / 100)
                    </h3>
                    <span className="text-[11px] text-slate-500">Confidence: {Math.round(selected.confidence_score * 100)}%</span>
                  </div>
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={contribData} layout="vertical" margin={{ left: 20 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" domain={[0, 30]} tick={{ fontSize: 10 }} />
                        <YAxis type="category" dataKey="name" width={165} tick={{ fontSize: 10 }} />
                        <Tooltip />
                        <Bar dataKey="points" name="Weighted Contribution" fill="#4f46e5" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Alternative Offers Comparison */}
                <div>
                  <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                    Discount Alternatives Evaluated
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="py-2 px-2.5 text-left">Discount</th>
                          <th className="py-2 px-2.5 text-right">Units</th>
                          <th className="py-2 px-2.5 text-right">Revenue</th>
                          <th className="py-2 px-2.5 text-right">Profit</th>
                          <th className="py-2 px-2.5 text-right">Margin</th>
                          <th className="py-2 px-2.5 text-right">Guardrail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selected.alternative_offers.map((alt: any) => (
                          <tr key={alt.discount_pct} className={alt.discount_pct === selected.recommended_discount && selected.constraint_status === 'APPROVED_FEASIBLE' ? 'bg-emerald-50/50 font-semibold' : ''}>
                            <td className="py-1.5 px-2.5">{alt.discount_pct}%</td>
                            <td className="py-1.5 px-2.5 text-right">{alt.expected_units}</td>
                            <td className="py-1.5 px-2.5 text-right">{fmtCurrency(alt.estimated_revenue)}</td>
                            <td className="py-1.5 px-2.5 text-right">{fmtCurrency(alt.estimated_profit)}</td>
                            <td className="py-1.5 px-2.5 text-right">{alt.post_discount_margin_pct}%</td>
                            <td className="py-1.5 px-2.5 text-right">
                              <Badge label={alt.feasible ? 'Pass' : 'Blocked'} tone={alt.feasible ? 'emerald' : 'rose'} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
                  <button
                    onClick={() => onSimulateRec(selected)}
                    className="px-3.5 py-2 text-xs font-semibold border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Open in Scenario Simulator
                  </button>
                  <button
                    disabled={selected.constraint_status === 'BLOCKED_BY_GUARDRAIL'}
                    onClick={() => onSendToCampaign(selected)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-40 cursor-pointer"
                  >
                    Create Campaign from Offer <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </Card>
            ) : (
              <Card className="p-10 text-center text-sm text-slate-500">Select a recommendation to inspect AI reasoning.</Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
