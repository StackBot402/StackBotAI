/**
 * Payments Specialist Volume Growth Monthly Incentive
 *
 * DJ Anderson earns a MoM bonus on Global Payments processing volume
 * growth excluding the HiBid MID, per tier schedule in
 * config/payments-specialist-incentive.json.
 *
 * Historical pay ledger: output/incentive/incentive-ledger.csv
 * (upserted by yearMonth each run — source of truth for amounts due)
 *
 * Usage:
 *   node payments-specialist-incentive.js              # latest month
 *   node payments-specialist-incentive.js 2026-07
 *   node payments-specialist-incentive.js --backfill   # all months with MoM pairs
 */

const fs = require("fs");
const path = require("path");
const { ROOT, PROJECTS } = require("./lib/paths");
const { ensureDir, snapshotProject } = require("./lib/archive");

const LEDGER_HEADER = [
  "yearMonth",
  "previousYearMonth",
  "specialistName",
  "specialistEmail",
  "previousVolumeExHiBid",
  "currentVolumeExHiBid",
  "momGrowth",
  "momGrowthPct",
  "tierLabel",
  "bonusDue",
  "status",
  "hrNotifiedAt",
  "paidAt",
  "calculatedAt",
  "notes",
];

function parseCsv(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length);
  if (!lines.length) return [];
  const header = lines[0].split(",").map((h) => h.trim());
  const rows = [];
  for (const line of lines.slice(1)) {
    const cols = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
        continue;
      }
      if (ch === '"') {
        inQuotes = !inQuotes;
        continue;
      }
      if (ch === "," && !inQuotes) {
        cols.push(cur);
        cur = "";
        continue;
      }
      cur += ch;
    }
    cols.push(cur);
    const obj = {};
    for (let i = 0; i < header.length; i++) obj[header[i]] = (cols[i] ?? "").trim();
    rows.push(obj);
  }
  return rows;
}

