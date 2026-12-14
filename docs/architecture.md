# RetailPulse AI — Business & Technical Architecture

## 1. End-to-End Retail Promotion Lifecycle

```
Customer Behavior -> Purchase History -> RFM Segmentation (K-Means++)
                                              |
Product Affinity (Apriori Co-Occurrence) -----+--> Promotion Suitability Engine
                                              |      (Normalized Weights + Guardrails)
Demand Forecasting (Seasonal Ridge + ES) -----+             |
                                                            v
Inventory Control (Stock Cover & Safety) -----+--> Explainable Recommendation
                                                            |
                                                            v
Human Manager Review -> Campaign Workflow -> Performance Monitoring -> Continuous AI Refresh
```

## 2. Layered Technical Design

- **Presentation Layer (`frontend/src/`)**: React 19 + TypeScript + Tailwind CSS v4 + Recharts. Implements 10 modular operational views, role switcher (`Retail Business Manager`, `Marketing Manager`, `Inventory / Supply Chain Manager`, `Merchandising Manager`, `Data Analyst`), and explicit data provenance tags.
- **API & Governance Layer (`backend/app/api/`)**: FastAPI REST endpoints enforcing Pydantic request validation, CSV upload schema validation, campaign transition rules, and role-based approval authorization.
- **AI / ML Intelligence Layer (`backend/app/ml/engine.py`)**:
  - `run_customer_segmentation()`: Vectorized NumPy K-Means++ on standardized `[Recency, log1p(Frequency), log1p(Monetary), DiscountSensitivity]`.
  - `run_affinity_mining()`: Market basket association rules (`Support`, `Confidence`, `Lift`).
  - `run_demand_forecasting()`: Seasonal harmonic Ridge trend + exponential smoothing with 3-week walk-forward holdout MAPE.
  - `run_promotion_recommendations()`: Multi-factor weighted suitability scorer separated from deterministic hard business guardrails (`ZERO_STOCK`, `LOW_INVENTORY_COVERAGE`, `STOCKOUT_RISK`, `MARGIN_VIOLATION`, `MAX_DISCOUNT_EXCEEDED`).
- **Persistence Layer (`backend/app/core/database.py`)**: SQLite (`data/processed/retail_ai.db`) storing normalized relational tables with explicit `data_source` provenance columns.
