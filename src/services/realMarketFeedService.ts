import {
  BookTickerQuote,
  Candle,
  FundamentalMetricsData,
  InstitutionalSentimentData,
  OrderBookLevel,
  OrderBookSnapshot,
  RealMarketAnalysisResult,
  TimeframeOption,
} from '../types/trading';
import { fetchRealCandles } from './marketData';
import { analyzeRealMarket } from './realMarketAnalysisEngine';

export const DEFAULT_ORDER_BOOK_MAX_AGE_MS = 60_000;
const MAX_FUTURE_CLOCK_SKEW_MS = 30_000;

export interface SpreadCalculationResult {
  spread: number;
  midPrice: number;
  spreadPct: number;
}

export interface MarketDataValidationResult {
  valid: boolean;
  reason?: string;
  spread?: number;
  midPrice?: number;
  spreadPct?: number;
}

export interface SupportedSpotPairMeta {
  exchangeSymbol: string;
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  stepSize?: number;
  minQty?: number;
  tickSize?: number;
  minNotional?: number;
}

export type LiveOrderBookFetchResult =
  | { status: 'LIVE'; data: OrderBookSnapshot }
  | { status: 'UNAVAILABLE'; reason: string; timestamp: number };

export type LiveBookTickerFetchResult =
  | { status: 'LIVE'; data: BookTickerQuote }
  | { status: 'UNAVAILABLE'; reason: string; timestamp: number };

export type SupportedSpotPairsFetchResult =
  | { status: 'LIVE'; pairs: SupportedSpotPairMeta[]; timestamp: number }
  | { status: 'UNAVAILABLE'; pairs: []; reason: string; timestamp: number };

/**
 * Step 3 Real Spread Formula:
 * Spread = Best Ask - Best Bid
 * Mid Price = (Best Ask + Best Bid) / 2
 * Spread Percentage = (Spread / Mid Price) * 100
 */
export function calculateOrderBookSpread(bestBid: number, bestAsk: number): SpreadCalculationResult {
  if (!Number.isFinite(bestBid) || !Number.isFinite(bestAsk) || bestBid <= 0 || bestAsk <= 0 || bestAsk <= bestBid) {
    return { spread: 0, midPrice: 0, spreadPct: 0 };
  }
  const spread = bestAsk - bestBid;
  const midPrice = (bestAsk + bestBid) / 2;
  const spreadPct = midPrice > 0 ? (spread / midPrice) * 100 : 0;
  return { spread, midPrice, spreadPct };
}

/**
 * Parses a genuine Binance Spot GET /api/v3/depth payload into an OrderBookSnapshot.
 * Rejects invalid, empty, or crossed order books without inventing synthetic liquidity.
 */
export function parseBinanceDepthResponse(
  symbol: string,
  raw: { bids?: Array<[string | number, string | number]>; asks?: Array<[string | number, string | number]>; lastUpdateId?: number } | null | undefined,
  observedAt: number = Date.now()
): OrderBookSnapshot | null {
  if (!raw || !Array.isArray(raw.bids) || !Array.isArray(raw.asks)) return null;

  const normalizeSide = (rows: Array<[string | number, string | number]>): OrderBookLevel[] => {
    const out: OrderBookLevel[] = [];
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 2) return [];
      const price = typeof row[0] === 'number' ? row[0] : parseFloat(row[0]);
      const quantity = typeof row[1] === 'number' ? row[1] : parseFloat(row[1]);
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(quantity) || quantity <= 0) {
        return [];
      }
      out.push({ price, quantity, totalUsdt: price * quantity });
    }
    return out;
  };

  const bids = normalizeSide(raw.bids).sort((a, b) => b.price - a.price);
  const asks = normalizeSide(raw.asks).sort((a, b) => a.price - b.price);

  if (bids.length === 0 || asks.length === 0) return null;

  const bestBid = bids[0].price;
  const bestAsk = asks[0].price;
  if (!(bestAsk > bestBid)) return null;

  const { spread, midPrice, spreadPct } = calculateOrderBookSpread(bestBid, bestAsk);
  const bidLiquidityUsdt = bids.reduce((a, b) => a + b.totalUsdt, 0);
  const askLiquidityUsdt = asks.reduce((a, b) => a + b.totalUsdt, 0);
  const total = bidLiquidityUsdt + askLiquidityUsdt;

  return {
    symbol: symbol.replace(/[^A-Za-z0-9/]/g, '').toUpperCase(),
    bids,
    asks,
    bestBid,
    bestAsk,
    spread,
    midPrice,
    spreadPct,
    bidLiquidityUsdt,
    askLiquidityUsdt,
    imbalancePct: total > 0 ? ((bidLiquidityUsdt - askLiquidityUsdt) / total) * 100 : 0,
    biggestBidWall: [...bids].sort((a, b) => b.totalUsdt - a.totalUsdt)[0] || null,
    biggestAskWall: [...asks].sort((a, b) => b.totalUsdt - a.totalUsdt)[0] || null,
    lastUpdateId: typeof raw.lastUpdateId === 'number' ? raw.lastUpdateId : undefined,
    source: 'BINANCE_LIVE',
    timestamp: observedAt,
  };
}

