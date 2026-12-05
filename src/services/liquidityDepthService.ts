import { BotModel, OrderBookLevel, OrderBookSnapshot } from '../types/trading';

export const TOP_OF_BOOK_THRESHOLD_PCT = 10;

export type LiquiditySeverity = 'NOMINAL' | 'WARNING' | 'CRITICAL' | 'UNAVAILABLE';

export interface BotPositionNotional {
  notionalUsdt: number;
  side: 'LONG' | 'SHORT';
  source: 'OPEN_FUTURES' | 'OPEN_SPOT' | 'CONFIGURED_NOTIONAL';
  hasOpenPosition: boolean;
}

export interface BotLiquidityImpact {
  botId: string;
  botName: string;
  pair: string;
  marketType: 'SPOT' | 'FUTURES';
  side: 'LONG' | 'SHORT';
  positionNotionalUsdt: number;
  positionSource: BotPositionNotional['source'];
  topBidDepthUsdt: number;
  topAskDepthUsdt: number;
  relevantTopDepthUsdt: number;
  relevantBookSide: 'BIDS' | 'ASKS';
  topOfBookSafeLimitUsdt: number;
  topOfBookRatioPct: number;
  topBidRatioPct: number;
  topAskRatioPct: number;
  exceedsThreshold: boolean;
  severity: LiquiditySeverity;
  levelsSwept: number;
  estimatedVwapPrice: number;
  estimatedSlippagePct: number;
  totalSideLiquidityUsdt: number;
  bookTimestamp: number;
}

export interface DepthCurvePoint {
  price: number;
  levelUsdt: number;
  cumulativeUsdt: number;
  side: 'BID' | 'ASK';
  distanceFromMidPct: number;
}

export interface D3DepthChartModel {
  symbol: string;
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  spreadPct: number;
  topBidUsdt: number;
  topAskUsdt: number;
  maxCumulativeUsdt: number;
  bids: DepthCurvePoint[];
  asks: DepthCurvePoint[];
}

export function computeBotPositionNotional(
  bot: BotModel,
  livePrice?: number
): BotPositionNotional {
  const cfg = bot.config || { investmentAmount: 0 };
  const isFutures = bot.strategy === 'FUTURES_GRID';

  if (isFutures && bot.futuresPosition && (bot.futuresPosition.quantity ?? 0) > 1e-8) {
    const qty = Number(bot.futuresPosition.quantity) || 0;
    const px =
      (livePrice && Number.isFinite(livePrice) && livePrice > 0 ? livePrice : 0) ||
      Number(bot.futuresPosition.entryPrice) ||
      0;
    const notional = qty * px;
    return {
      notionalUsdt: Number.isFinite(notional) && notional > 0 ? notional : 0,
      side: bot.futuresPosition.side === 'SHORT' ? 'SHORT' : 'LONG',
      source: 'OPEN_FUTURES',
      hasOpenPosition: true,
    };
  }

  if (!isFutures && bot.openPosition && (bot.openPosition.quantity ?? 0) > 1e-8) {
    const qty = Number(bot.openPosition.quantity) || 0;
    const px =
      (livePrice && Number.isFinite(livePrice) && livePrice > 0 ? livePrice : 0) ||
      Number(bot.openPosition.entryPrice) ||
      0;
    const notional = px > 0 ? qty * px : Number(bot.openPosition.entryTotal) || 0;
    return {
      notionalUsdt: Number.isFinite(notional) && notional > 0 ? notional : 0,
      side: 'LONG',
      source: 'OPEN_SPOT',
      hasOpenPosition: true,
    };
  }

  const baseCapital = Math.max(0, Number(cfg.investmentAmount) || 0);
  const leverage = isFutures ? Math.max(1, Number(cfg.leverage) || 1) : 1;
  const configuredSide: 'LONG' | 'SHORT' =
    isFutures && cfg.futuresSide === 'SHORT' ? 'SHORT' : 'LONG';

  return {
    notionalUsdt: baseCapital * leverage,
    side: configuredSide,
    source: 'CONFIGURED_NOTIONAL',
    hasOpenPosition: false,
  };
}

