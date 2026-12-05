import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCopiedBotPartial,
  buildSharedStrategyPayload,
  buildVerifiedBenchmarkStrategy,
  computeCopyTradingOverview,
  extractPublishableBots,
  filterAndSortSharedStrategies,
  sanitizeSharedConfig,
} from './copyTradingService';
import { BacktestResult, BotModel } from '../types/trading';

function makeSpotBot(overrides: Partial<BotModel> = {}): BotModel {
  return {
    id: 'bot_spot_1',
    name: 'ETH Smart Grid',
    pair: 'ETH/USDT',
    strategy: 'GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-20T10:00:00.000Z',
    totalPnL: 185.4,
    pnlPercent: 18.54,
    winCount: 9,
    lossCount: 2,
    tradesExecuted: 11,
    activeOrdersCount: 4,
    config: {
      investmentAmount: 1000,
      gridCount: 8,
      lowerPrice: 3000,
      upperPrice: 3400,
      takeProfitPercent: 3.0,
      stopLossPercent: 4.5,
      trailingStopEnabled: true,
      trailingStopPercent: 0.9,
      trailingUpGridEnabled: true,
    },
    logs: [],
    ...overrides,
  };
}

function makeFuturesBot(overrides: Partial<BotModel> = {}): BotModel {
  return {
    id: 'bot_fut_1',
    name: 'SOL Perp Scalper',
    pair: 'SOL/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-21T08:00:00.000Z',
    totalPnL: 240.0,
    pnlPercent: 48.0,
    winCount: 6,
    lossCount: 1,
    tradesExecuted: 7,
    activeOrdersCount: 1,
    config: {
      investmentAmount: 500,
      leverage: 5,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 8.0,
      stopLossPercent: 4.0,
      trailingStopEnabled: true,
      trailingStopPercent: 1.0,
    },
    logs: [],
    ...overrides,
  };
}

test('buildSharedStrategyPayload strips PII/email aliases and computes accurate win rate', () => {
  const bot = makeSpotBot();
  const payload = buildSharedStrategyPayload({
    bot,
    ownerUid: 'user_abc_123',
    ownerDisplayName: 'secret@example.com',
  });

  assert.equal(payload.ownerDisplayName, 'AUVYQ Trader');
  assert.equal(payload.marketType, 'SPOT');
  assert.equal(payload.winRate, 81.8);
  assert.equal(payload.pnlPercent, 18.54);
  assert.equal(payload.copyCount, 0);
  assert.equal(payload.isPublic, true);
  assert.equal('email' in payload, false);
});

test('sanitizeSharedConfig clamps unsafe Futures leverage & stopLoss defaults', () => {
  const sanitized = sanitizeSharedConfig(
    {
      investmentAmount: 300,
      leverage: 50,
      stopLossPercent: 0.2,
      takeProfitPercent: 0.5,
      marginType: 'CROSS',
    },
    'FUTURES_GRID'
  );

  assert.equal(sanitized.leverage, 10);
  assert.equal(sanitized.marginType, 'ISOLATED');
  assert.equal(sanitized.stopLossPercent, 5.0);
  assert.equal(sanitized.takeProfitPercent, 6.0);
});

test('buildCopiedBotPartial scales capital, recenters Grid range around currentPrice, and tracks provenance', () => {
  const bot = makeSpotBot();
  const shared = buildSharedStrategyPayload({
    bot,
    ownerUid: 'trader_99',
    ownerDisplayName: 'Karthik Alpha',
  });

  const copied = buildCopiedBotPartial({
    source: shared,
    investmentAmount: 400,
    currentPrice: 4000,
    stopLossPercent: 3.5,
    takeProfitPercent: 4.2,
  });

  assert.equal(copied.pair, 'ETH/USDT');
  assert.equal(copied.strategy, 'GRID');
  assert.equal(copied.mode, 'PAPER');
  assert.equal(copied.config?.investmentAmount, 400);
  assert.equal(copied.config?.stopLossPercent, 3.5);
  assert.equal(copied.config?.takeProfitPercent, 4.2);
  assert.equal(copied.config?.leverage, undefined);
  assert.ok(copied.config?.lowerPrice && copied.config.lowerPrice < 4000);
  assert.ok(copied.config?.upperPrice && copied.config.upperPrice > 4000);
  assert.equal(copied.copiedFrom?.ownerName, 'Karthik Alpha');
  assert.equal(copied.copiedFrom?.shareId, shared.shareId);
});

test('buildCopiedBotPartial enforces Futures Isolated safety on FUTURES_GRID copies', () => {
  const futBot = makeFuturesBot();
  const shared = buildSharedStrategyPayload({
    bot: futBot,
    ownerUid: 'trader_fut',
    ownerDisplayName: 'Nila Futures',
  });

  const copied = buildCopiedBotPartial({
    source: shared,
    investmentAmount: 250,
    leverage: 25,
    stopLossPercent: 0.5,
  });

  assert.equal(copied.strategy, 'FUTURES_GRID');
  assert.equal(copied.config?.leverage, 10);
  assert.equal(copied.config?.marginType, 'ISOLATED');
  assert.ok((copied.config?.stopLossPercent ?? 0) >= 1.5);
});

test('extractPublishableBots, filterAndSortSharedStrategies, and computeCopyTradingOverview behave deterministically', () => {
  const losingBot = makeSpotBot({ id: 'b_loss', totalPnL: -25, pnlPercent: -2.5, tradesExecuted: 4 });
  const winBot = makeFuturesBot({ id: 'b_win', totalPnL: 240, pnlPercent: 48 });
  const ranked = extractPublishableBots([losingBot, winBot]);
  assert.equal(ranked[0].id, 'b_win');

  const s1 = buildSharedStrategyPayload({ bot: makeSpotBot(), ownerUid: 'u1', ownerDisplayName: 'A' });
  const s2 = {
    ...buildSharedStrategyPayload({ bot: winBot, ownerUid: 'u2', ownerDisplayName: 'B' }),
    copyCount: 7,
  };

  const futOnly = filterAndSortSharedStrategies([s1, s2], { marketFilter: 'FUTURES', sortBy: 'MOST_COPIED' });
  assert.equal(futOnly.length, 1);
  assert.equal(futOnly[0].pair, 'SOL/USDT');

  const stats = computeCopyTradingOverview([s1, s2]);
  assert.equal(stats.totalStrategies, 2);
  assert.equal(stats.profitableCount, 2);
  assert.equal(stats.bestRoiPercent, 48);
  assert.equal(stats.totalCopies, 7);
});

test('buildVerifiedBenchmarkStrategy converts real backtest metrics cleanly', () => {
  const mockBacktest: BacktestResult = {
    pair: 'BTC/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    timeframe: '30D (1h)',
    interval: '1h',
    candleCount: 720,
    initialBalance: 1000,
    finalBalance: 1142.5,
    netProfit: 142.5,
    roiPercent: 14.25,
    winRate: 66.7,
    sharpeRatio: 1.85,
    profitFactor: 2.15,
    maxDrawdown: 4.2,
    totalTrades: 18,
    equityCurve: [],
  };

  const bench = buildVerifiedBenchmarkStrategy({
    pair: 'BTC/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    backtest: mockBacktest,
    config: { investmentAmount: 500, takeProfitPercent: 3.5, stopLossPercent: 2.5 },
  });

  assert.equal(bench.sourceKind, 'BACKTEST_TEMPLATE');
  assert.equal(bench.pnlPercent, 14.25);
  assert.equal(bench.winRate, 66.7);
  assert.equal(bench.tradesExecuted, 18);
});
