import React, { useEffect, useState } from 'react';
import { Search, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../services/api';
import { Badge, Card, ErrorBanner, LoadingState, ProvenanceTag, fmtCurrency, fmtCurrencyPrecise, fmtInrAxis, fmtNum } from '../components/ui';

export const CustomersPage: React.FC = () => {
  const [segData, setSegData] = useState<any>(null);
  const [customers, setCustomers] = useState<any[]>([]);
  const [states, setStates] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedSegment, setSelectedSegment] = useState('All');
  const [selectedState, setSelectedState] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getSegments()
      .then(setSegData)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .getCustomers({ segment: selectedSegment, state: selectedState, search, page, page_size: 20 })
      .then((res) => {
        setCustomers(res.items);
        if (res.states) setStates(res.states);
        setTotal(res.total);
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message);
        setLoading(false);
      });
  }, [selectedSegment, selectedState, search, page]);

  if (error) return <ErrorBanner message={error} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Customer Intelligence & RFM Segmentation</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Anonymized South Indian shopper profiles clustered via K-Means++ on Recency, Frequency, Monetary Value (INR), and Discount Sensitivity.
          </p>
        </div>
        {segData && (
          <div className="flex items-center gap-2 text-xs bg-white border border-slate-200 px-3 py-1.5 rounded-lg">
            <Users className="w-4 h-4 text-indigo-600" />
            <span>K-Means Inertia: <b>{segData.inertia}</b></span>
          </div>
        )}
      </div>

      {segData && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {segData.segments.map((s: any) => {
              const active = selectedSegment === s.segment;
              return (
                <button
                  key={s.segment}
                  onClick={() => {
                    setSelectedSegment(active ? 'All' : s.segment);
                    setPage(1);
                  }}
                  className={`text-left p-4 rounded-xl border transition cursor-pointer ${
                    active
                      ? 'bg-indigo-50 border-indigo-400 ring-2 ring-indigo-200'
                      : 'bg-white border-slate-200 hover:border-indigo-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900">{s.segment}</span>
                    <Badge label={`${fmtNum(s.customer_count)}`} tone={active ? 'indigo' : 'slate'} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1.5 line-clamp-2">{s.description}</p>
                  <div className="grid grid-cols-3 gap-1 mt-3 pt-2.5 border-t border-slate-100 text-[11px]">
                    <div>
                      <span className="text-slate-400 block">Avg Recency</span>
                      <span className="font-semibold text-slate-700">{s.avg_recency_days}d</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Avg Freq</span>
                      <span className="font-semibold text-slate-700">{s.avg_frequency}x</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Avg CLV</span>
                      <span className="font-semibold text-emerald-700">{fmtCurrency(s.avg_clv)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900 mb-3">Segment Revenue Contribution (INR)</h2>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={segData.segments}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="segment" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={fmtInrAxis} />
                  <Tooltip formatter={(v: any) => fmtCurrency(Number(v))} />
                  <Bar dataKey="total_segment_revenue" name="Total Revenue (INR)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Anonymized Customer Profiles</h2>
            <Badge label={`${fmtNum(total)} matching`} tone="indigo" />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ID, city, category..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <select
              value={selectedState}
              onChange={(e) => {
                setSelectedState(e.target.value);
                setPage(1);
              }}
              className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
            >
              <option value="All">All States</option>
              {(states.length ? states : ['Andhra Pradesh', 'Telangana', 'Karnataka', 'Tamil Nadu', 'Kerala']).map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
            <select
              value={selectedSegment}
              onChange={(e) => {
                setSelectedSegment(e.target.value);
                setPage(1);
              }}
              className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
            >
              <option value="All">All Segments</option>
              {segData?.segments.map((s: any) => (
                <option key={s.segment} value={s.segment}>{s.segment}</option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <LoadingState message="Loading customer records..." />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2.5 font-medium">Anonymized ID</th>
                    <th className="py-2.5 font-medium">Segment</th>
                    <th className="py-2.5 font-medium">City / State</th>
                    <th className="py-2.5 font-medium">Age / Channel</th>
                    <th className="py-2.5 font-medium">Preferred Category</th>
                    <th className="py-2.5 font-medium text-right">Recency</th>
                    <th className="py-2.5 font-medium text-right">Freq</th>
                    <th className="py-2.5 font-medium text-right">Monetary</th>
                    <th className="py-2.5 font-medium text-right">Est. CLV</th>
                    <th className="py-2.5 font-medium text-right">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {customers.map((c) => (
                    <tr key={c.customer_id} className="hover:bg-slate-50">
                      <td className="py-2.5 font-mono font-semibold text-slate-800">{c.anon_label}</td>
                      <td className="py-2.5">
                        <Badge label={c.segment} tone={c.segment === 'Champions' || c.segment === 'High Value' ? 'emerald' : c.segment === 'At Risk' ? 'rose' : 'indigo'} />
                      </td>
                      <td className="py-2.5 text-slate-700">
                        <div>{c.city || c.country}</div>
                        <div className="text-[10px] text-slate-400">{c.state || ''}</div>
                      </td>
                      <td className="py-2.5 text-slate-600">
                        <div>{c.age_group || '25-34'}</div>
                        <div className="text-[10px] text-slate-400">{c.preferred_channel || 'Omnichannel'}</div>
                      </td>
                      <td className="py-2.5 text-slate-700">{c.preferred_category}</td>
                      <td className="py-2.5 text-right">{c.recency_days}d</td>
                      <td className="py-2.5 text-right">{c.frequency}</td>
                      <td className="py-2.5 text-right font-semibold">{fmtCurrencyPrecise(c.monetary_value)}</td>
                      <td className="py-2.5 text-right text-emerald-700 font-medium">{fmtCurrencyPrecise(c.clv_estimate)}</td>
                      <td className="py-2.5 text-right">
                        <ProvenanceTag source={c.data_source} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
              <span>Page {page} of {Math.max(1, Math.ceil(total / 20))}</span>
              <div className="flex gap-2">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 border border-slate-200 rounded-md disabled:opacity-40 cursor-pointer">Previous</button>
                <button disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 border border-slate-200 rounded-md disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
};
