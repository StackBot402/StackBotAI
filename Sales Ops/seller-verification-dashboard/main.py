#!/usr/bin/env python3
"""
HiBid Weekly Seller Fraud Detection Tool

Live mode (requires DB credentials in .env):
    python main.py --days 7 --web-check

Cache mode (during fine-tuning, data pre-fetched via MCP):
    python main.py --from-cache --days 7

Connection check:
    python main.py --doctor
"""

import csv
import os
import sys
import time
from datetime import datetime, timedelta

import click

import config
from data.pull_new_sellers import pull_new_sellers
from data.pull_existing import pull_existing_sellers
from data.enrich_sellers import enrich_sellers
from checks.name_similarity import check_name_similarity
from checks.geo_clustering import check_geo_duplicates
from checks.activity_check import check_activity_signals
from checks.contact_dedup import check_contact_duplicates
from checks.web_presence import check_web_presence_batch
from scoring.risk_scorer import score_all_sellers
from report.generate_html import generate_report


def date_to_int(dt: datetime) -> int:
    return int(dt.strftime("%Y%m%d"))


def _doctor():
    """Print the status of every external dependency."""
    click.echo("\nDoctor: checking external dependencies\n" + "─" * 60)

    for prefix, label in [
        ("WAREHOUSE", "Warehouse DB"),
        ("AUCTION", "Production-Auction DB"),
        ("PROFILE", "Production-Profile DB"),
    ]:
        if config.db_configured(prefix):
            try:
                import psycopg2
                conn = psycopg2.connect(connect_timeout=5, **config.get_db_dsn(prefix))
                conn.close()
                click.echo(f"  [OK]   {label} — connection successful")
            except Exception as e:
                click.echo(f"  [FAIL] {label} — {e}")
        else:
            click.echo(f"  [SKIP] {label} — env vars not set (run --from-cache)")

    if config.ANTHROPIC_API_KEY:
        click.echo(f"  [OK]   Anthropic API key set (model: {config.ANTHROPIC_MODEL})")
    else:
        click.echo(f"  [SKIP] Anthropic API key not set (skip --web-check)")

    for path, label in [
        (config.CACHE_NEW_SELLERS, "Cache: new_sellers.json"),
        (config.CACHE_EXISTING_SELLERS, "Cache: existing_sellers.json"),
        (config.CACHE_ENRICHMENT, "Cache: enrichment.json"),
    ]:
        if path.exists():
            sz_kb = path.stat().st_size / 1024
            click.echo(f"  [OK]   {label} ({sz_kb:,.0f} KB)")
        else:
            click.echo(f"  [MISS] {label} — not yet populated")

    click.echo("─" * 60 + "\n")


@click.command()
@click.option("--days", default=7, help="Lookback period in days")
@click.option("--from-date", "from_dt", default=None, help="Start date YYYYMMDD")
@click.option("--to-date", "to_dt", default=None, help="End date YYYYMMDD")
@click.option("--web-check", is_flag=True, help="Run Claude web presence checks (slower)")
@click.option("--format", "out_fmt", default=None,
              type=click.Choice(["html", "csv", "both"]),
              help="Output format (default: from .env, fallback 'both')")
@click.option("--output-dir", default=None, help="Output directory")
@click.option("--from-cache", is_flag=True,
              help="Read pre-fetched data from output/cache (skip live DB)")
