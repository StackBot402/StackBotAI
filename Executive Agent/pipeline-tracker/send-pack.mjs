/**
 * Email / Slack the archived weekly pack.
 *
 * Default (schedule.send_mode = "attach"): SMTP the weekly HTML as an attachment,
 * with Excel and PowerPoint as OneDrive hyperlinks. Needs SMTP_* in gitignored .env.
 *
 * --links prints OneDrive URLs only (no send).
 * --attach-all attaches html + xlsx + pptx instead of HTML only.
 *
 * Usage:
 *   node send-pack.mjs --dir "weekly-sales-reports/20260816_Weekly Sales Report_33"
 *   node send-pack.mjs --dir ... --test
 *   node send-pack.mjs --dir ... --skip-slack
 *   node send-pack.mjs --dir ... --attach-all
 */
import fs from 'fs';
import net from 'net';
import path from 'path';
import tls from 'tls';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

function readEnvText(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.toString('utf16le').replace(/^\uFEFF/, '');
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const swapped = Buffer.alloc(buf.length - 2);
    for (let i = 2; i + 1 < buf.length; i += 2) {
      swapped[i - 2] = buf[i + 1];
      swapped[i - 1] = buf[i];
    }
    return swapped.toString('utf16le');
  }
  let text = buf.toString('utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text;
}

const parsedEnvKeys = [];

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const text = readEnvText(filePath);
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 0) continue;
    let key = line.slice(0, i).trim();
    if (key.startsWith('export ')) key = key.slice(7).trim();
    let val = line.slice(i + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && (process.env[key] == null || process.env[key] === '')) {
      process.env[key] = val;
      parsedEnvKeys.push(key);
    }
  }
  return true;
}

const ENV_CANDIDATES = [
  path.join(ROOT, '.env'),
  path.join(ROOT, '..', '..', 'Support Ops', 'purchase-concerns', '.env'),
  path.resolve(ROOT, '..', '..', 'Support Ops', 'purchase-concerns', '.env'),
];
const loadedEnvFiles = ENV_CANDIDATES.filter((p) => loadEnvFile(p));

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : null;
}

function mimeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.html') return 'text/html';
  if (ext === '.xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === '.pptx') return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  return 'application/octet-stream';
}

function listPackFiles(dir, { htmlOnly = false } = {}) {
  const names = fs.readdirSync(dir).filter((n) => (
    htmlOnly ? /\.html$/i.test(n) : /\.(html|xlsx|pptx)$/i.test(n)
  ));
  const order = { '.html': 0, '.xlsx': 1, '.pptx': 2 };
  names.sort((a, b) => (order[path.extname(a).toLowerCase()] ?? 9) - (order[path.extname(b).toLowerCase()] ?? 9));
  if (htmlOnly ? names.length !== 1 : names.length !== 3) {
    throw new Error(`Expected ${htmlOnly ? '1 HTML file' : '3 pack files'} in ${dir}, found: ${names.join(', ') || '(none)'}`);
  }
  return names.map((name) => {
    const filePath = path.join(dir, name);
    const buf = fs.readFileSync(filePath);
    return { name, filePath, buf, mimeType: mimeFor(filePath), length: buf.length };
  });
}

async function slackApi(token, method, body, { form = false } = {}) {
  const res = await fetch(`https://slack.com/api/${method}`, {
    method: 'POST',
    headers: form
      ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' }
      : { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: form ? new URLSearchParams(body).toString() : JSON.stringify(body),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`${method}: ${json.error || res.status}`);
  return json;
}

async function uploadSlackFile(token, file, channelId) {
  const ticket = await slackApi(token, 'files.getUploadURLExternal', {
    filename: file.name,
    length: String(file.length),
  }, { form: true });

  const put = await fetch(ticket.upload_url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file.buf,
  });
  if (!put.ok) {
    const text = await put.text();
    throw new Error(`upload ${file.name}: HTTP ${put.status} ${text.slice(0, 200)}`);
  }
  return { id: ticket.file_id, title: file.name };
}

async function sendSlack(files, { channelId, comment }) {
  const token = process.env.SLACK_BOT_TOKEN || process.env.SLACK_USER_TOKEN || process.env.SLACK_TOKEN;
  if (!token) {
    return { skipped: true, reason: 'no SLACK_BOT_TOKEN / SLACK_USER_TOKEN' };
  }
  let dest = channelId;
  if (channelId && channelId.startsWith('U')) {
    try {
      const opened = await slackApi(token, 'conversations.open', { users: channelId });
      dest = opened.channel?.id || channelId;
    } catch {
      dest = channelId;
    }
  }
  const uploaded = [];
  for (const file of files) {
    uploaded.push(await uploadSlackFile(token, file, dest));
  }
  const result = await slackApi(token, 'files.completeUploadExternal', {
    files: uploaded,
    channel_id: dest,
    initial_comment: comment,
  });
  return { skipped: false, files: result.files?.map((f) => f.id) || uploaded.map((f) => f.id) };
}

function rfc2047(subject) {
  return `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
}

function buildMime({ from, to, subject, body, htmlBody, files }) {
  const mixed = `pack_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const alt = `alt_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const lines = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${rfc2047(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${mixed}"`,
    '',
    `--${mixed}`,
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    '',
    `--${alt}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    body,
    '',
    `--${alt}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    htmlBody || `<pre>${body.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`,
    '',
    `--${alt}--`,
    '',
  ];
  for (const file of files) {
    lines.push(`--${mixed}`);
    lines.push(`Content-Type: ${file.mimeType}; name="${file.name}"`);
    lines.push('Content-Transfer-Encoding: base64');
    lines.push(`Content-Disposition: attachment; filename="${file.name}"`);
    lines.push('');
    lines.push(file.buf.toString('base64').replace(/(.{76})/g, '$1\n'));
    lines.push('');
  }
  lines.push(`--${mixed}--`);
  lines.push('');
  return lines.join('\r\n');
}

