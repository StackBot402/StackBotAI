"""CLI: python -m enforcement_report.log add|list"""

from __future__ import annotations

import argparse
import json
import sys

from .config import CANONICAL_ACTIONS
from .enforcement_log import add_entry, read_all


def _cmd_add(args: argparse.Namespace) -> int:
    row_id = add_entry(
        seller_chargebee_id=args.seller_id,
        seller_name=args.seller_name,
        action=args.action,
        action_date=args.date,
        trigger_metrics=args.metrics or "",
        approved_by=args.approved_by or "",
        sent_by=args.sent_by or "",
        notes=args.notes or "",
    )
    print(f"logged id={row_id}")
    return 0


def _cmd_list(args: argparse.Namespace) -> int:
    rows = read_all()
    if args.seller_id:
        rows = [r for r in rows if r["seller_chargebee_id"] == args.seller_id]
    if args.json:
        print(json.dumps(rows, indent=2))
        return 0
    if not rows:
        print("(empty)")
        return 0
    for r in rows:
        print(
            f"{r['action_date']}\t{r['seller_chargebee_id']}\t{r['seller_name']}\t"
            f"{r['action']}\t{r['trigger_metrics'] or ''}"
        )
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m enforcement_report.log",
        description="Record or list seller enforcement actions. The weekly job never writes these.",
    )
    sub = parser.add_subparsers(dest="cmd", required=True)

    add_p = sub.add_parser("add", help="Append an action after a communication is sent")
    add_p.add_argument("--seller-id", required=True, help="ChargeBee / Auctioneer Customer ID")
    add_p.add_argument("--seller-name", required=True)
    add_p.add_argument("--action", required=True, choices=CANONICAL_ACTIONS)
    add_p.add_argument("--date", help="YYYY-MM-DD (default: today)")
    add_p.add_argument("--metrics", help="Trigger metrics snapshot, e.g. '6 complaints, 4.1/1,000 = 32×'")
    add_p.add_argument("--approved-by")
    add_p.add_argument("--sent-by")
    add_p.add_argument("--notes")
    add_p.set_defaults(func=_cmd_add)

    list_p = sub.add_parser("list", help="Print the log")
    list_p.add_argument("--seller-id")
    list_p.add_argument("--json", action="store_true")
    list_p.set_defaults(func=_cmd_list)

    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
