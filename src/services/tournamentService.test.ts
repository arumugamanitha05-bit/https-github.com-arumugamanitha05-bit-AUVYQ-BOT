import test from 'node:test';
import assert from 'node:assert/strict';
import { BotModel, Order, TournamentEntryRecord } from '../types/trading';
import {
  captureTraderBaselineSnapshot,
  computeTraderTournamentPerformance,
  formatTournamentCountdown,
  rankTournamentEntries,
} from './tournamentService';

function makeBot(overrides: Partial<BotModel> = {}): BotModel {
  return {
    id: overrides.id ?? 'bot_1',
    name: overrides.name ?? 'Futures Alpha',
    pair: overrides.pair ?? 'BTC/USDT',
    strategy: overrides.strategy ?? 'FUTURES_GRID',
    mode: overrides.mode ?? 'PAPER',
    status: overrides.status ?? 'RUNNING',
    createdTime: '2026-11-30T00:00:00.000Z',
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

test('captureTraderBaselineSnapshot and computeTraderTournamentPerformance track real delta from join', () => {
  const initialBots: BotModel[] = [
    makeBot({
      id: 'b_fut',
      pair: 'ETH/USDT',
      strategy: 'FUTURES_GRID',
      mode: 'PAPER',
      totalPnL: 50,
      tradesExecuted: 4,
      winCount: 3,
      lossCount: 1,
      config: { investmentAmount: 500 },
    }),
    makeBot({
      id: 'b_spot',
      pair: 'SOL/USDT',
      strategy: 'GRID',
      mode: 'PAPER',
      totalPnL: 120,
      tradesExecuted: 6,
      winCount: 5,
      lossCount: 1,
      config: { investmentAmount: 500 },
    }),
  ];

  const baseline = captureTraderBaselineSnapshot({
    bots: initialBots,
    mode: 'PAPER',
    marketScope: 'FUTURES',
    modeBalance: 10000,
  });

  assert.equal(baseline.baselineRealizedPnl, 50);
  assert.equal(baseline.baselineTradesCount, 4);
  assert.equal(baseline.capitalBase, 500);

  const updatedBots: BotModel[] = [
    {
      ...initialBots[0],
      totalPnL: 175,
      tradesExecuted: 7,
      winCount: 5,
      lossCount: 2,
    },
    initialBots[1],
  ];

  const perf = computeTraderTournamentPerformance({
    bots: updatedBots,
    mode: 'PAPER',
    marketScope: 'FUTURES',
    baseline: { ...baseline, joinedAtIso: '2026-11-30T01:00:00.000Z' },
  });

  assert.equal(perf.realizedPnl, 125);
  assert.equal(perf.roiPercent, 25);
  assert.equal(perf.tradesCount, 3);
  assert.equal(perf.winCount, 2);
  assert.equal(perf.lossCount, 1);
  assert.equal(perf.winRate, 66.67);
  assert.equal(perf.bestPair, 'ETH/USDT');
});

test('computeTraderTournamentPerformance falls back to post-join settled orders when bot counters match baseline', () => {
  const orders: Order[] = [
    {
      id: 'ord_before',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 90000,
      amount: 0.01,
      total: 900,
      fee: 0.5,
      status: 'FILLED',
      timestamp: '2026-11-30T00:30:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 40,
    },
    {
      id: 'ord_after',
      symbol: 'SOL/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 220,
      amount: 2,
      total: 440,
      fee: 0.4,
      status: 'FILLED',
      timestamp: '2026-11-30T02:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 30,
    },
  ];

  const perf = computeTraderTournamentPerformance({
    bots: [],
    orders,
    mode: 'PAPER',
    marketScope: 'ALL',
    baseline: {
      baselineRealizedPnl: 0,
      baselineTradesCount: 0,
      baselineWinCount: 0,
      baselineLossCount: 0,
      capitalBase: 1000,
      joinedAtIso: '2026-11-30T01:00:00.000Z',
    },
  });

  assert.equal(perf.realizedPnl, 30);
  assert.equal(perf.roiPercent, 3);
  assert.equal(perf.tradesCount, 1);
  assert.equal(perf.winCount, 1);
  assert.equal(perf.bestPair, 'SOL/USDT');
});

test('rankTournamentEntries puts qualified traders ahead of unqualified traders and sorts by metric', () => {
  const mkEntry = (overrides: Partial<TournamentEntryRecord>): TournamentEntryRecord => ({
    entryUid: overrides.uid ?? 'u1',
    tournamentId: 't1',
    uid: overrides.uid ?? 'u1',
    displayName: overrides.displayName ?? 'Trader',
    isPublic: true,
    joinedAtIso: overrides.joinedAtIso ?? '2026-11-30T01:00:00.000Z',
    baselineRealizedPnl: 0,
    baselineTradesCount: 0,
    baselineWinCount: 0,
    baselineLossCount: 0,
    capitalBase: 1000,
    realizedPnl: overrides.realizedPnl ?? 0,
    roiPercent: overrides.roiPercent ?? 0,
    winRate: overrides.winRate ?? 0,
    tradesCount: overrides.tradesCount ?? 0,
    winCount: overrides.winCount ?? 0,
    lossCount: overrides.lossCount ?? 0,
    activeBotsCount: 1,
    bestPair: 'BTC/USDT',
    lastSyncedAtIso: '2026-11-30T02:00:00.000Z',
  });

  const entries = [
    mkEntry({ uid: 'unqualified_high', roiPercent: 80, realizedPnl: 800, tradesCount: 1 }),
    mkEntry({ uid: 'qualified_mid', roiPercent: 12, realizedPnl: 120, tradesCount: 4 }),
    mkEntry({ uid: 'qualified_top', roiPercent: 25, realizedPnl: 250, tradesCount: 3 }),
  ];

  const ranked = rankTournamentEntries(entries, 'ROI_PCT', 3);
  assert.equal(ranked[0].uid, 'qualified_top');
  assert.equal(ranked[0].isQualified, true);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[1].uid, 'qualified_mid');
  assert.equal(ranked[1].isQualified, true);
  assert.equal(ranked[2].uid, 'unqualified_high');
  assert.equal(ranked[2].isQualified, false);
});

test('formatTournamentCountdown renders readable remaining and upcoming spans', () => {
  const now = Date.parse('2026-11-30T10:00:00.000Z');
  assert.equal(
    formatTournamentCountdown('2026-11-30T09:00:00.000Z', '2026-12-01T13:30:00.000Z', 'ACTIVE', now, 'en'),
    '1d 3h left'
  );
  assert.equal(
    formatTournamentCountdown('2026-11-30T12:15:00.000Z', '2026-12-02T12:15:00.000Z', 'UPCOMING', now, 'en'),
    'Starts in 2h 15m'
  );
  assert.equal(
    formatTournamentCountdown('2026-11-29T10:00:00.000Z', '2026-11-30T09:00:00.000Z', 'ENDED', now, 'ta'),
    'முடிந்தது'
  );
});

test('MANUAL_ONLY tournament excludes automated bots and counts only post-join manual trades', () => {
  const runningBots: BotModel[] = [
    makeBot({
      id: 'bot_auto_1',
      pair: 'BTC/USDT',
      strategy: 'GRID',
      mode: 'PAPER',
      totalPnL: 9999,
      tradesExecuted: 50,
      winCount: 45,
      lossCount: 5,
    }),
  ];

  const orders: Order[] = [
    // Bot order after join -> MUST be ignored in MANUAL_ONLY
    {
      id: 'ord_bot_after',
      botId: 'bot_auto_1',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 95000,
      amount: 0.1,
      total: 9500,
      fee: 2,
      status: 'FILLED',
      timestamp: '2026-11-30T02:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 999,
    },
    // Manual BUY (entry) -> not closed trade yet
    {
      id: 'ord_manual_buy',
      symbol: 'ETH/USDT',
      side: 'BUY',
      type: 'MARKET',
      price: 3400,
      amount: 1,
      total: 3400,
      fee: 3.4,
      status: 'FILLED',
      timestamp: '2026-11-30T01:30:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'ENTRY',
    },
    // Manual SELL before join -> excluded
    {
      id: 'ord_manual_before',
      symbol: 'ETH/USDT',
      side: 'SELL',
      type: 'MARKET',
      price: 3300,
      amount: 1,
      total: 3300,
      fee: 3.3,
      status: 'FILLED',
      timestamp: '2026-11-30T00:30:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 200,
    },
    // Manual SELL after join -> counted!
    {
      id: 'ord_manual_sell_after',
      symbol: 'ETH/USDT',
      side: 'SELL',
      type: 'MARKET',
      price: 3550,
      amount: 1,
      total: 3550,
      fee: 3.55,
      status: 'FILLED',
      timestamp: '2026-11-30T03:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 143.05,
    },
  ];

  const baseline = captureTraderBaselineSnapshot({
    bots: runningBots,
    orders,
    mode: 'PAPER',
    marketScope: 'SPOT',
    tradingType: 'MANUAL_ONLY',
    modeBalance: 10000,
  });

  assert.equal(baseline.baselineRealizedPnl, 0);
  assert.equal(baseline.activeBotsCount, 0);

  const perf = computeTraderTournamentPerformance({
    bots: runningBots,
    orders,
    mode: 'PAPER',
    marketScope: 'SPOT',
    tradingType: 'MANUAL_ONLY',
    baseline: { ...baseline, joinedAtIso: '2026-11-30T01:00:00.000Z' },
  });

  assert.equal(perf.realizedPnl, 143.05);
  assert.equal(perf.tradesCount, 1);
  assert.equal(perf.winCount, 1);
  assert.equal(perf.lossCount, 0);
  assert.equal(perf.winRate, 100);
  assert.equal(perf.activeBotsCount, 0);
  assert.equal(perf.bestPair, 'ETH/USDT');
});
