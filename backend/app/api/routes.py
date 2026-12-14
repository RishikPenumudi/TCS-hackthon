import csv
import io
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import pandas as pd
from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.config import AUTHORIZED_APPROVAL_ROLES, VALID_CAMPAIGN_TRANSITIONS
from app.core.database import db_session
from app.ml.engine import SEGMENT_DESCRIPTIONS, get_settings_dict, refresh_all_models, simulate_scenarios

router = APIRouter(prefix="/api")


class CampaignCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=120)
    product_id: str
    target_segment: str
    location_id: str
    discount_pct: float = Field(..., ge=0.0, le=50.0)
    campaign_type: str = "Targeted Segment Promo"
    start_date: str
    end_date: str
    created_by_role: str = "Marketing Manager"
    submit_for_approval: bool = False


class CampaignStatusUpdate(BaseModel):
    new_status: str
    actor_role: str
    decision_notes: Optional[str] = ""


class ScenarioRequest(BaseModel):
    product_id: str
    location_id: str = "LOC-KA-BLR"
    target_segment: str = "Champions"
    duration_days: int = Field(14, ge=3, le=90)
    discounts: Optional[List[float]] = None


class FestivalCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    season_type: str = "Festival"
    start_date: str
    end_date: str
    target_states: str
    key_categories: str
    demand_boost_pct: float = Field(..., ge=0.0, le=150.0)
    notes: str = ""
    is_active: bool = True


class SettingsUpdate(BaseModel):
    min_margin_pct: float = Field(..., ge=0.0, le=60.0)
    max_discount_pct: float = Field(..., ge=5.0, le=60.0)
    safety_stock_days: float = Field(..., ge=1.0, le=60.0)
    weight_affinity: float = Field(..., ge=0.0, le=1.0)
    weight_demand: float = Field(..., ge=0.0, le=1.0)
    weight_inventory: float = Field(..., ge=0.0, le=1.0)
    weight_profitability: float = Field(..., ge=0.0, le=1.0)
    weight_segment: float = Field(..., ge=0.0, le=1.0)
    weight_seasonal: float = Field(..., ge=0.0, le=1.0)
    auto_refresh_enabled: bool = True


@router.get("/health")
def health() -> Dict[str, Any]:
    with db_session() as conn:
        last_run = conn.execute("SELECT * FROM model_runs ORDER BY run_id DESC LIMIT 1").fetchone()
    return {
        "status": "ok",
        "last_ai_refresh": dict(last_run) if last_run else None,
    }