/**
 * Parses a genuine Binance Spot GET /api/v3/ticker/bookTicker payload into a BookTickerQuote.
 */
export function parseBinanceBookTickerResponse(
  symbol: string,
  raw: { symbol?: string; bidPrice?: string | number; bidQty?: string | number; askPrice?: string | number; askQty?: string | number } | null | undefined,
  observedAt: number = Date.now()
): BookTickerQuote | null {
  if (!raw) return null;
  const bidPrice = typeof raw.bidPrice === 'number' ? raw.bidPrice : parseFloat(String(raw.bidPrice ?? ''));
  const bidQty = typeof raw.bidQty === 'number' ? raw.bidQty : parseFloat(String(raw.bidQty ?? ''));
  const askPrice = typeof raw.askPrice === 'number' ? raw.askPrice : parseFloat(String(raw.askPrice ?? ''));
  const askQty = typeof raw.askQty === 'number' ? raw.askQty : parseFloat(String(raw.askQty ?? ''));

  if (
    !Number.isFinite(bidPrice) || bidPrice <= 0 ||
    !Number.isFinite(askPrice) || askPrice <= 0 ||
    !Number.isFinite(bidQty) || bidQty <= 0 ||
    !Number.isFinite(askQty) || askQty <= 0 ||
    askPrice <= bidPrice
  ) {
    return null;
  }

  const { spread, midPrice, spreadPct } = calculateOrderBookSpread(bidPrice, askPrice);
  return {
    symbol: String(raw.symbol || symbol).toUpperCase(),
    bidPrice,
    bidQty,
    askPrice,
    askQty,
    spread,
    midPrice,
    spreadPct,
    timestamp: observedAt,
    source: 'BINANCE_LIVE',
  };
}

/**
 * Validates that an order book snapshot is genuine, fresh, and mathematically consistent.
 */
export function validateOrderBookSnapshot(
  orderBook: OrderBookSnapshot | null | undefined,
  nowMs: number = Date.now(),
  maxAgeMs: number = DEFAULT_ORDER_BOOK_MAX_AGE_MS
): MarketDataValidationResult {
  if (!orderBook) {
    return { valid: false, reason: 'Live Binance Spot order book is unavailable.' };
  }
  if (orderBook.source !== 'BINANCE_LIVE') {
    return { valid: false, reason: `Order book source "${orderBook.source}" is not live Binance Spot data.` };
  }
  if (!Number.isFinite(orderBook.timestamp) || orderBook.timestamp <= 0) {
    return { valid: false, reason: 'Order book timestamp is invalid or missing.' };
  }
  const ageMs = nowMs - orderBook.timestamp;
  if (ageMs > maxAgeMs) {
    return {
      valid: false,
      reason: `Stale order book rejected (${Math.round(ageMs / 1000)}s old > ${Math.round(maxAgeMs / 1000)}s max age).`,
    };
  }
  if (orderBook.timestamp - nowMs > MAX_FUTURE_CLOCK_SKEW_MS) {
    return { valid: false, reason: 'Order book timestamp is abnormally far in the future.' };
  }
  if (!Array.isArray(orderBook.bids) || orderBook.bids.length === 0 || !Array.isArray(orderBook.asks) || orderBook.asks.length === 0) {
    return { valid: false, reason: 'Invalid order book: bids or asks depth is empty.' };
  }

  for (let i = 0; i < orderBook.bids.length; i++) {
    const lvl = orderBook.bids[i];
    if (!lvl || !Number.isFinite(lvl.price) || lvl.price <= 0 || !Number.isFinite(lvl.quantity) || lvl.quantity <= 0) {
      return { valid: false, reason: 'Invalid order book: non-positive or NaN bid level.' };
    }
    if (i > 0 && lvl.price > orderBook.bids[i - 1].price + 1e-12) {
      return { valid: false, reason: 'Invalid order book: bids are not ordered from highest to lowest.' };
    }
  }

  for (let i = 0; i < orderBook.asks.length; i++) {
    const lvl = orderBook.asks[i];
    if (!lvl || !Number.isFinite(lvl.price) || lvl.price <= 0 || !Number.isFinite(lvl.quantity) || lvl.quantity <= 0) {
      return { valid: false, reason: 'Invalid order book: non-positive or NaN ask level.' };
    }
    if (i > 0 && lvl.price < orderBook.asks[i - 1].price - 1e-12) {
      return { valid: false, reason: 'Invalid order book: asks are not ordered from lowest to highest.' };
    }
  }

  const topBid = orderBook.bids[0].price;
  const topAsk = orderBook.asks[0].price;
  if (!(topAsk > topBid)) {
    return {
      valid: false,
      reason: `Invalid crossed order book rejected (bestBid ${topBid} >= bestAsk ${topAsk}).`,
    };
  }

  const { spread, midPrice, spreadPct } = calculateOrderBookSpread(topBid, topAsk);
  return { valid: true, spread, midPrice, spreadPct };
}

