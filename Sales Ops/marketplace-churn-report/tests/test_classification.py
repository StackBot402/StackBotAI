from datetime import date

from src.transforms.classification import ClassificationContext, classify_status
from src.utils.config import load_rules


def test_hard_churn_classified():
    rules = load_rules()
    ctx = ClassificationContext(
        seller_id="s",
        tier="monthly",
        as_of=date(2026, 4, 20),
        days_since_last_auction=200,
        gmv_t90=0,
        gmv_prior90=100,
        marketplace_mrr=0,
        plan_downgrade_t90=False,
        user_count_drop_t90=False,
        payment_failure_t60=False,
        negative_csat_t60=0,
        escalated_open_days=None,
        competitor_mention_t60=False,
        ad_spend_t180=0,
        ad_spend_t30=0,
        marketplace_line_canceled=True,
        marketplace_mrr_zero_streak_days=45,
        chargebee_change_t180=False,
        zero_ads_90=True,
        competitor_migration_tag=False,
        stated_intent_to_leave=False,
    )
    status, _, _ = classify_status(ctx, rules)
    assert status == "Churned"