@router.get("/dashboard/summary")
def dashboard_summary() -> Dict[str, Any]:
    with db_session() as conn:
        tx_agg = conn.execute(
            "SELECT COUNT(DISTINCT invoice_no) AS orders, COALESCE(SUM(line_total), 0) AS revenue FROM transactions"
        ).fetchone()
        cust_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM customers").fetchone()["cnt"]
        prod_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM products").fetchone()["cnt"]
        inv_agg = conn.execute(
            """
            SELECT COALESCE(SUM(available_stock), 0) AS avail_units,
                   SUM(CASE WHEN status IN ('Critical', 'Out of Stock') THEN 1 ELSE 0 END) AS low_stock_count
            FROM inventory
            """
        ).fetchone()
        avg_margin = conn.execute("SELECT AVG(margin_pct) AS m FROM products").fetchone()["m"] or 34.0
        active_camps = conn.execute("SELECT COUNT(*) AS cnt FROM campaigns WHERE status IN ('Active', 'Approved')").fetchone()["cnt"]

        revenue = round(float(tx_agg["revenue"]), 2)
        orders = int(tx_agg["orders"])
        aov = round(revenue / max(1, orders), 2)
        est_profit = round(revenue * (float(avg_margin) / 100.0), 2)

        rev_trend = [
            dict(r)
            for r in conn.execute(
                """
                SELECT tx_month AS month,
                       ROUND(SUM(line_total), 2) AS revenue,
                       COUNT(DISTINCT invoice_no) AS orders
                FROM transactions
                GROUP BY tx_month
                ORDER BY tx_month ASC
                """
            ).fetchall()
        ][-14:]

        cat_sales = [
            dict(r)
            for r in conn.execute(
                """
                SELECT category,
                       ROUND(SUM(total_revenue), 2) AS revenue,
                       SUM(total_units_sold) AS units,
                       ROUND(AVG(margin_pct), 1) AS avg_margin
                FROM products
                GROUP BY category
                ORDER BY revenue DESC
                """
            ).fetchall()
        ]

        top_products = [
            dict(r)
            for r in conn.execute(
                """
                SELECT product_id, name, category, unit_price, margin_pct, total_units_sold, total_revenue, demand_trend, data_source
                FROM products
                ORDER BY total_revenue DESC
                LIMIT 8
                """
            ).fetchall()
        ]

        seg_dist = [
            dict(r)
            for r in conn.execute(
                """
                SELECT segment, COUNT(*) AS count, ROUND(SUM(monetary_value), 2) AS total_spend
                FROM customers
                GROUP BY segment
                ORDER BY count DESC
                """
            ).fetchall()
        ]

        inv_health = [
            dict(r)
            for r in conn.execute(
                "SELECT status, COUNT(*) AS count FROM inventory GROUP BY status ORDER BY count DESC"
            ).fetchall()
        ]

        low_stock_alerts = [
            dict(r)
            for r in conn.execute(
                """
                SELECT i.product_id, p.name, p.category, l.name AS location_name,
                       i.available_stock, i.safety_stock, i.stock_coverage_days, i.status
                FROM inventory i
                JOIN products p ON i.product_id = p.product_id
                JOIN locations l ON i.location_id = l.location_id
                WHERE i.status IN ('Critical', 'Out of Stock', 'Low Stock')
                ORDER BY CASE WHEN p.product_id LIKE 'SKU-DEMO-%' THEN 0 ELSE 1 END, i.stock_coverage_days ASC
                LIMIT 8
                """
            ).fetchall()
        ]

        top_insights = [
            dict(r)
            for r in conn.execute(
                """
                SELECT rec_id, product_id, product_name, target_segment, location_name,
                       recommended_discount, suitability_score, constraint_status,
                       estimated_revenue, estimated_profit, reason_summary
                FROM recommendations
                ORDER BY CASE WHEN constraint_status = 'APPROVED_FEASIBLE' THEN 0 ELSE 1 END, suitability_score DESC
                LIMIT 5
                """
            ).fetchall()
        ]

        campaigns = [
            dict(r)
            for r in conn.execute(
                "SELECT campaign_id, name, status, projected_revenue, actual_revenue, discount_pct FROM campaigns ORDER BY campaign_id DESC LIMIT 5"
            ).fetchall()
        ]

        last_run = conn.execute("SELECT * FROM model_runs ORDER BY run_id DESC LIMIT 1").fetchone()
        dq = conn.execute("SELECT * FROM data_quality_summary WHERE id = 1").fetchone()
        regional_demand = [
            dict(r)
            for r in conn.execute(
                """
                SELECT l.city, l.state, ROUND(SUM(t.line_total), 2) AS revenue, COUNT(DISTINCT t.invoice_no) AS orders
                FROM transactions t
                JOIN locations l ON t.location_id = l.location_id
                GROUP BY l.city, l.state
                ORDER BY revenue DESC
                LIMIT 10
                """
            ).fetchall()
        ]
        upcoming_festivals = [
            dict(r)
            for r in conn.execute("SELECT * FROM festivals WHERE is_active = 1 ORDER BY start_date ASC LIMIT 6").fetchall()
        ]

        return {
            "currency": "INR",
            "kpis": {
                "total_revenue": revenue,
                "total_orders": orders,
                "active_customers": cust_cnt,
                "total_products": prod_cnt,
                "available_inventory_units": int(inv_agg["avail_units"]),
                "low_stock_alerts_count": int(inv_agg["low_stock_count"]),
                "average_order_value": aov,
                "estimated_gross_profit": est_profit,
                "estimated_margin_pct": round(float(avg_margin), 1),
                "active_campaigns": active_camps,
            },
            "revenue_trend": rev_trend,
            "sales_by_category": cat_sales,
            "top_products": top_products,
            "segment_distribution": seg_dist,
            "inventory_health": inv_health,
            "low_stock_alerts": low_stock_alerts,
            "ai_insights": top_insights,
            "recent_campaigns": campaigns,
            "regional_demand": regional_demand,
            "upcoming_festivals": upcoming_festivals,
            "last_model_run": dict(last_run) if last_run else None,
            "data_provenance": dict(dq) if dq else None,
        }


@router.get("/customers/segments")
def customer_segments() -> Dict[str, Any]:
    with db_session() as conn:
        rows = [
            dict(r)
            for r in conn.execute(
                """
                SELECT segment,
                       COUNT(*) AS customer_count,
                       ROUND(AVG(recency_days), 1) AS avg_recency_days,
                       ROUND(AVG(frequency), 1) AS avg_frequency,
                       ROUND(AVG(monetary_value), 2) AS avg_monetary,
                       ROUND(AVG(clv_estimate), 2) AS avg_clv,
                       ROUND(AVG(discount_sensitivity), 2) AS avg_discount_sensitivity,
                       ROUND(SUM(monetary_value), 2) AS total_segment_revenue
                FROM customers
                GROUP BY segment
                ORDER BY total_segment_revenue DESC
                """
            ).fetchall()
        ]
        for r in rows:
            r["description"] = SEGMENT_DESCRIPTIONS.get(r["segment"], "")
        last_run = conn.execute("SELECT segmentation_inertia, ran_at FROM model_runs ORDER BY run_id DESC LIMIT 1").fetchone()
        return {
            "algorithm": "K-Means++ (Vectorized NumPy on Standardized Log-RFM + Discount Sensitivity)",
            "inertia": last_run["segmentation_inertia"] if last_run else None,
            "last_updated": last_run["ran_at"] if last_run else None,
            "segments": rows,
        }


