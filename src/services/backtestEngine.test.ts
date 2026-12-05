import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutoGridBounds,
  formatBacktestTradesCsv,
  getCandleCountForPeriod,
  runConfiguredBacktest,
} from './backtestEngine';
import { Candle, StrategyType } from '../types/trading';

function makeOscillatingCandles(count = 80, base = 100, amplitude = 8): Candle[] {
  const start = Date.UTC(2026, 9, 1, 0, 0, 0);
  const candles: Candle[] = [];
  for (let i = 0; i < count; i++) {
    const wave = Math.sin(i * 0.45) * amplitude + i * 0.12;
    const prevWave = Math.sin(Math.max(0, i - 1) * 0.45) * amplitude + Math.max(0, i - 1) * 0.12;
    const open = Number((base + prevWave).toFixed(2));
    const close = Number((base + wave).toFixed(2));
    const high = Number((Math.max(open, close) + 1.8).toFixed(2));
    const low = Number(Math.max(1, Math.min(open, close) - 1.8).toFixed(2));
    candles.push({
      timestamp: start + i * 3600_000,
      open,
      high,
      low,
      close,
      volume: 100000 + i * 500,
    });
  }
  return candles;
}

function makeDowntrendThenRecoveryCandles(): Candle[] {
  const closes = [
    100, 100, 100, 100, 100, 100, 100, 100, 100, 100,
    99, 98, 96.5, 95, 93.5, 92, 91, 92.5, 94, 96, 98, 100, 102, 104,
  ];
  const start = Date.UTC(2026, 9, 10, 0, 0, 0);
  return closes.map((c, idx) => ({
    timestamp: start + idx * 3600_000,
    open: idx === 0 ? c : closes[idx - 1],
    high: c + 0.8,
    low: c - 0.8,
    close: c,
    volume: 50000,
  }));
}

test('getCandleCountForPeriod respects Binance 1000 cap and warmup padding', () => {
  assert.equal(getCandleCountForPeriod('7D', '1h'), 198);
  assert.equal(getCandleCountForPeriod('30D', '1h'), 750);
  assert.equal(getCandleCountForPeriod('180D', '15m'), 1000);
  assert.equal(getCandleCountForPeriod('7D', '1d'), 60);
});

test('runConfiguredBacktest handles insufficient candles gracefully without NaN', () => {
  const shortCandles = makeOscillatingCandles(10);
  const res = runConfiguredBacktest(
    {
      pair: 'BTC/USDT',
      strategy: 'GRID',
      period: '7D',
      interval: '1h',
      initialBalance: 10000,
      config: { investmentAmount: 5000 },
    },
    shortCandles,
    'BINANCE_LIVE'
  );
  assert.equal(res.totalTrades, 0);
  assert.equal(res.finalBalance, 10000);
  assert.equal(res.netProfit, 0);
  assert.equal(res.equityCurve.length, 10);
});

test('all 7 strategy types run deterministically and populate benchmark + trade records', () => {
  const candles = makeOscillatingCandles(100, 100, 9);
  const bounds = buildAutoGridBounds(candles, 100);
  const strategies: StrategyType[] = [
    'GRID',
    'DCA',
    'RSI_MOMENTUM',
    'MACD_CROSS',
    'AI_ADAPTIVE',
    'REAL_SMART_CONFLUENCE',
    'FUTURES_GRID',
  ];

  for (const strategy of strategies) {
    const res = runConfiguredBacktest(
      {
        pair: 'ETH/USDT',
        strategy,
        period: '30D',
        interval: '1h',
        initialBalance: 10000,
        feeRatePct: 0.1,
        slippagePct: 0.05,
        config: {
          investmentAmount: 5000,
          lowerPrice: bounds.lowerPrice,
          upperPrice: bounds.upperPrice,
          gridCount: 8,
          baseOrderSize: 1000,
          safetyOrderSize: 1000,
          maxSafetyOrders: 3,
          priceDeviation: 2,
          rsiPeriod: 14,
          rsiBuyThreshold: 45,
          rsiSellThreshold: 56,
          takeProfitPercent: 2.5,
          stopLossPercent: 4,
          trailingStopEnabled: true,
          trailingStopPercent: 1.2,
          trailingUpGridEnabled: true,
          leverage: 5,
          futuresSide: 'LONG',
          marginType: 'ISOLATED',
        },
      },
      candles,
      'BINANCE_LIVE'
    );

    assert.equal(res.pair, 'ETH/USDT');
    assert.equal(res.strategy, strategy);
    assert.ok(Number.isFinite(res.finalBalance));
    assert.ok(Number.isFinite(res.buyAndHoldRoiPercent ?? NaN));
    assert.ok(Number.isFinite(res.alphaPercent ?? NaN));
    assert.ok(res.equityCurve.length > 0);
    assert.ok(Array.isArray(res.trades));
  }
});

