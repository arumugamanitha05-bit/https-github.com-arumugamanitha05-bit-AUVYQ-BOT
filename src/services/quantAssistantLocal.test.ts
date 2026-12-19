import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLocalQuantAssistantPayload,
  computeQuantAssistantTradeStats,
} from './quantAssistantLocal';
import { BotModel, Order } from '../types/trading';

function makeBot(id: string, name: string, tradesExecuted: number, pnl: number): BotModel {
  return {
    id,
    name,
    pair: 'ETH/USDT',
    strategy: 'GRID',
    mode: 'PAPER',
    status: 'PAUSED',
    createdTime: '2026-12-01T00:00:00Z',
    totalPnL: pnl,
    pnlPercent: 0.4,
    winCount: tradesExecuted,
    lossCount: 0,
    tradesExecuted,
    activeOrdersCount: 0,
    config: { investmentAmount: 200 },
    logs: [],
  };
}

function makeOrder(id: string, outcome: 'WIN' | 'LOSS' | 'OPEN', pnl?: number, venue?: string): Order {
  return {
    id,
    botId: 'b_eth',
    symbol: 'ETH/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 2100,
    amount: 0.1,
    total: 210,
    fee: 0.2,
    status: 'FILLED',
    timestamp: '2026-12-02T00:00:00Z',
    isDemo: false,
    mode: 'PAPER',
    outcome,
    pnl,
    executionVenue: venue,
  };
}

test('computeQuantAssistantTradeStats aggregates all orders, bots, and scanner signals accurately', () => {
  const bots = [
    makeBot('b_zero', 'Zero Trade Bot', 0, 0),
    makeBot('b_eth', 'Auto ETH GRID Spot', 6, 0.8),
    makeBot('b_zec', 'Auto ZEC GRID Spot', 2, 0.34),
  ];
  const orders = [
    makeOrder('o1', 'OPEN', undefined),
    makeOrder('o2', 'WIN', 0.8),
    makeOrder('o3', 'WIN', 0.34),
    makeOrder('o4', 'LOSS', -0.25, 'PAPER_FUTURES_ISOLATED'),
  ];

  const stats = computeQuantAssistantTradeStats({
    bots,
    orders,
    mode: 'PAPER',
    futuresBalance: 4850,
    scannerAccounting: {
      entryCount: 15,
      tp1Count: 4,
      tp2Count: 2,
      tp3Count: 1,
      totalTpHits: 7,
      slCount: 3,
      beSlCount: 1,
      expiredCount: 0,
      manualCloseCount: 0,
      closedSignalCount: 5,
      openWatchCount: 10,
      openAfterTp1Count: 3,
      openWaitingTp1Count: 7,
      unaccountedLegacyCount: 0,
      latestTelegramStatus: 'POSTED',
      latestTelegramMessage: 'ok',
    },
  });

  assert.equal(stats.totalBotsCount, 3);
  assert.equal(stats.totalBotTradesExecuted, 8);
  assert.equal(stats.totalBotPnl, 1.14);
  assert.equal(stats.modeOrdersCount, 4);
  assert.equal(stats.spotOrdersCount, 3);
  assert.equal(stats.futuresOrdersCount, 1);
  assert.equal(stats.winOrdersCount, 2);
  assert.equal(stats.lossOrdersCount, 1);
  assert.equal(stats.realizedOrdersPnl, 0.89);
  assert.equal(stats.scannerSignalsCount, 15);
  assert.equal(stats.scannerTpHits, 7);
});

test('buildLocalQuantAssistantPayload answers Tamil trade count question directly without pushing unrelated Grid deploy', () => {
  const bots = [
    makeBot('b_pepe', 'Auto PEPE Uptrend Spot', 0, 0),
    makeBot('b_near', 'Auto NEAR Uptrend Spot', 0, 0),
    makeBot('b_eth', 'Auto ETH GRID Spot', 6, 0.8),
    makeBot('b_zec', 'Auto ZEC GRID Spot', 2, 0.34),
  ];
  const orders = [
    makeOrder('o1', 'WIN', 0.8),
    makeOrder('o2', 'WIN', 0.34),
  ];
  const tradeStats = computeQuantAssistantTradeStats({
    bots,
    orders,
    mode: 'PAPER',
    futuresBalance: 5000,
  });

  const payload = buildLocalQuantAssistantPayload({
    message: 'Total எத்தனை trade நடந்திருக்கு',
    effectiveLang: 'ta',
    tickers: [{ symbol: 'BTC/USDT', price: 47237.43, change24h: -6.46 }],
    bots,
    mode: 'PAPER',
    activeBalance: 465,
    tradeStats,
  });

  assert.equal(payload.suggestedBot.shouldSuggest, false);
  assert.ok(payload.reply.includes('மொத்த வர்த்தக கணக்கு (PAPER Mode)'));
  assert.ok(payload.reply.includes('பதிவான ஆர்டர்கள் (Executed Orders): 2'));
  assert.ok(payload.reply.includes('பாட்களின் மொத்த டிரேடுகள்: 8 trades (4 பாட்கள்'));
  assert.ok(payload.reply.includes('Auto ETH GRID Spot'));
  assert.ok(!payload.reply.includes('8 Grid நிலைகள்'));
});

