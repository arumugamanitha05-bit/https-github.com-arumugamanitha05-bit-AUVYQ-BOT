import test from 'node:test';
import assert from 'node:assert/strict';
import { Candle, RealMarketAnalysisResult } from '../types/trading';
import { aggregateCandlesByMinutes } from './marketData';
import { analyzeRealMarket } from './realMarketAnalysisEngine';
import {
  CHART_ANALYSIS_TIMEFRAMES,
  summarizeMultiTimeframeConsensus,
} from './realMarketFeedService';

function buildSyntheticCandles(
  count: number,
  stepMinutes: number,
  direction: 'UP' | 'DOWN' | 'FLAT' = 'UP',
  basePrice = 100
): Candle[] {
  const startTs = Math.floor(Date.UTC(2026, 0, 1, 0, 0, 0) / (stepMinutes * 60_000)) * (stepMinutes * 60_000);
  const candles: Candle[] = [];
  let price = basePrice;

  for (let i = 0; i < count; i++) {
    const delta =
      direction === 'UP'
        ? 0.45 + (i % 3 === 0 ? 0.35 : -0.08)
        : direction === 'DOWN'
        ? -0.45 + (i % 3 === 0 ? -0.35 : 0.08)
        : (i % 2 === 0 ? 0.15 : -0.15);
    const open = price;
    const close = Math.max(1, Number((open + delta).toFixed(4)));
    const high = Number((Math.max(open, close) + 0.32).toFixed(4));
    const low = Number((Math.max(0.5, Math.min(open, close) - 0.28)).toFixed(4));
    candles.push({
      timestamp: startTs + i * stepMinutes * 60_000,
      open,
      high,
      low,
      close,
      volume: 120 + (i % 5) * 25,
    });
    price = close;
  }

  return candles;
}

test('aggregateCandlesByMinutes accurately merges 1m candles into true 2m OHLCV bars', () => {
  const t0 = Date.UTC(2026, 0, 1, 10, 0, 0);
  const oneMinCandles: Candle[] = [
    { timestamp: t0, open: 100, high: 103, low: 99, close: 102, volume: 10.5 },
    { timestamp: t0 + 60_000, open: 102, high: 105, low: 101, close: 104, volume: 14.25 },
    { timestamp: t0 + 120_000, open: 104, high: 104.5, low: 98, close: 99.5, volume: 20 },
    { timestamp: t0 + 180_000, open: 99.5, high: 101, low: 97.5, close: 100.5, volume: 5.5 },
  ];

  const twoMin = aggregateCandlesByMinutes(oneMinCandles, 2);

  assert.equal(twoMin.length, 2);
  assert.deepEqual(twoMin[0], {
    timestamp: t0,
    open: 100,
    high: 105,
    low: 99,
    close: 104,
    volume: 24.75,
  });
  assert.deepEqual(twoMin[1], {
    timestamp: t0 + 120_000,
    open: 104,
    high: 104.5,
    low: 97.5,
    close: 100.5,
    volume: 25.5,
  });
});

test('analyzeRealMarket evaluates all 5 chart timeframes (1m, 2m, 5m, 15m, 1h) cleanly', () => {
  const minuteMap: Record<(typeof CHART_ANALYSIS_TIMEFRAMES)[number], number> = {
    '1m': 1,
    '2m': 2,
    '5m': 5,
    '15m': 15,
    '1h': 60,
  };

  for (const tf of CHART_ANALYSIS_TIMEFRAMES) {
    const raw1m = tf === '2m' ? buildSyntheticCandles(160, 1, 'UP', 50_000) : [];
    const candles =
      tf === '2m'
        ? aggregateCandlesByMinutes(raw1m, 2)
        : buildSyntheticCandles(80, minuteMap[tf], 'UP', 50_000);

    const result = analyzeRealMarket({
      symbol: 'BTC/USDT',
      timeframe: tf,
      candles,
    });

    assert.equal(result.timeframe, tf);
    assert.equal(result.candleCount, 80);
    assert.ok(result.currentPrice > 50_000);
    assert.ok(result.overallScore >= -100 && result.overallScore <= 100);
    assert.ok(result.overallScore > 0, `Expected bullish score for uptrend on ${tf}, got ${result.overallScore}`);
    assert.ok(
      ['STRONG_BUY', 'BUY', 'NEUTRAL', 'SELL', 'STRONG_SELL'].includes(result.verdict)
    );
    assert.ok(Number.isFinite(result.indicators.rsi14));
    assert.ok(Number.isFinite(result.indicators.ema9));
    assert.ok(Number.isFinite(result.indicators.ema21));
    assert.ok(result.technicalStructure.nearestSupport > 0);
    assert.ok(result.technicalStructure.nearestResistance >= result.technicalStructure.nearestSupport);
  }
});

test('summarizeMultiTimeframeConsensus computes scalp (1m-5m), swing (15m-1h), and overall bias', () => {
  const makeSnapshot = (
    timeframe: (typeof CHART_ANALYSIS_TIMEFRAMES)[number],
    overallScore: number,
    verdict: RealMarketAnalysisResult['verdict']
  ): RealMarketAnalysisResult => {
    const base = analyzeRealMarket({
      symbol: 'ETH/USDT',
      timeframe,
      candles: buildSyntheticCandles(40, 1, overallScore >= 0 ? 'UP' : 'DOWN', 2500),
    });
    return { ...base, timeframe, overallScore, verdict };
  };

  // Bullish scalp (1m, 2m, 5m) + Bearish swing (15m, 1h)
  const mixed = [
    makeSnapshot('1m', 40, 'BUY'),
    makeSnapshot('2m', 50, 'STRONG_BUY'),
    makeSnapshot('5m', 30, 'BUY'),
    makeSnapshot('15m', -30, 'SELL'),
    makeSnapshot('1h', -40, 'SELL'),
  ];

  const mixedConsensus = summarizeMultiTimeframeConsensus(mixed);
  assert.equal(mixedConsensus.bullishCount, 3);
  assert.equal(mixedConsensus.bearishCount, 2);
  assert.equal(mixedConsensus.neutralCount, 0);
  assert.equal(mixedConsensus.shortTermBias, 'BULLISH');
  assert.equal(mixedConsensus.swingBias, 'BEARISH');
  assert.equal(mixedConsensus.avgScore, 10);
  assert.equal(mixedConsensus.verdict, 'NEUTRAL');

  // All 5 timeframes strongly bullish
  const allBullish = CHART_ANALYSIS_TIMEFRAMES.map((tf) => makeSnapshot(tf, 45, 'STRONG_BUY'));
  const bullConsensus = summarizeMultiTimeframeConsensus(allBullish);
  assert.equal(bullConsensus.bullishCount, 5);
  assert.equal(bullConsensus.bearishCount, 0);
  assert.equal(bullConsensus.shortTermBias, 'BULLISH');
  assert.equal(bullConsensus.swingBias, 'BULLISH');
  assert.equal(bullConsensus.verdict, 'STRONG_BUY');
});
