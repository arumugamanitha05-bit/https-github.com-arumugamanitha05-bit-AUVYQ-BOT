import {
  Candle,
  CandlestickPatternSignal,
  FundamentalMetricsData,
  InstitutionalSentimentData,
  MarketAnalysisVerdict,
  MarketStructureSnapshot,
  OrderBookSnapshot,
  RealMarketAnalysisResult,
  TechnicalIndicatorsSnapshot,
  TimeframeOption,
} from '../types/trading';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round(val: number, decimals: number = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function computeEMA(values: number[], period: number): number[] {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema: number[] = [values[0]];
  for (let i = 1; i < values.length; i++) {
    ema.push(values[i] * k + ema[i - 1] * (1 - k));
  }
  return ema;
}

/**
 * Wilder's smoothed RSI (14-period standard)
 */
export function computeRSI(closes: number[], period: number = 14): number {
  if (closes.length < 2) return 50;
  const effectivePeriod = Math.min(period, closes.length - 1);
  let gains = 0;
  let losses = 0;

  for (let i = 1; i <= effectivePeriod; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }

  let avgGain = gains / effectivePeriod;
  let avgLoss = losses / effectivePeriod;

  for (let i = effectivePeriod + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (effectivePeriod - 1) + g) / effectivePeriod;
    avgLoss = (avgLoss * (effectivePeriod - 1) + l) / effectivePeriod;
  }

  if (avgLoss === 0) return avgGain === 0 ? 50 : 95;
  const rs = avgGain / avgLoss;
  return round(100 - 100 / (1 + rs), 2);
}

/**
 * MACD (12, 26, 9) with Signal Line crossover detection
 */
export function computeMACD(closes: number[]): {
  macdLine: number;
  signalLine: number;
  histogram: number;
  crossover: 'BULLISH_CROSS' | 'BEARISH_CROSS' | 'NONE';
} {
  if (closes.length < 2) {
    return { macdLine: 0, signalLine: 0, histogram: 0, crossover: 'NONE' };
  }
  const ema12 = computeEMA(closes, 12);
  const ema26 = computeEMA(closes, 26);
  const macdSeries = closes.map((_, i) => ema12[i] - ema26[i]);
  const signalSeries = computeEMA(macdSeries, 9);

  const lastIdx = macdSeries.length - 1;
  const prevIdx = Math.max(0, lastIdx - 1);

  const macdLine = macdSeries[lastIdx];
  const signalLine = signalSeries[lastIdx];
  const histogram = macdLine - signalLine;

  const prevHist = macdSeries[prevIdx] - signalSeries[prevIdx];
  let crossover: 'BULLISH_CROSS' | 'BEARISH_CROSS' | 'NONE' = 'NONE';
  if (prevHist <= 0 && histogram > 0) crossover = 'BULLISH_CROSS';
  else if (prevHist >= 0 && histogram < 0) crossover = 'BEARISH_CROSS';

  return {
    macdLine: round(macdLine, 6),
    signalLine: round(signalLine, 6),
    histogram: round(histogram, 6),
    crossover,
  };
}

export function computeBollingerBands(
  closes: number[],
  period: number = 20,
  stdMult: number = 2
): {
  upper: number;
  middle: number;
  lower: number;
  bandwidthPct: number;
  percentB: number;
} {
  const slice = closes.slice(-Math.min(period, closes.length));
  if (slice.length === 0) {
    return { upper: 0, middle: 0, lower: 0, bandwidthPct: 0, percentB: 0.5 };
  }
  const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
  const variance = slice.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / slice.length;
  const sd = Math.sqrt(variance);
  const upper = mean + stdMult * sd;
  const lower = Math.max(0, mean - stdMult * sd);
  const lastPrice = slice[slice.length - 1];
  const bandwidthPct = mean > 0 ? ((upper - lower) / mean) * 100 : 0;
  const percentB = upper > lower ? (lastPrice - lower) / (upper - lower) : 0.5;

  return {
    upper: round(upper, 6),
    middle: round(mean, 6),
    lower: round(lower, 6),
    bandwidthPct: round(bandwidthPct, 2),
    percentB: round(percentB, 3),
  };
}

export function computeVWAP(candles: Candle[]): number {
  if (candles.length === 0) return 0;
  let pvSum = 0;
  let volSum = 0;
  for (const c of candles) {
    const typical = (c.high + c.low + c.close) / 3;
    const v = Math.max(0, c.volume);
    pvSum += typical * v;
    volSum += v;
  }
  return volSum > 0 ? round(pvSum / volSum, 6) : candles[candles.length - 1].close;
}

