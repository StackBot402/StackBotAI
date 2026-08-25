"""Dedup, complaint rates, VIP, enforcement triggers, approval matrix."""

from __future__ import annotations

import logging
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Iterable

from .config import (
    DISPUTED_RESOLUTION_TOKENS,
    FRAUD_HIGH_IMPACT_COUNT,
    HIGH_IMMEDIATE_COUNT,
    HIGH_IMMEDIATE_MULTIPLE,
    HIGH_REMOVAL_COUNT,
    HIGH_REMOVAL_MULTIPLE,
    HIGH_SUSPENSION_COUNT,
    HIGH_SUSPENSION_MULTIPLE,
    NEW_SELLER_MONTHS,
    NONRESPONSE_MIN_AGE_DAYS,
    NONRESPONSE_MIN_OPEN,
    REFERENCE_BASELINE_ALL,
    REFERENCE_BASELINE_HIGH,
    RESOLVED_RESOLUTION_TOKENS,
    SMALL_SELLER_HIGH_IMPACT_COUNT,
    SMALL_SELLER_LOTS,
    STANDARD_TIER1_COUNT,
    STANDARD_TIER1_MULTIPLE,
    STANDARD_TIER2_COUNT,
    STANDARD_TIER2_MULTIPLE,
    STANDARD_TIER3_COUNT,
    STANDARD_TIER3_MULTIPLE,
    TEMPLATE_BY_TRIGGER,
    TIER1_TO_TIER2_DAYS,
    TIER2_TO_TIER3_MONTHS,
    TRIGGER_SORT_ORDER,
    UNRESOLVED_RESOLUTION_TOKENS,
    VIP1_GMV,
    VIP2_GMV,
    Windows,
)

log = logging.getLogger(__name__)


def _norm(s: str | None) -> str:
    return (s or "").strip().lower()


def is_high_impact(level: str | None) -> bool:
    return _norm(level).startswith("high")


def is_resolved(resolution: str | None) -> bool:
    val = _norm(resolution)
    if not val or val in UNRESOLVED_RESOLUTION_TOKENS:
        return False
    return any(tok in val for tok in RESOLVED_RESOLUTION_TOKENS)


def is_disputed(resolution: str | None) -> bool:
    val = _norm(resolution)
    return any(tok in val for tok in DISPUTED_RESOLUTION_TOKENS)


def ticket_age_days(created_at: int, as_of: date) -> int:
    if not created_at:
        return 0
    created = datetime.fromtimestamp(int(created_at), tz=timezone.utc).date()
    return max(0, (as_of - created).days)