@router.get("/customers")
def list_customers(
    segment: Optional[str] = None,
    state: Optional[str] = None,
    city: Optional[str] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=5, le=100),
) -> Dict[str, Any]:
    with db_session() as conn:
        where = []
        params: List[Any] = []
        if segment and segment != "All":
            where.append("segment = ?")
            params.append(segment)
        if state and state != "All":
            where.append("state = ?")
            params.append(state)
        if city and city != "All":
            where.append("city = ?")
            params.append(city)
        if search:
            where.append("(anon_label LIKE ? OR city LIKE ? OR state LIKE ? OR preferred_category LIKE ?)")
            q = f"%{search}%"
            params.extend([q, q, q, q])
        clause = f"WHERE {' AND '.join(where)}" if where else ""
        total = conn.execute(f"SELECT COUNT(*) AS cnt FROM customers {clause}", params).fetchone()["cnt"]
        states = [r["state"] for r in conn.execute("SELECT DISTINCT state FROM customers WHERE state != '' ORDER BY state").fetchall()]
        offset = (page - 1) * page_size
        items = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT customer_id, anon_label, age_group, city, state, country, location_id,
                       preferred_channel, recency_days, frequency, monetary_value, avg_order_value,
                       clv_estimate, segment, preferred_category, discount_sensitivity,
                       last_purchase_date, data_source
                FROM customers {clause}
                ORDER BY monetary_value DESC
                LIMIT ? OFFSET ?
                """,
                params + [page_size, offset],
            ).fetchall()
        ]
        return {"total": total, "page": page, "page_size": page_size, "states": states, "items": items}


@router.get("/products")
def list_products(
    category: Optional[str] = None,
    trend: Optional[str] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=5, le=100),
) -> Dict[str, Any]:
    with db_session() as conn:
        where = []
        params: List[Any] = []
        if category and category != "All":
            where.append("category = ?")
            params.append(category)
        if trend and trend != "All":
            where.append("demand_trend = ?")
            params.append(trend)
        if search:
            where.append("(name LIKE ? OR product_id LIKE ? OR stock_code LIKE ?)")
            q = f"%{search}%"
            params.extend([q, q, q])
        clause = f"WHERE {' AND '.join(where)}" if where else ""
        total = conn.execute(f"SELECT COUNT(*) AS cnt FROM products {clause}", params).fetchone()["cnt"]
        categories = [r["category"] for r in conn.execute("SELECT DISTINCT category FROM products ORDER BY category").fetchall()]
        offset = (page - 1) * page_size
        items = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT * FROM products {clause}
                ORDER BY CASE WHEN product_id LIKE 'SKU-DEMO-%' THEN 0 ELSE 1 END, popularity_score DESC
                LIMIT ? OFFSET ?
                """,
                params + [page_size, offset],
            ).fetchall()
        ]
        return {"total": total, "page": page, "page_size": page_size, "categories": categories, "items": items}


@router.get("/products/affinity")
def product_affinity(product_id: Optional[str] = None, limit: int = Query(30, ge=1, le=100)) -> Dict[str, Any]:
    with db_session() as conn:
        if product_id:
            rules = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM affinity_rules WHERE product_a_id = ? OR product_b_id = ? ORDER BY affinity_score DESC LIMIT ?",
                    (product_id, product_id, limit),
                ).fetchall()
            ]
        else:
            rules = [
                dict(r)
                for r in conn.execute(
                    "SELECT * FROM affinity_rules ORDER BY affinity_score DESC LIMIT ?", (limit,)
                ).fetchall()
            ]
        return {
            "algorithm": "Market Basket Co-Occurrence & Association Rules (Support, Confidence, Lift)",
            "total": len(rules),
            "rules": rules,
        }


