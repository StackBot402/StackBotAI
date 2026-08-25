import { inWindow, toUnix } from './week.mjs';

const MISSED_REASONS = new Set([
  'abandoned',
  'abandon',
  'voicemail',
  'missed',
  'no_answer',
  'no-answer',
  'unanswered',
  'cancelled',
  'canceled',
]);

export function isInbound(call) {
  return String(call?.direction || '').toLowerCase() === 'inbound';
}

export function isAnswered(call) {
  if (toUnix(call?.answered_at) != null) return true;
  const reason = String(call?.ended_reason || '').toLowerCase().replace(/\s+/g, '_');
  if (MISSED_REASONS.has(reason)) return false;
  const talk = Number(call?.talk_time);
  if (Number.isFinite(talk) && talk > 0) return true;
  return false;
}

function callTime(call) {
  return toUnix(call?.initiated_at ?? call?.created_at);
}

export function summarizeCalls(calls, { startUnix, endExclusiveUnix } = {}) {
  const inRange = (calls || []).filter((c) => {
    if (startUnix == null) return true;
    return inWindow(callTime(c), startUnix, endExclusiveUnix);
  });
  const inbound = inRange.filter(isInbound);
  const answered = inbound.filter(isAnswered);
  return {
    total: inRange.length,
    inbound: inbound.length,
    answered: answered.length,
    missed: inbound.length - answered.length,
    outbound: inRange.length - inbound.length,
    answerRate: inbound.length ? answered.length / inbound.length : null,
  };
}

function ratingScore(conversation) {
  const rating = conversation?.conversation_rating;
  if (!rating || typeof rating !== 'object') return null;
  const n = Number(rating.score ?? rating.rating);
  return Number.isFinite(n) ? n : null;
}

export function summarizeRatings(conversations) {
  const scores = (conversations || []).map(ratingScore).filter((n) => n != null);
  if (!scores.length) {
    return { count: 0, avg: null, csat: null };
  }
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  const csat = scores.filter((s) => s >= 4).length / scores.length;
  return { count: scores.length, avg, csat };
}

const CHANNEL_MAP = {
  phone_call: 'phone',
  phone_switch: 'phone',
  conversation: 'chat',
  email: 'email',
};

export function conversationWasAnswered(conv) {
  const inboundState = inboundCallState(conv);
  if (inboundState) return isAnsweredCallState(inboundState);
  const stats = conv?.statistics || {};
  if (stats.first_admin_reply_at) return true;
  if (stats.time_to_admin_reply != null && Number(stats.time_to_admin_reply) >= 0) return true;
  return false;
}

function customAttr(conv, name) {
  const ca = conv?.custom_attributes || {};
  if (ca[name] != null && ca[name] !== '') return ca[name];
  const needle = String(name).toLowerCase();
  for (const [k, v] of Object.entries(ca)) {
    if (String(k).toLowerCase() === needle && v != null && v !== '') return v;
  }
  return null;
}

export function inboundCallState(conv) {
  const raw = customAttr(conv, 'Last inbound call state');
  return raw == null ? null : String(raw).trim();
}

export function outboundCallState(conv) {
  const raw = customAttr(conv, 'Last outbound call state');
  return raw == null ? null : String(raw).trim();
}

const ANSWERED_CALL_STATES = new Set(['answered', 'answered callback']);

export function isAnsweredCallState(state) {
  const key = String(state || '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return ANSWERED_CALL_STATES.has(key);
}

export function isInboundPhone(conv) {
  if (inboundCallState(conv)) return true;
  if (outboundCallState(conv)) return false;
  return String(conv?.source?.delivered_as || '').toLowerCase() !== 'admin_initiated';
}

/** Phone conversations from Intercom MCP (no Calls API). */
export function summarizePhoneConversations(conversations, { startUnix, endExclusiveUnix } = {}) {
  const phone = (conversations || []).filter((c) => {
    const type = String(c?.source?.type || '').toLowerCase();
    if (type !== 'phone_call' && type !== 'phone_switch') return false;
    if (startUnix == null) return true;
    return inWindow(toUnix(c?.created_at), startUnix, endExclusiveUnix);
  });
  const inbound = phone.filter(isInboundPhone);
  const answered = inbound.filter(conversationWasAnswered);
  return {
    total: phone.length,
    inbound: inbound.length,
    answered: answered.length,
    missed: inbound.length - answered.length,
    outbound: phone.length - inbound.length,
    answerRate: inbound.length ? answered.length / inbound.length : null,
    source: 'conversations',
  };
}

export function summarizeChannels(conversations, { startUnix, endExclusiveUnix } = {}) {
  const counts = { phone: 0, chat: 0, email: 0, other: 0 };
  for (const conv of conversations || []) {
    const created = toUnix(conv?.created_at);
    if (startUnix != null && !inWindow(created, startUnix, endExclusiveUnix)) continue;
    const type = String(conv?.source?.type || '').toLowerCase();
    const key = CHANNEL_MAP[type] || 'other';
    counts[key] += 1;
  }
  return counts;
}

export function formatPct(rate) {
  if (rate == null || Number.isNaN(rate)) return null;
  return `${Math.round(rate * 100)}%`;
}

export function formatSentiment(ratings) {
  if (!ratings || ratings.avg == null) return null;
  return `${ratings.avg.toFixed(1)} / 5`;
}

export function tileValues({ calls, ratings }) {
  return {
    supportAnswerPct: formatPct(calls?.answerRate),
    customerSentiment: formatSentiment(ratings),
  };
}
