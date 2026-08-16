# 1-on-1 — Lisa Rosenbaum — Comms prep — 2026-06-23

- **Transcript:** `Shared/1-on-1/lisa-rosenbaum/transcripts/2026-06-23_comms-prep_lisa-rosenbaum.txt`
- **Tags:** release comms, feedback loop, ticket SLA, documentation, inventory beta, help center, webcast, mobile app

## Context

Nate and Lisa aligned on talking points ahead of a **success / support / product / engineering** cross-functional call (scheduled for the next day). Nate recorded the session on Teams after a mic issue. The goal is a unified ask list for better communication between CS, support, and product — especially as inventory beta scales and release cadence stays weekly.

## Themes discussed

### 1. Release communications (still broken)

- Need a **formal, advance release-notes process** — not morning-of or after ship.
- Today most release info lives in an **engineering-only Teams channel** that CS doesn't monitor.
- Releases must be tagged: **customer-facing vs. internal**, and whether they affect internal users, customers, or neither — so CS knows whether to train, document, or ignore.
- Lisa flagged **documentation** as equally critical: when something launches or changes, CS and customers need updated guides — current forward-facing material for inventory beta is thin; clients try once, get stuck, and revert to the old cataloging flow.

### 2. Feedback & feature-request black hole

- **Microsoft Forms** feedback is supposed to flow into a **product-discovery Jira board**, but Nate found it **hasn't been updated since Feb 2**.
- Support submits requests; product sometimes closes them as **"known issue"** without a searchable status, workaround, or timeline — creating a chicken-and-egg (keep submitting vs. "why did I waste 10 minutes?").
- **Morgan** was supposed to add beta feature requests to the shared tracking sheet but hasn't — yet support says they've submitted them.
- Nate wants at minimum: **acknowledgement** ("received, on roadmap / not on roadmap / tracking / thank you") — possibly via Slack channel or monitored form. Lisa compared to ATG's abandoned voting form that killed submission morale.

### 3. Support escalation ticket SLA

- Escalation tickets cover a wide range with **no consistent first-response SLA**.
- Nate wants structured reply templates within a defined window: known issue + ETA, workaround, investigating (48h), won't fix, working as designed (with customer-ready language), etc.
- **Miranda** has been responsive lately; Lisa notes a day can feel long for clients but Miranda usually replies with something useful.
- "Working as designed" closures (e.g. CSV import that UI says accepts CSV but only works as XLS) feel like deflections — Nate suspects bug-avoidance; agreed to fight that battle later.

### 4. What's improving

- Weekly check-ins with product/engineering are helping.
- Team is looping CS into **search UAT**; replies have improved.
- Miranda fixed a stubborn spreadsheet import issue Lisa, Isaiah, and a client all hit.

### 5. Documentation ownership gap

- Docs are **scattered** across engineering, product, and support with no single source of truth.
- Product managers should own initial release docs per Lisa/Nate; today **no one owns customer-facing updates** (technical writer not producing; product/engineering not doing it).
- Current Intercom content is largely Nate's ChatGPT conversions of Kris Kennedy's internal guides.
- **Inventory beta** has paying/active users without adequate how-to material — driving churn back to legacy cataloging.
- Ideas discussed:
  - Product owns docs (preferred)
  - Dedicate a support person **25–50%** to doc writing on each release
  - Re-hire model from ATG: **Lacey Rasmussen** (technical writer, ex-Wavebid/ATG) — Lisa reaching out on LinkedIn; Nate may cite the connection in leadership conversations (headcount for another writer is a hard sell)

### 6. Help center & inventory beta (live working session)

- Nate shared **360 Help Center** in Intercom; reorganizing for beta:
  - Rename confusing **"Other Help"** tile → **"Inventory Service (Beta)"** (6-tile limit on current layout)
  - Add **mobile app** section under inventory beta
  - Eventually fold inventory into **Pre-Auction → Cataloging** when GA; awkward dual-system period expected for a long time
  - **Kira's suggestion:** move Reports under Post-Auction; add dedicated **Webcast** bucket
- Lisa already converted internal mobile docs to a **client-facing PDF**; Nate will post to Intercom (can run through Claude → Intercom with his admin rights).
- Lisa has a **mobile app walkthrough recording** started sharing yesterday — needs to become a proper training video.
- **Q3 goal:** webcast + mobile **video + documentation + training**, partnered with marketing.

### 7. Misc

- **Stack** (comic/cards seller) — Nate reached out on LinkedIn, no reply; integration unlikely without dedicated engineering anyway.
- Lisa has a busy week: success/support call, OPS next steps, 1:1, **search UAT follow-up** this afternoon (Nate wasn't on invite).

## Decisions / alignment

- Nate and Lisa will present a **unified request list** at tomorrow's cross-functional call.
- Lisa will **exhaust troubleshooting** before escalating (tier-2 mindset) — Nate deferred pushing a hard time limit for now.
- Inventory beta docs: Lisa sends export → Nate posts to help center; iterate on structure.
- Documentation ownership is a **leadership conversation**, not just a CS workaround.

## Action items

- [ ] **Nate** — Post Lisa's mobile/inventory beta doc to **360 Help Center** (Claude → Intercom); reorganize tiles (inventory beta, mobile subsection)
- [ ] **Nate** — Bring **unified comms ask list** to success/support/product call (release notes, feedback loop, escalation SLA, documentation)
- [ ] **Nate** — Raise **Lacey Rasmussen** (ATG technical writer) as a model when pushing for doc headcount or support-side doc role
- [ ] **Nate** — Add **webcast + mobile video/docs** to Q3 priorities with marketing sign-off
- [ ] **Nate** — Continue pushing **feedback form → Jira board** visibility and acknowledgement loop with product
- [ ] **Lisa** — Send exported **mobile/inventory forward-facing doc** to Nate for help-center publish
- [ ] **Lisa** — Convert mobile app **screen recording** into shareable training video
- [ ] **Lisa** — LinkedIn outreach to **Lacey Rasmussen** (low-key; share name with Nate)
- [ ] **Lisa** — Document release-comms gaps in **weekly update** if not already done (feeds Nate's escalation)

## Follow-ups / risks

- **Dual cataloging systems**: Nate fears GA in 12 months with only ~50% adoption and perpetual dual maintenance — needs a migration/deprecation plan.
- **Feedback fatigue**: Without acknowledgement, support will stop submitting (ATG precedent).
- **"Known issue / closed"** pattern erodes trust and wastes CS time.
- **Claude Enterprise**: Lisa wants lunch-and-learn after seeing Nate's Intercom workflow — still pending from 6/4 1:1.

## Notes

- Tone: collaborative prep, not venting — both acknowledge Miranda/product progress while listing concrete gaps.
- Nate started recording mid-conversation after mic problems; Lisa was mostly listening/adding through the first half, then co-designed help center structure.
