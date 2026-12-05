import test from 'node:test';
import assert from 'node:assert/strict';
import { BotModel } from '../types/trading';
import {
  calculateActiveBotsRealizedPnl,
  formatSignedUsd,
} from './profitTickerService';

function makeBot(overrides: Partial<BotModel> = {}): BotModel {
  return {
    id: overrides.id ?? 'bot-1',
    name: overrides.name ?? 'Test Bot',
    pair: overrides.pair ?? 'BTC/USDT',
    strategy: overrides.strategy ?? 'FUTURES_GRID',
    mode: overrides.mode ?? 'PAPER',
    status: overrides.status ?? 'RUNNING',
    createdTime: '2026-11-01T00:00:00.000Z',
    totalPnL: overrides.totalPnL ?? 0,
    pnlPercent: overrides.pnlPercent ?? 0,
    winCount: overrides.winCount ?? 0,
    lossCount: overrides.lossCount ?? 0,
    tradesExecuted: overrides.tradesExecuted ?? 0,
    activeOrdersCount: overrides.activeOrdersCount ?? 0,
    config: overrides.config ?? { investmentAmount: 1000 },
    logs: overrides.logs ?? [],
  };
}

test('calculateActiveBotsRealizedPnl sums only RUNNING bots in the selected mode', () => {
  const bots: BotModel[] = [
    makeBot({ id: 'p1', mode: 'PAPER', status: 'RUNNING', totalPnL: 120.45 }),
    makeBot({ id: 'p2', mode: 'PAPER', status: 'RUNNING', totalPnL: -20.15 }),
    makeBot({ id: 'p3', mode: 'PAPER', status: 'PAUSED', totalPnL: 500 }),
    makeBot({ id: 'p4', mode: 'PAPER', status: 'STOPPED', totalPnL: -300 }),
    makeBot({ id: 'd1', mode: 'DEMO', status: 'RUNNING', totalPnL: 42.1 }),
    makeBot({ id: 'l1', mode: 'LIVE', status: 'RUNNING', totalPnL: -18.75 }),
  ];

  const paperSnap = calculateActiveBotsRealizedPnl(bots, 'PAPER');
  assert.equal(paperSnap.cumulativeRealizedPnl, 100.3);
  assert.equal(paperSnap.activeBotCount, 2);
  assert.equal(paperSnap.modeBotCount, 4);
  assert.equal(paperSnap.formattedPnl, '+$100.30');
  assert.equal(paperSnap.trend, 'POSITIVE');

  const demoSnap = calculateActiveBotsRealizedPnl(bots, 'DEMO');
  assert.equal(demoSnap.cumulativeRealizedPnl, 42.1);
  assert.equal(demoSnap.activeBotCount, 1);
  assert.equal(demoSnap.formattedPnl, '+$42.10');
  assert.equal(demoSnap.trend, 'POSITIVE');

  const liveSnap = calculateActiveBotsRealizedPnl(bots, 'LIVE');
  assert.equal(liveSnap.cumulativeRealizedPnl, -18.75);
  assert.equal(liveSnap.activeBotCount, 1);
  assert.equal(liveSnap.formattedPnl, '-$18.75');
  assert.equal(liveSnap.trend, 'NEGATIVE');
});

test('calculateActiveBotsRealizedPnl avoids floating-point drift and negative zero', () => {
  const bots: BotModel[] = [
    makeBot({ id: 'a', mode: 'PAPER', status: 'RUNNING', totalPnL: 0.1 }),
    makeBot({ id: 'b', mode: 'PAPER', status: 'RUNNING', totalPnL: 0.2 }),
    makeBot({ id: 'c', mode: 'PAPER', status: 'RUNNING', totalPnL: -0.3 }),
  ];

  const snap = calculateActiveBotsRealizedPnl(bots, 'PAPER');
  assert.equal(Object.is(snap.cumulativeRealizedPnl, 0), true);
  assert.equal(snap.formattedPnl, '$0.00');
  assert.equal(snap.trend, 'FLAT');
});

test('calculateActiveBotsRealizedPnl handles empty, null, or malformed bot values safely', () => {
  const emptySnap = calculateActiveBotsRealizedPnl([], 'PAPER');
  assert.equal(emptySnap.cumulativeRealizedPnl, 0);
  assert.equal(emptySnap.activeBotCount, 0);
  assert.equal(emptySnap.modeBotCount, 0);
  assert.equal(emptySnap.formattedPnl, '$0.00');

  const weirdBots = [
    makeBot({ id: 'w1', mode: 'LIVE', status: 'RUNNING', totalPnL: Number.NaN }),
    makeBot({ id: 'w2', mode: 'LIVE', status: 'RUNNING', totalPnL: 1234.56 }),
  ];
  const liveSnap = calculateActiveBotsRealizedPnl(weirdBots, 'LIVE');
  assert.equal(liveSnap.cumulativeRealizedPnl, 1234.56);
  assert.equal(liveSnap.formattedPnl, '+$1,234.56');
  assert.equal(formatSignedUsd(-0.001), '$0.00');
});
