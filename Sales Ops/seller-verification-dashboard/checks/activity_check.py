"""Activity-anomaly check: sellers behaving unusually post-onboarding."""

from datetime import datetime

import config


def _days_since(yyyymmdd: int) -> int:
    if not yyyymmdd:
        return 0
    s = str(yyyymmdd)
    if len(s) != 8:
        return 0
    try:
        d = datetime(int(s[0:4]), int(s[4:6]), int(s[6:8]))
        return (datetime.now() - d).days
    except (ValueError, TypeError):
        return 0


def check_activity_signals(sellers_enriched):
    """Flag sellers with suspicious post-onboarding patterns.

    Notes on signals we deliberately do NOT raise:
      - "Unattributed" sales rep is the legitimate Chargebee value when no
        rep is assigned, not a fraud signal.
      - Same-day "no org record yet" is normal provisioning lag; we wait 3+
        days before treating it as suspicious.
    """
    flags = []
    for s in sellers_enriched:
        signals = []

        days_since = _days_since(s.get("onboarded_dt"))
        if days_since > config.DAYS_NO_ACTIVITY_FLAG and s.get("auction_count", 0) == 0:
            signals.append("no_auctions_14d")

        if days_since > 3 and not s.get("org_id"):
            signals.append("no_org_record_3d")

        if not s.get("chargebee_id"):
            signals.append("no_billing_account")

        ctype = s.get("company_type")
        if ctype is not None and ctype == 0:
            signals.append("unusual_company_type")

        if signals:
            flags.append({"seller": s, "signals": signals})

    return flags
