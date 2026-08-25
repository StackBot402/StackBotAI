"""Open ticket IDs in the Monday Slack summary."""

from datetime import date

from enforcement_report.logic import (
    SellerRow,
    TriggerResult,
    collect_open_ticket_ids,
    format_open_tickets_slack,
    ticket_display_id,
)
from enforcement_report.notify import build_slack_blocks


def _ticket(tid: str, *, created_at: int, impact: str = "High") -> dict:
    return {
        "display_id": tid,
        "conversation_id": tid,
        "ticket_id": tid,
        "created_at": created_at,
        "impact_level": impact,
        "open": True,
    }


def _row(name: str, chargebee_id: str, tickets: list[dict], *, vip: str = "") -> SellerRow:
    return SellerRow(
        seller_name=name,
        chargebee_id=chargebee_id,
        vip_tier=vip,
        ttm_gmv=0,
        lots_sold_90d=0,
        complaints_90d=len(tickets),
        high_impact_90d=0,
        rate_per_1000=None,
        times_baseline=None,
        triggers=[TriggerResult(key="standard_tier_1", explanation="Tier 1 test")],
        open_tickets=tickets,
    )


def test_ticket_display_id_prefers_display_id() -> None:
    assert ticket_display_id({"display_id": "2154321", "ticket_id": "abc"}) == "2154321"
    assert ticket_display_id({"conversation_id": "c1"}) == "c1"
    assert ticket_display_id({}) == ""


def test_format_and_collect_ids() -> None:
    as_of = date(2026, 8, 25)
    tickets = [
        _ticket("2154390", created_at=1755300000, impact="Standard"),
        _ticket("2154321", created_at=1754200000, impact="High"),
    ]
    formatted = format_open_tickets_slack(tickets, as_of)
    assert "`2154321`" in formatted and "`2154390`" in formatted
    assert formatted.index("`2154321`") < formatted.index("`2154390`")

    rows = [
        _row("Acme Auctions", "111", tickets, vip="VIP 1"),
        _row("Beta Bid", "222", [_ticket("2154321", created_at=1754200000)]),
        _row("No Opens", "333", []),
    ]
    assert collect_open_ticket_ids(rows) == ["2154321", "2154390"]


def test_slack_blocks_include_open_ticket_ids() -> None:
    rows = [
        _row(
            "Acme Auctions",
            "111",
            [_ticket("2154321", created_at=1754200000, impact="High")],
            vip="VIP 1",
        ),
        _row(
            "Beta Bid",
            "222",
            [_ticket("2154401", created_at=1755300000, impact="Standard")],
        ),
    ]
    _, blocks = build_slack_blocks(as_of="2026-08-25", rows=rows, n_vip=1)
    texts = []
    for block in blocks:
        if block.get("type") == "section" and "text" in block.get("text", {}):
            texts.append(block["text"]["text"])
    blob = "\n".join(texts)
    assert "Open tickets: `2154321` (High," in blob
    assert "*Open ticket IDs*" in blob
    assert "*Acme Auctions*" in blob and "`2154321`" in blob
    assert "*Beta Bid*" in blob and "`2154401`" in blob
    assert "*Copy IDs*" in blob
    assert "no bidder names" in blob.lower() or "Open ticket IDs are listed" in blob


if __name__ == "__main__":
    test_ticket_display_id_prefers_display_id()
    test_format_and_collect_ids()
    test_slack_blocks_include_open_ticket_ids()
    print("ok")