export function computeATR(candles: Candle[], period: number = 14): { atr: number; atrPct: number } {
  if (candles.length < 2) return { atr: 0, atrPct: 0 };
  const trs: number[] = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    trs.push(tr);
  }
  const slice = trs.slice(-Math.min(period, trs.length));
  const atr = slice.reduce((a, b) => a + b, 0) / slice.length;
  const lastClose = candles[candles.length - 1].close || 1;
  return {
    atr: round(atr, 6),
    atrPct: round((atr / lastClose) * 100, 3),
  };
}

export function computeStochastic(candles: Candle[], kPeriod: number = 14, dPeriod: number = 3): { k: number; d: number } {
  if (candles.length < 3) return { k: 50, d: 50 };
  const kValues: number[] = [];
  for (let i = Math.max(0, candles.length - dPeriod - 2); i < candles.length; i++) {
    const start = Math.max(0, i - kPeriod + 1);
    const win = candles.slice(start, i + 1);
    const hh = Math.max(...win.map((c) => c.high));
    const ll = Math.min(...win.map((c) => c.low));
    const denom = hh - ll;
    const rawK = denom > 0 ? ((candles[i].close - ll) / denom) * 100 : 50;
    kValues.push(rawK);
  }
  const k = kValues[kValues.length - 1] ?? 50;
  const dSlice = kValues.slice(-dPeriod);
  const d = dSlice.reduce((a, b) => a + b, 0) / dSlice.length;
  return { k: round(k, 2), d: round(d, 2) };
}

export function computeADX(candles: Candle[], period: number = 14): { adx: number; plusDI: number; minusDI: number } {
  if (candles.length < period + 2) return { adx: 20, plusDI: 25, minusDI: 25 };

  const dxSeries: number[] = [];
  let smoothedPlusDM = 0;
  let smoothedMinusDM = 0;
  let smoothedTR = 0;

  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prev = candles[i - 1];
    const upMove = cur.high - prev.high;
    const downMove = prev.low - cur.low;
    const plusDM = upMove > downMove && upMove > 0 ? upMove : 0;
    const minusDM = downMove > upMove && downMove > 0 ? downMove : 0;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );

    if (i <= period) {
      smoothedPlusDM += plusDM;
      smoothedMinusDM += minusDM;
      smoothedTR += tr;
      if (i === period && smoothedTR > 0) {
        const pdi = (smoothedPlusDM / smoothedTR) * 100;
        const mdi = (smoothedMinusDM / smoothedTR) * 100;
        const sum = pdi + mdi;
        dxSeries.push(sum > 0 ? (Math.abs(pdi - mdi) / sum) * 100 : 20);
      }
    } else {
      smoothedPlusDM = smoothedPlusDM - smoothedPlusDM / period + plusDM;
      smoothedMinusDM = smoothedMinusDM - smoothedMinusDM / period + minusDM;
      smoothedTR = smoothedTR - smoothedTR / period + tr;
      if (smoothedTR > 0) {
        const pdi = (smoothedPlusDM / smoothedTR) * 100;
        const mdi = (smoothedMinusDM / smoothedTR) * 100;
        const sum = pdi + mdi;
        dxSeries.push(sum > 0 ? (Math.abs(pdi - mdi) / sum) * 100 : 20);
      }
    }
  }

  if (smoothedTR <= 0 || dxSeries.length === 0) return { adx: 20, plusDI: 25, minusDI: 25 };
  const plusDI = (smoothedPlusDM / smoothedTR) * 100;
  const minusDI = (smoothedMinusDM / smoothedTR) * 100;

  // Wilder's ADX average across recent DX window so brief pullbacks don't collapse trend strength
  const adxWindow = dxSeries.slice(-Math.min(period, dxSeries.length));
  const adx = adxWindow.reduce((s, v) => s + v, 0) / adxWindow.length;

  return {
    adx: round(adx, 2),
    plusDI: round(plusDI, 2),
    minusDI: round(minusDI, 2),
  };
}

/**
 * Pillar 1: Technical Indicator Suite & Deterministic Score (-100..+100)
 */
