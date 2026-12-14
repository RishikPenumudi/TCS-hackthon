# RetailPulse AI — Personalized Promotion & Inventory Alignment Planner

> **TCS Hackathon | Domain: Retail / E-Commerce (Problem Statement 3)**  
> An enterprise, explainable, inventory-aware AI decision-support platform that aligns customer behavior, product affinity, demand forecasts, inventory constraints, and margin guardrails to plan profitable retail promotions.

---

## 1. Business Problem & Solution Overview

Retail teams frequently launch promotions using broad customer segments and historical sales alone—without real-time alignment with stock availability, regional demand velocity, or unit margin floors. This causes stockouts during successful campaigns, wasted marketing spend, margin erosion, and misalignment across Marketing, Merchandising, and Supply Chain teams.

**RetailPulse AI** bridges these functions by combining:
- **Customer Intelligence**: RFM + K-Means++ clustering across anonymized customer profiles.
- **Product Affinity**: Market basket association rule mining (Support, Confidence, Lift).
- **Demand Forecasting**: Seasonal harmonic Ridge trend + exponential smoothing with honest walk-forward holdout MAPE.
- **Inventory-Aware Promotion Optimization**: Configurable 6-factor weighted scoring coupled with **deterministic hard business guardrails** (zero-stock blocks, safety-stock coverage checks, minimum profit margin floors, and maximum discount caps).
- **Explainable AI & Scenario Simulation**: Transparent feature contributions, counterfactual *"what happens if ignored"* risk statements, and multi-discount elasticity comparison.
- **Human-in-the-Loop Governance**: Role-aware campaign approval workflow (`Draft → Pending Approval → Approved / Rejected → Active → Completed`).

---

## 2. Retail Ecosystem & Stakeholder Alignment

### Business Process Lifecycle
`Customer Behavior → Purchase History → RFM Segmentation → Product Affinity → Demand Forecasting → Inventory Analysis → Promotion Optimization → Human Approval → Campaign Execution → Performance Monitoring → Continuous AI Refresh`

### Impacted Business Services
1. **CRM & Loyalty** · 2. **Marketing & Campaign Management** · 3. **Inventory & Warehouse Management** · 4. **Merchandising & Product Management** · 5. **Demand Forecasting** · 6. **Sales & Revenue Management** · 7. **Pricing & Discount Governance** · 8. **E-commerce Operations** · 9. **Regional Store Operations** · 10. **Business Intelligence & Analytics**

### Primary Users (Supported via Role Switcher)
- **Retail Business Manager**: Reviews executive KPIs, profit impact, and holds exclusive authorization to Approve/Reject campaigns.
- **Marketing Manager**: Plans campaigns from AI recommendations, targets customer segments, and submits proposals for approval.
- **Inventory / Supply Chain Manager**: Monitors stock coverage, stockout risk predictions, and replenishment priorities.
- **Merchandising Manager**: Analyzes catalog margins, category demand trends, and cross-sell bundles.
- **Data Analyst**: Uploads transaction CSVs, audits data quality & real-vs-synthetic provenance, tunes AI weights/guardrails, and exports analytics.

---

## 3. Application Modules (10 Integrated Views)

1. **Executive Dashboard**: Revenue, orders, active customers, catalog SKUs, available inventory, AOV, estimated gross profit/margin, low-stock alerts, revenue trends, and AI insights.
2. **AI Promotion Studio**: Ranked personalized offers with 6-factor explainable score breakdown, guardrail pass/block badges, alternative discount analysis, and 1-click transfer to Campaign Planner or Simulator.
3. **Customer Intelligence**: 8 RFM segments (`Champions`, `High Value`, `Loyal Customers`, `Potential Loyalists`, `Recent Customers`, `Price Sensitive`, `At Risk`, `Hibernating`) + anonymized customer drill-down.
4. **Product Intelligence**: Searchable product catalog, unit margins, demand trends, and *Frequently Bought Together* association rules.
5. **Inventory Control Center**: Location-level available/reserved/safety stock, reorder points, coverage days, stockout risk flags, and replenishment quantities.
6. **Demand Forecasting**: Historical weekly demand vs. 6-week modeled forecast with 90% confidence bands, holdout MAPE, and network stock gap analysis.
7. **Scenario Simulator**: Side-by-side comparison of `0%`, `5%`, `10%`, `15%`, `20%`, and `25%` discount tiers across units, revenue, gross profit, margin, and stock depletion.
8. **Campaigns & Approvals**: Full lifecycle workflow with role-based approval enforcement and live impact preview.
9. **Analytics & Reports**: Category/segment/hub performance, predicted-vs-actual campaign ROI, and CSV export.
10. **Data Management & AI Settings**: CSV upload with schema validation & deduplication, data provenance audit, model run history, and configurable guardrails/weights.

---

## 4. AI / ML Architecture & Algorithms