function smtpRead(socket) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const onData = (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/).filter(Boolean);
      if (lines.length && /^\d{3} /.test(lines[lines.length - 1])) {
        socket.off('data', onData);
        socket.off('error', onErr);
        resolve(buf);
      }
    };
    const onErr = (err) => reject(err);
    socket.on('data', onData);
    socket.once('error', onErr);
  });
}

function smtpCmd(socket, line) {
  socket.write(`${line}\r\n`);
}

async function smtpExpect(socket, ok) {
  const resp = await smtpRead(socket);
  const code = resp.slice(0, 3);
  if (!ok.includes(code)) {
    throw new Error(`smtp ${code}: ${resp.split(/\r?\n/)[0]}`);
  }
  return resp;
}

async function sendSmtp(files, { from, to, subject, body, htmlBody }) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = String(process.env.SMTP_PASSWORD || '').replace(/\s+/g, '');
  if (!host || !user || !pass) {
    return { skipped: true, reason: 'no GMAIL_ACCESS_TOKEN and no SMTP_*' };
  }
  const sender = from || user;
  const mime = buildMime({ from: sender, to, subject, body, htmlBody, files });

  const connect = (useTls, sock) => new Promise((resolve, reject) => {
    const opts = sock
      ? { socket: sock, servername: host }
      : { host, port, servername: host };
    const s = useTls
      ? tls.connect(opts, () => resolve(s))
      : net.connect({ host, port }, () => resolve(s));
    s.once('error', reject);
  });

  let socket = port === 465 ? await connect(true) : await connect(false);
  await smtpExpect(socket, ['220']);
  smtpCmd(socket, 'EHLO pipeline-tracker');
  await smtpExpect(socket, ['250']);
  if (port !== 465) {
    smtpCmd(socket, 'STARTTLS');
    await smtpExpect(socket, ['220']);
    socket = await connect(true, socket);
    smtpCmd(socket, 'EHLO pipeline-tracker');
    await smtpExpect(socket, ['250']);
  }
  smtpCmd(socket, 'AUTH LOGIN');
  await smtpExpect(socket, ['334']);
  smtpCmd(socket, Buffer.from(user, 'utf8').toString('base64'));
  await smtpExpect(socket, ['334']);
  smtpCmd(socket, Buffer.from(pass, 'utf8').toString('base64'));
  await smtpExpect(socket, ['235']);
  smtpCmd(socket, `MAIL FROM:<${sender}>`);
  await smtpExpect(socket, ['250']);
  smtpCmd(socket, `RCPT TO:<${to}>`);
  await smtpExpect(socket, ['250']);
  smtpCmd(socket, 'DATA');
  await smtpExpect(socket, ['354']);
  const payload = mime.replace(/^\./gm, '..');
  socket.write(payload.endsWith('\r\n') ? payload : `${payload}\r\n`);
  smtpCmd(socket, '.');
  await smtpExpect(socket, ['250']);
  smtpCmd(socket, 'QUIT');
  socket.end();
  return { skipped: false, via: 'smtp' };
}

async function sendGmailApi(files, { from, to, subject, body, htmlBody }) {
  const token = process.env.GMAIL_ACCESS_TOKEN;
  if (!token) {
    return { skipped: true, reason: 'no GMAIL_ACCESS_TOKEN' };
  }
  const raw = Buffer.from(buildMime({ from, to, subject, body, htmlBody, files }))
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });
  const json = await res.json();
  if (!res.ok || json.error) {
    throw new Error(`gmail send: ${json.error?.message || res.status}`);
  }
  return { skipped: false, via: 'gmail-api', id: json.id };
}

