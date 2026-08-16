# Customer Recordings

Working folder for customer call transcripts and AI-generated summaries.

## Folder layout

```
customer-recordings/
└── <customer-slug>/
    ├── INDEX.md                       # Chronological log of calls for this customer
    ├── transcripts/
    │   └── YYYY-MM-DD_HH-MM_<customer-slug>.txt
    └── summaries/
        └── YYYY-MM-DD_HH-MM_<customer-slug>.md
```

- `<customer-slug>` is lowercase, hyphen-separated (e.g. `rockey-auctions`).
- Transcript filename starts with date + time so listings sort chronologically.
- Summary filename matches the transcript filename (different extension).

## Workflow (via Cursor)

1. Drop the raw transcript into `customer-recordings/<customer-slug>/transcripts/` using the naming convention above. (If the file is named differently when received, the agent will rename it.)
2. Ask Cursor to "summarize the latest call for `<customer-slug>`".
3. Cursor will:
   - Read the transcript
   - Save a Markdown summary to `summaries/` with the matching filename
   - Append a row to that customer's `INDEX.md`

The summary format and behavior are codified in `.cursor/rules/customer-call-summaries.mdc`.
