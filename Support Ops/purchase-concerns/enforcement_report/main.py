"""Orchestrate the weekly enforcement report.

Default is --dry-run (compute + write files, do not email/Slack) until output
is confirmed. Pass --send to deliver.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from datetime import date, datetime
from pathlib import Path

from . import enforcement_log
from .config import (
    UNRESOLVED_ID_WARN_PCT,
    DataSourceError,
    Settings,
    ensure_dirs,
    load_settings,
    windows_from_as_of,
    NONE_ASSIGNED,
)
from . import hubspot_client
from . import intercom_client
from . import notify
from . import report
from . import warehouse
from .logic import apply_triggers, compute_baselines, dedup_complaints, is_high_impact, trigger_counts

log = logging.getLogger(__name__)


def _parse_as_of(value: str | None) -> date | None:
    if not value:
        return None
    return datetime.strptime(value, "%Y-%m-%d").date()


def _load_owners_json(path: str) -> dict[str, str]:
    """Map ChargeBee ID -> HubSpot owner display name from MCP lookup output."""
    payload = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(payload, dict) and isinstance(payload.get("owners"), dict):
        payload = payload["owners"]
    if not isinstance(payload, dict):
        raise DataSourceError(
            "HubSpot",
            "--owners-json must be an object mapping chargebee_id to owner name",
        )
    out: dict[str, str] = {}
    for key, value in payload.items():
        name = str(value or "").strip() or NONE_ASSIGNED
        out[str(key)] = name
    return out


def run(
    *,
    as_of: date | None,
    dry_run: bool,
    no_slack: bool,
    no_email: bool,
    limit: int | None,
    settings: Settings | None = None,
    tickets_json: str | None = None,
    metrics_json: str | None = None,
    platform_lots: float | None = None,
    skip_hubspot: bool = False,
    owners_json: str | None = None,
) -> int:
    ensure_dirs()
    windows = windows_from_as_of(as_of)
    log.info(
        "Windows: complaints %s–%s · TTM %s–%s · as-of %s · dry_run=%s",
        windows.w90_start.isoformat(),
        windows.yesterday_iso,
        windows.ttm_start.isoformat(),
        windows.yesterday_iso,
        windows.as_of_iso,
        dry_run,
    )

    settings = settings or load_settings(require_notify=not dry_run and not (no_email and no_slack))

    if tickets_json:
        import json
        from pathlib import Path

        tickets = json.loads(Path(tickets_json).read_text(encoding="utf-8"))
        if isinstance(tickets, dict):
            tickets = tickets.get("tickets") or tickets.get("data") or []
        attr_map = {"source": tickets_json}
        log.info("Loaded %s tickets from %s", len(tickets), tickets_json)
    else:
        tickets, attr_map = intercom_client.fetch_purchase_concerns(settings, windows, limit=limit)
    log.info("Attribute map in use: %s", attr_map)
    complaints = dedup_complaints(tickets)

    ids = sorted({(c.get("auctioneer_customer_id") or "").strip() for c in complaints if (c.get("auctioneer_customer_id") or "").strip()})

    if metrics_json:
        import json
        from pathlib import Path

        payload = json.loads(Path(metrics_json).read_text(encoding="utf-8"))
        rows = payload.get("sellers") if isinstance(payload, dict) else payload
        metrics_by_id = {str(r["chargebee_id"]): r for r in rows if r.get("chargebee_id") is not None}
        unresolved_ids = [i for i in ids if i not in metrics_by_id]
        lots = platform_lots
        if lots is None:
            lots = float(payload.get("platform_lots_90d") or 0) if isinstance(payload, dict) else 0.0
        log.info("Loaded warehouse metrics for %s sellers from %s", len(metrics_by_id), metrics_json)
    else:
        metrics_by_id, unresolved_ids = warehouse.fetch_seller_metrics(settings, ids, windows)
        lots = warehouse.fetch_platform_lots(settings, windows) if platform_lots is None else platform_lots
    if platform_lots is not None:
        lots = platform_lots
    baselines = compute_baselines(complaints, float(lots or 0))

    if ids:
        pct = len(unresolved_ids) / len(ids)
        if pct > UNRESOLVED_ID_WARN_PCT:
            log.error(
                "COVERAGE FLAG: %.1f%% of Auctioneer Customer IDs failed dim.company lookup (%s / %s)",
                pct * 100,
                len(unresolved_ids),
                len(ids),
            )

    log_rows = enforcement_log.read_all()
    flagged = apply_triggers(
        complaints,
        metrics_by_id,
        unresolved_ids,
        baselines,
        log_rows,
        windows,
    )

    owners: dict[str, str] = {}
    if owners_json:
        owners = _load_owners_json(owners_json)
        log.info("Loaded %s HubSpot owners from %s", len(owners), owners_json)
    elif flagged and not skip_hubspot and settings.hubspot_token:
        owners = hubspot_client.lookup_owners(
            settings,
            [
                {
                    "chargebee_id": r.chargebee_id,
                    "seller_name": r.seller_name,
                    "domain": r.domain,
                }
                for r in flagged
            ],
        )
    elif flagged:
        log.warning(
            "Skipping HubSpot owner lookup (no --owners-json, token missing, or --skip-hubspot)"
        )
    for row in flagged:
        row.hubspot_owner = owners.get(row.chargebee_id) or NONE_ASSIGNED

    df = report.rows_to_dataframe(flagged, windows)
    csv_path = report.write_csv(df, windows.as_of_iso)
    html_path = report.write_html(
        df,
        flagged,
        windows,
        baselines,
        unresolved_ids,
        total_ids=len(ids),
    )
    n_vip = sum(1 for r in flagged if r.vip_tier in ("VIP 1", "VIP 2"))
    high_open = sum(
        1 for c in complaints
        if is_high_impact(c.get("impact_level")) and c.get("open")
    )
    prior_baseline = notify.load_prior_baseline(windows.as_of_iso)
    text_body, html_body = notify.build_email_body(
        n_flagged=len(flagged),
        n_vip=n_vip,
        baseline_all=float(baselines.get("all") or 0),
        prior_baseline=prior_baseline,
        high_open=high_open,
        counts=trigger_counts(flagged),
    )
    notify.save_run_stats(windows.as_of_iso, baselines, len(flagged))

    log.info("Wrote %s and %s (%s flagged)", csv_path, html_path, len(flagged))

    if dry_run:
        log.info("Dry-run: skipping email and Slack. Pass --send to deliver.")
        return 0

    if not no_email:
        notify.send_email(
            settings,
            as_of=windows.as_of_iso,
            text_body=text_body,
            html_body=html_body,
            csv_path=csv_path,
            n_flagged=len(flagged),
        )
    if not no_slack:
        notify.post_slack_report(
            settings,
            as_of=windows.as_of_iso,
            rows=flagged,
            csv_path=csv_path,
        )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Weekly Seller Enforcement Report")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Compute and write files only (default unless --send)",
    )
    parser.add_argument(
        "--no-send",
        action="store_true",
        help="Alias for --dry-run",
    )
    parser.add_argument(
        "--send",
        action="store_true",
        help="Email and Slack the report (overrides the dry-run default)",
    )
    parser.add_argument("--no-slack", action="store_true")
    parser.add_argument("--no-email", action="store_true")
    parser.add_argument("--as-of", metavar="YYYY-MM-DD", help="Reproduce a past run")
    parser.add_argument("--limit", type=int, metavar="N", help="Cap Intercom pull for testing")
    parser.add_argument("--tickets-json", help="Skip Intercom; load flattened tickets from JSON")
    parser.add_argument("--metrics-json", help="Skip warehouse DSN; load seller metrics JSON")
    parser.add_argument("--platform-lots", type=float, help="Override platform lots sold (90d)")
    parser.add_argument("--skip-hubspot", action="store_true")
    parser.add_argument(
        "--owners-json",
        help="Skip HubSpot API token; load {chargebee_id: owner_name} from MCP lookup",
    )
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )

    dry_run = True
    if args.send:
        dry_run = False
    if args.dry_run or args.no_send:
        dry_run = True

    settings: Settings | None = None
    try:
        settings = load_settings(require_notify=not dry_run and not (args.no_email and args.no_slack))
        return run(
            as_of=_parse_as_of(args.as_of),
            dry_run=dry_run,
            no_slack=args.no_slack,
            no_email=args.no_email,
            limit=args.limit,
            settings=settings,
            tickets_json=args.tickets_json,
            metrics_json=args.metrics_json,
            platform_lots=args.platform_lots,
            skip_hubspot=args.skip_hubspot,
            owners_json=args.owners_json,
        )
    except DataSourceError as exc:
        log.error("%s", exc)
        try:
            cfg = settings or load_settings(require_notify=False)
        except Exception:
            cfg = None
        if cfg and not args.no_slack:
            notify.post_slack_error(cfg, str(exc))
        return 2
    except Exception as exc:  # noqa: BLE001
        log.exception("Unhandled failure")
        try:
            cfg = settings or load_settings(require_notify=False)
            if cfg and not args.no_slack:
                notify.post_slack_error(cfg, f"{type(exc).__name__}: {exc}")
        except Exception:
            pass
        return 1


if __name__ == "__main__":
    sys.exit(main())