@router.get("/inventory")
def list_inventory(
    location_id: Optional[str] = None,
    state: Optional[str] = None,
    city: Optional[str] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
    search: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(30, ge=5, le=100),
) -> Dict[str, Any]:
    with db_session() as conn:
        where = []
        params: List[Any] = []
        if location_id and location_id != "All":
            where.append("i.location_id = ?")
            params.append(location_id)
        if state and state != "All":
            where.append("l.state = ?")
            params.append(state)
        if city and city != "All":
            where.append("l.city = ?")
            params.append(city)
        if category and category != "All":
            where.append("p.category = ?")
            params.append(category)
        if status and status != "All":
            where.append("i.status = ?")
            params.append(status)
        if search:
            where.append("(p.name LIKE ? OR p.product_id LIKE ? OR l.city LIKE ?)")
            q = f"%{search}%"
            params.extend([q, q, q])
        clause = f"WHERE {' AND '.join(where)}" if where else ""
        total = conn.execute(
            f"SELECT COUNT(*) AS cnt FROM inventory i JOIN products p ON i.product_id = p.product_id JOIN locations l ON i.location_id = l.location_id {clause}",
            params,
        ).fetchone()["cnt"]
        offset = (page - 1) * page_size
        items = [
            dict(r)
            for r in conn.execute(
                f"""
                SELECT i.*, p.name AS product_name, p.category, p.unit_price, p.margin_pct, p.demand_trend,
                       l.name AS location_name, l.city, l.state, l.hub_type, l.region
                FROM inventory i
                JOIN products p ON i.product_id = p.product_id
                JOIN locations l ON i.location_id = l.location_id
                {clause}
                ORDER BY CASE WHEN i.status = 'Out of Stock' THEN 0 WHEN i.status = 'Critical' THEN 1 WHEN i.status = 'Low Stock' THEN 2 ELSE 3 END,
                         i.stock_coverage_days ASC
                LIMIT ? OFFSET ?
                """,
                params + [page_size, offset],
            ).fetchall()
        ]
        locations = [dict(r) for r in conn.execute("SELECT * FROM locations ORDER BY state, city").fetchall()]
        states = sorted({l["state"] for l in locations if l.get("state")})
        categories = [r["category"] for r in conn.execute("SELECT DISTINCT category FROM products ORDER BY category").fetchall()]
        return {"total": total, "page": page, "page_size": page_size, "locations": locations, "states": states, "categories": categories, "items": items}


@router.get("/inventory/risks")
def inventory_risks() -> Dict[str, Any]:
    with db_session() as conn:
        risks = [
            dict(r)
            for r in conn.execute(
                """
                SELECT i.*, p.name AS product_name, p.category, p.demand_trend, l.name AS location_name,
                       MAX(0, i.reorder_point * 2 - i.available_stock) AS recommended_replenish_units
                FROM inventory i
                JOIN products p ON i.product_id = p.product_id
                JOIN locations l ON i.location_id = l.location_id
                WHERE i.status IN ('Critical', 'Out of Stock', 'Low Stock')
                ORDER BY i.stock_coverage_days ASC
                LIMIT 25
                """
            ).fetchall()
        ]
        overstock = [
            dict(r)
            for r in conn.execute(
                """
                SELECT i.*, p.name AS product_name, p.category, l.name AS location_name
                FROM inventory i
                JOIN products p ON i.product_id = p.product_id
                JOIN locations l ON i.location_id = l.location_id
                WHERE i.status = 'Overstock'
                ORDER BY i.stock_coverage_days DESC
                LIMIT 15
                """
            ).fetchall()
        ]
        return {"stockout_risks": risks, "overstock_opportunities": overstock}


@router.get("/forecast")
def get_forecast(product_id: Optional[str] = None) -> Dict[str, Any]:
    with db_session() as conn:
        avail_prods = [
            dict(r)
            for r in conn.execute(
                """
                SELECT DISTINCT f.product_id, p.name, p.category, p.demand_trend, f.mape_pct
                FROM forecasts f
                JOIN products p ON f.product_id = p.product_id
                ORDER BY CASE WHEN f.product_id LIKE 'SKU-DEMO-%' THEN 0 ELSE 1 END, p.popularity_score DESC
                """
            ).fetchall()
        ]
        if not avail_prods:
            return {"products": [], "series": [], "category_forecast": []}

        target_pid = product_id or avail_prods[0]["product_id"]
        series = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM forecasts WHERE product_id = ? ORDER BY week_start ASC", (target_pid,)
            ).fetchall()
        ]
        inv_row = conn.execute(
            "SELECT SUM(available_stock) AS total_stock, AVG(avg_daily_demand) AS daily_d FROM inventory WHERE product_id = ?",
            (target_pid,),
        ).fetchone()
        future_total = sum(float(s["forecast_units"]) for s in series if s["is_future"] == 1)
        total_stock = int(inv_row["total_stock"] or 0) if inv_row else 0

        cat_forecast = [
            dict(r)
            for r in conn.execute(
                """
                SELECT p.category,
                       ROUND(SUM(CASE WHEN f.is_future = 0 THEN f.actual_units ELSE 0 END), 0) AS historical_units,
                       ROUND(SUM(CASE WHEN f.is_future = 1 THEN f.forecast_units ELSE 0 END), 0) AS forecasted_6w_units
                FROM forecasts f
                JOIN products p ON f.product_id = p.product_id
                GROUP BY p.category
                ORDER BY forecasted_6w_units DESC
                """
            ).fetchall()
        ]

        return {
            "selected_product": next((p for p in avail_prods if p["product_id"] == target_pid), avail_prods[0]),
            "products": avail_prods,
            "series": series,
            "inventory_gap": {
                "total_network_stock": total_stock,
                "projected_6w_demand": round(future_total, 1),
                "projected_shortfall": max(0, round(future_total - total_stock, 1)),
            },
            "category_forecast": cat_forecast,
            "methodology": "Seasonal Harmonic Ridge Trend + Exponential Smoothing with Walk-Forward Holdout MAPE",
        }


