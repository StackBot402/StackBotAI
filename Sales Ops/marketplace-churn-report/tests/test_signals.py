from datetime import date

from src.transforms.signals import (
    primary_trigger_days_since_auction,
    risk_severity,
    secondary_gmv_decline,
)
from src.utils.config import load_rules


def test_primary_weekly_flags_after_14_days():
    rules = load_rules()
    r = primary_trigger_days_since_auction(
        "weekly", 20, rules, as_of=date(2026, 4, 20)
    )
    assert r.fired


def test_gmv_decline_secondary():
    rules = load_rules()
    r = secondary_gmv_decline(50.0, 100.0, rules)
    assert r.fired


def test_risk_severity_high_when_three_secondaries():
    rules = load_rules()
    from src.transforms.signals import SignalResult

    primary = SignalResult("primary_days_since_auction", False, "")
    sec = [
        SignalResult("secondary_gmv_decline", True, ""),
        SignalResult("secondary_payment_failure", True, ""),
        SignalResult("secondary_negative_csat", True, ""),
    ]
    assert risk_severity(primary, sec, rules) == "High"
