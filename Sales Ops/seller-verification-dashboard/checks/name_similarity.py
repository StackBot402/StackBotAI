"""
Name similarity checking for new sellers against all existing sellers.
Uses rapidfuzz for fast fuzzy matching across the full company universe.
"""

from rapidfuzz import fuzz, process
from collections import defaultdict

# Common words in auction company names that should be stripped before comparison
STOP_WORDS = {
    "auction", "auctions", "auctioneers", "auctioneer",
    "llc", "inc", "corp", "co", "company", "ltd", "group",
    "estate", "estates", "sales", "sale", "service", "services",
    "online", "house", "the", "and", "&", "of",
    "liquidation", "liquidations", "trading", "resell",
    "enterprises", "associates", "partners",
}


def normalize_name(name):
    """Strip punctuation, stop words, and normalize for comparison."""
    if not name:
        return ""
    name = name.lower().strip()
    for ch in ".,'-()!@#$%^*+=[]{}|\\/<>":
        name = name.replace(ch, " ")
    tokens = [t for t in name.split() if t not in STOP_WORDS and len(t) > 1]
    return " ".join(tokens)


def check_name_similarity(new_sellers, existing_sellers, threshold=85):
    """
    Compare each new seller name against all existing sellers.
    Returns list of flag dicts with match details.
    """
    flags = []

    existing_normalized = []
    for s in existing_sellers:
        norm = normalize_name(s.get("name", ""))
        if norm:
            existing_normalized.append({
                "source_id": s["source_id"],
                "name": s.get("name", ""),
                "normalized": norm,
                "city_id": s.get("country_state_city_id", 0),
                "state_id": s.get("country_state_id", 0),
                "onboarded_dt": s.get("onboarded_dt"),
            })

    exact_lookup = defaultdict(list)
    for ex in existing_normalized:
        exact_lookup[ex["normalized"]].append(ex)

    choices = [ex["normalized"] for ex in existing_normalized]
    choice_index = {i: ex for i, ex in enumerate(existing_normalized)}

    new_seller_ids = {s["source_id"] for s in new_sellers}

    for seller in new_sellers:
        norm_new = normalize_name(seller.get("name", ""))
        if not norm_new:
            continue

        seller_city = seller.get("country_state_city_id", 0)
        seller_state = seller.get("country_state_id", 0)

        # ── Check 1: Exact matches (after normalization) ──────
        if norm_new in exact_lookup:
            for match in exact_lookup[norm_new]:
                if match["source_id"] == seller["source_id"]:
                    continue
                if match["source_id"] in new_seller_ids:
                    continue

                flags.append({
                    "type": "exact_match",
                    "new_seller": seller,
                    "matched_seller": match,
                    "similarity_score": 100,
                    "same_city": seller_city == match["city_id"] and seller_city > 0,
                    "same_state": seller_state == match["state_id"],
                    "normalized_new": norm_new,
                    "normalized_existing": match["normalized"],
                })

        # ── Check 2: Fuzzy matches via rapidfuzz ──────────────
        results = process.extract(
            norm_new, choices,
            scorer=fuzz.token_sort_ratio,
            score_cutoff=threshold,
            limit=10,
        )

        for match_text, score, idx in results:
            matched = choice_index.get(idx)
            if not matched:
                continue
            if matched["source_id"] == seller["source_id"]:
                continue
            if matched["source_id"] in new_seller_ids:
                continue
            if score == 100 and matched["normalized"] == norm_new:
                continue

            flags.append({
                "type": "fuzzy_match",
                "new_seller": seller,
                "matched_seller": matched,
                "similarity_score": score,
                "same_city": seller_city == matched["city_id"] and seller_city > 0,
                "same_state": seller_state == matched["state_id"],
                "normalized_new": norm_new,
                "normalized_existing": matched["normalized"],
            })

    # ── Check 3: New-to-new duplicates ────────────────────────
    for i, s1 in enumerate(new_sellers):
        norm1 = normalize_name(s1.get("name", ""))
        if not norm1:
            continue
        for s2 in new_sellers[i + 1:]:
            norm2 = normalize_name(s2.get("name", ""))
            if not norm2:
                continue
            score = fuzz.token_sort_ratio(norm1, norm2)
            if score >= threshold:
                flags.append({
                    "type": "exact_match" if score == 100 else "fuzzy_match",
                    "new_seller": s1,
                    "matched_seller": {
                        "source_id": s2["source_id"],
                        "name": s2.get("name", ""),
                        "normalized": norm2,
                        "city_id": s2.get("country_state_city_id", 0),
                        "state_id": s2.get("country_state_id", 0),
                        "onboarded_dt": s2.get("onboarded_dt"),
                    },
                    "similarity_score": score,
                    "same_city": (s1.get("country_state_city_id", 0) ==
                                  s2.get("country_state_city_id", 0) and
                                  s1.get("country_state_city_id", 0) > 0),
                    "same_state": (s1.get("country_state_id", 0) ==
                                   s2.get("country_state_id", 0)),
                    "normalized_new": norm1,
                    "normalized_existing": norm2,
                    "both_new": True,
                })

    seen = set()
    deduped = []
    for f in flags:
        key = (f["new_seller"]["source_id"],
               f["matched_seller"]["source_id"])
        if key not in seen:
            seen.add(key)
            deduped.append(f)

    deduped.sort(key=lambda f: (
        -(1 if f["type"] == "exact_match" else 0),
        -(1 if f["same_city"] else 0),
        -f["similarity_score"],
    ))

    return deduped