/**
 * Validates that a Binance bookTicker quote is genuine, fresh, and uncrossed.
 */
export function validateBookTickerQuote(
  quote: BookTickerQuote | null | undefined,
  nowMs: number = Date.now(),
  maxAgeMs: number = DEFAULT_ORDER_BOOK_MAX_AGE_MS
): MarketDataValidationResult {
  if (!quote) {
    return { valid: false, reason: 'Binance Spot bookTicker quote is unavailable.' };
  }
  if (quote.source !== 'BINANCE_LIVE') {
    return { valid: false, reason: 'BookTicker quote is not from live Binance Spot feed.' };
  }
  if (!Number.isFinite(quote.timestamp) || quote.timestamp <= 0) {
    return { valid: false, reason: 'BookTicker timestamp is invalid.' };
  }
  if (nowMs - quote.timestamp > maxAgeMs) {
    return { valid: false, reason: 'BookTicker quote is stale.' };
  }
  if (
    !Number.isFinite(quote.bidPrice) || quote.bidPrice <= 0 ||
    !Number.isFinite(quote.askPrice) || quote.askPrice <= 0 ||
    !Number.isFinite(quote.bidQty) || quote.bidQty <= 0 ||
    !Number.isFinite(quote.askQty) || quote.askQty <= 0 ||
    quote.askPrice <= quote.bidPrice
  ) {
    return { valid: false, reason: 'Invalid or crossed Binance Spot bookTicker prices/quantities.' };
  }
  const { spread, midPrice, spreadPct } = calculateOrderBookSpread(quote.bidPrice, quote.askPrice);
  return { valid: true, spread, midPrice, spreadPct };
}

export async function fetchLiveSpotOrderBookResult(
  symbol: string,
  limit: number = 20
): Promise<LiveOrderBookFetchResult> {
  const clean = symbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const safeLimit = Math.min(100, Math.max(5, limit));

  try {
    const res = await fetch(`/api/market/orderbook?symbol=${encodeURIComponent(clean)}&limit=${safeLimit}&marketType=SPOT`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) {
        const snapshot = json.data as OrderBookSnapshot;
        const { spread, midPrice, spreadPct } = calculateOrderBookSpread(snapshot.bestBid, snapshot.bestAsk);
        const normalized: OrderBookSnapshot = {
          ...snapshot,
          spread: snapshot.spread ?? spread,
          midPrice: snapshot.midPrice ?? midPrice,
          spreadPct,
        };
        const check = validateOrderBookSnapshot(normalized);
        if (check.valid) {
          return { status: 'LIVE', data: normalized };
        }
      }
    }
  } catch {
    // try direct Binance Spot endpoints
  }

  const directEndpoints = [
    `https://api.binance.com/api/v3/depth?symbol=${clean}&limit=${safeLimit}`,
    `https://data-api.binance.vision/api/v3/depth?symbol=${clean}&limit=${safeLimit}`,
  ];
  for (const url of directEndpoints) {
    try {
      const directRes = await fetch(url);
      if (!directRes.ok) continue;
      const raw: any = await directRes.json();
      const parsed = parseBinanceDepthResponse(clean, raw, Date.now());
      if (parsed && validateOrderBookSnapshot(parsed).valid) {
        return { status: 'LIVE', data: parsed };
      }
    } catch {
      // try next endpoint
    }
  }

  return {
    status: 'UNAVAILABLE',
    reason: `Binance Spot depth unavailable for ${symbol}.`,
    timestamp: Date.now(),
  };
}

