"""Contact-info dedup: shared emails / domains / phones across sellers.

v1: Uses email + phone from dim.charge_customer (Chargebee billing contact).
    Free email providers (gmail/yahoo/etc.) only count if the FULL email matches.
    Custom domains shared across sellers are flagged regardless.

TODO (v2): Pull profile/auction registration emails + phones from production-profile
           or waflex SQL Server (wcompanymast) for deeper coverage.
"""

from collections import defaultdict

FREE_EMAIL_DOMAINS = {
    "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "aol.com",
    "icloud.com", "mail.com", "live.com", "msn.com", "ymail.com",
    "comcast.net", "verizon.net", "att.net", "sbcglobal.net", "cox.net",
    "me.com", "protonmail.com",
}


def _domain(email):
    if not email or "@" not in email:
        return None
    return email.split("@", 1)[1].strip().lower()


def _normalize_phone(phone):
    if not phone:
        return None
    digits = "".join(c for c in str(phone) if c.isdigit())
    if len(digits) >= 10:
        return digits[-10:]
    return None


def check_contact_duplicates(new_sellers, existing_sellers=None):
    """Flag sellers sharing email, domain, or phone across the new batch (and optionally existing)."""
    flags = []

    by_email = defaultdict(list)
    by_phone = defaultdict(list)
    by_domain = defaultdict(list)

    def index(seller, scope):
        email = (seller.get("cb_email") or "").strip().lower()
        phone = _normalize_phone(seller.get("cb_phone"))
        if email:
            by_email[email].append((scope, seller))
            d = _domain(email)
            if d and d not in FREE_EMAIL_DOMAINS:
                by_domain[d].append((scope, seller))
        if phone:
            by_phone[phone].append((scope, seller))

    for s in new_sellers:
        index(s, "new")
    if existing_sellers:
        for s in existing_sellers:
            if s.get("cb_email") or s.get("cb_phone"):
                index(s, "existing")

    for email, hits in by_email.items():
        new_hits = [h for h in hits if h[0] == "new"]
        if len(hits) > 1 and new_hits:
            flags.append({
                "type": "shared_email",
                "value": email,
                "sellers": [h[1] for h in hits],
                "count": len(hits),
            })

    for phone, hits in by_phone.items():
        new_hits = [h for h in hits if h[0] == "new"]
        if len(hits) > 1 and new_hits:
            flags.append({
                "type": "shared_phone",
                "value": phone,
                "sellers": [h[1] for h in hits],
                "count": len(hits),
            })

    for domain, hits in by_domain.items():
        new_hits = [h for h in hits if h[0] == "new"]
        if len(hits) > 1 and len(new_hits) >= 1:
            flags.append({
                "type": "shared_domain",
                "value": domain,
                "sellers": [h[1] for h in hits],
                "count": len(hits),
            })

    flags.sort(key=lambda f: -f["count"])
    return flags
