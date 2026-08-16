# HiBid Knowledge Assistant

An internal knowledge tool that lets Sales, Success, and Support teams browse
Confluence documentation and ask Claude AI to draft responses grounded in your
company docs.

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Copy your HiBid logo into the public folder
#    Save it as  public/logo.png

# 3. Create a .env file with your Anthropic API key
echo "VITE_ANTHROPIC_API_KEY=sk-ant-..." > .env

# 4. Start the dev server
npm run dev
```

Open http://localhost:5173 in your browser.

---

## Project Structure

```
hibid-knowledge-assistant/
├── public/
│   └── logo.png              ← Drop your HiBid logo here
├── src/
│   ├── main.jsx              ← React entry point
│   ├── App.jsx               ← Main app (home screen + role browser)
│   ├── AssistantPanel.jsx    ← Slide-in Claude chat panel
│   ├── components.jsx        ← Shared UI components
│   ├── api.js                ← Anthropic API + Confluence helpers
│   ├── config.js             ← Environment config (API keys, cloud IDs)
│   └── tree.js               ← Confluence page hierarchy per role
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

---

## Configuration

Edit `src/config.js` to change:

| Setting               | Description                                  |
| --------------------- | -------------------------------------------- |
| `ATLASSIAN_CLOUD_ID`  | Your Atlassian cloud UUID                    |
| `CONFLUENCE_BASE`     | Base URL for Confluence links                |
| `MODEL`               | Anthropic model to use                       |
| `MCP_SERVER`          | Atlassian MCP connector URL                  |

---

## Adding / Editing Topics

The Confluence page tree lives in `src/tree.js`. Each role has a `topics`
array of nodes:

```js
{ title: "Page Name", id: "confluencePageId", children: [ ... ] }
```

Pages without a `children` array are leaf nodes — clicking them opens
Confluence directly. Pages with children show a drill-down folder view.

If a page isn't in the static tree, the app will dynamically fetch its
children from Confluence at runtime.

---

## Building for Production

```bash
npm run build
```

Output goes to `dist/`. Deploy to any static host (Vercel, Netlify, S3, etc).

**Important for production:** Move the Anthropic API call behind a server-side
proxy so your API key is never exposed in the browser. The current setup
passes it client-side via Vite env vars, which is fine for internal dev but
not for public-facing deploys.

---

## How It Works

1. **Home screen** — Pick your role (Sales, Success, Support)
2. **Topic browser** — Drill into the Confluence page tree
3. **Ask Claude (global)** — Ask any question from the top bar; Claude
   searches the full Confluence space and drafts an answer
4. **Ask Claude (page)** — Click "Ask Claude" on any topic card; Claude
   loads that specific page and uses it as context for answers and drafts