export function computeTechnicalIndicators(candles: Candle[]): TechnicalIndicatorsSnapshot {
  if (candles.length === 0) {
    return {
      rsi14: 50,
      macdLine: 0,
      macdSignal: 0,
      macdHistogram: 0,
      macdCrossover: 'NONE',
      ema9: 0,
      ema21: 0,
      ema50: 0,
      ema200: 0,
      bollingerUpper: 0,
      bollingerMiddle: 0,
      bollingerLower: 0,
      bollingerBandwidthPct: 0,
      bollingerPercentB: 0.5,
      vwap: 0,
      atr14: 0,
      atrPct: 0,
      stochK: 50,
      stochD: 50,
      adx14: 20,
      volumeRatio: 1,
      score: 0,
      bias: 'NEUTRAL',
      signals: ['Waiting for real Binance candles'],
    };
  }

  const closes = candles.map((c) => c.close);
  const price = closes[closes.length - 1];
  const rsi14 = computeRSI(closes, 14);
  const macd = computeMACD(closes);
  const ema9Arr = computeEMA(closes, 9);
  const ema21Arr = computeEMA(closes, 21);
  const ema50Arr = computeEMA(closes, 50);
  const ema200Arr = computeEMA(closes, Math.min(200, closes.length));
  const ema9 = round(ema9Arr[ema9Arr.length - 1], 6);
  const ema21 = round(ema21Arr[ema21Arr.length - 1], 6);
  const ema50 = round(ema50Arr[ema50Arr.length - 1], 6);
  const ema200 = round(ema200Arr[ema200Arr.length - 1], 6);
  const bb = computeBollingerBands(closes, 20, 2);
  const vwap = computeVWAP(candles.slice(-24));
  const atr = computeATR(candles, 14);
  const stoch = computeStochastic(candles, 14, 3);
  const adxInfo = computeADX(candles, 14);

  const volSlice = candles.slice(-21, -1);
  const avgVol = volSlice.length > 0
    ? volSlice.reduce((a, c) => a + c.volume, 0) / volSlice.length
    : candles[candles.length - 1].volume;
  const volumeRatio = avgVol > 0 ? round(candles[candles.length - 1].volume / avgVol, 2) : 1;

  let score = 0;
  const signals: string[] = [];

  const fullBearMomentum = ema9 < ema21 && ema21 < ema50 && macd.histogram < 0;
  const fullBullMomentum = ema9 > ema21 && ema21 > ema50 && macd.histogram > 0;

  // 1. RSI-14 scoring (trend-aware so downtrend RSI 31-42 is not falsely scored bullish)
  if (rsi14 <= 30) {
    score += fullBearMomentum ? 10 : 26;
    signals.push(`RSI(14) at ${rsi14} — Oversold accumulation zone`);
  } else if (rsi14 <= 42) {
    if (fullBearMomentum) {
      score -= 6;
      signals.push(`RSI(14) at ${rsi14} — Sustained bearish momentum`);
    } else {
      score += 12;
      signals.push(`RSI(14) at ${rsi14} — Bullish recovery momentum`);
    }
  } else if (rsi14 >= 72) {
    score -= fullBullMomentum ? 12 : 26;
    signals.push(`RSI(14) at ${rsi14} — Overbought profit-taking risk`);
  } else if (rsi14 >= 62) {
    if (!fullBullMomentum) {
      score -= 10;
      signals.push(`RSI(14) at ${rsi14} — Approaching overbought zone`);
    }
  }

  // 2. MACD scoring
  if (macd.crossover === 'BULLISH_CROSS') {
    score += 24;
    signals.push('MACD (12,26,9) Bullish Signal Cross');
  } else if (macd.crossover === 'BEARISH_CROSS') {
    score -= 24;
    signals.push('MACD (12,26,9) Bearish Signal Cross');
  } else if (macd.histogram > 0) {
    score += 10;
    signals.push('MACD Histogram positive momentum');
  } else if (macd.histogram < 0) {
    score -= 10;
    signals.push('MACD Histogram negative pressure');
  }

  // 3. EMA Ribbon Alignment
  if (ema9 > ema21 && ema21 > ema50) {
    score += 22;
    signals.push('EMA 9 > 21 > 50 Bullish Golden Stack');
  } else if (ema9 < ema21 && ema21 < ema50) {
    score -= 22;
    signals.push('EMA 9 < 21 < 50 Bearish Trend Stack');
  } else if (ema9 > ema21) {
    score += 10;
    signals.push('Short-term EMA(9) crossed above EMA(21)');
  } else if (ema9 < ema21) {
    score -= 10;
  }

  // 4. Bollinger Bands %B mean-reversion
  if (bb.percentB <= 0.08) {
    score += 16;
    signals.push('Price touching Lower Bollinger Band (Bounce zone)');
  } else if (bb.percentB >= 0.95) {
    score -= 16;
    signals.push('Price extended above Upper Bollinger Band');
  }

  // 5. VWAP Institutional Benchmark
  if (vwap > 0) {
    if (price > vwap * 1.001) {
      score += 8;
      signals.push('Trading above session VWAP (Buyers in control)');
    } else if (price < vwap * 0.999) {
      score -= 8;
      signals.push('Trading below session VWAP');
    }
  }

  // 6. Stochastic confirmation + Volume Spike
  if (stoch.k < 25 && stoch.k > stoch.d) {
    score += 10;
    signals.push(`Stochastic bullish cross in oversold (${stoch.k})`);
  } else if (stoch.k > 80 && stoch.k < stoch.d) {
    score -= 10;
  }

  if (volumeRatio >= 1.5 && candles[candles.length - 1].close >= candles[candles.length - 1].open) {
    score += 8;
    signals.push(`High buying volume surge (${volumeRatio}x average)`);
  } else if (volumeRatio >= 1.5 && candles[candles.length - 1].close < candles[candles.length - 1].open) {
    score -= 8;
    signals.push(`Heavy sell volume (${volumeRatio}x average)`);
  }

  const finalScore = clamp(Math.round(score), -100, 100);
  const bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL' =
    finalScore >= 18 ? 'BULLISH' : finalScore <= -18 ? 'BEARISH' : 'NEUTRAL';

  return {
    rsi14,
    macdLine: macd.macdLine,
    macdSignal: macd.signalLine,
    macdHistogram: macd.histogram,
    macdCrossover: macd.crossover,
    ema9,
    ema21,
    ema50,
    ema200,
    bollingerUpper: bb.upper,
    bollingerMiddle: bb.middle,
    bollingerLower: bb.lower,
    bollingerBandwidthPct: bb.bandwidthPct,
    bollingerPercentB: bb.percentB,
    vwap,
    atr14: atr.atr,
    atrPct: atr.atrPct,
    stochK: stoch.k,
    stochD: stoch.d,
    adx14: adxInfo.adx,
    volumeRatio,
    score: finalScore,
    bias,
    signals: signals.slice(0, 5),
  };
}

