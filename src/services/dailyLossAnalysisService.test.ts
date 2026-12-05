import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyLossAnalysis,
  classifyOrderLossCause,
} from './dailyLossAnalysisService';
import { BotModel, DailyLossProtection, Order } from '../types/trading';

const NOW = new Date('2026-11-21T10:30:00.000Z');
const TODAY = '2026-11-21';

function makeProtection(overrides: Partial<DailyLossProtection> = {}): DailyLossProtection {
  return {
    enabled: true,
    maxLossesPerDay: 3,
    currentDayLosses: 0,
    consecutiveLosses: 0,
    consecutiveLossLimit: 3,
    autoPauseBots: true,
    lastLossDate: TODAY,
    isCircuitBreakerTripped: false,
    ...overrides,
  };
}

function makeBot(overrides: Partial<BotModel> = {}): BotModel {
  return {
    id: 'bot_1',
    name: 'SOL Grid Alpha',
    pair: 'SOL/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    mode: 'PAPER',
    status: 'PAUSED',
    createdTime: `${TODAY}T01:00:00.000Z`,
    totalPnL: -25,
    pnlPercent: -5,
    winCount: 1,
    lossCount: 2,
    tradesExecuted: 3,
    activeOrdersCount: 0,
    config: { investmentAmount: 500, stopLossPercent: 2, takeProfitPercent: 3 },
    logs: [],
    ...overrides,
  };
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord_1',
    botId: 'bot_1',
    symbol: 'SOL/USDT',
    side: 'SELL',
    type: 'STOP_LOSS',
    price: 142.5,
    amount: 2,
    total: 285,
    fee: 0.28,
    status: 'FILLED',
    timestamp: `${TODAY}T08:15:00.000Z`,
    isDemo: true,
    mode: 'PAPER',
    outcome: 'LOSS',
    pnl: -14.2,
    reason: '[RISK PROTECTION] Stop-Loss hit at $142.50',
    ...overrides,
  };
}

test('classifyOrderLossCause distinguishes Stop-Loss, Liquidation, Quick Sell, Fee Drag, and Signal Reversal', () => {
  assert.equal(
    classifyOrderLossCause(makeOrder({ type: 'STOP_LOSS', reason: '[RISK PROTECTION] Stop-Loss hit' })),
    'STOP_LOSS_HIT'
  );
  assert.equal(
    classifyOrderLossCause(
      makeOrder({
        type: 'STOP_LOSS',
        side: 'BUY',
        reason: '🔥 [PAPER FUTURES 5x SHORT] Liquidation Guard triggered (Liq $98,200)',
      })
    ),
    'LIQUIDATION'
  );
  assert.equal(
    classifyOrderLossCause(
      makeOrder({
        type: 'MARKET',
        reason: '⚡ [QUICK SELL] Closed spot position manually',
      })
    ),
    'MANUAL_QUICK_SELL'
  );
  assert.equal(
    classifyOrderLossCause(
      makeOrder({
        type: 'MARKET',
        pnl: -1.0,
        fee: 0.45,
        slippageCostUsdt: 0.25,
        reason: 'Grid exit fill below entry',
      })
    ),
    'FEE_SLIPPAGE_DRAG'
  );
  assert.equal(
    classifyOrderLossCause(
      makeOrder({
        type: 'MARKET',
        pnl: -9.5,
        fee: 0.2,
        reason: '[STRATEGY SIGNAL] Bearish reversal exit',
      })
    ),
    'SIGNAL_REVERSAL'
  );
});

