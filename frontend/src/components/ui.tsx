import React from 'react';
import { AlertCircle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrPreciseFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const indianNumFormatter = new Intl.NumberFormat('en-IN');

export const fmtCurrency = (val: number | null | undefined) => {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return inrWholeFormatter.format(val);
};

export const fmtCurrencyPrecise = (val: number | null | undefined) => {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return inrPreciseFormatter.format(val);
};

export const fmtInrAxis = (val: number) => {
  if (Math.abs(val) >= 10000000) return `₹${(val / 10000000).toFixed(1)}Cr`;
  if (Math.abs(val) >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (Math.abs(val) >= 1000) return `₹${Math.round(val / 1000)}k`;
  return `₹${Math.round(val)}`;
};

export const fmtNum = (val: number | null | undefined) => {
  if (val === null || val === undefined || Number.isNaN(val)) return '—';
  return indianNumFormatter.format(Math.round(val));
};

export const Card: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`bg-white border border-slate-200/90 rounded-xl shadow-xs ${className}`}>{children}</div>
);

export const KpiCard: React.FC<{
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ReactNode;
  accent?: 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';
}> = ({ title, value, subtitle, icon, accent = 'indigo' }) => {
  const accentMap = {
    indigo: 'bg-indigo-50 text-indigo-600 border-indigo-100',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    amber: 'bg-amber-50 text-amber-600 border-amber-100',
    rose: 'bg-rose-50 text-rose-600 border-rose-100',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <Card className="p-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{title}</p>
        <p className="text-2xl font-bold text-slate-900 mt-1 truncate">{value}</p>
        {subtitle && <p className="text-xs text-slate-500 mt-1 truncate">{subtitle}</p>}
      </div>
      <div className={`p-2.5 rounded-lg border shrink-0 ${accentMap[accent]}`}>{icon}</div>
    </Card>
  );
};

export const Badge: React.FC<{
  label: string;
  tone?: 'emerald' | 'amber' | 'rose' | 'indigo' | 'slate' | 'purple';
}> = ({ label, tone = 'slate' }) => {
  const tones = {
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    rose: 'bg-rose-50 text-rose-700 border-rose-200',
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    purple: 'bg-purple-50 text-purple-700 border-purple-200',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full border ${tones[tone]}`}>
      {label}
    </span>
  );
};

export const ProvenanceTag: React.FC<{ source: string }> = ({ source }) => {
  if (source === 'real_uci' || source === 'real_uci_mined' || source === 'real_historical_plus_fit') {
    return <Badge label="Real Historical" tone="emerald" />;
  }
  if (source === 'ai_modeled' || source === 'modeled_forecast') {
    return <Badge label="AI Modeled" tone="indigo" />;
  }
  if (source === 'uploaded_csv') {
    return <Badge label="Uploaded CSV" tone="purple" />;
  }
  if (source === 'synthetic_india_sim' || source === 'synthetic_india_mined') {
    return <Badge label="Simulated India Data" tone="amber" />;
  }
  return <Badge label="Simulated Ops Data" tone="amber" />;
};

export const LoadingState: React.FC<{ message?: string }> = ({ message = 'Loading intelligence data...' }) => (
  <div className="flex flex-col items-center justify-center py-20 text-slate-500">
    <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mb-3" />
    <p className="text-sm font-medium">{message}</p>
  </div>
);

export const ErrorBanner: React.FC<{ message: string; onRetry?: () => void }> = ({ message, onRetry }) => (
  <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center justify-between gap-4 text-rose-800">
    <div className="flex items-center gap-2.5 text-sm">
      <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
      <span>{message}</span>
    </div>
    {onRetry && (
      <button
        onClick={onRetry}
        className="px-3 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 cursor-pointer"
      >
        Retry
      </button>
    )}
  </div>
);

export const InfoBanner: React.FC<{ title: string; body: string; tone?: 'indigo' | 'amber' | 'emerald' }> = ({
  title,
  body,
  tone = 'indigo',
}) => {
  const styles = {
    indigo: 'bg-indigo-50/70 border-indigo-200 text-indigo-900',
    amber: 'bg-amber-50/80 border-amber-200 text-amber-900',
    emerald: 'bg-emerald-50/80 border-emerald-200 text-emerald-900',
  };
  const Icon = tone === 'amber' ? ShieldAlert : tone === 'emerald' ? CheckCircle2 : Info;
  return (
    <div className={`border rounded-xl p-3.5 flex items-start gap-3 text-xs ${styles[tone]}`}>
      <Icon className="w-4 h-4 mt-0.5 shrink-0" />
      <div>
        <span className="font-semibold">{title}: </span>
        <span className="opacity-90">{body}</span>
      </div>
    </div>
  );
};
