#!/usr/bin/env node
/**
 * Print MoM HTML to PDF via local Chrome/Edge headless.
 * Usage: node scripts/html_to_pdf.js [htmlPath] [pdfPath]
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'output');
const htmlPath = path.resolve(process.argv[2] || path.join(OUT, 'MoM_Commission_Base_Pay_latest.html'));
const pdfPath = path.resolve(process.argv[3] || path.join(OUT, 'MoM_Commission_July2026_vs_June2026.pdf'));

const browsers = [
  path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
  path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe')
    : null,
].filter((p) => p && fs.existsSync(p));

if (!browsers.length) {
  console.error('No Chrome/Edge found');
  process.exit(1);
}
if (!fs.existsSync(htmlPath)) {
  console.error('HTML missing:', htmlPath);
  process.exit(1);
}

const uri = 'file:///' + htmlPath.replace(/\\/g, '/');
const browser = browsers[0];
console.log('browser', browser);
console.log('html', htmlPath);
console.log('pdf', pdfPath);

const r = spawnSync(browser, [
  '--headless=new',
  '--disable-gpu',
  '--no-pdf-header-footer',
  `--print-to-pdf=${pdfPath}`,
  uri,
], { encoding: 'utf8', timeout: 90000 });

if (r.error) {
  console.error(r.error);
  process.exit(1);
}
if (r.status !== 0) {
  console.error('browser exit', r.status);
  if (r.stderr) console.error(r.stderr.slice(0, 800));
  if (r.stdout) console.error(r.stdout.slice(0, 800));
}
if (!fs.existsSync(pdfPath)) {
  console.error('PDF was not created');
  process.exit(1);
}
const st = fs.statSync(pdfPath);
console.log('wrote', pdfPath, `(${st.size} bytes)`);
