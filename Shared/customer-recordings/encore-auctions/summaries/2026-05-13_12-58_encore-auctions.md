# Encore Auctions — Call Summary

- **Date:** 2026-05-13
- **Participants:** Nate (Auction Flex), Jared (Encore Auctions). Cassie referenced for scheduling; Kathy (Auction Flex Head of Product) referenced for follow-up.
- **Transcript:** `customer-recordings/encore-auctions/transcripts/2026-05-13_12-58_encore-auctions.txt`
- **Tags:** auction-flex-360, beta, inventory-management, settlement-id, pilot, version-10, reports, global-payments

## Context
Jared called to revisit whether Encore can move to Auction Flex 360. A truck with 128 unique items / ~11,500 units arrives tomorrow — a rare bulk drop for them — and 360's new inventory module (item types + custom fields + quantity allocation) finally maps to a piece of their workflow. He wants to pilot 360 if the remaining blockers check out.

## Key topics

### What's pulling Encore toward 360
- New **custom item types + custom fields** in 360's inventory replace the desktop user-defined fields they relied on.
- **Inventory allocation** (items → lots → auctions, slowly drawing down quantity) fits the bulk truck perfectly. Without 360 they'd have to track this in Excel.
- Inventory-location field can pass through to the invoice for pickup — saves them from a separate lookup.
- Bidder approval, live auction performance view, and overall UX are all "astronomically further ahead" than Legacy. "I like everything about it."
- 360 email domain on invoices might actually *help* — currently buyers mark Encore's invoices as spam, then dispute charges.

### Workflow shape (so the product team understands)
- They upload supplier manifests into "MFS" → it scrapes stock images → catalog by barcode scan → add live photos + condition notes → auto condition reports → **export to Auction Flex** → run auction.
- Auction Flex is used **only** for uploading items and downloading invoices. Everything else (refunds, settlement tracking, order fulfillment) is in third-party systems.
- ~80% of inventory is one-off unique items (manifest scan workflow). ~20% is bulk with real quantity (the new truck pattern).

### Concerns / blockers
- **Settlement unique ID is the #1 blocker.** Jared's test settlement only showed bid card number + auction name + date. Bid card 7000 gets reused every week by a different buyer, which will collide in their order-fulfillment software (can't have duplicate IDs). Needs confirmation that a unique invoice/settlement number exists.
- **1,000-line CSV import limit.** 11,500 units would need ~12 chunked uploads. "Annoying but workable."
- **Image import workflow** — Nate didn't know whether images upload alongside lots or separately. Needs verification.
- **Can't mix Legacy + 360 in one auction.** A slimmed-down 360→desktop bridge is in progress but "not ready and not what you'll need." Means all-in or all-out per auction.
- **Global Payments is the only 360 integration.** Encore takes payments in-person (tap/pin) for chargeback risk mitigation, so not a blocker today, but worth circling back on send-invoice-ahead workflow.
- **Beta status** — bugs still surfacing, mobile apps still in app-store review.
- Reports default to PDF; need a green-header customizable report (Auction Summary / Lot Performance / Buyer Information looked closest) to match what Encore exports today.

### Legacy version
- Encore is 4–5 versions behind on Legacy and noticing slowness/lag.
- Nate: **don't update yet** — **v10 ships in a couple weeks** with faster post-auction downloads and enhanced imaging. Wait for that announcement.

## Decisions
- Encore is willing to pilot 360 once Nate confirms unique settlement ID exists and the team walks through their end-to-end process.
- Path forward: Nate verifies the settlement ID + image import questions → pulls in senior support + Head of Product → product team walks Encore's full workflow (upload → catalog → auction → invoice → order fulfillment) before any pilot starts.
- Hold off on updating Legacy until v10 is released.

## Action items
- [ ] Nate — confirm unique invoice/settlement ID exists on 360 settlements (top priority)
- [ ] Nate — verify how images import in 360 (with lots, or separately?) and how the 1,000-line limit interacts
- [ ] Nate — loop in Head of Product (out this week, back next week) and a senior support rep
- [ ] Nate — coordinate with Cassie to schedule the workflow walkthrough with product
- [ ] Nate — notify Encore when Legacy v10 release announcement goes out
- [ ] Nate — circle back on send-invoice-ahead-of-pickup workflow (separate thread, not blocking)

## Risks / watch-outs
- **Settlement ID gap is deal-stopping.** If 360 truly lacks a unique identifier per settlement, their order-fulfillment system will merge unrelated buyers' orders.
- **Beta + scale mismatch.** Encore is a large operator — "one little hitch on a thousand items" could be a game-breaker. Pilot needs to be carefully scoped.
- **Auction lock-in.** Once an auction is in 360 they can't pull it back to Legacy mid-flight; rollback would have to be auction-by-auction.
- **Truck arrives tomorrow.** Decision on whether the bulk inventory goes into 360 or stays in Excel/Legacy needs to land fast or the moment passes.

## Tone
Engaged, enthusiastic, and pragmatic. Jared clearly *wants* 360 to work and is selling himself on it during the call ("I don't even know if I would hate that"), but he's a sharp operator who already pressure-tested it and isn't moving until the settlement-ID question is answered. Constructive partner — explicitly asked for a product walkthrough so the product team can spot issues he can't.
