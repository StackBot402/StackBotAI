// Build a HiBid-branded PowerPoint from the AI Adoption Journey content.
// Brand colors sampled from the official HiBid logo (blue arrow "H" + gray wordmark).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
// pptxgenjs is already installed under Executive Agent\payments-reporting; resolve it
// there if it isn't installed next to this script.
let PptxGenJS;
try {
  PptxGenJS = require("pptxgenjs");
} catch {
  PptxGenJS = require("C:/StackAI/Executive Agent/payments-reporting/node_modules/pptxgenjs");
}
const LOGO = path.resolve(__dirname, "../knowledge-assistant/public/logo.png");

// ---- HiBid brand palette ----
const BLUE      = "1C75BC"; // primary HiBid blue
const BLUE_DK   = "12598F";
const LBLUE     = "2E9BD6"; // light blue (arrow top)
const GRAY      = "929497"; // HiBid gray
const INK       = "1A1A1A";
const SUB       = "555555";

// tints for cards / backgrounds
const GRAY_BG   = "EEF0F2", GRAY_TX = "5A5C5E", GRAY_LBL = "6B7280", GRAY_NUM = "D3D5D8", GRAY_NUMTX = "2C2C2A";
const LBLUE_BG  = "E4F1FB", LBLUE_TX = "1C6FA8", LBLUE_NUM = "BFE0F6", LBLUE_NUMTX = "0E5C8C";
const BLUE_BG   = "DBEAF7", BLUE_TX = "12598F", BLUE_NUM = "AED1EF", BLUE_NUMTX = "0C476F";
const CORAL_BG  = "FBEAE5", CORAL_TX = "B24A2C", CORAL_BORDER = "EBB6A6";
const PAGE_BG   = "FFFFFF";
const CARD_BD   = "E3E6E9";
const FOOT       = "9AA0A6";

const FONT = "Calibri";
const DATE = "June 3, 2026";

const pptx = new PptxGenJS();
pptx.defineLayout({ name: "W", width: 13.333, height: 7.5 });
pptx.layout = "W";
pptx.author = "HiBid Commercial Org";
pptx.company = "HiBid.com";
pptx.title = "AI Adoption Journey — HiBid Commercial Org";

const W = 13.333, H = 7.5;
const MX = 0.62;            // left/right margin
const CW = W - MX * 2;      // content width

// ---------- shared helpers ----------
function footer(slide, n) {
  slide.addText(
    [
      { text: "HiBid", options: { bold: true, color: BLUE } },
      { text: "  ·  AI Adoption Journey  ·  " + DATE, options: { color: FOOT } },
    ],
    { x: MX, y: H - 0.42, w: CW - 1, h: 0.28, fontFace: FONT, fontSize: 8.5, align: "left", valign: "middle" }
  );
  slide.addText(String(n), { x: W - MX - 0.6, y: H - 0.42, w: 0.6, h: 0.28, fontFace: FONT, fontSize: 8.5, color: FOOT, align: "right", valign: "middle" });
}

function header(slide, label, title, sub, opts = {}) {
  const tcolor = opts.titleColor || INK;
  // small logo top-right
  if (!opts.noLogo) slide.addImage({ path: LOGO, x: W - MX - 1.15, y: 0.42, w: 1.15, h: 0.285 });
  slide.addText(label.toUpperCase(), { x: MX, y: 0.46, w: CW - 1.4, h: 0.25, fontFace: FONT, fontSize: 9.5, bold: true, charSpacing: 1.5, color: opts.labelColor || GRAY, align: "left", valign: "middle" });
  slide.addText(title, { x: MX, y: 0.78, w: CW, h: 0.62, fontFace: FONT, fontSize: 25, bold: true, color: tcolor, align: "left", valign: "top", lineSpacingMultiple: 1.0 });
  if (sub) slide.addText(sub, { x: MX, y: opts.subY || 1.46, w: opts.subW || CW, h: 0.7, fontFace: FONT, fontSize: 12.5, color: opts.subColor || SUB, align: "left", valign: "top", lineSpacingMultiple: 1.15 });
  // accent rule under header
  slide.addShape(pptx.ShapeType.rect, { x: MX, y: 0.74, w: 0.0, h: 0.0, line: { color: "FFFFFF", width: 0 } });
}

