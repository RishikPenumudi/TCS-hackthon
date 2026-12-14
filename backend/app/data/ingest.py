import hashlib
import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np
import openpyxl

from app.core.config import DEFAULT_SETTINGS, RAW_DATA_PATH
from app.core.database import db_session, init_db

CATEGORY_RULES = [
    ("Lighting & Candles", ["CANDLE", "LANTERN", "T-LIGHT", "TEALIGHT", "LAMP", "LIGHT", "HOLDER"]),
    ("Kitchen & Dining", ["MUG", "CUP", "TEA", "COFFEE", "PLATE", "BOWL", "CAKE", "KITCHEN", "TIN", "JAR", "CUTLERY", "BOTTLE", "NAPKIN"]),
    ("Home Decor", ["HEART", "CLOCK", "FRAME", "SIGN", "DOOR", "WALL", "VASE", "CUSHION", "MIRROR", "WREATH", "ORNAMENT", "WOODEN"]),
    ("Bags & Accessories", ["BAG", "POUCH", "PURSE", "TOTE", "UMBRELLA", "SCARF", "JEWELLERY", "KEYRING", "LUNCH"]),
    ("Gifts & Seasonal", ["CHRISTMAS", "XMAS", "GIFT", "WRAP", "RIBBON", "CARD", "PARTY", "BUNTING", "BALLOON", "TREE", "STAR", "SANTA"]),
    ("Stationery & Craft", ["NOTEBOOK", "PEN", "PENCIL", "TAPE", "STICKER", "CRAFT", "PAPER", "STAMP", "BOX"]),
    ("Garden & Outdoor", ["GARDEN", "PLANT", "POT", "BIRD", "FLOWER", "SEED", "WATERING"]),
]

LOCATIONS = [
    ("LOC-UK-LON", "London Flagship & E-Com Hub", "United Kingdom", "Omnichannel", 1.25),
    ("LOC-UK-MAN", "Manchester North Distribution", "United Kingdom", "Regional Warehouse", 1.05),
    ("LOC-EU-PAR", "Paris Retail & Fulfilment", "France", "Store + E-Com", 0.95),
    ("LOC-EU-BER", "Berlin Central Store", "Germany", "Regional Store", 0.90),
    ("LOC-NA-NYC", "New York Metro Flagship", "United States", "Omnichannel", 1.15),
    ("LOC-AP-BLR", "Bengaluru Omnichannel Hub", "India", "Omnichannel", 1.10),
]

COUNTRY_TO_LOC = {
    "United Kingdom": "LOC-UK-LON",
    "EIRE": "LOC-UK-MAN",
    "France": "LOC-EU-PAR",
    "Belgium": "LOC-EU-PAR",
    "Spain": "LOC-EU-PAR",
    "Portugal": "LOC-EU-PAR",
    "Germany": "LOC-EU-BER",
    "Netherlands": "LOC-EU-BER",
    "Switzerland": "LOC-EU-BER",
    "Austria": "LOC-EU-BER",
    "USA": "LOC-NA-NYC",
    "Canada": "LOC-NA-NYC",
    "India": "LOC-AP-BLR",
    "Australia": "LOC-AP-BLR",
    "Japan": "LOC-AP-BLR",
    "Singapore": "LOC-AP-BLR",
}


def anonymize_customer_id(raw_id: Any) -> str:
    digest = hashlib.sha256(f"retailpulse_salt_{raw_id}".encode("utf-8")).hexdigest()[:8].upper()
    return f"CUST-{digest}"


def categorize_product(description: str) -> str:
    upper = description.upper()
    for category, keywords in CATEGORY_RULES:
        if any(kw in upper for kw in keywords):
            return category
    return "General Merchandise"


def _seed_settings(conn) -> None:
    now = datetime.now(timezone.utc).isoformat()
    for k, v in DEFAULT_SETTINGS.items():
        conn.execute(
            """
            INSERT OR IGNORE INTO ai_settings (key, value, updated_at)
            VALUES (?, ?, ?)
            """,
            (k, json.dumps(v), now),
        )


