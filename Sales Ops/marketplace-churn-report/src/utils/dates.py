from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Iterable


def utc_today() -> date:
    return datetime.now(timezone.utc).date()


def parse_iso_date(value: str | date | datetime) -> date:
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if isinstance(value, datetime):
        return value.date()
    return date.fromisoformat(value[:10])


def trailing_window_end(as_of: date, days: int) -> tuple[date, date]:
    """Inclusive date range [start, end] for the trailing `days` period ending on as_of."""
    end = as_of
    start = as_of - timedelta(days=days - 1)
    return start, end


def prior_window_same_length(as_of: date, days: int) -> tuple[date, date]:
    """The window of equal length immediately before the trailing window."""
    end = as_of - timedelta(days=days)
    start = end - timedelta(days=days - 1)
    return start, end


def days_between_sorted(dates: Iterable[date]) -> list[float]:
    """Sorted unique dates; returns gaps in days between consecutive auctions."""
    ordered = sorted({d for d in dates})
    if len(ordered) < 2:
        return []
    return [(ordered[i] - ordered[i - 1]).days for i in range(1, len(ordered))]
