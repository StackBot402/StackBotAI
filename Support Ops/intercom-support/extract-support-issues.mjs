#!/usr/bin/env node
/**
 * Classifies each transcript in Desktop/intercom-transcripts/transcripts_formatted
 * as auctioneer / bidder / unknown, extracts the customer's question and the
 * agent's resolution, and writes JSONL output per category plus stats.
 *
 * Usage: node "extract-support-issues.mjs"
 *
 * Heuristics derived from a 20-transcript sample:
 *   - Auctioneer cues: consigner, consignment, clerking, Auction Flex, lot
 *     numbers, invoice the buyer, my sale, my auction, upload spreadsheet, etc.
 *   - Bidder cues: I won, I bid on, I registered, didn't receive, refund,
 *     counterfeit, card declined, fraudulent charge, shipping, etc.
 *   - Skip greeting-only customer turns and acknowledgment-only agent turns.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = __dirname;
const inputDir = path.join(__dirname, '..', '..', '..', 'intercom-transcripts', 'transcripts_formatted');
const outDir = path.join(root, 'analysis');
fs.mkdirSync(outDir, { recursive: true });

const AUCTIONEER_CUES = [
  // software / products
  'auction flex', 'auctionflex', 'easy navigator', 'af360', 'auction flex 360',
  'hibid plus', 'simulcast', 'live auction software',
  // consigner/consignment workflows
  'consigner', 'consignor', 'consignment', 'pay consigners', 'consigner statement',
  // clerking / lotting
  'clerking', 'clerk the', 'lotting', 'lot number', 'lot numbers',
  'cataloging', 'catalog my', 'my catalog',
  'move the lots', 'move lots', 'transfer lots', 'add lots', 'edit lots',
  // self-ownership of an auction
  'my sale', 'my auction', 'our auction', 'our sale',
  'i ran an auction', 'i had an auction', 'my last auction', 'my next auction',
  'running an auction', 'run my auction', 'run our auction',
  'set up an auction', 'set up the auction', 'set up my auction',
  'create an auction', 'creating an auction', 'set up a new auction',
  'this auction we', 'last night auction', 'last auction we', 'our next auction',
  // billing/business cues (from the auctioneer side)
  'monthly bill', 'monthly billing', 'monthly fee', 'monthly statement',
  'auctioneer account', 'billing department', 'process our payment',
  // financial mechanics auctioneers configure
  'surcharge', 'buyer premium', "buyer's premium", 'buyers premium',
  "seller's premium", 'sellers premium', 'restock fee',
  'invoice the buyer', 'invoice buyers', 'invoice my', 'send invoices',
  'my buyer', 'my buyers', 'my seller', 'my sellers',
  // bidder management from the auctioneer side
  'bad bidder', 'block this bidder', 'remove a bidder', 'flag a bidder',
  'absentee bids report', 'final report', 'closeout',
  // marketing/list features
  'mailing list', 'mass email', 'email blast', 'send out emails',
  // upload/data import
  'upload', 'spreadsheet', 'csv',
  // operational
  'workstation', 'workstations',
  // business name suffixes (auctioneer self-identifying)
  ' auctioneers', 'auction service', 'auction services', 'auction house',
  'auction company', 'auction llc', 'auction co.', 'auctioneering',
  'i run auction', 'my company', 'my business',
  'list my', 'post my auction',
];

const BIDDER_CUES = [
  // bidding intent / actions
  'i won', 'i bid on', 'placed a bid', 'place a bid',
  'trying to bid', 'trying to register', 'trying to sign up',
  'sign up to bid', 'register to bid',
  'cancel my bid', 'cancel the bid', 'retract my bid', 'retract a bid',
  'accidentally bid', 'accidentally entered', 'mistakenly bid',
  'won the auction', 'won an auction', 'won an item', 'won that auction',
  'won a lot', 'lot i won', 'item i won',
  // login problems (typical bidder symptom)
  'trying to log in', 'try to log in', "can't bid", "can't register",
  // post-purchase
  "didn't receive", 'never received', 'missing item', 'missing pieces',
  'refund', 'refunded',
  'counterfeit', 'fraudulent',
  'card declined', 'card got declined', 'card was charged', 'declining my card',
  'my invoice', 'my purchase', 'i purchased', 'i bought',
  'got an invoice', 'received an invoice', 'received my invoice',
  'shipping information', 'shipping info', 'ship the item', 'when will it ship',
  'pick up', 'pickup my', 'shipping my', 'ship my',
  // references to the auctioneer (from outside)
  'the auctioneer', 'contact the auctioneer', "auctioneer's number",
  // paddle/bidder numbers
  'paddle', 'paddle number', 'bidder number', 'my bidder number',
];

const VOICEMAIL_RX = /(forwarded to voicemail|automated voice messaging|at the tone[, ]+please record|away from the telephone|leave me your name and (telephone|phone) number|please leave (your|us|a) message|return your call|press 1 for more options|leave a callback number)/i;

const GREETING_RX = /^(hi|hello|hey|good|i'm good|good good|thanks|thank you|bye|yeah|yes|no|ok|okay|um|uh|mhm|right|sure|got it|alright|mm|hmm|yep|nope|cool|perfect|hold on|one sec|sorry|excuse me|pardon)[\s\W]*$/i;
const ACK_RX = /^(ok|okay|mhm|yeah|yes|no|right|sure|got it|alright|mm|hmm|yep|nope|cool|perfect|i see|i understand|gotcha|absolutely|of course|thank you|thanks|no problem|you're welcome|bye|all right|one moment|hold on|let me check|let me look|um|uh)[\s\W]*$/i;
const PHONE_NOISE_RX = /^[^a-zA-Z]{0,5}(uh|um|mhm|mm|hmm)[^a-zA-Z]{0,5}$/i;

function countCues(text, cues) {
  const lc = text.toLowerCase();
  let n = 0;
  for (const c of cues) {
    let idx = 0;
    while ((idx = lc.indexOf(c, idx)) !== -1) { n++; idx += c.length; }
  }
  return n;
}

function classify(customerText) {
  const a = countCues(customerText, AUCTIONEER_CUES);
  const b = countCues(customerText, BIDDER_CUES);
  if (a === 0 && b === 0) return { label: 'unknown', auctioneerScore: 0, bidderScore: 0 };
  if (a > b) return { label: 'auctioneer', auctioneerScore: a, bidderScore: b };
  if (b > a) return { label: 'bidder', auctioneerScore: a, bidderScore: b };
  return { label: 'unknown', auctioneerScore: a, bidderScore: b };
}

function isSubstantiveCustomer(text) {
  if (!text) return false;
  const t = text.trim();
  if (t.length < 25) return false;
  if (GREETING_RX.test(t)) return false;
  if (PHONE_NOISE_RX.test(t)) return false;
  return true;
}

function isSubstantiveAgent(text) {
  if (!text) return false;
  const t = text.trim();
  if (t.length < 30) return false;
  if (ACK_RX.test(t)) return false;
  if (PHONE_NOISE_RX.test(t)) return false;
  return true;
}

function extractQuestionAndResolution(transcript) {
  let firstSubstantiveCustIdx = -1;
  const custTurns = [];
  for (let i = 0; i < transcript.length; i++) {
    const turn = transcript[i];
    if (turn.role !== 'CUSTOMER') continue;
    if (!isSubstantiveCustomer(turn.text)) continue;
    if (firstSubstantiveCustIdx === -1) firstSubstantiveCustIdx = i;
    custTurns.push(turn.text.trim());
    if (custTurns.length >= 3) break;
  }
  const question = custTurns.join(' • ').slice(0, 1200);

  const agentTurns = [];
  if (firstSubstantiveCustIdx !== -1) {
    for (let i = firstSubstantiveCustIdx + 1; i < transcript.length; i++) {
      const turn = transcript[i];
      if (turn.role !== 'AGENT') continue;
      if (!isSubstantiveAgent(turn.text)) continue;
      agentTurns.push(turn.text.trim());
      if (agentTurns.length >= 3) break;
    }
  }
  const resolution = agentTurns.join(' • ').slice(0, 1500);

  return { question, resolution };
}

const writers = {
  auctioneer: fs.createWriteStream(path.join(outDir, 'auctioneer.jsonl'), { encoding: 'utf8' }),
  bidder: fs.createWriteStream(path.join(outDir, 'bidder.jsonl'), { encoding: 'utf8' }),
  unknown: fs.createWriteStream(path.join(outDir, 'unknown.jsonl'), { encoding: 'utf8' }),
};

const stats = {
  total: 0,
  voicemail: 0,
  tooShort: 0,
  parseError: 0,
  nonEnglish: 0,
  noQuestion: 0,
  auctioneer: 0,
  bidder: 0,
  unknown: 0,
};

const start = Date.now();
const files = fs.readdirSync(inputDir);
console.log(`Found ${files.length} files. Starting extraction...`);

for (const fname of files) {
  if (!fname.endsWith('.json')) continue;
  stats.total++;

  let data;
  try {
    const raw = fs.readFileSync(path.join(inputDir, fname), 'utf8');
    data = JSON.parse(raw);
  } catch {
    stats.parseError++;
    continue;
  }

  const lang = (data.language || 'en-US').toLowerCase();
  if (!lang.startsWith('en')) { stats.nonEnglish++; continue; }

  const transcript = Array.isArray(data.transcript) ? data.transcript : [];
  if (transcript.length < 2) { stats.tooShort++; continue; }

  const custTurns = transcript.filter(t => t.role === 'CUSTOMER' && t.text && t.text.trim().length > 0);
  if (custTurns.length === 0) { stats.voicemail++; continue; }

  const allCustText = custTurns.map(t => t.text).join(' ');
  if (allCustText.length < 80) { stats.tooShort++; continue; }

  // Voicemail prompts often get captured as CUSTOMER text. If the customer
  // side reads like a voicemail recording (and contains few non-voicemail
  // turns), bucket as voicemail rather than letting it pollute classification.
  if (VOICEMAIL_RX.test(allCustText.slice(0, 400))) { stats.voicemail++; continue; }

  const { question, resolution } = extractQuestionAndResolution(transcript);
  if (!question) { stats.noQuestion++; continue; }

  const cls = classify(allCustText);
  stats[cls.label]++;

  const id = (data.file || fname).replace(/^intercom-sentiment-/, '').replace(/\.json$/, '');
  const record = {
    id,
    date: data.date || '',
    auctioneerScore: cls.auctioneerScore,
    bidderScore: cls.bidderScore,
    question,
    resolution,
  };
  writers[cls.label].write(JSON.stringify(record) + '\n');

  if (stats.total % 5000 === 0) {
    const elapsed = ((Date.now() - start) / 1000).toFixed(1);
    console.log(`  ${stats.total} processed (${elapsed}s)`);
  }
}

for (const w of Object.values(writers)) w.end();

stats.elapsedSec = Math.round((Date.now() - start) / 100) / 10;
fs.writeFileSync(path.join(outDir, 'stats.json'), JSON.stringify(stats, null, 2));
console.log('Done.');
console.log(JSON.stringify(stats, null, 2));
