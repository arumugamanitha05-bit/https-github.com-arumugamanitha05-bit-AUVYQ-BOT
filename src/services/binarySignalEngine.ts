import { Candle } from '../types/trading';
import {
  computeBollingerBands,
  computeEMA,
  computeMACD,
  computeRSI,
} from './realMarketAnalysisEngine';

export type BinaryTrendDirection = 'UPTREND' | 'DOWNTREND' | 'SIDEWAYS';
export type BinarySignalVerdict = 'CALL' | 'PUT' | 'WAIT';

export interface BinaryCandlePatternMarker {
  index: number;
  timestamp: number;
  name: string;
  shortTag: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  price: number;
}

export interface BinaryTrendLine {
  startIndex: number;
  startPrice: number;
  endIndex: number;
  endPrice: number;
  slopePctPerBar: number;
}

export interface BinaryTechnicalAnalysis {
  verdict: BinarySignalVerdict;
  confidence: number;
  score: number;
  trend: BinaryTrendDirection;
  trendLine: BinaryTrendLine | null;
  ema9Series: number[];
  ema21Series: number[];
  ema9: number;
  ema21: number;
  priceActionAboveEma: boolean;
  emaAlignment: 'BULLISH' | 'BEARISH' | 'FLAT';
  rsiSeries: number[];
  rsi14: number;
  bollingerPercentB: number;
  macdHistogram: number;
  latestPattern: BinaryCandlePatternMarker | null;
  patternMarkers: BinaryCandlePatternMarker[];
  recommendedExpirySeconds: number;
  isExtremeVolatility: boolean;
  volatilityRatio: number;
  reasons: string[];
  reasonsTa: string[];
}

export function computeRollingRsiSeries(closes: number[], period: number = 14): number[] {
  if (closes.length === 0) return [];
  const out: number[] = [];
  for (let i = 0; i < closes.length; i++) {
    if (i < 2) {
      out.push(50);
    } else {
      const start = Math.max(0, i - Math.max(period * 2, 28));
      out.push(computeRSI(closes.slice(start, i + 1), period));
    }
  }
  return out;
}

export function detectBinaryCandlePatterns(candles: Candle[]): BinaryCandlePatternMarker[] {
  const markers: BinaryCandlePatternMarker[] = [];
  if (candles.length < 2) return markers;

  for (let i = 1; i < candles.length; i++) {
    const prev = candles[i - 1];
    const cur = candles[i];
    const body = Math.abs(cur.close - cur.open);
    const range = Math.max(cur.high - cur.low, 1e-12);
    const prevBody = Math.abs(prev.close - prev.open);
    const upperWick = cur.high - Math.max(cur.open, cur.close);
    const lowerWick = Math.min(cur.open, cur.close) - cur.low;
    const isBull = cur.close > cur.open;
    const isBear = cur.close < cur.open;
    const prevBull = prev.close > prev.open;
    const prevBear = prev.close < prev.open;

    // Bullish Engulfing
    if (
      prevBear &&
      isBull &&
      cur.close >= prev.open &&
      cur.open <= prev.close &&
      body > prevBody * 1.05
    ) {
      markers.push({
        index: i,
        timestamp: cur.timestamp,
        name: 'Bullish Engulfing',
        shortTag: 'B.ENG',
        bias: 'BULLISH',
        price: cur.low,
      });
      continue;
    }

    // Bearish Engulfing
    if (
      prevBull &&
      isBear &&
      cur.open >= prev.close &&
      cur.close <= prev.open &&
      body > prevBody * 1.05
    ) {
      markers.push({
        index: i,
        timestamp: cur.timestamp,
        name: 'Bearish Engulfing',
        shortTag: 'S.ENG',
        bias: 'BEARISH',
        price: cur.high,
      });
      continue;
    }

    // Hammer / Bullish Pin Bar (long lower wick)
    if (lowerWick >= body * 2.0 && lowerWick >= range * 0.55 && upperWick <= range * 0.2) {
      markers.push({
        index: i,
        timestamp: cur.timestamp,
        name: 'Bullish Pin Bar (Hammer)',
        shortTag: 'PIN↑',
        bias: 'BULLISH',
        price: cur.low,
      });
      continue;
    }

    // Shooting Star / Bearish Pin Bar (long upper wick)
    if (upperWick >= body * 2.0 && upperWick >= range * 0.55 && lowerWick <= range * 0.2) {
      markers.push({
        index: i,
        timestamp: cur.timestamp,
        name: 'Bearish Pin Bar (Shooting Star)',
        shortTag: 'PIN↓',
        bias: 'BEARISH',
        price: cur.high,
      });
      continue;
    }

    // Strong Momentum Marubozu
    if (body >= range * 0.78 && body > prevBody * 1.2) {
      markers.push({
        index: i,
        timestamp: cur.timestamp,
        name: isBull ? 'Bullish Momentum Bar' : 'Bearish Momentum Bar',
        shortTag: isBull ? 'MARU↑' : 'MARU↓',
        bias: isBull ? 'BULLISH' : 'BEARISH',
        price: isBull ? cur.low : cur.high,
      });
      continue;
    }

    // Doji Reversal / Indecision
    if (body <= range * 0.12) {
      markers.push({
        index: i,
        timestamp: cur.timestamp,
        name: 'Doji Indecision',
        shortTag: 'DOJI',
        bias: 'NEUTRAL',
        price: cur.high,
      });
    }
  }

  return markers;
}