function estimateBookSweepImpact(
  levels: OrderBookLevel[],
  targetNotionalUsdt: number,
  topPrice: number
): { levelsSwept: number; vwapPrice: number; slippagePct: number } {
  if (!levels.length || targetNotionalUsdt <= 0 || topPrice <= 0) {
    return { levelsSwept: 0, vwapPrice: topPrice, slippagePct: 0 };
  }

  let remainingUsdt = targetNotionalUsdt;
  let filledQty = 0;
  let filledUsdt = 0;
  let levelsSwept = 0;

  for (const lvl of levels) {
    if (remainingUsdt <= 1e-8) break;
    if (!Number.isFinite(lvl.price) || lvl.price <= 0 || !Number.isFinite(lvl.totalUsdt) || lvl.totalUsdt <= 0) {
      continue;
    }
    levelsSwept += 1;
    const takeUsdt = Math.min(remainingUsdt, lvl.totalUsdt);
    const takeQty = takeUsdt / lvl.price;
    filledUsdt += takeUsdt;
    filledQty += takeQty;
    remainingUsdt -= takeUsdt;
  }

  if (filledQty <= 0) {
    return { levelsSwept: 0, vwapPrice: topPrice, slippagePct: 0 };
  }

  const vwapPrice = filledUsdt / filledQty;
  const slippagePct = Math.abs(vwapPrice - topPrice) / topPrice * 100;
  return {
    levelsSwept,
    vwapPrice,
    slippagePct: Number.isFinite(slippagePct) ? slippagePct : 0,
  };
}

export function evaluateBotLiquidityImpact(params: {
  bot: BotModel;
  orderBook: OrderBookSnapshot | null | undefined;
  livePrice?: number;
  thresholdPct?: number;
}): BotLiquidityImpact {
  const {
    bot,
    orderBook,
    livePrice,
    thresholdPct = TOP_OF_BOOK_THRESHOLD_PCT,
  } = params;

  const marketType: 'SPOT' | 'FUTURES' = bot.strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT';
  const pos = computeBotPositionNotional(bot, livePrice);

  if (
    !orderBook ||
    orderBook.source === 'UNAVAILABLE' ||
    !orderBook.bids?.length ||
    !orderBook.asks?.length
  ) {
    return {
      botId: bot.id,
      botName: bot.name,
      pair: bot.pair,
      marketType,
      side: pos.side,
      positionNotionalUsdt: pos.notionalUsdt,
      positionSource: pos.source,
      topBidDepthUsdt: 0,
      topAskDepthUsdt: 0,
      relevantTopDepthUsdt: 0,
      relevantBookSide: pos.side === 'SHORT' ? 'ASKS' : 'BIDS',
      topOfBookSafeLimitUsdt: 0,
      topOfBookRatioPct: 0,
      topBidRatioPct: 0,
      topAskRatioPct: 0,
      exceedsThreshold: false,
      severity: 'UNAVAILABLE',
      levelsSwept: 0,
      estimatedVwapPrice: 0,
      estimatedSlippagePct: 0,
      totalSideLiquidityUsdt: 0,
      bookTimestamp: 0,
    };
  }

  const topBidDepthUsdt = Math.max(0, Number(orderBook.bids[0]?.totalUsdt) || 0);
  const topAskDepthUsdt = Math.max(0, Number(orderBook.asks[0]?.totalUsdt) || 0);

  // If holding a LONG/Spot position, market exit sells into BIDS[0].
  // If holding a SHORT position, market exit buys from ASKS[0].
  // When flat/configured, LONG entries hit ASKS[0] and exits hit BIDS[0]; checking the tighter/exit L1 side protects against thin top-of-book.
  const relevantBookSide: 'BIDS' | 'ASKS' = pos.hasOpenPosition
    ? pos.side === 'SHORT'
      ? 'ASKS'
      : 'BIDS'
    : pos.side === 'SHORT'
    ? 'BIDS'
    : 'ASKS';

  const relevantTopDepthUsdt =
    relevantBookSide === 'BIDS' ? topBidDepthUsdt : topAskDepthUsdt;
  const relevantLevels =
    relevantBookSide === 'BIDS' ? orderBook.bids : orderBook.asks;
  const topPrice = relevantLevels[0]?.price || (relevantBookSide === 'BIDS' ? orderBook.bestBid : orderBook.bestAsk);

  const topBidRatioPct = topBidDepthUsdt > 0 ? (pos.notionalUsdt / topBidDepthUsdt) * 100 : (pos.notionalUsdt > 0 ? 100 : 0);
  const topAskRatioPct = topAskDepthUsdt > 0 ? (pos.notionalUsdt / topAskDepthUsdt) * 100 : (pos.notionalUsdt > 0 ? 100 : 0);
  const topOfBookRatioPct = relevantTopDepthUsdt > 0 ? (pos.notionalUsdt / relevantTopDepthUsdt) * 100 : (pos.notionalUsdt > 0 ? 100 : 0);
  const topOfBookSafeLimitUsdt = relevantTopDepthUsdt * (thresholdPct / 100);
  const exceedsThreshold = pos.notionalUsdt > 0 && topOfBookRatioPct > thresholdPct;

  let severity: LiquiditySeverity = 'NOMINAL';
  if (exceedsThreshold) {
    severity = topOfBookRatioPct >= 50 ? 'CRITICAL' : 'WARNING';
  }

  const sweep = estimateBookSweepImpact(relevantLevels, pos.notionalUsdt, topPrice);
  const totalSideLiquidityUsdt = relevantLevels.reduce(
    (sum, lvl) => sum + (Number.isFinite(lvl.totalUsdt) ? lvl.totalUsdt : 0),
    0
  );

  return {
    botId: bot.id,
    botName: bot.name,
    pair: bot.pair,
    marketType,
    side: pos.side,
    positionNotionalUsdt: pos.notionalUsdt,
    positionSource: pos.source,
    topBidDepthUsdt,
    topAskDepthUsdt,
    relevantTopDepthUsdt,
    relevantBookSide,
    topOfBookSafeLimitUsdt,
    topOfBookRatioPct,
    topBidRatioPct,
    topAskRatioPct,
    exceedsThreshold,
    severity,
    levelsSwept: sweep.levelsSwept,
    estimatedVwapPrice: sweep.vwapPrice,
    estimatedSlippagePct: sweep.slippagePct,
    totalSideLiquidityUsdt,
    bookTimestamp: orderBook.timestamp,
  };
}

