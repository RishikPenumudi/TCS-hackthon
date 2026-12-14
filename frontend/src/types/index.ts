export type StakeholderRole =
  | 'Retail Business Manager'
  | 'Marketing Manager'
  | 'Inventory / Supply Chain Manager'
  | 'Merchandising Manager'
  | 'Data Analyst';

export type ModuleKey =
  | 'dashboard'
  | 'customers'
  | 'products'
  | 'inventory'
  | 'studio'
  | 'forecast'
  | 'campaigns'
  | 'simulator'
  | 'analytics'
  | 'settings';

export interface DashboardSummary {
  kpis: {
    total_revenue: number;
    total_orders: number;
    active_customers: number;
    total_products: number;
    available_inventory_units: number;
    low_stock_alerts_count: number;
    average_order_value: number;
    estimated_gross_profit: number;
    estimated_margin_pct: number;
    active_campaigns: number;
  };
  revenue_trend: { month: string; revenue: number; orders: number }[];
  sales_by_category: { category: string; revenue: number; units: number; avg_margin: number }[];
  top_products: any[];
  segment_distribution: { segment: string; count: number; total_spend: number }[];
  inventory_health: { status: string; count: number }[];
  low_stock_alerts: any[];
  ai_insights: any[];
  recent_campaigns: any[];
  last_model_run: any;
  data_provenance: any;
}

export interface RecommendationItem {
  rec_id: number;
  product_id: string;
  product_name: string;
  category: string;
  target_segment: string;
  location_id: string;
  location_name: string;
  recommended_discount: number;
  campaign_type: string;
  expected_demand_units: number;
  baseline_demand_units: number;
  estimated_revenue: number;
  estimated_profit: number;
  post_discount_margin_pct: number;
  available_stock: number;
  stock_coverage_days: number;
  inventory_risk: 'Low' | 'Moderate' | 'Critical';
  constraint_status: 'APPROVED_FEASIBLE' | 'BLOCKED_BY_GUARDRAIL';
  constraint_violations: string[];
  suitability_score: number;
  confidence_score: number;
  reason_summary: string;
  feature_contributions: Record<string, number>;
  assumptions: Record<string, any>;
  if_ignored_risk: string;
  alternative_offers: any[];
  created_at: string;
  data_source: string;
}

export interface CampaignItem {
  campaign_id: number;
  name: string;
  product_id: string;
  product_name: string;
  target_segment: string;
  location_id: string;
  location_name: string;
  discount_pct: number;
  campaign_type: string;
  start_date: string;
  end_date: string;
  status: 'Draft' | 'Pending Approval' | 'Approved' | 'Rejected' | 'Active' | 'Completed';
  projected_units: number;
  projected_revenue: number;
  projected_profit: number;
  actual_units: number | null;
  actual_revenue: number | null;
  created_by_role: string;
  approved_by_role: string | null;
  decision_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface AISettings {
  min_margin_pct: number;
  max_discount_pct: number;
  safety_stock_days: number;
  weight_affinity: number;
  weight_demand: number;
  weight_inventory: number;
  weight_profitability: number;
  weight_segment: number;
  weight_seasonal: number;
  auto_refresh_enabled: boolean;
}