export function computePriceActionTrendLine(
  candles: Candle[],
  lookback: number = 20
): { trend: BinaryTrendDirection; trendLine: BinaryTrendLine | null } {
  if (candles.length < 6) {
    return { trend: 'SIDEWAYS', trendLine: null };
  }
  const n = Math.min(lookback, candles.length);
  const startIndex = candles.length - n;
  const slice = candles.slice(startIndex);

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < n; i++) {
    const y = slice[i].close;
    sumX += i;
    sumY += y;
    sumXY += i * y;
    sumXX += i * i;
  }

  const denom = n * sumXX - sumX * sumX;
  const slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;
  const intercept = (sumY - slope * sumX) / n;
  const meanPrice = sumY / n || 1;
  const slopePctPerBar = (slope / meanPrice) * 100;

  let trend: BinaryTrendDirection = 'SIDEWAYS';
  if (slopePctPerBar >= 0.004) trend = 'UPTREND';
  else if (slopePctPerBar <= -0.004) trend = 'DOWNTREND';

  return {
    trend,
    trendLine: {
      startIndex,
      startPrice: intercept,
      endIndex: candles.length - 1,
      endPrice: intercept + slope * (n - 1),
      slopePctPerBar,
    },
  };
}

export function analyzeBinaryMarket(candles: Candle[]): BinaryTechnicalAnalysis {
  if (!Array.isArray(candles) || candles.length < 10) {
    return {
      verdict: 'WAIT',
      confidence: 0,
      score: 0,
      trend: 'SIDEWAYS',
      trendLine: null,
      ema9Series: [],
      ema21Series: [],
      ema9: 0,
      ema21: 0,
      priceActionAboveEma: false,
      emaAlignment: 'FLAT',
      rsiSeries: [],
      rsi14: 50,
      bollingerPercentB: 0.5,
      macdHistogram: 0,
      latestPattern: null,
      patternMarkers: [],
      recommendedExpirySeconds: 60,
      isExtremeVolatility: false,
      volatilityRatio: 1,
      reasons: ['Waiting for live candle history...'],
      reasonsTa: ['நேரடி கேண்டில் தரவு ஏற்றப்படுகிறது...'],
    };
  }

  const closes = candles.map((c) => c.close);
  const lastPrice = closes[closes.length - 1];
  const ema9Series = computeEMA(closes, 9);
  const ema21Series = computeEMA(closes, 21);
  const ema9 = ema9Series[ema9Series.length - 1] ?? lastPrice;
  const ema21 = ema21Series[ema21Series.length - 1] ?? lastPrice;
  const prevEma9 = ema9Series[Math.max(0, ema9Series.length - 2)] ?? ema9;
  const prevEma21 = ema21Series[Math.max(0, ema21Series.length - 2)] ?? ema21;

  const rsiSeries = computeRollingRsiSeries(closes, 14);
  const rsi14 = rsiSeries[rsiSeries.length - 1] ?? 50;
  const bb = computeBollingerBands(closes, 20, 2);
  const macd = computeMACD(closes);
  const { trend, trendLine } = computePriceActionTrendLine(candles, 20);
  const patternMarkers = detectBinaryCandlePatterns(candles);
  const recentPattern =
    patternMarkers.filter((m) => m.index >= candles.length - 2).slice(-1)[0] || null;

  let score = 0;
  const reasons: string[] = [];
  const reasonsTa: string[] = [];

  // 1. Price Action Moving Average Alignment (EMA 9 vs EMA 21)
  let emaAlignment: 'BULLISH' | 'BEARISH' | 'FLAT' = 'FLAT';
  const emaCrossUp = prevEma9 <= prevEma21 && ema9 > ema21;
  const emaCrossDown = prevEma9 >= prevEma21 && ema9 < ema21;
  const priceActionAboveEma = lastPrice > ema9;

  if (emaCrossUp) {
    emaAlignment = 'BULLISH';
    score += 28;
    reasons.push('EMA 9 crossed above EMA 21 (Golden Cross)');
    reasonsTa.push('EMA 9, EMA 21-ஐ மேல்நோக்கி கடந்துள்ளது');
  } else if (emaCrossDown) {
    emaAlignment = 'BEARISH';
    score -= 28;
    reasons.push('EMA 9 crossed below EMA 21 (Death Cross)');
    reasonsTa.push('EMA 9, EMA 21-ஐ கீழ்நோக்கி கடந்துள்ளது');
  } else if (ema9 > ema21 && lastPrice >= ema9) {
    emaAlignment = 'BULLISH';
    score += 20;
    reasons.push('Price action holding above EMA 9 & EMA 21');
    reasonsTa.push('விலை EMA 9 & EMA 21-க்கு மேல் உள்ளது');
  } else if (ema9 < ema21 && lastPrice <= ema9) {
    emaAlignment = 'BEARISH';
    score -= 20;
    reasons.push('Price action rejected below EMA 9 & EMA 21');
    reasonsTa.push('விலை EMA 9 & EMA 21-க்கு கீழ் உள்ளது');
  }

  // 2. Trend Regression Slope
  if (trend === 'UPTREND') {
    score += 20;
    reasons.push('Uptrend 📈 slope confirmed');
    reasonsTa.push('ஏற்றப் போக்கு (Uptrend 📈) உறுதி');
  } else if (trend === 'DOWNTREND') {
    score -= 20;
    reasons.push('Downtrend 📉 slope confirmed');
    reasonsTa.push('இறக்கப் போக்கு (Downtrend 📉) உறுதி');
  }

  // 3. Candlestick Pattern Confirmation
  if (recentPattern) {
    if (recentPattern.bias === 'BULLISH') {
      score += 24;
      reasons.push(`${recentPattern.name} candlestick`);
      reasonsTa.push(`${recentPattern.name} கேண்டில் சிக்னல்`);
    } else if (recentPattern.bias === 'BEARISH') {
      score -= 24;
      reasons.push(`${recentPattern.name} candlestick`);
      reasonsTa.push(`${recentPattern.name} கேண்டில் சிக்னல்`);
    }
  }

  // 4. RSI(14) Trend-Aware Reversal / Momentum
  const isOverboughtExhaustion =
    rsi14 >= 68 && (trend !== 'UPTREND' || recentPattern?.bias === 'BEARISH' || lastPrice < ema9);
  const isOversoldExhaustion =
    rsi14 <= 32 && (trend !== 'DOWNTREND' || recentPattern?.bias === 'BULLISH' || lastPrice > ema9);

  if (isOversoldExhaustion) {
    score += 22;
    reasons.push(`RSI(14) oversold bounce (${rsi14.toFixed(1)})`);
    reasonsTa.push(`RSI(14) அதிக விற்பனை மீட்சி (${rsi14.toFixed(1)})`);
  } else if (isOverboughtExhaustion) {
    score -= 22;
    reasons.push(`RSI(14) overbought rejection (${rsi14.toFixed(1)})`);
    reasonsTa.push(`RSI(14) அதிக கொள்முதல் தடுப்பு (${rsi14.toFixed(1)})`);
  } else if (rsi14 >= 53) {
    score += 12;
    reasons.push(`RSI(14) bullish momentum (${rsi14.toFixed(1)})`);
    reasonsTa.push(`RSI(14) ஏற்ற வேகம் (${rsi14.toFixed(1)})`);
  } else if (rsi14 <= 47) {
    score -= 12;
    reasons.push(`RSI(14) bearish momentum (${rsi14.toFixed(1)})`);
    reasonsTa.push(`RSI(14) இறக்க வேகம் (${rsi14.toFixed(1)})`);
  }

  // 5. Bollinger & MACD Momentum
  if (bb.percentB <= 0.15 && trend !== 'DOWNTREND') {
    score += 12;
    reasons.push('Bollinger Lower Band support');
    reasonsTa.push('Bollinger கீழ் எல்லை ஆதரவு');
  } else if (bb.percentB >= 0.85 && trend !== 'UPTREND') {
    score -= 12;
    reasons.push('Bollinger Upper Band resistance');
    reasonsTa.push('Bollinger மேல் எல்லை தடை');
  }

  if (macd.crossover === 'BULLISH_CROSS' || macd.histogram > 0) {
    score += macd.crossover === 'BULLISH_CROSS' ? 12 : 6;
  } else if (macd.crossover === 'BEARISH_CROSS' || macd.histogram < 0) {
    score -= macd.crossover === 'BEARISH_CROSS' ? 12 : 6;
  }

  // 6. Extreme Candle Volatility Spike Guard (protects against crash/news whipsaw spikes)
  const priorSlice = candles.slice(-21, -1);
  const priorRanges = priorSlice
    .map((c) => Math.max(0, c.high - c.low))
    .filter((r) => Number.isFinite(r) && r > 0)
    .sort((a, b) => a - b);
  const medianRange =
    priorRanges.length > 0 ? priorRanges[Math.floor(priorRanges.length / 2)] : 0;
  const lastCandle = candles[candles.length - 1];
  const lastRange = Math.max(0, lastCandle.high - lastCandle.low);
  const volatilityRatio =
    medianRange > 0 ? Number((lastRange / medianRange).toFixed(2)) : 1;
  const isExtremeVolatility =
    priorRanges.length >= 6 && medianRange > 0 && volatilityRatio >= 3.2;

  let verdict: BinarySignalVerdict = 'WAIT';
  if (!isExtremeVolatility) {
    if (score >= 25) verdict = 'CALL';
    else if (score <= -25) verdict = 'PUT';
  } else {
    reasons.unshift(
      `Extreme candle spike (${volatilityRatio}x normal range) — Auto-trade paused to avoid whipsaw`
    );
    reasonsTa.unshift(
      `திடீர் அசாதாரண விலை ஏற்ற இறக்கம் (${volatilityRatio}x) — பாதுகாப்பிற்காக Auto-Trade தற்காலிக நிறுத்தம்`
    );
  }

  const absScore = Math.min(100, Math.abs(score));
  const confidence = isExtremeVolatility
    ? 42
    : verdict === 'WAIT'
      ? Math.max(40, Math.min(64, Math.round(45 + absScore * 0.7)))
      : Math.max(68, Math.min(95, Math.round(58 + absScore * 0.42)));

  const recommendedExpirySeconds = absScore >= 60 ? 60 : 120;

  if (reasons.length === 0) {
    reasons.push('Neutral price action consolidation — waiting for breakout');
    reasonsTa.push('சந்தை சமநிலையில் உள்ளது — தெளிவான பிரேக்அவுட் காத்திருப்பு');
  }

  return {
    verdict,
    confidence,
    score,
    trend,
    trendLine,
    ema9Series,
    ema21Series,
    ema9,
    ema21,
    priceActionAboveEma,
    emaAlignment,
    rsiSeries,
    rsi14,
    bollingerPercentB: bb.percentB,
    macdHistogram: macd.histogram,
    latestPattern: recentPattern,
    patternMarkers,
    recommendedExpirySeconds,
    isExtremeVolatility,
    volatilityRatio,
    reasons,
    reasonsTa,
  };
}
