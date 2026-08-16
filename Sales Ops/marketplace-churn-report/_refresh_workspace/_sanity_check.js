// Quick week-over-week sanity check on the data inputs.
const fs = require('fs');
const dir = __dirname;

const billing  = JSON.parse(fs.readFileSync(`${dir}/billing.json`,  'utf8'));
const auction  = JSON.parse(fs.readFileSync(`${dir}/auction.json`,  'utf8'));
const mrr      = JSON.parse(fs.readFileSync(`${dir}/mrr.json`,      'utf8'));
const payfail  = JSON.parse(fs.readFileSync(`${dir}/payfail.json`,  'utf8'));
const churned  = JSON.parse(fs.readFileSync(`${dir}/churned.json`,  'utf8'));

const fmt$ = c => '$' + (c / 100).toLocaleString('en-US', { maximumFractionDigits: 0 });

console.log('=== INPUT TOTALS (as of 2026-05-16) ===');
console.log(`Billing rows (T12M top sellers):    ${billing.length}`);
console.log(`  Total T12M revenue:               ${fmt$(billing.reduce((a, r) => a + r[3], 0))}`);
console.log(`  Min T12M cents (cutoff):          ${fmt$(billing[billing.length - 1][3])}`);
console.log(`Auction rows:                       ${auction.length}`);
console.log(`  Total GMV T90 (USD):              ${fmt$(auction.reduce((a, r) => a + r[6], 0))}`);
console.log(`  Total GMV prior 90 (USD):         ${fmt$(auction.reduce((a, r) => a + r[7], 0))}`);
console.log(`MRR rows:                           ${mrr.length}`);
console.log(`  Total MRR T90:                    ${fmt$(mrr.reduce((a, r) => a + r[1], 0))}`);
console.log(`  Total MRR prior 90:               ${fmt$(mrr.reduce((a, r) => a + r[2], 0))}`);
console.log(`Payment failure rows:               ${payfail.length}`);
console.log(`Churned sellers:                    ${churned.length}`);
console.log(`  Total billed at churn:            ${fmt$(churned.reduce((a, r) => a + r[5], 0))}`);

const mrrZero = mrr.filter(r => r[1] === 0 && r[2] > 0);
console.log(`\nSellers with T90 MRR=0 but had prior MRR (auto-churned by signal): ${mrrZero.length}`);
mrrZero.slice(0, 10).forEach(r => console.log(`  ${r[0]}: prior=${fmt$(r[2])}`));
