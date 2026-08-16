# CAF Server Migration — Maintenance Schedule & Customer Comms Plan

- **Prepared:** 2026-06-05
- **Owner:** Nathan Stack · **Execution:** Jimmy Richardson, Dave Fisher · **Infra:** DCAC
- **Scope:** Wave 1 lift-and-shift of CAF VMs into the new Azure VNet (per [migration plan](2026-06-01_caf-server-migration-plan.md))
- **Target:** all servers complete by **Fri July 10, 2026**
- **Inputs:** `Cloud_Customers (1).xlsx` (1,077 customers across 15 CAF servers) + upcoming auctions pulled from the auction warehouse (`production-auction`, next 30 days)

---

## TL;DR / recommendation

1. **Don't mass-email all 1,077 customers.** The move is a brief overnight reboot with **no customer-visible change** (same DNS, same IP, same login, same software — confirmed by Jimmy). A blast email about "downtime" for a non-event creates support tickets and anxiety for no benefit. ~97% of customers are US/Canada, where the 2–4 AM ET window is dead time.
2. **Do send a targeted heads-up to the ~12 genuinely international customers** (Australia, Namibia, Ireland, Italy) whose business hours overlap the US overnight window — and schedule *their* servers' nights around their auctions.
3. **Prepare a reactive holding statement** (status-page / canned support reply) in case anyone notices, plus an internal brief for the support desk.
4. **Schedule: 1 server per weeknight (Mon–Thu), ~2:00–4:00 AM ET**, starting the week Jimmy is back (**Jun 15**), finishing **Jul 8** with Jul 9–10 as buffer. Weeknights only, so a staffed business day always follows each move before the weekend (when auction volume peaks).

---

## 1. Data findings

### Customers per server (15 active CAF servers, 19–33)

| Server | Customers | International | Customers w/ auction (30d) | Total upcoming auctions | Peak close-day |
|-------:|----------:|--------------:|---------------------------:|------------------------:|:---------------|
| 19 | 61 | 2 (IE, AU) | 29 | 81 | Jun 7 (9) |
| 20 | 94 | 0 | 43 | 161 | Jun 11 (12) |
| 21 | 52 | 0 | 23 | 76 | Jun 10 (8) |
| 22 | 93 | 2 (IE, AU) | 35 | 78 | Jun 10 (10) |
| 23 | 87 | 1 (AU) | 39 | 107 | Jun 9 (10) |
| 24 | 75 | 0 | 31 | 80 | Jun 11 (7) |
| 25 | 92 | 1 (AU) | 33 | 54 | Jun 10 (8) |
| 26 | 100 | 2 (IT, AU) | 48 | 175 | Jun 8 (12) |
| 27 | 120 | 1 (AU) | 46 | 99 | Jun 15 (8) |
| 28 | 98 | 2 (AU, "AL") | 36 | 85 | Jun 11 (6) |
| 29 | 58 | 2 (AU, "AL") | 25 | 44 | Jun 7 (6) |
| 30 | 72 | 0 | 22 | 41 | Jun 10 (5) |
| 31 | 34 | 0 | 19 | 46 | Jun 10 (7) |
| 32 | 16 | 1 (NA) | 8 | 13 | Jun 9 (2) |
| 33 | 23 | 1 ("AL") | 9 | 26 | Jun 11 (3) |

(Server "0" holds 2 non-production rows — the `Auction Example` test account and one stray — ignore.)

### Country mix (all servers)
United States 943 · Canada 105 · USA (dupe label) 14 · Australia 8 · "Albania" 3 · Ireland 2 · Namibia 1 · Italy 1.

