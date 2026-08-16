# 1-on-1 action item rollups

This folder holds **Nate’s cross-meeting rollup** and the **consolidated** merge. Each direct report’s checklist lives next to their notes: **`1-on-1/<slug>/action-items-<slug>.md`**.

## Files

| File | Contents |
|------|----------|
| [**consolidated.md**](consolidated.md) | **Single overall report** — merged copy of Nate + each person’s open items (rebuilt when rollups change). |
| [INDEX.md](INDEX.md) | Links to Nate’s rollup here + each person’s `action-items-<slug>.md` in their folder. |
| [action-items-nate.md](action-items-nate.md) | Your (**Nate**) action items from all 1-on-1s, grouped by person and meeting date. |
| Per-person rollups | e.g. [`../lisa-rosenbaum/action-items-lisa-rosenbaum.md`](../lisa-rosenbaum/action-items-lisa-rosenbaum.md), [`../dj-anderson/action-items-dj-anderson.md`](../dj-anderson/action-items-dj-anderson.md) |

**Checkbox source of truth:** edit **`action-items-nate.md`** (here) and **`1-on-1/<slug>/action-items-<slug>.md`** for each report. After each new summary or a full refresh, Cursor rebuilds **`consolidated.md`** from those files.

When you add a new report, create **`1-on-1/<slug>/action-items-<slug>.md`** and add a row to **[`INDEX.md`](INDEX.md)**. Cursor should follow `.cursor/rules/one-on-one-call-summaries.mdc` after each new summary.

## Conventions

- **Source of truth** for narrative context is still each meeting file in `<person-slug>/summaries/`. Rollups are the **working checklist** across meetings.
- Each meeting gets a **dated subsection** in Nate’s file (your items) and in that person’s **`action-items-<slug>.md`** (their items). If the same meeting is summarized again, **replace** that date’s block instead of duplicating.
- Use `- [ ]` / `- [x]` so you can tick items off in the editor.
- Optional: when an item is done, move it to a **Done** subsection under the same date or delete it—whatever keeps the file scannable.

## How to refresh manually

Ask Cursor: **“Refresh 1-on-1 action item rollups from the latest summaries.”** It should scan `1-on-1/*/summaries/*.md`, reconcile **`action-items/action-items-nate.md`** and each **`1-on-1/*/action-items-*.md`**, then **rebuild `consolidated.md`**.
