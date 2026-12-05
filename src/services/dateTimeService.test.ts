import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SRI_LANKA_OFFSET_LABEL,
  SRI_LANKA_TIME_ZONE,
  ensureUtcIso,
  formatColomboDateTime,
  formatColomboTime,
  getBotLastActivityIso,
  getBotStartedAtIso,
  getColomboDateKey,
  toUtcIso,
} from './dateTimeService';

test('toUtcIso and ensureUtcIso normalize timestamps to strict UTC ISO-8601', () => {
  assert.equal(SRI_LANKA_TIME_ZONE, 'Asia/Colombo');
  assert.equal(SRI_LANKA_OFFSET_LABEL, 'UTC+5:30');

  assert.equal(toUtcIso('2026-11-29T10:15:30.000Z'), '2026-11-29T10:15:30.000Z');
  assert.equal(toUtcIso('2026-11-29T15:45:30+05:30'), '2026-11-29T10:15:30.000Z');
  assert.equal(toUtcIso('2026-11-29'), '2026-11-29T00:00:00.000Z');
  assert.equal(toUtcIso('10:00:00'), undefined);
  assert.equal(toUtcIso('Just now'), undefined);

  const fallback = new Date('2026-11-29T08:00:00.000Z');
  assert.equal(ensureUtcIso('invalid', fallback), '2026-11-29T08:00:00.000Z');
});

test('formatColomboDateTime and formatColomboTime convert UTC to Asia/Colombo (UTC+5:30)', () => {
  // 2026-11-29T19:00:00Z + 05:30 = 2026-11-30 00:30:00 AM in Sri Lanka
  const utcEvening = '2026-11-29T19:00:00.000Z';
  const formatted = formatColomboDateTime(utcEvening, { includeOffset: true });
  assert.ok(formatted.includes('30 Nov 2026'), `Expected next day 30 Nov 2026 in SL, got ${formatted}`);
  assert.ok(formatted.includes('12:30:00 AM') || formatted.includes('00:30:00 AM'), `Expected 12:30:00 AM in SL, got ${formatted}`);
  assert.ok(formatted.includes('UTC+5:30'));

  const timeOnly = formatColomboTime('2026-11-29T10:15:45.000Z');
  // 10:15:45 UTC + 5:30 = 15:45:45 (03:45:45 PM)
  assert.ok(timeOnly.includes('03:45:45 PM') || timeOnly.includes('3:45:45 PM'), `Got ${timeOnly}`);
  assert.equal(getColomboDateKey('2026-11-29T19:00:00.000Z'), '2026-11-30');

  // Legacy strings remain safe
  assert.equal(formatColomboDateTime('10:00:00'), '10:00:00');
  assert.equal(formatColomboDateTime(undefined), '—');
});

test('getBotStartedAtIso and getBotLastActivityIso resolve lifecycle timestamps cleanly', () => {
  const pausedNeverStarted = getBotStartedAtIso({
    status: 'PAUSED',
    createdTime: '2026-11-29T05:00:00.000Z',
    startedAt: undefined,
  });
  assert.equal(pausedNeverStarted, undefined);

  const runningLegacy = getBotStartedAtIso({
    status: 'RUNNING',
    createdTime: '2026-11-29T05:00:00.000Z',
    startedAt: undefined,
  });
  assert.equal(runningLegacy, '2026-11-29T05:00:00.000Z');

  const explicitStarted = getBotStartedAtIso({
    status: 'PAUSED',
    createdTime: '2026-11-29T05:00:00.000Z',
    startedAt: '2026-11-29T06:00:00.000Z',
  });
  assert.equal(explicitStarted, '2026-11-29T06:00:00.000Z');

  const lastAct = getBotLastActivityIso({
    createdTime: '2026-11-29T05:00:00.000Z',
    startedAt: '2026-11-29T06:00:00.000Z',
    lastActivityAt: '2026-11-29T07:30:00.000Z',
    lastExecutionTimestamp: Date.parse('2026-11-29T07:15:00.000Z'),
    logs: [{ id: 'l1', timestamp: '2026-11-29T08:00:00.000Z', level: 'INFO', message: 'hi' }],
    openPosition: null,
    futuresPosition: null,
  });
  assert.equal(lastAct, '2026-11-29T08:00:00.000Z');
});
