# 1-on-1 recordings

Working folder for manager 1-on-1 call transcripts and summaries (same idea as `customer-recordings/`, scoped to internal conversations).

## Folder layout

```
1-on-1/
├── action-items/                     # Your rollups only
│   ├── INDEX.md
│   ├── README.md
│   ├── consolidated.md               # one merged report (rebuilt from rollups)
│   └── action-items-nate.md
└── <person-slug>/                    # lowercase, hyphen-separated (e.g. lisa-rosenbaum)
    ├── INDEX.md                      # Chronological log of 1-on-1s for this person
    ├── action-items-<person-slug>.md # that person’s open items (rolled up from summaries)
    ├── transcripts/
    │   └── YYYY-MM-DD_HH-MM_<person-slug>.txt   # canonical; .vtt is converted to this
    └── summaries/
        └── YYYY-MM-DD_HH-MM_<person-slug>.md
```

Aggregated open action items live in **`action-items/`** — see [`action-items/README.md`](action-items/README.md).

## Current 1-on-1 folders

Each folder has **`INDEX.md`**, **`transcripts/`**, **`summaries/`**, and once meetings exist, **`action-items-<slug>.md`** (same pattern as [`lisa-rosenbaum`](lisa-rosenbaum/INDEX.md)).

| Slug | Person |
|------|--------|
| [ben-taylor](ben-taylor/INDEX.md) | Ben Taylor |
| [david-ternik](david-ternik/INDEX.md) | David Ternik |
| [dj-anderson](dj-anderson/INDEX.md) | DJ Anderson |
| [isaiah-swann](isaiah-swann/INDEX.md) | Isaiah Swann |
| [lisa-rosenbaum](lisa-rosenbaum/INDEX.md) | Lisa Rosenbaum |
| [mark-beacom](mark-beacom/INDEX.md) | Mark Beacom |
| [pat-mccusker](pat-mccusker/INDEX.md) | Pat McCusker |
| [tyler-sanne](tyler-sanne/INDEX.md) | Tyler Sanne |
| [weekly-elt](weekly-elt/INDEX.md) | Weekly ELT |
| [weekly-sales](weekly-sales/INDEX.md) | Weekly Sales |

## Where to drop new transcripts

Put the raw file in **`1-on-1/<person-slug>/transcripts/`**. **`.webvtt` / `.vtt`** is fine to drop in; Cursor should convert it to **`YYYY-MM-DD_HH-MM_<slug>.txt`** and remove the `.vtt` so transcripts stay standardized on **`.txt`**. Plain **`.txt`** is preferred if you already have it.

## How to trigger a summary

In chat, say something explicit, for example:

- **"Summarize my latest 1-on-1 with lisa-rosenbaum."**
- **"Summarize the transcript in `1-on-1/lisa-rosenbaum/transcripts/...`"**

The rule applies when you are working under `1-on-1/**`, so opening a transcript in the editor also nudges the agent to follow the same filing + template + `INDEX.md` update.

## New person

Create `1-on-1/<new-person-slug>/` with `transcripts/` and `summaries/`, or ask Cursor: **"Set up the 1-on-1 folder structure for `<slug>`"** and it will scaffold to match this README.

For each direct, add **`1-on-1/<new-person-slug>/action-items-<new-person-slug>.md`** (copy from [`lisa-rosenbaum/action-items-lisa-rosenbaum.md`](lisa-rosenbaum/action-items-lisa-rosenbaum.md) as a template) and a row in **`action-items/INDEX.md`**.

## Action item rollups

After each summarized 1-on-1, Cursor updates **`action-items/action-items-nate.md`**, **`1-on-1/<slug>/action-items-<slug>.md`**, then rebuilds **`action-items/consolidated.md`**. To rebuild from all existing summaries: **"Refresh 1-on-1 action item rollups from the latest summaries."**
