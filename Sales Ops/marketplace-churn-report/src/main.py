"""
Entry point: `python -m src.main` from `marketplace-churn-report/`.

Use `--sample` until warehouse / Chargebee / Intercom connectors are implemented.
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

from src.output.churn_risk import filter_churn_risk
from src.output.churned_log import filter_churned_log
from src.output.rules_tab import render_rules_document
from src.output.seller_reference import build_seller_reference_from_fixture
from src.output.workbook import write_workbook
from src.utils.config import load_marketplace_plans, load_rules, load_seasonal_sellers
from src.utils.logging import setup_logging
from src.utils.paths import project_root

logger = logging.getLogger(__name__)


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Build marketplace_churn_report.xlsx")
    p.add_argument(
        "--sample",
        action="store_true",
        help="Use tests/fixtures/sample_sellers.json (no live APIs)",
    )
    p.add_argument(
        "-o",
        "--output",
        type=Path,
        default=project_root() / "output" / "marketplace_churn_report.xlsx",
        help="Output .xlsx path",
    )
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    setup_logging()
    args = _parse_args(argv)
    rules = load_rules()
    seasonal = load_seasonal_sellers()
    mp = load_marketplace_plans()

    if args.sample:
        fixture = project_root() / "tests" / "fixtures" / "sample_sellers.json"
        if not fixture.is_file():
            logger.error("Missing %s", fixture)
            return 1
        ref = build_seller_reference_from_fixture(fixture, rules, seasonal)
    else:
        logger.error(
            "Live data path is not implemented yet. Run with --sample, or wire "
            "sources/chargebee.py, sources/warehouse.py, and sources/intercom.py."
        )
        return 1

    churn_risk = filter_churn_risk(ref)
    churned = filter_churned_log(ref)
    rules_text = render_rules_document(rules, mp, seasonal)

    write_workbook(
        args.output,
        seller_reference=ref,
        churn_risk=churn_risk,
        churned_log=churned,
        rules_text=rules_text,
    )
    logger.info("Wrote %s", args.output.resolve())
    return 0


if __name__ == "__main__":
    sys.exit(main())
