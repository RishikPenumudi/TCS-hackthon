import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
from app.core.config import DB_PATH


def ensure_db_dir() -> None:
    Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)


def get_connection() -> sqlite3.Connection:
    ensure_db_dir()
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


@contextmanager
def db_session() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with db_session() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS locations (
                location_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                region TEXT NOT NULL,
                channel TEXT NOT NULL,
                demand_multiplier REAL NOT NULL DEFAULT 1.0,
                data_source TEXT NOT NULL DEFAULT 'synthetic_sim'
            );

            CREATE TABLE IF NOT EXISTS products (
                product_id TEXT PRIMARY KEY,
                stock_code TEXT NOT NULL,
                name TEXT NOT NULL,
                category TEXT NOT NULL,
                unit_price REAL NOT NULL,
                unit_cost REAL NOT NULL,
                margin_pct REAL NOT NULL,
                popularity_score REAL NOT NULL DEFAULT 0.0,
                total_units_sold INTEGER NOT NULL DEFAULT 0,
                total_revenue REAL NOT NULL DEFAULT 0.0,
                demand_trend TEXT NOT NULL DEFAULT 'Stable',
                seasonality_index REAL NOT NULL DEFAULT 1.0,
                discount_elasticity REAL NOT NULL DEFAULT 1.25,
                data_source TEXT NOT NULL DEFAULT 'real_uci'
            );

            CREATE TABLE IF NOT EXISTS customers (
                customer_id TEXT PRIMARY KEY,
                anon_label TEXT NOT NULL,
                country TEXT NOT NULL,
                location_id TEXT NOT NULL,
                recency_days INTEGER NOT NULL,
                frequency INTEGER NOT NULL,
                monetary_value REAL NOT NULL,
                avg_order_value REAL NOT NULL,
                clv_estimate REAL NOT NULL,
                segment TEXT NOT NULL,
                cluster_id INTEGER NOT NULL DEFAULT 0,
                preferred_category TEXT NOT NULL,
                discount_sensitivity REAL NOT NULL DEFAULT 0.5,
                last_purchase_date TEXT NOT NULL,
                data_source TEXT NOT NULL DEFAULT 'real_uci'
            );

            CREATE TABLE IF NOT EXISTS inventory (
                inventory_id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id TEXT NOT NULL,
                location_id TEXT NOT NULL,
                available_stock INTEGER NOT NULL,
                reserved_stock INTEGER NOT NULL DEFAULT 0,
                safety_stock INTEGER NOT NULL,
                reorder_point INTEGER NOT NULL,
                avg_daily_demand REAL NOT NULL,
                stock_coverage_days REAL NOT NULL,
                status TEXT NOT NULL,
                last_updated TEXT NOT NULL,
                data_source TEXT NOT NULL DEFAULT 'synthetic_sim',
                UNIQUE(product_id, location_id)
            );

            CREATE TABLE IF NOT EXISTS transactions (
                tx_id INTEGER PRIMARY KEY AUTOINCREMENT,
                invoice_no TEXT NOT NULL,
                customer_id TEXT NOT NULL,
                product_id TEXT NOT NULL,
                location_id TEXT NOT NULL,
                quantity INTEGER NOT NULL,
                unit_price REAL NOT NULL,
                line_total REAL NOT NULL,
                tx_date TEXT NOT NULL,
                tx_month TEXT NOT NULL,
                data_source TEXT NOT NULL DEFAULT 'real_uci'
            );

            CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(tx_date);
            CREATE INDEX IF NOT EXISTS idx_tx_prod ON transactions(product_id);
            CREATE INDEX IF NOT EXISTS idx_tx_cust ON transactions(customer_id);
            CREATE INDEX IF NOT EXISTS idx_tx_inv ON transactions(invoice_no);

            CREATE TABLE IF NOT EXISTS affinity_rules (
                rule_id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_a_id TEXT NOT NULL,
                product_a_name TEXT NOT NULL,
                product_b_id TEXT NOT NULL,
                product_b_name TEXT NOT NULL,
                co_occurrences INTEGER NOT NULL,
                support REAL NOT NULL,
                confidence REAL NOT NULL,
                lift REAL NOT NULL,
                affinity_score REAL NOT NULL,
                data_source TEXT NOT NULL DEFAULT 'real_uci_mined'
            );

            CREATE TABLE IF NOT EXISTS forecasts (
                forecast_id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id TEXT NOT NULL,
                week_start TEXT NOT NULL,
                actual_units REAL,
                forecast_units REAL NOT NULL,
                lower_bound REAL NOT NULL,
                upper_bound REAL NOT NULL,
                is_future INTEGER NOT NULL DEFAULT 1,
                model_name TEXT NOT NULL,
                mape_pct REAL,
                data_source TEXT NOT NULL DEFAULT 'modeled_forecast'
            );

            CREATE INDEX IF NOT EXISTS idx_fc_prod ON forecasts(product_id);

            CREATE TABLE IF NOT EXISTS recommendations (
                rec_id INTEGER PRIMARY KEY AUTOINCREMENT,
                product_id TEXT NOT NULL,
                product_name TEXT NOT NULL,
                category TEXT NOT NULL,
                target_segment TEXT NOT NULL,
                location_id TEXT NOT NULL,
                location_name TEXT NOT NULL,
                recommended_discount REAL NOT NULL,
                campaign_type TEXT NOT NULL,
                expected_demand_units INTEGER NOT NULL,
                baseline_demand_units INTEGER NOT NULL,
                estimated_revenue REAL NOT NULL,
                estimated_profit REAL NOT NULL,
                post_discount_margin_pct REAL NOT NULL,
                available_stock INTEGER NOT NULL,
                stock_coverage_days REAL NOT NULL,
                inventory_risk TEXT NOT NULL,
                constraint_status TEXT NOT NULL,
                constraint_violations TEXT NOT NULL,
                suitability_score REAL NOT NULL,
                confidence_score REAL NOT NULL,
                reason_summary TEXT NOT NULL,
                feature_contributions TEXT NOT NULL,
                assumptions_json TEXT NOT NULL,
                if_ignored_risk TEXT NOT NULL,
                alternative_offers TEXT NOT NULL,
                created_at TEXT NOT NULL,
                data_source TEXT NOT NULL DEFAULT 'ai_modeled'
            );

            CREATE TABLE IF NOT EXISTS campaigns (
                campaign_id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                product_id TEXT NOT NULL,
                product_name TEXT NOT NULL,
                target_segment TEXT NOT NULL,
                location_id TEXT NOT NULL,
                location_name TEXT NOT NULL,
                discount_pct REAL NOT NULL,
                campaign_type TEXT NOT NULL,
                start_date TEXT NOT NULL,
                end_date TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Draft',
                projected_units INTEGER NOT NULL,
                projected_revenue REAL NOT NULL,
                projected_profit REAL NOT NULL,
                actual_units INTEGER,
                actual_revenue REAL,
                created_by_role TEXT NOT NULL,
                approved_by_role TEXT,
                decision_notes TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                data_source TEXT NOT NULL DEFAULT 'platform_workflow'
            );

            CREATE TABLE IF NOT EXISTS ai_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS data_quality_summary (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                raw_rows INTEGER NOT NULL,
                valid_rows INTEGER NOT NULL,
                removed_cancelled INTEGER NOT NULL,
                removed_missing_customer INTEGER NOT NULL,
                removed_invalid_price_qty INTEGER NOT NULL,
                duplicates_removed INTEGER NOT NULL,
                real_tx_count INTEGER NOT NULL,
                synthetic_tx_count INTEGER NOT NULL,
                real_customer_count INTEGER NOT NULL,
                synthetic_customer_count INTEGER NOT NULL,
                product_count INTEGER NOT NULL,
                last_ingested_at TEXT NOT NULL,
                source_note TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS model_runs (
                run_id INTEGER PRIMARY KEY AUTOINCREMENT,
                trigger_source TEXT NOT NULL,
                segmentation_inertia REAL NOT NULL,
                forecast_avg_mape REAL NOT NULL,
                affinity_rules_count INTEGER NOT NULL,
                recommendations_count INTEGER NOT NULL,
                blocked_count INTEGER NOT NULL,
                alerts_generated INTEGER NOT NULL,
                ran_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS alerts (
                alert_id INTEGER PRIMARY KEY AUTOINCREMENT,
                severity TEXT NOT NULL,
                category TEXT NOT NULL,
                title TEXT NOT NULL,
                message TEXT NOT NULL,
                related_entity TEXT,
                created_at TEXT NOT NULL,
                is_resolved INTEGER NOT NULL DEFAULT 0
            );
            """
        )