@router.get("/recommendations")
def list_recommendations(
    segment: Optional[str] = None,
    constraint_status: Optional[str] = None,
    location_id: Optional[str] = None,
    state: Optional[str] = None,
) -> Dict[str, Any]:
    with db_session() as conn:
        where = []
        params: List[Any] = []
        if segment and segment != "All":
            where.append("r.target_segment = ?")
            params.append(segment)
        if constraint_status and constraint_status != "All":
            where.append("r.constraint_status = ?")
            params.append(constraint_status)
        if location_id and location_id != "All":
            where.append("r.location_id = ?")
            params.append(location_id)
        if state and state != "All":
            where.append("l.state = ?")
            params.append(state)
        clause = f"WHERE {' AND '.join(where)}" if where else ""
        rows = conn.execute(
            f"""
            SELECT r.*, l.city, l.state
            FROM recommendations r
            LEFT JOIN locations l ON r.location_id = l.location_id
            {clause}
            ORDER BY CASE WHEN r.product_id LIKE 'SKU-DEMO-%' THEN 0 ELSE 1 END,
                     CASE WHEN r.constraint_status = 'APPROVED_FEASIBLE' THEN 0 ELSE 1 END,
                     r.suitability_score DESC
            """,
            params,
        ).fetchall()

        items = []
        for r in rows:
            d = dict(r)
            d["constraint_violations"] = json.loads(d["constraint_violations"])
            d["feature_contributions"] = json.loads(d["feature_contributions"])
            d["assumptions"] = json.loads(d.pop("assumptions_json"))
            d["alternative_offers"] = json.loads(d["alternative_offers"])
            items.append(d)

        last_run = conn.execute("SELECT * FROM model_runs ORDER BY run_id DESC LIMIT 1").fetchone()
        return {
            "total": len(items),
            "last_refreshed": last_run["ran_at"] if last_run else None,
            "items": items,
        }


@router.post("/recommendations/refresh")
def trigger_refresh(trigger_source: str = "manual_ui_refresh") -> Dict[str, Any]:
    summary = refresh_all_models(trigger_source=trigger_source)
    return {"status": "refreshed", "summary": summary}


@router.get("/campaigns")
def list_campaigns(status: Optional[str] = None) -> Dict[str, Any]:
    with db_session() as conn:
        if status and status != "All":
            rows = conn.execute("SELECT * FROM campaigns WHERE status = ? ORDER BY campaign_id DESC", (status,)).fetchall()
        else:
            rows = conn.execute("SELECT * FROM campaigns ORDER BY campaign_id DESC").fetchall()
        return {"items": [dict(r) for r in rows]}