def _ingest_uci_excel(max_real_products: int = 1150, max_real_tx: int = 175000) -> Dict[str, Any]:
    wb = openpyxl.load_workbook(str(RAW_DATA_PATH), read_only=True, data_only=True)
    ws = wb.active

    raw_rows = 0
    removed_cancelled = 0
    removed_missing_customer = 0
    removed_invalid_price_qty = 0
    duplicates_removed = 0

    seen_keys = set()
    clean_rows: List[Tuple[str, str, str, int, str, float, str, str]] = []
    prod_counts: Counter = Counter()
    prod_meta: Dict[str, Tuple[str, List[float]]] = {}

    rows_iter = ws.iter_rows(values_only=True)
    header = next(rows_iter, None)
    if not header:
        raise ValueError("UCI Excel file is empty")

    for row in rows_iter:
        raw_rows += 1
        inv, stock_code, desc, qty, inv_date, unit_price, cust_id, country = row[:8]

        if inv is None or stock_code is None or desc is None or inv_date is None:
            removed_invalid_price_qty += 1
            continue

        inv_str = str(inv).strip()
        if inv_str.startswith("C"):
            removed_cancelled += 1
            continue

        if cust_id is None or str(cust_id).strip() == "":
            removed_missing_customer += 1
            continue

        try:
            qty_int = int(qty)
            price_flt = float(unit_price)
        except (TypeError, ValueError):
            removed_invalid_price_qty += 1
            continue

        if qty_int <= 0 or price_flt <= 0 or price_flt > 2500:
            removed_invalid_price_qty += 1
            continue

        sc = str(stock_code).strip().upper()
        if sc in {"POST", "DOT", "M", "BANK CHARGES", "PADS", "C2", "CRUK"}:
            removed_invalid_price_qty += 1
            continue

        dedup_key = (inv_str, sc, qty_int, round(price_flt, 2))
        if dedup_key in seen_keys:
            duplicates_removed += 1
            continue
        seen_keys.add(dedup_key)

        if isinstance(inv_date, datetime):
            dt_str = inv_date.strftime("%Y-%m-%d %H:%M:%S")
        else:
            dt_str = str(inv_date)[:19]

        desc_clean = " ".join(str(desc).strip().split()).title()
        cust_clean = str(int(float(cust_id))) if isinstance(cust_id, (int, float)) else str(cust_id).strip()
        country_clean = str(country or "United Kingdom").strip()

        clean_rows.append((inv_str, sc, desc_clean, qty_int, dt_str, round(price_flt, 2), cust_clean, country_clean))
        prod_counts[sc] += 1
        if sc not in prod_meta:
            prod_meta[sc] = (desc_clean, [price_flt])
        elif len(prod_meta[sc][1]) < 20:
            prod_meta[sc][1].append(price_flt)

    wb.close()

    top_codes = {code for code, _ in prod_counts.most_common(max_real_products)}
    filtered_rows = [r for r in clean_rows if r[1] in top_codes]
    if len(filtered_rows) > max_real_tx:
        filtered_rows = filtered_rows[-max_real_tx:]

    return {
        "stats": {
            "raw_rows": raw_rows,
            "valid_rows": len(clean_rows),
            "removed_cancelled": removed_cancelled,
            "removed_missing_customer": removed_missing_customer,
            "removed_invalid_price_qty": removed_invalid_price_qty,
            "duplicates_removed": duplicates_removed,
        },
        "rows": filtered_rows,
        "prod_meta": prod_meta,
        "top_codes": top_codes,
    }


