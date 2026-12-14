import json
import threading
import time
import urllib.error
import urllib.request
import uuid

import uvicorn
from app.main import app

BASE = "http://127.0.0.1:8765"


def req(method: str, path: str, body=None):
    url = BASE + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=15) as resp:
            raw = resp.read().decode("utf-8")
            try:
                return resp.status, json.loads(raw)
            except json.JSONDecodeError:
                return resp.status, raw
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw


def upload_file(path: str, filename: str, content: bytes):
    boundary = uuid.uuid4().hex
    parts = [
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\nContent-Type: text/csv\r\n\r\n".encode("utf-8"),
        content,
        f"\r\n--{boundary}--\r\n".encode("utf-8"),
    ]
    data = b"".join(parts)
    r = urllib.request.Request(
        BASE + path,
        data=data,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8"))


def run_all_tests():
    config = uvicorn.Config(app, host="127.0.0.1", port=8765, log_level="warning")
    server = uvicorn.Server(config)
    t = threading.Thread(target=server.run, daemon=True)
    t.start()

    for _ in range(40):
        try:
            code, _ = req("GET", "/api/health")
            if code == 200:
                break
        except Exception:
            time.sleep(0.25)

    try:
        # 1. Health & Static Frontend
        code, h = req("GET", "/api/health")
        assert code == 200 and h["status"] == "ok", h

        code, root_html = req("GET", "/")
        assert code == 200 and "RetailPulse AI" in root_html

        # 2. Dashboard Summary (INR + India KPIs)
        code, dash = req("GET", "/api/dashboard/summary")
        assert code == 200
        assert dash["currency"] == "INR"
        assert dash["kpis"]["active_customers"] >= 5000
        assert dash["kpis"]["total_products"] >= 500
        assert len(dash["revenue_trend"]) > 0
        assert len(dash["regional_demand"]) > 0
        assert len(dash["upcoming_festivals"]) > 0

        # 3. Customers & Segments + State Filter
        code, seg_res = req("GET", "/api/customers/segments")
        assert code == 200 and len(seg_res["segments"]) == 8

        code, cust_res = req("GET", "/api/customers?segment=Champions&state=Telangana&page=1&page_size=10")
        assert code == 200 and len(cust_res["items"]) > 0
        assert all(c["state"] == "Telangana" for c in cust_res["items"])

        # 4. Products & Affinity
        code, prod_res = req("GET", "/api/products?page=1&page_size=10")
        assert code == 200 and len(prod_res["items"]) == 10

        code, aff_res = req("GET", "/api/products/affinity")
        assert code == 200 and len(aff_res["rules"]) > 0

        # 5. Inventory & South India City/State Filters
        code, inv_res = req("GET", "/api/inventory?state=Andhra+Pradesh&page=1&page_size=10")
        assert code == 200 and len(inv_res["locations"]) >= 34 and len(inv_res["states"]) == 5
        assert all(i["state"] == "Andhra Pradesh" for i in inv_res["items"])

        code, risk_res = req("GET", "/api/inventory/risks")
        assert code == 200 and len(risk_res["stockout_risks"]) > 0

        # 6. Forecast & Festivals Calendar
        code, fc = req("GET", "/api/forecast?product_id=SKU-DEMO-RISE")
        assert code == 200 and len(fc["series"]) > 5 and fc["selected_product"]["mape_pct"] > 0

        code, fest_res = req("GET", "/api/festivals")
        assert code == 200 and len(fest_res["items"]) >= 15

        # 7. AI Recommendations & Guardrail Verification (INR)
        code, rec_res = req("GET", "/api/recommendations")
        assert code == 200
        recs = rec_res["items"]
        demo_rise = next(x for x in recs if x["product_id"] == "SKU-DEMO-RISE")
        demo_low = next(x for x in recs if x["product_id"] == "SKU-DEMO-LOW")
        demo_margin = next(x for x in recs if x["product_id"] == "SKU-DEMO-MARGIN")

        assert demo_rise["constraint_status"] == "APPROVED_FEASIBLE"
        assert "₹" in demo_rise["if_ignored_risk"]
        assert "£" not in demo_rise["reason_summary"] and "€" not in demo_rise["reason_summary"]
        assert demo_low["constraint_status"] == "BLOCKED_BY_GUARDRAIL"
        assert demo_low["recommended_discount"] == 0.0
        assert demo_margin["constraint_status"] == "BLOCKED_BY_GUARDRAIL"

        # 8. Scenario Simulator (INR)
        code, sim = req(
            "POST",
            "/api/scenarios/simulate",
            {"product_id": "SKU-DEMO-RISE", "location_id": "LOC-KA-BLR", "target_segment": "Champions", "duration_days": 14},
        )
        assert code == 200 and len(sim["scenarios"]) == 6 and sim["recommended_optimal_discount"] is not None

        # 9. Campaign Creation + Role-Authorized Approval Workflow
        code, _ = req(
            "POST",
            "/api/campaigns",
            {
                "name": "Invalid Deep Margin Promo",
                "product_id": "SKU-DEMO-MARGIN",
                "target_segment": "Price Sensitive",
                "location_id": "LOC-AP-VJA",
                "discount_pct": 15.0,
                "start_date": "2026-12-18",
                "end_date": "2026-12-28",
                "created_by_role": "Marketing Manager",
                "submit_for_approval": True,
            },
        )
        assert code == 400

        code, good_camp = req(
            "POST",
            "/api/campaigns",
            {
                "name": "Bengaluru Earbuds Festival Offer",
                "product_id": "SKU-DEMO-RISE",
                "target_segment": "Champions",
                "location_id": "LOC-KA-BLR",
                "discount_pct": 10.0,
                "start_date": "2026-12-18",
                "end_date": "2026-12-28",
                "created_by_role": "Marketing Manager",
                "submit_for_approval": True,
            },
        )
        assert code == 200
        cid = good_camp["campaign"]["campaign_id"]

        code, _ = req("PATCH", f"/api/campaigns/{cid}/status", {"new_status": "Approved", "actor_role": "Marketing Manager"})
        assert code == 403

        code, app_camp = req("PATCH", f"/api/campaigns/{cid}/status", {"new_status": "Approved", "actor_role": "Retail Business Manager"})
        assert code == 200 and app_camp["campaign"]["status"] == "Approved"

        # 10. Analytics, Export (INR) & Data Quality
        code, an = req("GET", "/api/analytics")
        assert code == 200 and len(an["category_performance"]) > 0

        code, csv_txt = req("GET", "/api/analytics/export")
        assert code == 200 and "estimated_revenue_inr" in csv_txt and "currency_code" in csv_txt

        code, dq = req("GET", "/api/data/quality")
        assert code == 200 and dq["quality"]["synthetic_tx_count"] >= 50000

        # 11. CSV Upload Validation + Auto-Refresh
        code, _ = upload_file("/api/data/upload", "bad.csv", b"col1,col2\n1,2\n")
        assert code == 400

        good_csv = b"InvoiceNo,StockCode,Description,Quantity,InvoiceDate,UnitPrice,CustomerID,City\nINV-IN-99999,IND-DEMO01,Boat Airdopes ANC Wireless Earbuds,2,2026-12-10 11:00:00,1999.00,99999,Vijayawada\n"
        code, up_res = upload_file("/api/data/upload", "valid.csv", good_csv)
        assert code == 200 and up_res["inserted_rows"] == 1

        print("ALL 11 INDIA-LOCALIZED LIVE HTTP E2E TEST SUITES PASSED SUCCESSFULLY!")
    finally:
        server.should_exit = True
        t.join(timeout=5)


if __name__ == "__main__":
    run_all_tests()