/**
 * Pillar 2: Real Japanese Candlestick Pattern Detector
 */
export function detectCandlestickPatterns(candles: Candle[]): CandlestickPatternSignal[] {
  if (candles.length < 3) return [];
  const patterns: CandlestickPatternSignal[] = [];

  // Inspect the last 3 completed/current candles
  const len = candles.length;
  const c2 = candles[len - 3];
  const c1 = candles[len - 2];
  const c0 = candles[len - 1];

  const body = (c: Candle) => Math.abs(c.close - c.open);
  const range = (c: Candle) => Math.max(1e-9, c.high - c.low);
  const upperWick = (c: Candle) => c.high - Math.max(c.open, c.close);
  const lowerWick = (c: Candle) => Math.min(c.open, c.close) - c.low;
  const isGreen = (c: Candle) => c.close >= c.open;
  const isRed = (c: Candle) => c.close < c.open;

  // 1. Bullish Engulfing (c1 red, c0 green engulfing c1 body)
  if (
    isRed(c1) &&
    isGreen(c0) &&
    c0.open <= c1.close &&
    c0.close >= c1.open &&
    body(c0) > body(c1) * 1.05
  ) {
    patterns.push({
      name: 'Bullish Engulfing',
      bias: 'BULLISH',
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: 'Strong green candle completely engulfed prior red candle body — buyer reversal',
    });
  }

  // 2. Bearish Engulfing
  if (
    isGreen(c1) &&
    isRed(c0) &&
    c0.open >= c1.close &&
    c0.close <= c1.open &&
    body(c0) > body(c1) * 1.05
  ) {
    patterns.push({
      name: 'Bearish Engulfing',
      bias: 'BEARISH',
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: 'Red candle engulfed prior green candle — seller dominance at resistance',
    });
  }

  // 3. Hammer (long lower wick >= 2x body, tiny upper wick, after recent dip)
  const recentDip = candles.slice(-6, -1).some((c) => c.close < c.open);
  const checkHammer = (candle: Candle, idx: number) => {
    const b = Math.max(range(candle) * 0.05, body(candle));
    if (lowerWick(candle) >= b * 2.0 && upperWick(candle) <= b * 0.6 && body(candle) / range(candle) < 0.38) {
      if (recentDip) {
        patterns.push({
          name: 'Bullish Hammer',
          bias: 'BULLISH',
          strength: 2,
          candleIndex: idx,
          price: candle.close,
          description: 'Long lower rejection wick absorbed selling pressure near support',
        });
      }
    }
  };
  checkHammer(c0, len - 1);
  checkHammer(c1, len - 2);

  // 4. Shooting Star (long upper wick >= 2x body after recent rally)
  const recentRally = candles.slice(-6, -1).some((c) => c.close > c.open);
  if (
    recentRally &&
    upperWick(c0) >= Math.max(range(c0) * 0.05, body(c0)) * 2.0 &&
    lowerWick(c0) <= Math.max(range(c0) * 0.05, body(c0)) * 0.6 &&
    body(c0) / range(c0) < 0.38
  ) {
    patterns.push({
      name: 'Shooting Star',
      bias: 'BEARISH',
      strength: 2,
      candleIndex: len - 1,
      price: c0.close,
      description: 'Long upper wick rejection indicates supply wall overhead',
    });
  }

  // 5. Morning Star (3-candle bullish reversal)
  if (
    isRed(c2) &&
    body(c2) / range(c2) > 0.45 &&
    body(c1) / range(c1) < 0.3 &&
    isGreen(c0) &&
    c0.close > (c2.open + c2.close) / 2
  ) {
    patterns.push({
      name: 'Morning Star',
      bias: 'BULLISH',
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: 'Classic 3-candle bottom reversal pattern confirmed',
    });
  }

  // 6. Evening Star (3-candle bearish reversal)
  if (
    isGreen(c2) &&
    body(c2) / range(c2) > 0.45 &&
    body(c1) / range(c1) < 0.3 &&
    isRed(c0) &&
    c0.close < (c2.open + c2.close) / 2
  ) {
    patterns.push({
      name: 'Evening Star',
      bias: 'BEARISH',
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: '3-candle exhaustion top reversal warning',
    });
  }

  // 7. Three White Soldiers / Three Black Crows
  if (
    isGreen(c2) &&
    isGreen(c1) &&
    isGreen(c0) &&
    c1.close > c2.close &&
    c0.close > c1.close &&
    body(c0) / range(c0) > 0.5 &&
    body(c1) / range(c1) > 0.5
  ) {
    patterns.push({
      name: 'Three White Soldiers',
      bias: 'BULLISH',
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: 'Three consecutive strong bullish candles showing institutional buying',
    });
  } else if (
    isRed(c2) &&
    isRed(c1) &&
    isRed(c0) &&
    c1.close < c2.close &&
    c0.close < c1.close &&
    body(c0) / range(c0) > 0.5 &&
    body(c1) / range(c1) > 0.5
  ) {
    patterns.push({
      name: 'Three Black Crows',
      bias: 'BEARISH',
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: 'Three consecutive strong bearish candles indicating distribution',
    });
  }

  // 8. Doji / Dragonfly / Gravestone Doji
  if (body(c0) / range(c0) <= 0.12) {
    if (lowerWick(c0) > upperWick(c0) * 2.2) {
      patterns.push({
        name: 'Dragonfly Doji',
        bias: 'BULLISH',
        strength: 2,
        candleIndex: len - 1,
        price: c0.close,
        description: 'Open/Close near high after rejecting intraday lows',
      });
    } else if (upperWick(c0) > lowerWick(c0) * 2.2) {
      patterns.push({
        name: 'Gravestone Doji',
        bias: 'BEARISH',
        strength: 2,
        candleIndex: len - 1,
        price: c0.close,
        description: 'Open/Close near low after rejecting higher prices',
      });
    } else {
      patterns.push({
        name: 'Doji Indecision',
        bias: 'NEUTRAL',
        strength: 1,
        candleIndex: len - 1,
        price: c0.close,
        description: 'Market equilibrium between buyers and sellers',
      });
    }
  }

  // 9. Marubozu Momentum Candle
  if (body(c0) / range(c0) >= 0.82 && patterns.length === 0) {
    patterns.push({
      name: isGreen(c0) ? 'Bullish Marubozu' : 'Bearish Marubozu',
      bias: isGreen(c0) ? 'BULLISH' : 'BEARISH',
      strength: 2,
      candleIndex: len - 1,
      price: c0.close,
      description: isGreen(c0)
        ? 'Full-body green candle with minimal wicks — strong buyer conviction'
        : 'Full-body red candle with minimal wicks — aggressive selling pressure',
    });
  }

  // Deduplicate by name
  const unique: CandlestickPatternSignal[] = [];
  const seen = new Set<string>();
  for (const p of patterns) {
    if (!seen.has(p.name)) {
      seen.add(p.name);
      unique.push(p);
    }
  }
  return unique;
}

