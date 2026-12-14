import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, Sliders } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../services/api';
import { Card, ErrorBanner, InfoBanner, LoadingState, fmtCurrency, fmtCurrencyPrecise, fmtInrAxis } from '../components/ui';

export const SimulatorPage: React.FC<{ initialContext?: any }> = ({ initialContext }) => {
  const [products, setProducts] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [productId, setProductId] = useState('SKU-DEMO-RISE');
  const [locationId, setLocationId] = useState('LOC-KA-BLR');
  const [targetSegment, setTargetSegment] = useState('Champions');
  const [durationDays, setDurationDays] = useState(14);
  const [simResult, setSimResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api.getProducts({ page: 1, page_size: 50 }), api.getInventory({ page: 1, page_size: 5 })])
      .then(([pRes, iRes]) => {
        setProducts(pRes.items);
        setLocations(iRes.locations);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (initialContext) {
      setProductId(initialContext.product_id);
      setLocationId(initialContext.location_id);
      setTargetSegment(initialContext.target_segment);
    }
  }, [initialContext]);

  const runSim = async (pid = productId, lid = locationId, seg = targetSegment, dur = durationDays) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.simulateScenarios({
        product_id: pid,
        location_id: lid,
        target_segment: seg,
        duration_days: dur,
        discounts: [0, 5, 10, 15, 20, 25],
      });
      setSimResult(res);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runSim();
  }, [productId, locationId, targetSegment, durationDays]);

  if (error) return <ErrorBanner message={error} onRetry={() => runSim()} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Promotion Scenario Simulator</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Compare discount tiers side-by-side across modeled revenue, gross profit, margin floor, and stockout risk.
        </p>
      </div>

      <InfoBanner
        title="Modeled Elasticity Disclosure"
        body="Sales uplift across discount tiers uses modeled price-elasticity curves combined with segment sensitivity. Deterministic business guardrails (minimum margin, max discount, safety stock) block infeasible scenarios."
        tone="indigo"
      />

      {/* Controls */}
      <Card className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Product</label>
          <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white">
            {products.map((p) => (
              <option key={p.product_id} value={p.product_id}>{p.name} (Margin {p.margin_pct}%)</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Location Hub</label>
          <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white">
            {locations.map((l) => (
              <option key={l.location_id} value={l.location_id}>{l.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Target Customer Segment</label>
          <select value={targetSegment} onChange={(e) => setTargetSegment(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white">
            {['Champions', 'High Value', 'Loyal Customers', 'Potential Loyalists', 'Price Sensitive', 'At Risk'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Campaign Duration (Days)</label>
          <select value={durationDays} onChange={(e) => setDurationDays(Number(e.target.value))} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white">
            {[7, 14, 21, 30].map((d) => (
              <option key={d} value={d}>{d} Days</option>
            ))}
          </select>
        </div>
      </Card>

      {loading || !simResult ? (
        <LoadingState message="Simulating discount elasticity scenarios..." />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs text-slate-500">Base Price / Unit Cost</p>
              <p className="text-lg font-bold text-slate-900 mt-1">
                {fmtCurrencyPrecise(simResult.unit_price)} / {fmtCurrencyPrecise(simResult.unit_cost)}
              </p>
              <p className="text-[11px] text-slate-500">Base Margin: {simResult.base_margin_pct}%</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Available Stock at Hub</p>
              <p className="text-lg font-bold text-slate-900 mt-1">{simResult.available_stock} units</p>
              <p className="text-[11px] text-slate-500">Coverage: {simResult.stock_coverage_days} days</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Active Guardrails</p>
              <p className="text-sm font-bold text-slate-900 mt-1">
                Min Margin {simResult.guardrails.min_margin_pct}% · Max Disc {simResult.guardrails.max_discount_pct}%
              </p>
              <p className="text-[11px] text-slate-500">Safety cover: {simResult.guardrails.safety_stock_days}d</p>
            </Card>
            <Card className="p-4 border-indigo-200 bg-indigo-50/50">
              <p className="text-xs text-indigo-700 font-semibold">Commercially Optimal Offer</p>
              <p className="text-xl font-bold text-indigo-900 mt-1">
                {simResult.recommended_optimal_discount !== null
                  ? `${simResult.recommended_optimal_discount}% Discount`
                  : 'No Feasible Promo'}
              </p>
              <p className="text-[11px] text-indigo-700">Maximizes profit within guardrails</p>
            </Card>
          </div>

          <Card className="p-5">
            <div className="flex items-center gap-2 mb-4">
              <Sliders className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">Revenue vs Gross Profit Across Discount Scenarios</h2>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={simResult.scenarios}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="discount_pct" tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={fmtInrAxis} />
                  <Tooltip formatter={(v: any) => fmtCurrency(Number(v))} />
                  <Legend />
                  <Bar dataKey="estimated_revenue" name="Modeled Revenue (INR)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="estimated_profit" name="Modeled Gross Profit (INR)" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Scenario Comparison Matrix</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2 font-medium">Discount</th>
                    <th className="py-2 font-medium text-right">Eff. Price</th>
                    <th className="py-2 font-medium text-right">Est. Units</th>
                    <th className="py-2 font-medium text-right">Modeled Revenue</th>
                    <th className="py-2 font-medium text-right">Modeled Profit</th>
                    <th className="py-2 font-medium text-right">Post Margin</th>
                    <th className="py-2 font-medium text-right">Stock Depletion</th>
                    <th className="py-2 font-medium text-right">Feasibility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {simResult.scenarios.map((s: any) => {
                    const isBest = s.discount_pct === simResult.recommended_optimal_discount;
                    return (
                      <tr key={s.discount_pct} className={isBest ? 'bg-emerald-50/70 font-semibold' : 'hover:bg-slate-50'}>
                        <td className="py-2.5">
                          <span className="font-bold">{s.discount_pct}%</span>
                          {isBest && <span className="ml-2 text-[10px] px-1.5 py-0.5 bg-emerald-600 text-white rounded">Optimal</span>}
                        </td>
                        <td className="py-2.5 text-right font-mono">{fmtCurrencyPrecise(s.effective_price)}</td>
                        <td className="py-2.5 text-right">{s.expected_units} u</td>
                        <td className="py-2.5 text-right">{fmtCurrency(s.estimated_revenue)}</td>
                        <td className="py-2.5 text-right text-emerald-700">{fmtCurrency(s.estimated_profit)}</td>
                        <td className="py-2.5 text-right">{s.post_discount_margin_pct}%</td>
                        <td className="py-2.5 text-right">{s.inventory_consumption_pct}% ({s.stockout_risk})</td>
                        <td className="py-2.5 text-right">
                          {s.feasible ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-3.5 h-3.5" /> Pass</span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-600" title={s.violations.join(' ')}>
                              <ShieldAlert className="w-3.5 h-3.5" /> Blocked
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
};