async function sendGmail(files, opts) {
  const api = await sendGmailApi(files, opts);
  if (!api.skipped) return api;
  return sendSmtp(files, opts);
}

function onedriveWebUrl(localPath, schedule) {
  const localRoot = schedule.onedrive_local_root;
  const webRoot = String(schedule.onedrive_web_root || '').replace(/\/$/, '');
  if (!localRoot || !webRoot) return null;
  const rel = path.relative(localRoot, localPath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return `${webRoot}/${rel.split(path.sep).map(encodeURIComponent).join('/')}`;
}

const METRIC_LABELS = {
  customers: 'Customers',
  software: 'Software',
  gmv: 'GMV',
  payments: 'Payments',
  ads: 'Ads',
};

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pct(n) {
  if (n == null || Number.isNaN(n)) return '';
  return `${Math.round(n * 100)}%`;
}

function fmtMetricVal(row, key) {
  const n = row[key];
  if (n == null || Number.isNaN(n)) return '';
  if (row.unit === 'count') return Math.round(n).toLocaleString('en-US');
  return `$${Number(n).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}k`;
}

function md(iso) {
  if (!iso) return '';
  const parts = iso.split('-');
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

function openInBrowserUrl(url) {
  if (!url) return null;
  return url.includes('?') ? `${url}&web=1` : `${url}?web=1`;
}

function loadSnapshot() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'q3-2026.json'), 'utf8'));
}

function metricLines(snap) {
  const ids = ['customers', 'software', 'gmv', 'payments', 'ads'];
  const rows = (snap.summary?.rows || []).filter((r) => ids.includes(r.id));
  const lines = rows.map((r) => {
    const label = METRIC_LABELS[r.id] || r.label;
    const qtd = fmtMetricVal(r, 'qtd');
    const target = fmtMetricVal(r, 'target');
    const implied = fmtMetricVal(r, 'implied');
    const forecast = pct(r.forecastPct);
    const status = r.status || '';
    return `• ${label} ${qtd} / ${target}  ${status}  — implied ${implied} (${forecast} of Q3)`;
  });
  const support = loadEltOverrides();
  if (support.supportAnswerPct) lines.push(`• Support Answer % ${support.supportAnswerPct}`);
  if (support.customerSentiment) lines.push(`• Customer Sentiment ${support.customerSentiment}`);
  return lines;
}

function loadEltOverrides() {
  const p = path.join(ROOT, 'data', 'elt-overrides.json');
  if (!fs.existsSync(p)) return {};
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')) || {};
  } catch {
    return {};
  }
}

function weekLine(snap) {
  const s = snap.summary || {};
  const w = s.weekNum != null ? `W${s.weekNum}` : '';
  const dates = s.weekStart && s.weekEnd ? `${md(s.weekStart)}–${md(s.weekEnd)}` : '';
  return [w, dates].filter(Boolean).join(' ');
}

function fileByExt(links, ext) {
  return (links?.files || []).find((f) => f.name.toLowerCase().endsWith(ext));
}

