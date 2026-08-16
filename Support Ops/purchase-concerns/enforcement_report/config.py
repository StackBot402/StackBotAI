"""Env loading, date windows, and published policy constants."""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
OUTPUT_DIR = DATA_DIR / "output"
LOG_DB_PATH = DATA_DIR / "enforcement_log.sqlite"

load_dotenv(PROJECT_ROOT / ".env")

# --- Published policy baselines (Aug 2026 calibration). Recalculate quarterly. ---
REFERENCE_BASELINE_ALL = 0.127
REFERENCE_BASELINE_HIGH = 0.062
REFERENCE_BASELINE_AS_OF = "Aug 2026"

# Standard track: count AND rate multiple of all-complaint baseline
STANDARD_TIER1_COUNT = 3
STANDARD_TIER1_MULTIPLE = 10
STANDARD_TIER2_COUNT = 5
STANDARD_TIER2_MULTIPLE = 25
STANDARD_TIER3_COUNT = 10
STANDARD_TIER3_MULTIPLE = 50
TIER1_TO_TIER2_DAYS = 14
TIER2_TO_TIER3_MONTHS = 12

# High-impact track: vs High-impact baseline
HIGH_IMMEDIATE_COUNT = 2
HIGH_IMMEDIATE_MULTIPLE = 10
HIGH_SUSPENSION_COUNT = 3
HIGH_SUSPENSION_MULTIPLE = 25
HIGH_REMOVAL_COUNT = 5
HIGH_REMOVAL_MULTIPLE = 50

# New Seller Fraud Override
NEW_SELLER_MONTHS = 6
FRAUD_HIGH_IMPACT_COUNT = 5

# Small-seller floor
SMALL_SELLER_LOTS = 100
SMALL_SELLER_HIGH_IMPACT_COUNT = 3

# VIP (TTM GMV USD)
VIP1_GMV = 10_000_000
VIP2_GMV = 2_500_000

# Non-response heuristic: Day 0/1/2 cadence complete (~3 days) with no resolution
NONRESPONSE_MIN_OPEN = 3
NONRESPONSE_MIN_AGE_DAYS = 3

UNRESOLVED_ID_WARN_PCT = 0.10

NONE_ASSIGNED = "None assigned"
DEFAULT_STATUS = "Pending review"

CANONICAL_ACTIONS = (
    "Tier 1 warning",
    "Tier 2 suspension",
    "High-impact full suspension",
    "High-impact immediate review",
    "Tier 3 removal",
    "Fraud override suspension",
    "Small-seller management review",
    "Reinstatement",
)

TEMPLATE_BY_TRIGGER = {
    "fraud_override": "ENF Full Suspension",
    "high_removal": "ENF Termination Notice",
    "high_full_suspension": "ENF Full Suspension",
    "high_immediate_review": "(management review — no seller template)",
    "standard_tier_3": "ENF Termination Notice",
    "standard_tier_2": "ENF Tier 2 Suspension",
    "standard_tier_1": "ENF Tier 1 Warning",
    "small_seller_floor": "(management review — no seller template)",
}

ACTION_LABELS = {
    "fraud_override": "Full suspension (fraud override)",
    "high_removal": "Terminate account",
    "high_full_suspension": "Full account suspension",
    "high_immediate_review": "Management review — do not email seller",
    "standard_tier_3": "Terminate account",
    "standard_tier_2": "Suspend new uploads",
    "standard_tier_1": "Send warning",
    "small_seller_floor": "Management review — do not email seller",
}

TRIGGER_SORT_ORDER = {
    "fraud_override": 0,
    "high_removal": 1,
    "high_full_suspension": 2,
    "high_immediate_review": 3,
    "standard_tier_3": 4,
    "standard_tier_2": 5,
    "standard_tier_1": 6,
    "small_seller_floor": 7,
}

RESOLVED_RESOLUTION_TOKENS = (
    "resolved",
    "closed",
    "refunded",
    "replaced",
    "delivered",
    "completed",
    "buyer satisfied",
    "goodwill",
    "partial refund",
    "item received",
)
DISPUTED_RESOLUTION_TOKENS = ("disputed", "contest", "contested")
UNRESOLVED_RESOLUTION_TOKENS = (
    "",
    "open",
    "unresolved",
    "pending",
    "no response",
    "non-response",
    "no reply",
    "no auctioneer response",
)

REPORT_COLUMNS = [
    "Action",
    "Seller name",
    "VIP",
    "Approval",
    "Template",
    "Why",
    "Open tickets",
    "Owner",
    "Prior action",
    "ChargeBee ID",
    "Status",
]


class DataSourceError(Exception):
    """A required data source was unreachable. Fail loudly; do not skip the week."""

    def __init__(self, source: str, message: str) -> None:
        self.source = source
        super().__init__(f"{source} unreachable: {message}")


def _req(name: str, *, allow_empty: bool = False) -> str:
    val = (os.getenv(name) or "").strip()
    if not val and not allow_empty:
        raise DataSourceError("config", f"Missing required env var {name}")
    return val


