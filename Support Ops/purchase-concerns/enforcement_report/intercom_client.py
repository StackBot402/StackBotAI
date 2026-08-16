"""Pull trailing-90-day Purchase Concern tickets from Intercom.

Purchase Concerns are Intercom *tickets* (not plain conversations). The
conversations search endpoint cannot filter by ticket type, so this client
uses POST /tickets/search filtered by ticket_type_id + created_at, then
maps ticket attributes onto the fields the report needs.

Attribute keys are discovered at runtime from the ticket type definition
and the first returned ticket — they are not hardcoded.
"""

from __future__ import annotations

import logging
import re
import time
from datetime import datetime, timezone
from typing import Any

import requests

from .config import DataSourceError, Settings, Windows

log = logging.getLogger(__name__)

INTERCOM_BASE = "https://api.intercom.io"
PER_PAGE = 150

# Human labels from the Purchase Concern ticket type (UI). API keys may differ.
ATTR_ALIASES: dict[str, tuple[str, ...]] = {
    "auctioneer_customer_id": (
        "auctioneer customer id",
        "auctioneer_customer_id",
        "auctioneer customerid",
        "chargebee id",
        "chargebee customer id",
        "customer id",
    ),
    "impact_level": (
        "impact level",
        "impact_level",
        "impact",
    ),
    "closing_resolution": (
        "closing resolution",
        "closing_resolution",
        "resolution",
        "close resolution",
        "closing reason",
    ),
    "bidder_id": (
        "bidder identifier",
        "bidder id",
        "bidder_id",
        "bidder",
        "bidder customer id",
        "buyer id",
        "buyer identifier",
    ),
    "lot_number": (
        "lot number",
        "lot_number",
        "lot #",
        "lot no",
        "lot",
    ),
    "auction_company": (
        "auction company",
        "auction_company",
        "auctioneer company",
        "company name",
        "auctioneer",
    ),
}


def _headers(settings: Settings) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {settings.intercom_token}",
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Intercom-Version": settings.intercom_api_version,
    }


