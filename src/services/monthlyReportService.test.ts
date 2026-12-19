import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthlyClearReport,
  generateMonthlyBotsCSVContent,
  generateMonthlyFullCSVContent,
  generateMonthlySignalToSlCSVContent,
  generateMonthlyTradesCSVContent,
  getColomboMonthKey,
  listAvailableReportMonths,
} from './monthlyReportService';
import { BotModel, Order } from '../types/trading';
import { createDefaultScannerSingleBotState } from './scannerSingleBotEngine';
import { ExternalTradeRecord } from '../types/navigation';

test('getColomboMonthKey converts UTC timestamps accurately to Asia/Colombo month keys', () => {
  // 2026-11-30T19:00:00Z = 2026-12-01 00:30:00 IST (Sri Lanka UTC+5:30)
  assert.equal(getColomboMonthKey('2026-11-30T19:00:00.000Z'), '2026-12');
  assert.equal(getColomboMonthKey('2026-11-30T10:00:00.000Z'), '2026-11');
  assert.equal(getColomboMonthKey(''), '');
});

test('buildMonthlyClearReport aggregates Bot, Trade, and Signal-to-SL lifecycles into clean CSV sections', () => {
  const bots: BotModel[] = [
    {
      id: 'bot_fut_1',
      name: 'SOL Futures Profit Pro',
      pair: 'SOL/USDT',
      strategy: 'FUTURES_GRID',
      mode: 'PAPER',
      status: 'RUNNING',
      createdTime: '2026-12-01T06:00:00.000Z',
      totalPnL: 18.5,
      pnlPercent: 6.1,
      winCount: 2,
      lossCount: 1,
      tradesExecuted: 3,
      activeOrdersCount: 0,
      config: {
        investmentAmount: 300,
        leverage: 3,
        multiTpEnabled: true,
        tp1Percent: 3,
        tp2Percent: 6,
        tp3Percent: 10,
        stopLossPercent: 4,
      },
      logs: [],
    },
  ];

  const orders: Order[] = [
    {
      id: 'ord_entry_1',
      botId: 'bot_fut_1',
      symbol: 'SOL/USDT',
      side: 'BUY',
      type: 'MARKET',
      price: 150,
      amount: 6,
      total: 900,
      fee: 0.45,
      status: 'FILLED',
      timestamp: '2026-12-02T08:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      executionVenue: 'BINANCE_FUTURES_PAPER',
      reason: 'OPENED 3x ISOLATED LONG',
    },
    {
      id: 'ord_tp1_1',
      botId: 'bot_fut_1',
      symbol: 'SOL/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 151.5,
      amount: 2.1,
      total: 318.15,
      fee: 0.16,
      status: 'FILLED',
      timestamp: '2026-12-02T08:20:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      executionVenue: 'BINANCE_FUTURES_PAPER',
      outcome: 'WIN',
      pnl: 3.0,
      reason: 'TP1 Hit (+3% Margin ROI)',
    },
    {
      id: 'ord_besl_1',
      botId: 'bot_fut_1',
      symbol: 'SOL/USDT',
      side: 'SELL',
      type: 'STOP_LOSS',
      price: 150.4,
      amount: 3.9,
      total: 586.56,
      fee: 0.29,
      status: 'FILLED',
      timestamp: '2026-12-02T09:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      executionVenue: 'BINANCE_FUTURES_PAPER',
      outcome: 'WIN',
      pnl: 1.1,
      reason: 'Protected Breakeven SL exit after TP1',
    },
    // November order must be excluded from 2026-12 report
    {
      id: 'ord_nov',
      botId: 'bot_fut_1',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'STOP_LOSS',
      price: 89000,
      amount: 0.01,
      total: 890,
      fee: 0.4,
      status: 'FILLED',
      timestamp: '2026-11-15T10:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'LOSS',
      pnl: -12,
      reason: 'Stop-Loss',
    },
  ];

  const scannerState = createDefaultScannerSingleBotState();
  scannerState.status = 'RUNNING';
  scannerState.trades = [
    {
      id: 'sc_exit_sl',
      timestamp: '2026-12-04T11:30:00.000Z',
      symbol: 'ETH/USDT',
      marketType: 'FUTURES',
      side: 'LONG',
      stage: 'STOP_LOSS',
      price: 3150,
      quantity: 0,
      notionalUsd: 0,
      feeUsd: 0,
      pnlUsd: 0,
      outcome: 'LOSS',
      reason: '[SIGNAL ONLY] Stop-Loss triggered (-4%)',
      mode: 'SIGNAL_ONLY',
      venue: 'TELEGRAM_SIGNAL_ONLY',
      positionId: 'pos_eth_1',
      entryPrice: 3200,
      tp1Price: 3232,
      tp2Price: 3264,
      tp3Price: 3306,
      stopLossPrice: 3157,
      leverage: 3,
      scanScore: 84,
    },
    {
      id: 'sc_entry_eth',
      timestamp: '2026-12-04T10:00:00.000Z',
      symbol: 'ETH/USDT',
      marketType: 'FUTURES',
      side: 'LONG',
      stage: 'ENTRY',
      price: 3200,
      quantity: 0,
      notionalUsd: 0,
      feeUsd: 0,
      pnlUsd: 0,
      reason: '[SIGNAL ONLY · NO TRADE] Score 84 · Momentum breakout',
      mode: 'SIGNAL_ONLY',
      venue: 'TELEGRAM_SIGNAL_ONLY',
      positionId: 'pos_eth_1',
      entryPrice: 3200,
      tp1Price: 3232,
      tp2Price: 3264,
      tp3Price: 3306,
      stopLossPrice: 3157,
      leverage: 3,
      scanScore: 84,
    },
  ];

  const externalTrades: ExternalTradeRecord[] = [
    {
      id: 'ext_q_1',
      platform: 'QUOTEX',
      mode: 'PAPER',
      pair: 'EUR/USD',
      direction: 'CALL',
      amount: 25,
      payoutPercent: 88,
      entryPrice: 1.085,
      exitPrice: 1.086,
      status: 'SETTLED',
      outcome: 'WIN',
      pnl: 22,
      openedAt: '2026-12-03T07:00:00.000Z',
      closedAt: '2026-12-03T07:02:00.000Z',
      strategyTag: 'EMA_RSI_BINARY',
    },
  ];

  const months = listAvailableReportMonths({
    orders,
    bots,
    scannerTrades: scannerState.trades,
    externalTrades,
    now: new Date('2026-12-05T12:00:00.000Z'),
  });
  assert.deepEqual(months, ['2026-12', '2026-11']);

  const report = buildMonthlyClearReport({
    monthKey: '2026-12',
    modeFilter: 'ALL',
    bots,
    orders,
    scannerState,
    externalTrades,
    now: new Date('2026-12-05T12:00:00.000Z'),
  });

  assert.equal(report.monthKey, '2026-12');
  assert.equal(report.botSummaries.length, 2); // 1 Futures Bot + 1 Coin Scanner
  assert.equal(report.winsCount, 3); // 2 from futures + 1 from Quotex
  assert.equal(report.lossesCount, 1); // 1 from ETH scanner SL
  assert.equal(report.realizedPnlUsd, 26.1); // 3.0 + 1.1 + 22
  assert.equal(report.tpHitsCount, 2); // ord_tp1_1 + ext_q_1
  assert.equal(report.slHitsCount, 2); // ord_besl_1 + sc_exit_sl

  // Verify Signal-to-SL lifecycle rows paired properly
  const ethSignal = report.signalToSlRows.find((s) => s.signalId === 'pos_eth_1');
  assert.ok(ethSignal);
  assert.equal(ethSignal.source, 'COIN_SCANNER');
  assert.equal(ethSignal.entryPrice, 3200);
  assert.equal(ethSignal.slPrice, 3157);
  assert.equal(ethSignal.finalStatus, 'STOP_LOSS_HIT');
  assert.equal(ethSignal.outcome, 'LOSS');

  const solLifecycle = report.signalToSlRows.find((s) => s.signalId === 'ord_entry_1');
  assert.ok(solLifecycle);
  assert.equal(solLifecycle.tp1Hit, true);
  assert.equal(solLifecycle.finalStatus, 'BREAKEVEN_SL_EXIT');
  assert.equal(solLifecycle.netPnlUsd, 4.1);

  // Verify CSV generators include UTF-8 BOM and clear section data
  const fullCsv = generateMonthlyFullCSVContent(report);
  assert.ok(fullCsv.startsWith('\uFEFF'));
  assert.ok(fullCsv.includes('[SECTION 1] BOT MONTHLY SUMMARY'));
  assert.ok(fullCsv.includes('[SECTION 2] SIGNAL TO SL LIFECYCLE REPORT'));
  assert.ok(fullCsv.includes('[SECTION 3] ALL MONTHLY TRADES & ORDERS'));
  assert.ok(fullCsv.includes('"SOL Futures Profit Pro"'));
  assert.ok(fullCsv.includes('"pos_eth_1"'));
  assert.ok(fullCsv.includes('"STOP_LOSS_HIT"'));
  assert.ok(!fullCsv.includes('"ord_nov"'), 'November order must not appear in December CSV');

  assert.ok(generateMonthlyBotsCSVContent(report).includes('"SOL Futures Profit Pro"'));
  assert.ok(generateMonthlySignalToSlCSVContent(report).includes('"BREAKEVEN_SL_EXIT"'));
  assert.ok(generateMonthlyTradesCSVContent(report).includes('"ord_besl_1"'));
});
