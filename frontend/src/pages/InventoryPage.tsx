import React, { useEffect, useState } from 'react';
import { AlertTriangle, Boxes, Search } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Card, ErrorBanner, InfoBanner, LoadingState, fmtNum } from '../components/ui';

export const InventoryPage: React.FC = () => {
  const [items, setItems] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [states, setStates] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [risks, setRisks] = useState<any[]>([]);
  const [stateFilter, setStateFilter] = useState('All');
  const [locationId, setLocationId] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [status, setStatus] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getInventoryRisks().then((r) => setRisks(r.stockout_risks)).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .getInventory({
        state: stateFilter,
        location_id: locationId,
        category: categoryFilter,
        status,
        search,
        page,
        page_size: 20,
      })
      .then((res) => {
        setItems(res.items);
        setLocations(res.locations);
        if (res.states) setStates(res.states);
        if (res.categories) setCategories(res.categories);
        setTotal(res.total);
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message);
        setLoading(false);
      });
  }, [stateFilter, locationId, categoryFilter, status, search, page]);

  if (error) return <ErrorBanner message={error} />;

  const visibleLocations = stateFilter === 'All' ? locations : locations.filter((l) => l.state === stateFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">South India Inventory Control Center</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          City & warehouse-level stock availability across 34 South Indian hubs, safety stock thresholds, and replenishment recommendations.
        </p>
      </div>

      <InfoBanner
        title="Simulated City-Level Operational Inventory"
        body="Each warehouse/store hub tracks distinct available stock, reserved units, safety stock, and reorder levels aligned to regional category demand velocity."
        tone="amber"
      />

      {risks.length > 0 && (
        <Card className="p-5">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <h2 className="text-sm font-semibold text-slate-900">Immediate Regional Replenishment Priorities</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {risks.slice(0, 4).map((r) => (
              <div key={r.inventory_id} className="p-3.5 rounded-lg border border-rose-200 bg-rose-50/50 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 truncate">{r.product_name}</span>
                  <Badge label={r.status} tone="rose" />
                </div>
                <p className="text-slate-600 mt-1">{r.location_name}</p>
                <div className="flex justify-between mt-2 pt-2 border-t border-rose-200/60 text-[11px]">
                  <span>Avail: <b>{r.available_stock}u</b> ({r.stock_coverage_days}d)</span>
                  <span className="text-rose-700 font-semibold">Order +{r.recommended_replenish_units}u</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Boxes className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">City & Hub Stock Ledger</h2>
            <Badge label={`${fmtNum(total)} records`} tone="indigo" />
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
                placeholder="Search SKU or city..."
                className="pl-7 pr-2.5 py-1 text-xs border border-slate-200 rounded-lg"
              />
            </div>
            <select
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setLocationId('All');
                setPage(1);
              }}
              className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white"
            >
              <option value="All">All States</option>
              {states.map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
            <select
              value={locationId}
              onChange={(e) => {
                setLocationId(e.target.value);
                setPage(1);
              }}
              className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white max-w-[200px]"
            >
              <option value="All">All Cities / Hubs</option>
              {visibleLocations.map((l) => (
                <option key={l.location_id} value={l.location_id}>{l.city ? `${l.city} — ${l.hub_type}` : l.name}</option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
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
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white"
            >
              <option value="All">All Statuses</option>
              <option value="Out of Stock">Out of Stock</option>
              <option value="Critical">Critical</option>
              <option value="Low Stock">Low Stock</option>
              <option value="Healthy">Healthy</option>
              <option value="Overstock">Overstock</option>
            </select>
          </div>
        </div>

        {loading ? (
          <LoadingState message="Loading city-level inventory..." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2 font-medium">Product</th>
                    <th className="py-2 font-medium">City / Hub</th>
                    <th className="py-2 font-medium text-right">Available</th>
                    <th className="py-2 font-medium text-right">Reserved</th>
                    <th className="py-2 font-medium text-right">Safety Stock</th>
                    <th className="py-2 font-medium text-right">Reorder Pt</th>
                    <th className="py-2 font-medium text-right">Daily Demand</th>
                    <th className="py-2 font-medium text-right">Coverage</th>
                    <th className="py-2 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((row) => (
                    <tr key={row.inventory_id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-2">
                        <div className="font-medium text-slate-900 max-w-[200px] truncate">{row.product_name}</div>
                        <div className="text-[10px] text-slate-400">{row.category} · {row.product_id}</div>
                      </td>
                      <td className="py-2.5 text-slate-700">
                        <div>{row.location_name}</div>
                        <div className="text-[10px] text-slate-400">{row.state || row.region}</div>
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold">{row.available_stock}</td>
                      <td className="py-2.5 text-right font-mono text-slate-500">{row.reserved_stock}</td>
                      <td className="py-2.5 text-right font-mono">{row.safety_stock}</td>
                      <td className="py-2.5 text-right font-mono">{row.reorder_point}</td>
                      <td className="py-2.5 text-right">{row.avg_daily_demand}/d</td>
                      <td className="py-2.5 text-right font-semibold">{row.stock_coverage_days}d</td>
                      <td className="py-2.5 text-right">
                        <Badge
                          label={row.status}
                          tone={
                            row.status === 'Healthy'
                              ? 'emerald'
                              : row.status === 'Overstock'
                              ? 'indigo'
                              : row.status === 'Low Stock'
                              ? 'amber'
                              : 'rose'
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
              <span>Page {page} of {Math.max(1, Math.ceil(total / 20))}</span>
              <div className="flex gap-2">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 border border-slate-200 rounded disabled:opacity-40 cursor-pointer">Prev</button>
                <button disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 border border-slate-200 rounded disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
};