test('computeQuantAssistantTradeStats builds accurate lossForensics with losing bots, profitable bots, and Circuit Breaker state', () => {
  const losingBot: BotModel = {
    ...makeBot('b_trx', 'Auto TRX 2x Futures', 3, -23.27),
    strategy: 'FUTURES_GRID',
    winCount: 0,
    lossCount: 2,
    status: 'PAUSED',
    pausedBy: 'TRADE_COMPLETE',
    pauseReason: 'Auto-paused after Loss close (-$11.33 USDT)',
    logs: [
      {
        id: 'l1',
        timestamp: '2026-12-11T09:00:00Z',
        level: 'ERROR',
        message: '🛑 [2x LONG CLOSED] Mandatory Stop-Loss (-3.5% Margin ROI guard) @ $0.261 · Net $-11.33',
      },
    ],
  };

  const winningBot: BotModel = {
    ...makeBot('b_pie', 'Auto PIEVERSE 5x Futures', 5, 224.21),
    strategy: 'FUTURES_GRID',
    winCount: 3,
    lossCount: 0,
    status: 'PAUSED',
    pausedBy: 'TRADE_COMPLETE',
    pauseReason: 'Auto-paused after Profit close (+$221.69 USDT)',
  };

  const bots = [losingBot, winningBot];
  const orders = [
    {
      ...makeOrder('o_loss', 'LOSS', -11.33, 'PAPER_FUTURES_ISOLATED'),
      symbol: 'TRX/USDT',
      reason: 'Mandatory Stop-Loss (-3.5% Margin ROI guard)',
    },
    {
      ...makeOrder('o_win', 'WIN', 221.69, 'PAPER_FUTURES_ISOLATED'),
      symbol: 'PIEVERSE/USDT',
      reason: 'TP3 Final Target Hit',
    },
  ];

  const stats = computeQuantAssistantTradeStats({
    bots,
    orders,
    mode: 'PAPER',
    dailyLossProtection: {
      currentDayLosses: 3,
      maxLossesPerDay: 3,
      isCircuitBreakerTripped: true,
    },
  });

  assert.ok(stats.lossForensics);
  assert.equal(stats.lossForensics.losingBots.length, 1);
  assert.equal(stats.lossForensics.losingBots[0].name, 'Auto TRX 2x Futures');
  assert.equal(stats.lossForensics.losingBots[0].totalPnL, -23.27);
  assert.equal(stats.lossForensics.profitableBots.length, 1);
  assert.equal(stats.lossForensics.profitableBots[0].name, 'Auto PIEVERSE 5x Futures');
  assert.equal(stats.lossForensics.profitableBots[0].totalPnL, 224.21);
  assert.equal(stats.lossForensics.circuitBreakerTripped, true);
  assert.equal(stats.lossForensics.recentLossOrders.length, 1);
  assert.equal(stats.lossForensics.recentLossOrders[0].symbol, 'TRX/USDT');
});

test('buildLocalQuantAssistantPayload answers Continues lost reason என்ன with factual forensic loss audit', () => {
  const losingBot: BotModel = {
    ...makeBot('b_trx', 'Auto TRX 2x Futures', 3, -23.27),
    strategy: 'FUTURES_GRID',
    winCount: 0,
    lossCount: 2,
    status: 'PAUSED',
    pausedBy: 'TRADE_COMPLETE',
    pauseReason: 'Auto-paused after Loss close (-$11.33 USDT)',
    logs: [
      {
        id: 'l1',
        timestamp: '2026-12-11T09:00:00Z',
        level: 'ERROR',
        message: '🛑 [2x LONG CLOSED] Mandatory Stop-Loss (-3.5% Margin ROI guard) @ $0.261 · Net $-11.33',
      },
    ],
  };

  const profitableBot: BotModel = {
    ...makeBot('b_pie', 'Auto PIEVERSE 5x Futures', 5, 224.21),
    strategy: 'FUTURES_GRID',
    winCount: 3,
    lossCount: 0,
    status: 'PAUSED',
    pausedBy: 'TRADE_COMPLETE',
    pauseReason: 'Auto-paused after Profit close (+$221.69 USDT)',
  };

  const bots = [losingBot, profitableBot];
  const orders = [
    {
      ...makeOrder('o_loss', 'LOSS', -11.33, 'PAPER_FUTURES_ISOLATED'),
      symbol: 'TRX/USDT',
      reason: 'Mandatory Stop-Loss (-3.5% Margin ROI guard)',
    },
  ];

  const tradeStats = computeQuantAssistantTradeStats({
    bots,
    orders,
    mode: 'PAPER',
    dailyLossProtection: {
      currentDayLosses: 3,
      maxLossesPerDay: 3,
      isCircuitBreakerTripped: true,
    },
  });

  const payload = buildLocalQuantAssistantPayload({
    message: 'Continues lost  reason என்ன',
    effectiveLang: 'ta',
    tickers: [{ symbol: 'BTC/USDT', price: 47237.43, change24h: -4.32 }],
    bots,
    mode: 'PAPER',
    activeBalance: 465,
    tradeStats,
  });

  assert.equal(payload.sentiment, 'CAUTION');
  assert.equal(payload.suggestedBot.shouldSuggest, false);
  assert.ok(payload.reply.includes('அனுபவமிக்க ஆசிரியர் மற்றும் சீனியர் ட்ரேடராக'));
  assert.ok(payload.reply.includes('Stop-Loss பாதுகாப்பு கவசம் இயங்கியது'));
  assert.ok(payload.reply.includes('Circuit Breaker'));
  assert.ok(payload.reply.includes('Auto TRX 2x Futures'));
  assert.ok(payload.reply.includes('Auto PIEVERSE 5x Futures'));
  assert.ok(payload.reply.includes('moveSlOnTp1'));
});