@click.option("--doctor", is_flag=True, help="Check connections + cache, then exit")
def main(days, from_dt, to_dt, web_check, out_fmt, output_dir, from_cache, doctor):
    """HiBid Weekly Seller Fraud Detection."""
    if doctor:
        _doctor()
        return

    if out_fmt is None:
        out_fmt = config.OUTPUT_FORMAT_DEFAULT
    output_dir = output_dir or str(config.OUTPUT_DIR)
    os.makedirs(output_dir, exist_ok=True)

    today = datetime.now()
    if from_dt and to_dt:
        cutoff_dt = int(from_dt)
        end_dt = int(to_dt)
    else:
        cutoff_dt = date_to_int(today - timedelta(days=days))
        end_dt = date_to_int(today)

    click.echo(f"\n{'='*60}")
    click.echo(f"  HiBid Seller Fraud Detection")
    click.echo(f"  Period: {cutoff_dt} → {end_dt}")
    click.echo(f"  Mode:   {'CACHE' if from_cache else 'LIVE'}")
    click.echo(f"  Web presence checks: {'ON' if web_check else 'OFF'}")
    click.echo(f"{'='*60}\n")

    # ── Step 1: Pull new sellers ───────────────────────────────
    t0 = time.time()
    click.echo("Step 1/6: Pulling new seller onboards...")
    new_sellers = pull_new_sellers(cutoff_dt, end_dt, from_cache=from_cache)
    click.echo(f"  Found {len(new_sellers)} new sellers ({time.time()-t0:.2f}s)\n")

    if not new_sellers:
        click.echo("No new sellers found for this period. Exiting.")
        return

    # ── Step 2: Pull existing sellers for comparison ───────────
    t0 = time.time()
    click.echo("Step 2/6: Loading existing seller database for comparison...")
    existing_sellers = pull_existing_sellers(from_cache=from_cache)
    click.echo(f"  Loaded {len(existing_sellers)} existing sellers ({time.time()-t0:.2f}s)\n")

    # ── Step 3: Enrich with auction/billing data ───────────────
    t0 = time.time()
    click.echo("Step 3/6: Enriching seller data...")
    enrich_sellers(new_sellers, from_cache=from_cache)
    click.echo(f"  Enriched {len(new_sellers)} sellers ({time.time()-t0:.2f}s)\n")

    # ── Step 4: Run automated checks ──────────────────────────
    click.echo("Step 4/6: Running fraud checks...")

    t0 = time.time()
    click.echo("  → Name similarity check...")
    name_flags = check_name_similarity(
        new_sellers, existing_sellers,
        threshold=config.NAME_SIMILARITY_THRESHOLD,
    )
    click.echo(f"    Found {len(name_flags)} name matches ({time.time()-t0:.2f}s)")

    click.echo("  → Geographic clustering check...")
    geo_flags = check_geo_duplicates(new_sellers)
    click.echo(f"    Found {len(geo_flags)} city clusters")

    click.echo("  → Activity anomaly check...")
    activity_flags = check_activity_signals(new_sellers)
    click.echo(f"    Found {len(activity_flags)} activity flags")

    click.echo("  → Contact dedup check...")
    contact_flags = check_contact_duplicates(new_sellers)
    click.echo(f"    Found {len(contact_flags)} shared-contact flags")

    # ── Step 5: Web presence (optional) ────────────────────────
    web_results = {}
    if web_check:
        click.echo("\nStep 5/6: Running web presence checks via Claude...")
        flagged_ids = set()
        for f in name_flags:
            flagged_ids.add(f["new_seller"]["source_id"])
        for f in geo_flags:
            for s in f["sellers"]:
                flagged_ids.add(s["source_id"])
        for f in activity_flags:
            flagged_ids.add(f["seller"]["source_id"])
        for f in contact_flags:
            for s in f["sellers"]:
                if s.get("source_id"):
                    flagged_ids.add(s["source_id"])

        flagged_sellers = [s for s in new_sellers if s["source_id"] in flagged_ids]
        if flagged_sellers:
            web_results = check_web_presence_batch(flagged_sellers)
            click.echo(f"    Checked {len(web_results)} sellers")
        else:
            click.echo("    No flagged sellers to web-check")
    else:
        click.echo("\nStep 5/6: Skipping web presence checks (use --web-check)")

    # ── Step 6: Score and generate report ──────────────────────
    click.echo("\nStep 6/6: Scoring and generating report...")

    all_checks = {
        "name_flags": name_flags,
        "geo_flags": geo_flags,
        "activity_flags": activity_flags,
        "contact_flags": contact_flags,
        "web_results": web_results,
    }

    scored = score_all_sellers(new_sellers, all_checks)

    high = [s for s in scored if s["risk_level"] == "HIGH"]
    med = [s for s in scored if s["risk_level"] == "MEDIUM"]
    low = [s for s in scored if s["risk_level"] == "LOW"]
    clean = [s for s in scored if s["risk_level"] == "CLEAN"]

    click.echo(f"\n{'─'*60}")
    click.echo(f"  RESULTS SUMMARY")
    click.echo(f"{'─'*60}")
    click.echo(f"  Total new sellers:  {len(new_sellers)}")
    click.echo(f"  HIGH risk:       {len(high)}")
    click.echo(f"  MEDIUM risk:     {len(med)}")
    click.echo(f"  LOW risk:        {len(low)}")
    click.echo(f"  CLEAN:           {len(clean)}")
    click.echo(f"{'─'*60}\n")

    if high:
        click.echo("  HIGH RISK SELLERS:")
        for s in high:
            click.echo(f"    #{s['source_id']} {s['name']}  (score {s['risk_score']})")
            for flag in s.get("flags", []):
                click.echo(f"      - {flag}")
        click.echo()

    timestamp = today.strftime("%Y%m%d_%H%M")

    if out_fmt in ("html", "both"):
        html_path = os.path.join(output_dir, f"seller_review_{timestamp}.html")
        generate_report(scored, all_checks, html_path, cutoff_dt, end_dt)
        click.echo(f"  HTML report: {html_path}")

    if out_fmt in ("csv", "both"):
        csv_path = os.path.join(output_dir, f"seller_review_{timestamp}.csv")
        with open(csv_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=[
                "source_id", "name", "city", "state", "onboarded_dt",
                "risk_level", "risk_score", "flags", "soldby_rep",
                "auction_count", "web_confidence",
            ])
            writer.writeheader()
            for s in scored:
                writer.writerow({
                    "source_id": s["source_id"],
                    "name": s["name"],
                    "city": s.get("city_name", ""),
                    "state": s.get("state_name", ""),
                    "onboarded_dt": s["onboarded_dt"],
                    "risk_level": s["risk_level"],
                    "risk_score": s["risk_score"],
                    "flags": "; ".join(s.get("flags", [])),
                    "soldby_rep": s.get("soldby_rep", ""),
                    "auction_count": s.get("auction_count", 0),
                    "web_confidence": s.get("web_confidence", ""),
                })
        click.echo(f"  CSV report:  {csv_path}")

    click.echo(f"\nDone. Review the report before sending to account services.\n")


if __name__ == "__main__":
    main()