export function scoreCandlestickPatterns(patterns: CandlestickPatternSignal[]): number {
  if (patterns.length === 0) return 0;
  let score = 0;
  for (const p of patterns) {
    const weight = p.strength * 20;
    if (p.bias === 'BULLISH') score += weight;
    else if (p.bias === 'BEARISH') score -= weight;
  }
  return clamp(Math.round(score), -100, 100);
}

/**
 * Pillar 3: Technical Price Structure (Support/Resistance, HH/HL, Fibonacci, Orderbook Depth)
 */
export function analyzeMarketStructure(
  candles: Candle[],
  orderbook?: OrderBookSnapshot | null
): MarketStructureSnapshot {
  if (candles.length < 5) {
    return {
      trend: 'CONSOLIDATION',
      nearestSupport: candles[candles.length - 1]?.low || 0,
      nearestResistance: candles[candles.length - 1]?.high || 0,
      fib382: 0,
      fib500: 0,
      fib618: 0,
      distanceToSupportPct: 0,
      distanceToResistancePct: 0,
      priceZone: 'MID_RANGE',
      orderbookImbalancePct: orderbook?.imbalancePct ?? 0,
      score: 0,
      signals: ['Insufficient candles for swing structure'],
    };
  }

  const window = candles.slice(-50);
  const price = window[window.length - 1].close;
  const swingHigh = Math.max(...window.map((c) => c.high));
  const swingLow = Math.min(...window.map((c) => c.low));
  const diff = Math.max(1e-9, swingHigh - swingLow);

  // Split into first half and second half to classify HH/HL vs LH/LL
  const half = Math.floor(window.length / 2);
  const firstHalf = window.slice(0, half);
  const secondHalf = window.slice(half);
  const firstHigh = Math.max(...firstHalf.map((c) => c.high));
  const firstLow = Math.min(...firstHalf.map((c) => c.low));
  const secondHigh = Math.max(...secondHalf.map((c) => c.high));
  const secondLow = Math.min(...secondHalf.map((c) => c.low));

  let trend: 'UPTREND' | 'DOWNTREND' | 'CONSOLIDATION' = 'CONSOLIDATION';
  if (secondHigh > firstHigh && secondLow >= firstLow * 0.998) {
    trend = 'UPTREND';
  } else if (secondLow < firstLow && secondHigh <= firstHigh * 1.002) {
    trend = 'DOWNTREND';
  }

  // Find pivot lows below price & pivot highs above price
  const recentSlice = window.slice(-24);
  const supportCandidates = recentSlice.map((c) => c.low).filter((l) => l < price);
  const resistanceCandidates = recentSlice.map((c) => c.high).filter((h) => h > price);

  const nearestSupport = supportCandidates.length > 0
    ? round(Math.max(...supportCandidates.slice(-8)), 6)
    : round(swingLow, 6);
  const nearestResistance = resistanceCandidates.length > 0
    ? round(Math.min(...resistanceCandidates.slice(-8)), 6)
    : round(swingHigh, 6);

  const fib382 = round(swingHigh - diff * 0.382, 6);
  const fib500 = round(swingHigh - diff * 0.5, 6);
  const fib618 = round(swingHigh - diff * 0.618, 6);

  const distSupportPct = round(((price - nearestSupport) / Math.max(1e-9, price)) * 100, 2);
  const distResistancePct = round(((nearestResistance - price) / Math.max(1e-9, price)) * 100, 2);

  let priceZone: MarketStructureSnapshot['priceZone'] = 'MID_RANGE';
  if (Math.abs(price - fib618) / price <= 0.012) {
    priceZone = 'GOLDEN_POCKET_618';
  } else if (distSupportPct <= 1.2) {
    priceZone = 'NEAR_SUPPORT';
  } else if (distResistancePct <= 1.2) {
    priceZone = 'NEAR_RESISTANCE';
  }

  const obImbalance = orderbook?.imbalancePct ?? 0;
  let score = 0;
  const signals: string[] = [];

  if (trend === 'UPTREND') {
    score += 25;
    signals.push('Higher Highs & Higher Lows structure (UPTREND)');
  } else if (trend === 'DOWNTREND') {
    score -= 25;
    signals.push('Lower Highs & Lower Lows structure (DOWNTREND)');
  } else {
    signals.push('Range-bound consolidation structure');
  }

  if (priceZone === 'GOLDEN_POCKET_618') {
    score += trend === 'DOWNTREND' ? 8 : 25;
    signals.push('Price holding 61.8% Fibonacci Golden Pocket support');
  } else if (priceZone === 'NEAR_SUPPORT') {
    score += trend === 'DOWNTREND' ? 4 : 22;
    signals.push(`Near swing support (${distSupportPct}% cushion)`);
  } else if (priceZone === 'NEAR_RESISTANCE') {
    score -= trend === 'UPTREND' ? 12 : 18;
    signals.push(`Testing overhead resistance (${distResistancePct}% away)`);
  }

  if (obImbalance >= 12) {
    score += 22;
    signals.push(`Strong L2 Orderbook Bid Wall (+${round(obImbalance, 1)}% buyer depth)`);
  } else if (obImbalance <= -12) {
    score -= 22;
    signals.push(`Heavy L2 Orderbook Ask Wall (${round(obImbalance, 1)}% sell pressure)`);
  }

  return {
    trend,
    nearestSupport,
    nearestResistance,
    fib382,
    fib500,
    fib618,
    distanceToSupportPct: distSupportPct,
    distanceToResistancePct: distResistancePct,
    priceZone,
    orderbookImbalancePct: round(obImbalance, 2),
    score: clamp(Math.round(score), -100, 100),
    signals: signals.slice(0, 4),
  };
}

