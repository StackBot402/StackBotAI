"""
Risk scoring engine. Combines all check results into a per-seller risk score.

Name-match contribution is capped at 50 of the 100-point max so other signals
(geo / activity / web) can still differentiate sellers with multiple name hits.
"""

from collections import defaultdict


def _name_flag_points(nf: dict) -> int:
    """Per-flag point value, before capping."""
    if nf["type"] == "exact_match" and nf["same_city"]:
        return 40
    if nf["type"] == "exact_match":
        return 30
    if nf["similarity_score"] >= 90 and nf.get("same_state"):
        return 20
    if nf["similarity_score"] >= 85:
        return 10
    return 0


def score_all_sellers(new_sellers, all_checks):
    """
    Score each new seller based on combined check results.

    Args:
        new_sellers: list of seller dicts
        all_checks: dict with keys:
            - name_flags
            - geo_flags
            - activity_flags
            - contact_flags  (optional)
            - web_results: dict of source_id → web presence result

    Returns:
        list of scored seller dicts (sorted HIGH→CLEAN, then by risk_score desc).
    """
    name_flags = all_checks.get("name_flags", [])
    geo_flags = all_checks.get("geo_flags", [])
    activity_flags = all_checks.get("activity_flags", [])
    contact_flags = all_checks.get("contact_flags", [])
    web_results = all_checks.get("web_results", {}) or {}

    # ── Index flags by source_id ──────────────────────────────
    name_by_seller = defaultdict(list)
    for f in name_flags:
        sid = f["new_seller"]["source_id"]
        name_by_seller[sid].append(f)

    geo_by_seller = defaultdict(list)
    for f in geo_flags:
        for s in f["sellers"]:
            geo_by_seller[s["source_id"]].append(f)

    activity_by_seller = {}
    for f in activity_flags:
        sid = f["seller"]["source_id"]
        activity_by_seller[sid] = f

    contact_by_seller = defaultdict(list)
    for f in contact_flags:
        for s in f["sellers"]:
            sid = s.get("source_id")
            if sid:
                contact_by_seller[sid].append(f)

    # ── Score each seller ─────────────────────────────────────
    scored = []
    for seller in new_sellers:
        sid = seller["source_id"]
        score = 0
        flags = []

        # ── Name similarity (CAPPED at 50) ────────────────────
        seller_name_flags = name_by_seller.get(sid, [])
        name_total = 0
        for nf in seller_name_flags:
            pts = _name_flag_points(nf)
            name_total += pts
            matched = nf["matched_seller"]
            if nf["type"] == "exact_match" and nf["same_city"]:
                flags.append(
                    f"EXACT name match + same city: '{matched['name']}' (#{matched['source_id']})"
                )
            elif nf["type"] == "exact_match":
                flags.append(
                    f"EXACT name match: '{matched['name']}' (#{matched['source_id']})"
                )
            elif nf["similarity_score"] >= 90 and nf.get("same_state"):
                flags.append(
                    f"Similar name ({nf['similarity_score']}%) + same state: "
                    f"'{matched['name']}' (#{matched['source_id']})"
                )
            elif nf["similarity_score"] >= 85:
                flags.append(
                    f"Similar name ({nf['similarity_score']}%): "
                    f"'{matched['name']}' (#{matched['source_id']})"
                )

            if nf.get("both_new"):
                name_total += 10
                flags.append("Both sellers onboarded in same batch")

        score += min(50, name_total)

        # ── Geographic clustering ─────────────────────────────
        seller_geo_flags = geo_by_seller.get(sid, [])
        for gf in seller_geo_flags:
            cnt = gf["count"]
            city = gf.get("city", "Unknown")
            if cnt > 3:
                score += 15
                flags.append(f"{cnt} new sellers from {city} this period")
            elif cnt > 1:
                score += 8
                other_names = [s["name"] for s in gf["sellers"]
                               if s["source_id"] != sid]
                flags.append(
                    f"City cluster ({cnt} sellers in {city}): "
                    + ", ".join(other_names[:3])
                )

        # ── Activity anomalies ────────────────────────────────
        af = activity_by_seller.get(sid)
        if af:
            for signal in af.get("signals", []):
                if signal == "no_auctions_14d":
                    score += 8
                    flags.append("No auctions created after 14+ days")
                elif signal == "no_billing_account":
                    score += 10
                    flags.append("No billing/Chargebee account linked")
                elif signal == "no_org_record_3d":
                    score += 5
                    flags.append("No org record after 3+ days")
                elif signal == "unusual_company_type":
                    score += 5
                    flags.append("Unusual company type code")

        # ── Contact dedup ─────────────────────────────────────
        for cf in contact_by_seller.get(sid, []):
            if cf["type"] == "shared_email":
                score += 25
                flags.append(f"Shared billing email with {cf['count']-1} other(s): {cf['value']}")
            elif cf["type"] == "shared_phone":
                score += 20
                flags.append(f"Shared phone with {cf['count']-1} other(s): {cf['value']}")
            elif cf["type"] == "shared_domain":
                score += 10
                flags.append(f"Shared email domain with {cf['count']-1} other(s): @{cf['value']}")

        # ── Web presence ──────────────────────────────────────
        web = web_results.get(sid)
        if web:
            conf = web.get("confidence", "uncertain")
            if conf == "suspicious":
                score += 20
                flags.append(f"Web check: SUSPICIOUS — {web.get('summary', '')}")
            elif conf == "uncertain":
                score += 10
                flags.append(f"Web check: uncertain — {web.get('summary', '')}")
            elif conf == "legitimate":
                score -= 10
                flags.append(f"Web check: legitimate — {web.get('summary', '')}")

            if web.get("red_flags"):
                for rf in web["red_flags"][:3]:
                    score += 5
                    flags.append(f"Web red flag: {rf}")

        # ── Final score ───────────────────────────────────────
        final_score = max(0, min(100, score))

        if final_score >= 60:
            risk_level = "HIGH"
        elif final_score >= 30:
            risk_level = "MEDIUM"
        elif final_score > 0:
            risk_level = "LOW"
        else:
            risk_level = "CLEAN"

        scored.append({
            **seller,
            "risk_score": final_score,
            "risk_level": risk_level,
            "flags": flags,
            "name_matches": len(seller_name_flags),
            "geo_clusters": len(seller_geo_flags),
            "web_confidence": web.get("confidence") if web else None,
        })

    risk_order = {"HIGH": 0, "MEDIUM": 1, "LOW": 2, "CLEAN": 3}
    scored.sort(key=lambda s: (risk_order.get(s["risk_level"], 4),
                                -s["risk_score"]))

    return scored
