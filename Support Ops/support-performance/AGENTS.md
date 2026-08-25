# Support Performance (Sunday pack)

Pull Intercom inbound answer rate and CSAT into `Executive Agent/pipeline-tracker/data/elt-overrides.json` **before** building the weekly sales HTML / Excel / PPT.

```bash
cd "Support Ops/support-performance"
node pull.mjs
```

Schedule: Sunday 07:00 America/Chicago (`data/schedule.json`). Catch-up: `.cursor/rules/support-performance-catchup.mdc`.
Full spec: `README.md`.
