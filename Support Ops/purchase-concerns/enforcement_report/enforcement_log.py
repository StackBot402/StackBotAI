"""SQLite enforcement log. Humans write actions after sending; the job only reads."""

from __future__ import annotations

import logging
import sqlite3
from datetime import date
from pathlib import Path

from .config import CANONICAL_ACTIONS, LOG_DB_PATH, ensure_dirs

log = logging.getLogger(__name__)

SCHEMA = """
CREATE TABLE IF NOT EXISTS enforcement_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    seller_chargebee_id TEXT NOT NULL,
    seller_name TEXT,
    action_date TEXT NOT NULL,
    action TEXT NOT NULL,
    trigger_metrics TEXT,
    approved_by TEXT,
    sent_by TEXT,
    notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_enforcement_seller
    ON enforcement_log (seller_chargebee_id, action_date);
"""


def connect(path: Path | None = None) -> sqlite3.Connection:
    ensure_dirs()
    db = path or LOG_DB_PATH
    conn = sqlite3.connect(db)
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA)
    return conn


def read_all(path: Path | None = None) -> list[dict]:
    with connect(path) as conn:
        rows = conn.execute(
            "SELECT seller_chargebee_id, seller_name, action_date, action, "
            "trigger_metrics, approved_by, sent_by, notes "
            "FROM enforcement_log ORDER BY action_date, id"
        ).fetchall()
    return [dict(r) for r in rows]


def add_entry(
    *,
    seller_chargebee_id: str,
    seller_name: str,
    action: str,
    action_date: str | None = None,
    trigger_metrics: str = "",
    approved_by: str = "",
    sent_by: str = "",
    notes: str = "",
    path: Path | None = None,
) -> int:
    if action not in CANONICAL_ACTIONS:
        log.warning("Action %r is not in the canonical list %s", action, CANONICAL_ACTIONS)
    day = action_date or date.today().isoformat()
    with connect(path) as conn:
        cur = conn.execute(
            "INSERT INTO enforcement_log "
            "(seller_chargebee_id, seller_name, action_date, action, "
            " trigger_metrics, approved_by, sent_by, notes) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                seller_chargebee_id.strip(),
                seller_name.strip(),
                day,
                action.strip(),
                trigger_metrics.strip(),
                approved_by.strip(),
                sent_by.strip(),
                notes.strip(),
            ),
        )
        conn.commit()
        row_id = int(cur.lastrowid)
    log.info("Logged action id=%s %s %s %s", row_id, day, seller_chargebee_id, action)
    return row_id