def _request(settings: Settings, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
    url = path if path.startswith("http") else f"{INTERCOM_BASE}{path}"
    last_err: Exception | None = None
    for attempt in range(5):
        try:
            resp = requests.request(method, url, headers=_headers(settings), timeout=60, **kwargs)
            if resp.status_code == 429:
                wait = int(resp.headers.get("Retry-After") or 2 ** attempt)
                log.warning("Intercom rate-limited; retrying in %ss", wait)
                time.sleep(wait)
                continue
            if resp.status_code >= 400:
                raise DataSourceError(
                    "Intercom",
                    f"{method} {path} -> HTTP {resp.status_code}: {resp.text[:500]}",
                )
            return resp.json()
        except DataSourceError:
            raise
        except requests.RequestException as exc:
            last_err = exc
            time.sleep(2 ** attempt)
    raise DataSourceError("Intercom", str(last_err or "request failed"))


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def _attr_list_from_ticket_type(ticket_type: dict[str, Any]) -> list[dict[str, Any]]:
    attrs = ticket_type.get("ticket_type_attributes") or {}
    if isinstance(attrs, dict):
        data = attrs.get("data") or attrs.get("ticket_type_attributes") or []
        if isinstance(data, list):
            return [a for a in data if isinstance(a, dict)]
        return []
    if isinstance(attrs, list):
        return [a for a in attrs if isinstance(a, dict)]
    return []


def resolve_ticket_type(settings: Settings) -> dict[str, Any]:
    if settings.intercom_ticket_type_id:
        data = _request(settings, "GET", f"/ticket_types/{settings.intercom_ticket_type_id}")
        log.info(
            "Using Intercom ticket type id=%s name=%s",
            data.get("id"),
            data.get("name"),
        )
        return data

    payload = _request(settings, "GET", "/ticket_types")
    types = payload.get("data") or payload.get("ticket_types") or []
    names = []
    target = _norm(settings.intercom_ticket_type_name)
    for t in types:
        name = t.get("name") or ""
        names.append(f"{t.get('id')}:{name}")
        if _norm(name) == target or target in _norm(name):
            log.info("Resolved Purchase Concern ticket type id=%s name=%s", t.get("id"), name)
            return t
    raise DataSourceError(
        "Intercom",
        f"Could not find ticket type named {settings.intercom_ticket_type_name!r}. "
        f"Available: {names}. Set INTERCOM_PURCHASE_CONCERN_TICKET_TYPE_ID.",
    )


def _build_attr_map(
    ticket_type: dict[str, Any],
    sample_keys: list[str],
    overrides: dict[str, str],
) -> dict[str, str]:
    """Map logical field -> actual ticket_attributes key."""
    defined = _attr_list_from_ticket_type(ticket_type)
    defined_by_norm = {_norm(a.get("name") or ""): a for a in defined}
    sample_by_norm = {_norm(k): k for k in sample_keys}

    mapping: dict[str, str] = dict(overrides)
    for logical, aliases in ATTR_ALIASES.items():
        if logical in mapping:
            continue
        for alias in aliases:
            if alias in defined_by_norm:
                name = defined_by_norm[alias].get("name") or ""
                # Prefer the key that actually appears on the ticket payload.
                if _norm(name) in sample_by_norm:
                    mapping[logical] = sample_by_norm[_norm(name)]
                elif name in sample_keys:
                    mapping[logical] = name
                else:
                    mapping[logical] = name
                break
            if alias in sample_by_norm:
                mapping[logical] = sample_by_norm[alias]
                break
    return mapping


def _ticket_state_name(ticket: dict[str, Any]) -> str:
    state = ticket.get("ticket_state") or ticket.get("ticket_state_internal_label") or ""
    if isinstance(state, dict):
        return (
            state.get("category")
            or state.get("internal_label")
            or state.get("name")
            or ""
        )
    if ticket.get("open") is False:
        return "closed"
    return str(state or ticket.get("state") or ("open" if ticket.get("open") else "closed"))


def _unix_to_iso(ts: Any) -> str | None:
    if ts in (None, "", 0):
        return None
    try:
        return datetime.fromtimestamp(int(ts), tz=timezone.utc).isoformat()
    except (TypeError, ValueError):
        return None


def _flatten_ticket(ticket: dict[str, Any], attr_map: dict[str, str]) -> dict[str, Any]:
    raw_attrs = ticket.get("ticket_attributes") or ticket.get("custom_attributes") or {}
    if not isinstance(raw_attrs, dict):
        raw_attrs = {}

    def get_attr(logical: str) -> str:
        key = attr_map.get(logical)
        if not key:
            return ""
        val = raw_attrs.get(key)
        if val is None:
            return ""
        if isinstance(val, dict):
            return str(val.get("value") or val.get("name") or val.get("label") or "")
        return str(val).strip()

    created = ticket.get("created_at")
    updated = ticket.get("updated_at")
    state = _ticket_state_name(ticket)
    cat = state.lower()
    if ticket.get("open") is None:
        is_open = cat not in {"resolved", "closed"}
    else:
        is_open = bool(ticket.get("open")) and cat not in {"resolved", "closed"}

    closed_at = None
    if not is_open:
        closed_at = _unix_to_iso(updated)

    conversation_id = (
        ticket.get("conversation_id")
        or (ticket.get("conversation") or {}).get("id")
        or ticket.get("ticket_id")
        or ticket.get("id")
    )
    display_id = ticket.get("ticket_id") or ticket.get("id") or conversation_id

    return {
        "ticket_id": str(ticket.get("id") or ""),
        "conversation_id": str(conversation_id),
        "display_id": str(display_id),
        "created_at": int(created or 0),
        "created_at_iso": _unix_to_iso(created),
        "updated_at": int(updated or 0),
        "updated_at_iso": _unix_to_iso(updated),
        "closed_at_iso": closed_at,
        "state": "open" if is_open else "closed",
        "open": bool(is_open),
        "auctioneer_customer_id": get_attr("auctioneer_customer_id"),
        "impact_level": get_attr("impact_level"),
        "closing_resolution": get_attr("closing_resolution"),
        "bidder_id": get_attr("bidder_id"),
        "lot_number": get_attr("lot_number"),
        "auction_company": get_attr("auction_company"),
        "raw_attribute_keys": sorted(raw_attrs.keys()),
    }


def fetch_purchase_concerns(
    settings: Settings,
    windows: Windows,
    *,
    limit: int | None = None,
) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """Return (tickets, attr_map). Raises DataSourceError if Intercom is down."""
    ticket_type = resolve_ticket_type(settings)
    type_id = str(ticket_type.get("id") or "")
    if not type_id:
        raise DataSourceError("Intercom", "Ticket type payload missing id")

    query = {
        "operator": "AND",
        "value": [
            {"field": "ticket_type_id", "operator": "=", "value": type_id},
            {"field": "created_at", "operator": ">", "value": windows.created_after_unix},
            {"field": "created_at", "operator": "<", "value": windows.created_before_unix},
        ],
    }

    defined_names = [a.get("name") for a in _attr_list_from_ticket_type(ticket_type)]
    log.info("Ticket type attribute names: %s", defined_names)

    tickets: list[dict[str, Any]] = []
    starting_after = None
    seen_cursors: set[str] = set()
    attr_map: dict[str, str] = dict(settings.attr_overrides)
    logged_keys = False

    while True:
        body: dict[str, Any] = {
            "query": query,
            "pagination": {"per_page": PER_PAGE},
        }
        if starting_after:
            body["pagination"]["starting_after"] = starting_after
        page = _request(settings, "POST", "/tickets/search", json=body)
        batch = page.get("tickets") or page.get("data") or []
        if not logged_keys and batch:
            sample = batch[0]
            raw = sample.get("ticket_attributes") or sample.get("custom_attributes") or {}
            keys = list(raw.keys()) if isinstance(raw, dict) else []
            log.info("First ticket attribute keys (do not guess — discovered): %s", keys)
            attr_map = _build_attr_map(ticket_type, keys, settings.attr_overrides)
            log.info("Resolved attribute map: %s", attr_map)
            missing = [k for k in ATTR_ALIASES if k not in attr_map]
            if missing:
                log.warning(
                    "Could not resolve Intercom attributes %s. "
                    "Set INTERCOM_ATTR_* env overrides after inspecting the keys above.",
                    missing,
                )
            logged_keys = True
        for t in batch:
            tickets.append(_flatten_ticket(t, attr_map))
            if limit is not None and len(tickets) >= limit:
                log.info("Intercom pull capped at --limit %s", limit)
                return tickets[:limit], attr_map
        pages = page.get("pages") or {}
        nxt = pages.get("next") or {}
        starting_after = nxt.get("starting_after") if isinstance(nxt, dict) else None
        if not starting_after or not batch:
            break
        if starting_after in seen_cursors:
            log.warning("Intercom pagination cursor repeated; stopping at %s tickets", len(tickets))
            break
        seen_cursors.add(starting_after)
        log.info("Intercom pagination: %s tickets so far", len(tickets))

    log.info("Pulled %s Purchase Concern tickets from Intercom", len(tickets))
    return tickets, attr_map