@dataclass(frozen=True)
class Settings:
    warehouse_dsn: str
    intercom_token: str
    hubspot_token: str
    slack_bot_token: str
    slack_channel_id: str
    smtp_host: str
    smtp_port: int
    smtp_user: str
    smtp_password: str
    email_from: str
    email_recipients: list[str]
    intercom_api_version: str
    intercom_ticket_type_name: str
    intercom_ticket_type_id: str
    attr_overrides: dict[str, str]


def load_settings(*, require_notify: bool = False) -> Settings:
    """Load settings. Notify credentials are required only when actually sending."""
    recipients_raw = os.getenv("EMAIL_RECIPIENTS") or ""
    recipients = [p.strip() for p in recipients_raw.split(",") if p.strip()]

    overrides = {
        "auctioneer_customer_id": (os.getenv("INTERCOM_ATTR_AUCTIONEER_CUSTOMER_ID") or "").strip(),
        "impact_level": (os.getenv("INTERCOM_ATTR_IMPACT_LEVEL") or "").strip(),
        "closing_resolution": (os.getenv("INTERCOM_ATTR_CLOSING_RESOLUTION") or "").strip(),
        "bidder_id": (os.getenv("INTERCOM_ATTR_BIDDER_ID") or "").strip(),
        "lot_number": (os.getenv("INTERCOM_ATTR_LOT_NUMBER") or "").strip(),
        "auction_company": (os.getenv("INTERCOM_ATTR_AUCTION_COMPANY") or "").strip(),
    }
    overrides = {k: v for k, v in overrides.items() if v}

    settings = Settings(
        warehouse_dsn=_req("WAREHOUSE_DSN", allow_empty=True),
        intercom_token=_req("INTERCOM_ACCESS_TOKEN"),
        hubspot_token=_req("HUBSPOT_PRIVATE_APP_TOKEN", allow_empty=True),
        slack_bot_token=(os.getenv("SLACK_BOT_TOKEN") or "").strip(),
        slack_channel_id=(os.getenv("SLACK_CHANNEL_ID") or "").strip(),
        smtp_host=(os.getenv("SMTP_HOST") or "").strip(),
        smtp_port=int(os.getenv("SMTP_PORT") or "587"),
        smtp_user=(os.getenv("SMTP_USER") or "").strip(),
        smtp_password=(os.getenv("SMTP_PASSWORD") or "").strip(),
        email_from=(os.getenv("EMAIL_FROM") or "").strip(),
        email_recipients=recipients,
        intercom_api_version=(os.getenv("INTERCOM_API_VERSION") or "2.13").strip(),
        intercom_ticket_type_name=(os.getenv("INTERCOM_TICKET_TYPE_NAME") or "Purchase Concern").strip(),
        intercom_ticket_type_id=(os.getenv("INTERCOM_PURCHASE_CONCERN_TICKET_TYPE_ID") or "").strip(),
        attr_overrides=overrides,
    )
    if require_notify:
        if not settings.slack_bot_token or not settings.slack_channel_id:
            raise DataSourceError("config", "SLACK_BOT_TOKEN and SLACK_CHANNEL_ID required to send Slack")
        if not settings.smtp_host or not settings.email_from or not settings.email_recipients:
            raise DataSourceError("config", "SMTP_HOST, EMAIL_FROM, EMAIL_RECIPIENTS required to send email")
    return settings


@dataclass(frozen=True)
class Windows:
    as_of: date
    yesterday: date
    w90_start: date
    ttm_start: date
    w90_start_dt: int
    w90_end_dt: int
    ttm_start_dt: int
    ttm_end_dt: int
    created_after_unix: int
    created_before_unix: int

    @property
    def as_of_iso(self) -> str:
        return self.as_of.isoformat()

    @property
    def yesterday_iso(self) -> str:
        return self.yesterday.isoformat()


def _ymd(d: date) -> int:
    return int(d.strftime("%Y%m%d"))


def windows_from_as_of(as_of: date | None = None) -> Windows:
    """Trailing windows end yesterday (inclusive), computed from --as-of or today."""
    as_of = as_of or date.today()
    yesterday = as_of - timedelta(days=1)
    w90_start = yesterday - timedelta(days=89)
    ttm_start = yesterday - timedelta(days=364)
    start_dt = datetime.combine(w90_start, datetime.min.time(), tzinfo=timezone.utc)
    end_exclusive = datetime.combine(yesterday + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
    return Windows(
        as_of=as_of,
        yesterday=yesterday,
        w90_start=w90_start,
        ttm_start=ttm_start,
        w90_start_dt=_ymd(w90_start),
        w90_end_dt=_ymd(yesterday),
        ttm_start_dt=_ymd(ttm_start),
        ttm_end_dt=_ymd(yesterday),
        created_after_unix=int(start_dt.timestamp()) - 1,
        created_before_unix=int(end_exclusive.timestamp()),
    )


def ensure_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
