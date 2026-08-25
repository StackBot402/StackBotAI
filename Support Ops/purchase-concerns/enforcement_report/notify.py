"""Email (SMTP) and Slack delivery. Slack summaries never include bidder PII."""

from __future__ import annotations

import json
import logging
import smtplib
from datetime import date
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from html import escape
from pathlib import Path

import requests

from .config import OUTPUT_DIR, DataSourceError, Settings
from .logic import (
    SellerRow,
    collect_open_ticket_ids,
    format_open_tickets_slack,
    trigger_counts,
)

log = logging.getLogger(__name__)

SLACK_API = "https://slack.com/api"
LAST_STATS_PATH = OUTPUT_DIR / "last_stats.json"

TRIGGER_LABELS = {
    "fraud_override": "Fraud Override",
    "high_removal": "High-impact Removal",
    "high_full_suspension": "High-impact Full Suspension",
    "high_immediate_review": "High-impact Immediate Review",
    "standard_tier_3": "Standard Tier 3",
    "standard_tier_2": "Standard Tier 2",
    "standard_tier_1": "Standard Tier 1",
    "small_seller_floor": "Small-seller floor",
}

EMAIL_TRIGGER_LABELS = {
    "fraud_override": "Fraud Override",
    "high_removal": "High Impact Removal",
    "high_full_suspension": "Full Suspensions",
    "high_immediate_review": "Immediate Review",
    "standard_tier_3": "Standard Tier 3",
    "standard_tier_2": "Standard Tier 2",
    "standard_tier_1": "Tier 1",
    "small_seller_floor": "Small-seller floor",
}


EMAIL_SUBJECT = "Purchase Concern Enforcement"


def _subject(as_of: str, n: int) -> str:
    return EMAIL_SUBJECT


def _fmt_baseline(value: float) -> str:
    return f"{value:.3f}".rstrip("0").rstrip(".") or "0"


def load_prior_baseline(as_of: str) -> float | None:
    """Return last week's all-complaint baseline, or None on first/same-week run."""
    if not LAST_STATS_PATH.exists():
        return None
    try:
        data = json.loads(LAST_STATS_PATH.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None
    if str(data.get("as_of") or "") == as_of:
        return None
    prior = data.get("baseline_all")
    try:
        return float(prior) if prior is not None else None
    except (TypeError, ValueError):
        return None


def save_run_stats(as_of: str, baselines: dict[str, float], n_flagged: int) -> None:
    payload = {
        "as_of": as_of,
        "baseline_all": float(baselines.get("all") or 0),
        "baseline_high": float(baselines.get("high") or 0),
        "n_flagged": int(n_flagged),
    }
    LAST_STATS_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def build_email_body(
    *,
    n_flagged: int,
    n_vip: int,
    baseline_all: float,
    prior_baseline: float | None,
    high_open: int,
    counts: dict[str, int],
) -> tuple[str, str]:
    """Compact summary body. Returns (plain text, html)."""
    if prior_baseline is None:
        delta = "no prior run"
    else:
        change = baseline_all - prior_baseline
        sign = "+" if change >= 0 else "−"
        delta = f"{sign}{_fmt_baseline(abs(change))} vs last run"

    header = [
        f"Sellers flagged:  {n_flagged} ({n_vip} VIP)",
        f"Baseline:  {_fmt_baseline(baseline_all)} ({delta})",
        f"High Impact Tickets Open:  {high_open}",
    ]
    trigger_lines = [
        f"{label}:  {counts.get(key, 0)}"
        for key, label in EMAIL_TRIGGER_LABELS.items()
        if counts.get(key, 0)
    ]
    footer = ["Full CSV is attached"]
    if n_flagged == 0:
        footer.insert(0, "No sellers tripped an enforcement trigger this week.")

    parts = ["\n".join(header), ""]
    if trigger_lines:
        parts.append("\n".join(trigger_lines))
        parts.append("")
    parts.append("\n".join(footer))
    text = "\n".join(parts).strip() + "\n"

    def _html_block(lines: list[str]) -> str:
        return "<br>\n".join(escape(line) for line in lines)

    html_chunks = [f"<p>{_html_block(header)}</p>"]
    if trigger_lines:
        html_chunks.append(f"<p>{_html_block(trigger_lines)}</p>")
    html_chunks.append(f"<p>{_html_block(footer)}</p>")
    html = (
        "<html><body style=\"font-family:Georgia,serif;color:#1a1a1a;"
        "font-size:14px;line-height:1.5;\">\n"
        + "\n".join(html_chunks)
        + "\n</body></html>\n"
    )
    return text, html


def send_email(
    settings: Settings,
    *,
    as_of: str,
    text_body: str,
    html_body: str,
    csv_path: Path,
    n_flagged: int,
) -> None:
    msg = MIMEMultipart("mixed")
    msg["Subject"] = _subject(as_of, n_flagged)
    msg["From"] = settings.email_from
    msg["To"] = ", ".join(settings.email_recipients)
    alt = MIMEMultipart("alternative")
    alt.attach(MIMEText(text_body, "plain", "utf-8"))
    alt.attach(MIMEText(html_body, "html", "utf-8"))
    msg.attach(alt)
    csv_bytes = csv_path.read_bytes()
    att = MIMEApplication(csv_bytes, Name=csv_path.name)
    att["Content-Disposition"] = f'attachment; filename="{csv_path.name}"'
    msg.attach(att)

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=60) as smtp:
            smtp.ehlo()
            smtp.starttls()
            smtp.ehlo()
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.sendmail(settings.email_from, settings.email_recipients, msg.as_string())
    except Exception as exc:  # noqa: BLE001
        raise DataSourceError("email", str(exc)) from exc
    log.info("Emailed report to %s", settings.email_recipients)


