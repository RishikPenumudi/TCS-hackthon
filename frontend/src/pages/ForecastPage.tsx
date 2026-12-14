import React, { useEffect, useState } from 'react';
import { Calendar, Plus, TrendingUp } from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import { Badge, Card, ErrorBanner, InfoBanner, LoadingState, fmtNum } from '../components/ui';

export const ForecastPage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [festivals, setFestivals] = useState<any[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add Festival Calendar Entry
  const [showAddFest, setShowAddFest] = useState(false);
  const [festName, setFestName] = useState('');
  const [festStart, setFestStart] = useState('2027-01-13');
  const [festEnd, setFestEnd] = useState('2027-01-17');
  const [festStates, setFestStates] = useState('Andhra Pradesh, Telangana, Tamil Nadu');
  const [festCats, setFestCats] = useState('Fashion & Apparel, South Indian Food & Regional');
  const [festBoost, setFestBoost] = useState(35);

  const load = async (pid?: string) => {
    setLoading(true);
    setError('');
    try {
      const [res, fRes] = await Promise.all([api.getForecast(pid), api.getFestivals()]);
      setData(res);
      setFestivals(fRes.items || []);
      if (res.selected_product && !pid) {
        setSelectedProduct(res.selected_product.product_id);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAddFestival = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!festName.trim()) return;
    await api.createFestival({
      name: festName.trim(),
      season_type: 'Festival',
      start_date: festStart,
      end_date: festEnd,
      target_states: festStates,
      key_categories: festCats,
      demand_boost_pct: Number(festBoost),
      notes: 'Custom configured seasonal campaign window.',
      is_active: true,
    });
    setFestName('');
    setShowAddFest(false);
    const fRes = await api.getFestivals();
    setFestivals(fRes.items || []);
  };

  if (error) return <ErrorBanner message={error} onRetry={() => load(selectedProduct)} />;
  if (loading || !data) return <LoadingState message="Loading Indian retail demand forecasts..." />;

  const sel = data.selected_product;
  const gap = data.inventory_gap;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Demand Forecasting & Indian Festival Seasonality</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Weekly historical demand paired with 6-week modeled forecasts, confidence intervals, and configurable Indian festival calendar windows.
          </p>
        </div>
        <select
          value={selectedProduct}
          onChange={(e) => {
            setSelectedProduct(e.target.value);
            load(e.target.value);
          }}
          className="text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white font-medium max-w-xs"
        >
          {data.products.map((p: any) => (
            <option key={p.product_id} value={p.product_id}>
              {p.name} ({p.demand_trend})
            </option>
          ))}
        </select>
      </div>

      <InfoBanner
        title="Model Transparency"
        body={`${data.methodology}. Walk-forward holdout MAPE is measured honestly on the last 3 observed weeks before extrapolating 6 weeks forward.`}
        tone="indigo"
      />

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Selected Product</p>
          <p className="text-sm font-bold text-slate-900 mt-1 truncate">{sel?.name}</p>
          <Badge label={sel?.demand_trend || 'Stable'} tone={sel?.demand_trend === 'Rising' ? 'emerald' : 'slate'} />
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Holdout Forecast Error (MAPE)</p>
          <p className="text-2xl font-bold text-indigo-700 mt-1">{sel?.mape_pct ?? '—'}%</p>
          <p className="text-[11px] text-slate-400">Genuine out-of-sample error</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">6-Week Forecasted Demand</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{fmtNum(gap.projected_6w_demand)} u</p>
          <p className="text-[11px] text-slate-400">Across South Indian hubs</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-slate-500">Network Stock vs Demand Gap</p>
          <p className={`text-2xl font-bold mt-1 ${gap.projected_shortfall > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
            {gap.projected_shortfall > 0 ? `-${fmtNum(gap.projected_shortfall)} u` : 'Covered'}
          </p>
          <p className="text-[11px] text-slate-400">Current network stock: {fmtNum(gap.total_network_stock)} u</p>
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">Historical vs 6-Week Forecasted Demand (Units / Week)</h2>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-slate-800 inline-block" /> Actual</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block" /> Modeled Forecast</span>
          </div>
        </div>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data.series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="week_start" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area type="monotone" dataKey="upper_bound" name="Upper 90% CI" stroke="none" fill="#e0e7ff" fillOpacity={0.5} />
              <Line type="monotone" dataKey="actual_units" name="Actual Units" stroke="#0f172a" strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} />
              <Line type="monotone" dataKey="forecast_units" name="Forecast Units" stroke="#4f46e5" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 2.5 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Category-Level Historical vs 6-Week Forecast Volume</h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.category_forecast}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="category" tick={{ fontSize: 10 }} angle={-12} textAnchor="end" height={55} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="historical_units" name="Historical Window Units" fill="#94a3b8" radius={[4, 4, 0, 0]} />
              <Bar dataKey="forecasted_6w_units" name="Next 6W Forecast Units" fill="#4f46e5" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      {/* Configurable Indian Festival & Seasonal Calendar */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">Indian Festival & Seasonal Campaign Calendar</h2>
          </div>
          <button
            onClick={() => setShowAddFest(!showAddFest)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Campaign Period
          </button>
        </div>

        {showAddFest && (
          <form onSubmit={handleAddFestival} className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <input value={festName} onChange={(e) => setFestName(e.target.value)} placeholder="Festival / Season Name" required className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white" />
            <input type="date" value={festStart} onChange={(e) => setFestStart(e.target.value)} required className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white" />
            <input type="date" value={festEnd} onChange={(e) => setFestEnd(e.target.value)} required className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white" />
            <input value={festStates} onChange={(e) => setFestStates(e.target.value)} placeholder="Target States" className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white" />
            <input value={festCats} onChange={(e) => setFestCats(e.target.value)} placeholder="Key Categories" className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white" />
            <div className="flex gap-2">
              <input type="number" value={festBoost} onChange={(e) => setFestBoost(Number(e.target.value))} placeholder="Boost %" className="w-24 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white" />
              <button type="submit" className="flex-1 bg-emerald-600 text-white font-semibold rounded-lg px-3 py-1.5 cursor-pointer">Save</button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-2 font-medium">Festival / Season</th>
                <th className="py-2 font-medium">Type</th>
                <th className="py-2 font-medium">Dates</th>
                <th className="py-2 font-medium">Focus States</th>
                <th className="py-2 font-medium">Key Categories</th>
                <th className="py-2 font-medium text-right">Est. Demand Lift</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {festivals.map((f) => (
                <tr key={f.festival_id} className="hover:bg-slate-50">
                  <td className="py-2.5 font-semibold text-slate-900">{f.name}</td>
                  <td className="py-2.5"><Badge label={f.season_type} tone={f.season_type === 'Festival' ? 'indigo' : 'amber'} /></td>
                  <td className="py-2.5 font-mono text-[11px]">{f.start_date} → {f.end_date}</td>
                  <td className="py-2.5 text-slate-600 max-w-[180px] truncate">{f.target_states}</td>
                  <td className="py-2.5 text-slate-600 max-w-[200px] truncate">{f.key_categories}</td>
                  <td className="py-2.5 text-right font-semibold text-emerald-700">+{f.demand_boost_pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
