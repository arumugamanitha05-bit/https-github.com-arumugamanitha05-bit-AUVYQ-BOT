import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SRI_LANKA_OFFSET_LABEL,
  SRI_LANKA_TIME_ZONE,
  ensureUtcIso,
  formatColomboDateTime,
  formatColomboTime,
  formatLiveClockDateTime,
  getActiveTimeZone,
  getBotLastActivityIso,
  getBotStartedAtIso,
  getColomboDateKey,
  getTimeZoneOffsetLabel,
  getTimeZoneShortLabel,
  setActiveTimeZone,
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

test('setActiveTimeZone switches active timezone and formatLiveClockDateTime formats selected timezone cleanly', () => {
  try {
    const appliedDubai = setActiveTimeZone('Asia/Dubai');
    assert.equal(appliedDubai, 'Asia/Dubai');
    assert.equal(getActiveTimeZone(), 'Asia/Dubai');
    assert.equal(getTimeZoneShortLabel('Asia/Dubai'), 'UAE');
    assert.ok(getTimeZoneOffsetLabel('Asia/Dubai').includes('UTC+4'), `Got ${getTimeZoneOffsetLabel('Asia/Dubai')}`);

    const clockDubai = formatLiveClockDateTime(new Date('2026-12-12T10:00:00.000Z'), 'Asia/Dubai');
    assert.ok(clockDubai.dateStr.includes('12 Dec 2026'), `Expected 12 Dec 2026, got ${clockDubai.dateStr}`);
    assert.ok(clockDubai.timeStr.includes('02:00:00 PM') || clockDubai.timeStr.includes('2:00:00 PM'), `Expected 2:00:00 PM DXB, got ${clockDubai.timeStr}`);

    // Invalid timezone falls back cleanly to Sri Lanka default
    const invalidFallback = setActiveTimeZone('Invalid/Zone_Test');
    assert.equal(invalidFallback, 'Asia/Colombo');
  } finally {
    setActiveTimeZone('Asia/Colombo');
  }
});

import {
  TIMEZONE_OPTIONS,
  formatChartTimestamp,
  normalizeUtcOffsetId,
  subscribeActiveTimeZoneChange,
} from './dateTimeService';

test('pure UTC offsets (UTC+5:30, UTC+6:00, UTC-5:30) format accurately without country labels', () => {
  try {
    const ids = TIMEZONE_OPTIONS.map((o) => o.id);
    assert.ok(ids.includes('UTC+5:30'));
    assert.ok(ids.includes('UTC+6:00'));
    assert.ok(ids.includes('UTC-5:30'));
    assert.equal(TIMEZONE_OPTIONS.some((o) => /Sri Lanka|India|Dubai|Singapore/i.test(o.label)), false);

    assert.equal(normalizeUtcOffsetId('Asia/Colombo'), 'UTC+5:30');
    assert.equal(normalizeUtcOffsetId('UTC -5:30'), 'UTC-5:30');

    const utcTs = Date.UTC(2026, 11, 13, 12, 0, 0); // 12:00 UTC

    assert.equal(setActiveTimeZone('UTC+5:30'), 'UTC+5:30');
    assert.ok(formatColomboTime(utcTs).includes('05:30:00 PM'));
    assert.equal(formatChartTimestamp(utcTs, { compact: true, timeZone: 'UTC+5:30' }), '17:30');

    assert.equal(setActiveTimeZone('UTC+6:00'), 'UTC+6:00');
    assert.ok(formatColomboTime(utcTs).includes('06:00:00 PM'));
    assert.equal(formatChartTimestamp(utcTs, { compact: true, timeZone: 'UTC+6:00' }), '18:00');

    assert.equal(setActiveTimeZone('UTC-5:30'), 'UTC-5:30');
    assert.ok(formatColomboTime(utcTs).includes('06:30:00 AM'));
    assert.equal(formatChartTimestamp(utcTs, { compact: true, timeZone: 'UTC-5:30' }), '06:30');
  } finally {
    setActiveTimeZone('Asia/Colombo');
  }
});

test('setActiveTimeZone never invokes subscriber listeners synchronously during the same call stack', async () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const listeners = new Map<string, Set<(evt: Event) => void>>();
  const dispatched: Array<{ type: string; detail: unknown }> = [];

  (globalThis as { window?: unknown }).window = {
    localStorage: {
      setItem: () => {},
      getItem: () => null,
    },
    addEventListener: (type: string, cb: (evt: Event) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    },
    removeEventListener: (type: string, cb: (evt: Event) => void) => {
      listeners.get(type)?.delete(cb);
    },
    dispatchEvent: (evt: Event) => {
      const detail = (evt as CustomEvent<string>).detail;
      dispatched.push({ type: evt.type, detail });
      listeners.get(evt.type)?.forEach((cb) => cb(evt));
      return true;
    },
    setTimeout: (cb: () => void, ms?: number) => globalThis.setTimeout(cb, ms),
  };

  try {
    setActiveTimeZone('UTC+5:30');
    await new Promise((r) => globalThis.setTimeout(r, 15));
    dispatched.length = 0;

    const observed: string[] = [];
    const unsub = subscribeActiveTimeZoneChange((tz) => observed.push(tz));

    // Unchanged value should not emit at all
    setActiveTimeZone('UTC+5:30');
    assert.equal(observed.length, 0);

    // Changed value updates active state synchronously but notifies listeners asynchronously
    setActiveTimeZone('UTC+6:00');
    assert.equal(getActiveTimeZone(), 'UTC+6:00');
    assert.equal(observed.length, 0);

    await new Promise((r) => globalThis.setTimeout(r, 15));
    assert.deepEqual(observed, ['UTC+6:00']);
    unsub();
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
    setActiveTimeZone('Asia/Colombo');
  }
});