def _slack_headers(settings: Settings) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {settings.slack_bot_token}",
        "Content-Type": "application/json; charset=utf-8",
    }


def _slack_api(settings: Settings, method: str, payload: dict) -> dict:
    try:
        resp = requests.post(
            f"{SLACK_API}/{method}",
            headers=_slack_headers(settings),
            json=payload,
            timeout=45,
        )
        data = resp.json()
    except Exception as exc:  # noqa: BLE001
        raise DataSourceError("Slack", str(exc)) from exc
    if not data.get("ok"):
        raise DataSourceError("Slack", f"{method}: {data.get('error') or data}")
    return data


SLACK_SECTION_LIMIT = 2900


def _as_of_date(as_of: str) -> date:
    try:
        return date.fromisoformat(str(as_of)[:10])
    except ValueError:
        return date.today()


def _chunk_mrkdwn(lines: list[str], *, heading: str = "") -> list[str]:
    """Split lines into Slack section-sized mrkdwn strings."""
    prefix = f"{heading}\n" if heading else ""
    budget = SLACK_SECTION_LIMIT - len(prefix)
    chunks: list[str] = []
    current: list[str] = []
    size = 0
    for line in lines:
        extra = len(line) + (1 if current else 0)
        if current and size + extra > budget:
            chunks.append(prefix + "\n".join(current))
            current = [line]
            size = len(line)
        else:
            current.append(line)
            size += extra
    if current:
        chunks.append(prefix + "\n".join(current))
    elif heading:
        chunks.append(heading.rstrip())
    return chunks


def _open_ticket_id_blocks(rows: list[SellerRow], as_of: date) -> list[dict]:
    """Per-seller open ticket IDs plus a copy-paste list of unique IDs."""
    seller_lines: list[str] = []
    for r in rows:
        formatted = format_open_tickets_slack(r.open_tickets, as_of)
        if not formatted:
            continue
        seller_lines.append(f"• *{r.seller_name}* (`{r.chargebee_id}`): {formatted}")
    ids = collect_open_ticket_ids(rows)
    blocks: list[dict] = []
    if seller_lines:
        for text in _chunk_mrkdwn(seller_lines, heading="*Open ticket IDs*"):
            blocks.append({"type": "section", "text": {"type": "mrkdwn", "text": text}})
    if ids:
        copy_line = " ".join(f"`{tid}`" for tid in ids)
        for text in _chunk_mrkdwn([copy_line], heading="*Copy IDs*"):
            blocks.append({"type": "section", "text": {"type": "mrkdwn", "text": text}})
    if not blocks:
        blocks.append(
            {
                "type": "section",
                "text": {"type": "mrkdwn", "text": "*Open ticket IDs*\n_None open among flagged sellers._"},
            }
        )
    return blocks


