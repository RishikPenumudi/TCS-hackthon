import React, { useEffect, useState } from 'react';
import { Database, Download, RefreshCw, Save, Settings, Upload } from 'lucide-react';
import { api } from '../services/api';
import { Badge, Card, ErrorBanner, InfoBanner, LoadingState, fmtNum } from '../components/ui';
import type { AISettings } from '../types';

export const DataSettingsPage: React.FC<{
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}> = ({ onToast }) => {
  const [qualityData, setQualityData] = useState<any>(null);
  const [settings, setSettings] = useState<AISettings | null>(null);
  const [uploadRes, setUploadRes] = useState<any>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [qRes, sRes] = await Promise.all([api.getDataQuality(), api.getSettings()]);
      setQualityData(qRes);
      setSettings(sRes);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await api.uploadCSV(file);
      setUploadRes(res);
      onToast(`Uploaded ${res.inserted_rows} rows & auto-refreshed AI models!`, 'success');
      await load();
    } catch (err: any) {
      onToast(err.message || 'CSV upload failed', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      await api.updateSettings(settings);
      onToast('Guardrails & scoring weights saved. AI recommendations refreshed!', 'success');
      await load();
    } catch (err: any) {
      onToast(err.message || 'Failed to update settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (loading || !qualityData || !settings) return <LoadingState message="Loading data quality & AI configuration..." />;

  const q = qualityData.quality;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Data Management & AI Guardrail Settings</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Upload transaction CSVs, inspect preprocessing & real-vs-synthetic provenance, and tune business guardrails & scoring weights.
        </p>
      </div>

      <InfoBanner title="Real vs Synthetic Data Separation" body={q.source_note || 'UCI Online Retail transactions separated from simulated operational data.'} tone="indigo" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Dataset Upload & Quality */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">Dataset Ingestion & Quality Audit</h2>
            </div>
            <a
              href="/api/data/sample"
              download="sample_retail_transactions.csv"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              <Download className="w-3.5 h-3.5" /> Sample CSV
            </a>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block">Raw UCI Rows Scanned</span>
              <span className="text-base font-bold">{fmtNum(q.raw_rows)}</span>
            </div>
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
              <span className="text-emerald-700 block">Real UCI Transactions</span>
              <span className="text-base font-bold text-emerald-900">{fmtNum(q.real_tx_count)}</span>
            </div>
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
              <span className="text-amber-700 block">Simulated Transactions</span>
              <span className="text-base font-bold text-amber-900">{fmtNum(q.synthetic_tx_count)}</span>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block">Real UCI Customers</span>
              <span className="text-base font-bold">{fmtNum(q.real_customer_count)}</span>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block">Removed (Cancelled/Missing)</span>
              <span className="text-base font-bold text-rose-600">
                {fmtNum((q.removed_cancelled || 0) + (q.removed_missing_customer || 0) + (q.duplicates_removed || 0))}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block">Catalog SKUs</span>
              <span className="text-base font-bold">{fmtNum(q.product_count)}</span>
            </div>
          </div>

          <div className="border-2 border-dashed border-slate-300 rounded-xl p-5 text-center bg-slate-50/70">
            <Upload className="w-6 h-6 text-indigo-600 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-800">Upload Transaction CSV (max 5MB)</p>
            <p className="text-[11px] text-slate-500 mt-0.5 mb-3">
              Required columns: InvoiceNo, StockCode, Description, Quantity, UnitPrice
            </p>
            <label className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700 cursor-pointer">
              {uploading ? 'Validating & Refreshing AI...' : 'Choose CSV File'}
              <input type="file" accept=".csv" onChange={handleUpload} disabled={uploading} className="hidden" />
            </label>
          </div>

          {uploadRes && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs space-y-1">
              <p className="font-bold text-emerald-900">
                Ingested {uploadRes.filename}: {uploadRes.inserted_rows} valid rows ({uploadRes.duplicates_removed} duplicates removed)
              </p>
              <p className="text-emerald-800">
                Continuous AI Triggered: Regenerated {uploadRes.ai_refresh.recommendations_generated} recommendations.
              </p>
            </div>
          )}
        </Card>

        {/* Configurable AI Settings & Business Guardrails */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">Business Guardrails & Scoring Weights</h2>
            </div>
            <Badge label="Auto-normalizes to 100%" tone="indigo" />
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Min Margin (%)</label>
              <input
                type="number"
                value={settings.min_margin_pct}
                onChange={(e) => setSettings({ ...settings, min_margin_pct: Number(e.target.value) })}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Max Discount (%)</label>
              <input
                type="number"
                value={settings.max_discount_pct}
                onChange={(e) => setSettings({ ...settings, max_discount_pct: Number(e.target.value) })}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Safety Cover (Days)</label>
              <input
                type="number"
                value={settings.safety_stock_days}
                onChange={(e) => setSettings({ ...settings, safety_stock_days: Number(e.target.value) })}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
            {[
              ['weight_affinity', 'Affinity Weight'],
              ['weight_demand', 'Demand Potential Weight'],
              ['weight_inventory', 'Inventory Feasibility Weight'],
              ['weight_profitability', 'Profitability Weight'],
              ['weight_segment', 'Segment Relevance Weight'],
              ['weight_seasonal', 'Seasonal Fit Weight'],
            ].map(([key, label]) => (
              <div key={key}>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-700 font-medium">{label}</span>
                  <span className="font-mono font-semibold">{Math.round(((settings as any)[key] || 0) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.5}
                  step={0.05}
                  value={(settings as any)[key]}
                  onChange={(e) => setSettings({ ...settings, [key]: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </div>
            ))}
          </div>

          <button
            onClick={handleSaveSettings}
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-indigo-600 text-white text-xs font-semibold rounded-lg hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Saving & Recomputing AI...' : 'Save Guardrails & Recompute AI Recommendations'}
          </button>
        </Card>
      </div>

      {/* Model Execution Audit Log */}
      <Card className="p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Continuous AI Refresh Audit Log</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-2 font-medium">Run ID</th>
                <th className="py-2 font-medium">Trigger Source</th>
                <th className="py-2 font-medium text-right">K-Means Inertia</th>
                <th className="py-2 font-medium text-right">Avg Forecast MAPE</th>
                <th className="py-2 font-medium text-right">Affinity Rules</th>
                <th className="py-2 font-medium text-right">Recommendations (Blocked)</th>
                <th className="py-2 font-medium text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {qualityData.model_runs.map((r: any) => (
                <tr key={r.run_id}>
                  <td className="py-2 font-mono">#{r.run_id}</td>
                  <td className="py-2"><Badge label={r.trigger_source} tone="indigo" /></td>
                  <td className="py-2 text-right font-mono">{r.segmentation_inertia}</td>
                  <td className="py-2 text-right">{r.forecast_avg_mape}%</td>
                  <td className="py-2 text-right">{r.affinity_rules_count}</td>
                  <td className="py-2 text-right">{r.recommendations_count} ({r.blocked_count} blocked)</td>
                  <td className="py-2 text-right text-slate-500">{new Date(r.ran_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
};