/**
 * Pillar 4: Fundamentals Scoring (CoinGecko Live Market Cap, Liquidity, Supply Dilution, ATH Value)
 */
export function scoreFundamentals(fundamentals?: FundamentalMetricsData | null): {
  score: number;
  signals: string[];
} {
  if (!fundamentals || fundamentals.source === 'UNAVAILABLE' || fundamentals.marketCapUsd <= 0) {
    return { score: 0, signals: ['Fundamental metrics syncing from CoinGecko'] };
  }

  let score = 0;
  const signals: string[] = [];

  // Liquidity health: 24h Volume / Market Cap turnover ratio
  if (fundamentals.volumeToMcapRatioPct >= 4) {
    score += 22;
    signals.push(`High organic liquidity (${round(fundamentals.volumeToMcapRatioPct, 1)}% Vol/MCap)`);
  } else if (fundamentals.volumeToMcapRatioPct >= 1.5) {
    score += 10;
    signals.push(`Healthy Vol/MCap turnover (${round(fundamentals.volumeToMcapRatioPct, 1)}%)`);
  } else {
    score -= 10;
    signals.push(`Thin 24h turnover (${round(fundamentals.volumeToMcapRatioPct, 1)}% Vol/MCap)`);
  }

  // Supply dilution check (MCap / FDV)
  if (fundamentals.fullyDilutedValuationUsd > 0) {
    const floatRatio = fundamentals.marketCapUsd / fundamentals.fullyDilutedValuationUsd;
    if (floatRatio >= 0.75) {
      score += 18;
      signals.push(`Low unlock dilution risk (${round(floatRatio * 100, 0)}% circulating)`);
    } else if (floatRatio < 0.35) {
      score -= 15;
      signals.push(`High FDV overhang (${round(floatRatio * 100, 0)}% unlocked)`);
    }
  }

  // Blue-chip market cap rank strength
  if (fundamentals.marketCapRank && fundamentals.marketCapRank <= 15) {
    score += 15;
    signals.push(`Top #${fundamentals.marketCapRank} institutional-grade asset`);
  }

  // ATH drawdown value discount vs euphoric blow-off
  if (fundamentals.athChangePct <= -20 && fundamentals.athChangePct >= -75) {
    score += 12;
    signals.push(`Trading ${round(Math.abs(fundamentals.athChangePct), 1)}% below ATH (value zone)`);
  } else if (fundamentals.athChangePct > -2) {
    score -= 5;
    signals.push('Near All-Time High price discovery resistance');
  }

  // Multi-day macro trend
  if (fundamentals.priceChange7dPct > 3 && fundamentals.priceChange30dPct > 0) {
    score += 12;
    signals.push(`Positive 7d (+${round(fundamentals.priceChange7dPct, 1)}%) & 30d momentum`);
  } else if (fundamentals.priceChange7dPct < -12) {
    score -= 10;
    signals.push(`Weekly drawdown (${round(fundamentals.priceChange7dPct, 1)}%)`);
  }

  return {
    score: clamp(Math.round(score), -100, 100),
    signals: signals.slice(0, 4),
  };
}

