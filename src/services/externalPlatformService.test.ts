import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConsolidatedProfitSummary,
  calculateMt5FloatingPnl,
  closeMt5Trade,
  createDefaultExternalPlatformsState,
  settleBinaryTrade,
} from './externalPlatformService';
import { ExternalTradeRecord } from '../types/navigation';
import { BotModel, Order } from '../types/trading';

test('createDefaultExternalPlatformsState starts DEMO and LIVE balances at 0 without dummy configs', () => {
  const state = createDefaultExternalPlatformsState();
  assert.equal(state.balances.MT5.DEMO, 0);
  assert.equal(state.balances.MT5.LIVE, 0);
  assert.equal(state.balances.QUOTEX.DEMO, 0);
  assert.equal(state.balances.QUOTEX.LIVE, 0);
  assert.equal(state.balances.POCKET_OPTION.DEMO, 0);
  assert.equal(state.balances.POCKET_OPTION.LIVE, 0);
  assert.equal(state.configs.MT5.DEMO.serverName, '');
  assert.ok(state.balances.MT5.PAPER > 0);
});

test('settleBinaryTrade settles winning CALL and losing PUT accurately with payout', () => {
  const callTrade: ExternalTradeRecord = {
    id: 'bin_1',
    platform: 'QUOTEX',
    mode: 'PAPER',
    pair: 'EUR/USD (OTC)',
    direction: 'CALL',
    amount: 100,
    payoutPercent: 90,
    expirySeconds: 60,
    entryPrice: 1.084,
    status: 'OPEN',
    pnl: 0,
    openedAt: new Date().toISOString(),
  };

  const winRes = settleBinaryTrade(callTrade, 1.0852);
  assert.equal(winRes.settledTrade.outcome, 'WIN');
  assert.equal(winRes.settledTrade.pnl, 90);
  assert.equal(winRes.balanceDelta, 190);

  const putTrade: ExternalTradeRecord = {
    ...callTrade,
    id: 'bin_2',
    platform: 'POCKET_OPTION',
    direction: 'PUT',
    entryPrice: 1.085,
  };

  const lossRes = settleBinaryTrade(putTrade, 1.086);
  assert.equal(lossRes.settledTrade.outcome, 'LOSS');
  assert.equal(lossRes.settledTrade.pnl, -100);
  assert.equal(lossRes.balanceDelta, 0);
});

test('calculateMt5FloatingPnl and closeMt5Trade compute Gold and FX PnL accurately', () => {
  const goldPnl = calculateMt5FloatingPnl('XAU/USD', 'BUY', 2640.0, 2645.0, 0.1);
  assert.equal(goldPnl, 50);

  const eurPnl = calculateMt5FloatingPnl('EUR/USD', 'SELL', 1.085, 1.083, 0.2);
  assert.equal(eurPnl, 40);

  const closed = closeMt5Trade(
    {
      id: 'mt5_1',
      platform: 'MT5',
      mode: 'DEMO',
      pair: 'XAU/USD',
      direction: 'BUY',
      amount: 200,
      lotSize: 0.1,
      entryPrice: 2640,
      status: 'OPEN',
      pnl: 0,
      openedAt: new Date().toISOString(),
    },
    2645
  );
  assert.equal(closed.settledTrade.outcome, 'WIN');
  assert.equal(closed.settledTrade.pnl, 50);
  assert.equal(closed.balanceDelta, 250);
});

test('buildConsolidatedProfitSummary aggregates Crypto Futures, Spot, MT5, Quotex, and Pocket Option', () => {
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
      outcome: 'WIN',
      pnl: 45,
    },
  ];
  const ext: ExternalTradeRecord[] = [
    {
      id: 'q1',
      platform: 'QUOTEX',
      mode: 'PAPER',
      pair: 'EUR/USD (OTC)',
      direction: 'CALL',
      amount: 50,
      payoutPercent: 90,
      entryPrice: 1.08,
      status: 'SETTLED',
      outcome: 'WIN',
      pnl: 45,
      openedAt: new Date().toISOString(),
    },
    {
      id: 'po1',
      platform: 'POCKET_OPTION',
      mode: 'PAPER',
      pair: 'GOLD OTC',
      direction: 'PUT',
      amount: 30,
      payoutPercent: 85,
      entryPrice: 2640,
      status: 'SETTLED',
      outcome: 'LOSS',
      pnl: -30,
      openedAt: new Date().toISOString(),
    },
  ];

  const summary = buildConsolidatedProfitSummary({
    bots,
    orders,
    externalTrades: ext,
    modeFilter: 'ALL',
  });

  assert.equal(summary.totalRealizedPnl, 180);
  assert.equal(summary.totalWins, 3);
  assert.equal(summary.totalLosses, 1);
  assert.equal(summary.overallWinRate, 75);
  assert.equal(summary.bestPlatform?.id, 'CRYPTO_FUTURES');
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
    externalTrades: [],
    modeFilter: 'DEMO',
  });
  assert.equal(demoSummary.totalRealizedPnl, 0);
  assert.equal(demoSummary.totalTrades, 0);
  assert.equal(demoSummary.totalWins, 0);
  assert.equal(demoSummary.totalLosses, 0);

  const paperSummary = buildConsolidatedProfitSummary({
    bots: [],
    orders,
    externalTrades: [],
    modeFilter: 'PAPER',
  });
  assert.equal(paperSummary.totalRealizedPnl, 171.13);
  assert.equal(paperSummary.totalTrades, 1);

  const liveSummary = buildConsolidatedProfitSummary({
    bots: [],
    orders,
    externalTrades: [],
    modeFilter: 'LIVE',
  });
  assert.equal(liveSummary.totalRealizedPnl, 50);
  assert.equal(liveSummary.totalTrades, 1);
});

