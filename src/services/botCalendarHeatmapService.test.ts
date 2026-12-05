import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBotCalendarHeatmap,
  extractOrderCalendarDateKey,
  shiftMonthKey,
} from './botCalendarHeatmapService';
import { BotModel, Order } from '../types/trading';

const sampleBots: BotModel[] = [
  {
    id: 'bot_btc_1',
    name: 'BTC Confluence Spot',
    pair: 'BTC/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-01T08:00:00Z',
    totalPnL: 65,
    pnlPercent: 6.5,
    winCount: 2,
    lossCount: 1,
    tradesExecuted: 3,
    activeOrdersCount: 0,
    config: { investmentAmount: 1000 },
    logs: [],
  },
  {
    id: 'bot_sol_2',
    name: 'SOL Grid Spot',
    pair: 'SOL/USDT',
    strategy: 'GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-01T09:00:00Z',
    totalPnL: -15,
    pnlPercent: -1.5,
    winCount: 0,
    lossCount: 1,
    tradesExecuted: 1,
    activeOrdersCount: 0,
    config: { investmentAmount: 1000 },
    logs: [],
  },
];

const sampleOrders: Order[] = [
  // Day 2026-11-05: Net Profit +$45.00
  {
    id: 'o1',
    botId: 'bot_btc_1',
    symbol: 'BTC/USDT',
    side: 'BUY',
    type: 'MARKET',
    price: 70000,
    amount: 0.01,
    total: 700,
    fee: 0.7,
    status: 'FILLED',
    timestamp: '2026-11-05T10:00:00Z',
    isDemo: true,
    mode: 'PAPER',
    outcome: 'ENTRY',
  },
  {
    id: 'o2',
    botId: 'bot_btc_1',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 74500,
    amount: 0.01,
    total: 745,
    fee: 0.75,
    status: 'FILLED',
    timestamp: '2026-11-05T14:00:00Z',
    isDemo: true,
    mode: 'PAPER',
    outcome: 'WIN',
    pnl: 45.0,
  },
  // Day 2026-11-08: Mixed trades resulting in Net Loss -$15.00
  {
    id: 'o3',
    botId: 'bot_btc_1',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 71000,
    amount: 0.01,
    total: 710,
    fee: 0.71,
    status: 'FILLED',
    timestamp: '2026-11-08T11:00:00Z',
    isDemo: true,
    mode: 'PAPER',
    outcome: 'WIN',
    pnl: 10.0,
  },
  {
    id: 'o4',
    botId: 'bot_sol_2',
    symbol: 'SOL/USDT',
    side: 'SELL',
    type: 'STOP_LOSS',
    price: 180,
    amount: 5,
    total: 900,
    fee: 0.9,
    status: 'FILLED',
    timestamp: '2026-11-08T16:30:00Z',
    isDemo: true,
    mode: 'PAPER',
    outcome: 'LOSS',
    pnl: -25.0,
  },
  // Manual trade on 2026-11-09 (should be excluded under ALL_BOTS, included under ALL_TRADES)
  {
    id: 'o_manual',
    symbol: 'ETH/USDT',
    side: 'SELL',
    type: 'MARKET',
    price: 3200,
    amount: 1,
    total: 3200,
    fee: 3.2,
    status: 'FILLED',
    timestamp: '2026-11-09T12:00:00Z',
    isDemo: true,
    mode: 'PAPER',
    outcome: 'WIN',
    pnl: 120.0,
  },
  // Canceled order should never affect PnL or active counts
  {
    id: 'o_canceled',
    botId: 'bot_btc_1',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'LIMIT',
    price: 79000,
    amount: 0.01,
    total: 790,
    fee: 0,
    status: 'CANCELED',
    timestamp: '2026-11-10T12:00:00Z',
    isDemo: true,
    mode: 'PAPER',
    outcome: 'CANCELED',
  },
];

test('shiftMonthKey and extractOrderCalendarDateKey handle month boundaries cleanly', () => {
  assert.equal(shiftMonthKey('2026-01', -1), '2025-12');
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(extractOrderCalendarDateKey('2026-11-05T10:00:00Z', 'utc'), '2026-11-05');
  assert.equal(extractOrderCalendarDateKey('2026-11-05', 'utc'), '2026-11-05');
});

test('buildBotCalendarHeatmap classifies net profit days as PROFIT and net loss days as LOSS with scaled intensities', () => {
  const res = buildBotCalendarHeatmap({
    orders: sampleOrders,
    bots: sampleBots,
    monthKey: '2026-11',
    botScope: 'ALL_BOTS',
    timeZone: 'utc',
    now: new Date('2026-11-21T12:00:00Z'),
  });

  assert.equal(res.summary.profitableDays, 1);
  assert.equal(res.summary.losingDays, 1);
  assert.equal(res.summary.totalNetPnl, 30);
  assert.equal(res.summary.settledTrades, 3);
  assert.equal(res.summary.bestDay?.dateKey, '2026-11-05');
  assert.equal(res.summary.worstDay?.dateKey, '2026-11-08');

  const day5 = res.cells.find((c) => c.dateKey === '2026-11-05')!;
  assert.equal(day5.status, 'PROFIT');
  assert.equal(day5.netPnl, 45);
  assert.equal(day5.intensity, 4); // max abs daily PnL is 45

  const day8 = res.cells.find((c) => c.dateKey === '2026-11-08')!;
  assert.equal(day8.status, 'LOSS');
  assert.equal(day8.netPnl, -15); // +10 - 25 = -15
  assert.ok(day8.intensity >= 1 && day8.intensity <= 3);
  assert.equal(day8.botBreakdown.length, 2);

  // Manual trade on Nov 9 excluded in ALL_BOTS
  const day9 = res.cells.find((c) => c.dateKey === '2026-11-09')!;
  assert.equal(day9.status, 'NONE');
  assert.equal(day9.tradesCount, 0);

  // Canceled order on Nov 10 excluded
  const day10 = res.cells.find((c) => c.dateKey === '2026-11-10')!;
  assert.equal(day10.status, 'NONE');
});

test('buildBotCalendarHeatmap filters by specific bot ID and ALL_TRADES scope accurately', () => {
  const onlySol = buildBotCalendarHeatmap({
    orders: sampleOrders,
    bots: sampleBots,
    monthKey: '2026-11',
    botScope: 'bot_sol_2',
    timeZone: 'utc',
  });
  assert.equal(onlySol.summary.totalNetPnl, -25);
  assert.equal(onlySol.summary.losingDays, 1);
  assert.equal(onlySol.summary.profitableDays, 0);

  const allTrades = buildBotCalendarHeatmap({
    orders: sampleOrders,
    bots: sampleBots,
    monthKey: '2026-11',
    botScope: 'ALL_TRADES',
    timeZone: 'utc',
  });
  assert.equal(allTrades.summary.totalNetPnl, 150);
  assert.equal(allTrades.summary.profitableDays, 2);
});