// numbered / icon step row used by several slides
function stepRow(slide, x, y, w, h, numText, numBg, numTx, head, body) {
  slide.addShape(pptx.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.09, fill: { color: "FFFFFF" }, line: { color: CARD_BD, width: 1 }, shadow: { type: "outer", color: "9AA0A6", opacity: 0.18, blur: 5, offset: 2, angle: 90 } });
  const cd = 0.42; // circle diameter
  slide.addShape(pptx.ShapeType.ellipse, { x: x + 0.22, y: y + (h - cd) / 2, w: cd, h: cd, fill: { color: numBg }, line: { type: "none" } });
  slide.addText(numText, { x: x + 0.22, y: y + (h - cd) / 2, w: cd, h: cd, fontFace: FONT, fontSize: 13, bold: true, color: numTx, align: "center", valign: "middle" });
  const tx = x + 0.88;
  const tw = w - 0.88 - 0.25;
  slide.addText(
    [
      { text: head + "\n", options: { bold: true, fontSize: 13.5, color: INK } },
      { text: body, options: { fontSize: 11.5, color: SUB } },
    ],
    { x: tx, y: y + 0.12, w: tw, h: h - 0.24, fontFace: FONT, align: "left", valign: "middle", lineSpacingMultiple: 1.08 }
  );
}

function newSlide() {
  const s = pptx.addSlide();
  s.background = { color: PAGE_BG };
  return s;
}

// ======================= SLIDE 1 — Opening =======================
{
  const s = newSlide();
  s.background = { color: "F7F9FB" };
  // logo larger top-left
  s.addImage({ path: LOGO, x: MX, y: 0.5, w: 2.0, h: 0.495 });
  s.addText("AI ADOPTION JOURNEY  ·  COMMERCIAL ORG", { x: MX, y: 1.3, w: CW, h: 0.3, fontFace: FONT, fontSize: 11, bold: true, charSpacing: 2, color: BLUE, align: "left", valign: "middle" });
  s.addText("How we're actually using AI —\nand what we've learned", { x: MX, y: 1.7, w: CW, h: 1.3, fontFace: FONT, fontSize: 34, bold: true, color: INK, align: "left", valign: "top", lineSpacingMultiple: 1.02 });
  s.addText("An honest look at our commercial org's journey from curiosity to operational integration — what worked, what didn't, and where we're headed.", { x: MX, y: 3.0, w: 10.6, h: 0.7, fontFace: FONT, fontSize: 14, color: SUB, align: "left", valign: "top", lineSpacingMultiple: 1.2 });

  // timeline: 3 phases
  const ty = 4.25, th = 1.95, gap = 0.5;
  const pw = (CW - gap * 2) / 3;
  const phases = [
    { bg: GRAY_BG,  lbl: GRAY_LBL,  tx: GRAY_TX,  when: "~18 MONTHS AGO",   txt: "We knew it mattered. Wasn't really in use." },
    { bg: LBLUE_BG, lbl: LBLUE,     tx: LBLUE_TX, when: "~6–12 MONTHS AGO",  txt: "Experimental. Tools up, teams learning, building momentum." },
    { bg: BLUE_BG,  lbl: BLUE,      tx: BLUE_TX,  when: "TODAY",             txt: "Operational integrations. Automation in production. Discipline installed." },
  ];
  phases.forEach((p, i) => {
    const px = MX + i * (pw + gap);
    s.addShape(pptx.ShapeType.roundRect, { x: px, y: ty, w: pw, h: th, rectRadius: 0.1, fill: { color: p.bg }, line: { type: "none" } });
    s.addText(p.when, { x: px + 0.28, y: ty + 0.28, w: pw - 0.5, h: 0.3, fontFace: FONT, fontSize: 10.5, bold: true, charSpacing: 1, color: p.lbl, align: "left", valign: "top" });
    s.addText(p.txt, { x: px + 0.28, y: ty + 0.72, w: pw - 0.5, h: th - 0.95, fontFace: FONT, fontSize: 13, color: p.tx, align: "left", valign: "top", lineSpacingMultiple: 1.18 });
    if (i < 2) s.addText("→", { x: px + pw + 0.02, y: ty, w: gap - 0.04, h: th, fontFace: FONT, fontSize: 20, bold: true, color: GRAY, align: "center", valign: "middle" });
  });
  footer(s, 1);
}

