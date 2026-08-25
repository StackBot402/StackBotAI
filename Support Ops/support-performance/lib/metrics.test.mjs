import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatPct, isAnswered, summarizeCalls, summarizePhoneConversations, summarizeRatings, tileValues } from './metrics.mjs';
import { chicagoMidnightUnix, lastCompleteWeek } from './week.mjs';

describe('lastCompleteWeek', () => {
  it('on Sunday uses the week that ended yesterday', () => {
    const week = lastCompleteWeek(new Date('2026-08-23T12:00:00-05:00'));
    assert.equal(week.start, '2026-08-16');
    assert.equal(week.end, '2026-08-22');
    assert.equal(week.reportSunday, '2026-08-23');
  });

  it('on Tuesday still reports the previous Sat close', () => {
    const week = lastCompleteWeek(new Date('2026-08-25T14:34:00-05:00'));
    assert.equal(week.start, '2026-08-16');
    assert.equal(week.end, '2026-08-22');
  });

  it('on Saturday does not treat the in-progress week as complete', () => {
    const week = lastCompleteWeek(new Date('2026-08-22T18:00:00-05:00'));
    assert.equal(week.start, '2026-08-09');
    assert.equal(week.end, '2026-08-15');
  });
});

describe('chicagoMidnightUnix', () => {
  it('resolves CDT midnight', () => {
    assert.equal(chicagoMidnightUnix('2026-08-16'), Date.UTC(2026, 7, 16, 5) / 1000);
  });
});

describe('summarizeCalls', () => {
  const startUnix = 1000;
  const endExclusiveUnix = 2000;
  const calls = [
    { direction: 'inbound', initiated_at: 1100, answered_at: 1101 },
    { direction: 'inbound', initiated_at: 1200, ended_reason: 'voicemail' },
    { direction: 'inbound', initiated_at: 1300, talk_time: 42 },
    { direction: 'outbound', initiated_at: 1400, answered_at: 1401 },
    { direction: 'inbound', initiated_at: 50, answered_at: 51 },
  ];

  it('computes inbound answer rate inside the window', () => {
    const s = summarizeCalls(calls, { startUnix, endExclusiveUnix });
    assert.equal(s.inbound, 3);
    assert.equal(s.answered, 2);
    assert.equal(s.missed, 1);
    assert.equal(s.outbound, 1);
    assert.equal(s.answerRate, 2 / 3);
    assert.equal(formatPct(s.answerRate), '67%');
  });

  it('returns null answer rate when there are no inbound calls', () => {
    const s = summarizeCalls([{ direction: 'outbound', initiated_at: 1100 }], {
      startUnix,
      endExclusiveUnix,
    });
    assert.equal(s.answerRate, null);
  });
});

describe('isAnswered', () => {
  it('treats voicemail as missed even if talk_time is missing', () => {
    assert.equal(isAnswered({ ended_reason: 'voicemail' }), false);
  });
});

describe('summarizeRatings', () => {
  it('averages CSAT scores and counts 4-5 as positive', () => {
    const ratings = summarizeRatings([
      { conversation_rating: { score: 5 } },
      { conversation_rating: { score: 5 } },
      { conversation_rating: { score: 4 } },
      { conversation_rating: { score: 1 } },
    ]);
    assert.equal(ratings.count, 4);
    assert.equal(ratings.avg, 3.75);
    assert.equal(ratings.csat, 0.75);
  });
});

describe('summarizePhoneConversations', () => {
  it('uses admin reply as answered for MCP phone threads', () => {
    const s = summarizePhoneConversations(
      [
        { source: { type: 'phone_call' }, created_at: 1100, statistics: { first_admin_reply_at: 1102 } },
        { source: { type: 'phone_call' }, created_at: 1200, statistics: {} },
        { source: { type: 'email' }, created_at: 1300, statistics: { first_admin_reply_at: 1301 } },
      ],
      { startUnix: 1000, endExclusiveUnix: 2000 },
    );
    assert.equal(s.inbound, 2);
    assert.equal(s.answered, 1);
    assert.equal(s.answerRate, 0.5);
    assert.equal(s.source, 'conversations');
  });

  it('uses Last inbound call state and excludes outbound', () => {
    const s = summarizePhoneConversations(
      [
        {
          source: { type: 'phone_call', delivered_as: 'customer_initiated' },
          created_at: 1100,
          custom_attributes: { 'Last inbound call state': 'Answered' },
        },
        {
          source: { type: 'phone_call', delivered_as: 'customer_initiated' },
          created_at: 1200,
          custom_attributes: { 'Last inbound call state': 'Abandoned routing' },
        },
        {
          source: { type: 'phone_call', delivered_as: 'admin_initiated' },
          created_at: 1300,
          custom_attributes: { 'Last outbound call state': 'Answered' },
        },
      ],
      { startUnix: 1000, endExclusiveUnix: 2000 },
    );
    assert.equal(s.inbound, 2);
    assert.equal(s.answered, 1);
    assert.equal(s.missed, 1);
    assert.equal(s.outbound, 1);
    assert.equal(s.answerRate, 0.5);
  });
});

describe('tileValues', () => {
  it('formats ELT tiles', () => {
    const tiles = tileValues({
      calls: { answerRate: 0.847 },
      ratings: { avg: 4.21 },
    });
    assert.deepEqual(tiles, {
      supportAnswerPct: '85%',
      customerSentiment: '4.2 / 5',
    });
  });
});