def _generate_synthetic_fallback() -> Dict[str, Any]:
    rng = np.random.default_rng(42)
    categories = [c for c, _ in CATEGORY_RULES] + ["General Merchandise"]
    rows = []
    prod_meta = {}
    base_date = datetime(2025, 1, 1)

    for i in range(650):
        sc = f"SYN{1000 + i}"
        cat = categories[i % len(categories)]
        desc = f"{cat.split()[0]} Essential Item {i + 1}"
        price = round(float(rng.uniform(4.5, 85.0)), 2)
        prod_meta[sc] = (desc, [price])

    for inv_idx in range(28000):
        inv_no = f"59{inv_idx:05d}"
        cust = str(10000 + int(rng.integers(0, 5200)))
        country = ["United Kingdom", "France", "Germany", "USA", "India"][int(rng.integers(0, 5))]
        day_offset = int(rng.integers(0, 365))
        dt = (base_date + timedelta(days=day_offset)).strftime("%Y-%m-%d 12:00:00")
        basket_size = int(rng.integers(1, 5))
        for _ in range(basket_size):
            sc = f"SYN{1000 + int(rng.integers(0, 650))}"
            desc, prices = prod_meta[sc]
            qty = int(rng.integers(1, 12))
            rows.append((inv_no, sc, desc, qty, dt, prices[0], cust, country))

    return {
        "stats": {
            "raw_rows": len(rows),
            "valid_rows": len(rows),
            "removed_cancelled": 0,
            "removed_missing_customer": 0,
            "removed_invalid_price_qty": 0,
            "duplicates_removed": 0,
        },
        "rows": rows,
        "prod_meta": prod_meta,
        "top_codes": set(prod_meta.keys()),
        "is_fallback": True,
    }