// ======================= SLIDE 2 — Context =======================
{
  const s = newSlide();
  header(s, "Context", "Before AI could scale, we had to build the foundation",
    "The first phase wasn't AI adoption — it was infrastructure. Systems, tools, team structure. The boring stuff that makes the interesting stuff possible.",
    { subY: 1.46, subW: CW });
  const cy = 2.55, ch = 3.2, gap = 0.5;
  const cw = (CW - gap) / 2;
  const cards = [
    { t: "What we were doing", b: "Migrating systems, establishing HubSpot, Chargebee, and Intercom as our core stack, and defining team structure across Sales, CS, and Support.", accent: BLUE },
    { t: "The reality", b: "AI was on the radar but not in the workflow. We weren't using it — we were setting up the conditions to eventually use it well.", accent: GRAY },
  ];
  cards.forEach((c, i) => {
    const x = MX + i * (cw + gap);
    s.addShape(pptx.ShapeType.roundRect, { x, y: cy, w: cw, h: ch, rectRadius: 0.1, fill: { color: "FFFFFF" }, line: { color: CARD_BD, width: 1 }, shadow: { type: "outer", color: "9AA0A6", opacity: 0.18, blur: 6, offset: 2, angle: 90 } });
    s.addShape(pptx.ShapeType.roundRect, { x, y: cy, w: 0.12, h: ch, rectRadius: 0.05, fill: { color: c.accent }, line: { type: "none" } });
    s.addText(c.t, { x: x + 0.45, y: cy + 0.38, w: cw - 0.8, h: 0.5, fontFace: FONT, fontSize: 17, bold: true, color: INK, align: "left", valign: "top" });
    s.addText(c.b, { x: x + 0.45, y: cy + 1.05, w: cw - 0.85, h: ch - 1.4, fontFace: FONT, fontSize: 13.5, color: SUB, align: "left", valign: "top", lineSpacingMultiple: 1.25 });
  });
  footer(s, 2);
}

// ======================= SLIDE 3 — First steps =======================
{
  const s = newSlide();
  header(s, "First steps", "How we onboarded the sales team into AI",
    "Low friction, high visibility. Getting the whole team started — not just the early adopters.");
  const steps = [
    ["1", "Set everyone up with Claude accounts", "Access was the first unlock. Made it concrete, not theoretical."],
    ["2", "Built it into weekly meetings", "“How are you using it? What's working? What isn't?” — a standing agenda topic that normalized sharing and created lightweight accountability."],
    ["3", "Peer learning over top-down mandates", "Reps sharing what worked with each other moved adoption faster than any training. The weekly check-in became the knowledge loop."],
  ];
  const y0 = 2.55, h = 1.25, gap = 0.22;
  steps.forEach((st, i) => stepRow(s, MX, y0 + i * (h + gap), CW, h, st[0], GRAY_NUM, GRAY_NUMTX, st[1], st[2]));
  footer(s, 3);
}

// ======================= SLIDE 4 — Evolution =======================
{
  const s = newSlide();
  header(s, "Evolution", "From prompts to projects to integrations",
    "Our usage matured from one-off prompts to structured tooling to actual production automation.");
  const steps = [
    ["1", GRAY_NUM, GRAY_NUMTX, "Phase 1 — Individual prompting", "Team members using Claude for drafting, research, prep. High variance in quality and consistency. Everyone finding their own style."],
    ["2", LBLUE_NUM, LBLUE_NUMTX, "Phase 2 — Shared projects and artifacts", "Claude Projects with shared context. Reusable artifacts. Standardized prompts for deal reviews, email templates, and coaching prep."],
    ["3", BLUE_NUM, BLUE_NUMTX, "Phase 3 — MCP server + Cursor integrations", "Own MCP connector into our PostgreSQL warehouse — powering marketplace churn analysis and commissions automations. Claude and Cursor querying real data, not exports."],
  ];
  const y0 = 2.5, h = 1.12, gap = 0.18;
  steps.forEach((st, i) => stepRow(s, MX, y0 + i * (h + gap), CW, h, st[0], st[1], st[2], st[3], st[4]));
  // pill row
  const pills = [
    ["HubSpot", GRAY_BG, GRAY_TX], ["Chargebee", GRAY_BG, GRAY_TX], ["Intercom", GRAY_BG, GRAY_TX],
    ["Claude Projects", LBLUE_BG, LBLUE_TX], ["MCP / Cursor", BLUE_BG, BLUE_TX], ["PostgreSQL warehouse", BLUE_BG, BLUE_TX],
  ];
  let px = MX;
  const py = y0 + 3 * (h + gap) + 0.12;
  pills.forEach((p) => {
    const w = 0.34 + p[0].length * 0.095;
    s.addShape(pptx.ShapeType.roundRect, { x: px, y: py, w, h: 0.34, rectRadius: 0.17, fill: { color: p[1] }, line: { type: "none" } });
    s.addText(p[0], { x: px, y: py, w, h: 0.34, fontFace: FONT, fontSize: 10.5, color: p[2], align: "center", valign: "middle" });
    px += w + 0.16;
  });
  footer(s, 4);
}