/**
 * Pillar 5: Institutional & Whale Trader Sentiment Scoring
 */
export function scoreInstitutionalSentiment(
  institutional?: InstitutionalSentimentData | null
): {
  score: number;
  signals: string[];
} {
  if (!institutional || institutional.source === 'UNAVAILABLE') {
    return { score: 0, signals: ['Institutional derivatives sentiment loading'] };
  }

  let score = 0;
  const signals: string[] = [];

  // 1. Binance Top Traders Position Ratio (> 1.15 means institutional accounts hold net longs)
  if (institutional.topTraderPositionRatio >= 1.25) {
    score += 28;
    signals.push(
      `Whale Positions ${round(institutional.topTraderPositionLongPct, 1)}% Long (Ratio ${round(institutional.topTraderPositionRatio, 2)})`
    );
  } else if (institutional.topTraderPositionRatio <= 0.85) {
    score -= 28;
    signals.push(
      `Whale Positions ${round(institutional.topTraderPositionShortPct, 1)}% Short (Ratio ${round(institutional.topTraderPositionRatio, 2)})`
    );
  } else {
    signals.push(`Whale Position Ratio balanced (${round(institutional.topTraderPositionRatio, 2)})`);
  }

  // 2. Smart Money Divergence (Whales more long than retail -> classic institutional accumulation)
  if (institutional.smartMoneyDivergence >= 0.18) {
    score += 22;
    signals.push(`Smart-Money Bullish Divergence (+${round(institutional.smartMoneyDivergence, 2)} vs retail)`);
  } else if (institutional.smartMoneyDivergence <= -0.18) {
    score -= 20;
    signals.push(`Retail FOMO overcrowding (${round(institutional.smartMoneyDivergence, 2)} divergence)`);
  }

  // 3. Aggressive Taker Buy/Sell Volume Ratio
  if (institutional.takerBuySellRatio >= 1.08) {
    score += 18;
    signals.push(`Aggressive Taker Buying (${round(institutional.takerBuySellRatio, 2)}x buy/sell)`);
  } else if (institutional.takerBuySellRatio <= 0.92) {
    score -= 18;
    signals.push(`Aggressive Taker Selling (${round(institutional.takerBuySellRatio, 2)}x buy/sell)`);
  }

  // 4. Perpetual Funding Rate (negative/low positive = healthy rally room; extreme high = long squeeze risk)
  if (institutional.fundingRatePct < -0.01) {
    score += 12;
    signals.push(`Negative funding (${round(institutional.fundingRatePct, 4)}%) — short-squeeze potential`);
  } else if (institutional.fundingRatePct > 0.05) {
    score -= 14;
    signals.push(`Overheated funding rate (+${round(institutional.fundingRatePct, 4)}%)`);
  }

  // 5. Crypto Fear & Greed Contrarian Sentiment
  if (institutional.fearGreedValue <= 25) {
    score += 14;
    signals.push(`Fear & Greed ${institutional.fearGreedValue} (${institutional.fearGreedClassification}) — institutional accumulation zone`);
  } else if (institutional.fearGreedValue >= 78) {
    score -= 14;
    signals.push(`Fear & Greed ${institutional.fearGreedValue} (${institutional.fearGreedClassification}) — elevated greed caution`);
  }

  return {
    score: clamp(Math.round(score), -100, 100),
    signals: signals.slice(0, 5),
  };
}