- **Customer Segmentation (`run_customer_segmentation`)**: Vectorized NumPy K-Means++ (`k=8`, standardized `[-Recency, log1p(Frequency), log1p(Monetary), DiscountSensitivity]`).
- **Product Affinity (`run_affinity_mining`)**: Invoice co-occurrence mining calculating genuine `Support`, `Confidence`, and `Lift`.
- **Demand Forecasting (`run_demand_forecasting`)**: Seasonal harmonic Ridge regression blended with exponential smoothing; evaluates last 3 observed weeks as walk-forward holdout for honest MAPE.
- **Promotion Suitability & Guardrails (`run_promotion_recommendations`)**:
  - Configurable normalized weights (default: 25% Affinity, 20% Demand, 20% Inventory, 15% Profitability, 10% Segment, 10% Seasonal).
  - **Hard Constraints Enforced Independently**: Zero-stock block, safety-stock coverage floor, >92% depletion block, minimum post-discount margin floor, and maximum discount cap.
- **Continuous AI**: Recomputes models and refreshes alerts automatically after CSV uploads or threshold updates, and on-demand via UI refresh.

---

## 5. Dataset Provenance: Real vs. Synthetic Data

Transparency is enforced across the database (`data_source` column) and UI tags:
- **Real Historical Data (`real_uci`)**: Sourced from the **UCI Online Retail Dataset** (`Online Retail.xlsx`, 541,909 raw rows scanned; cleaned for cancellations `C*`, missing `CustomerID`, non-positive quantity/price, and exact duplicates). Retains ~175,000+ real transaction lines, ~4,300+ SHA-256 anonymized real customers (`CUST-XXXXXXXX`), and ~1,144 real SKUs.
- **Simulated Operational Data (`synthetic_sim`)**: Because the UCI dataset lacks live warehouse stock, unit costs, regional hubs, discount elasticity, and campaign history, deterministic simulated operational layers (`seed=42`) provide 6 global retail hubs, 2,700 SKU-location inventory records, ~800 omnichannel simulated customers (totaling **5,150 customers**), 4 edge-case showcase SKUs (rising demand, critical low-stock block, thin-margin block, seasonal peak), and historical/active campaigns.
- **Modeled Outputs (`ai_modeled`, `modeled_forecast`)**: All demand forecasts and discount elasticity uplifts are explicitly labeled as modeled estimates.

---

## 6. Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide React
- **Backend**: Python 3.14, FastAPI, Uvicorn, Pandas, NumPy, OpenPyXL
- **Database**: SQLite (`data/processed/retail_ai.db`)

> *Note on Windows Environment*: Due to Windows Application Control blocking unsigned C-extension `.pyd` files for `scikit-learn` and `sqlalchemy`, all ML models (K-Means++, Association Rules, Ridge Seasonal Forecasting, Elasticity Optimization) are implemented directly in vectorized NumPy/Pandas with native `sqlite3`.

---

## 7. Installation & Running Locally

### Prerequisites
- Python 3.11+ (with `fastapi`, `uvicorn`, `pandas`, `numpy`, `openpyxl`, `python-multipart` — see `backend/requirements.txt`)
- Node.js 20+ & npm

### Build Frontend
```bash
cd frontend
npm install
npm run build
```

### Start Backend (serves both `/api/*` and built frontend at `http://127.0.0.1:8000`)
```powershell
# Using project helper script on Windows:
.\start.ps1

# Or manually with uvicorn from backend/:
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

For frontend hot-reload development:
```bash
cd frontend
npm run dev
```

---

## 8. API Documentation

Interactive OpenAPI docs are available at `/docs` when running the backend. Key endpoints:
- `GET /api/health` — Service health & latest AI model run timestamp
- `GET /api/dashboard/summary` — KPIs, trends, category sales, segments, low-stock alerts, AI insights
- `GET /api/customers/segments` & `GET /api/customers` — K-Means++ RFM segments & paginated anonymized profiles
- `GET /api/products` & `GET /api/products/affinity` — Catalog & market basket association rules
- `GET /api/inventory` & `GET /api/inventory/risks` — Location stock ledger & replenishment priorities
- `GET /api/forecast` — Weekly historical vs. 6-week modeled demand & holdout MAPE
- `GET /api/recommendations` & `POST /api/recommendations/refresh` — Explainable offers & AI recomputation
- `POST /api/scenarios/simulate` — Multi-discount elasticity & guardrail simulator
- `GET /api/campaigns`, `POST /api/campaigns`, `PATCH /api/campaigns/{id}/status` — Campaign lifecycle & role-gated approval
- `GET /api/analytics` & `GET /api/analytics/export` — Performance analytics & CSV export
- `POST /api/data/upload`, `GET /api/data/quality`, `GET /api/data/sample` — CSV ingestion & quality audit
- `GET /api/settings` & `PUT /api/settings` — Configurable weights & business guardrails

---

## 9. Known Limitations

1. Inventory stock, unit costs, and discount price-elasticity parameters are simulated operational layers rather than live ERP/POS feeds.
2. Scheduled background model refreshes are modeled via event-driven triggers (CSV upload, guardrail updates) and manual UI refresh rather than an external cron worker.
3. Role selection in the UI header demonstrates stakeholder authorization governance without full OAuth/SSO identity management.