test('DCA accumulates safety orders during dip and exits in profit on recovery', () => {
  const candles = makeDowntrendThenRecoveryCandles();
  const res = runConfiguredBacktest(
    {
      pair: 'SOL/USDT',
      strategy: 'DCA',
      period: '7D',
      interval: '1h',
      initialBalance: 10000,
      feeRatePct: 0.1,
      slippagePct: 0,
      config: {
        investmentAmount: 6000,
        baseOrderSize: 1000,
        safetyOrderSize: 1000,
        maxSafetyOrders: 4,
        priceDeviation: 2.0,
        takeProfitPercent: 3.0,
        stopLossPercent: 0, // Spot Hold
        trailingStopEnabled: false,
      },
    },
    candles,
    'BINANCE_LIVE'
  );

  const buys = (res.trades || []).filter((t) => t.side === 'BUY');
  const sells = (res.trades || []).filter((t) => t.side === 'SELL');
  assert.ok(buys.length >= 2, 'Expected base order + at least 1 safety order');
  assert.ok(sells.length >= 1, 'Expected profitable TP exit on recovery');
  assert.ok(res.netProfit > 0, `Expected positive net profit, got ${res.netProfit}`);
});

test('stopLossPercent = 0 (Spot Hold) prevents stop-loss realization during temporary drawdown', () => {
  const candles = makeDowntrendThenRecoveryCandles();
  const res = runConfiguredBacktest(
    {
      pair: 'BTC/USDT',
      strategy: 'DCA',
      period: '7D',
      interval: '1h',
      initialBalance: 5000,
      config: {
        investmentAmount: 4000,
        baseOrderSize: 1000,
        safetyOrderSize: 1000,
        maxSafetyOrders: 2,
        priceDeviation: 2.5,
        takeProfitPercent: 3.0,
        stopLossPercent: 0,
      },
    },
    candles,
    'BINANCE_LIVE'
  );
  const stopLossTrades = (res.trades || []).filter((t) => t.reason.includes('Stop Loss'));
  assert.equal(stopLossTrades.length, 0);
});

test('FUTURES_GRID supports SHORT side and generates valid CSV export', () => {
  const candles = makeOscillatingCandles(70, 200, 12);
  const bounds = buildAutoGridBounds(candles, 200);
  const res = runConfiguredBacktest(
    {
      pair: 'ETH/USDT',
      strategy: 'FUTURES_GRID',
      period: '7D',
      interval: '1h',
      initialBalance: 5000,
      feeRatePct: 0.04,
      slippagePct: 0.05,
      config: {
        investmentAmount: 1000,
        lowerPrice: bounds.lowerPrice,
        upperPrice: bounds.upperPrice,
        gridCount: 6,
        leverage: 10,
        futuresSide: 'SHORT',
        marginType: 'ISOLATED',
        takeProfitPercent: 4,
        stopLossPercent: 3,
      },
    },
    candles,
    'BINANCE_LIVE'
  );

  assert.ok((res.trades || []).length > 0, 'Expected Futures SHORT trades');
  const firstEntry = (res.trades || [])[0];
  assert.equal(firstEntry.side, 'SHORT_ENTRY');

  const csv = formatBacktestTradesCsv(res);
  assert.ok(csv.startsWith('Trade #,Timestamp,Time,Side,Price'));
  assert.ok(csv.split('\n').length >= 2);
});

test('FUTURES_GRID AUTO mode opens SHORT entries during sustained downtrends and avoids same-bar re-entry', () => {
  const start = Date.UTC(2026, 10, 1, 0, 0, 0);
  const candles: Candle[] = [];
  for (let i = 0; i < 90; i++) {
    const close = Number((120 - i * 0.18 + Math.sin(i * 0.55) * 1.6).toFixed(2));
    const open = i === 0 ? 120 : candles[i - 1].close;
    candles.push({
      timestamp: start + i * 900_000,
      open,
      high: Number((Math.max(open, close) + 0.35).toFixed(2)),
      low: Number((Math.min(open, close) - 0.35).toFixed(2)),
      close,
      volume: 100000,
    });
  }

  const res = runConfiguredBacktest(
    {
      pair: 'BTC/USDT',
      strategy: 'FUTURES_GRID',
      period: '7D',
      interval: '15m',
      initialBalance: 500,
      config: {
        investmentAmount: 500,
        leverage: 3,
        futuresSide: undefined, // AUTO
        takeProfitPercent: 10,
        stopLossPercent: 4,
        trailingStopEnabled: true,
        trailingStopPercent: 0.6,
      },
    },
    candles,
    'BINANCE_LIVE'
  );

  const shortEntries = (res.trades || []).filter((t) => t.side === 'SHORT_ENTRY');
  const longEntries = (res.trades || []).filter((t) => t.side === 'LONG_ENTRY');
  assert.ok(shortEntries.length >= 1, 'Expected AUTO Futures to open SHORT entries in downtrend');
  assert.equal(longEntries.length, 0, 'Expected AUTO Futures NOT to open counter-trend LONGs during downtrend');

  for (let idx = 1; idx < (res.trades || []).length; idx++) {
    const prev = res.trades![idx - 1];
    const curr = res.trades![idx];
    if ((prev.side === 'LONG_EXIT' || prev.side === 'SHORT_EXIT') && (curr.side === 'LONG_ENTRY' || curr.side === 'SHORT_ENTRY')) {
      assert.ok(curr.barIndex > prev.barIndex, 'Must never re-enter on the exact same bar as an exit');
    }
  }
});
