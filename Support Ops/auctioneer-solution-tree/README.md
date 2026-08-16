# Auctioneer Solutions Tree — Developer Guide

## Project Structure

```
auctioneer-solutions-tree/
├── index.html      ← Main page: header, SLA bar, styles, render engine
├── tree.js         ← All decision tree nodes (questions + options)
├── steps.js        ← All walkthrough step content (shown in expandable cards)
├── replies.js      ← All customer reply templates (copy-to-clipboard)
├── config.js       ← SLAs, escalation templates, Intercom shortcuts
└── README.md       ← This file
```

## How to preview

Open `index.html` in your browser (just double-click it, or drag it into Chrome).
Every time you save a change to any `.js` file, refresh the browser to see the update.

## How the tree works

The tree has four data layers, each in its own file:

1. **tree.js** — The navigation structure. Each node has a question and a list of options.
   Options either link to another node (`n:'next-node-key'`) or to a destination card (`d:{...}`).

2. **steps.js** — Walkthrough content that appears inside destination cards.
   These are step-by-step instructions agents read to the customer.

3. **replies.js** — Pre-written messages agents can copy and send to the customer.

4. **config.js** — SLA targets, escalation details, and Intercom `#shortcut` codes.

## How to add a new tree node

### Adding a new question (branching node)

In `tree.js`, find the parent node and add a new option to its `o` array:

```js
{l:'Button label the agent clicks', n:'new-node-key'}
```

Then create the new node:

```js
'new-node-key':{q:'What question to ask next?', o:[
  {l:'Option A', d:{type:'hub', title:'Card title', note:'Guidance for agent', steps:'step-key', reply:'reply-key', tag:'Intercom Topic Name', sla:SN}},
  {l:'Option B', n:'another-node-key'},
]}
```

### Adding a destination (leaf node)

Destination cards appear when the agent reaches the end of a path. Options with `d:{...}` create these.

```js
{l:'Button label', d:{
  type:'hub',         // hub = blue, escalate = red, kb = blue, resolved = green
  title:'Card title', // shown at top of the card
  note:'Agent guidance text — what to tell or do',
  steps:'step-key',   // (optional) links to a walkthrough in steps.js
  reply:'reply-key',  // (optional) links to a customer reply in replies.js
  tag:'Intercom Topic',// exact Intercom conversation topic name
  url:'123456',       // (optional) Confluence page ID — creates "Open in Confluence" link
  sla:SN,             // SN = normal SLA, SE = escalation SLA
  esc:ED,             // (only if type:'escalate') escalation details object from config.js
}}
```

## How to add walkthrough steps

In `steps.js`, add a new entry:

```js
'step-key':{
  title:'Title shown when walkthrough is expanded',
  sections:[
    {heading:'Section heading (or null for no heading)', steps:[
      {n:1, t:'Step 1 text with <b>bold</b> and <b>navigation paths</b>.'},
      {n:2, t:'Step 2 text.'},
      {n:'!', t:'Warning step — shows with yellow background.'},
      {n:'·', t:'Bullet point — shows with gray dot.'},
    ]},
    {heading:'Another section', steps:[
      {n:1, t:'More steps here.'},
    ]}
  ],
  tip:'Optional yellow tip box at the bottom of the walkthrough.'
},
```

## How to add a customer reply

In `replies.js`, add:

```js
'reply-key':'Hi [Name], the full reply text goes here.\n\nSecond paragraph.\n\nLink: help.auctionflex360.com/en/articles/...',
```

Then in `config.js`, add the Intercom shortcut:

```js
// In the SC object:
'reply-key':'#intercom-shortcut-code',
```

## Intercom conversation tags (use exact names)

### Auctioneer — Auction Setup & Operations
- Auction (general)
- Auction go live
- Auction Clerking
- Auction Cataloguing
- Auction Email
- Auction Networking
- Auction Reports
- Reserve price
- Tax (sales tax)
- Consignors

### Auctioneer — HiBid & Integrations
- HiBid connection
- Auction upload to HiBid
- Global Payments

### Auctioneer — Billing & Account
- Auction Settlement
- Invoices (auctioneer)
- Subscription / cancel account
- Company / Company Name

### AuctionFlex Software
- AF Legacy
- AF Cloud
- Auction Flex 360
- AF360 Reporting
- Auction Flex Activation Key
- Auction Flex Mobile
- Auction Flex Pricing
- 1730 Error

### Account / Login
- Password Reset
- Change email address

### Support Operations
- Sales Support
- Human / Live Agent
- Ticket

### Special
- Abandoned
- Junk / Spam

### Event Topics (apply IN ADDITION to primary topic)
- HiBid Fee Update - May 2026
- AF360 Inventory Service Beta
- AFv10
- HiBid Search Experience

## SLA Reference

| Channel | Normal Close | Escalation |
|---------|-------------|------------|
| Phone   | 30 min      | 15 min response, 1 hr close |
| Messenger | 1 hr      | 15 min response, 1 hr close |
| Email   | 4 hrs       | 15 min response, 1 hr close |

## Confluence base URL

All Confluence page IDs link to:
`https://402ventures.atlassian.net/wiki/spaces/Support/pages/{PAGE_ID}`