/**
 * Full 5-Pillar Real Market Confluence Analyzer
 */
export function analyzeRealMarket(params: {
  symbol: string;
  timeframe?: TimeframeOption;
  candles: Candle[];
  orderbook?: OrderBookSnapshot | null;
  fundamentals?: FundamentalMetricsData | null;
  institutional?: InstitutionalSentimentData | null;
}): RealMarketAnalysisResult {
  const {
    symbol,
    timeframe = '1h',
    candles,
    orderbook = null,
    fundamentals = null,
    institutional = null,
  } = params;

  const indicators = computeTechnicalIndicators(candles);
  const candlestickPatterns = detectCandlestickPatterns(candles);
  const candlestickScore = scoreCandlestickPatterns(candlestickPatterns);
  const technicalStructure = analyzeMarketStructure(candles, orderbook);
  const fundamentalEval = scoreFundamentals(fundamentals);
  const institutionalEval = scoreInstitutionalSentiment(institutional);

  // Weighted Composite Score normalized over active pillars (prevents 30% score dilution when Fundamentals/Institutional feeds aren't passed)
  const hasFundamentals = Boolean(fundamentals && fundamentals.source !== 'UNAVAILABLE' && fundamentals.marketCapUsd > 0);
  const hasInstitutional = Boolean(institutional && institutional.source !== 'UNAVAILABLE');
  const activeWeight =
    0.30 +
    0.15 +
    0.25 +
    (hasFundamentals ? 0.10 : 0) +
    (hasInstitutional ? 0.20 : 0);
  const weightedScore =
    (indicators.score * 0.30 +
      candlestickScore * 0.15 +
      technicalStructure.score * 0.25 +
      (hasFundamentals ? fundamentalEval.score * 0.10 : 0) +
      (hasInstitutional ? institutionalEval.score * 0.20 : 0)) /
    activeWeight;

  const overallScore = clamp(Math.round(weightedScore), -100, 100);

  // Confidence scales with score conviction + how many real data feeds are active
  const activeFeeds =
    (candles.length >= 20 ? 1 : 0) +
    (orderbook?.source === 'BINANCE_LIVE' ? 1 : 0) +
    (fundamentals?.source === 'COINGECKO_LIVE' ? 1 : 0) +
    (institutional?.source === 'BINANCE_FUTURES_LIVE' ? 1 : 0);
  const dataCompletenessBonus = activeFeeds * 8;
  const confidence = clamp(Math.round(Math.abs(overallScore) * 0.72 + dataCompletenessBonus), 10, 99);

  let verdict: MarketAnalysisVerdict = 'NEUTRAL';
  if (overallScore >= 42) verdict = 'STRONG_BUY';
  else if (overallScore >= 18) verdict = 'BUY';
  else if (overallScore <= -42) verdict = 'STRONG_SELL';
  else if (overallScore <= -18) verdict = 'SELL';

  const reasons: string[] = [
    ...indicators.signals.slice(0, 2),
    ...(candlestickPatterns.length > 0
      ? [`Candlestick: ${candlestickPatterns[0].name} (${candlestickPatterns[0].bias})`]
      : []),
    ...technicalStructure.signals.slice(0, 1),
    ...fundamentalEval.signals.slice(0, 1),
    ...institutionalEval.signals.slice(0, 2),
  ];

  const currentPrice = candles.length > 0 ? candles[candles.length - 1].close : 0;

  return {
    symbol,
    timeframe,
    currentPrice,
    analyzedAt: Date.now(),
    candleCount: candles.length,
    indicators,
    candlestickPatterns,
    candlestickScore,
    technicalStructure,
    fundamentals,
    fundamentalScore: fundamentalEval.score,
    fundamentalSignals: fundamentalEval.signals,
    institutional,
    institutionalScore: institutionalEval.score,
    institutionalSignals: institutionalEval.signals,
    overallScore,
    confidence,
    verdict,
    reasons: reasons.slice(0, 6),
  };
}
