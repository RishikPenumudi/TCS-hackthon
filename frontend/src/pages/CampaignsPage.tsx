import React, { useEffect, useState } from 'react';
import { Check, Megaphone, Play, Plus, Send, X } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Card, ErrorBanner, InfoBanner, LoadingState, fmtCurrency, fmtCurrencyPrecise } from '../components/ui';
import type { CampaignItem, StakeholderRole } from '../types';

export const CampaignsPage: React.FC<{
  role: StakeholderRole;
  prefill?: any;
  onClearPrefill: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({ role, prefill, onClearPrefill, onToast }) => {
  const [campaigns, setCampaigns] = useState<CampaignItem[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form state
  const [name, setName] = useState('');
  const [productId, setProductId] = useState('SKU-DEMO-RISE');
  const [targetSegment, setTargetSegment] = useState('Champions');
  const [locationId, setLocationId] = useState('LOC-KA-BLR');
  const [discountPct, setDiscountPct] = useState(10);
  const [campaignType, setCampaignType] = useState('Targeted Segment Promo');
  const [startDate, setStartDate] = useState('2026-12-16');
  const [endDate, setEndDate] = useState('2026-12-30');
  const [preview, setPreview] = useState<any>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (prefill) {
      setName(`${prefill.product_name.slice(0, 28)} — ${prefill.target_segment} Promo`);
      setProductId(prefill.product_id);
      setTargetSegment(prefill.target_segment);
      setLocationId(prefill.location_id);
      setDiscountPct(prefill.recommended_discount || 10);
      setCampaignType(prefill.campaign_type || 'Targeted Segment Promo');
      onClearPrefill();
    }
  }, [prefill]);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, pRes, iRes] = await Promise.all([
        api.getCampaigns(statusFilter),
        api.getProducts({ page: 1, page_size: 40 }),
        api.getInventory({ page: 1, page_size: 5 }),
      ]);
      setCampaigns(cRes.items);
      setProducts(pRes.items);
      setLocations(iRes.locations);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [statusFilter]);

  useEffect(() => {
    if (!productId || !locationId) return;
    api
      .simulateScenarios({
        product_id: productId,
        location_id: locationId,
        target_segment: targetSegment,
        duration_days: 14,
        discounts: [Number(discountPct)],
      })
      .then((res) => setPreview(res.scenarios[0]))
      .catch(() => setPreview(null));
  }, [productId, locationId, targetSegment, discountPct]);

  const handleCreate = async (submitForApproval: boolean) => {
    if (!name.trim()) {
      onToast('Please enter a campaign name.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api.createCampaign({
        name: name.trim(),
        product_id: productId,
        target_segment: targetSegment,
        location_id: locationId,
        discount_pct: Number(discountPct),
        campaign_type: campaignType,
        start_date: startDate,
        end_date: endDate,
        created_by_role: role,
        submit_for_approval: submitForApproval,
      });
      onToast(submitForApproval ? 'Campaign submitted for approval!' : 'Campaign saved as Draft.', 'success');
      setName('');
      await loadAll();
    } catch (e: any) {
      onToast(e.message || 'Failed to create campaign', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransition = async (id: number, newStatus: string) => {
    try {
      await api.updateCampaignStatus(id, {
        new_status: newStatus,
        actor_role: role,
        decision_notes: `Transitioned to ${newStatus} by ${role}`,
      });
      onToast(`Campaign #${id} moved to ${newStatus}`, 'success');
      await loadAll();
    } catch (e: any) {
      onToast(e.message, 'error');
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={loadAll} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Campaign Management & Approval Workflow</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Workflow: <b>Draft → Pending Approval → Approved / Rejected → Active → Completed</b>. Human authorization required before launch.
        </p>
      </div>

      <InfoBanner
        title={`Current Active Role: ${role}`}
        body={
          role === 'Retail Business Manager'
            ? 'You are authorized to Approve or Reject campaigns in Pending Approval.'
            : 'You can draft and submit campaigns. Switch role to "Retail Business Manager" in the top bar to Approve or Reject.'
        }
        tone={role === 'Retail Business Manager' ? 'emerald' : 'indigo'}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Create Campaign Form */}
        <Card className="p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-indigo-600" />
            <h2 className="text-sm font-semibold text-slate-900">Plan New Promotion Campaign</h2>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Campaign Name</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Sankranti Vijayawada Grocery Boost"
                className="w-full border border-slate-300 rounded-lg px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Product</label>
              <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white">
                {products.map((p) => (
                  <option key={p.product_id} value={p.product_id}>{p.name} ({fmtCurrencyPrecise(p.unit_price)})</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Target Segment</label>
                <select value={targetSegment} onChange={(e) => setTargetSegment(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white">
                  {['Champions', 'High Value', 'Loyal Customers', 'Potential Loyalists', 'Price Sensitive', 'At Risk', 'Recent Customers', 'Hibernating'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Location Hub</label>
                <select value={locationId} onChange={(e) => setLocationId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2.5 py-2 bg-white">
                  {locations.map((l) => (
                    <option key={l.location_id} value={l.location_id}>{l.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Discount (%)</label>
                <input
                  type="number"
                  min={0}
                  max={40}
                  value={discountPct}
                  onChange={(e) => setDiscountPct(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-lg px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Start Date</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2 py-2" />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">End Date</label>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2 py-2" />
              </div>
            </div>

            {preview && (
              <div className={`p-3 rounded-lg border ${preview.feasible ? 'bg-emerald-50/70 border-emerald-200' : 'bg-rose-50 border-rose-200'}`}>
                <div className="flex items-center justify-between font-semibold mb-1">
                  <span>14-Day Modeled Impact Preview</span>
                  <Badge label={preview.feasible ? 'Guardrails Pass' : 'Guardrail Violation'} tone={preview.feasible ? 'emerald' : 'rose'} />
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div>Units: <b>{preview.expected_units}</b></div>
                  <div>Revenue: <b>{fmtCurrency(preview.estimated_revenue)}</b></div>
                  <div>Profit: <b>{fmtCurrency(preview.estimated_profit)}</b></div>
                </div>
                {!preview.feasible && (
                  <p className="text-[11px] text-rose-800 mt-1">{preview.violations.join(' ')}</p>
                )}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                disabled={submitting}
                onClick={() => handleCreate(false)}
                className="flex-1 py-2 border border-slate-300 rounded-lg font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Save Draft
              </button>
              <button
                disabled={submitting}
                onClick={() => handleCreate(true)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 bg-indigo-600 text-white rounded-lg font-semibold hover:bg-indigo-700 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Submit for Approval
              </button>
            </div>
          </div>
        </Card>

        {/* Campaign List & Approval Queue */}
        <Card className="p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">Campaign Pipeline</h2>
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
            >
              <option value="All">All Statuses</option>
              {['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Active', 'Completed'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <LoadingState message="Loading campaigns..." />
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
              {campaigns.map((c) => {
                const tone =
                  c.status === 'Approved' || c.status === 'Active' || c.status === 'Completed'
                    ? 'emerald'
                    : c.status === 'Pending Approval'
                    ? 'amber'
                    : c.status === 'Rejected'
                    ? 'rose'
                    : 'slate';
                return (
                  <div key={c.campaign_id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{c.name}</p>
                        <p className="text-slate-500 mt-0.5">
                          {c.product_name} · <b>{c.discount_pct}% Off</b> · {c.target_segment} · {c.location_name}
                        </p>
                      </div>
                      <Badge label={c.status} tone={tone} />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-2.5 border-t border-slate-200/70">
                      <div>
                        <span className="text-slate-400 block">Window</span>
                        <span className="font-medium">{c.start_date} → {c.end_date}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Proj. Revenue</span>
                        <span className="font-semibold">{fmtCurrency(c.projected_revenue)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Proj. Profit</span>
                        <span className="font-semibold text-emerald-700">{fmtCurrency(c.projected_profit)}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Actual Revenue</span>
                        <span className="font-semibold">{c.actual_revenue ? fmtCurrency(c.actual_revenue) : 'Pending Launch'}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
                      <span className="text-[11px] text-slate-500">
                        Created by: {c.created_by_role} {c.approved_by_role ? `· Reviewed by: ${c.approved_by_role}` : ''}
                      </span>
                      <div className="flex gap-1.5">
                        {c.status === 'Draft' && (
                          <button onClick={() => handleTransition(c.campaign_id, 'Pending Approval')} className="px-2.5 py-1 bg-indigo-600 text-white rounded font-semibold cursor-pointer">
                            Submit
                          </button>
                        )}
                        {c.status === 'Pending Approval' && (
                          <>
                            <button
                              onClick={() => handleTransition(c.campaign_id, 'Approved')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 text-white rounded font-semibold hover:bg-emerald-700 cursor-pointer"
                            >
                              <Check className="w-3 h-3" /> Approve
                            </button>
                            <button
                              onClick={() => handleTransition(c.campaign_id, 'Rejected')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-600 text-white rounded font-semibold hover:bg-rose-700 cursor-pointer"
                            >
                              <X className="w-3 h-3" /> Reject
                            </button>
                          </>
                        )}
                        {c.status === 'Approved' && (
                          <button
                            onClick={() => handleTransition(c.campaign_id, 'Active')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-600 text-white rounded font-semibold cursor-pointer"
                          >
                            <Play className="w-3 h-3" /> Launch Active
                          </button>
                        )}
                        {c.status === 'Active' && (
                          <button
                            onClick={() => handleTransition(c.campaign_id, 'Completed')}
                            className="px-2.5 py-1 bg-slate-700 text-white rounded font-semibold cursor-pointer"
                          >
                            Mark Completed
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};