// ======================= SLIDE 5 — ROI =======================
{
  const s = newSlide();
  header(s, "ROI", "Where we see the return",
    "We're not running formal ROI studies. But the signal is clear across four areas where time savings and revenue impact are measurable.");
  const steps = [
    ["$", BLUE_NUM, BLUE_NUMTX, "Ad proposal generator → direct upsell", "AI-generated multi-option proposals create optionality reps wouldn't build manually. One $4k/week buyer moved to $6k after seeing a structured proposal. The tool generates options; the rep closes the upgrade."],
    ["⏱", BLUE_NUM, BLUE_NUMTX, "Prospecting + HubSpot entry — hours → minutes", "AI handles research lookup and CRM data structuring. Time saved goes directly back into selling activity."],
    ["⏱", LBLUE_NUM, LBLUE_NUMTX, "Knowledge base lookup — search → instant", "No more digging through Confluence for pricing or process docs. AI puts the answer at the rep's fingertips in the moment they need it."],
    ["◬", LBLUE_NUM, LBLUE_NUMTX, "Churn / at-risk report — quarterly → weekly", "A multi-hour analyst task now runs weekly. Flagged two churning customers in time to try — didn't win them back, but we had a shot we wouldn't have had. The advantage is the window."],
  ];
  const y0 = 2.42, h = 0.86, gap = 0.13;
  steps.forEach((st, i) => stepRow(s, MX, y0 + i * (h + gap), CW, h, st[0], st[1], st[2], st[3], st[4]));
  const cy = y0 + 4 * (h + gap) + 0.06;
  s.addShape(pptx.ShapeType.roundRect, { x: MX, y: cy, w: CW, h: 0.78, rectRadius: 0.08, fill: { color: "F2F6FA" }, line: { type: "none" } });
  s.addText(
    [
      { text: "HOW WE FRAME ROI INTERNALLY   ", options: { bold: true, fontSize: 9.5, color: BLUE, charSpacing: 1 } },
      { text: "Did this give a rep more time to sell, more confidence in a conversation, or more visibility into risk? Each of these does at least one.", options: { italic: true, fontSize: 12, color: INK } },
    ],
    { x: MX + 0.3, y: cy, w: CW - 0.6, h: 0.78, fontFace: FONT, align: "left", valign: "middle", lineSpacingMultiple: 1.1 }
  );
  footer(s, 5);
}

// ======================= SLIDE 6 — The honest part =======================
{
  const s = newSlide();
  header(s, "The honest part", "What hasn't worked — and the corrections we made",
    "The experimental phase was necessary. But it surfaced some real patterns we had to actively redirect.");
  const cards = [
    { bg: CORAL_BG, bd: CORAL_BORDER, tx: CORAL_TX, t: "Inconsistent delivery", b: "Great tools being built, but output quality and format varied across the team. Branding and consistency are still a work in progress." },
    { bg: CORAL_BG, bd: CORAL_BORDER, tx: CORAL_TX, t: "Drifting from the target", b: "The team sometimes dove deep into dashboards and reporting — useful, but not what reps needed to hit their numbers. Easy to lose hours on interesting problems that don't move the needle." },
    { bg: BLUE_BG,  bd: "AED1EF",     tx: BLUE_TX,  t: "The correction", b: "Pulled back as a group. Re-anchored around: does this help us close deals, retain customers, or reduce cost? If not, deprioritize — even if it's a great project." },
    { bg: BLUE_BG,  bd: "AED1EF",     tx: BLUE_TX,  t: "The principle", b: "Experiment freely, but AI adoption has to be tethered to the commercial mission. Tools for reps, not just reports for leadership." },
  ];
  const gx = 0.45, gy = 0.4;
  const cw = (CW - gx) / 2, ch = 1.95;
  const y0 = 2.5;
  cards.forEach((c, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = MX + col * (cw + gx);
    const y = y0 + row * (ch + gy);
    s.addShape(pptx.ShapeType.roundRect, { x, y, w: cw, h: ch, rectRadius: 0.1, fill: { color: c.bg }, line: { color: c.bd, width: 1 } });
    s.addText(c.t, { x: x + 0.35, y: y + 0.28, w: cw - 0.7, h: 0.4, fontFace: FONT, fontSize: 14.5, bold: true, color: c.tx, align: "left", valign: "top" });
    s.addText(c.b, { x: x + 0.35, y: y + 0.78, w: cw - 0.7, h: ch - 1.05, fontFace: FONT, fontSize: 12.5, color: c.tx, align: "left", valign: "top", lineSpacingMultiple: 1.22 });
  });
  footer(s, 6);
}

