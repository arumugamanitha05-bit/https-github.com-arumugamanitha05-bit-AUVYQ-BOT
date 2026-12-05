import test from 'node:test';
import assert from 'node:assert/strict';
import { Candle } from '../types/trading';
import { analyzeBinaryMarket, detectBinaryCandlePatterns } from './binarySignalEngine';

function buildTrendCandles(direction: 'UP' | 'DOWN', count = 35): Candle[] {
  const candles: Candle[] = [];
  const baseTs = 1_795_700_000_000;
  let px = direction === 'UP' ? 1.08 : 1.12;
  for (let i = 0; i < count; i++) {
    const step = direction === 'UP' ? 0.0003 : -0.0003;
    const open = px;
    const close = px + step;
    const high = Math.max(open, close) + 0.0001;
    const low = Math.min(open, close) - 0.0001;
    candles.push({
      timestamp: baseTs + i * 60_000,
      open,
      high,
      low,
      close,
      volume: 120 + i,
    });
    px = close;
  }
  return candles;
}

test('detectBinaryCandlePatterns identifies Bullish Engulfing pattern', () => {
  const candles: Candle[] = [
    { timestamp: 1000, open: 1.091, high: 1.0912, low: 1.0898, close: 1.09, volume: 10 },
    { timestamp: 2000, open: 1.0897, high: 1.092, low: 1.0895, close: 1.0918, volume: 25 },
  ];
  const patterns = detectBinaryCandlePatterns(candles);
  assert.equal(patterns.length, 1);
  assert.equal(patterns[0].name, 'Bullish Engulfing');
  assert.equal(patterns[0].bias, 'BULLISH');
});

test('analyzeBinaryMarket produces CALL in strong uptrend and PUT in strong downtrend', () => {
  const upCandles = buildTrendCandles('UP');
  const upRes = analyzeBinaryMarket(upCandles);
  assert.equal(upRes.trend, 'UPTREND');
  assert.equal(upRes.emaAlignment, 'BULLISH');
  assert.equal(upRes.verdict, 'CALL');
  assert.ok(upRes.confidence >= 68);

  const downCandles = buildTrendCandles('DOWN');
  const downRes = analyzeBinaryMarket(downCandles);
  assert.equal(downRes.trend, 'DOWNTREND');
  assert.equal(downRes.emaAlignment, 'BEARISH');
  assert.equal(downRes.verdict, 'PUT');
  assert.ok(downRes.confidence >= 68);
});

test('analyzeBinaryMarket forces WAIT and flags isExtremeVolatility on abnormal panic spike candle', () => {
  const candles = buildTrendCandles('UP', 30);
  const last = candles[candles.length - 1];
  // Inject a violent 6x range spike candle at the end
  candles.push({
    timestamp: last.timestamp + 60_000,
    open: last.close,
    high: last.close + 0.004,
    low: last.close - 0.003,
    close: last.close + 0.001,
    volume: 950,
  });

  const res = analyzeBinaryMarket(candles);
  assert.equal(res.isExtremeVolatility, true);
  assert.ok(res.volatilityRatio >= 3.2);
  assert.equal(res.verdict, 'WAIT');
});