test('buildDailyLossAnalysis ranks root causes, impacted pairs/bots, and worst trade when circuit breaker trips', () => {
  const bots: BotModel[] = [
    makeBot({ id: 'bot_spot', name: 'SOL Spot Runner', pair: 'SOL/USDT', strategy: 'REAL_SMART_CONFLUENCE' }),
    makeBot({ id: 'bot_fut', name: 'BTC Futures 5x', pair: 'BTC/USDT', strategy: 'FUTURES_GRID' }),
  ];

  const orders: Order[] = [
    // Yesterday's loss should be ignored
    makeOrder({
      id: 'ord_old',
      botId: 'bot_spot',
      timestamp: '2026-11-20T22:00:00.000Z',
      pnl: -99,
    }),
    // Today winning trade should not count as a loss
    makeOrder({
      id: 'ord_win',
      botId: 'bot_spot',
      timestamp: `${TODAY}T07:00:00.000Z`,
      type: 'TAKE_PROFIT',
      outcome: 'WIN',
      pnl: 18,
      reason: 'Take profit reached',
    }),
    // Loss 1: Spot Stop-Loss on SOL
    makeOrder({
      id: 'ord_loss_1',
      botId: 'bot_spot',
      symbol: 'SOL/USDT',
      type: 'STOP_LOSS',
      timestamp: `${TODAY}T08:10:00.000Z`,
      pnl: -12.5,
      fee: 0.35,
      slippageCostUsdt: 0.15,
      reason: '[RISK PROTECTION] Stop-Loss hit at $142.50',
    }),
    // Loss 2: Futures Short Liquidation (side === 'BUY'!) on BTC
    makeOrder({
      id: 'ord_loss_2',
      botId: 'bot_fut',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'STOP_LOSS',
      timestamp: `${TODAY}T08:45:00.000Z`,
      pnl: -30.0,
      fee: 0.5,
      slippageCostUsdt: 0.2,
      reason: '🔥 [PAPER FUTURES 5x SHORT] Liquidation Guard triggered (Liq $94,200)',
    }),
    // Loss 3: Spot Quick Sell on SOL
    makeOrder({
      id: 'ord_loss_3',
      botId: 'bot_spot',
      symbol: 'SOL/USDT',
      type: 'MARKET',
      timestamp: `${TODAY}T09:15:00.000Z`,
      pnl: -5.5,
      fee: 0.25,
      slippageCostUsdt: 0.05,
      reason: '⚡ [QUICK SELL] Immediate exit requested',
    }),
  ];

  const report = buildDailyLossAnalysis({
    bots,
    orders,
    dailyLossProtection: makeProtection({
      currentDayLosses: 3,
      maxLossesPerDay: 3,
      isCircuitBreakerTripped: true,
      trippedMode: 'PAPER',
      trippedReason: 'Daily loss limit reached (3/3)',
    }),
    mode: 'PAPER',
    language: 'en',
    now: NOW,
  });

  assert.equal(report.isCircuitBreakerTripped, true);
  assert.equal(report.losingOrdersCount, 3);
  assert.equal(report.currentDayLosses, 3);
  assert.equal(report.totalRealizedLossUsd, 48);
  assert.equal(report.totalFeesUsd, 1.1);
  assert.equal(report.totalSlippageUsd, 0.4);
  assert.equal(report.worstTrade?.orderId, 'ord_loss_2');
  assert.equal(report.causes[0].category, 'LIQUIDATION');
  assert.equal(report.impactedPairs[0].label, 'BTC/USDT');
  assert.equal(report.impactedPairs[1].label, 'SOL/USDT');
  assert.equal(report.impactedBots[0].label, 'BTC Futures 5x');
  assert.ok(report.recommendations.some((r) => r.id === 'rec-futures-lev'));
  assert.match(report.headline, /Daily loss limit \(3\/3\) triggered/i);
});

test('buildDailyLossAnalysis handles simulated test circuit breaker trip without real order records', () => {
  const report = buildDailyLossAnalysis({
    bots: [makeBot()],
    orders: [],
    dailyLossProtection: makeProtection({
      currentDayLosses: 3,
      maxLossesPerDay: 3,
      isCircuitBreakerTripped: true,
      trippedReason: 'Simulated Circuit Breaker test',
    }),
    mode: 'PAPER',
    language: 'ta',
    now: NOW,
  });

  assert.equal(report.isCircuitBreakerTripped, true);
  assert.equal(report.currentDayLosses, 3);
  assert.equal(report.losingOrdersCount, 0);
  assert.equal(report.simulatedLossesCount, 3);
  assert.equal(report.causes[0].category, 'SIMULATED_OR_MANUAL');
  assert.equal(report.causes[0].count, 3);
  assert.match(report.headline, /Test Simulate Loss/);
  assert.ok(report.recommendations.some((r) => r.id === 'rec-sim-reset'));
});

test('buildDailyLossAnalysis reports healthy baseline when zero losses today', () => {
  const report = buildDailyLossAnalysis({
    bots: [makeBot({ status: 'RUNNING' })],
    orders: [],
    dailyLossProtection: makeProtection({ currentDayLosses: 0, isCircuitBreakerTripped: false }),
    mode: 'PAPER',
    language: 'en',
    now: NOW,
  });

  assert.equal(report.currentDayLosses, 0);
  assert.equal(report.totalRealizedLossUsd, 0);
  assert.equal(report.causes.length, 0);
  assert.equal(report.recommendations.length, 0);
  assert.match(report.headline, /Zero losing trades recorded today/i);
});
