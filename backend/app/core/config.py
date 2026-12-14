from pathlib import Path
import os

BASE_DIR = Path(__file__).resolve().parents[3]
DATA_DIR = BASE_DIR / "data"
RAW_DATA_PATH = DATA_DIR / "raw" / "Online Retail.xlsx"
DB_PATH = Path(os.getenv("RETAIL_AI_DB_PATH", str(DATA_DIR / "processed" / "retail_ai.db")))

DEFAULT_SETTINGS = {
    "min_margin_pct": 15.0,
    "max_discount_pct": 25.0,
    "safety_stock_days": 7.0,
    "weight_affinity": 0.25,
    "weight_demand": 0.20,
    "weight_inventory": 0.20,
    "weight_profitability": 0.15,
    "weight_segment": 0.10,
    "weight_seasonal": 0.10,
    "auto_refresh_enabled": True,
}

AUTHORIZED_APPROVAL_ROLES = {"Retail Business Manager"}

VALID_CAMPAIGN_TRANSITIONS = {
    "Draft": {"Pending Approval"},
    "Pending Approval": {"Approved", "Rejected"},
    "Approved": {"Active", "Draft"},
    "Rejected": {"Draft"},
    "Active": {"Completed"},
    "Completed": set(),
}