def build_slack_blocks(
    *,
    as_of: str,
    rows: list[SellerRow],
    n_vip: int,
) -> tuple[str, list[dict]]:
    n = len(rows)
    counts = trigger_counts(rows)
    as_of_date = _as_of_date(as_of)
    fallback = _subject(as_of, n)
    blocks: list[dict] = [
        {
            "type": "header",
            "text": {"type": "plain_text", "text": f"Weekly Enforcement Report — {as_of}"[:150]},
        },
        {
            "type": "section",
            "text": {
                "type": "mrkdwn",
                "text": (
                    f"*{n} sellers flagged* · {n_vip} VIP. "
                    "Full detail is in the CSV (email + file below). "
                    "Open ticket IDs are listed below for reference — no bidder names."
                ),
            },
        },
    ]
    if n == 0:
        blocks.append(
            {
                "type": "section",
                "text": {"type": "mrkdwn", "text": "No triggers this week."},
            }
        )
        return fallback, blocks

    count_lines = []
    for key, label in TRIGGER_LABELS.items():
        c = counts.get(key, 0)
        if c:
            count_lines.append(f"*{label}:* {c}")
    blocks.append(
        {
            "type": "section",
            "fields": [
                {"type": "mrkdwn", "text": line}
                for line in count_lines[:10]
            ],
        }
    )
    blocks.append({"type": "divider"})
    top = rows[:5]
    top_lines = []
    for i, r in enumerate(top, 1):
        vip = " · VIP" if r.vip_tier in ("VIP 1", "VIP 2") else ""
        trig = r.primary_trigger.explanation if r.primary_trigger else ""
        tickets = format_open_tickets_slack(r.open_tickets, as_of_date) or "_none_"
        # Seller name is operationally required; still no bidder PII.
        top_lines.append(
            f"{i}. *{r.seller_name}*{vip} (`{r.chargebee_id}`)\n{trig}\nOpen tickets: {tickets}"
        )
    blocks.append(
        {
            "type": "section",
            "text": {"type": "mrkdwn", "text": "*Top 5 by severity*\n" + "\n".join(top_lines)},
        }
    )
    blocks.extend(_open_ticket_id_blocks(rows, as_of_date))
    blocks.append(
        {
            "type": "context",
            "elements": [
                {
                    "type": "mrkdwn",
                    "text": "Job does not send seller communications. Record actions with the log CLI.",
                }
            ],
        }
    )
    return fallback, blocks


def upload_csv_v2(
    settings: Settings,
    csv_path: Path,
    *,
    channel_id: str,
    thread_ts: str | None,
) -> None:
    """Slack files.upload v2: getUploadURLExternal → POST bytes → completeUploadExternal."""
    raw = csv_path.read_bytes()
    try:
        resp = requests.post(
            f"{SLACK_API}/files.getUploadURLExternal",
            headers=_slack_headers(settings),
            json={"filename": csv_path.name, "length": len(raw)},
            timeout=45,
        )
        meta = resp.json()
    except Exception as exc:  # noqa: BLE001
        raise DataSourceError("Slack", str(exc)) from exc
    if not meta.get("ok"):
        raise DataSourceError("Slack", f"files.getUploadURLExternal: {meta.get('error')}")

    upload_url = meta["upload_url"]
    file_id = meta["file_id"]
    put = requests.post(upload_url, files={"file": (csv_path.name, raw, "text/csv")}, timeout=120)
    if put.status_code != 200:
        raise DataSourceError("Slack", f"file upload POST -> HTTP {put.status_code}: {put.text[:300]}")

    complete: dict = {
        "files": [{"id": file_id, "title": csv_path.name}],
        "channel_id": channel_id,
    }
    if thread_ts:
        complete["thread_ts"] = thread_ts
    _slack_api(settings, "files.completeUploadExternal", complete)
    log.info("Uploaded CSV to Slack file_id=%s", file_id)


def post_slack_report(
    settings: Settings,
    *,
    as_of: str,
    rows: list[SellerRow],
    csv_path: Path,
) -> None:
    n_vip = sum(1 for r in rows if r.vip_tier in ("VIP 1", "VIP 2"))
    text, blocks = build_slack_blocks(as_of=as_of, rows=rows, n_vip=n_vip)
    data = _slack_api(
        settings,
        "chat.postMessage",
        {
            "channel": settings.slack_channel_id,
            "text": text,
            "blocks": blocks,
            "unfurl_links": False,
            "unfurl_media": False,
        },
    )
    thread_ts = data.get("ts")
    upload_csv_v2(
        settings,
        csv_path,
        channel_id=settings.slack_channel_id,
        thread_ts=thread_ts,
    )
    log.info("Posted Slack summary to %s", settings.slack_channel_id)


def post_slack_error(settings: Settings, message: str) -> None:
    if not settings.slack_bot_token or not settings.slack_channel_id:
        log.warning("Cannot send Slack error notification (token/channel missing): %s", message)
        return
    try:
        _slack_api(
            settings,
            "chat.postMessage",
            {
                "channel": settings.slack_channel_id,
                "text": f"Weekly Enforcement Report FAILED: {message}"[:3000],
                "blocks": [
                    {
                        "type": "header",
                        "text": {"type": "plain_text", "text": "Weekly Enforcement Report FAILED"},
                    },
                    {
                        "type": "section",
                        "text": {"type": "mrkdwn", "text": f"```{message[:2800]}```"},
                    },
                    {
                        "type": "context",
                        "elements": [
                            {
                                "type": "mrkdwn",
                                "text": "A silent skip is worse than a noisy failure. Investigate before next Monday.",
                            }
                        ],
                    },
                ],
            },
        )
    except Exception:
        log.exception("Failed to post Slack error notification")
