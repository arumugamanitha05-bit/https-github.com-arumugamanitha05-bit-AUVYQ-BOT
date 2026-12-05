import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTodayBotReport,
  formatTodayBotReportText,
} from './dailyBotReportService';
import { BotModel, CryptoTicker, Order } from '../types/trading';

test('buildTodayBotReport aggregates today running bots, closed wins/losses, open unrealized PnL, and formats Tamil report', () => {
  const fixedNow = new Date('2026-11-20T12:00:00.000Z');
  const bots: BotModel[] = [
    {
      id: 'bot_1',
      name: 'BTC Smart Spot',
      pair: 'BTC/USDT',
      strategy: 'REAL_SMART_CONFLUENCE',
      mode: 'PAPER',
      status: 'RUNNING',
      createdTime: '2026-11-20T06:00:00.000Z',
      totalPnL: 18.5,
      pnlPercent: 3.7,
      winCount: 1,
      lossCount: 0,
      tradesExecuted: 2,
      activeOrdersCount: 1,
      openPosition: {
        id: 'pos_1',
        botId: 'bot_1',
        symbol: 'BTC/USDT',
        baseAsset: 'BTC',
        quoteAsset: 'USDT',
        quantity: 0.01,
        entryPrice: 90000,
        entryTotal: 900,
        entryFee: 0.9,
        openedAt: '2026-11-20T10:00:00.000Z',
        entryOrderId: 'ord_today_buy',
        mode: 'PAPER',
      },
      config: { investmentAmount: 1000, takeProfitPercent: 3, stopLossPercent: 2 },
      logs: [{ id: 'l1', timestamp: '10:00:00', level: 'SUCCESS', message: 'Entered BTC/USDT Spot' }],
    },
    {
      id: 'bot_2',
      name: 'ETH Paused Bot',
      pair: 'ETH/USDT',
      strategy: 'DCA',
      mode: 'PAPER',
      status: 'PAUSED',
      pausedBy: 'CIRCUIT_BREAKER',
      pauseReason: '3 losses reached',
      createdTime: '2026-11-18T06:00:00.000Z',
      totalPnL: -5,
      pnlPercent: -1,
      winCount: 0,
      lossCount: 1,
      tradesExecuted: 1,
      activeOrdersCount: 0,
      config: { investmentAmount: 500 },
      logs: [],
    },
  ];

  const orders: Order[] = [
    {
      id: 'ord_today_buy',
      botId: 'bot_1',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'MARKET',
      price: 90000,
      amount: 0.01,
      total: 900,
      fee: 0.9,
      status: 'FILLED',
      timestamp: '2026-11-20T08:00:00.000Z',
      isDemo: false,
      mode: 'PAPER',
      outcome: 'ENTRY',
    },
    {
      id: 'ord_today_win',
      botId: 'bot_1',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 91850,
      amount: 0.01,
      total: 918.5,
      fee: 0.92,
      status: 'FILLED',
      timestamp: '2026-11-20T09:30:00.000Z',
      isDemo: false,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 18.5,
    },
    {
      id: 'ord_yesterday',
      botId: 'bot_2',
      symbol: 'ETH/USDT',
      side: 'SELL',
      type: 'STOP_LOSS',
      price: 3000,
      amount: 0.1,
      total: 300,
      fee: 0.3,
      status: 'FILLED',
      timestamp: '2026-11-19T22:00:00.000Z',
      isDemo: false,
      mode: 'PAPER',
      outcome: 'LOSS',
      pnl: -5,
    },
  ];

  const tickers: CryptoTicker[] = [
    {
      symbol: 'BTC/USDT',
      name: 'Bitcoin',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      price: 91000,
      change24h: 2.1,
      high24h: 92000,
      low24h: 88000,
      volume24h: 1000000,
      sparkline: [89000, 90000, 91000],
    },
  ];

  const report = buildTodayBotReport({
    bots,
    orders,
    tickers,
    modeScope: 'PAPER',
    dailyLossProtection: {
      enabled: true,
      maxLossesPerDay: 3,
      currentDayLosses: 1,
      consecutiveLosses: 1,
      consecutiveLossLimit: 3,
      autoPauseBots: true,
      lastLossDate: '2026-11-20',
      isCircuitBreakerTripped: false,
    },
    now: fixedNow,
  });

  assert.equal(report.todayKey, '2026-11-20');
  assert.equal(report.totalBots, 2);
  assert.equal(report.runningBotsCount, 1);
  assert.equal(report.pausedBotsCount, 1);
  assert.equal(report.openPositionsCount, 1);
  assert.equal(report.todayTotalExecutions, 2);
  assert.equal(report.todayBuyEntries, 1);
  assert.equal(report.todayWins, 1);
  assert.equal(report.todayLosses, 0);
  assert.equal(report.todayRealizedPnl, 18.5);
  assert.ok(Math.abs(report.totalUnrealizedPnl - 9.1) < 1e-6);

  const tamilText = formatTodayBotReportText(report, 'ta');
  assert.match(tamilText, /இன்றைய பாட் செயல்பாட்டு அறிக்கை/);
  assert.match(tamilText, /BTC Smart Spot/);
  assert.match(tamilText, /இயங்கும் \(RUNNING\): 1/);
});
