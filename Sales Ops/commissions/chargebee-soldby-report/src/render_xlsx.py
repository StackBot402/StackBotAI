"""Render the Chargebee Sold By weekly report as an .xlsx with two tabs.

Reads cache JSON files written by the data-pull step (currently populated
via MCP queries by the agent; see ../README.md). Produces a workbook with:

  Tab 1: New & Restart Customers   (action list — MISSING rows highlighted)
  Tab 2: Fixed Advertising Billed  (verification list — MISSING rows highlighted)

Run:
    python src/render_xlsx.py
"""

import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

PROJECT_ROOT = Path(__file__).resolve().parent.parent
CACHE_ROOT = PROJECT_ROOT / "output" / "cache"
OUTPUT_DIR = PROJECT_ROOT / "output"
WEEK_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def pick_week_dir(week_arg: str | None) -> tuple[Path, str]:
    if week_arg:
        d = CACHE_ROOT / week_arg
        if not d.exists():
            sys.exit(f"week cache folder not found: {d}")
        return d, week_arg
    subdirs = sorted(p.name for p in CACHE_ROOT.iterdir() if p.is_dir() and WEEK_RE.match(p.name))
    if not subdirs:
        sys.exit(f"no week-of cache folders under {CACHE_ROOT}")
    return CACHE_ROOT / subdirs[-1], subdirs[-1]

MISSING_FILL = PatternFill("solid", fgColor="FFE6B3")  # soft amber
HEADER_FILL = PatternFill("solid", fgColor="1F4E78")
HEADER_FONT = Font(bold=True, color="FFFFFF")
WRAP = Alignment(wrap_text=True, vertical="top")


def load_json(cache_dir: Path, name: str) -> dict:
    path = cache_dir / name
    if not path.exists():
        sys.exit(f"missing cache file: {path}")
    return json.loads(path.read_text(encoding="utf-8"))


def is_missing(rep: str | None) -> bool:
    if not rep:
        return True
    return rep.strip().lower() == "unattributed"


def fmt_dt(yyyymmdd: int | None) -> str:
    if not yyyymmdd:
        return ""
    s = str(yyyymmdd)
    return f"{s[:4]}-{s[4:6]}-{s[6:8]}"


def fmt_money_cents(cents) -> float:
    try:
        return round(int(cents) / 100.0, 2)
    except (TypeError, ValueError):
        return 0.0


def style_header(ws, last_col_letter: str):
    for cell in ws[1]:
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{last_col_letter}{ws.max_row}"


def autosize(ws, max_width: int = 50):
    for col in ws.columns:
        letter = get_column_letter(col[0].column)
        longest = max((len(str(c.value)) for c in col if c.value is not None), default=0)
        ws.column_dimensions[letter].width = min(max(longest + 2, 10), max_width)


def build_tab1(wb: Workbook, new_data: dict, restart_data: dict, suggestions: dict) -> int:
    ws = wb.create_sheet("New & Restart Customers")
    headers = [
        "Action", "Type", "Company", "Contact", "Email", "Chargebee ID",
        "Billed ($)", "First Invoice", "First-Ever Date",
        "Current Sold By", "Suggested Sold By (HubSpot)",
        "HubSpot Deal Pipeline", "HubSpot Deal Close",
    ]
    ws.append(headers)

    rows = []
    for r in new_data["rows"]:
        rows.append({
            "type": "NEW",
            "company": r.get("company") or "",
            "contact": r.get("contact") or "",
            "email": r.get("email") or "",
            "customer_id": r["customer_id"],
            "billed": fmt_money_cents(r.get("billed_cents")),
            "first_dt": fmt_dt(r.get("first_dt")),
            "first_ever_dt": fmt_dt(r.get("first_dt")),
            "current_rep": r.get("soldby_rep") or "",
        })
    for r in restart_data["rows"]:
        rows.append({
            "type": "RESTART",
            "company": r.get("company") or "",
            "contact": r.get("contact") or "",
            "email": r.get("email") or "",
            "customer_id": r["customer_id"],
            "billed": fmt_money_cents(r.get("billed_cents")),
            "first_dt": fmt_dt(r.get("sub_first_dt")),
            "first_ever_dt": fmt_dt(r.get("first_ever_dt")),
            "current_rep": r.get("soldby_rep") or "",
        })

    # MISSING rows first, then by billed desc
    rows.sort(key=lambda r: (not is_missing(r["current_rep"]), -r["billed"]))

    missing_count = 0
    no_deal_count = 0
    for r in rows:
        missing = is_missing(r["current_rep"])
        if missing:
            missing_count += 1
        sugg = suggestions.get("suggestions", {}).get(r["customer_id"], {})
        has_hs_deal = bool(sugg.get("hs_deal_id"))
        if not has_hs_deal:
            no_deal_count += 1
        action = "MISSING" if missing else "OK"
        ws.append([
            action,
            r["type"],
            r["company"],
            r["contact"],
            r["email"],
            r["customer_id"],
            r["billed"],
            r["first_dt"],
            r["first_ever_dt"],
            r["current_rep"],
            sugg.get("suggested_rep") or ("" if has_hs_deal else "(no HubSpot deal found)"),
            sugg.get("deal_pipeline", ""),
            sugg.get("deal_closedate", ""),
        ])
        if missing:
            for col_idx in range(1, len(headers) + 1):
                ws.cell(row=ws.max_row, column=col_idx).fill = MISSING_FILL
    if no_deal_count:
        print(f"  Tab 1 — {no_deal_count} customer(s) have no HubSpot deal on record")

    style_header(ws, get_column_letter(len(headers)))
    autosize(ws)
    return missing_count


