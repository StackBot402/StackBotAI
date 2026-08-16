# Lisa Rosenbaum 1:1 — Summary

**Source:** [`../transcripts/2026-05-20 10_42_36-transcript.txt`](../transcripts/2026-05-20%2010_42_36-transcript.txt)  
**Approx. duration:** ~20 minutes

---

## Beta catalog / B1–B2 sync, rebasing, and “resync”

- **Old workaround broke:** Moving lots **B2 → B1 → B2** used to force a re-sync; after a **recent release** that flow **failed** and the team **deleted a customer catalog** unintentionally.
- **New path:** **“Rebasing”** (utilities, **super-user only**) — success is expected to **open a ticket** so a super user can run **“rebase auction lots B1/B2.”**
- **Risk:** Product may also **remove/rescope “resync”** to super users. CS uses resync **often** (e.g. **closed** classic/360 auction → move lots into a **new-catalog** auction). You **cannot** freely move **old ↔ new** without it; losing self-serve would force **ticket churn** and frustrate customers.
- **Lisa’s ask:** Don’t take resync away—or **designate CS as super users** / **split permissions** so CS can do this without full dangerous super-user access.
- **Nate:** Agrees ticketing is **clunky**; **super user** today is **too broad** (e.g. raw DB query) — needs **finer-grained** roles for “safe” operational tools.
- **Follow-up:** Nate to **think through escalation** internally; Lisa to **talk to Morgan** (returning today) and Miranda context from **Teams** (not Slack) — Miranda eventually understood why CS needs resync.

---

## Product / engineering communication to CS

- **Gap:** CS wasn’t told rebasing replaced the old sync pattern → **customer impact.**
- **Nate:** The **weekly written updates** CS is starting should cite **concrete incidents** (e.g. “almost deleted a catalog”) so leadership can show **communication failures** without being purely negative.
- **Morgan:** Intended partner for rhythm; she’s been **out more than in** since joining—team is trying a **structured weekly**; she’s **back in office** now.
- **Nate:** **Weekly** CS sync with Morgan is probably the right **cadence**; Lisa’s updates also help **Nate advocate** upward.

---

## Mobile apps (360 / desktop × Apple / Android)

- **Apple wait:** Anthony and Maria on **TestFlight / approval** ~**a month**; repeated “**this week**” with little transparency on **why** slips happen.
- **Nate’s frame:** Four buckets — **AF360** vs **desktop** × **Apple** vs **Android**. **360 Android** is **out and working**. **360 Apple** in **final stages**, **hopeful next week**. Then **Auction Flex (desktop) app** versions; **both 360 apps** realistically by **~June**.
- **Context:** First **Apple** build **didn’t work**; rework explains some silence. Lisa: **Android** works fine for her.

---

## Ticket visibility & engineering–support forum

- **Lisa:** Feels **in the dark** on ticket **status** and **next steps** (despite some improvement).
- **Miranda:** **More responsive** lately (questions back quickly), though not Nate’s **24-hour template** verbatim.
- **Nate:** **David** is building an **on-call / rotation** so support tickets get **prompt triage** (including after hours/weekends).
- **Invite:** Nate **added Lisa** to the recurring **engineering–support** call (**Isaiah**, **Nate**, **Ryan Burch**, **Miranda**). **Ryan Burch leaving** may change roster later (**Miranda** + teams).

---

## Shopify / APIs / trading-cards lead

- **Shopify → HiBid inventory:** **Nothing in flight**; opening **Auction Flex APIs** is a **large** product/strategy call—**not** currently planned.
- **Trading-cards / API prospect:** Nate **emailed** to schedule; **no reply** — will **try again**.

---

## First-auction / paid success program (prep)

- **Nate:** Big items nearing launch; **calendar** is tight. Plans **sales + success biweekly** (offset weeks) and **success-only** rhythm; needs slots for **“first auction review”** rollout (**HubSpot** views, **what to do when one lands**, internal checklist).
- **Lisa:** Suggested **client checklist** + **internal checklist** — Nate agrees **HubSpot** can track steps (call, settings, photos, catalog, etc.).
- **Action — Lisa:** **Coordinate with Ryan and Jenny** on existing **first-auction checklist** and define **what the first success call** should cover; fold into HubSpot-style workflow.

---

## Maria (team note)

- **First** customer training call **yesterday** — went well; Lisa **stepped in** on **AI** topics Maria hadn’t raised; Maria was nervous but appreciated support. Lisa used **Android** phone for app demo. Maria **strong** on **backend**/escalations, **~9 months** on front-line customer work — **excellent** with customers per Lisa.

---

## Logistics

- Nate **PTO** / **lake**; **next week** busy (**Memorial Day** Monday). Stay in touch async.

---

## Action items (discussion-derived)

| Owner | Item |
|--------|------|
| **Nate** | Follow up internally on **resync / rebasing / super-user scope** and CS operational access. |
| **Lisa** | Talk with **Morgan** (and continue **Miranda**) on sync/rebase comms and weekly structure. |
| **Lisa** | **Join** eng–support recurring call (invite sent). |
| **Lisa** | With **Ryan + Jenny**: **first auction checklist** + **first success call** blueprint for HubSpot. |
| **Nate** | Calendar: **biweeklies** + **first auction review** kickoff planning; re-engage **trading-cards** prospect. |
