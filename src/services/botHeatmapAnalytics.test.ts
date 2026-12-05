import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBotPerformanceHeatmap,
  classifyMarketCondition,
  classifyUtcTimeWindow,
} from './botHeatmapAnalytics';
import { BotModel, CryptoTicker, Order } from '../types/trading';

const sampleTickers: CryptoTicker[] = [
  {
    symbol: 'BTC/USDT',
    name: 'Bitcoin',
    baseAsset: 'BTC',
    quoteAsset: 'USDT',
    price: 70000,
    change24h: 0.4,
    high24h: 70500,
    low24h: 69600,
    volume24h: 2500000000,
    sparkline: [69800, 70000],
  },
  {
    symbol: 'SOL/USDT',
    name: 'Solana',
    baseAsset: 'SOL',
    quoteAsset: 'USDT',
    price: 185,
    change24h: 4.6,
    high24h: 190,
    low24h: 174,
    volume24h: 900000000,
    sparkline: [176, 185],
  },
];

const sampleBots: BotModel[] = [
  {
    id: 'bot_grid_1',
    name: 'BTC Grid',
    pair: 'BTC/USDT',
    strategy: 'GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-14T05:30:00.000Z',
    totalPnL: 245,
    pnlPercent: 4.9,
    winCount: 8,
    lossCount: 2,
    tradesExecuted: 14,
    activeOrdersCount: 4,
    config: { investmentAmount: 5000, gridCount: 6 },
    logs: [],
  },
];

const sampleOrders: Order[] = [
  {
    id: 'ord_hm_1',
    botId: 'bot_grid_1',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 70300,
    amount: 0.05,
    total: 3515,
    fee: 3.5,
    status: 'FILLED',
    timestamp: '2026-11-14T05:15:00.000Z',
    isDemo: true,
    outcome: 'WIN',
    pnl: 45,
  },
  {
    id: 'ord_hm_2',
    botId: 'bot_grid_1',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 70450,
    amount: 0.05,
    total: 3522,
    fee: 3.5,
    status: 'FILLED',
    timestamp: '2026-11-14T06:10:00.000Z',
    isDemo: true,
    outcome: 'WIN',
    pnl: 52,
  },
];

test('classifyMarketCondition classifies regimes accurately', () => {
  assert.equal(classifyMarketCondition(-4.2), 'STRONG_DOWN');
  assert.equal(classifyMarketCondition(-1.8), 'PULLBACK');
  assert.equal(classifyMarketCondition(0.3, 70400, 69700, 70000), 'SIDEWAYS');
  assert.equal(classifyMarketCondition(2.1), 'UPTREND');
  assert.equal(classifyMarketCondition(5.2), 'BREAKOUT');
  assert.equal(classifyMarketCondition(0.5, 74000, 68000, 70000), 'HIGH_VOL');
});

test('classifyUtcTimeWindow maps ISO timestamps to 4-hour UTC buckets', () => {
  assert.equal(classifyUtcTimeWindow('2026-11-14T01:20:00Z'), 'UTC_00_04');
  assert.equal(classifyUtcTimeWindow('2026-11-14T05:00:00Z'), 'UTC_04_08');
  assert.equal(classifyUtcTimeWindow('2026-11-14T13:45:00Z'), 'UTC_12_16');
  assert.equal(classifyUtcTimeWindow('2026-11-14T22:10:00Z'), 'UTC_20_24');
});

test('buildBotPerformanceHeatmap generates 48 valid cells across Market Conditions', () => {
  const result = buildBotPerformanceHeatmap({
    bots: sampleBots,
    orders: sampleOrders,
    tickers: sampleTickers,
    dimension: 'market_condition',
    metric: 'pnl_percent',
    now: new Date('2026-11-14T06:00:00Z'),
  });

  assert.equal(result.columns.length, 6);
  assert.equal(result.rows.length, 8);
  assert.equal(result.cells.length, 48);
  assert.equal(result.liveColumnKey, 'SIDEWAYS');

  for (const cell of result.cells) {
    assert.ok(Number.isFinite(cell.pnlPercent));
    assert.ok(cell.winRate >= 0 && cell.winRate <= 100);
  }

  const gridSideways = result.cells.find(
    (c) => c.strategy === 'GRID' && c.columnKey === 'SIDEWAYS'
  );
  assert.ok(gridSideways && gridSideways.sampleCount === 2);
});

test('buildBotPerformanceHeatmap maps live order timestamps in time_of_day mode', () => {
  const result = buildBotPerformanceHeatmap({
    bots: sampleBots,
    orders: sampleOrders,
    tickers: sampleTickers,
    dimension: 'time_of_day',
    metric: 'win_rate',
    now: new Date('2026-11-14T13:00:00Z'),
  });

  assert.equal(result.liveColumnKey, 'UTC_12_16');
  assert.notEqual(result.bestOverallCell.strategy, 'FUTURES_GRID');
  assert.notEqual(result.bestCurrentRegimeCell.strategy, 'FUTURES_GRID');
  const gridAsiaMid = result.cells.find(
    (c) => c.strategy === 'GRID' && c.columnKey === 'UTC_04_08'
  );
  assert.ok(gridAsiaMid);
  assert.equal(gridAsiaMid.sampleCount, 2);
  assert.ok(gridAsiaMid.winRate > 70);
});