def build_tab2(wb: Workbook, ad_data: dict) -> int:
    ws = wb.create_sheet("Fixed Advertising Billed")
    headers = [
        "Action", "Company", "Contact", "Email", "Chargebee ID",
        "Advertising ($)", "Ad Products", "Current Sold By",
    ]
    ws.append(headers)

    rows = sorted(
        ad_data["rows"],
        key=lambda r: (not is_missing(r.get("soldby_rep")), -fmt_money_cents(r.get("ad_net_cents"))),
    )

    missing_count = 0
    for r in rows:
        missing = is_missing(r.get("soldby_rep"))
        if missing:
            missing_count += 1
        ws.append([
            "MISSING" if missing else "OK",
            r.get("company") or "",
            r.get("contact") or "",
            r.get("email") or "",
            r["customer_id"],
            fmt_money_cents(r.get("ad_net_cents")),
            r.get("account_labels") or "",
            r.get("soldby_rep") or "",
        ])
        if missing:
            for col_idx in range(1, len(headers) + 1):
                ws.cell(row=ws.max_row, column=col_idx).fill = MISSING_FILL

    style_header(ws, get_column_letter(len(headers)))
    autosize(ws)
    return missing_count


def build_summary(wb: Workbook, window_label: str, n_new: int, n_restart: int,
                  t1_missing: int, n_ads: int, t2_missing: int):
    ws = wb.create_sheet("Summary", 0)
    ws.append(["Chargebee Sold By Weekly Report"])
    ws["A1"].font = Font(bold=True, size=14)
    ws.append([f"Window: {window_label}"])
    ws.append([f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}"])
    ws.append([])
    ws.append(["Tab 1 — New & Restart Customers"])
    ws.append(["  New customers (first-ever invoice)", n_new])
    ws.append(["  Restart customers (new subscription, prior history)", n_restart])
    ws.append(["  MISSING Sold By rep", t1_missing])
    ws.append([])
    ws.append(["Tab 2 — Fixed Advertising Billed"])
    ws.append(["  Customers with advertising billed", n_ads])
    ws.append(["  MISSING Sold By rep", t2_missing])
    ws.append([])
    ws.append(["Definitions"])
    ws.append(["  NEW", "Customer's first-ever invoice falls in window"])
    ws.append(["  RESTART", "Customer has a new subscription_id this week AND prior invoice history"])
    ws.append(["  Fixed Advertising", "(ca.category='Advertising' OR ca.id=298) AND ca.id NOT IN (169,73,70,168,232)"])
    ws.append(["  MISSING", "soldby_rep is NULL or 'Unattributed' on dim.charge_customer"])
    ws.append(["  Suggested Sold By", "Owner of most recent HubSpot deal on the matched company. Add commission-tier suffix (e.g. ' - Existing Customer') manually when entering in Chargebee."])
    ws.column_dimensions["A"].width = 60
    ws.column_dimensions["B"].width = 80


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--week", help="Cache subfolder name (e.g. 2026-05-03). Defaults to latest.")
    args = parser.parse_args()
    cache_dir, week_key = pick_week_dir(args.week)

    new_data = load_json(cache_dir, "new_customers.json")
    restart_data = load_json(cache_dir, "restart_customers.json")
    ad_data = load_json(cache_dir, "advertising_billed.json")
    suggestions = load_json(cache_dir, "hubspot_suggestions.json")

    window_label = new_data["window"]["label"]

    wb = Workbook()
    wb.remove(wb.active)  # drop default sheet

    t1_missing = build_tab1(wb, new_data, restart_data, suggestions)
    t2_missing = build_tab2(wb, ad_data)
    build_summary(
        wb,
        window_label,
        n_new=len(new_data["rows"]),
        n_restart=len(restart_data["rows"]),
        t1_missing=t1_missing,
        n_ads=len(ad_data["rows"]),
        t2_missing=t2_missing,
    )

    stamp = datetime.now().strftime("%Y%m%d_%H%M")
    out_path = OUTPUT_DIR / f"chargebee_soldby_{week_key}_{stamp}.xlsx"
    wb.save(out_path)
    print(f"wrote {out_path} (week of {week_key})")
    print(f"  Tab 1 — New & Restart: {len(new_data['rows'])} new + {len(restart_data['rows'])} restart, {t1_missing} missing")
    print(f"  Tab 2 — Fixed Advertising: {len(ad_data['rows'])} customers, {t2_missing} missing")


if __name__ == "__main__":
    main()
