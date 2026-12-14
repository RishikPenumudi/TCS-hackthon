import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  ChevronRight,
  Database,
  LayoutDashboard,
  Megaphone,
  Menu,
  Package,
  Sliders,
  Sparkles,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { api } from './services/api';
import type { ModuleKey, RecommendationItem, StakeholderRole } from './types';
import { DashboardPage } from './pages/DashboardPage';
import { CustomersPage } from './pages/CustomersPage';
import { ProductsPage } from './pages/ProductsPage';
import { InventoryPage } from './pages/InventoryPage';
import { PromotionStudioPage } from './pages/PromotionStudioPage';
import { ForecastPage } from './pages/ForecastPage';
import { CampaignsPage } from './pages/CampaignsPage';
import { SimulatorPage } from './pages/SimulatorPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DataSettingsPage } from './pages/DataSettingsPage';

const NAV_ITEMS: { key: ModuleKey; label: string; icon: React.ReactNode }[] = [
  { key: 'dashboard', label: 'Executive Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
  { key: 'studio', label: 'AI Promotion Studio', icon: <Sparkles className="w-4 h-4" /> },
  { key: 'customers', label: 'Customer Intelligence', icon: <Users className="w-4 h-4" /> },
  { key: 'products', label: 'Product Intelligence', icon: <Package className="w-4 h-4" /> },
  { key: 'inventory', label: 'Inventory Control', icon: <Boxes className="w-4 h-4" /> },
  { key: 'forecast', label: 'Demand Forecasting', icon: <TrendingUp className="w-4 h-4" /> },
  { key: 'simulator', label: 'Scenario Simulator', icon: <Sliders className="w-4 h-4" /> },
  { key: 'campaigns', label: 'Campaigns & Approvals', icon: <Megaphone className="w-4 h-4" /> },
  { key: 'analytics', label: 'Analytics & Reports', icon: <BarChart3 className="w-4 h-4" /> },
  { key: 'settings', label: 'Data & AI Settings', icon: <Database className="w-4 h-4" /> },
];

const ROLES: StakeholderRole[] = [
  'Retail Business Manager',
  'Marketing Manager',
  'Inventory / Supply Chain Manager',
  'Merchandising Manager',
  'Data Analyst',
];

export function App() {
  const [activeMod, setActiveMod] = useState<ModuleKey>('dashboard');
  const [role, setRole] = useState<StakeholderRole>('Retail Business Manager');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [campaignPrefill, setCampaignPrefill] = useState<any>(null);
  const [simContext, setSimContext] = useState<any>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);

  const showToast = (msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
    setTimeout(() => setToast(null), 4000);
  };

  const loadAlerts = () => {
    api.getAlerts().then((res) => setAlerts(res.items)).catch(() => {});
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const handleRefreshAI = async () => {
    setRefreshing(true);
    try {
      const res = await api.refreshAI('manual_top_bar_refresh');
      loadAlerts();
      showToast(`AI Refreshed: ${res.summary.recommendations_generated} offers evaluated (${res.summary.blocked_by_guardrails} guardrail-blocked).`, 'success');
    } catch (e: any) {
      showToast(e.message || 'Refresh failed', 'error');
    } finally {
      setRefreshing(false);
    }
  };

  const handleSendToCampaign = (rec: RecommendationItem) => {
    setCampaignPrefill(rec);
    setActiveMod('campaigns');
    showToast(`Loaded "${rec.product_name}" into Campaign Planner.`, 'success');
  };

  const handleSimulateRec = (rec: RecommendationItem) => {
    setSimContext(rec);
    setActiveMod('simulator');
  };

  const currentNav = NAV_ITEMS.find((n) => n.key === activeMod);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div onClick={() => setSidebarOpen(false)} className="fixed inset-0 bg-slate-900/50 z-30 lg:hidden" />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-slate-950 text-slate-200 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold">
              RP
            </div>
            <div>
              <span className="text-sm font-bold text-white tracking-tight block">RetailPulse AI</span>
              <span className="text-[10px] text-slate-400 block">India Retail & Promo Planner</span>
            </div>
          </div>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeMod === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  setActiveMod(item.key);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
          <p className="font-semibold text-slate-300">Human-in-the-Loop AI</p>
          <p>AI optimizes & explains offers; retail managers authorize campaigns.</p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100">
              <Menu className="w-5 h-5 text-slate-700" />
            </button>
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500">
              <span>Platform</span>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="font-semibold text-slate-900">{currentNav?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Stakeholder Role Selector */}
            <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1.5">
              <UserCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as StakeholderRole)}
                aria-label="Active Stakeholder Role"
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>

            {/* Alerts Trigger */}
            <div className="relative">
              <button
                onClick={() => setAlertsOpen(!alertsOpen)}
                className="relative p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4 text-slate-700" />
                {alerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {Math.min(9, alerts.length)}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-xl z-50 p-3">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-900">AI & Inventory Alerts ({alerts.length})</span>
                    <button onClick={() => setAlertsOpen(false)} className="text-xs text-slate-400 hover:text-slate-600 cursor-pointer">Close</button>
                  </div>
                  <div className="max-h-72 overflow-y-auto space-y-2">
                    {alerts.map((a) => (
                      <div key={a.alert_id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">{a.title}</span>
                          <span className={`text-[10px] font-bold uppercase ${a.severity === 'critical' ? 'text-rose-600' : a.severity === 'warning' ? 'text-amber-600' : 'text-indigo-600'}`}>
                            {a.severity}
                          </span>
                        </div>
                        <p className="text-slate-600 mt-1 text-[11px]">{a.message}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">
          {activeMod === 'dashboard' && (
            <DashboardPage onNavigate={setActiveMod} onRefreshAI={handleRefreshAI} refreshing={refreshing} />
          )}
          {activeMod === 'customers' && <CustomersPage />}
          {activeMod === 'products' && <ProductsPage />}
          {activeMod === 'inventory' && <InventoryPage />}
          {activeMod === 'studio' && (
            <PromotionStudioPage
              onSendToCampaign={handleSendToCampaign}
              onSimulateRec={handleSimulateRec}
              onRefreshAI={handleRefreshAI}
              refreshing={refreshing}
            />
          )}
          {activeMod === 'forecast' && <ForecastPage />}
          {activeMod === 'campaigns' && (
            <CampaignsPage
              role={role}
              prefill={campaignPrefill}
              onClearPrefill={() => setCampaignPrefill(null)}
              onToast={showToast}
            />
          )}
          {activeMod === 'simulator' && <SimulatorPage initialContext={simContext} />}
          {activeMod === 'analytics' && <AnalyticsPage />}
          {activeMod === 'settings' && <DataSettingsPage onToast={showToast} />}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-xs font-semibold text-white ${
            toast.tone === 'error' ? 'bg-rose-600' : 'bg-slate-900'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;