@router.post("/campaigns")
def create_campaign(payload: CampaignCreate) -> Dict[str, Any]:
    with db_session() as conn:
        settings = get_settings_dict(conn)
        max_disc = float(settings["max_discount_pct"])
        min_margin = float(settings["min_margin_pct"])

        if payload.discount_pct > max_disc:
            raise HTTPException(
                status_code=400,
                detail=f"Discount {payload.discount_pct}% exceeds configured maximum guardrail ({max_disc}%).",
            )

        prod = conn.execute("SELECT * FROM products WHERE product_id = ?", (payload.product_id,)).fetchone()
        if not prod:
            raise HTTPException(status_code=404, detail="Product not found")

        eff_price = float(prod["unit_price"]) * (1.0 - payload.discount_pct / 100.0)
        post_margin = ((eff_price - float(prod["unit_cost"])) / max(0.01, eff_price)) * 100.0
        if post_margin < min_margin:
            raise HTTPException(
                status_code=400,
                detail=f"Post-discount margin ({post_margin:.1f}%) violates minimum margin guardrail ({min_margin:.1f}%).",
            )

        inv = conn.execute(
            "SELECT available_stock FROM inventory WHERE product_id = ? AND location_id = ?",
            (payload.product_id, payload.location_id),
        ).fetchone()
        if inv and inv["available_stock"] <= 0:
            raise HTTPException(status_code=400, detail="Cannot launch promotion for a zero-stock item.")

        loc = conn.execute("SELECT name FROM locations WHERE location_id = ?", (payload.location_id,)).fetchone()
        loc_name = loc["name"] if loc else payload.location_id

        sim = simulate_scenarios(payload.product_id, payload.location_id, payload.target_segment, 14, [payload.discount_pct])
        scen = sim["scenarios"][0]

        now_iso = datetime.now(timezone.utc).isoformat()
        status = "Pending Approval" if payload.submit_for_approval else "Draft"
        cur = conn.execute(
            """
            INSERT INTO campaigns (
                name, product_id, product_name, target_segment, location_id, location_name,
                discount_pct, campaign_type, start_date, end_date, status,
                projected_units, projected_revenue, projected_profit,
                created_by_role, decision_notes, created_at, updated_at, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'platform_workflow')
            """,
            (
                payload.name,
                payload.product_id,
                prod["name"],
                payload.target_segment,
                payload.location_id,
                loc_name,
                payload.discount_pct,
                payload.campaign_type,
                payload.start_date,
                payload.end_date,
                status,
                scen["expected_units"],
                scen["estimated_revenue"],
                scen["estimated_profit"],
                payload.created_by_role,
                "Submitted for manager review." if payload.submit_for_approval else "Saved as draft.",
                now_iso,
                now_iso,
            ),
        )
        new_id = cur.lastrowid
        row = conn.execute("SELECT * FROM campaigns WHERE campaign_id = ?", (new_id,)).fetchone()
        return {"status": "created", "campaign": dict(row)}


@router.patch("/campaigns/{campaign_id}/status")
def update_campaign_status(campaign_id: int, payload: CampaignStatusUpdate) -> Dict[str, Any]:
    with db_session() as conn:
        camp = conn.execute("SELECT * FROM campaigns WHERE campaign_id = ?", (campaign_id,)).fetchone()
        if not camp:
            raise HTTPException(status_code=404, detail="Campaign not found")

        cur_status = camp["status"]
        allowed = VALID_CAMPAIGN_TRANSITIONS.get(cur_status, set())
        if payload.new_status not in allowed:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid transition '{cur_status}' -> '{payload.new_status}'. Allowed: {sorted(allowed)}",
            )

        if payload.new_status in {"Approved", "Rejected"} and payload.actor_role not in AUTHORIZED_APPROVAL_ROLES:
            raise HTTPException(
                status_code=403,
                detail=f"Role '{payload.actor_role}' is not authorized to approve/reject campaigns. Switch to 'Retail Business Manager'.",
            )

        now_iso = datetime.now(timezone.utc).isoformat()
        approved_by = payload.actor_role if payload.new_status in {"Approved", "Rejected"} else camp["approved_by_role"]
        conn.execute(
            """
            UPDATE campaigns
            SET status = ?, approved_by_role = ?, decision_notes = ?, updated_at = ?
            WHERE campaign_id = ?
            """,
            (payload.new_status, approved_by, payload.decision_notes or camp["decision_notes"], now_iso, campaign_id),
        )
        updated = conn.execute("SELECT * FROM campaigns WHERE campaign_id = ?", (campaign_id,)).fetchone()
        return {"status": "updated", "campaign": dict(updated)}


