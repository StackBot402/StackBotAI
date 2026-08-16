from datetime import date

from src.transforms.cadence import assign_tier, median_gap_days, tier_from_median
from src.utils.config import load_rules


def test_weekly_tier_from_median():
    rules = load_rules()
    assert tier_from_median(5.0, rules) == "weekly"
    assert tier_from_median(15.0, rules) == "monthly"


def test_median_gap_weekly_pattern():
    d = [date(2026, 1, 1), date(2026, 1, 8), date(2026, 1, 15)]
    assert median_gap_days(d) == 7.0


def test_assign_tier_insufficient_history_defaults_monthly():
    rules = load_rules()
    seasonal = {"sellers": []}
    tier, med, _ = assign_tier(
        [date(2026, 4, 1)],
        date(2026, 4, 20),
        rules,
        seller_id="x",
        seasonal_config=seasonal,
    )
    assert tier == "monthly"
    assert med is None
