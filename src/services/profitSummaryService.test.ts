import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConsolidatedProfitSummary } from './profitSummaryService';
import { BotModel, Order } from '../types/trading';

test('buildConsolidatedProfitSummary aggregates Crypto Futures and Spot bots', () => {
  const bots: BotModel[] = [
    {
      id: 'bot_fut_1',
      name: 'SOL Futures',
      pair: 'SOL/USDT',
      strategy: 'FUTURES_GRID',
      mode: 'PAPER',
      status: 'RUNNING',
      createdTime: '',
      totalPnL: 120,
      pnlPercent: 12,
      winCount: 1,
      lossCount: 0,
      tradesExecuted: 1,
      activeOrdersCount: 0,
      config: { investmentAmount: 300 },
      logs: [],
    },
  ];
  const orders: Order[] = [
    {
      id: 'ord_f1',
      botId: 'bot_fut_1',
      symbol: 'SOL/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 150,
      amount: 2,
      total: 300,
      fee: 0.1,
      status: 'FILLED',
      timestamp: new Date().toISOString(),
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 120,
    },
    {
      id: 'ord_s1',
      botId: 'bot_spot_1',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 90000,
      amount: 0.01,
      total: 900,
      fee: 0.5,
      status: 'FILLED',
      timestamp: new Date().toISOString(),
      isDemo: true,
      mode: 'PAPER',
      outcome: 'LOSS',
      pnl: -30,
    },
  ];

  const summary = buildConsolidatedProfitSummary({
    bots,
    orders,
    modeFilter: 'ALL',
  });

  assert.equal(summary.totalRealizedPnl, 90);
  assert.equal(summary.totalWins, 1);
  assert.equal(summary.totalLosses, 1);
  assert.equal(summary.overallWinRate, 50);
  assert.equal(summary.bestPlatform?.id, 'CRYPTO_FUTURES');
  assert.equal(summary.platforms.length, 2);
});

test('buildConsolidatedProfitSummary isolates DEMO mode PnL from PAPER and LIVE history', () => {
  const orders: Order[] = [
    {
      id: 'ord_paper_1',
      botId: 'bot_spot_paper',
      symbol: 'SOL/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 180,
      amount: 1,
      total: 180,
      fee: 0.1,
      status: 'FILLED',
      timestamp: new Date().toISOString(),
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 171.13,
    },
    {
      id: 'ord_live_no_mode',
      botId: 'bot_spot_live',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 90000,
      amount: 0.01,
      total: 900,
      fee: 0.5,
      status: 'FILLED',
      timestamp: new Date().toISOString(),
      isDemo: false,
      outcome: 'WIN',
      pnl: 50,
    },
  ];

  const demoSummary = buildConsolidatedProfitSummary({
    bots: [],
    orders,
    modeFilter: 'DEMO',
  });
  assert.equal(demoSummary.totalRealizedPnl, 0);
  assert.equal(demoSummary.totalTrades, 0);
  assert.equal(demoSummary.totalWins, 0);
  assert.equal(demoSummary.totalLosses, 0);

  const paperSummary = buildConsolidatedProfitSummary({
    bots: [],
    orders,
    modeFilter: 'PAPER',
  });
  assert.equal(paperSummary.totalRealizedPnl, 171.13);
  assert.equal(paperSummary.totalTrades, 1);

  const liveSummary = buildConsolidatedProfitSummary({
    bots: [],
    orders,
    modeFilter: 'LIVE',
  });
  assert.equal(liveSummary.totalRealizedPnl, 50);
  assert.equal(liveSummary.totalTrades, 1);
});
