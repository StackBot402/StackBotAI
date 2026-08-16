"""Catch-up scheduler: due if the last scheduled instant has passed and was not stamped.

CLI:
  python -m enforcement_report.due          # print JSON status
  python -m enforcement_report.due stamp    # mark the current period as run
"""

from __future__ import annotations

import json
import sys
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from .config import DATA_DIR, OUTPUT_DIR, ensure_dirs

SCHEDULE_PATH = DATA_DIR / "schedule.json"
LAST_RUN_PATH = OUTPUT_DIR / "last_run.json"

WEEKDAYS = {
    "monday": 0,
    "tuesday": 1,
    "wednesday": 2,
    "thursday": 3,
    "friday": 4,
    "saturday": 5,
    "sunday": 6,
}


def _load_schedule() -> dict:
    if not SCHEDULE_PATH.exists():
        return {
            "enabled": True,
            "weekday": "Monday",
            "time": "09:00",
            "timezone": "America/Chicago",
            "catch_up": True,
        }
    return json.loads(SCHEDULE_PATH.read_text(encoding="utf-8"))


def _load_last_run() -> dict | None:
    if not LAST_RUN_PATH.exists():
        return None
    try:
        return json.loads(LAST_RUN_PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return None


def _parse_hhmm(value: str) -> time:
    parts = (value or "09:00").strip().split(":")
    return time(int(parts[0]), int(parts[1]) if len(parts) > 1 else 0)


def current_period_instant(
    now: datetime,
    weekday: int,
    at: time,
    tz: ZoneInfo,
) -> datetime | None:
    """Most recent scheduled datetime that has already occurred (inclusive)."""
    local = now.astimezone(tz)
    for i in range(8):
        day = (local - timedelta(days=i)).date()
        if day.weekday() != weekday:
            continue
        instant = datetime.combine(day, at, tzinfo=tz)
        if instant <= local:
            return instant
    return None


def status(now: datetime | None = None) -> dict:
    sched = _load_schedule()
    enabled = bool(sched.get("enabled", True))
    catch_up = bool(sched.get("catch_up", True))
    weekday_name = str(sched.get("weekday") or "Monday")
    weekday = WEEKDAYS[weekday_name.strip().lower()]
    at = _parse_hhmm(str(sched.get("time") or "09:00"))
    tz = ZoneInfo(str(sched.get("timezone") or "America/Chicago"))
    now = now or datetime.now(tz)
    instant = current_period_instant(now, weekday, at, tz)
    last = _load_last_run()
    period = instant.date().isoformat() if instant else None
    last_period = (last or {}).get("period")
    due = bool(
        enabled
        and catch_up
        and period
        and last_period != period
    )
    next_instant = None
    if instant:
        nxt = instant + timedelta(days=7)
        if now < instant:
            nxt = instant
        next_instant = nxt.isoformat()
    return {
        "due": due,
        "enabled": enabled,
        "catch_up": catch_up,
        "period": period,
        "scheduled_weekday": weekday_name,
        "scheduled_time": at.strftime("%H:%M"),
        "timezone": str(tz),
        "now": now.isoformat(),
        "current_period_at": instant.isoformat() if instant else None,
        "next_period_at": next_instant,
        "last_run": last,
    }


def stamp(now: datetime | None = None) -> dict:
    ensure_dirs()
    st = status(now)
    payload = {
        "period": st["period"],
        "ran_at": (now or datetime.now(ZoneInfo(st["timezone"]))).isoformat(),
    }
    LAST_RUN_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    st["last_run"] = payload
    st["due"] = False
    st["stamped"] = True
    return st


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] in {"-h", "--help"}:
        print(__doc__.strip())
        return 0
    if args and args[0] == "stamp":
        print(json.dumps(stamp(), indent=2))
        return 0
    st = status()
    print(json.dumps(st, indent=2))
    return 0 if not st["due"] else 10


if __name__ == "__main__":
    raise SystemExit(main())