export async function fetchLiveOrderBook(
  symbol: string,
  limit: number = 20,
  marketType: 'SPOT' | 'FUTURES' = 'SPOT'
): Promise<OrderBookSnapshot | null> {
  if (marketType === 'SPOT') {
    const res = await fetchLiveSpotOrderBookResult(symbol, limit);
    return res.status === 'LIVE' ? res.data : null;
  }

  const clean = symbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  try {
    const res = await fetch(`/api/market/orderbook?symbol=${encodeURIComponent(clean)}&limit=${limit}&marketType=${marketType}`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) {
        const snapshot = json.data as OrderBookSnapshot;
        const { spread, midPrice, spreadPct } = calculateOrderBookSpread(snapshot.bestBid, snapshot.bestAsk);
        return {
          ...snapshot,
          spread: snapshot.spread ?? spread,
          midPrice: snapshot.midPrice ?? midPrice,
          spreadPct,
        };
      }
    }
  } catch {
    // unavailable
  }
  return null;
}

export async function fetchBinanceBookTicker(symbol: string): Promise<LiveBookTickerFetchResult> {
  const clean = symbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  try {
    const res = await fetch(`/api/market/book-ticker?symbol=${encodeURIComponent(clean)}`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) {
        const quote = json.data as BookTickerQuote;
        if (validateBookTickerQuote(quote).valid) {
          return { status: 'LIVE', data: quote };
        }
      }
    }
  } catch {
    // try direct public Spot bookTicker
  }

  const directEndpoints = [
    `https://api.binance.com/api/v3/ticker/bookTicker?symbol=${clean}`,
    `https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${clean}`,
  ];
  for (const url of directEndpoints) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const raw: any = await res.json();
      const parsed = parseBinanceBookTickerResponse(clean, raw, Date.now());
      if (parsed && validateBookTickerQuote(parsed).valid) {
        return { status: 'LIVE', data: parsed };
      }
    } catch {
      // try next
    }
  }

  return {
    status: 'UNAVAILABLE',
    reason: `Binance Spot bookTicker unavailable for ${symbol}.`,
    timestamp: Date.now(),
  };
}

export async function fetchSupportedBinanceSpotPairs(quoteAsset: string = 'USDT'): Promise<SupportedSpotPairsFetchResult> {
  try {
    const res = await fetch(`/api/market/spot-pairs?quote=${encodeURIComponent(quoteAsset.toUpperCase())}&limit=1000`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data) && json.data.length > 0) {
        return {
          status: 'LIVE',
          pairs: json.data as SupportedSpotPairMeta[],
          timestamp: Number(json.timestamp || Date.now()),
        };
      }
    }
  } catch {
    // try direct Spot exchangeInfo
  }

  const directEndpoints = [
    'https://api.binance.com/api/v3/exchangeInfo?permissions=SPOT',
    'https://data-api.binance.vision/api/v3/exchangeInfo?permissions=SPOT',
  ];
  for (const url of directEndpoints) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const raw: any = await res.json();
      if (!Array.isArray(raw?.symbols)) continue;
      const targetQuote = quoteAsset.toUpperCase();
      const pairs: SupportedSpotPairMeta[] = [];
      for (const s of raw.symbols) {
        if (s?.status !== 'TRADING' || s?.isSpotTradingAllowed === false) continue;
        const q = String(s.quoteAsset || '').toUpperCase();
        if (targetQuote !== 'ALL' && q !== targetQuote) continue;
        const lotFilter = (s.filters || []).find((f: any) => f.filterType === 'LOT_SIZE');
        const priceFilter = (s.filters || []).find((f: any) => f.filterType === 'PRICE_FILTER');
        const notionalFilter = (s.filters || []).find((f: any) => f.filterType === 'NOTIONAL' || f.filterType === 'MIN_NOTIONAL');
        pairs.push({
          exchangeSymbol: String(s.symbol).toUpperCase(),
          symbol: `${String(s.baseAsset).toUpperCase()}/${q}`,
          baseAsset: String(s.baseAsset).toUpperCase(),
          quoteAsset: q,
          stepSize: lotFilter ? parseFloat(lotFilter.stepSize) : undefined,
          minQty: lotFilter ? parseFloat(lotFilter.minQty) : undefined,
          tickSize: priceFilter ? parseFloat(priceFilter.tickSize) : undefined,
          minNotional: notionalFilter ? parseFloat(notionalFilter.minNotional || '5') : 5,
        });
      }
      if (pairs.length > 0) {
        return { status: 'LIVE', pairs, timestamp: Date.now() };
      }
    } catch {
      // try next
    }
  }

  return {
    status: 'UNAVAILABLE',
    pairs: [],
    reason: 'Binance Spot trading pairs catalog unavailable.',
    timestamp: Date.now(),
  };
}