export function buildD3DepthChartModel(orderBook: OrderBookSnapshot): D3DepthChartModel {
  const sortedBidsDesc = [...(orderBook.bids || [])]
    .filter((l) => Number.isFinite(l.price) && l.price > 0 && Number.isFinite(l.totalUsdt) && l.totalUsdt > 0)
    .sort((a, b) => b.price - a.price);

  const sortedAsksAsc = [...(orderBook.asks || [])]
    .filter((l) => Number.isFinite(l.price) && l.price > 0 && Number.isFinite(l.totalUsdt) && l.totalUsdt > 0)
    .sort((a, b) => a.price - b.price);

  const bestBid = sortedBidsDesc[0]?.price ?? orderBook.bestBid ?? 0;
  const bestAsk = sortedAsksAsc[0]?.price ?? orderBook.bestAsk ?? 0;
  const midPrice = bestBid > 0 && bestAsk > 0 ? (bestBid + bestAsk) / 2 : bestBid || bestAsk || 1;
  const spreadPct = midPrice > 0 && bestAsk > bestBid ? ((bestAsk - bestBid) / midPrice) * 100 : 0;

  let bidCum = 0;
  const bidsDescCum: DepthCurvePoint[] = sortedBidsDesc.map((lvl) => {
    bidCum += lvl.totalUsdt;
    return {
      price: lvl.price,
      levelUsdt: lvl.totalUsdt,
      cumulativeUsdt: bidCum,
      side: 'BID',
      distanceFromMidPct: ((lvl.price - midPrice) / midPrice) * 100,
    };
  });
  // D3 area chart renders left-to-right in ascending price order
  const bids = bidsDescCum.reverse();

  let askCum = 0;
  const asks: DepthCurvePoint[] = sortedAsksAsc.map((lvl) => {
    askCum += lvl.totalUsdt;
    return {
      price: lvl.price,
      levelUsdt: lvl.totalUsdt,
      cumulativeUsdt: askCum,
      side: 'ASK',
      distanceFromMidPct: ((lvl.price - midPrice) / midPrice) * 100,
    };
  });

  return {
    symbol: orderBook.symbol,
    bestBid,
    bestAsk,
    midPrice,
    spreadPct,
    topBidUsdt: sortedBidsDesc[0]?.totalUsdt ?? 0,
    topAskUsdt: sortedAsksAsc[0]?.totalUsdt ?? 0,
    maxCumulativeUsdt: Math.max(bidCum, askCum, 1),
    bids,
    asks,
  };
}
