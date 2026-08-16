"""Use Claude with web search to verify each flagged seller has a real online presence.

Returns dict[source_id → result] so the scorer can attach results to each seller.
"""

import json
import re
import time

import config


def _build_prompt(seller_name: str, city: str, state: str) -> str:
    return f"""Research this auction company and determine if it's a legitimate business. Return ONLY JSON.

Company: {seller_name}
Location: {city}, {state}

Search for:
1. Company website
2. Social media presence (Facebook, Instagram)
3. Marketplace presence (eBay, Facebook Marketplace)
4. Business registration / BBB listing
5. Any red flags (complaints, scam reports)

Return JSON ONLY (no surrounding text):
{{
  "has_website": bool,
  "website_url": str or null,
  "has_social_media": bool,
  "social_urls": [str],
  "has_marketplace_presence": bool,
  "has_business_registration": bool,
  "red_flags": [str],
  "confidence": "legitimate" | "uncertain" | "suspicious",
  "summary": "one sentence"
}}"""


def _extract_json(text: str) -> dict | None:
    """Find the first {...} JSON block in a Claude text response."""
    if not text:
        return None
    match = re.search(r"\{[\s\S]*\}", text)
    if not match:
        return None
    try:
        return json.loads(match.group(0))
    except json.JSONDecodeError:
        return None


def _seller_location(seller: dict) -> tuple[str, str]:
    """Support warehouse rows (city_name/state_name) and Chargebee weekly rows (city/state)."""
    city = seller.get("city_name") or seller.get("city") or "Unknown"
    state = seller.get("state_name") or seller.get("state") or ""
    return city, state


def check_web_presence_one(client, seller: dict) -> dict | None:
    """Single seller web-presence check. Returns parsed dict or None on error."""
    city, state = _seller_location(seller)
    prompt = _build_prompt(
        seller.get("name", ""),
        city,
        state,
    )
    try:
        resp = client.messages.create(
            model=config.ANTHROPIC_MODEL,
            max_tokens=1000,
            tools=[{"type": "web_search_20250305", "name": "web_search"}],
            messages=[{"role": "user", "content": prompt}],
        )
    except Exception as e:
        return {"error": str(e), "confidence": "uncertain", "summary": f"Web check failed: {e}"}

    text_parts = []
    for block in getattr(resp, "content", []) or []:
        if getattr(block, "type", None) == "text":
            text_parts.append(getattr(block, "text", ""))
    parsed = _extract_json("\n".join(text_parts))
    if not parsed:
        return {
            "error": "could_not_parse_json",
            "confidence": "uncertain",
            "summary": "Web check returned no parseable JSON",
            "raw": "\n".join(text_parts)[:500],
        }
    return parsed


def check_web_presence_batch_chargebee(
    sellers: list[dict],
    throttle_seconds: float = 1.0,
) -> dict[str, dict]:
    """Web search keyed by chargebee_id (weekly_report.js cache shape).

    Each seller dict must include: chargebee_id, name, city, state.
    """
    if not sellers:
        return {}

    if not config.ANTHROPIC_API_KEY:
        return {
            str(s["chargebee_id"]): {
                "error": "missing_api_key",
                "confidence": "uncertain",
                "summary": "ANTHROPIC_API_KEY not set; web check skipped",
            }
            for s in sellers
            if s.get("chargebee_id")
        }

    import anthropic

    client = anthropic.Anthropic(api_key=config.ANTHROPIC_API_KEY)
    results: dict[str, dict] = {}
    for i, s in enumerate(sellers):
        cb = str(s["chargebee_id"])
        city, state = _seller_location(s)
        result = check_web_presence_one(client, {"name": s.get("name", ""), "city": city, "state": state})
        if result is not None:
            result = {
                **result,
                "company": s.get("name") or "",
                "city": city,
                "state": state,
            }
            results[cb] = result
        if i < len(sellers) - 1:
            time.sleep(throttle_seconds)
    return results


def check_web_presence_batch(sellers: list[dict], throttle_seconds: float = 1.0) -> dict:
    """Run web-presence check for each seller; returns dict[source_id → result]."""
    if not sellers:
        return {}

    if not config.ANTHROPIC_API_KEY:
        return {
            s["source_id"]: {
                "error": "missing_api_key",
                "confidence": "uncertain",
                "summary": "ANTHROPIC_API_KEY not set; web check skipped",
            }
            for s in sellers
        }

    import anthropic
    client = anthropic.Anthropic(api_key=config.ANTHROPIC_API_KEY)

    results = {}
    for i, s in enumerate(sellers):
        result = check_web_presence_one(client, s)
        if result is not None:
            results[s["source_id"]] = result
        if i < len(sellers) - 1:
            time.sleep(throttle_seconds)
    return results