export async function fetchInstitutionalSentiment(
  symbol: string,
  period: string = '1h'
): Promise<InstitutionalSentimentData | null> {
  const clean = symbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  try {
    const res = await fetch(`/api/market/institutional?symbol=${encodeURIComponent(clean)}&period=${encodeURIComponent(period)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.success && json.data ? (json.data as InstitutionalSentimentData) : null;
  } catch {
    return null;
  }
}

export async function fetchAssetFundamentals(symbol: string): Promise<FundamentalMetricsData | null> {
  const clean = symbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  try {
    const res = await fetch(`/api/market/fundamentals?symbol=${encodeURIComponent(clean)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return json.success && json.data ? (json.data as FundamentalMetricsData) : null;
  } catch {
    return null;
  }
}

export async function fetchFullRealMarketAnalysis(
  symbol: string,
  timeframe: TimeframeOption = '1h',
  marketType: 'SPOT' | 'FUTURES' = 'SPOT'
): Promise<{
  candles: Candle[];
  source: 'BINANCE_LIVE' | 'BINANCE_DIRECT' | 'FALLBACK';
  orderbook: OrderBookSnapshot | null;
  fundamentals: FundamentalMetricsData | null;
  institutional: InstitutionalSentimentData | null;
  analysis: RealMarketAnalysisResult;
}> {
  const periodMap: Record<string, string> = {
    '1m': '5m',
    '2m': '5m',
    '3m': '5m',
    '5m': '5m',
    '15m': '15m',
    '30m': '30m',
    '1h': '1h',
    '2h': '2h',
    '4h': '4h',
    '1d': '1d',
    '1w': '1d',
    '1M': '1d',
    '1y': '1d',
  };
  const derivPeriod = periodMap[timeframe] || '1h';

  const [candleRes, orderbookRes, institutionalRes, fundamentalsRes] = await Promise.allSettled([
    fetchRealCandles(symbol, timeframe, 80, marketType),
    fetchLiveOrderBook(symbol, 20, marketType),
    fetchInstitutionalSentiment(symbol, derivPeriod),
    fetchAssetFundamentals(symbol),
  ]);

  const candles = candleRes.status === 'fulfilled' ? candleRes.value.candles : [];
  const source = candleRes.status === 'fulfilled' ? candleRes.value.source : 'FALLBACK';
  const orderbook = orderbookRes.status === 'fulfilled' ? orderbookRes.value : null;
  const institutional = institutionalRes.status === 'fulfilled' ? institutionalRes.value : null;
  const fundamentals = fundamentalsRes.status === 'fulfilled' ? fundamentalsRes.value : null;

  const analysis = analyzeRealMarket({
    symbol,
    timeframe,
    candles,
    orderbook,
    fundamentals,
    institutional,
  });

  return {
    candles,
    source,
    orderbook,
    fundamentals,
    institutional,
    analysis,
  };
}

export const CHART_ANALYSIS_TIMEFRAMES = ['1m', '2m', '5m', '15m', '1h'] as const;
export type ChartAnalysisTimeframe = (typeof CHART_ANALYSIS_TIMEFRAMES)[number];

export interface TimeframeChartSnapshot {
  timeframe: ChartAnalysisTimeframe;
  candles: Candle[];
  source: 'BINANCE_LIVE' | 'BINANCE_DIRECT' | 'FALLBACK';
  analysis: RealMarketAnalysisResult;
}

export interface MultiTimeframeAnalysisBundle {
  symbol: string;
  marketType: 'SPOT' | 'FUTURES';
  updatedAt: number;
  snapshots: Record<ChartAnalysisTimeframe, TimeframeChartSnapshot>;
  orderbook: OrderBookSnapshot | null;
  fundamentals: FundamentalMetricsData | null;
  institutional: InstitutionalSentimentData | null;
  consensus: {
    bullishCount: number;
    bearishCount: number;
    neutralCount: number;
    avgScore: number;
    verdict: 'STRONG_BUY' | 'BUY' | 'NEUTRAL' | 'SELL' | 'STRONG_SELL';
    shortTermBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    swingBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  };
}

export function summarizeMultiTimeframeConsensus(
  analyses: RealMarketAnalysisResult[]
): MultiTimeframeAnalysisBundle['consensus'] {
  if (analyses.length === 0) {
    return {
      bullishCount: 0,
      bearishCount: 0,
      neutralCount: 0,
      avgScore: 0,
      verdict: 'NEUTRAL',
      shortTermBias: 'NEUTRAL',
      swingBias: 'NEUTRAL',
    };
  }
  let bullishCount = 0;
  let bearishCount = 0;
  let neutralCount = 0;
  let scoreSum = 0;

  for (const a of analyses) {
    scoreSum += a.overallScore;
    if (a.verdict === 'STRONG_BUY' || a.verdict === 'BUY') bullishCount += 1;
    else if (a.verdict === 'STRONG_SELL' || a.verdict === 'SELL') bearishCount += 1;
    else neutralCount += 1;
  }

  const avgScore = Math.round(scoreSum / analyses.length);
  const verdict: MultiTimeframeAnalysisBundle['consensus']['verdict'] =
    avgScore >= 38
      ? 'STRONG_BUY'
      : avgScore >= 14
      ? 'BUY'
      : avgScore <= -38
      ? 'STRONG_SELL'
      : avgScore <= -14
      ? 'SELL'
      : 'NEUTRAL';

  const shortTerm = analyses.filter((a) => a.timeframe === '1m' || a.timeframe === '2m' || a.timeframe === '5m');
  const swing = analyses.filter((a) => a.timeframe === '15m' || a.timeframe === '1h');
  const avgOf = (list: RealMarketAnalysisResult[]) =>
    list.length > 0 ? list.reduce((s, item) => s + item.overallScore, 0) / list.length : 0;

  const shortAvg = avgOf(shortTerm);
  const swingAvg = avgOf(swing);

  return {
    bullishCount,
    bearishCount,
    neutralCount,
    avgScore,
    verdict,
    shortTermBias: shortAvg >= 12 ? 'BULLISH' : shortAvg <= -12 ? 'BEARISH' : 'NEUTRAL',
    swingBias: swingAvg >= 12 ? 'BULLISH' : swingAvg <= -12 ? 'BEARISH' : 'NEUTRAL',
  };
}

export async function fetchMultiTimeframeChartAnalysis(
  symbol: string,
  marketType: 'SPOT' | 'FUTURES' = 'SPOT'
): Promise<MultiTimeframeAnalysisBundle> {
  const [tfResults, orderbookRes, institutionalRes, fundamentalsRes] = await Promise.all([
    Promise.all(
      CHART_ANALYSIS_TIMEFRAMES.map((tf) => fetchRealCandles(symbol, tf, 80, marketType))
    ),
    fetchLiveOrderBook(symbol, 20, marketType).catch(() => null),
    fetchInstitutionalSentiment(symbol, '15m').catch(() => null),
    fetchAssetFundamentals(symbol).catch(() => null),
  ]);

  const orderbook = orderbookRes ?? null;
  const institutional = institutionalRes ?? null;
  const fundamentals = fundamentalsRes ?? null;

  const snapshots = {} as Record<ChartAnalysisTimeframe, TimeframeChartSnapshot>;
  const analyses: RealMarketAnalysisResult[] = [];

  CHART_ANALYSIS_TIMEFRAMES.forEach((tf, idx) => {
    const candleData = tfResults[idx] || { candles: [], source: 'FALLBACK' as const };
    const analysis = analyzeRealMarket({
      symbol,
      timeframe: tf,
      candles: candleData.candles,
      orderbook,
      fundamentals,
      institutional,
    });
    snapshots[tf] = {
      timeframe: tf,
      candles: candleData.candles,
      source: candleData.source,
      analysis,
    };
    analyses.push(analysis);
  });

  return {
    symbol,
    marketType,
    updatedAt: Date.now(),
    snapshots,
    orderbook,
    fundamentals,
    institutional,
    consensus: summarizeMultiTimeframeConsensus(analyses),
  };
}

