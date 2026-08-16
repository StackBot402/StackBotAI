"""HubSpot company owner lookup. Never substitute warehouse soldby_rep."""

from __future__ import annotations

import logging
import time
from typing import Any

import requests

from .config import NONE_ASSIGNED, DataSourceError, Settings

log = logging.getLogger(__name__)

HUBSPOT_BASE = "https://api.hubapi.com"


def _headers(settings: Settings) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {settings.hubspot_token}",
        "Content-Type": "application/json",
    }


def _request(settings: Settings, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
    url = f"{HUBSPOT_BASE}{path}"
    last_err: Exception | None = None
    for attempt in range(5):
        try:
            resp = requests.request(method, url, headers=_headers(settings), timeout=45, **kwargs)
            if resp.status_code == 429:
                wait = int(float(resp.headers.get("Retry-After") or 2 ** attempt))
                log.warning("HubSpot rate-limited; retrying in %ss", wait)
                time.sleep(wait)
                continue
            if resp.status_code == 404:
                return {}
            if resp.status_code >= 400:
                raise DataSourceError(
                    "HubSpot",
                    f"{method} {path} -> HTTP {resp.status_code}: {resp.text[:500]}",
                )
            return resp.json()
        except DataSourceError:
            raise
        except requests.RequestException as exc:
            last_err = exc
            time.sleep(2 ** attempt)
    raise DataSourceError("HubSpot", str(last_err or "request failed"))


def _search_companies(settings: Settings, filter_groups: list[dict[str, Any]]) -> list[dict[str, Any]]:
    payload = {
        "filterGroups": filter_groups,
        "properties": [
            "name",
            "domain",
            "website",
            "customerid",
            "crmid",
            "hubspot_owner_id",
            "ownername",
        ],
        "limit": 10,
    }
    data = _request(settings, "POST", "/crm/v3/objects/companies/search", json=payload)
    return data.get("results") or []


def _owner_name(settings: Settings, owner_id: str, cache: dict[str, str]) -> str:
    if not owner_id:
        return ""
    if owner_id in cache:
        return cache[owner_id]
    data = _request(settings, "GET", f"/crm/v3/owners/{owner_id}")
    first = (data.get("firstName") or "").strip()
    last = (data.get("lastName") or "").strip()
    email = (data.get("email") or "").strip()
    name = " ".join(p for p in (first, last) if p) or email or owner_id
    cache[owner_id] = name
    return name


def _prefer_hibid(matches: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if len(matches) <= 1:
        return matches
    hibid = [
        rec
        for rec in matches
        if str((rec.get("properties") or {}).get("domain") or "").lower().endswith(".hibid.com")
    ]
    return hibid or matches


def lookup_owner(
    settings: Settings,
    seller_name: str,
    domain: str | None,
    cache: dict[str, str],
    chargebee_id: str = "",
) -> str:
    """Match customerid, then crmid, then name, then domain. Prefer *.hibid.com on duplicates."""
    matches: list[dict[str, Any]] = []
    if chargebee_id:
        matches = _search_companies(
            settings,
            [{"filters": [{"propertyName": "customerid", "operator": "EQ", "value": chargebee_id}]}],
        )
        time.sleep(0.15)
        if not matches:
            matches = _search_companies(
                settings,
                [{"filters": [{"propertyName": "crmid", "operator": "EQ", "value": chargebee_id}]}],
            )
            time.sleep(0.15)

    if not matches and seller_name:
        matches = _search_companies(
            settings,
            [{"filters": [{"propertyName": "name", "operator": "EQ", "value": seller_name}]}],
        )
        time.sleep(0.15)
        matches = _prefer_hibid(matches)

    if not matches and domain:
        domain = domain.strip().lower()
        matches = _search_companies(
            settings,
            [{"filters": [{"propertyName": "domain", "operator": "EQ", "value": domain}]}],
        )
        time.sleep(0.15)
        if not matches:
            subdomain = domain.split(".")[0] if domain.endswith(".hibid.com") else domain
            matches = _search_companies(
                settings,
                [
                    {
                        "filters": [
                            {
                                "propertyName": "domain",
                                "operator": "CONTAINS_TOKEN",
                                "value": subdomain,
                            }
                        ]
                    }
                ],
            )
            time.sleep(0.15)
        matches = _prefer_hibid(matches)

    for rec in matches:
        props = rec.get("properties") or {}
        named = (props.get("ownername") or "").strip()
        if named:
            return named
        oid = (props.get("hubspot_owner_id") or "").strip()
        if oid:
            return _owner_name(settings, oid, cache) or NONE_ASSIGNED

    return NONE_ASSIGNED


def lookup_owners(
    settings: Settings,
    sellers: list[dict[str, Any]],
) -> dict[str, str]:
    """Map chargebee_id -> owner display name. Fail loudly if HubSpot is down."""
    cache: dict[str, str] = {}
    out: dict[str, str] = {}
    try:
        for s in sellers:
            cid = str(s.get("chargebee_id") or "")
            out[cid] = lookup_owner(
                settings,
                str(s.get("seller_name") or ""),
                s.get("domain"),
                cache,
                chargebee_id=cid,
            )
    except DataSourceError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise DataSourceError("HubSpot", str(exc)) from exc
    return out
