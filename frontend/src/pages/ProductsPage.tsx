import React, { useEffect, useState } from 'react';
import { Link2, Search } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Card, ErrorBanner, LoadingState, ProvenanceTag, fmtCurrency, fmtCurrencyPrecise, fmtNum } from '../components/ui';

export const ProductsPage: React.FC = () => {
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [affinity, setAffinity] = useState<any[]>([]);
  const [category, setCategory] = useState('All');
  const [trend, setTrend] = useState('All');
  const [search, setSearch] = useState('');
  const [selectedProdId, setSelectedProdId] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    api
      .getProducts({ category, trend, search, page, page_size: 18 })
      .then((res) => {
        setProducts(res.items);
        setCategories(res.categories);
        setTotal(res.total);
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message);
        setLoading(false);
      });
  }, [category, trend, search, page]);

  useEffect(() => {
    api
      .getAffinity(selectedProdId)
      .then((res) => setAffinity(res.rules))
      .catch(() => {});
  }, [selectedProdId]);

  if (error) return <ErrorBanner message={error} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Product Intelligence & Market Basket Affinity</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Catalog performance, unit economics, demand trajectory, and Apriori co-occurrence rules mined from historical baskets.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Catalog Table */}
        <Card className="p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Product Catalog</h2>
              <Badge label={`${fmtNum(total)} SKUs`} tone="indigo" />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search SKU or name..."
                  className="pl-7 pr-2.5 py-1 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
                className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white"
              >
                <option value="All">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                value={trend}
                onChange={(e) => {
                  setTrend(e.target.value);
                  setPage(1);
                }}
                className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white"
              >
                <option value="All">All Trends</option>
                <option value="Rising">Rising</option>
                <option value="Stable">Stable</option>
                <option value="Declining">Declining</option>
              </select>
            </div>
          </div>

          {loading ? (
            <LoadingState message="Loading product catalog..." />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-500 border-b border-slate-200">
                      <th className="py-2 font-medium">Product</th>
                      <th className="py-2 font-medium">Category</th>
                      <th className="py-2 font-medium text-right">Price</th>
                      <th className="py-2 font-medium text-right">Margin</th>
                      <th className="py-2 font-medium text-right">Units</th>
                      <th className="py-2 font-medium text-right">Revenue</th>
                      <th className="py-2 font-medium text-right">Trend</th>
                      <th className="py-2 font-medium text-right">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {products.map((p) => (
                      <tr
                        key={p.product_id}
                        onClick={() => setSelectedProdId(selectedProdId === p.product_id ? undefined : p.product_id)}
                        className={`cursor-pointer hover:bg-indigo-50/50 ${selectedProdId === p.product_id ? 'bg-indigo-50' : ''}`}
                      >
                        <td className="py-2 pr-2">
                          <div className="font-medium text-slate-900 max-w-[200px] truncate">{p.name}</div>
                          <div className="text-[10px] font-mono text-slate-400">{p.product_id}</div>
                        </td>
                        <td className="py-2 text-slate-600">{p.category}</td>
                        <td className="py-2 text-right font-mono">{fmtCurrencyPrecise(p.unit_price)}</td>
                        <td className="py-2 text-right">
                          <span className={`font-semibold ${p.margin_pct < 20 ? 'text-amber-600' : 'text-emerald-700'}`}>
                            {p.margin_pct}%
                          </span>
                        </td>
                        <td className="py-2 text-right">{fmtNum(p.total_units_sold)}</td>
                        <td className="py-2 text-right font-semibold">{fmtCurrency(p.total_revenue)}</td>
                        <td className="py-2 text-right">
                          <Badge
                            label={p.demand_trend}
                            tone={p.demand_trend === 'Rising' ? 'emerald' : p.demand_trend === 'Declining' ? 'rose' : 'slate'}
                          />
                        </td>
                        <td className="py-2 text-right">
                          <ProvenanceTag source={p.data_source} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
                <span>Click any row to filter affinity bundles · Page {page}</span>
                <div className="flex gap-2">
                  <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 border border-slate-200 rounded disabled:opacity-40 cursor-pointer">Prev</button>
                  <button disabled={page * 18 >= total} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 border border-slate-200 rounded disabled:opacity-40 cursor-pointer">Next</button>
                </div>
              </div>
            </>
          )}
        </Card>

        {/* Frequently Bought Together / Affinity Rules */}
        <Card className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">Frequently Bought Together</h2>
            </div>
            {selectedProdId && (
              <button onClick={() => setSelectedProdId(undefined)} className="text-[11px] text-indigo-600 font-semibold cursor-pointer">
                Reset Filter
              </button>
            )}
          </div>
          <p className="text-xs text-slate-500 mb-3">
            Association rules (Support, Confidence, Lift) mined from real multi-item invoices.
          </p>
          <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
            {affinity.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">No strong co-occurrence rules for this SKU.</p>
            ) : (
              affinity.map((r) => (
                <div key={r.rule_id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 text-xs">
                  <div className="font-semibold text-slate-800">{r.product_a_name}</div>
                  <div className="text-indigo-600 font-medium my-0.5">+ {r.product_b_name}</div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mt-2">
                    <span>Lift: <b className="text-slate-800">{r.lift}x</b></span>
                    <span>Conf: <b className="text-slate-800">{Math.round(r.confidence * 100)}%</b></span>
                    <span>Co-Orders: <b>{r.co_occurrences}</b></span>
                    <Badge label={`Score ${r.affinity_score}`} tone="indigo" />
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
};