// ======================= SLIDE 7 — Today =======================
{
  const s = newSlide();
  header(s, "Today", "What's running in production",
    "These aren't experiments anymore. They're part of how we operate.");
  const steps = [
    ["✓", BLUE_NUM, BLUE_NUMTX, "Marketplace churn / at-risk report", "Automated, pulling from the warehouse via MCP. Was a manual quarterly task — now runs weekly."],
    ["✓", BLUE_NUM, BLUE_NUMTX, "Commissions automation", "Built in Cursor. Replaces a slow, error-prone manual process across the sales team."],
    ["✓", BLUE_NUM, BLUE_NUMTX, "Agent-based AI ops structure", "Four domain agents — Sales Ops, Support Ops, Revenue/Exec, Industry Intel — owning recurring reports and automated workflows."],
    ["→", LBLUE_NUM, LBLUE_NUMTX, "What's next", "Closing consistency gaps, expanding automation to more manual work, and keeping focus on rep-facing productivity tools."],
  ];
  const y0 = 2.5, h = 1.05, gap = 0.18;
  steps.forEach((st, i) => stepRow(s, MX, y0 + i * (h + gap), CW, h, st[0], st[1], st[2], st[3], st[4]));
  footer(s, 7);
}

// ======================= SLIDE 8 — Close =======================
{
  const s = newSlide();
  s.background = { color: BLUE };
  // subtle darker panel
  s.addImage({ path: LOGO, x: MX, y: 0.7, w: 2.1, h: 0.52 });
  s.addText("THE TAKEAWAY FOR YOUR TEAMS", { x: MX, y: 2.05, w: CW, h: 0.4, fontFace: FONT, fontSize: 13, bold: true, charSpacing: 2.5, color: "BFE0F6", align: "left", valign: "middle" });
  s.addText("You don't need a perfect plan to start.", { x: MX, y: 2.55, w: CW, h: 0.7, fontFace: FONT, fontSize: 30, bold: true, color: "FFFFFF", align: "left", valign: "top" });
  s.addText(
    "You need access, a feedback loop, and someone willing to pull the group back when the experiments drift from the mission.",
    { x: MX, y: 3.4, w: 10.8, h: 1.0, fontFace: FONT, fontSize: 16, color: "EAF4FC", align: "left", valign: "top", lineSpacingMultiple: 1.3 }
  );
  s.addShape(pptx.ShapeType.line, { x: MX, y: 4.7, w: 3.0, h: 0, line: { color: "6FB6E6", width: 1.5 } });
  s.addText(
    [
      { text: "The tools are real. The leverage is real.\n", options: { color: "FFFFFF", bold: true } },
      { text: "The discipline is what makes it compound.", options: { color: "BFE0F6" } },
    ],
    { x: MX, y: 4.95, w: CW, h: 1.0, fontFace: FONT, fontSize: 18, align: "left", valign: "top", lineSpacingMultiple: 1.25 }
  );
  s.addText("HiBid Commercial Org  ·  " + DATE, { x: MX, y: H - 0.5, w: CW, h: 0.3, fontFace: FONT, fontSize: 9.5, color: "9FCBEC", align: "left", valign: "middle" });
}

const OUT = path.resolve(__dirname, "HiBid_AI_Adoption_Journey.pptx");
await pptx.writeFile({ fileName: OUT });
console.log("WROTE", OUT);