def dedup_complaints(tickets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Same bidder + same lot counts as one complaint; keep the earliest."""
    groups: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    unique: list[dict[str, Any]] = []
    dropped = 0
    for t in tickets:
        bidder = (t.get("bidder_id") or "").strip()
        lot = (t.get("lot_number") or "").strip()
        if bidder and lot:
            groups[(_norm(bidder), _norm(lot))].append(t)
        else:
            unique.append(t)
    for items in groups.values():
        items.sort(key=lambda x: (x.get("created_at") or 0, x.get("ticket_id") or ""))
        unique.append(items[0])
        dropped += len(items) - 1
    unique.sort(key=lambda x: x.get("created_at") or 0)
    log.info("Deduped complaints: %s kept, %s collapsed (same bidder+lot)", len(unique), dropped)
    return unique


def compute_baselines(
    complaints: list[dict[str, Any]],
    platform_lots: float,
) -> dict[str, float]:
    n_all = len(complaints)
    n_high = sum(1 for c in complaints if is_high_impact(c.get("impact_level")))
    if platform_lots <= 0:
        all_b = 0.0
        high_b = 0.0
    else:
        all_b = n_all / platform_lots * 1000.0
        high_b = n_high / platform_lots * 1000.0
    log.info(
        "Computed baselines: all=%.4f (ref %.3f) high=%.4f (ref %.3f) from %s complaints / %s lots",
        all_b,
        REFERENCE_BASELINE_ALL,
        high_b,
        REFERENCE_BASELINE_HIGH,
        n_all,
        platform_lots,
    )
    return {
        "all": all_b,
        "high": high_b,
        "complaints_all": float(n_all),
        "complaints_high": float(n_high),
        "platform_lots": float(platform_lots),
    }


def vip_tier_from_gmv(ttm_gmv: float) -> str:
    if ttm_gmv >= VIP1_GMV:
        return "VIP 1"
    if ttm_gmv >= VIP2_GMV:
        return "VIP 2"
    return "Standard"


def _ymd_to_date(value: Any) -> date | None:
    if value in (None, "", 0):
        return None
    try:
        s = str(int(value))
        return date(int(s[0:4]), int(s[4:6]), int(s[6:8]))
    except (TypeError, ValueError):
        return None


def is_new_seller(onboarded_dt: Any, yesterday: date) -> bool:
    onboarded = _ymd_to_date(onboarded_dt)
    if onboarded is None:
        return False
    cutoff = yesterday - timedelta(days=int(NEW_SELLER_MONTHS * 30.44))
    return onboarded >= cutoff


def rate_per_thousand(complaints: int, lots: float) -> float | None:
    if lots is None or lots <= 0:
        return None
    return complaints / lots * 1000.0


def _fmt_rate(rate: float | None) -> str:
    if rate is None:
        return "n/a (0 lots)"
    if rate >= 10:
        return f"{rate:.1f}"
    return f"{rate:.3f}".rstrip("0").rstrip(".")


def _fmt_mult(mult: float | None) -> str:
    if mult is None:
        return "n/a"
    return f"{mult:.1f}".rstrip("0").rstrip(".")


def _multiple(rate: float | None, baseline: float) -> float | None:
    if rate is None or baseline <= 0:
        return None
    return rate / baseline


@dataclass
class TriggerResult:
    key: str
    explanation: str


@dataclass
class SellerRow:
    seller_name: str
    chargebee_id: str
    vip_tier: str
    ttm_gmv: float
    lots_sold_90d: float
    complaints_90d: int
    high_impact_90d: int
    rate_per_1000: float | None
    times_baseline: float | None
    triggers: list[TriggerResult] = field(default_factory=list)
    open_tickets: list[dict[str, Any]] = field(default_factory=list)
    prior_history: str = ""
    hubspot_owner: str = ""
    approval_required: str = ""
    template_name: str = ""
    status: str = "Pending review"
    domain: str | None = None
    unresolved_in_warehouse: bool = False

    @property
    def primary_trigger(self) -> TriggerResult | None:
        if not self.triggers:
            return None
        return min(self.triggers, key=lambda t: TRIGGER_SORT_ORDER.get(t.key, 99))

    @property
    def trigger_text(self) -> str:
        return " | ".join(t.explanation for t in sorted(
            self.triggers, key=lambda t: TRIGGER_SORT_ORDER.get(t.key, 99)
        ))


def _log_actions_for(seller_id: str, log_rows: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    sid = (seller_id or "").strip()
    return [r for r in log_rows if (r.get("seller_chargebee_id") or "").strip() == sid]


def _parse_log_date(value: Any) -> date | None:
    if not value:
        return None
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _has_tier1_open_14d(history: list[dict[str, Any]], has_open: bool, as_of: date) -> bool:
    if not has_open:
        return False
    cutoff = as_of - timedelta(days=TIER1_TO_TIER2_DAYS)
    dates = []
    for row in history:
        action = (row.get("action") or "").lower()
        if "tier 1" in action:
            d = _parse_log_date(row.get("action_date"))
            if d:
                dates.append(d)
    if not dates:
        return False
    return min(dates) <= cutoff  # any Tier 1 at least 14 days ago


def _second_tier2_in_12m(history: list[dict[str, Any]], as_of: date) -> bool:
    cutoff = as_of - timedelta(days=365)
    n = 0
    for row in history:
        action = (row.get("action") or "").lower()
        if "tier 2" in action:
            d = _parse_log_date(row.get("action_date"))
            if d and d >= cutoff:
                n += 1
    return n >= 1


def _format_history(history: list[dict[str, Any]]) -> str:
    if not history:
        return ""
    parts = []
    for row in sorted(history, key=lambda r: str(r.get("action_date") or "")):
        d = row.get("action_date") or ""
        action = row.get("action") or ""
        notes = (row.get("notes") or "").strip()
        bit = f"{d} {action}".strip()
        if notes:
            bit += f" ({notes})"
        parts.append(bit)
    return "; ".join(parts)


def ticket_display_id(ticket: dict[str, Any]) -> str:
    """Intercom ticket / conversation ID used in CSV and Slack."""
    return str(
        ticket.get("display_id") or ticket.get("conversation_id") or ticket.get("ticket_id") or ""
    ).strip()


def iter_open_tickets(tickets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return sorted(tickets, key=lambda x: x.get("created_at") or 0)


def _format_open_tickets(tickets: list[dict[str, Any]], as_of: date) -> str:
    parts = []
    for t in iter_open_tickets(tickets):
        tid = ticket_display_id(t)
        if not tid:
            continue
        impact = (t.get("impact_level") or "?").strip() or "?"
        age = ticket_age_days(t.get("created_at") or 0, as_of)
        parts.append(f"{tid} ({impact}, {age}d)")
    return "; ".join(parts)


def format_open_tickets_slack(tickets: list[dict[str, Any]], as_of: date) -> str:
    """Same IDs as the CSV column, wrapped in Slack code spans for copy-paste."""
    parts = []
    for t in iter_open_tickets(tickets):
        tid = ticket_display_id(t)
        if not tid:
            continue
        impact = (t.get("impact_level") or "?").strip() or "?"
        age = ticket_age_days(t.get("created_at") or 0, as_of)
        parts.append(f"`{tid}` ({impact}, {age}d)")
    return "; ".join(parts)


def collect_open_ticket_ids(rows: list[SellerRow]) -> list[str]:
    """Unique open ticket IDs across flagged sellers, oldest first per seller then row order."""
    ids: list[str] = []
    seen: set[str] = set()
    for row in rows:
        for t in iter_open_tickets(row.open_tickets):
            tid = ticket_display_id(t)
            if tid and tid not in seen:
                seen.add(tid)
                ids.append(tid)
    return ids


def approval_required(trigger_key: str, vip_tier: str) -> str:
    is_vip = vip_tier in ("VIP 1", "VIP 2")
    if trigger_key == "standard_tier_1":
        return "None (log; FYI to owner if VIP)"
    if trigger_key == "standard_tier_2":
        return "Management/exec (VIP)" if is_vip else "Support manager"
    if trigger_key in ("high_full_suspension", "fraud_override"):
        return "Management/exec (VIP)" if is_vip else "Support manager + CCO notice"
    if trigger_key in ("standard_tier_3", "high_removal"):
        return "CCO"
    if trigger_key in ("high_immediate_review", "small_seller_floor"):
        return "Management/exec (VIP)" if is_vip else "Support manager"
    return "Support manager"


def _evaluate_seller(
    chargebee_id: str,
    tickets: list[dict[str, Any]],
    metrics: dict[str, Any] | None,
    baselines: dict[str, float],
    history: list[dict[str, Any]],
    windows: Windows,
    unresolved: bool,
) -> SellerRow | None:
    name = (metrics or {}).get("name") or (tickets[0].get("auction_company") if tickets else "") or "(unknown)"
    ttm_gmv = float((metrics or {}).get("ttm_gmv_usd") or 0)
    lots = float((metrics or {}).get("lots_sold_90d") or 0)
    vip = (metrics or {}).get("vip_tier") or vip_tier_from_gmv(ttm_gmv)
    domain = (metrics or {}).get("domain")
    onboarded_dt = (metrics or {}).get("onboarded_dt")

    n = len(tickets)
    n_high = sum(1 for t in tickets if is_high_impact(t.get("impact_level")))
    high_bidders = {
        (t.get("bidder_id") or "").strip() or t.get("ticket_id")
        for t in tickets
        if is_high_impact(t.get("impact_level"))
    }
    n_high_distinct = len(high_bidders)
    n_resolved = sum(1 for t in tickets if is_resolved(t.get("closing_resolution")))
    n_disputed = sum(1 for t in tickets if is_disputed(t.get("closing_resolution")))
    open_tickets = [t for t in tickets if t.get("open")]
    rate = rate_per_thousand(n, lots)
    high_rate = rate_per_thousand(n_high, lots)
    times = _multiple(rate, baselines["all"] or REFERENCE_BASELINE_ALL)
    high_times = _multiple(high_rate, baselines["high"] or REFERENCE_BASELINE_HIGH)

    small = lots < SMALL_SELLER_LOTS
    triggers: list[TriggerResult] = []

    # --- Fraud override (applies even to small sellers) ---
    if (
        is_new_seller(onboarded_dt, windows.yesterday)
        and n_high_distinct >= FRAUD_HIGH_IMPACT_COUNT
        and n_resolved == 0
    ):
        triggers.append(
            TriggerResult(
                "fraud_override",
                f"New Seller Fraud Override: onboarded <6 months, {n_high_distinct} High-impact "
                f"from distinct bidders, 0 resolved",
            )
        )

    # --- High-impact track ---
    if not small:
        if n_high >= HIGH_REMOVAL_COUNT and high_times is not None and high_times >= HIGH_REMOVAL_MULTIPLE:
            triggers.append(
                TriggerResult(
                    "high_removal",
                    f"High-impact Removal: {n_high} High-impact, "
                    f"{_fmt_rate(high_rate)}/1,000 = {_fmt_mult(high_times)}× High baseline",
                )
            )
        elif n_high >= HIGH_SUSPENSION_COUNT and high_times is not None and high_times >= HIGH_SUSPENSION_MULTIPLE:
            triggers.append(
                TriggerResult(
                    "high_full_suspension",
                    f"High-impact Full Suspension: {n_high} High-impact, "
                    f"{_fmt_rate(high_rate)}/1,000 = {_fmt_mult(high_times)}× High baseline",
                )
            )
        elif n_high >= HIGH_IMMEDIATE_COUNT and high_times is not None and high_times >= HIGH_IMMEDIATE_MULTIPLE:
            triggers.append(
                TriggerResult(
                    "high_immediate_review",
                    f"High-impact Immediate Review: {n_high} High-impact, "
                    f"{_fmt_rate(high_rate)}/1,000 = {_fmt_mult(high_times)}× High baseline",
                )
            )
    elif n_high_distinct >= SMALL_SELLER_HIGH_IMPACT_COUNT:
        triggers.append(
            TriggerResult(
                "small_seller_floor",
                f"Small-seller floor: {lots:.0f} lots (<{SMALL_SELLER_LOTS}); "
                f"{n_high_distinct} High-impact from distinct bidders",
            )
        )

    # --- Standard track (rate triggers skipped for small sellers) ---
    log_tier2 = _second_tier2_in_12m(history, windows.as_of)
    log_tier1_14 = _has_tier1_open_14d(history, bool(open_tickets), windows.as_of)
    all_resolved = n > 0 and n_resolved == n and not open_tickets

    standard_key = None
    standard_expl = None
    if not small:
        if n >= STANDARD_TIER3_COUNT and times is not None and times >= STANDARD_TIER3_MULTIPLE:
            standard_key = "standard_tier_3"
            standard_expl = (
                f"Standard Tier 3: {n} complaints, {_fmt_rate(rate)}/1,000 = {_fmt_mult(times)}× baseline"
            )
        elif n >= STANDARD_TIER2_COUNT and times is not None and times >= STANDARD_TIER2_MULTIPLE:
            standard_key = "standard_tier_2"
            standard_expl = (
                f"Standard Tier 2: {n} complaints, {_fmt_rate(rate)}/1,000 = {_fmt_mult(times)}× baseline"
            )
        elif n >= STANDARD_TIER1_COUNT and times is not None and times >= STANDARD_TIER1_MULTIPLE:
            standard_key = "standard_tier_1"
            standard_expl = (
                f"Standard Tier 1: {n} complaints, {_fmt_rate(rate)}/1,000 = {_fmt_mult(times)}× baseline"
            )

        if log_tier1_14 and (standard_key in (None, "standard_tier_1")):
            standard_key = "standard_tier_2"
            extra = f"Tier 1 issued ≥{TIER1_TO_TIER2_DAYS} days ago with tickets still open"
            standard_expl = f"{standard_expl} — {extra}" if standard_expl else f"Standard Tier 2: {extra}"

        if log_tier2 and standard_key in ("standard_tier_2", "standard_tier_1"):
            standard_key = "standard_tier_3"
            extra = f"second Tier 2 within {TIER2_TO_TIER3_MONTHS} months (enforcement log)"
            standard_expl = f"{standard_expl} — {extra}" if standard_expl else f"Standard Tier 3: {extra}"

        # Good-faith hold: responding/resolving keeps them at Tier 1 despite a higher rate
        if standard_key in ("standard_tier_2", "standard_tier_3") and all_resolved and not log_tier2 and not log_tier1_14:
            standard_key = "standard_tier_1"
            standard_expl = (
                f"Good-faith hold at Tier 1 (all tickets resolved); rate would otherwise escalate. "
                f"{n} complaints, {_fmt_rate(rate)}/1,000 = {_fmt_mult(times)}× baseline"
            )

        if standard_key and standard_expl:
            triggers.append(TriggerResult(standard_key, standard_expl))

    # Non-response modifier: 3+ aged-open unresolved tickets advances one standard tier
    aged_open = [
        t for t in open_tickets
        if not is_resolved(t.get("closing_resolution"))
        and ticket_age_days(t.get("created_at") or 0, windows.as_of) >= NONRESPONSE_MIN_AGE_DAYS
    ]
    if len(aged_open) >= NONRESPONSE_MIN_OPEN:
        advance = {
            None: "standard_tier_1",
            "standard_tier_1": "standard_tier_2",
            "standard_tier_2": "standard_tier_3",
            "standard_tier_3": "standard_tier_3",
            "small_seller_floor": "small_seller_floor",
        }
        current_std = next((t.key for t in triggers if t.key.startswith("standard_")), None)
        new_key = advance.get(current_std, current_std)
        note = (
            f"Non-response modifier: {len(aged_open)} open tickets aged ≥{NONRESPONSE_MIN_AGE_DAYS}d "
            f"with no resolution (heuristic for completed Day 0/1/2 cadence)"
        )
        if triggers:
            if new_key and new_key != current_std:
                triggers.append(TriggerResult(new_key, note))
            else:
                triggers.append(TriggerResult(current_std or triggers[0].key, note))
        elif not small:
            triggers.append(TriggerResult(new_key or "standard_tier_1", note))

    if n_disputed and n_disputed / max(n, 1) >= 0.5:
        # Flag only — does not by itself put a seller on the report
        for t in triggers:
            t.explanation += (
                f" | Disputed-heavy: {n_disputed}/{n} closed as Disputed (treat as unresolved; manual review)"
            )

    if not triggers:
        return None

    # Deduplicate trigger keys keeping highest severity explanation
    by_key: dict[str, TriggerResult] = {}
    for t in triggers:
        prev = by_key.get(t.key)
        if prev is None:
            by_key[t.key] = t
        else:
            by_key[t.key] = TriggerResult(t.key, prev.explanation + " | " + t.explanation)
    merged = list(by_key.values())
    primary = min(merged, key=lambda t: TRIGGER_SORT_ORDER.get(t.key, 99))

    return SellerRow(
        seller_name=str(name),
        chargebee_id=chargebee_id,
        vip_tier=str(vip),
        ttm_gmv=ttm_gmv,
        lots_sold_90d=lots,
        complaints_90d=n,
        high_impact_90d=n_high,
        rate_per_1000=rate,
        times_baseline=times,
        triggers=merged,
        open_tickets=open_tickets,
        prior_history=_format_history(history),
        approval_required=approval_required(primary.key, str(vip)),
        template_name=TEMPLATE_BY_TRIGGER.get(primary.key, ""),
        domain=domain,
        unresolved_in_warehouse=unresolved,
    )


def apply_triggers(
    complaints: list[dict[str, Any]],
    metrics_by_id: dict[str, dict[str, Any]],
    unresolved_ids: list[str],
    baselines: dict[str, float],
    log_rows: list[dict[str, Any]],
    windows: Windows,
) -> list[SellerRow]:
    by_seller: dict[str, list[dict[str, Any]]] = defaultdict(list)
    missing_id = 0
    for c in complaints:
        cid = (c.get("auctioneer_customer_id") or "").strip()
        if not cid:
            missing_id += 1
            continue
        by_seller[cid].append(c)
    if missing_id:
        log.warning("%s complaints missing Auctioneer Customer ID (excluded from seller grouping)", missing_id)

    unresolved_set = set(unresolved_ids)
    rows: list[SellerRow] = []
    for cid, tickets in by_seller.items():
        row = _evaluate_seller(
            cid,
            tickets,
            metrics_by_id.get(cid),
            baselines,
            _log_actions_for(cid, log_rows),
            windows,
            cid in unresolved_set,
        )
        if row:
            rows.append(row)

    rows.sort(
        key=lambda r: (
            TRIGGER_SORT_ORDER.get(r.primary_trigger.key if r.primary_trigger else "", 99),
            -(r.times_baseline or 0),
            -r.complaints_90d,
            r.seller_name.lower(),
        )
    )
    log.info("Flagged sellers: %s", len(rows))
    return rows


def trigger_counts(rows: list[SellerRow]) -> dict[str, int]:
    counts: dict[str, int] = {k: 0 for k in TRIGGER_SORT_ORDER}
    for r in rows:
        if r.primary_trigger:
            counts[r.primary_trigger.key] = counts.get(r.primary_trigger.key, 0) + 1
    return counts


def open_tickets_cell(row: SellerRow, as_of: date) -> str:
    return _format_open_tickets(row.open_tickets, as_of)