function buildBodies(folderName, test, links, snap, opts = {}) {
  const prefix = test ? 'TEST —\n\n' : '';
  const greeting = String(opts.greeting || '').trim();
  const includeLinks = opts.includeLinks !== false;
  const lines = metricLines(snap);
  const week = weekLine(snap);
  const xlsxUrl = includeLinks ? openInBrowserUrl(fileByExt(links, '.xlsx')?.url) : null;
  const pptxUrl = includeLinks ? openInBrowserUrl(fileByExt(links, '.pptx')?.url) : null;
  const greetingText = greeting ? `${greeting}\n\n\n` : '';
  const htmlGreeting = greeting ? `<p style="margin:0 0 28px 0;">${esc(greeting)}</p>\n` : '';

  const text = `${prefix}${greetingText}${folderName}
${week}

${lines.join('\n')}

HTML report is attached.
${xlsxUrl ? `Excel: ${xlsxUrl}\n` : ''}${pptxUrl ? `PowerPoint: ${pptxUrl}` : ''}`.trim();

  const htmlLines = lines.map((line) => `<div style="margin:0 0 6px 0;">${esc(line)}</div>`).join('\r\n');
  const htmlLinks = [
    xlsxUrl ? `<a href="${esc(xlsxUrl)}">Excel</a>` : null,
    pptxUrl ? `<a href="${esc(pptxUrl)}">PowerPoint</a>` : null,
  ].filter(Boolean);

  const html = `<!DOCTYPE html>
<html><body style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#1a202c;">
${test ? '<p>TEST —</p>' : ''}
${htmlGreeting}<p><b>${esc(folderName)}</b><br>${esc(week)}</p>
<div style="margin:12px 0;">${htmlLines}</div>
<p>HTML report is attached.</p>
${htmlLinks.length ? `<p>Open ${htmlLinks.join(' or ')}.</p>` : ''}
</body></html>`;

  const slackLinks = [
    xlsxUrl ? `<${xlsxUrl}|Excel>` : null,
    pptxUrl ? `<${pptxUrl}|PowerPoint>` : null,
  ].filter(Boolean);
  const slack = `${prefix}${greetingText}*${folderName}*
${week}

${lines.join('\n')}

HTML report is attached.
${slackLinks.length ? `Open ${slackLinks.join(' or ')}.` : ''}`.trim();

  return { text, html, slack };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (process.argv.includes('--debug-env')) {
    console.log(JSON.stringify({
      loaded: loadedEnvFiles.map((p) => path.relative(ROOT, p)),
      bytes: loadedEnvFiles.map((p) => fs.statSync(p).size),
      parsedKeys: parsedEnvKeys,
      slackToken: Boolean(process.env.SLACK_BOT_TOKEN || process.env.SLACK_USER_TOKEN),
      smtpHost: Boolean(process.env.SMTP_HOST),
      smtpUser: Boolean(process.env.SMTP_USER),
      smtpPass: Boolean(process.env.SMTP_PASSWORD),
      gmailToken: Boolean(process.env.GMAIL_ACCESS_TOKEN),
    }, null, 2));
    process.exit(0);
  }

  const rel = argValue('--dir');
  if (!rel) {
    console.error('Usage: node send-pack.mjs --dir <archive-folder>');
    process.exit(2);
  }
  const dir = path.isAbsolute(rel) ? rel : path.join(ROOT, rel);
  const schedule = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'schedule.json'), 'utf8'));
  const packFiles = listPackFiles(dir);
  const htmlOnly = !process.argv.includes('--attach-all');
  const files = htmlOnly ? packFiles.filter((f) => /\.html$/i.test(f.name)) : packFiles;
  const folderName = path.basename(dir);
  const test = process.argv.includes('--test');
  const linksOnly = process.argv.includes('--links')
    || (!process.argv.includes('--attach') && schedule.send_mode === 'links');
  const folderUrl = onedriveWebUrl(dir, schedule);
  const fileLinks = packFiles.map((f) => ({
    name: f.name,
    bytes: f.length,
    url: onedriveWebUrl(f.filePath, schedule),
  }));
  const links = { folderUrl, files: fileLinks };
  const snap = loadSnapshot();
  const bodies = buildBodies(folderName, test, links, snap, {
    greeting: argValue('--greeting'),
    includeLinks: !process.argv.includes('--no-links'),
  });
  const subject = `${test ? 'TEST — ' : ''}${folderName}`;
  const body = bodies.text;
  const to = argValue('--to') || schedule.email_to;
  const out = {
    dir,
    mode: linksOnly ? 'links' : 'attach',
    folderUrl,
    files: fileLinks,
    attached: files.map((f) => f.name),
    env: {
      loaded: loadedEnvFiles.map((p) => path.relative(ROOT, p)),
      slackToken: Boolean(process.env.SLACK_BOT_TOKEN || process.env.SLACK_USER_TOKEN),
      smtpHost: Boolean(process.env.SMTP_HOST),
      smtpUser: Boolean(process.env.SMTP_USER),
      smtpPass: Boolean(process.env.SMTP_PASSWORD),
      gmailToken: Boolean(process.env.GMAIL_ACCESS_TOKEN),
    },
    slack: null,
    gmail: null,
    to,
    body,
    htmlBody: bodies.html,
    subject,
  };

  if (linksOnly) {
    out.slack = { skipped: true, reason: 'send_mode=links; use Slack MCP with folderUrl' };
    out.gmail = { skipped: true, reason: 'send_mode=links; use Gmail MCP with folderUrl' };
    console.log(JSON.stringify(out, null, 2));
    process.exit(folderUrl ? 0 : 1);
  }

  if (!process.argv.includes('--skip-slack')) {
    try {
      out.slack = await sendSlack(files, {
        channelId: schedule.slack_dm_user_id,
        comment: bodies.slack,
      });
    } catch (err) {
      out.slack = { skipped: false, error: String(err.message || err) };
    }
  } else {
    out.slack = { skipped: true, reason: '--skip-slack' };
  }

  if (!process.argv.includes('--skip-gmail')) {
    try {
      out.gmail = await sendGmail(files, {
        from: schedule.email_from,
        to,
        subject,
        body,
        htmlBody: bodies.html,
      });
    } catch (err) {
      out.gmail = { skipped: false, error: String(err.message || err) };
    }
  } else {
    out.gmail = { skipped: true, reason: '--skip-gmail' };
  }

  console.log(JSON.stringify(out, null, 2));
  const slackFail = out.slack && !out.slack.skipped && out.slack.error;
  const gmailFail = out.gmail && !out.gmail.skipped && out.gmail.error;
  if (slackFail || gmailFail) process.exit(1);
}