@router.post("/scenarios/simulate")
def run_scenario_simulation(payload: ScenarioRequest) -> Dict[str, Any]:
    try:
        return simulate_scenarios(
            payload.product_id,
            payload.location_id,
            payload.target_segment,
            payload.duration_days,
            payload.discounts,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/analytics")
def get_analytics() -> Dict[str, Any]:
    with db_session() as conn:
        cat_perf = [
            dict(r)
            for r in conn.execute(
                """
                SELECT category,
                       COUNT(*) AS sku_count,
                       ROUND(SUM(total_revenue), 2) AS revenue,
                       SUM(total_units_sold) AS units_sold,
                       ROUND(AVG(margin_pct), 1) AS avg_margin_pct
                FROM products
                GROUP BY category
                ORDER BY revenue DESC
                """
            ).fetchall()
        ]
        seg_perf = [
            dict(r)
            for r in conn.execute(
                """
                SELECT segment,
                       COUNT(*) AS customers,
                       ROUND(SUM(monetary_value), 2) AS revenue,
                       ROUND(AVG(avg_order_value), 2) AS aov,
                       ROUND(AVG(clv_estimate), 2) AS avg_clv
                FROM customers
                GROUP BY segment
                ORDER BY revenue DESC
                """
            ).fetchall()
        ]
        loc_perf = [
            dict(r)
            for r in conn.execute(
                """
                SELECT l.location_id, l.name, l.region,
                       COUNT(i.inventory_id) AS tracked_skus,
                       SUM(i.available_stock) AS total_stock,
                       ROUND(AVG(i.stock_coverage_days), 1) AS avg_coverage_days,
                       SUM(CASE WHEN i.status IN ('Critical', 'Out of Stock') THEN 1 ELSE 0 END) AS risk_skus
                FROM locations l
                LEFT JOIN inventory i ON l.location_id = i.location_id
                GROUP BY l.location_id
                """
            ).fetchall()
        ]
        camp_roi = [
            dict(r)
            for r in conn.execute(
                """
                SELECT campaign_id, name, status, discount_pct, projected_revenue, projected_profit,
                       actual_revenue, actual_units, projected_units
                FROM campaigns
                ORDER BY campaign_id DESC
                """
            ).fetchall()
        ]
        return {
            "category_performance": cat_perf,
            "segment_performance": seg_perf,
            "location_inventory": loc_perf,
            "campaign_performance": camp_roi,
        }


@router.get("/analytics/export")
def export_analytics_csv():
    with db_session() as conn:
        rows = conn.execute(
            """
            SELECT product_id, product_name, category, target_segment, location_name,
                   recommended_discount, campaign_type, expected_demand_units,
                   estimated_revenue AS estimated_revenue_inr,
                   estimated_profit AS estimated_profit_inr,
                   'INR' AS currency_code,
                   post_discount_margin_pct,
                   available_stock, inventory_risk, constraint_status, suitability_score, confidence_score
            FROM recommendations
            ORDER BY suitability_score DESC
            """
        ).fetchall()

    output = io.StringIO()
    writer = csv.writer(output)
    if rows:
        writer.writerow(rows[0].keys())
        for r in rows:
            writer.writerow(list(r))
    else:
        writer.writerow(["No recommendations generated"])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=retailpulse_india_recommendations_inr.csv"},
    )


@router.get("/data/quality")
def data_quality() -> Dict[str, Any]:
    with db_session() as conn:
        dq = conn.execute("SELECT * FROM data_quality_summary WHERE id = 1").fetchone()
        runs = [dict(r) for r in conn.execute("SELECT * FROM model_runs ORDER BY run_id DESC LIMIT 8").fetchall()]
        return {
            "quality": dict(dq) if dq else {},
            "model_runs": runs,
        }


