# DCAC — CAF server migration plan

- **Date discussed:** 2026-06-01
- **Attendees:** Nathan Stack, Pat McCusker (HiBid); Jimmy Richardson, Dave Fisher (HiBid ops); Denny Cherry, Joey D'Antoni, John Morehouse (DCAC)
- **Target completion:** before **July 4th** (aspirational — Pat's realistic read is **GA in June, announce after July 4, live Sept 1**)
- **Granola transcript:** https://notes.granola.ai/t/463dccf0-3b96-45a0-8d33-0587e24f9ef6

---

## Context

- Current CAF environment: **1500+ Go Global licenses**, **local Windows accounts** (no domain — predates having one), per-customer folders on each VM's **E: drive** (`users\` for profiles, `shared\` for Auction Flex data + images).
- Customer creation is automated today via PowerShell scripts Jimmy & Dave run at signup.
- One CAF box is currently in **AWS** (lightly used) — split infra we want to eliminate.
- Seven Layer installed **Sentinel One** ~2 years ago when the new engineering team came on; it has never played nicely with Go Global and continues to cause incidents.

## Priorities (Pat, in order)

1. **Stability / uptime** — eliminate the "weird stuff" (e.g. cross-tenant printing, blue-screen-and-customer-is-SOL scenarios).
2. **Customer experience** — any platform change must not require materially new training or software for the thousands of existing customers.
3. **Cost** — bottom of the list. Goal is revenue-neutral or slightly better, but +50% to solve #1 or #2 is acceptable.

## Wave 1 — Lift & shift to new Azure subnet (copy/paste)

- Move every CAF VM into the **new VNet / subnet** Denny has already stood up.
- Mechanism: **delete the VM config and recreate it in the new VNet** reusing the same OS/data disks and same public IP (Azure won't let you move a VM between VNets in place).
- Customer-facing DNS (`cloud21.auctionflex.com` etc.) lives in **Cloudflare** pointing at the external IP, so customers see no change.
- **Ports:** keep **443** (Go Global) and **8900+** (AFM — one per customer); **close port 80** (legacy Go Global client download — already served from elsewhere).
- **Storage:** mount **Azure Files (premium)** as the **E: drive** so Auction Flex's workstation file still resolves the same drive letter, IOPS/throughput tunable, and any user can be moved between VMs without losing their files.
- **Cadence:** **one server per night, maybe two** — long runway preferred over speed to avoid customer disruption.
- **Outage window:** brief reboot per VM; Jimmy/Dave will halt Go Global + AFM access on the box being moved so no in-flight data is lost.

### Go Global re-licensing (Wave 1 gotcha)

- Go Global licenses are keyed to **MAC address + hostname**.
- Recreating the VM produces a new NIC → new MAC (Azure won't let you pin one).
- Jimmy will **re-home each license** in the Go Global portal after each VM move. This must happen **before** customers reconnect.

## Wave 2 — Identity (post lift-and-shift)

- Move from local Windows accounts to **domain accounts** under a dedicated tenant — likely **`customer.hibid.com`** (Denny wants a **separate Entra DS** so customer logins do not co-mingle with HiBid corporate `hibid.com` accounts).
  - Login-only domain (no mailboxes). Need to confirm/own the chosen domain.
- Unlocks **self-service password reset** and **MFA** for customers — easy to position as a security upgrade.
- Rewrite the customer-onboarding PowerShell scripts to create domain accounts instead of local accounts.
- **120-day transition:** both account types live simultaneously; ~60 days for customers to reset/test new credentials, ~60 more days as overlap, then cut over local accounts. New signups go straight to domain accounts from day one.

## Wave 3 — Azure Virtual Desktop (proof of concept)

- Evaluate **Azure Virtual Desktop (AVD)** as a replacement for Go Global.
- Why it's attractive: native Azure, autoscaling pools, machine-pool failover (if a VM dies, user just reconnects and lands on another host — Go Global today leaves the user SOL until the VM is rebuilt).
- AVD can publish **just the app** (not a full desktop) to match current Go Global UX.
- AVD requires **pre-creating + pre-registering all VMs** with Go Global because of the MAC pinning — *unless* we move to **Go Global cloud licensing** (check-in/check-out model), which becomes feasible only once we have domain users. Cloud licensing essentially only matters in a world where we keep Go Global; if we move to AVD it goes away.
- Tied to Entra rollout — these two waves are coupled.
- Standup a **POC** to validate customer experience before committing.

## Wave 4 — Consolidation

- Migrate the lone **AWS CAF server back to Azure** using the same VNet-move technique. Not first-wave priority; do it after the migration dust settles.

## Security & access (parallel workstream)

- **Sentinel One ↔ Go Global** conflict is ongoing — most recent incident was a Rocket Agent with verbose logging causing daily slowdowns; Seven Layer believes it's fixed, will know tomorrow.
- Pat's read: **Seven Layer is IT/help-desk, not DevOps** — they should not own security posture on production CAF servers. Wants to pressure-test that.
- Nathan to set up a meeting with **Jason** (and likely the Seven Layer security lead) to reassess; Jimmy will sit out unless dragged in. DCAC (John/Denny) can be put on the punch list to take over security tooling on these boxes once we're in the new environment.

### Admin access (Zero Trust)

- Only **Dave and Jimmy** need RDP to these boxes.
- Net-new VNet means existing Cloudflare Zero Trust can't see it. Two options: stand up a **Zero Trust connector VM in the new VNet**, or use **Azure Bastion** (we used Bastion historically but dropped it).
- **Ryan leaves in 4 days** — he needs to hand off Zero Trust setup to **David Puckett** before then. Include David on the email thread.

## Decisions made

| # | Decision |
|---|----------|
| 1 | Wave 1 is a **pure copy/paste** into the new VNet — no platform changes (Go Global stays, local accounts stay) so we de-risk the move itself. |
| 2 | **Close port 80** during the move; keep 443 + AFM ports. |
| 3 | Mount **Azure Files (premium)** as E: drive — single shared pool, drive letter unchanged for Auction Flex compatibility. |
| 4 | Cadence is **1–2 VMs per night**, communicated to customers in waves. |
| 5 | **Pull the AWS CAF server back to Azure** eventually — don't lose sight of it. |
| 6 | **AVD + Entra + cloud licensing** are all Wave 2/3, evaluated after the lift-and-shift. |
| 7 | Customer login domain will be a **dedicated tenant** (likely `customer.hibid.com`), separate Entra DS from corporate. |

## Next steps & owners

| Owner | Action |
|-------|--------|
| **Jimmy, Dave, Nathan** | Plan migration timing, comms cadence, and per-VM lockdown approach. Decide whether to email customers per wave or rifle-shot quiet boxes. |
| **Denny, Joey, John (DCAC)** | Get onto existing boxes, clone one VM into the new VNet as a test, build out the standard new-environment config (Azure Files mount, ports, etc.). |
| **Denny / Ryan / David Puckett** | Spin up Zero Trust (or Bastion) for the new VNet **before Ryan leaves in 4 days**; include David Puckett on the thread for handoff. |
| **Jimmy** | Re-home Go Global licenses to new MAC addresses after each VM move. Confirm Sentinel One / Rocket Agent fix landed. |
| **Nathan** | Meet with **Jason** (and Seven Layer security lead) to reassess whether Seven Layer should own production CAF security. |
| **All** | Target completion before **July 4th** (stretch); realistic target is **GA in June, announce post-July 4, customer-live Sept 1**. |
