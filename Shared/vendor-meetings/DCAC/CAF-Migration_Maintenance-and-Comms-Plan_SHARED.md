# CAF Cloud Migration — Maintenance Window & Customer Communications Plan

**Wave 1: Lift-and-shift of CAF servers into the new Azure network**

| | |
|---|---|
| **Date** | June 5, 2026 |
| **Prepared by** | Nathan Stack |
| **Execution team** | Jimmy Richardson, Dave Fisher (HiBid Ops) |
| **Infrastructure partner** | DCAC — Denny Cherry, Joey D'Antoni, John Morehouse |
| **Distribution** | Pat McCusker (CEO); HiBid Ops; DCAC |
| **Target completion** | Friday, July 10, 2026 |
| **Status** | Draft for review / approval |

---

## Executive summary

We are moving the CAF cloud servers (which host our auctioneers' Auction Flex / Go Global environments) into the new Azure network. This is **Wave 1 — a pure lift-and-shift**: the servers are recreated in the new network reusing the same disks and public IP, with no platform or software changes.

**For customers, this is effectively a non-event.** The web address, login, software, and file locations all stay identical; the only effect is a brief reboot during an overnight maintenance window. We host **1,077 auctioneer accounts across 15 servers**, and ~97% are in the US/Canada — for whom the maintenance window (2:00–4:00 AM US Eastern) is dead time.

**Three recommendations:**

1. **Do not send a broad customer email.** Announcing "downtime" for a change customers won't otherwise notice would generate confusion and support volume with no upside.
2. **Send a personal heads-up to the ~12 international customers** (Australia, Ireland, Italy, Namibia) whose business hours overlap our overnight window — and schedule their servers around their live auctions.
3. **Keep a reactive statement and internal support brief ready** in case anyone notices a reconnection.

**Schedule:** one server per weeknight (Monday–Thursday), 2:00–4:00 AM ET, beginning June 15 and completing July 8 — two days inside the July 10 target, with built-in buffer. Weeknights only, so a fully staffed business day always follows each move before the weekend, when auction volume peaks.

**Decision requested:** approval of (a) the "targeted, not broadcast" communications approach and (b) the migration schedule below.

---

## 1. Why customers won't be affected

The Wave 1 design deliberately avoids any customer-facing change:

- **Same web address.** Customer DNS (`cloudNN.auctionflex.com`) is managed in Cloudflare and continues to point at the **same external IP** — nothing to reconfigure.
- **Same login and software.** Go Global sign-in, Auction Flex, the AFM ports, and the mapped E: drive are all unchanged. No re-install, no new training, no password reset in Wave 1.
- **Brief reboot only.** Each server is taken offline for a short window (budget 30 minutes per server; expect ~5) while it is moved and its licensing is re-homed, then it comes back exactly as customers left it.

The only practical question is **timing the reboot** so it lands when customers aren't working — which the schedule below handles.

---

## 2. Communications approach

| Audience | Size | Action | Rationale |
|---|---:|---|---|
| US / Canada customers | ~1,062 | **No proactive email.** Covered by a reactive statement only. | 2–4 AM ET is dead time; nothing changes for them. A downtime notice invites unnecessary concern and tickets. |
| International customers | ~12 | **Personal heads-up** 5–7 days ahead + schedule their server around their auctions. | Our overnight window falls during their business/afternoon hours. |
| Internal support desk | — | **Brief + schedule** so any inbound call gets a confident answer. | Preparedness without broadcasting. |

This is a "rifle-shot the few customers it could affect, stay quiet for everyone else" posture, with a safety net ready if anyone notices.

### International customers and their live-auction timing

These are the only customers whose working hours overlap the maintenance window. Each receives a personal note, and their server is scheduled to avoid any auction closing near the window.

| Server | Company | Country | Upcoming auctions (next 30 days) | Local time during our 2–4 AM ET window |
|---:|---|---|---|---|
| 19 | Yarra Valley Auctions | Australia | Jun 14 | ~4–6 PM (AEST) |
| 19 | Aidan Foley | Ireland | none scheduled | ~7–9 AM (IST) |
| 22 | Burns and Co Auctions | Australia | none scheduled | ~4–6 PM (AEST) |
| 22 | Claremorris Auctions | Ireland | none scheduled | ~7–9 AM (IST) |
| 23 | Triangle Horse Sale | Australia | Jun 10, 14 | ~4–6 PM (AEST) |
| 25 | Christian McCann Auctions | Australia | none scheduled | ~4–6 PM (AEST) |
| 26 | Galleria Vincent Casa d'Aste | Italy | none scheduled | ~8–10 AM (CEST) |
| 26 | Tuckerbox Auctions | Australia | none scheduled | ~4–6 PM (AEST) |
| 27 | Manshed Auctions | Australia | Jun 15, 22 | ~4–6 PM (AEST) |
| 28 | Collectors Auction House | Australia | none scheduled | ~4–6 PM (AEST) |
| 29 | Gollant Auctioneers | Australia | Jun 11, 16, 18 | ~4–6 PM (AEST) |
| 32 | Pro-Ex Auctioneers | Namibia | none scheduled | ~8–10 AM (WAT) |

---

## 3. Migration schedule

**Cadence:** 1 server per night, Monday–Thursday, ~2:00–4:00 AM ET.
**Start gate:** week of June 15 — execution team available and DCAC has validated the standard new-network configuration on a pilot server first.
**Sequencing:** all-domestic servers first (no timezone exposure, validates the runbook), then international-bearing servers with at least a week's notice, each placed to avoid its customers' auction days.

| # | Maintenance night (overnight → AM) | Server | Accounts | Notes |
|--:|---|--:|--:|---|
| — | Week of June 8 | — | — | DCAC finalizes standard configuration and validates one pilot server. No customer moves. |
| 1 | Mon Jun 15 → Tue AM | 31 | 34 | First production move — smallest all-domestic server; validate end-to-end. |
| 2 | Tue Jun 16 → Wed AM | 30 | 72 | All domestic. |
| 3 | Wed Jun 17 → Thu AM | 21 | 52 | All domestic. |
| 4 | Thu Jun 18 → Fri AM | 24 | 75 | All domestic. |
| 5 | Mon Jun 22 → Tue AM | 20 | 94 | All domestic (largest domestic server). |
| 6 | Tue Jun 23 → Wed AM | 19 | 61 | International: Yarra Valley (AU), Aidan Foley (IE) — notified. |
| 7 | Wed Jun 24 → Thu AM | 33 | 23 | Low risk. |
| 8 | Thu Jun 25 → Fri AM | 32 | 16 | International: Pro-Ex (Namibia) — notified; no live auctions. |
| 9 | Mon Jun 29 → Tue AM | 25 | 92 | International: Christian McCann (AU) — notified. |
| 10 | Tue Jun 30 → Wed AM | 29 | 58 | International: Gollant (AU) — auctions clear by this date. Notified. |
| 11 | Wed Jul 1 → Thu AM | 28 | 98 | International: Collectors Auction House (AU) — notified. |
| 12 | Thu Jul 2 → Fri AM | 23 | 87 | International: Triangle Horse (AU) — auctions clear by this date. Notified. |
| 13 | Mon Jul 6 → Tue AM | 22 | 93 | International: Burns (AU), Claremorris (IE) — notified. |
| 14 | Tue Jul 7 → Wed AM | 27 | 120 | International: Manshed (AU) — Jun 15/22 auctions clear by this date. Notified. |
| 15 | Wed Jul 8 → Thu AM | 26 | 100 | Largest server, scheduled last. International: Galleria (IT), Tuckerbox (AU) — notified. |
| — | Thu Jul 9 / Fri Jul 10 | — | — | Buffer / contingency for reschedules. Optional start of AWS-to-Azure server consolidation. |

**Outcome:** all 15 servers migrated by July 8 — within the July 10 target, with slack to absorb any reschedules. The cadence can be compressed (the runbook supports up to two servers per night) if leadership prefers to finish sooner; the plan above intentionally keeps it to one per night for a low-pressure runway.

### Operational safeguards (per night)
- **Confirm the night is clear:** re-check the assigned server's upcoming auctions within ~3 days of its move; reschedule if a customer has an auction closing in the early-morning window.
- **Re-home licensing before reconnect:** Go Global licenses are tied to the server's network identity, which changes in the move; the execution team re-homes each license before customers reconnect. (Owner: Jimmy Richardson.)
- **Controlled outage:** the execution team halts Go Global / AFM access on the server being moved so no in-flight customer data is lost.

---

## 4. Customer communications — drafts

### A. International customer heads-up (sent 5–7 days before that server's night)

> **Subject:** Quick heads-up: brief overnight maintenance on your Auction Flex hosting
>
> Hi {First name},
>
> We're performing behind-the-scenes infrastructure maintenance on the server that hosts your Auction Flex / Go Global environment. **On {weekday, date} we'll do a short reboot during our overnight window (~2:00–4:00 AM US Eastern — about {their local window} your time).**
>
> **What to expect:** your connection may be briefly unavailable for a few minutes during that window. **Nothing else changes** — same login, same web address, same software, no action needed on your end.
>
> Because you operate outside the US, I wanted to flag the timing in case it overlaps your working hours. **If you have an auction closing or critical work around then, just reply and we'll move your server to another night.**
>
> Thanks,
> {Name} — HiBid / Auction Flex

### B. Reactive statement (status page / support reply — used only if a customer asks)

> We're completing scheduled overnight maintenance to upgrade the infrastructure behind Auction Flex Cloud. You may have noticed a brief reconnection during the early-morning window. **No changes to your login, web address, or software are required.** Everything should be operating normally now — if you're still seeing an issue, reply here or call support and we'll help right away.

### C. Internal support brief (to Ops / Customer Support before the first night)

> Over the next ~3 weeks we're moving the CAF cloud servers into the new Azure network — one server per weeknight, ~2–4 AM ET (schedule attached). Customers see **no change**: same web address, login, and software; just a brief reboot. We have **not** broadcast this to customers (it's a non-event); we **have** personally notified the handful of international customers. If a customer calls about an early-morning blip, use the reactive statement and confirm they're back online. Escalate anything not resolved by a reconnect to the execution team.

---

## Appendix — methodology

- **Account inventory:** 1,077 active auctioneer accounts mapped to 15 CAF servers (source: cloud customer export, June 2026).
- **Auction data:** upcoming auctions for the next 30 days were pulled from the production auction database and matched to each account, to identify live-auction conflicts and confirm the overnight window is safe per server.
- **Data note:** auctions are typically scheduled only 2–3 weeks in advance, so activity beyond late June is not yet visible. Each server's auctions are therefore **re-checked within 3 days of its scheduled move** rather than relying solely on today's snapshot.
- **Supporting detail** (per-account auction dates and the international contact list with email addresses) is maintained by HiBid Ops alongside this plan.