def ingest_data(force: bool = False) -> Dict[str, Any]:
    init_db()
    with db_session() as conn:
        existing = conn.execute("SELECT COUNT(*) AS cnt FROM products").fetchone()["cnt"]
        if existing > 0 and not force:
            return {"status": "already_loaded", "products": existing}

        for tbl in [
            "alerts",
            "model_runs",
            "recommendations",
            "forecasts",
            "affinity_rules",
            "campaigns",
            "transactions",
            "inventory",
            "customers",
            "products",
            "locations",
            "data_quality_summary",
        ]:
            conn.execute(f"DELETE FROM {tbl}")
        _seed_settings(conn)

    rng = np.random.default_rng(42)
    used_uci = RAW_DATA_PATH.exists()
    if used_uci:
        try:
            parsed = _ingest_uci_excel()
            source_tag = "real_uci"
            source_note = (
                "Primary transactions, customers, and product catalog derived from UCI Online Retail Dataset "
                "(real historical UK/international retail transactions). Inventory levels, unit costs/margins, "
                "regional hubs, discount elasticity, and campaign history are simulated operational layers."
            )
        except Exception as exc:
            parsed = _generate_synthetic_fallback()
            used_uci = False
            source_tag = "synthetic_sim"
            source_note = f"Synthetic fallback activated ({exc})."
    else:
        parsed = _generate_synthetic_fallback()
        source_tag = "synthetic_sim"
        source_note = "UCI dataset not found; deterministic synthetic retail dataset generated."

    rows = parsed["rows"]
    prod_meta = parsed["prod_meta"]
    stats = parsed["stats"]

    # Build products from transactions
    prod_sales: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {"units": 0, "rev": 0.0, "prices": [], "monthly": Counter(), "dates": []}
    )
    cust_agg: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {
            "invoices": set(),
            "rev": 0.0,
            "dates": [],
            "cats": Counter(),
            "country": "United Kingdom",
        }
    )

    tx_records: List[Tuple[Any, ...]] = []
    max_date_str = "2011-12-09"
    for inv, sc, desc, qty, dt_str, price, cust_raw, country in rows:
        date_only = dt_str[:10]
        if date_only > max_date_str:
            max_date_str = date_only
        month_only = dt_str[:7]
        line_total = round(qty * price, 2)
        anon_id = anonymize_customer_id(cust_raw)
        loc_id = COUNTRY_TO_LOC.get(country, "LOC-UK-LON")
        cat = categorize_product(desc)

        prod_sales[sc]["units"] += qty
        prod_sales[sc]["rev"] += line_total
        if len(prod_sales[sc]["prices"]) < 30:
            prod_sales[sc]["prices"].append(price)
        prod_sales[sc]["monthly"][month_only] += qty

        cust_agg[anon_id]["invoices"].add(inv)
        cust_agg[anon_id]["rev"] += line_total
        cust_agg[anon_id]["dates"].append(date_only)
        cust_agg[anon_id]["cats"][cat] += qty
        cust_agg[anon_id]["country"] = country

        tx_records.append((inv, anon_id, f"SKU-{sc}", loc_id, qty, price, line_total, date_only, month_only, source_tag))

    max_dt = datetime.strptime(max_date_str, "%Y-%m-%d")

    # Augment with synthetic omnichannel customers & regional transactions to hit 5,100+ customers and cover all 6 hubs
    synthetic_cust_count = 0
    real_cust_count = len(cust_agg)
    target_min_customers = 5150
    all_product_codes = list(prod_sales.keys())

    if real_cust_count < target_min_customers and all_product_codes:
        needed = target_min_customers - real_cust_count
        synthetic_cust_count = needed
        loc_choices = [loc[0] for loc in LOCATIONS]
        country_by_loc = {loc[0]: loc[2] for loc in LOCATIONS}

        for idx in range(needed):
            anon_id = f"CUST-SIM{idx + 1:04d}"
            loc_id = loc_choices[idx % len(loc_choices)]
            country = country_by_loc[loc_id]
            n_orders = int(rng.integers(1, 7))
            for o_i in range(n_orders):
                inv = f"SIM-{idx:04d}-{o_i}"
                days_ago = int(rng.integers(1, 320))
                tx_dt = (max_dt - timedelta(days=days_ago)).strftime("%Y-%m-%d")
                tx_mo = tx_dt[:7]
                sc = all_product_codes[int(rng.integers(0, min(len(all_product_codes), 400)))]
                desc = prod_meta[sc][0]
                price = round(float(np.median(prod_sales[sc]["prices"])), 2)
                qty = int(rng.integers(1, 8))
                line_total = round(qty * price, 2)
                cat = categorize_product(desc)

                prod_sales[sc]["units"] += qty
                prod_sales[sc]["rev"] += line_total
                prod_sales[sc]["monthly"][tx_mo] += qty

                cust_agg[anon_id]["invoices"].add(inv)
                cust_agg[anon_id]["rev"] += line_total
                cust_agg[anon_id]["dates"].append(tx_dt)
                cust_agg[anon_id]["cats"][cat] += qty
                cust_agg[anon_id]["country"] = country

                tx_records.append(
                    (inv, anon_id, f"SKU-{sc}", loc_id, qty, price, line_total, tx_dt, tx_mo, "synthetic_sim")
                )

    # Insert locations
    location_rows = [(l[0], l[1], l[2], l[3], l[4], "synthetic_sim") for l in LOCATIONS]

    # Build product catalog with simulated margins/costs/trends
    product_rows = []
    max_units = max((v["units"] for v in prod_sales.values()), default=1)
    product_price_map: Dict[str, Tuple[str, str, float, float, float, float]] = {}

    for sc, agg in prod_sales.items():
        pid = f"SKU-{sc}"
        desc = prod_meta[sc][0] if sc in prod_meta else f"Product {sc}"
        cat = categorize_product(desc)
        unit_price = round(float(np.median(agg["prices"])) if agg["prices"] else 12.0, 2)
        unit_price = max(1.0, unit_price)
        margin_pct = round(float(rng.uniform(22.0, 56.0)), 1)
        unit_cost = round(unit_price * (1.0 - margin_pct / 100.0), 2)
        pop_score = round(min(100.0, (agg["units"] / max_units) * 100.0 * 3.2), 1)

        months_sorted = sorted(agg["monthly"].keys())
        if len(months_sorted) >= 4:
            early = sum(agg["monthly"][m] for m in months_sorted[: len(months_sorted) // 2])
            late = sum(agg["monthly"][m] for m in months_sorted[len(months_sorted) // 2 :])
            ratio = (late + 1) / (early + 1)
            trend = "Rising" if ratio > 1.22 else ("Declining" if ratio < 0.78 else "Stable")
        else:
            trend = "Stable"

        seas_idx = round(float(rng.uniform(0.95, 1.45) if cat in {"Gifts & Seasonal", "Lighting & Candles"} else rng.uniform(0.85, 1.25)), 2)
        elasticity = round(float(rng.uniform(1.05, 1.85)), 2)

        product_rows.append(
            (
                pid,
                sc,
                desc,
                cat,
                unit_price,
                unit_cost,
                margin_pct,
                pop_score,
                int(agg["units"]),
                round(agg["rev"], 2),
                trend,
                seas_idx,
                elasticity,
                source_tag,
            )
        )
        product_price_map[pid] = (desc, cat, unit_price, unit_cost, margin_pct, seas_idx)

    # Inject/Ensure 4 explicit Hackathon Demo Showcase Products so every scenario in Section 13 is vivid and deterministic
    demo_products = [
        ("SKU-DEMO-RISE", "DEMO01", "Artisan Ceramic Tea Light Lantern Set", "Lighting & Candles", 28.00, 15.40, 45.0, 94.5, 4820, 134960.0, "Rising", 1.38, 1.65, "synthetic_sim"),
        ("SKU-DEMO-LOW", "DEMO02", "Nordic Copper French Press Kettle", "Kitchen & Dining", 46.00, 26.22, 43.0, 89.2, 3610, 166060.0, "Rising", 1.22, 1.55, "synthetic_sim"),
        ("SKU-DEMO-MARGIN", "DEMO03", "Everyday Value Glass Storage Trio", "Kitchen & Dining", 18.00, 14.94, 17.0, 82.0, 5240, 94320.0, "Stable", 1.04, 1.35, "synthetic_sim"),
        ("SKU-DEMO-SEASON", "DEMO04", "Heritage Festive Gift Hamper Box", "Gifts & Seasonal", 54.00, 31.32, 42.0, 91.8, 3950, 213300.0, "Rising", 1.48, 1.72, "synthetic_sim"),
    ]
    for dp in demo_products:
        product_rows.append(dp)
        product_price_map[dp[0]] = (dp[2], dp[3], dp[4], dp[5], dp[6], dp[11])
        # Add realistic 12-month history for demo products so forecasts & charts look awesome
        for m_offset in range(12):
            m_dt = max_dt - timedelta(days=30 * (11 - m_offset))
            base_qty = int(180 + (m_offset * 18 if dp[10] == "Rising" else 0) + int(rng.integers(5, 35)))
            for loc in LOCATIONS[:3]:
                tx_dt = (m_dt + timedelta(days=int(rng.integers(0, 25)))).strftime("%Y-%m-%d")
                tx_records.append(
                    (
                        f"DEMO-{dp[1]}-{m_offset}-{loc[0]}",
                        "CUST-SIM0001" if synthetic_cust_count > 0 else next(iter(cust_agg.keys())),
                        dp[0],
                        loc[0],
                        max(1, base_qty // 10),
                        dp[4],
                        round(max(1, base_qty // 10) * dp[4], 2),
                        tx_dt,
                        tx_dt[:7],
                        "synthetic_sim",
                    )
                )

    # Build customers rows (initial placeholder segment; ML KMeans will assign final clusters & segments)
    customer_rows = []
    for cid, agg in cust_agg.items():
        last_dt_str = max(agg["dates"]) if agg["dates"] else max_date_str
        last_dt = datetime.strptime(last_dt_str, "%Y-%m-%d")
        recency = max(1, (max_dt - last_dt).days)
        freq = len(agg["invoices"])
        monetary = round(float(agg["rev"]), 2)
        aov = round(monetary / max(1, freq), 2)
        clv = round(monetary * (1.15 + min(1.5, freq * 0.08)), 2)
        pref_cat = agg["cats"].most_common(1)[0][0] if agg["cats"] else "Home Decor"
        loc_id = COUNTRY_TO_LOC.get(agg["country"], "LOC-UK-LON")
        disc_sens = round(float(rng.uniform(0.25, 0.92)), 2)
        c_source = "synthetic_sim" if cid.startswith("CUST-SIM") else source_tag
        customer_rows.append(
            (
                cid,
                cid,
                agg["country"],
                loc_id,
                recency,
                freq,
                monetary,
                aov,
                clv,
                "Pending",
                0,
                pref_cat,
                disc_sens,
                last_dt_str,
                c_source,
            )
        )

    # Build inventory records across locations (top 400 products x 6 locations + demo products)
    now_iso = datetime.now(timezone.utc).isoformat()
    inventory_rows = []
    demo_stock_overrides = {
        "SKU-DEMO-RISE": (680, 35, 110, 180, 14.5),
        "SKU-DEMO-LOW": (14, 6, 45, 75, 9.8),
        "SKU-DEMO-MARGIN": (520, 20, 90, 150, 11.2),
        "SKU-DEMO-SEASON": (490, 30, 100, 160, 13.0),
    }

    sorted_prods = sorted(product_rows, key=lambda x: x[8], reverse=True)
    tracked_prods = sorted_prods[:450] + [p for p in product_rows if p[0].startswith("SKU-DEMO-")]
    seen_inv_pairs = set()

    for prod in tracked_prods:
        pid = prod[0]
        total_units = max(30, prod[8])
        for loc_id, _, _, _, mult in LOCATIONS:
            if (pid, loc_id) in seen_inv_pairs:
                continue
            seen_inv_pairs.add((pid, loc_id))

            if pid in demo_stock_overrides and loc_id == "LOC-UK-LON":
                avail, resv, safety, reorder, daily_d = demo_stock_overrides[pid]
            else:
                daily_d = round(max(0.4, (total_units / 365.0) * mult * 0.25), 2)
                safety = int(max(8, round(daily_d * 7)))
                reorder = int(round(safety * 1.6))
                roll = float(rng.random())
                if roll < 0.04:
                    avail = 0
                elif roll < 0.16:
                    avail = int(max(2, round(safety * rng.uniform(0.25, 0.85))))
                elif roll < 0.85:
                    avail = int(max(reorder + 10, round(daily_d * rng.uniform(22, 65))))
                else:
                    avail = int(round(daily_d * rng.uniform(95, 160)))
                resv = int(min(avail, round(avail * rng.uniform(0.02, 0.12))))

            cov_days = round(avail / max(0.25, daily_d), 1)
            if avail <= 0:
                status = "Out of Stock"
            elif avail < safety:
                status = "Critical"
            elif avail < reorder:
                status = "Low Stock"
            elif cov_days > 90:
                status = "Overstock"
            else:
                status = "Healthy"

            inventory_rows.append(
                (pid, loc_id, avail, resv, safety, reorder, daily_d, cov_days, status, now_iso, "synthetic_sim")
            )

    # Preload realistic historical & active campaigns for Demo & Performance Monitoring
    demo_campaigns = [
        ("Winter Lantern Loyalty Boost", "SKU-DEMO-RISE", "Artisan Ceramic Tea Light Lantern Set", "Champions", "LOC-UK-LON", "London Flagship & E-Com Hub", 10.0, "Targeted Segment Promo", "2026-11-15", "2026-12-10", "Completed", 420, 10584.0, 4116.0, 468, 11793.6, "Marketing Manager", "Retail Business Manager", "Strong conversion (+11.4% above modeled forecast).", now_iso, now_iso, "platform_workflow"),
        ("Festive Hamper Early Access", "SKU-DEMO-SEASON", "Heritage Festive Gift Hamper Box", "High Value", "LOC-UK-LON", "London Flagship & E-Com Hub", 12.0, "Seasonal Bundle Offer", "2026-12-01", "2026-12-28", "Active", 310, 14731.2, 5022.0, 215, 10216.8, "Marketing Manager", "Retail Business Manager", "Approved for holiday peak; inventory buffer verified.", now_iso, now_iso, "platform_workflow"),
        ("Q4 Home Decor Clearance", "SKU-85123A", "White Hanging Heart T-Light Holder", "Price Sensitive", "LOC-UK-MAN", "Manchester North Distribution", 15.0, "Volume Clearance", "2026-12-16", "2026-12-30", "Pending Approval", 280, 6069.0, 1890.0, None, None, "Marketing Manager", None, "Awaiting Retail Business Manager sign-off.", now_iso, now_iso, "platform_workflow"),
        ("New York VIP Re-Engagement", "SKU-DEMO-RISE", "Artisan Ceramic Tea Light Lantern Set", "At Risk", "LOC-NA-NYC", "New York Metro Flagship", 15.0, "Win-Back Personalized Offer", "2026-12-20", "2027-01-05", "Draft", 190, 4522.0, 1596.0, None, None, "Marketing Manager", None, "Draft saved from AI Promotion Studio.", now_iso, now_iso, "platform_workflow"),
    ]

    with db_session() as conn:
        conn.executemany(
            "INSERT INTO locations (location_id, name, region, channel, demand_multiplier, data_source) VALUES (?, ?, ?, ?, ?, ?)",
            location_rows,
        )
        conn.executemany(
            """
            INSERT INTO products (
                product_id, stock_code, name, category, unit_price, unit_cost, margin_pct,
                popularity_score, total_units_sold, total_revenue, demand_trend,
                seasonality_index, discount_elasticity, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            product_rows,
        )
        conn.executemany(
            """
            INSERT INTO customers (
                customer_id, anon_label, country, location_id, recency_days, frequency,
                monetary_value, avg_order_value, clv_estimate, segment, cluster_id,
                preferred_category, discount_sensitivity, last_purchase_date, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            customer_rows,
        )
        conn.executemany(
            """
            INSERT INTO inventory (
                product_id, location_id, available_stock, reserved_stock, safety_stock,
                reorder_point, avg_daily_demand, stock_coverage_days, status, last_updated, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            inventory_rows,
        )
        conn.executemany(
            """
            INSERT INTO transactions (
                invoice_no, customer_id, product_id, location_id, quantity,
                unit_price, line_total, tx_date, tx_month, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            tx_records,
        )
        conn.executemany(
            """
            INSERT INTO campaigns (
                name, product_id, product_name, target_segment, location_id, location_name,
                discount_pct, campaign_type, start_date, end_date, status,
                projected_units, projected_revenue, projected_profit, actual_units, actual_revenue,
                created_by_role, approved_by_role, decision_notes, created_at, updated_at, data_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            demo_campaigns,
        )
        conn.execute(
            """
            INSERT INTO data_quality_summary (
                id, raw_rows, valid_rows, removed_cancelled, removed_missing_customer,
                removed_invalid_price_qty, duplicates_removed, real_tx_count, synthetic_tx_count,
                real_customer_count, synthetic_customer_count, product_count, last_ingested_at, source_note
            ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                stats["raw_rows"],
                stats["valid_rows"],
                stats["removed_cancelled"],
                stats["removed_missing_customer"],
                stats["removed_invalid_price_qty"],
                stats["duplicates_removed"],
                sum(1 for t in tx_records if t[9] == "real_uci"),
                sum(1 for t in tx_records if t[9] == "synthetic_sim"),
                real_cust_count,
                synthetic_cust_count,
                len(product_rows),
                now_iso,
                source_note,
            ),
        )

    return {
        "status": "ingested",
        "used_uci": used_uci,
        "customers": len(customer_rows),
        "products": len(product_rows),
        "transactions": len(tx_records),
        "inventory_records": len(inventory_rows),
    }