> ⚠️ **Data note:** the three "Albania" rows (Whitestone, Reding's, Andress) have US names, US emails and US-style auctions — almost certainly **mis-geocoded; treat as US**. The genuinely-foreign, timezone-sensitive set is **Australia (8), Ireland (2), Italy (1), Namibia (1)**.

### Important caveat on the auction data
Auctions are only scheduled ~2–3 weeks out, so the warehouse shows heavy activity **Jun 5–18** and almost nothing after **~Jun 24** — the later nights look "empty" only because those auctions **haven't been created yet**, not because they're truly quiet. **Re-pull upcoming auctions ~3 days before each migration night** to confirm the server you're about to touch has nothing closing that morning. (Query is saved below.)

---

## 2. Should we communicate? — assessment

**Per the migration design, the customer experience is a non-event:**
- DNS (`cloudNN.auctionflex.com`) stays in Cloudflare pointing at the **same external IP** → nothing to reconfigure.
- Same Go Global login, same AFM, same E: drive letter, same software → **no new training, no re-install, no password change** in Wave 1.
- The only customer-facing effect is a **brief reboot** during the off-hours window.

**Therefore:**

| Audience | Communicate? | Why |
|---|---|---|
| **US / Canada customers (~1,062)** | **No proactive email** | 2–4 AM ET = dead time; nothing changes for them. A downtime email invites confusion + tickets. Cover them with a reactive holding statement only. |
| **International — AU / NZ-hours, NA, IE, IT (~12)** | **Yes — targeted heads-up** | 2–4 AM ET lands in their **business/afternoon hours**. Give advance notice + schedule their server around their auctions. |
| **Internal: support desk (Jimmy/Dave/CS)** | **Yes** | Share the schedule so anyone who calls gets a confident answer. |

This matches the Jun 1 decision ("communicated to customers in waves… decide whether to email per wave or rifle-shot quiet boxes") — we land on **rifle-shot the international customers, stay quiet on the rest, with a holding statement ready.**

### International customers to notify (with current upcoming auctions)

| Server | Company | Country | Email | Upcoming closes (30d) | Local time @ 2–4 AM ET |
|---:|---|---|---|---|---|
| 19 | Yarra Valley Auctions | Australia | info@yarravalleyauctions.com.au | Jun 14 | ~4–6 PM AEST |
| 19 | Aidan Foley | Ireland | auctionrooms@hotmail.com | none | ~7–9 AM IST |
| 22 | Burns and Co Auctions | Australia | baca@burnsandco.com.au | none | ~4–6 PM AEST |
| 22 | Claremorris Auctions | Ireland | info@hanleyshorses.com | none | ~7–9 AM IST |
| 23 | Triangle Horse Sale | Australia | auctions@trianglehorsesale.com | Jun 10, 14 | ~4–6 PM AEST |
| 25 | Christian McCann Auctions | Australia | info@christianmccannauctions.com.au | none | ~4–6 PM AEST |
| 26 | Galleria Vincent Casa d'Aste | Italy | informazioni@vincentgalleria.it | none | ~8–10 AM CEST |
| 26 | Tuckerbox Auctions | Australia | tuckerboxauctionsemail@gmail.com | none | ~4–6 PM AEST |
| 27 | Manshed Auctions | Australia | sales@manshedauctions.com.au | **Jun 15, 22** | ~4–6 PM AEST |
| 28 | Collectors Auction House | Australia | admin@collectorsauctionhouse.com | none | ~4–6 PM AEST |
| 29 | Gollant Auctioneers | Australia | katrina@gollantauctions.com.au | **Jun 11, 16, 18** | ~4–6 PM AEST |
| 32 | Pro-Ex Auctioneers CC | Namibia | leon@pro-ex.com.na | none | ~8–10 AM WAT |

> Timing constraints this creates: **Server 27** avoid the nights of Jun 15 & Jun 22 (Manshed); **Server 29** avoid Jun 11/16/18 (Gollant) and Jun 15/18 (Reding's). All satisfied by the schedule below.

---

## 3. Recommended maintenance schedule

**Cadence:** 1 server per night, **Monday–Thursday only**, ~**2:00–4:00 AM ET** (plan for 30 min/box; expect ~5).
**Why Mon–Thu only:** weekend (Fri–Sun) has the highest auction volume, and a weeknight move leaves a fully-staffed business day to catch any fallout *before* the weekend. Also gives a long, low-pressure runway (DCAC's stated preference).
**Start gate:** Jimmy back from vacation **Mon Jun 15**; DCAC has cloned + validated the standard config on a pilot box first.
**Sequencing logic:** all-domestic servers first (zero timezone risk, good for shaking out the runbook), international-bearing servers later with ≥1 week notice, each placed to dodge its known auction days and that server's peak close-day.

| # | Night (overnight → AM) | Server | Custs | Notes |
|--:|---|--:|--:|---|
| — | **Wk of Jun 8** | — | — | Jimmy on vacation. DCAC finalizes standard new-VNet config + clones/validates **one pilot VM**. No customer moves. |
| 1 | **Mon Jun 15** → Tue AM | **31** | 34 | Pilot in production: smallest all-domestic box. Validate runbook end-to-end. |
| 2 | **Tue Jun 16** → Wed AM | **30** | 72 | All-domestic. |
| 3 | **Wed Jun 17** → Thu AM | **21** | 52 | All-domestic. |
| 4 | **Thu Jun 18** → Fri AM | **24** | 75 | All-domestic. |
| 5 | **Mon Jun 22** → Tue AM | **20** | 94 | All-domestic (largest domestic box). |
| 6 | **Tue Jun 23** → Wed AM | **19** | 61 | Intl: Yarra Valley (AU, auction Jun 14 done), Aidan Foley (IE). Notify both. |
| 7 | **Wed Jun 24** → Thu AM | **33** | 23 | Intl: Andress ("AL"/US). Low risk. |
| 8 | **Thu Jun 25** → Fri AM | **32** | 16 | Intl: **Pro-Ex (Namibia)** — notify; no upcoming auction. |
| 9 | **Mon Jun 29** → Tue AM | **25** | 92 | Intl: Christian McCann (AU) — no upcoming auction. Notify. |
| 10 | **Tue Jun 30** → Wed AM | **29** | 58 | Intl: Gollant (AU), Reding's. Their auctions (Jun 11–18) are past. Notify. |
| 11 | **Wed Jul 1** → Thu AM | **28** | 98 | Intl: Collectors (AU), Whitestone. Notify AU. |
| 12 | **Thu Jul 2** → Fri AM | **23** | 87 | Intl: Triangle Horse (AU) — auctions Jun 10/14 past. Notify. |
| 13 | **Mon Jul 6** → Tue AM | **22** | 93 | Intl: Burns (AU), Claremorris (IE) — no upcoming. Notify. |
| 14 | **Tue Jul 7** → Wed AM | **27** | 120 | Intl: Manshed (AU). Jun 15/22 auctions past → clear. Notify. |
| 15 | **Wed Jul 8** → Thu AM | **26** | 100 | Largest box, done last with most reps under the belt. Intl: Galleria (IT), Tuckerbox (AU). Notify. |
| — | **Thu Jul 9 / Fri Jul 10** | — | — | **Buffer / contingency** for any reschedules. Optional slot to start the **AWS CAF pull-back** (Wave 4). |

**Result:** 15 servers, 1/night, all Mon–Thu, **complete Jul 8** — 2 days inside the Jul 10 deadline, with built-in slack. If you want to finish faster, double up two small all-domestic boxes on a single night (the runbook supports 1–2/night); the runway above deliberately keeps it to the minimum per night.

> Before each night: **re-pull that server's upcoming auctions** (≤3 days out) and skip/reschedule if a customer has an auction closing in the early-AM window. Re-home Go Global licenses (MAC change) **before** customers reconnect — owner: Jimmy.

---

## 4. Comms package (drafts)

### A. International customer heads-up (send ~5–7 days before that server's night)

> **Subject:** Quick heads-up: brief overnight maintenance on your HiBid/Auction Flex hosting
>
> Hi {First name},
>
> We're doing some behind-the-scenes infrastructure maintenance on the cloud server that hosts your Auction Flex / Go Global environment. **On {weekday, date} we'll perform a short reboot during our overnight window (~2:00–4:00 AM US Eastern, which is about {their local window} your time).**
>
> **What to expect:** your Go Global / Auction Flex connection may be briefly unavailable for a few minutes during that window. **Nothing changes for you** — same login, same web address, same software. No action needed on your end.
>
> Because you operate outside the US, I wanted to flag the timing in case it overlaps your working hours. **If you have an auction closing or critical work around that time, just reply and we'll move your server to another night.**
>
> Thanks,
> {Name} · HiBid / Auction Flex

### B. Reactive holding statement (status page / canned support reply — only if a customer asks)

> We're currently completing scheduled overnight maintenance to upgrade the hosting infrastructure behind Auction Flex Cloud. You may have seen a brief reconnection during the early-morning window. **No changes to your login, web address, or software are required.** Everything should be working normally now — if you're still seeing an issue, reply here or call support and we'll jump on it right away.

### C. Internal support brief (to Jimmy / Dave / CS, before night 1)

> Over the next ~3 weeks we're moving the CAF cloud servers into the new Azure network, **one box per weeknight, ~2–4 AM ET** (schedule attached). Customers see **no change** — same DNS/IP, same login, same software; just a brief reboot. We have **not** mass-emailed customers (it's a non-event); we **have** given the handful of international customers a personal heads-up. If a customer calls about an early-morning blip, use the holding statement and confirm they're back up. Escalate anything not resolved by reconnect to Jimmy/Dave. After each box, Go Global licenses are re-homed before customers reconnect.

### D. (Optional, NOT recommended now) Per-wave email to a whole server's customers
If leadership insists on notifying everyone on a server the night before, use template A minus the timezone paragraph. **Recommendation: skip it** — it advertises downtime for an event customers won't otherwise notice.

---

## 5. Files in this folder

- `Cloud_Customers (1).xlsx` — source list (1,077 customers, 15 servers).
- `Cloud_Customers_upcoming_auctions.csv` — **the enrichment**: every customer with a scheduled auction in the next 30 days, with `next_auction` and `upcoming_auctions_30d`. (Customers not listed have no auction scheduled in the window.)
- `_work_auctions.csv` — raw per-company close dates (working file behind the enrichment).

### Re-pull query (run against `production-auction` before each night)
```sql
SELECT oc.company_id, a.title, a.end_dt, a.online_fl
FROM ops.v1_auction a
JOIN ops.org_company oc ON oc.org_id = a.org_id
WHERE a.end_dt BETWEEN <today_YYYYMMDD> AND <today+3_YYYYMMDD>
  AND oc.company_id IN (<company_ids on the server you're about to move>)
ORDER BY a.end_dt;
```