@router.get("/data/sample")
def download_sample_csv():
    sample = (
        "InvoiceNo,StockCode,Description,Quantity,InvoiceDate,UnitPrice,CustomerID,City\n"
        "INV-IN-99001,IND-DEMO01,Boat Airdopes ANC Wireless Earbuds (Midnight Black),2,2026-12-01 10:30:00,1999.00,99001,Bengaluru\n"
        "INV-IN-99002,IND-DEMO04,Kanchipuram Cotton-Silk Festive Saree (Zari Border),1,2026-12-02 14:15:00,4499.00,99002,Chennai\n"
        "INV-IN-99003,IND1001,Aashirvaad Superior MP Atta (5 kg),3,2026-12-03 09:45:00,295.00,99003,Vijayawada\n"
    )
    return StreamingResponse(
        iter([sample]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=sample_indian_retail_transactions.csv"},
    )


@router.post("/data/upload")
async def upload_csv(file: UploadFile = File(...)) -> Dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported.")

    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 5MB upload limit.")

    try:
        df = pd.read_csv(io.BytesIO(content))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid CSV format: {exc}")

    required = {"InvoiceNo", "StockCode", "Description", "Quantity", "UnitPrice"}
    missing_cols = required - set(df.columns)
    if missing_cols:
        raise HTTPException(
            status_code=400,
            detail=f"Missing required columns: {sorted(missing_cols)}. Required: {sorted(required)}",
        )

    total_rows = len(df)
    missing_cells = int(df.isna().sum().sum())
    dup_rows = int(df.duplicated().sum())
    df_clean = df.drop_duplicates().copy()
    df_clean["Quantity"] = pd.to_numeric(df_clean["Quantity"], errors="coerce").fillna(0).astype(int)
    df_clean["UnitPrice"] = pd.to_numeric(df_clean["UnitPrice"], errors="coerce").fillna(0.0).astype(float)
    valid_df = df_clean[(df_clean["Quantity"] > 0) & (df_clean["UnitPrice"] > 0)]

    now_iso = datetime.now(timezone.utc).isoformat()
    inserted = 0
    with db_session() as conn:
        for _, row in valid_df.head(500).iterrows():
            sc = str(row["StockCode"]).strip().upper()
            pid = f"SKU-{sc}"
            inv = str(row["InvoiceNo"]).strip()
            qty = int(row["Quantity"])
            price = round(float(row["UnitPrice"]), 2)
            dt_str = str(row.get("InvoiceDate", now_iso[:10]))[:10]
            conn.execute(
                """
                INSERT OR IGNORE INTO products (
                    product_id, stock_code, name, category, unit_price, unit_cost, margin_pct,
                    popularity_score, total_units_sold, total_revenue, demand_trend,
                    seasonality_index, discount_elasticity, data_source
                ) VALUES (?, ?, ?, 'Grocery & FMCG', ?, ?, 32.0, 50.0, ?, ?, 'Rising', 1.15, 1.4, 'uploaded_csv')
                """,
                (pid, sc, str(row["Description"])[:80], price, round(price * 0.68, 2), qty, round(qty * price, 2)),
            )
            conn.execute(
                """
                INSERT INTO transactions (
                    invoice_no, customer_id, product_id, location_id, quantity,
                    unit_price, line_total, tx_date, tx_month, data_source
                ) VALUES (?, 'CUST-UPLOADED', ?, 'LOC-AP-VJA', ?, ?, ?, ?, ?, 'uploaded_csv')
                """,
                (inv, pid, qty, price, round(qty * price, 2), dt_str, dt_str[:7]),
            )
            inserted += 1

    refresh_summary = refresh_all_models(trigger_source="csv_upload_auto_refresh")

    return {
        "filename": file.filename,
        "total_rows": total_rows,
        "valid_rows": len(valid_df),
        "inserted_rows": inserted,
        "missing_cells_detected": missing_cells,
        "duplicates_removed": dup_rows,
        "preview": valid_df.head(8).fillna("").to_dict(orient="records"),
        "ai_refresh": refresh_summary,
    }


@router.get("/festivals")
def list_festivals() -> Dict[str, Any]:
    with db_session() as conn:
        rows = [dict(r) for r in conn.execute("SELECT * FROM festivals ORDER BY start_date ASC").fetchall()]
        return {"items": rows}


@router.post("/festivals")
def create_festival(payload: FestivalCreate) -> Dict[str, Any]:
    with db_session() as conn:
        cur = conn.execute(
            """
            INSERT INTO festivals (
                name, season_type, start_date, end_date, target_states,
                key_categories, demand_boost_pct, notes, is_active, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'indian_calendar_config')
            """,
            (
                payload.name,
                payload.season_type,
                payload.start_date,
                payload.end_date,
                payload.target_states,
                payload.key_categories,
                payload.demand_boost_pct,
                payload.notes,
                1 if payload.is_active else 0,
            ),
        )
        row = conn.execute("SELECT * FROM festivals WHERE festival_id = ?", (cur.lastrowid,)).fetchone()
        return {"status": "created", "festival": dict(row)}


@router.put("/festivals/{festival_id}")
def update_festival(festival_id: int, payload: FestivalCreate) -> Dict[str, Any]:
    with db_session() as conn:
        cur = conn.execute(
            """
            UPDATE festivals
            SET name = ?, season_type = ?, start_date = ?, end_date = ?,
                target_states = ?, key_categories = ?, demand_boost_pct = ?,
                notes = ?, is_active = ?
            WHERE festival_id = ?
            """,
            (
                payload.name,
                payload.season_type,
                payload.start_date,
                payload.end_date,
                payload.target_states,
                payload.key_categories,
                payload.demand_boost_pct,
                payload.notes,
                1 if payload.is_active else 0,
                festival_id,
            ),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Festival not found")
        row = conn.execute("SELECT * FROM festivals WHERE festival_id = ?", (festival_id,)).fetchone()
        return {"status": "updated", "festival": dict(row)}


@router.delete("/festivals/{festival_id}")
def delete_festival(festival_id: int) -> Dict[str, Any]:
    with db_session() as conn:
        cur = conn.execute("DELETE FROM festivals WHERE festival_id = ?", (festival_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Festival not found")
        return {"status": "deleted", "festival_id": festival_id}


@router.get("/settings")
def get_settings() -> Dict[str, Any]:
    with db_session() as conn:
        return get_settings_dict(conn)


@router.put("/settings")
def update_settings(payload: SettingsUpdate) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    data = payload.model_dump()
    with db_session() as conn:
        for k, v in data.items():
            conn.execute(
                """
                INSERT INTO ai_settings (key, value, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (k, json.dumps(v), now_iso),
            )
    refresh_summary = refresh_all_models(trigger_source="settings_threshold_change")
    return {"status": "updated", "settings": data, "ai_refresh": refresh_summary}


@router.get("/alerts")
def list_alerts() -> Dict[str, Any]:
    with db_session() as conn:
        rows = [dict(r) for r in conn.execute("SELECT * FROM alerts ORDER BY alert_id DESC LIMIT 30").fetchall()]
        return {"items": rows}