function csvEscape(value) {
  const s = value == null ? "" : String(value);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toNum(v) {
  const n = Number(String(v ?? "").trim());
  return Number.isFinite(n) ? n : null;
}

function prevMonthKey(ym) {
  const [yy, mm] = String(ym).split("-").map(Number);
  const d = new Date(Date.UTC(yy, mm - 1, 1));
  d.setUTCMonth(d.getUTCMonth() - 1);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function titleFromYearMonth(ym) {
  const [yy, mm] = String(ym).split("-");
  const date = new Date(Date.UTC(Number(yy), Number(mm) - 1, 1));
  return date.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

function fmtMoney(n) {
  if (n == null || !Number.isFinite(n)) return "—";
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

function fmtSignedMoney(n) {
  if (n == null || !Number.isFinite(n)) return "—";
  const abs = fmtMoney(Math.abs(n));
  if (n > 0) return `+${abs}`;
  if (n < 0) return `-${abs}`;
  return abs;
}

function loadConfig() {
  const configPath = path.join(ROOT, "config", "payments-specialist-incentive.json");
  return JSON.parse(fs.readFileSync(configPath, "utf8"));
}

function resolveBonus(growth, tiers) {
  if (growth == null || !Number.isFinite(growth) || growth < 1_000_000) {
    return {
      bonus: 0,
      tierLabel: growth != null && growth > 0 ? "Below $1M growth" : "No MoM volume growth",
      tier: null,
    };
  }
  for (const tier of tiers) {
    const aboveMin = growth >= tier.minGrowth;
    const belowMax = tier.maxGrowthExclusive == null || growth < tier.maxGrowthExclusive;
    if (aboveMin && belowMax) {
      return { bonus: tier.bonus, tierLabel: tier.label, tier };
    }
  }
  return { bonus: 0, tierLabel: "Unmatched", tier: null };
}

function loadVolumeByMonth() {
  const volPath = path.join(PROJECTS.volume, "volume-monthly-totals-ex-hibid-mid.csv");
  const adoptionPath = path.join(PROJECTS.adoption, "adoption-monthly.csv");
  const byMonth = new Map();

  if (fs.existsSync(volPath)) {
    for (const r of parseCsv(volPath)) {
      const v = toNum(r.totalVolumeWithoutHiBidMid);
      if (v != null) byMonth.set(r.yearMonth, { volumeExHiBid: v, source: r.source || "volume-ex-hibid" });
    }
  }
  if (fs.existsSync(adoptionPath)) {
    for (const r of parseCsv(adoptionPath)) {
      const v = toNum(r.volumeWithoutHiBidMid);
      if (v != null) {
        byMonth.set(r.yearMonth, {
          volumeExHiBid: v,
          hibidMidVolume: toNum(r.hibidMidVolume),
          totalVolume: toNum(r.volume),
          source: "adoption-monthly",
        });
      }
    }
  }
  return byMonth;
}

function ledgerPath() {
  return path.join(PROJECTS.incentive, "incentive-ledger.csv");
}

function readLedger() {
  const p = ledgerPath();
  if (!fs.existsSync(p)) return [];
  return parseCsv(p);
}

function writeLedger(rows) {
  const sorted = [...rows].sort((a, b) => String(a.yearMonth).localeCompare(String(b.yearMonth)));
  const lines = [LEDGER_HEADER.join(",")];
  for (const r of sorted) {
    lines.push(LEDGER_HEADER.map((k) => csvEscape(r[k] ?? "")).join(","));
  }
  fs.writeFileSync(ledgerPath(), lines.join("\n") + "\n");
  return sorted;
}

/**
 * Upsert a month into the ledger. Preserves hrNotifiedAt / paidAt / status=paid
 * if already recorded, unless bonusDue changes (then reset to calculated + note).
 */
function upsertLedgerRow(existingRows, calc) {
  const prev = existingRows.find((r) => r.yearMonth === calc.yearMonth);
  const bonusDue = calc.bonus;
  let status = "calculated";
  let hrNotifiedAt = "";
  let paidAt = "";
  let notes = "";

  if (prev) {
    hrNotifiedAt = prev.hrNotifiedAt || "";
    paidAt = prev.paidAt || "";
    notes = prev.notes || "";
    const prevBonus = toNum(prev.bonusDue);
    if (prev.status === "paid" && prevBonus === bonusDue) {
      status = "paid";
    } else if (prev.status === "hr_notified" && prevBonus === bonusDue) {
      status = "hr_notified";
    } else if (prevBonus != null && prevBonus !== bonusDue) {
      status = "calculated";
      hrNotifiedAt = "";
      paidAt = "";
      notes = `Bonus recalculated from ${prevBonus} to ${bonusDue} on ${calc.generatedAt.slice(0, 10)}`;
    } else {
      status = prev.status || "calculated";
    }
  }

  const row = {
    yearMonth: calc.yearMonth,
    previousYearMonth: calc.previousYearMonth,
    specialistName: calc.specialist.name,
    specialistEmail: calc.specialist.email,
    previousVolumeExHiBid: calc.previousVolumeExHiBid,
    currentVolumeExHiBid: calc.currentVolumeExHiBid,
    momGrowth: calc.momGrowth,
    momGrowthPct: calc.momGrowthPct == null ? "" : Number(calc.momGrowthPct.toFixed(6)),
    tierLabel: calc.tierLabel,
    bonusDue,
    status,
    hrNotifiedAt,
    paidAt,
    calculatedAt: calc.generatedAt,
    notes,
  };

  const others = existingRows.filter((r) => r.yearMonth !== calc.yearMonth);
  return writeLedger([...others, row]);
}

function computeMonth(config, byMonth, ym) {
  const prevYm = prevMonthKey(ym);
  const curr = byMonth.get(ym);
  const prev = byMonth.get(prevYm);
  if (!curr || !prev) return null;

  const currVol = curr.volumeExHiBid;
  const prevVol = prev.volumeExHiBid;
  // Require real Combined-style volumes on both sides (skip zeros / missing splits)
  if (!(currVol > 0) || !(prevVol > 0)) return null;

  const growth = currVol - prevVol;
  const bonusResult = resolveBonus(growth, config.tiers);

  return {
    generatedAt: new Date().toISOString(),
    yearMonth: ym,
    previousYearMonth: prevYm,
    specialist: config.specialist,
    metric: "MoM processing volume growth excluding HiBid MID",
    previousVolumeExHiBid: prevVol,
    currentVolumeExHiBid: currVol,
    momGrowth: growth,
    momGrowthPct: prevVol !== 0 ? growth / prevVol : null,
    tierLabel: bonusResult.tierLabel,
    bonus: bonusResult.bonus,
    sourceCurrent: curr.source,
    sourcePrevious: prev.source,
    tiers: config.tiers,
  };
}

function buildSpecialistSlack({ config, ym, prevYm, currVol, prevVol, growth, bonusResult }) {
  const { specialist, email, specialistSlack } = config;
  const monthTitle = titleFromYearMonth(ym);
  const prevTitle = titleFromYearMonth(prevYm);
  const firstName = specialist.name.split(" ")[0];
  const bonus = bonusResult.bonus;
  const earned = bonus > 0;
  const grewButBelowTier = !earned && growth != null && growth > 0;
  const slackUserId = (specialistSlack && specialistSlack.slackUserId) || "(set specialistSlack.slackUserId)";

  const bodyLines = [];
  bodyLines.push(`Hi ${firstName},`);
  bodyLines.push("");

  if (bonus >= 1000) {
    bodyLines.push(
      `Huge congrats on **${monthTitle}** - you hit the top tier. Your MoM volume growth (ex-HiBid MID) landed in **${bonusResult.tierLabel}**, which means a **${fmtMoney(bonus)}** incentive. That is a big deal, and it reflects a lot of real merchant work showing up in the numbers.`
    );
    bodyLines.push("");
    bodyLines.push("Kenzie has been notified for payroll so this can get processed. Really well done.");
  } else if (bonus >= 500) {
    bodyLines.push(
      `Great job on **${monthTitle}**. MoM volume growth (ex-HiBid MID) came in at the **${bonusResult.tierLabel}** tier - that earns you a **${fmtMoney(bonus)}** incentive. Strong month, and it is good to see the growth show up clearly.`
    );
    bodyLines.push("");
    bodyLines.push("Kenzie has been notified for payroll. Proud of the progress here.");
  } else if (earned) {
    bodyLines.push(
      `Nice work on **${monthTitle}**. MoM volume growth (ex-HiBid MID) cleared the **${bonusResult.tierLabel}** tier, so you earned a **${fmtMoney(bonus)}** incentive. Every qualifying month counts - thank you for keeping after the merchants.`
    );
    bodyLines.push("");
    bodyLines.push("Kenzie has been notified for payroll.");
  } else if (grewButBelowTier) {
    bodyLines.push(
      `Quick note on your **${monthTitle}** Volume Growth incentive. Processing volume (ex-HiBid MID) was **up** month over month, which is the right direction - it just landed short of the **$1M** MoM growth needed for the first bonus tier.`
    );
    bodyLines.push("");
    bodyLines.push(
      "So there is no payout this month, but this is still a constructive month on the board. If it is helpful, I am happy to walk through where the growth came from and what might push the next month over the line."
    );
  } else {
    bodyLines.push(
      `Wanted to share your **${monthTitle}** Volume Growth incentive update personally, rather than just drop a cold spreadsheet on you.`
    );
    bodyLines.push("");
    bodyLines.push(
      `Overall Global Payments volume (ex-HiBid MID) was down versus ${prevTitle}, so there is **no incentive payout** for this month under the plan. That can happen - a soft marketplace month, a few large accounts moving around, or both - and it is not a reflection of you not working the book.`
    );
    bodyLines.push("");
    bodyLines.push(
      "If you want, we can look at the merchant movers together and talk about where to focus next. Happy to dig in whenever it is useful."
    );
  }

  bodyLines.push("");
  bodyLines.push("**The numbers**");
  bodyLines.push(`- ${prevTitle} volume (ex-HiBid MID): **${fmtMoney(prevVol)}**`);
  bodyLines.push(`- ${monthTitle} volume (ex-HiBid MID): **${fmtMoney(currVol)}**`);
  bodyLines.push(`- MoM growth: **${fmtSignedMoney(growth)}**`);
  bodyLines.push(`- Tier: **${bonusResult.tierLabel}**`);
  bodyLines.push(`- Incentive: **${fmtMoney(bonus)}**`);
  bodyLines.push("");
  bodyLines.push("Reminder - this is MoM growth in processing volume excluding the HiBid MID.");
  bodyLines.push("");
  bodyLines.push("**Tier schedule**");
  bodyLines.push("| MoM growth | Incentive |");
  bodyLines.push("|---|---|");
  for (const t of config.tiers) {
    bodyLines.push(`| ${t.label} | ${fmtMoney(t.bonus)} |`);
  }
  bodyLines.push("");
  if (earned) {
    bodyLines.push("Keep going - this momentum matters.");
  } else {
    bodyLines.push("Onward to next month - I am in your corner.");
  }
  bodyLines.push("");
  bodyLines.push(email.fromName || "Nate");

  return [
    `Slack DM to: ${specialist.name} (${slackUserId})`,
    "",
    bodyLines.join("\n"),
    "",
  ].join("\n");
}

function buildPayrollSlack({ config, ym, prevYm, currVol, prevVol, growth, bonusResult }) {
  const { specialist, email, payrollSlack } = config;
  const monthTitle = titleFromYearMonth(ym);
  const greetAs = (payrollSlack && payrollSlack.greetAs) || "Kenzie";
  const recipients = (payrollSlack && payrollSlack.recipients) || [];

  const lines = [];
  lines.push(`Hi ${greetAs},`);
  lines.push("");
  lines.push(
    `Please process the following **monthly incentive** for payroll (Volume Growth Monthly Incentive plan).`
  );
  lines.push("");
  lines.push(`- Employee: **${specialist.name}** (${specialist.title})`);
  lines.push(`- Email: ${specialist.email}`);
  lines.push(`- Period: **${monthTitle}**`);
  lines.push(`- Amount due: **${fmtMoney(bonusResult.bonus)}**`);
  lines.push(`- Tier: ${bonusResult.tierLabel}`);
  lines.push("");
  lines.push("**Calculation basis**");
  lines.push("- Metric: MoM Global Payments processing volume growth, **excluding HiBid MID**");
  lines.push(`- ${titleFromYearMonth(prevYm)} volume (ex-HiBid): ${fmtMoney(prevVol)}`);
  lines.push(`- ${monthTitle} volume (ex-HiBid): ${fmtMoney(currVol)}`);
  lines.push(`- MoM growth: ${fmtSignedMoney(growth)}`);
  lines.push("");
  if (bonusResult.bonus === 0) {
    lines.push(
      "Amount is **$0** this month (no qualifying MoM growth). Sending for the record / audit trail."
    );
    lines.push("");
  }
  lines.push("Please confirm when entered for pay.");
  lines.push("");
  lines.push(`Thanks,`);
  lines.push(email.fromName || "Nate");

  const toNames = recipients.map((r) => r.name).join(", ") || "(set payrollSlack.recipients)";
  return [
    `Slack to: ${toNames}`,
    `Format: multi-person DM (or post with @mentions)`,
    "",
    lines.join("\n"),
    "",
  ].join("\n");
}

function writeMonthArtifacts(config, calc) {
  const ym = calc.yearMonth;
  const bonusResult = { bonus: calc.bonus, tierLabel: calc.tierLabel };

  const specialistSlack = buildSpecialistSlack({
    config,
    ym,
    prevYm: calc.previousYearMonth,
    currVol: calc.currentVolumeExHiBid,
    prevVol: calc.previousVolumeExHiBid,
    growth: calc.momGrowth,
    bonusResult,
  });
  const payrollSlack = buildPayrollSlack({
    config,
    ym,
    prevYm: calc.previousYearMonth,
    currVol: calc.currentVolumeExHiBid,
    prevVol: calc.previousVolumeExHiBid,
    growth: calc.momGrowth,
    bonusResult,
  });

  const calcName = `${ym}-calculation.json`;
  const specialistName = `${ym}-slack-specialist.md`;
  const payrollName = `${ym}-slack-payroll.md`;
  const legacySpecialistName = `${ym}-email-specialist.md`;
  const legacyEmailName = `${ym}-email.md`;
  const legacyHrName = `${ym}-email-hr.md`;

  fs.writeFileSync(path.join(PROJECTS.incentive, calcName), JSON.stringify(calc, null, 2) + "\n");
  fs.writeFileSync(path.join(PROJECTS.incentive, specialistName), specialistSlack);
  fs.writeFileSync(path.join(PROJECTS.incentive, payrollName), payrollSlack);
  fs.writeFileSync(path.join(PROJECTS.incentive, legacySpecialistName), specialistSlack);
  fs.writeFileSync(path.join(PROJECTS.incentive, legacyEmailName), specialistSlack);
  fs.writeFileSync(path.join(PROJECTS.incentive, legacyHrName), payrollSlack);

  return {
    calcName,
    specialistName,
    payrollName,
    legacySpecialistName,
    legacyEmailName,
    legacyHrName,
    specialistSlack,
    payrollSlack,
  };
}

function main() {
  const args = process.argv.slice(2);
  const backfill = args.includes("--backfill");
  const argYm = args.find((a) => !a.startsWith("--")) || null;

  const config = loadConfig();
  const byMonth = loadVolumeByMonth();
  const months = [...byMonth.keys()].sort();
  if (!months.length) {
    console.error("No ex–HiBid volume months found. Run rollup:volume / adoption first.");
    process.exit(1);
  }

  ensureDir(PROJECTS.incentive);

  const targetMonths = backfill
    ? months.filter((ym) => byMonth.has(prevMonthKey(ym)))
    : [argYm || months[months.length - 1]];

  let ledger = readLedger();
  let lastCalc = null;
  let lastArtifacts = null;

  for (const ym of targetMonths) {
    const calc = computeMonth(config, byMonth, ym);
    if (!calc) {
      console.warn(`Skipping ${ym}: missing prior month volume`);
      continue;
    }
    ledger = upsertLedgerRow(ledger, calc);
    const artifacts = writeMonthArtifacts(config, calc);
    lastCalc = calc;
    lastArtifacts = artifacts;
    console.log(
      `${ym}: growth ${fmtSignedMoney(calc.momGrowth)} → ${calc.tierLabel} → bonus ${fmtMoney(calc.bonus)}`
    );
  }

  if (!lastCalc || !lastArtifacts) {
    console.error("No months calculated.");
    process.exit(1);
  }

  const ym = lastCalc.yearMonth;
  fs.writeFileSync(
    path.join(PROJECTS.incentive, "LATEST-calculation.json"),
    JSON.stringify(lastCalc, null, 2) + "\n"
  );
  fs.writeFileSync(path.join(PROJECTS.incentive, "LATEST-slack-specialist.md"), lastArtifacts.specialistSlack);
  fs.writeFileSync(path.join(PROJECTS.incentive, "LATEST-email.md"), lastArtifacts.specialistSlack);
  fs.writeFileSync(path.join(PROJECTS.incentive, "LATEST-email-specialist.md"), lastArtifacts.specialistSlack);
  fs.writeFileSync(path.join(PROJECTS.incentive, "LATEST-slack-payroll.md"), lastArtifacts.payrollSlack);
  fs.writeFileSync(path.join(PROJECTS.incentive, "LATEST-email-hr.md"), lastArtifacts.payrollSlack);

  snapshotProject(
    "incentive",
    ym,
    [
      "incentive-ledger.csv",
      lastArtifacts.calcName,
      lastArtifacts.specialistName,
      lastArtifacts.payrollName,
      lastArtifacts.legacySpecialistName,
      lastArtifacts.legacyEmailName,
      lastArtifacts.legacyHrName,
      "LATEST-calculation.json",
      "LATEST-slack-specialist.md",
      "LATEST-email.md",
      "LATEST-email-specialist.md",
      "LATEST-slack-payroll.md",
      "LATEST-email-hr.md",
    ],
    { force: true }
  );

  const ytdBonus = ledger
    .filter((r) => String(r.yearMonth).startsWith(ym.slice(0, 4)))
    .reduce((s, r) => s + (toNum(r.bonusDue) || 0), 0);
  const lifetimeBonus = ledger.reduce((s, r) => s + (toNum(r.bonusDue) || 0), 0);

  console.log(`\nLedger: ${ledgerPath()} (${ledger.length} months)`);
  console.log(`YTD ${ym.slice(0, 4)} bonus due (sum): ${fmtMoney(ytdBonus)}`);
  console.log(`Lifetime bonus due (sum): ${fmtMoney(lifetimeBonus)}`);
  console.log(`\n----- Specialist Slack (DJ) -----\n`);
  console.log(lastArtifacts.specialistSlack);
  console.log(`----- Payroll Slack (Kenzie + Chris) -----\n`);
  console.log(lastArtifacts.payrollSlack);
}

main();
