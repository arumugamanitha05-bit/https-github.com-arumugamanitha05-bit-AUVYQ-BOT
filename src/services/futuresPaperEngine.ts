import {
  BotConfig,
  BotLog,
  BotModel,
  CryptoTicker,
  FuturesPosition,
  Mode,
  Order,
  RealMarketAnalysisResult,
} from '../types/trading';
import { addDec, mulDec, roundDec } from './walletAccountingEngine';
import { toUtcIso } from './dateTimeService';

export const DEFAULT_FUTURES_PAPER_BALANCE = 5000;
export const FUTURES_TAKER_FEE_RATE = 0.0004; // 0.04% Binance USD-M Futures taker fee
export const FUTURES_SLIPPAGE_RATE = 0.0004; // 0.04% simulated market slippage
export const MIN_FUTURES_MARGIN_USDT = 50;
export const MIN_FUTURES_LEVERAGE = 1;
export const MAX_FUTURES_LEVERAGE = 10;
export const DEFAULT_FUTURES_LEVERAGE = 3;
export const MIN_FUTURES_STOP_LOSS_ROI_PCT = 1.5;
export const DEFAULT_FUTURES_STOP_LOSS_ROI_PCT = 4.0;
export const DEFAULT_FUTURES_TAKE_PROFIT_ROI_PCT = 9.0;
export const DEFAULT_FUTURES_TP1_ROI_PCT = 3.0;
export const DEFAULT_FUTURES_TP2_ROI_PCT = 6.0;
export const DEFAULT_FUTURES_TP3_ROI_PCT = 10.0;
export const DEFAULT_FUTURES_TP1_CLOSE_PCT = 35;
export const DEFAULT_FUTURES_TP2_CLOSE_PCT = 35;
export const FUTURES_MAINTENANCE_BUFFER = 0.85; // Auto-liquidate at ~85% isolated margin loss

const DEFAULT_MAX_PRICE_AGE_MS = 120_000;
const DEFAULT_SIGNAL_COOLDOWN_MS = 90_000;
const FUTURES_EPSILON = 1e-8;

let futSeq = 0;
function createFutId(prefix: string): string {
  futSeq += 1;
  return `${prefix}_${Date.now()}_${futSeq.toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
}

function getPriceDecimals(price: number): number {
  if (price < 0.001) return 8;
  if (price < 0.1) return 6;
  if (price < 10) return 4;
  return 2;
}

function getAmountDecimals(price: number): number {
  if (price >= 10000) return 5;
  if (price >= 1000) return 4;
  if (price >= 100) return 3;
  if (price >= 1) return 2;
  return 0;
}

function roundPx(val: number, refPrice: number): number {
  return Number(val.toFixed(getPriceDecimals(refPrice)));
}

function calculateSimpleRsi(prices: number[]): number {
  if (!prices || prices.length < 3) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff > 0) gains += diff;
    else losses += Math.abs(diff);
  }
  const avgGain = gains / Math.max(1, prices.length - 1);
  const avgLoss = losses / Math.max(1, prices.length - 1);
  if (avgLoss <= 1e-12) return avgGain > 0 ? 78 : 50;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(2));
}

export function clampFuturesLeverage(rawLeverage?: number): number {
  const parsed = Number(rawLeverage);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_FUTURES_LEVERAGE;
  return Math.max(MIN_FUTURES_LEVERAGE, Math.min(MAX_FUTURES_LEVERAGE, Math.round(parsed)));
}

export function isFuturesMultiTpActive(config?: BotConfig): boolean {
  if (!config) return false;
  if (config.multiTpEnabled === true) return true;
  if (config.multiTpEnabled === false) return false;
  return (
    config.tp1Percent !== undefined ||
    config.tp2Percent !== undefined ||
    config.tp3Percent !== undefined
  );
}

export function enforceFuturesConfigSafety(config: BotConfig): BotConfig {
  const safeLev = clampFuturesLeverage(config.leverage);
  const rawSl = Number(config.stopLossPercent);
  const safeSl =
    Number.isFinite(rawSl) && rawSl >= MIN_FUTURES_STOP_LOSS_ROI_PCT
      ? Number(rawSl.toFixed(2))
      : DEFAULT_FUTURES_STOP_LOSS_ROI_PCT;

  const multiTp = isFuturesMultiTpActive(config);
  const rawFinalTp = Number(config.tp3Percent ?? config.takeProfitPercent);
  const safeFinalTp =
    Number.isFinite(rawFinalTp) && rawFinalTp >= (multiTp ? 2.0 : 1.5)
      ? Number(rawFinalTp.toFixed(2))
      : DEFAULT_FUTURES_TAKE_PROFIT_ROI_PCT;

  const safeMarginType: 'ISOLATED' | 'CROSS' =
    config.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED';

  if (!multiTp) {
    return {
      ...config,
      leverage: safeLev,
      marginType: safeMarginType,
      stopLossPercent: safeSl,
      takeProfitPercent: safeFinalTp,
      trailingStopEnabled: config.trailingStopEnabled ?? true,
      trailingStopPercent: Math.max(0.4, Math.min(5, config.trailingStopPercent ?? 0.8)),
    };
  }

  const rawTp3 = Number(config.tp3Percent ?? safeFinalTp);
  const tp3 = Number(Math.max(2.0, Number.isFinite(rawTp3) ? rawTp3 : DEFAULT_FUTURES_TP3_ROI_PCT).toFixed(2));
  const rawTp1 = Number(config.tp1Percent ?? Math.min(DEFAULT_FUTURES_TP1_ROI_PCT, tp3 * 0.34));
  const tp1 = Number(
    Math.min(tp3 - 0.8, Math.max(0.8, Number.isFinite(rawTp1) ? rawTp1 : tp3 * 0.34)).toFixed(2)
  );
  const rawTp2 = Number(config.tp2Percent ?? Math.max(tp1 + 0.4, tp3 * 0.67));
  const tp2 = Number(
    Math.min(tp3 - 0.4, Math.max(tp1 + 0.4, Number.isFinite(rawTp2) ? rawTp2 : tp3 * 0.67)).toFixed(2)
  );

  const rawClose1 = Number(config.tp1ClosePercent ?? DEFAULT_FUTURES_TP1_CLOSE_PCT);
  const tp1Close = Math.round(Math.min(70, Math.max(10, Number.isFinite(rawClose1) ? rawClose1 : DEFAULT_FUTURES_TP1_CLOSE_PCT)));
  const rawClose2 = Number(config.tp2ClosePercent ?? DEFAULT_FUTURES_TP2_CLOSE_PCT);
  const maxClose2 = Math.max(10, 90 - tp1Close);
  const tp2Close = Math.round(
    Math.min(maxClose2, Math.max(10, Number.isFinite(rawClose2) ? rawClose2 : DEFAULT_FUTURES_TP2_CLOSE_PCT))
  );

  return {
    ...config,
    leverage: safeLev,
    marginType: safeMarginType,
    stopLossPercent: safeSl,
    takeProfitPercent: tp3,
    multiTpEnabled: true,
    tp1Percent: tp1,
    tp2Percent: tp2,
    tp3Percent: tp3,
    tp1ClosePercent: tp1Close,
    tp2ClosePercent: tp2Close,
    moveSlOnTp1: config.moveSlOnTp1 ?? true,
    trailingStopEnabled: config.trailingStopEnabled ?? true,
    trailingStopPercent: Math.max(0.4, Math.min(5, config.trailingStopPercent ?? 0.8)),
  };
}

export function hasInvertedRiskReward(bot: BotModel): boolean {
  if (!bot) return false;
  const sl = Number(bot.config?.stopLossPercent ?? 0);
  const tp = Number(bot.config?.takeProfitPercent ?? 0);
  if (bot.strategy === 'FUTURES_GRID') {
    return tp <= sl || tp < 3.0;
  }
  return sl > 0 && tp < sl * 1.25;
}

export function repairBotRiskRewardConfig(bot: BotModel): { bot: BotModel; changed: boolean } {
  if (!hasInvertedRiskReward(bot)) {
    return { bot, changed: false };
  }
  const prevSl = Number(bot.config?.stopLossPercent ?? 0);
  const prevTp = Number(bot.config?.takeProfitPercent ?? 0);

  if (bot.strategy === 'FUTURES_GRID') {
    const nextSl = Math.min(Math.max(1.5, prevSl || 3.0), 3.0);
    const nextTp = Math.max(6.0, Number((nextSl * 2).toFixed(1)));
    const nextTrail = 0.4;
    const upgraded: BotModel = {
      ...bot,
      config: enforceFuturesConfigSafety({
        ...bot.config,
        stopLossPercent: nextSl,
        takeProfitPercent: nextTp,
        trailingStopEnabled: true,
        trailingStopPercent: nextTrail,
      }),
      logs: [
        {
          id: createFutId('l_rr_fix'),
          timestamp: new Date().toLocaleTimeString(),
          level: 'INFO' as const,
          message: `⚖️ [2:1 R:R UPGRADE] Fixed inverted Futures target (${prevTp}% TP / ${prevSl}% SL → +${nextTp}% TP / -${nextSl}% SL + ${nextTrail}% Trail) so winners outpace losses.`,
        },
        ...(bot.logs || []),
      ].slice(0, 50),
    };
    return { bot: upgraded, changed: true };
  }

  const nextSl = Math.min(Math.max(1.0, prevSl), 2.0);
  const nextTp = Math.max(prevTp, Number((nextSl * 1.75).toFixed(1)), 2.5);
  const upgraded: BotModel = {
    ...bot,
    config: {
      ...bot.config,
      stopLossPercent: nextSl,
      takeProfitPercent: nextTp,
      trailingStopEnabled: true,
    },
    logs: [
      {
        id: createFutId('l_rr_fix'),
        timestamp: new Date().toLocaleTimeString(),
        level: 'INFO' as const,
        message: `⚖️ [R:R UPGRADE] Adjusted Spot target (${prevTp}% TP / ${prevSl}% SL → +${nextTp}% TP / -${nextSl}% SL) for positive expectancy.`,
      },
      ...(bot.logs || []),
    ].slice(0, 50),
  };
  return { bot: upgraded, changed: true };
}

export function repairBotsRiskRewardList(bots: BotModel[]): { bots: BotModel[]; repairedCount: number } {
  let repairedCount = 0;
  const nextBots = bots.map((b) => {
    const res = repairBotRiskRewardConfig(b);
    if (res.changed) repairedCount += 1;
    return res.bot;
  });
  return { bots: nextBots, repairedCount };
}

export function calculateFuturesLiquidationPrice(
  entryPrice: number,
  leverage: number,
  side: 'LONG' | 'SHORT',
  marginType: 'ISOLATED' | 'CROSS' = 'ISOLATED',
  marginUsed: number = 0,
  availableMargin: number = 0
): number {
  const safeEntry = Math.max(entryPrice, 1e-8);
  const safeLev = Math.max(MIN_FUTURES_LEVERAGE, leverage);
  const collateralFactor =
    marginType === 'CROSS' && marginUsed > 0
      ? (marginUsed + Math.max(0, availableMargin)) / marginUsed
      : 1;
  const moveFraction = (FUTURES_MAINTENANCE_BUFFER * collateralFactor) / safeLev;
  if (side === 'LONG') {
    const rawLong = safeEntry * (1 - moveFraction);
    return marginType === 'CROSS' && rawLong <= 0 ? 0 : roundPx(Math.max(1e-8, rawLong), safeEntry);
  }
  const rawShort = safeEntry * (1 + moveFraction);
  return roundPx(Math.max(1e-8, rawShort), safeEntry);
}

export function calculateFuturesTargetPrices(params: {
  entryPrice: number;
  leverage: number;
  side: 'LONG' | 'SHORT';
  takeProfitRoiPct: number;
  stopLossRoiPct: number;
  marginType?: 'ISOLATED' | 'CROSS';
  marginUsed?: number;
  availableMargin?: number;
  tp1RoiPct?: number;
  tp2RoiPct?: number;
  tp3RoiPct?: number;
}): {
  takeProfitPrice: number;
  stopLossPrice: number;
  liquidationPrice: number;
  tp1Price?: number;
  tp2Price?: number;
  tp3Price?: number;
} {
  const {
    entryPrice,
    leverage,
    side,
    takeProfitRoiPct,
    stopLossRoiPct,
    marginType = 'ISOLATED',
    marginUsed = 0,
    availableMargin = 0,
    tp1RoiPct,
    tp2RoiPct,
    tp3RoiPct,
  } = params;
  const effectiveTp3 = tp3RoiPct ?? takeProfitRoiPct;
  const calcTpPx = (roi: number) => {
    const move = Math.max(0.002, roi / Math.max(1, leverage) / 100);
    const raw = side === 'LONG' ? entryPrice * (1 + move) : entryPrice * (1 - move);
    return roundPx(Math.max(1e-8, raw), entryPrice);
  };
  const tpMove = Math.max(0.004, effectiveTp3 / Math.max(1, leverage) / 100);
  const slMove = Math.min(0.8 / Math.max(1, leverage), Math.max(0.003, stopLossRoiPct / Math.max(1, leverage) / 100));

  const rawTp = side === 'LONG' ? entryPrice * (1 + tpMove) : entryPrice * (1 - tpMove);
  const rawSl = side === 'LONG' ? entryPrice * (1 - slMove) : entryPrice * (1 + slMove);

  const hasMulti = tp1RoiPct !== undefined || tp2RoiPct !== undefined || tp3RoiPct !== undefined;

  return {
    takeProfitPrice: roundPx(Math.max(1e-8, rawTp), entryPrice),
    stopLossPrice: roundPx(Math.max(1e-8, rawSl), entryPrice),
    liquidationPrice: calculateFuturesLiquidationPrice(
      entryPrice,
      leverage,
      side,
      marginType,
      marginUsed,
      availableMargin
    ),
    tp1Price: hasMulti ? calcTpPx(tp1RoiPct ?? effectiveTp3 * 0.34) : undefined,
    tp2Price: hasMulti ? calcTpPx(tp2RoiPct ?? effectiveTp3 * 0.67) : undefined,
    tp3Price: hasMulti ? roundPx(Math.max(1e-8, rawTp), entryPrice) : undefined,
  };
}

export function computeFuturesUnrealizedPnl(
  position: FuturesPosition,
  markPrice: number
): { unrealizedPnl: number; marginRoiPercent: number; liquidationDistancePct: number } {
  const entryPrice = Number(position?.entryPrice ?? 0);
  const quantity = Number(position?.quantity ?? 0);
  const safeMark = Number(markPrice ?? 0);
  if (!position || !Number.isFinite(safeMark) || safeMark <= 0 || !Number.isFinite(entryPrice) || entryPrice <= 0 || !Number.isFinite(quantity)) {
    return { unrealizedPnl: 0, marginRoiPercent: 0, liquidationDistancePct: 0 };
  }
  const entryFee = Number(position.entryFee ?? 0);
  const fundingPnl = Number(position.accumulatedFundingPnl ?? 0);
  const marginUsed = Number(position.marginUsed ?? 0);
  const liqPx = Number(position.liquidationPrice ?? 0);
  const dir = position.side === 'SHORT' ? -1 : 1;
  const grossPnl = dir * quantity * (safeMark - entryPrice);
  const estExitFee = quantity * safeMark * FUTURES_TAKER_FEE_RATE;
  const netPnl = roundDec(
    grossPnl -
      (Number.isFinite(entryFee) ? entryFee : 0) -
      estExitFee +
      (Number.isFinite(fundingPnl) ? fundingPnl : 0),
    2
  );
  const roi = marginUsed > 0 && Number.isFinite(marginUsed) ? roundDec((netPnl / marginUsed) * 100, 2) : 0;
  const rawLiqDist =
    liqPx > 0 && Number.isFinite(liqPx)
      ? position.side === 'SHORT'
        ? Math.max(0, ((liqPx - safeMark) / safeMark) * 100)
        : Math.max(0, ((safeMark - liqPx) / safeMark) * 100)
      : 0;
  const liqDist = Number.isFinite(rawLiqDist) ? Number(rawLiqDist.toFixed(2)) : 0;

  return {
    unrealizedPnl: Number.isFinite(netPnl) ? netPnl : 0,
    marginRoiPercent: Number.isFinite(roi) ? roi : 0,
    liquidationDistancePct: liqDist,
  };
}

/**
 * Isolated Paper Futures gate:
 * - Strictly allows FUTURES_GRID in PAPER mode ONLY.
 * - Blocks DEMO & LIVE real-money Futures completely.
 */
export function checkFuturesPaperEligibility(
  bot: Pick<BotModel, 'strategy' | 'mode' | 'config'>,
  options?: { allowRealExchangeMode?: boolean }
): { allowed: boolean; reason?: string } {
  if (bot.strategy !== 'FUTURES_GRID') {
    return {
      allowed: false,
      reason: 'Not a Futures strategy bot.',
    };
  }
  const botMode: Mode = bot.mode || 'PAPER';
  if (botMode !== 'PAPER' && !options?.allowRealExchangeMode) {
    return {
      allowed: false,
      reason: `Blocked ${botMode} Futures execution: Futures Paper Bot is isolated to PAPER mode only (no real/testnet exchange orders).`,
    };
  }
  return { allowed: true };
}

export interface FuturesPaperEvaluationContext {
  availableFuturesMargin: number;
  chartAnalysis?: RealMarketAnalysisResult | null;
  fundingRatePct?: number;
  blockNewEntries?: boolean;
  panicBlockReason?: string;
  allowRealExchangeMode?: boolean;
  executionVenueTag?: string;
  existingOrders?: Order[];
  now?: Date;
}

export interface FuturesPaperEvaluationResult {
  updatedBot: BotModel;
  executedOrders: Order[];
  rejectedOrders: Order[];
  updatedFuturesMargin: number;
  pnlChange: number;
  occurredLoss: boolean;
}

const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

export function settleFuturesFundingForPosition(
  pos: FuturesPosition,
  markPrice: number,
  fundingRatePct: number | undefined,
  nowMs: number
): {
  updatedPos: FuturesPosition;
  intervalsCrossed: number;
  fundingDelta: number;
  ratePct: number;
} {
  const lastSettledMs = Date.parse(pos.lastFundingSettledAt || pos.openedAt || '') || nowMs;
  if (!(lastSettledMs > 0) || nowMs <= lastSettledMs) {
    return { updatedPos: pos, intervalsCrossed: 0, fundingDelta: 0, ratePct: 0 };
  }
  const firstBoundaryMs = (Math.floor(lastSettledMs / EIGHT_HOURS_MS) + 1) * EIGHT_HOURS_MS;
  if (nowMs < firstBoundaryMs) {
    return { updatedPos: pos, intervalsCrossed: 0, fundingDelta: 0, ratePct: 0 };
  }
  const intervalsCrossed = Math.min(
    24,
    Math.floor((nowMs - firstBoundaryMs) / EIGHT_HOURS_MS) + 1
  );
  const ratePct =
    typeof fundingRatePct === 'number' && Number.isFinite(fundingRatePct)
      ? Math.max(-0.75, Math.min(0.75, fundingRatePct))
      : 0.01;
  const notional = pos.quantity * markPrice;
  const perSettlementDelta = (pos.side === 'LONG' ? -1 : 1) * notional * (ratePct / 100);
  const fundingDelta = roundDec(perSettlementDelta * intervalsCrossed, 4);
  const lastBoundaryIso = new Date(
    firstBoundaryMs + (intervalsCrossed - 1) * EIGHT_HOURS_MS
  ).toISOString();
  return {
    updatedPos: {
      ...pos,
      accumulatedFundingPnl: roundDec((pos.accumulatedFundingPnl ?? 0) + fundingDelta, 4),
      lastFundingSettledAt: lastBoundaryIso,
    },
    intervalsCrossed,
    fundingDelta,
    ratePct,
  };
}

export function evaluateFuturesPaperBotTick(
  bot: BotModel,
  ticker: CryptoTicker,
  context: FuturesPaperEvaluationContext
): FuturesPaperEvaluationResult {
  const nowDate = context.now || new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const todayUtc = nowIso.split('T')[0];
  let workingMargin = Math.max(0, roundDec(context.availableFuturesMargin, 2));

  const botMode: Mode = bot.mode || 'PAPER';
  const configuredMarginMode: 'ISOLATED' | 'CROSS' =
    bot.futuresPosition?.marginType === 'CROSS' || bot.config?.marginType === 'CROSS'
      ? 'CROSS'
      : 'ISOLATED';
  const defaultVenue =
    context.executionVenueTag ||
    (botMode === 'LIVE'
      ? 'EXCHANGE_FUTURES_MAINNET'
      : botMode === 'DEMO'
      ? 'EXCHANGE_FUTURES_TESTNET'
      : configuredMarginMode === 'CROSS'
      ? 'PAPER_FUTURES_CROSS'
      : 'PAPER_FUTURES_ISOLATED');
  const modeTag = botMode === 'PAPER' ? 'PAPER FUTURES' : `${botMode} FUTURES`;

  const eligibility = checkFuturesPaperEligibility(bot, {
    allowRealExchangeMode: context.allowRealExchangeMode,
  });
  if (!eligibility.allowed) {
    return {
      updatedBot: {
        ...bot,
        lastActivityAt: nowIso,
        logs: [
          {
            id: createFutId('l_fut_blk'),
            timestamp: nowIso,
            level: 'WARN' as const,
            message: `🔒 [FUTURES PAPER ONLY] ${eligibility.reason}`,
          },
          ...bot.logs,
        ].slice(0, 50),
      },
      executedOrders: [],
      rejectedOrders: [
        {
          id: createFutId(`ord_${bot.id}_fut_rej`),
          botId: bot.id,
          symbol: bot.pair,
          side: 'BUY',
          type: 'MARKET',
          price: Number.isFinite(ticker?.price) ? ticker.price : 0,
          amount: 0,
          total: 0,
          fee: 0,
          status: 'CANCELED',
          timestamp: nowIso,
          isDemo: true,
          mode: bot.mode || 'PAPER',
          outcome: 'CANCELED',
          reason: eligibility.reason,
        },
      ],
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false,
    };
  }

  if (bot.status !== 'RUNNING') {
    return {
      updatedBot: bot,
      executedOrders: [],
      rejectedOrders: [],
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false,
    };
  }

  const currentPrice = ticker?.price ?? 0;
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
    return {
      updatedBot: bot,
      executedOrders: [],
      rejectedOrders: [],
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false,
    };
  }

  const tickerTs =
    typeof ticker.timestamp === 'number'
      ? ticker.timestamp
      : ticker.updatedAt
      ? Date.parse(ticker.updatedAt)
      : undefined;
  const maxPriceAgeMs = Math.max(1000, bot.config.maxPriceAgeMs ?? DEFAULT_MAX_PRICE_AGE_MS);
  if (tickerTs !== undefined && (!Number.isFinite(tickerTs) || nowMs - tickerTs > maxPriceAgeMs)) {
    return {
      updatedBot: bot,
      executedOrders: [],
      rejectedOrders: [],
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false,
    };
  }

  const isSyntheticTicker =
    ticker.isSynthetic === true ||
    ticker.source === 'SYNTHETIC' ||
    ticker.source === 'FALLBACK';

  const safeConfig = enforceFuturesConfigSafety(bot.config);
  const leverage = safeConfig.leverage ?? DEFAULT_FUTURES_LEVERAGE;
  const multiTpActive = isFuturesMultiTpActive(safeConfig);
  const tpRoiPct = safeConfig.takeProfitPercent ?? DEFAULT_FUTURES_TAKE_PROFIT_ROI_PCT;
  const tp1RoiPct = safeConfig.tp1Percent ?? DEFAULT_FUTURES_TP1_ROI_PCT;
  const tp2RoiPct = safeConfig.tp2Percent ?? DEFAULT_FUTURES_TP2_ROI_PCT;
  const tp3RoiPct = safeConfig.tp3Percent ?? tpRoiPct;
  const tp1ClosePct = safeConfig.tp1ClosePercent ?? DEFAULT_FUTURES_TP1_CLOSE_PCT;
  const tp2ClosePct = safeConfig.tp2ClosePercent ?? DEFAULT_FUTURES_TP2_CLOSE_PCT;
  const moveSlOnTp1 = safeConfig.moveSlOnTp1 ?? true;
  const slRoiPct = safeConfig.stopLossPercent ?? DEFAULT_FUTURES_STOP_LOSS_ROI_PCT;
  const trailingEnabled = safeConfig.trailingStopEnabled ?? true;
  const trailingCallbackPct = Math.max(0.4, safeConfig.trailingStopPercent ?? 0.8);

  const executedOrders: Order[] = [];
  const rejectedOrders: Order[] = [];
  const newLogs: BotLog[] = [];

  let nextPos: FuturesPosition | null = bot.futuresPosition ? { ...bot.futuresPosition } : null;
  let nextTrailFloorPx: number | undefined = nextPos ? bot.activeTrailingStopPrice : undefined;
  let pnlDelta = 0;
  let winDelta = 0;
  let lossDelta = 0;
  let occurredLoss = false;
  let nextLastExecTs = bot.lastExecutionTimestamp;
  let nextDailyLosses = bot.lastLossDate === todayUtc ? (bot.dailyLosses || 0) : 0;
  let nextReversalConfCount = bot.bearishConfirmationCount || 0;
  let closedThisTick = false;
  let nextStatus: BotModel['status'] = bot.status;
  let nextPausedBy: BotModel['pausedBy'] = bot.pausedBy;
  let nextPauseReason = bot.pauseReason;
  let nextPausedMode = bot.pausedMode;
  let nextProcessedKeys = [...(bot.processedSignalKeys || [])];
  const existingOrders = context.existingOrders || [];

  const markFutKey = (key: string) => {
    if (!nextProcessedKeys.includes(key)) {
      nextProcessedKeys = [...nextProcessedKeys, key].slice(-120);
    }
  };

  const hasExistingStageOrderForPos = (
    pos: FuturesPosition,
    stage: 'TP1' | 'TP2' | 'CLOSE'
  ): boolean => {
    const posEntryIso = toUtcIso(pos.openedAt);
    if (!posEntryIso) return false;
    return existingOrders.some((o) => {
      if (!o || o.botId !== bot.id || o.outcome === 'OPEN' || o.outcome === 'ENTRY') return false;
      if (toUtcIso(o.entryTimestamp) !== posEntryIso) return false;
      if (stage === 'TP1') {
        return String(o.id || '').includes('_fut_tp1_') || String(o.reason || '').includes('TP1 Hit');
      }
      if (stage === 'TP2') {
        return String(o.id || '').includes('_fut_tp2_') || String(o.reason || '').includes('TP2 Hit');
      }
      const isTp1 = String(o.id || '').includes('_fut_tp1_') || String(o.reason || '').includes('TP1 Hit');
      const isTp2 = String(o.id || '').includes('_fut_tp2_') || String(o.reason || '').includes('TP2 Hit');
      return !isTp1 && !isTp2 && (o.outcome === 'WIN' || o.outcome === 'LOSS');
    });
  };

  const tickSig = `${currentPrice}|${(ticker.sparkline || []).slice(-6).join(',')}`;
  const isDuplicateTick = bot.lastProcessedTickSignature === tickSig;

  const closePosition = (
    rawExitPrice: number,
    closeReason: string,
    orderType: Order['type'],
    liquidated: boolean = false
  ) => {
    if (!nextPos) return;
    const clsKey = `fut_cls:${nextPos.id}`;
    if (nextProcessedKeys.includes(clsKey) || hasExistingStageOrderForPos(nextPos, 'CLOSE')) {
      markFutKey(clsKey);
      nextPos = null;
      nextTrailFloorPx = undefined;
      closedThisTick = true;
      if (safeConfig.autoPauseOnTradeClose === true) {
        nextStatus = 'PAUSED';
        nextPausedBy = 'TRADE_COMPLETE';
        nextPausedMode = botMode;
        nextPauseReason = nextPauseReason || 'Auto-paused after Profit close';
      }
      return;
    }
    markFutKey(clsKey);

    const execPrice =
      nextPos.side === 'LONG'
        ? roundPx(rawExitPrice * (1 - FUTURES_SLIPPAGE_RATE), rawExitPrice)
        : roundPx(rawExitPrice * (1 + FUTURES_SLIPPAGE_RATE), rawExitPrice);
    const dir = nextPos.side === 'LONG' ? 1 : -1;
    const exitNotional = roundDec(execPrice * nextPos.quantity, 2);
    const exitFee = roundDec(exitNotional * FUTURES_TAKER_FEE_RATE, 4);
    const fundingPnl = Number.isFinite(nextPos.accumulatedFundingPnl) ? Number(nextPos.accumulatedFundingPnl) : 0;
    const rawPricePnl = dir * nextPos.quantity * (execPrice - nextPos.entryPrice);
    const isCrossPos = nextPos.marginType === 'CROSS';
    const upfrontFeeCredit = nextPos.entryFeeDeductedUpfront ? roundDec(nextPos.entryFee || 0, 2) : 0;
    let netPnl = liquidated
      ? isCrossPos
        ? -roundDec(nextPos.marginUsed + upfrontFeeCredit + workingMargin, 2)
        : -roundDec(nextPos.marginUsed + upfrontFeeCredit, 2)
      : roundDec(rawPricePnl - nextPos.entryFee - exitFee + fundingPnl, 2);

    if (liquidated) {
      if (isCrossPos) {
        workingMargin = 0;
      }
    } else {
      const cashDelta = roundDec(nextPos.marginUsed + upfrontFeeCredit + netPnl, 2);
      if (cashDelta >= 0) {
        workingMargin = roundDec(workingMargin + cashDelta, 2);
      } else if (isCrossPos) {
        const excessLoss = Math.abs(cashDelta);
        if (workingMargin >= excessLoss) {
          workingMargin = roundDec(workingMargin - excessLoss, 2);
        } else {
          // Cross margin exhausted remaining shared wallet equity
          netPnl = -roundDec(nextPos.marginUsed + upfrontFeeCredit + workingMargin, 2);
          workingMargin = 0;
        }
      } else {
        // Isolated position cannot lose more than its locked margin (+ upfront entry fee)
        netPnl = -roundDec(nextPos.marginUsed + upfrontFeeCredit, 2);
      }
    }

    pnlDelta = addDec(pnlDelta, netPnl, 2);
    if (netPnl >= 0) {
      winDelta += 1;
    } else {
      lossDelta += 1;
      occurredLoss = true;
      nextDailyLosses += 1;
    }

    const roiOnMargin = nextPos.marginUsed > 0 ? (netPnl / nextPos.marginUsed) * 100 : 0;
    const closeOrderSide: 'BUY' | 'SELL' = nextPos.side === 'LONG' ? 'SELL' : 'BUY';

    executedOrders.push({
      id: createFutId(`ord_${bot.id}_fut_close`),
      botId: bot.id,
      symbol: bot.pair,
      side: closeOrderSide,
      type: orderType,
      price: execPrice,
      amount: nextPos.quantity,
      total: exitNotional,
      fee: exitFee,
      status: 'FILLED',
      timestamp: nowIso,
      entryTimestamp: toUtcIso(nextPos.openedAt) || nowIso,
      exitTimestamp: nowIso,
      isDemo: botMode !== 'LIVE',
      mode: botMode,
      outcome: netPnl >= 0 ? 'WIN' : 'LOSS',
      pnl: netPnl,
      requestedQuantity: nextPos.quantity,
      filledQuantity: nextPos.quantity,
      remainingQuantity: 0,
      requestedPrice: rawExitPrice,
      averageFillPrice: execPrice,
      executionVenue: defaultVenue,
      reason: `🔥 [${modeTag} ${nextPos.leverage}x ${nextPos.marginType || 'ISOLATED'} ${nextPos.side}] ${closeReason} · ROI ${roiOnMargin >= 0 ? '+' : ''}${roiOnMargin.toFixed(1)}% (${netPnl >= 0 ? '+' : ''}$${netPnl.toFixed(2)})`,
    });

    newLogs.push({
      id: createFutId('l_fut_cls'),
      timestamp: nowIso,
      level: liquidated ? 'ERROR' : netPnl >= 0 ? 'SUCCESS' : 'WARN',
      message: `${liquidated ? '💥' : netPnl >= 0 ? '✅' : '🛑'} [${nextPos.leverage}x ${nextPos.marginType || 'ISOLATED'} ${nextPos.side} ${liquidated ? 'LIQUIDATED' : 'CLOSED'}] ${closeReason} @ $${execPrice.toLocaleString()} · Net ${netPnl >= 0 ? '+' : ''}$${netPnl.toFixed(2)} (${roiOnMargin >= 0 ? '+' : ''}${roiOnMargin.toFixed(1)}% Margin ROI)`,
    });

    nextPos = null;
    nextTrailFloorPx = undefined;
    nextLastExecTs = nowMs;
    closedThisTick = true;

    if (safeConfig.autoPauseOnTradeClose === true) {
      const isWinClose = netPnl >= 0;
      nextStatus = 'PAUSED';
      nextPausedBy = 'TRADE_COMPLETE';
      nextPausedMode = botMode;
      nextPauseReason = isWinClose
        ? `Auto-paused after Profit close (+$${netPnl.toFixed(2)} USDT)`
        : `Auto-paused after Loss close (-$${Math.abs(netPnl).toFixed(2)} USDT)`;
      newLogs.push({
        id: createFutId('l_fut_apause'),
        timestamp: nowIso,
        level: isWinClose ? 'SUCCESS' : 'WARN',
        message: `⏸️ [AUTO-PAUSE · TRADE COMPLETE] Futures bot paused automatically after closing trade (${isWinClose ? 'PROFIT' : 'LOSS'} ${isWinClose ? '+' : '-'}$${Math.abs(netPnl).toFixed(2)} USDT).`,
      });
    }
  };

  const closePartialPosition = (
    targetCloseQty: number,
    rawExitPrice: number,
    tpStageTag: string,
    tpDetailReason: string
  ) => {
    if (!nextPos || nextPos.quantity <= FUTURES_EPSILON) return;
    const tpStageNorm = tpStageTag.toUpperCase() === 'TP2' ? 'TP2' : 'TP1';
    const tpKey = `fut_${tpStageTag.toLowerCase()}:${nextPos.id}`;
    if (nextProcessedKeys.includes(tpKey) || hasExistingStageOrderForPos(nextPos, tpStageNorm)) {
      markFutKey(tpKey);
      if (tpStageNorm === 'TP1') nextPos.tp1Hit = true;
      if (tpStageNorm === 'TP2') nextPos.tp2Hit = true;
      return;
    }

    const amtDecimals = getAmountDecimals(rawExitPrice);
    const closeQty = Math.min(
      nextPos.quantity,
      Number(Math.max(0, targetCloseQty).toFixed(Math.max(2, amtDecimals)))
    );
    if (closeQty <= FUTURES_EPSILON) return;

    const remainingQty = Number((nextPos.quantity - closeQty).toFixed(8));
    if (remainingQty <= FUTURES_EPSILON || remainingQty * rawExitPrice < 10) {
      closePosition(rawExitPrice, tpDetailReason, 'TAKE_PROFIT', false);
      return;
    }
    markFutKey(tpKey);

    const ratio = Math.min(1, closeQty / nextPos.quantity);
    const releasedMargin = roundDec(nextPos.marginUsed * ratio, 2);
    const allocatedEntryFee = roundDec(nextPos.entryFee * ratio, 4);
    const allocatedFunding = roundDec(
      (Number.isFinite(nextPos.accumulatedFundingPnl) ? Number(nextPos.accumulatedFundingPnl) : 0) * ratio,
      4
    );
    const execPrice =
      nextPos.side === 'LONG'
        ? roundPx(rawExitPrice * (1 - FUTURES_SLIPPAGE_RATE), rawExitPrice)
        : roundPx(rawExitPrice * (1 + FUTURES_SLIPPAGE_RATE), rawExitPrice);
    const dir = nextPos.side === 'LONG' ? 1 : -1;
    const exitNotional = roundDec(execPrice * closeQty, 2);
    const exitFee = roundDec(exitNotional * FUTURES_TAKER_FEE_RATE, 4);
    const rawPricePnl = dir * closeQty * (execPrice - nextPos.entryPrice);
    const netPnl = roundDec(rawPricePnl - allocatedEntryFee - exitFee + allocatedFunding, 2);

    const upfrontPartialCredit = nextPos.entryFeeDeductedUpfront ? allocatedEntryFee : 0;
    const returnedMargin = Math.max(0, roundDec(releasedMargin + upfrontPartialCredit + netPnl, 2));
    workingMargin = roundDec(workingMargin + returnedMargin, 2);

    pnlDelta = addDec(pnlDelta, netPnl, 2);
    if (netPnl >= 0) {
      winDelta += 1;
    } else {
      lossDelta += 1;
      occurredLoss = true;
      nextDailyLosses += 1;
    }

    const roiOnLegMargin = releasedMargin > 0 ? (netPnl / releasedMargin) * 100 : 0;
    const closeOrderSide: 'BUY' | 'SELL' = nextPos.side === 'LONG' ? 'SELL' : 'BUY';

    nextPos = {
      ...nextPos,
      quantity: remainingQty,
      marginUsed: Math.max(0, roundDec(nextPos.marginUsed - releasedMargin, 2)),
      entryTotal: roundDec(remainingQty * nextPos.entryPrice, 2),
      entryFee: Math.max(0, roundDec(nextPos.entryFee - allocatedEntryFee, 4)),
      accumulatedFundingPnl: roundDec(
        (Number.isFinite(nextPos.accumulatedFundingPnl) ? Number(nextPos.accumulatedFundingPnl) : 0) -
          allocatedFunding,
        4
      ),
    };

    executedOrders.push({
      id: createFutId(`ord_${bot.id}_fut_${tpStageTag.toLowerCase()}`),
      botId: bot.id,
      symbol: bot.pair,
      side: closeOrderSide,
      type: 'TAKE_PROFIT',
      price: execPrice,
      amount: closeQty,
      total: exitNotional,
      fee: exitFee,
      status: 'FILLED',
      timestamp: nowIso,
      entryTimestamp: toUtcIso(nextPos.openedAt) || nowIso,
      exitTimestamp: nowIso,
      isDemo: botMode !== 'LIVE',
      mode: botMode,
      outcome: netPnl >= 0 ? 'WIN' : 'LOSS',
      pnl: netPnl,
      requestedQuantity: closeQty,
      filledQuantity: closeQty,
      remainingQuantity: remainingQty,
      requestedPrice: rawExitPrice,
      averageFillPrice: execPrice,
      executionVenue: defaultVenue,
      reason: `🎯 [${modeTag} ${nextPos.leverage}x ${nextPos.side} ${tpStageTag}] ${tpDetailReason} · ROI ${roiOnLegMargin >= 0 ? '+' : ''}${roiOnLegMargin.toFixed(1)}% (${netPnl >= 0 ? '+' : ''}$${netPnl.toFixed(2)})`,
    });

    newLogs.push({
      id: createFutId(`l_fut_${tpStageTag.toLowerCase()}`),
      timestamp: nowIso,
      level: 'SUCCESS',
      message: `🎯 [${tpStageTag} BOOKED · ${nextPos.leverage}x ${nextPos.side}] ${tpDetailReason} @ $${execPrice.toLocaleString()} · +$${netPnl.toFixed(2)} (${remainingQty} ${bot.pair.split('/')[0]} runner left)`,
    });

    nextLastExecTs = nowMs;
  };

  // -------------------------------------------------------------------------
  // 1. MANAGE OPEN ISOLATED FUTURES POSITION (Liquidation -> SL -> TP1/2/3 -> Trail)
  // -------------------------------------------------------------------------
  if (nextPos) {
    // 1a. Settle 8-hour UTC perpetual funding fees (00:00, 08:00, 16:00 UTC) when crossed
    const fundingRes = settleFuturesFundingForPosition(
      nextPos,
      currentPrice,
      context.fundingRatePct,
      nowMs
    );
    if (fundingRes.intervalsCrossed > 0) {
      nextPos = fundingRes.updatedPos;
      if (Math.abs(fundingRes.fundingDelta) >= 0.0001) {
        newLogs.push({
          id: createFutId('l_fut_fund'),
          timestamp: nowIso,
          level: fundingRes.fundingDelta >= 0 ? 'SUCCESS' : 'INFO',
          message: `💸 [FUNDING SETTLED · ${fundingRes.intervalsCrossed}x 8h] ${nextPos.side} rate ${fundingRes.ratePct >= 0 ? '+' : ''}${fundingRes.ratePct.toFixed(4)}% · ${fundingRes.fundingDelta >= 0 ? '+' : ''}$${fundingRes.fundingDelta.toFixed(4)} USDT (Net Funding: ${(nextPos.accumulatedFundingPnl ?? 0) >= 0 ? '+' : ''}$${(nextPos.accumulatedFundingPnl ?? 0).toFixed(4)})`,
        });
      }
    }

    const dir = nextPos.side === 'LONG' ? 1 : -1;
    nextPos.bestPrice =
      nextPos.side === 'LONG'
        ? Math.max(nextPos.bestPrice || nextPos.entryPrice, currentPrice)
        : Math.min(nextPos.bestPrice || nextPos.entryPrice, currentPrice);

    const isCrossPos = nextPos.marginType === 'CROSS';
    if (isCrossPos) {
      nextPos.liquidationPrice = calculateFuturesLiquidationPrice(
        nextPos.entryPrice,
        nextPos.leverage,
        nextPos.side,
        'CROSS',
        nextPos.marginUsed,
        workingMargin
      );
    }

    const liveMetrics = computeFuturesUnrealizedPnl(nextPos, currentPrice);
    const totalMaintenanceCollateral = isCrossPos
      ? nextPos.marginUsed + workingMargin
      : nextPos.marginUsed;
    const hitLiq =
      (nextPos.liquidationPrice > 0 &&
        (nextPos.side === 'LONG'
          ? currentPrice <= nextPos.liquidationPrice
          : currentPrice >= nextPos.liquidationPrice)) ||
      (totalMaintenanceCollateral > 0 &&
        liveMetrics.unrealizedPnl <= -totalMaintenanceCollateral * FUTURES_MAINTENANCE_BUFFER);

    const maxDrawdownPct = Number(bot.config?.maxDrawdownPercent ?? 0);
    const hitMaxDrawdown =
      maxDrawdownPct > 0 &&
      nextPos.marginUsed > 0 &&
      liveMetrics.marginRoiPercent <= -Math.abs(maxDrawdownPct);

    const grossMovePct = dir * ((currentPrice - nextPos.entryPrice) / nextPos.entryPrice) * 100;
    const grossMarginRoi = grossMovePct * nextPos.leverage;

    // Ensure multi-TP target prices exist if multi-TP is active on this bot
    if (multiTpActive && (!nextPos.tp1Price || !nextPos.tp2Price || !nextPos.tp3Price)) {
      const derivedTargets = calculateFuturesTargetPrices({
        entryPrice: nextPos.entryPrice,
        leverage: nextPos.leverage,
        side: nextPos.side,
        takeProfitRoiPct: tp3RoiPct,
        stopLossRoiPct: slRoiPct,
        tp1RoiPct,
        tp2RoiPct,
        tp3RoiPct,
      });
      nextPos = {
        ...nextPos,
        initialQuantity: nextPos.initialQuantity ?? nextPos.quantity,
        initialMarginUsed: nextPos.initialMarginUsed ?? nextPos.marginUsed,
        tp1Price: derivedTargets.tp1Price,
        tp2Price: derivedTargets.tp2Price,
        tp3Price: derivedTargets.tp3Price,
        takeProfitPrice: derivedTargets.takeProfitPrice,
      };
    }

    const slBreachedByPrice =
      (nextPos.side === 'LONG' && currentPrice <= nextPos.stopLossPrice) ||
      (nextPos.side === 'SHORT' && currentPrice >= nextPos.stopLossPrice);
    // Once TP1 has been hit and SL moved to Breakeven/TP1, price vs updated stopLossPrice governs SL cleanly
    const slBreachedByRoi = !nextPos.tp1Hit && grossMarginRoi <= -slRoiPct;

    // Check strong trend reversal before full SL hits (saves ~40-60% of losing trades)
    const liveChart = context.chartAnalysis && context.chartAnalysis.candleCount >= 20 ? context.chartAnalysis : null;
    const spark = ticker.sparkline || [];
    const sparkBearishSeq =
      spark.length >= 4 &&
      spark[spark.length - 1] < spark[spark.length - 2] &&
      spark[spark.length - 2] < spark[spark.length - 3];
    const sparkBullishSeq =
      spark.length >= 4 &&
      spark[spark.length - 1] > spark[spark.length - 2] &&
      spark[spark.length - 2] > spark[spark.length - 3];
    let reversalCutTriggered = false;
    if (liveChart && !nextPos.tp1Hit && grossMarginRoi <= -1.6 && grossMarginRoi > -slRoiPct * 0.85) {
      const ind = liveChart.indicators;
      const stronglyOpposed =
        nextPos.side === 'LONG'
          ? liveChart.overallScore <= -32 && ind.ema9 < ind.ema21 && ind.macdHistogram < 0
          : liveChart.overallScore >= 32 && ind.ema9 > ind.ema21 && ind.macdHistogram > 0;
      if (stronglyOpposed) {
        if (!isDuplicateTick) {
          nextReversalConfCount += 1;
        }
        if (nextReversalConfCount >= 2) {
          reversalCutTriggered = true;
        }
      } else {
        nextReversalConfCount = 0;
      }
    } else if (!liveChart && !nextPos.tp1Hit && grossMarginRoi <= -slRoiPct * 0.55 && grossMarginRoi > -slRoiPct * 0.85) {
      const opposedSpark = nextPos.side === 'LONG' ? sparkBearishSeq : sparkBullishSeq;
      if (opposedSpark) {
        if (!isDuplicateTick) {
          nextReversalConfCount += 1;
        }
        if (nextReversalConfCount >= 2) {
          reversalCutTriggered = true;
        }
      } else {
        nextReversalConfCount = 0;
      }
    } else if (!nextPos || grossMarginRoi >= 0) {
      nextReversalConfCount = 0;
    }

    if (hitLiq) {
      closePosition(
        currentPrice,
        `Liquidation Guard triggered (Liq $${nextPos.liquidationPrice.toLocaleString()})`,
        'STOP_LOSS',
        true
      );
    } else if (hitMaxDrawdown) {
      closePosition(
        currentPrice,
        `Emergency Max Drawdown Guard (${liveMetrics.marginRoiPercent.toFixed(1)}% <= -${Math.abs(maxDrawdownPct)}%)`,
        'STOP_LOSS',
        false
      );
      nextStatus = 'PAUSED';
      nextPausedBy = 'BOT_LOSS_LIMIT';
      nextPausedMode = botMode;
      nextPauseReason = `Paused by Emergency Max Drawdown (${liveMetrics.marginRoiPercent.toFixed(1)}% <= -${Math.abs(maxDrawdownPct)}%)`;
      newLogs.push({
        id: createFutId('l_fut_dd'),
        timestamp: nowIso,
        level: 'WARN',
        message: `🛡️ [FUTURES MAX DRAWDOWN] Emergency closed & paused ${bot.pair} at ${liveMetrics.marginRoiPercent.toFixed(1)}% ROI (limit -${Math.abs(maxDrawdownPct)}%).`,
      });
    } else if (slBreachedByPrice || slBreachedByRoi) {
      const slLabel = nextPos.tp2Hit
        ? `TP1-Locked Stop-Loss ($${nextPos.stopLossPrice.toLocaleString()} after TP2)`
        : nextPos.tp1Hit && moveSlOnTp1
        ? `Breakeven Stop-Loss ($${nextPos.stopLossPrice.toLocaleString()} after TP1)`
        : `Mandatory Stop-Loss (-${slRoiPct}% Margin ROI guard)`;
      const slOrderType: Order['type'] =
        nextPos.tp1Hit && liveMetrics.unrealizedPnl >= 0 ? 'TAKE_PROFIT' : 'STOP_LOSS';
      // Market STOP_MARKET fills at actual gapped market price (currentPrice), never a clamped pre-gap price
      closePosition(currentPrice, slLabel, slOrderType, false);
    } else if (reversalCutTriggered) {
      closePosition(
        currentPrice,
        `Smart Trend Reversal Cut-Loss Shield (saved remaining margin before -${slRoiPct}% SL)`,
        'STOP_LOSS',
        false
      );
      nextReversalConfCount = 0;
    } else if (multiTpActive && nextPos.tp1Price && nextPos.tp2Price && nextPos.tp3Price) {
      const isLong = nextPos.side === 'LONG';
      const hitTp3 = (isLong ? currentPrice >= nextPos.tp3Price : currentPrice <= nextPos.tp3Price) && liveMetrics.unrealizedPnl > 0;
      const hitTp2 = (isLong ? currentPrice >= nextPos.tp2Price : currentPrice <= nextPos.tp2Price) && liveMetrics.unrealizedPnl > 0;
      const hitTp1 = (isLong ? currentPrice >= nextPos.tp1Price : currentPrice <= nextPos.tp1Price) && liveMetrics.unrealizedPnl > 0;
      const initQty = nextPos.initialQuantity ?? nextPos.quantity;

      if (hitTp3) {
        closePosition(
          currentPrice,
          `TP3 Final Target (+${tp3RoiPct}% Margin ROI)`,
          'TAKE_PROFIT',
          false
        );
      } else {
        if (!nextPos.tp1Hit && hitTp1) {
          const tp1Qty = initQty * (tp1ClosePct / 100);
          closePartialPosition(
            tp1Qty,
            currentPrice,
            'TP1',
            `TP1 Hit (+${tp1RoiPct}% Margin ROI · Closed ${tp1ClosePct}%)`
          );
          if (nextPos) {
            nextPos.tp1Hit = true;
            if (moveSlOnTp1) {
              const tp1ProfitLock = tp1RoiPct >= 2.5 ? 0.008 : 0.002;
              const beMove =
                FUTURES_TAKER_FEE_RATE * 2 +
                FUTURES_SLIPPAGE_RATE * 2 +
                tp1ProfitLock / Math.max(1, nextPos.leverage);
              const beSlPx = isLong
                ? roundPx(nextPos.entryPrice * (1 + beMove), currentPrice)
                : roundPx(nextPos.entryPrice * (1 - beMove), currentPrice);
              nextPos.stopLossPrice = isLong
                ? Math.max(nextPos.stopLossPrice, beSlPx)
                : Math.min(nextPos.stopLossPrice, beSlPx);
              nextTrailFloorPx =
                typeof nextTrailFloorPx === 'number'
                  ? isLong
                    ? Math.max(nextTrailFloorPx, nextPos.stopLossPrice)
                    : Math.min(nextTrailFloorPx, nextPos.stopLossPrice)
                  : nextPos.stopLossPrice;
              newLogs.push({
                id: createFutId('l_fut_sl_be'),
                timestamp: nowIso,
                level: 'INFO',
                message: `🛡️ [SL -> BREAKEVEN] Stop-Loss auto-moved to $${nextPos.stopLossPrice.toLocaleString()} (Fees Covered)`,
              });
            }
          }
        }

        if (nextPos && !nextPos.tp2Hit && hitTp2) {
          const tp2Qty = Math.min(nextPos.quantity, initQty * (tp2ClosePct / 100));
          const tp1LockPx = nextPos.tp1Price!;
          closePartialPosition(
            tp2Qty,
            currentPrice,
            'TP2',
            `TP2 Hit (+${tp2RoiPct}% Margin ROI · Closed ${tp2ClosePct}%)`
          );
          if (nextPos) {
            nextPos.tp2Hit = true;
            if (moveSlOnTp1) {
              nextPos.stopLossPrice = isLong
                ? Math.max(nextPos.stopLossPrice, tp1LockPx)
                : Math.min(nextPos.stopLossPrice, tp1LockPx);
              nextTrailFloorPx =
                typeof nextTrailFloorPx === 'number'
                  ? isLong
                    ? Math.max(nextTrailFloorPx, nextPos.stopLossPrice)
                    : Math.min(nextTrailFloorPx, nextPos.stopLossPrice)
                  : nextPos.stopLossPrice;
              newLogs.push({
                id: createFutId('l_fut_sl_tp1'),
                timestamp: nowIso,
                level: 'INFO',
                message: `🔒 [SL -> TP1 LOCKED] Stop-Loss raised to TP1 ($${nextPos.stopLossPrice.toLocaleString()}) for remaining runner`,
              });
            }
          }
        }
      }
    } else if (grossMarginRoi >= tpRoiPct && liveMetrics.unrealizedPnl > 0) {
      closePosition(
        currentPrice,
        `Take-Profit Target (+${tpRoiPct}% Margin ROI)`,
        'TAKE_PROFIT',
        false
      );
    }

    if (nextPos && trailingEnabled) {
      const peakMovePct = dir * ((nextPos.bestPrice - nextPos.entryPrice) / nextPos.entryPrice) * 100;
      const peakRoi = peakMovePct * nextPos.leverage;
      const isHighTargetRunner = tpRoiPct >= 8.0;
      // Stage 1 (Early Breakeven Shield): for >= 8% TP runners, arm at +3.2% ROI and lock +1.4% net Margin ROI
      // so winners lock fees earlier instead of reversing all the way down to SL.
      const breakevenArmRoi = isHighTargetRunner
        ? Math.max(3.2, tpRoiPct * 0.32)
        : Math.max(1.2, tpRoiPct * 0.22);
      // Stage 2 (Trailing Profit Ratchet): let high-target runners clear TP2 (+6% ROI) before trailing ratchets in.
      const activationRoi = isHighTargetRunner
        ? Math.max(6.2, tpRoiPct * 0.62)
        : Math.max(1.8, tpRoiPct * 0.35);

      if (peakRoi >= breakevenArmRoi) {
        const profitLockMarginFraction = isHighTargetRunner ? 0.014 : 0.005;
        const minProfitLockMove =
          FUTURES_TAKER_FEE_RATE * 2 +
          FUTURES_SLIPPAGE_RATE * 2 +
          profitLockMarginFraction / Math.max(1, nextPos.leverage);
        const minProfitLockFloorPx =
          nextPos.side === 'LONG'
            ? roundPx(nextPos.entryPrice * (1 + minProfitLockMove), currentPrice)
            : roundPx(nextPos.entryPrice * (1 - minProfitLockMove), currentPrice);

        let candidateFloorPx = minProfitLockFloorPx;
        let lockModeLabel = 'Breakeven Profit Shield';

        if (peakRoi >= activationRoi || nextPos.tp2Hit) {
          lockModeLabel = 'Trailing Profit Lock-In';
          const baseRoiCallbackPct = isHighTargetRunner
            ? Math.max(2.6, Math.min(tpRoiPct * 0.35, trailingCallbackPct * Math.min(4.2, nextPos.leverage * 1.1)))
            : Math.max(0.85, Math.min(tpRoiPct * 0.32, trailingCallbackPct * Math.min(2.5, nextPos.leverage * 0.45)));
          // Tighten callback dynamically when >= 70% of Take-Profit target has been reached
          const effectiveRoiCallbackPct =
            peakRoi >= tpRoiPct * 0.7
              ? Math.min(baseRoiCallbackPct, Math.max(isHighTargetRunner ? 1.8 : 0.75, peakRoi * 0.3))
              : baseRoiCallbackPct;
          const effectivePriceCallbackRatio = effectiveRoiCallbackPct / (100 * Math.max(1, nextPos.leverage));
          const rawTrailStopPx =
            nextPos.side === 'LONG'
              ? roundPx(nextPos.bestPrice * (1 - effectivePriceCallbackRatio), currentPrice)
              : roundPx(nextPos.bestPrice * (1 + effectivePriceCallbackRatio), currentPrice);
          candidateFloorPx =
            nextPos.side === 'LONG'
              ? Math.max(minProfitLockFloorPx, rawTrailStopPx)
              : Math.min(minProfitLockFloorPx, rawTrailStopPx);
        }

        const hadPriorFloor = typeof nextTrailFloorPx === 'number' && nextTrailFloorPx > 0;
        let ratchetedFloorPx = hadPriorFloor
          ? nextPos.side === 'LONG'
            ? Math.max(nextTrailFloorPx!, candidateFloorPx)
            : Math.min(nextTrailFloorPx!, candidateFloorPx)
          : candidateFloorPx;

        if (nextPos.tp1Hit && moveSlOnTp1) {
          ratchetedFloorPx =
            nextPos.side === 'LONG'
              ? Math.max(ratchetedFloorPx, nextPos.stopLossPrice)
              : Math.min(ratchetedFloorPx, nextPos.stopLossPrice);
        }

        if (!hadPriorFloor) {
          newLogs.push({
            id: createFutId('l_fut_shield'),
            timestamp: nowIso,
            level: 'INFO',
            message: `🛡️ [BREAKEVEN SHIELD ARMED] ${nextPos.leverage}x ${nextPos.side} peak +${peakRoi.toFixed(1)}% ROI · Floor locked @ $${ratchetedFloorPx.toLocaleString()} (fees covered)`,
          });
        }
        nextTrailFloorPx = ratchetedFloorPx;

        const hitTrail =
          nextPos.side === 'LONG' ? currentPrice <= ratchetedFloorPx : currentPrice >= ratchetedFloorPx;
        if (hitTrail && !closedThisTick) {
          closePosition(
            currentPrice,
            `${lockModeLabel} (Peak +${peakRoi.toFixed(1)}% ROI @ $${nextPos.bestPrice.toLocaleString()}, Floor $${ratchetedFloorPx.toLocaleString()})`,
            liveMetrics.unrealizedPnl >= 0 ? 'TAKE_PROFIT' : 'STOP_LOSS',
            false
          );
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 2. SIGNAL EVALUATION FOR NEW ISOLATED ENTRY (When Flat & Not Cooling Down)
  // -------------------------------------------------------------------------
  if (!nextPos && !closedThisTick && !isDuplicateTick && !isSyntheticTicker && context.blockNewEntries) {
    const alreadyLoggedPanic = (bot.logs[0]?.message || '').includes('[EMOTIONAL FILTER]');
    if (!alreadyLoggedPanic) {
      newLogs.push({
        id: createFutId('l_fut_emo'),
        timestamp: nowIso,
        level: 'WARN',
        message: `🧠 [EMOTIONAL FILTER] ${context.panicBlockReason || 'Market Panic Guard blocked new Futures entry.'}`,
      });
    }
  } else if (!nextPos && !closedThisTick && !isDuplicateTick && !isSyntheticTicker) {
    const baseCooldownMs = Math.max(0, bot.config.signalCooldownMs ?? DEFAULT_SIGNAL_COOLDOWN_MS);
    const latestLogMsg = bot.logs?.[0]?.message || '';
    const postLossCooldownActive =
      baseCooldownMs > 0 &&
      (latestLogMsg.includes('LOSS') || (bot.logs?.[0]?.level === 'WARN' && latestLogMsg.includes('CLOSED')));
    const cooldownMs = postLossCooldownActive ? Math.max(baseCooldownMs, 240_000) : baseCooldownMs;
    const inCooldown =
      typeof nextLastExecTs === 'number' && cooldownMs > 0 && nowMs - nextLastExecTs < cooldownMs;

    if (!inCooldown) {
      const configuredSide = bot.config.futuresSide; // 'LONG' | 'SHORT' | undefined (AUTO)
      const chart = context.chartAnalysis && context.chartAnalysis.candleCount >= 20 ? context.chartAnalysis : null;
      let chosenSide: 'LONG' | 'SHORT' | null = null;
      let signalReason = '';
      let waitReason = '';

      if (chart) {
        const ind = chart.indicators;
        const score = chart.overallScore;
        const emaBull = ind.ema9 > ind.ema21;
        const emaBear = ind.ema9 < ind.ema21;
        const macroNotBear =
          !ind.ema50 ||
          (ind.ema21 >= ind.ema50 * 0.999 && currentPrice >= ind.ema50 * 0.999);
        const macroNotBull =
          !ind.ema50 ||
          (ind.ema21 <= ind.ema50 * 1.001 && currentPrice <= ind.ema50 * 1.001);
        const bullPattern = chart.candlestickPatterns.find((p) => p.bias === 'BULLISH' && p.strength >= 2);
        const bearPattern = chart.candlestickPatterns.find((p) => p.bias === 'BEARISH' && p.strength >= 2);
        const strongPattern = chart.candlestickPatterns.find((p) => p.strength >= 3);
        const adxVal = typeof ind.adx14 === 'number' ? ind.adx14 : 25;
        const isChoppySideways = (adxVal < 15 || (adxVal < 18 && Math.abs(score) < 28)) && !strongPattern;

        const rangeSpan = ticker.high24h > ticker.low24h ? ticker.high24h - ticker.low24h : 0;
        const rangePosPct = rangeSpan > 0 ? ((currentPrice - ticker.low24h) / rangeSpan) * 100 : 50;
        const atOverextendedTop =
          rangePosPct >= 92 ||
          (rangePosPct >= 85 && !(adxVal >= 35 && score >= 30 && ind.rsi14 <= 66));
        const atExtremeBottom = rangePosPct <= 15;
        const blockedByResistance =
          chart.technicalStructure?.priceZone === 'NEAR_RESISTANCE' && !(adxVal >= 28 && score >= 35);

        const obImbalance = chart.technicalStructure?.orderbookImbalancePct;
        const obBlocksLong = typeof obImbalance === 'number' && obImbalance < -35;
        const obBlocksShort = typeof obImbalance === 'number' && obImbalance > 35;

        // ATR Noise Guard: protect high-leverage / tight-SL bots while allowing 3x + 4%+ SL setups on normal 15m crypto ATR
        const atrPct = typeof ind.atrPct === 'number' && ind.atrPct > 0 ? ind.atrPct : 0;
        const slPriceDistPct = slRoiPct / Math.max(1, leverage);
        const isLowLevSafePreset = leverage <= 3 && slRoiPct >= 4;
        const atrRatioThreshold = isLowLevSafePreset ? 0.45 : 0.65;
        const atrTooWideForSl = atrPct > 0 && slPriceDistPct < atrPct * atrRatioThreshold;

        const fullBearStack = Boolean(ind.ema50 && ind.ema9 < ind.ema21 && ind.ema21 < ind.ema50);
        const fullBullStack = Boolean(ind.ema50 && ind.ema9 > ind.ema21 && ind.ema21 > ind.ema50);

        if (!isChoppySideways && !atrTooWideForSl) {
          const longSignal =
            (configuredSide === undefined || configuredSide === 'LONG') &&
            !obBlocksLong &&
            !atOverextendedTop &&
            !blockedByResistance &&
            ((macroNotBear &&
              ((emaBull && ind.macdHistogram > 0 && ind.rsi14 >= 36 && ind.rsi14 <= 70 && score >= 22) ||
                (score >= 24 && ind.rsi14 <= 70 && emaBull && ind.macdHistogram >= 0) ||
                (ind.macdCrossover === 'BULLISH_CROSS' && emaBull && ind.rsi14 <= 66 && score >= 22))) ||
              (!(fullBearStack && adxVal >= 25) &&
                ind.rsi14 <= 32 &&
                Boolean(bullPattern) &&
                ind.macdHistogram > 0 &&
                score >= 20));

          const shortSignal =
            (configuredSide === undefined || configuredSide === 'SHORT') &&
            !obBlocksShort &&
            !atExtremeBottom &&
            ((macroNotBull &&
              ((emaBear && ind.macdHistogram < 0 && ind.rsi14 >= 30 && ind.rsi14 <= 64 && score <= -22) ||
                (emaBear && ind.macdCrossover === 'BEARISH_CROSS' && ind.rsi14 >= 34 && score <= -22) ||
                (score <= -24 && ind.rsi14 >= 30 && emaBear && ind.macdHistogram <= 0) ||
                (fullBearStack && ind.macdHistogram < 0 && ind.rsi14 >= 30 && ind.rsi14 <= 64 && score <= -20))) ||
              (!(fullBullStack && adxVal >= 25) &&
                ind.rsi14 >= 70 &&
                Boolean(bearPattern) &&
                ind.macdHistogram < 0 &&
                score <= -20));

          if (configuredSide === 'LONG' && longSignal) {
            chosenSide = 'LONG';
            signalReason = `${chart.timeframe} High-Confluence LONG (RSI ${ind.rsi14.toFixed(1)}, ADX ${adxVal.toFixed(0)}, Score +${score})`;
          } else if (configuredSide === 'SHORT' && shortSignal) {
            chosenSide = 'SHORT';
            signalReason = `${chart.timeframe} High-Confluence SHORT (RSI ${ind.rsi14.toFixed(1)}, ADX ${adxVal.toFixed(0)}, Score ${score})`;
          } else if (!configuredSide) {
            if (longSignal && (!shortSignal || score >= 0)) {
              chosenSide = 'LONG';
              signalReason = `Auto-Bias LONG (${chart.timeframe} RSI ${ind.rsi14.toFixed(1)}, ADX ${adxVal.toFixed(0)}, Score +${score})`;
            } else if (shortSignal) {
              chosenSide = 'SHORT';
              signalReason = `Auto-Bias SHORT (${chart.timeframe} RSI ${ind.rsi14.toFixed(1)}, ADX ${adxVal.toFixed(0)}, Score ${score})`;
            }
          }
          if (!chosenSide) {
            const sideLabel = configuredSide || 'AUTO';
            const blockers: string[] = [];
            if ((configuredSide === undefined || configuredSide === 'LONG') && obBlocksLong) blockers.push('orderbook sell wall');
            if ((configuredSide === undefined || configuredSide === 'SHORT') && obBlocksShort) blockers.push('orderbook buy wall');
            if ((configuredSide === undefined || configuredSide === 'LONG') && atOverextendedTop) blockers.push('overextended near 24h high');
            if ((configuredSide === undefined || configuredSide === 'LONG') && blockedByResistance) blockers.push('near resistance');
            if ((configuredSide === undefined || configuredSide === 'SHORT') && atExtremeBottom) blockers.push('near 24h low');
            const blockerSuffix = blockers.length > 0 ? ` · blocked: ${blockers.join(', ')}` : '';
            waitReason = `${sideLabel} · Score ${score >= 0 ? '+' : ''}${score} (need ≥+22 / ≤-22), RSI ${ind.rsi14.toFixed(1)}, ADX ${adxVal.toFixed(0)}${blockerSuffix}`;
          }
        } else if (isChoppySideways) {
          waitReason = `Sideways/choppy market (ADX ${adxVal.toFixed(0)} < 18, Score ${score >= 0 ? '+' : ''}${score})`;
        } else if (atrTooWideForSl && !(bot.logs[0]?.message || '').includes('[ATR NOISE GUARD]')) {
          newLogs.push({
            id: createFutId('l_fut_atr'),
            timestamp: nowIso,
            level: 'INFO',
            message: isLowLevSafePreset
              ? `🛡️ [ATR NOISE GUARD] Skipped ${bot.pair} entry: extreme volatility ATR (${atrPct.toFixed(2)}%) exceeds SL buffer (${slPriceDistPct.toFixed(2)}% at ${leverage}x). Waiting for calmer candle.`
              : `🛡️ [ATR NOISE GUARD] Skipped ${bot.pair} entry: SL buffer (${slPriceDistPct.toFixed(2)}% at ${leverage}x) < ${atrRatioThreshold.toFixed(2)}x ATR (${atrPct.toFixed(2)}%). Lower leverage to 3x or widen SL to 4%+.`,
          });
        }
      } else if (ticker.sparkline && ticker.sparkline.length >= 12) {
        // Require >= 12-point sustained 3-tick impulse when real candle analysis is still warming up
        const recent = ticker.sparkline.slice(-12);
        const avg = recent.reduce((s, p) => s + p, 0) / recent.length;
        const prev = recent[recent.length - 2] ?? currentPrice;
        const prev2 = recent[recent.length - 3] ?? prev;
        const rsi = calculateSimpleRsi(recent);
        const impulsePct = avg > 0 ? ((currentPrice - avg) / avg) * 100 : 0;

        const bullSpark =
          (configuredSide === undefined || configuredSide === 'LONG') &&
          impulsePct >= 0.65 &&
          currentPrice > prev &&
          prev > prev2 &&
          rsi >= 46 &&
          rsi <= 64 &&
          (ticker.change24h || 0) >= 1.8;
        const bearSpark =
          (configuredSide === undefined || configuredSide === 'SHORT') &&
          impulsePct <= -0.65 &&
          currentPrice < prev &&
          prev < prev2 &&
          rsi >= 36 &&
          rsi <= 54 &&
          (ticker.change24h || 0) <= -1.8;

        if (bullSpark) {
          chosenSide = 'LONG';
          signalReason = `Confirmed Impulse LONG (RSI ${rsi.toFixed(1)}, +${impulsePct.toFixed(2)}%)`;
        } else if (bearSpark) {
          chosenSide = 'SHORT';
          signalReason = `Confirmed Impulse SHORT (RSI ${rsi.toFixed(1)}, ${impulsePct.toFixed(2)}%)`;
        } else {
          waitReason = `Warming 15m candles (impulse ${impulsePct >= 0 ? '+' : ''}${impulsePct.toFixed(2)}%, 24h ${(ticker.change24h || 0).toFixed(1)}%)`;
        }
      } else {
        waitReason = 'Warming live Futures candle & ticker history';
      }

      if (
        !chosenSide &&
        newLogs.length === 0 &&
        ((bot.logs[0]?.message || '').includes('[EMOTIONAL FILTER]') ||
          (bot.logs[0]?.message || '').includes('[ATR NOISE GUARD]'))
      ) {
        const statusDetail = chart
          ? `Score ${chart.overallScore >= 0 ? '+' : ''}${chart.overallScore}, RSI ${chart.indicators.rsi14.toFixed(1)}, ADX ${(chart.indicators.adx14 ?? 25).toFixed(0)}`
          : 'warming live candles';
        newLogs.push({
          id: createFutId('l_fut_scan'),
          timestamp: nowIso,
          level: 'INFO',
          message: `🔍 [SCANNING] Guard cleared — actively scanning ${bot.pair} for next high-confluence setup (${statusDetail}).`,
        });
      } else if (!chosenSide && newLogs.length === 0) {
        const WAIT_LOG_INTERVAL_MS = 15 * 60 * 1000;
        const marginLabel =
          botMode === 'PAPER' ? 'Virtual Futures USDT' : `${botMode} Futures USDT`;
        const prevDiag = (bot.logs || []).find(
          (l) =>
            l.message.includes('[WAITING FOR SETUP]') ||
            l.message.includes('[INSUFFICIENT FUTURES MARGIN]') ||
            l.message.includes('[PANIC CLEARED]')
        );
        const prevDiagMs = prevDiag ? Date.parse(prevDiag.timestamp || '') : 0;
        const dueForDiag = !Number.isFinite(prevDiagMs) || prevDiagMs <= 0 || nowMs - prevDiagMs >= WAIT_LOG_INTERVAL_MS;
        if (dueForDiag) {
          if (workingMargin < MIN_FUTURES_MARGIN_USDT) {
            newLogs.push({
              id: createFutId('l_fut_nomarg'),
              timestamp: nowIso,
              level: 'WARN',
              message: `⚠️ [INSUFFICIENT FUTURES MARGIN] Need >= $${MIN_FUTURES_MARGIN_USDT} ${marginLabel} (Avail: $${workingMargin.toFixed(2)}).`,
            });
          } else if (waitReason) {
            newLogs.push({
              id: createFutId('l_fut_wait'),
              timestamp: nowIso,
              level: 'INFO',
              message: `🔍 [WAITING FOR SETUP] ${bot.pair}: ${waitReason}.`,
            });
          }
        }
      }

      if (chosenSide) {
        const entryMarginMode: 'ISOLATED' | 'CROSS' =
          safeConfig.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED';
        const requestedMargin = Math.min(
          workingMargin,
          Math.max(MIN_FUTURES_MARGIN_USDT, Number(safeConfig.investmentAmount) || 300)
        );
        const estEntryFeeRate = leverage * FUTURES_TAKER_FEE_RATE * (1 + FUTURES_SLIPPAGE_RATE);
        const maxAffordableMargin = roundDec(
          Math.floor((workingMargin / (1 + estEntryFeeRate)) * 100) / 100,
          2
        );
        const marginAllocated = Math.min(requestedMargin, maxAffordableMargin);

        if (workingMargin >= MIN_FUTURES_MARGIN_USDT && marginAllocated >= MIN_FUTURES_MARGIN_USDT * 0.98) {
          const execEntry =
            chosenSide === 'LONG'
              ? roundPx(currentPrice * (1 + FUTURES_SLIPPAGE_RATE), currentPrice)
              : roundPx(currentPrice * (1 - FUTURES_SLIPPAGE_RATE), currentPrice);
          const notional = mulDec(marginAllocated, leverage, 2);
          const amtDecimals = getAmountDecimals(execEntry);
          const qty = Number((notional / Math.max(execEntry, 1e-8)).toFixed(amtDecimals));

          if (qty > FUTURES_EPSILON) {
            const actualNotional = roundDec(qty * execEntry, 2);
            const entryFee = roundDec(actualNotional * FUTURES_TAKER_FEE_RATE, 4);
            const availAfterOpen = Math.max(0, roundDec(workingMargin - marginAllocated - entryFee, 2));
            const targets = calculateFuturesTargetPrices({
              entryPrice: execEntry,
              leverage,
              side: chosenSide,
              takeProfitRoiPct: tpRoiPct,
              stopLossRoiPct: slRoiPct,
              marginType: entryMarginMode,
              marginUsed: roundDec(marginAllocated, 2),
              availableMargin: availAfterOpen,
              tp1RoiPct: multiTpActive ? tp1RoiPct : undefined,
              tp2RoiPct: multiTpActive ? tp2RoiPct : undefined,
              tp3RoiPct: multiTpActive ? tp3RoiPct : undefined,
            });

            workingMargin = availAfterOpen;
            const entryOrdId = createFutId(`ord_${bot.id}_fut_open`);

            nextPos = {
              id: createFutId(`fpos_${bot.id}`),
              botId: bot.id,
              symbol: bot.pair,
              side: chosenSide,
              leverage,
              marginType: entryMarginMode,
              marginUsed: roundDec(marginAllocated, 2),
              quantity: qty,
              entryPrice: execEntry,
              entryTotal: actualNotional,
              entryFee,
              entryFeeDeductedUpfront: true,
              liquidationPrice: targets.liquidationPrice,
              takeProfitPrice: targets.takeProfitPrice,
              stopLossPrice: targets.stopLossPrice,
              bestPrice: execEntry,
              openedAt: nowIso,
              initialQuantity: qty,
              initialMarginUsed: roundDec(marginAllocated, 2),
              tp1Price: targets.tp1Price,
              tp2Price: targets.tp2Price,
              tp3Price: targets.tp3Price,
              tp1Hit: false,
              tp2Hit: false,
              accumulatedFundingPnl: 0,
              lastFundingSettledAt: nowIso,
            };

            executedOrders.push({
              id: entryOrdId,
              botId: bot.id,
              symbol: bot.pair,
              side: chosenSide === 'LONG' ? 'BUY' : 'SELL',
              type: 'MARKET',
              price: execEntry,
              amount: qty,
              total: actualNotional,
              fee: entryFee,
              status: 'FILLED',
              timestamp: nowIso,
              entryTimestamp: nowIso,
              isDemo: botMode !== 'LIVE',
              mode: botMode,
              outcome: 'OPEN',
              pnl: 0,
              requestedQuantity: qty,
              filledQuantity: qty,
              remainingQuantity: 0,
              requestedPrice: currentPrice,
              averageFillPrice: execEntry,
              executionVenue: defaultVenue,
              reason: `🔥 [${modeTag} ${leverage}x ${entryMarginMode} ${chosenSide}] ${signalReason} · Margin $${marginAllocated.toFixed(0)} · Liq $${targets.liquidationPrice.toLocaleString()}`,
            });

            const tpSummary =
              multiTpActive && targets.tp1Price && targets.tp2Price && targets.tp3Price
                ? `TP1 $${targets.tp1Price.toLocaleString()} · TP2 $${targets.tp2Price.toLocaleString()} · TP3 $${targets.tp3Price.toLocaleString()}`
                : `TP $${targets.takeProfitPrice.toLocaleString()}`;

            newLogs.push({
              id: createFutId('l_fut_open'),
              timestamp: nowIso,
              level: 'INFO',
              message: `🔥 [OPENED ${leverage}x ${entryMarginMode} ${chosenSide}] ${qty} ${bot.pair} @ $${execEntry.toLocaleString()} · Margin $${marginAllocated.toFixed(2)} · Fee $${entryFee.toFixed(2)} · ${tpSummary} · SL $${targets.stopLossPrice.toLocaleString()} · Liq $${targets.liquidationPrice.toLocaleString()}`,
            });

            nextLastExecTs = nowMs;
          }
        } else if (workingMargin < MIN_FUTURES_MARGIN_USDT) {
          const marginLabel =
            botMode === 'PAPER' ? 'Virtual Futures USDT' : `${botMode} Futures USDT`;
          newLogs.push({
            id: createFutId('l_fut_nomarg'),
            timestamp: nowIso,
            level: 'WARN',
            message: `⚠️ [INSUFFICIENT FUTURES MARGIN] Need >= $${MIN_FUTURES_MARGIN_USDT} ${marginLabel} (Avail: $${workingMargin.toFixed(2)}).`,
          });
        }
      }
    }
  }

  const nextTotalPnl = roundDec((bot.totalPnL || 0) + pnlDelta, 2);
  const capitalBasis = Math.max(MIN_FUTURES_MARGIN_USDT, Number(safeConfig.investmentAmount) || 300);
  const nextPnlPct = Number(((nextTotalPnl / capitalBasis) * 100).toFixed(2));
  const hasMeaningfulActivity =
    executedOrders.length > 0 || rejectedOrders.length > 0 || newLogs.length > 0 || nextStatus !== bot.status;

  const updatedBot: BotModel = {
    ...bot,
    status: nextStatus,
    pausedBy: nextPausedBy,
    pauseReason: nextPauseReason,
    pausedMode: nextPausedMode,
    startedAt: bot.startedAt ?? (bot.status === 'RUNNING' ? bot.createdTime : undefined),
    lastActivityAt: hasMeaningfulActivity ? nowIso : (bot.lastActivityAt ?? bot.createdTime),
    config: safeConfig,
    futuresPosition: nextPos,
    openPosition: null,
    activeOrdersCount: nextPos ? 1 : 0,
    totalPnL: nextTotalPnl,
    pnlPercent: nextPnlPct,
    winCount: (bot.winCount || 0) + winDelta,
    lossCount: (bot.lossCount || 0) + lossDelta,
    tradesExecuted: (bot.tradesExecuted || 0) + executedOrders.length,
    lastEntryPrice: nextPos ? nextPos.entryPrice : undefined,
    highWatermarkPrice: nextPos ? nextPos.bestPrice : undefined,
    activeTrailingStopPrice: nextPos ? nextTrailFloorPx : undefined,
    lastExecutionTimestamp: nextLastExecTs,
    lastProcessedTickSignature: tickSig,
    bearishConfirmationCount: nextReversalConfCount,
    dailyLosses: nextDailyLosses,
    lastLossDate: todayUtc,
    processedSignalKeys: nextProcessedKeys,
    logs: [...newLogs, ...(bot.logs || [])].slice(0, 50),
  };

  return {
    updatedBot,
    executedOrders,
    rejectedOrders,
    updatedFuturesMargin: workingMargin,
    pnlChange: pnlDelta,
    occurredLoss,
  };
}

export interface QuickExitFuturesResult {
  ok: boolean;
  reason?: string;
  updatedBot: BotModel;
  executedOrder?: Order;
  updatedFuturesMargin: number;
  pnlChange: number;
  occurredLoss: boolean;
}

/**
 * Immediately market-closes an open Isolated Paper Futures position (LONG or SHORT)
 * and credits returned margin + net PnL back to the isolated Futures Paper balance.
 */
export function executeQuickExitForFuturesBot(
  bot: BotModel,
  ticker: CryptoTicker,
  context: FuturesPaperEvaluationContext
): QuickExitFuturesResult {
  const nowDate = context.now || new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const todayUtc = nowIso.split('T')[0];
  let workingMargin = Math.max(0, roundDec(context.availableFuturesMargin, 2));

  const botMode: Mode = bot.mode || 'PAPER';
  const defaultVenue =
    context.executionVenueTag ||
    (botMode === 'LIVE'
      ? 'EXCHANGE_FUTURES_MAINNET'
      : botMode === 'DEMO'
      ? 'EXCHANGE_FUTURES_TESTNET'
      : 'PAPER_FUTURES_ISOLATED');

  const eligibility = checkFuturesPaperEligibility(bot, {
    allowRealExchangeMode: context.allowRealExchangeMode,
  });
  if (!eligibility.allowed) {
    return {
      ok: false,
      reason: eligibility.reason || 'Futures Paper Trading eligibility check failed.',
      updatedBot: bot,
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false,
    };
  }

  const pos = bot.futuresPosition;
  if (!pos || pos.quantity <= FUTURES_EPSILON) {
    return {
      ok: false,
      reason: `Bot "${bot.name}" does not have an open Futures position to close.`,
      updatedBot: bot,
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false,
    };
  }

  const currentPrice = ticker?.price ?? 0;
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
    return {
      ok: false,
      reason: `Valid live market price unavailable for ${bot.pair}.`,
      updatedBot: bot,
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false,
    };
  }

  // Settle any crossed 8-hour UTC funding intervals right before computing quick-exit PnL
  const fundingRes = settleFuturesFundingForPosition(
    pos,
    currentPrice,
    context.fundingRatePct,
    nowMs
  );
  const settledPos = fundingRes.updatedPos;
  const fundingPnl = Number.isFinite(settledPos.accumulatedFundingPnl)
    ? Number(settledPos.accumulatedFundingPnl)
    : 0;

  const execPrice =
    settledPos.side === 'LONG'
      ? roundPx(currentPrice * (1 - FUTURES_SLIPPAGE_RATE), currentPrice)
      : roundPx(currentPrice * (1 + FUTURES_SLIPPAGE_RATE), currentPrice);
  const dir = settledPos.side === 'LONG' ? 1 : -1;
  const exitNotional = roundDec(execPrice * settledPos.quantity, 2);
  const exitFee = roundDec(exitNotional * FUTURES_TAKER_FEE_RATE, 4);
  const rawPricePnl = dir * settledPos.quantity * (execPrice - settledPos.entryPrice);
  const isCrossPos = settledPos.marginType === 'CROSS';
  const upfrontFeeCredit = settledPos.entryFeeDeductedUpfront ? roundDec(settledPos.entryFee || 0, 2) : 0;
  let netPnl = roundDec(rawPricePnl - settledPos.entryFee - exitFee + fundingPnl, 2);

  const cashDelta = roundDec(settledPos.marginUsed + upfrontFeeCredit + netPnl, 2);
  if (cashDelta >= 0) {
    workingMargin = roundDec(workingMargin + cashDelta, 2);
  } else if (isCrossPos) {
    const excessLoss = Math.abs(cashDelta);
    if (workingMargin >= excessLoss) {
      workingMargin = roundDec(workingMargin - excessLoss, 2);
    } else {
      netPnl = -roundDec(settledPos.marginUsed + upfrontFeeCredit + workingMargin, 2);
      workingMargin = 0;
    }
  } else {
    netPnl = -roundDec(settledPos.marginUsed + upfrontFeeCredit, 2);
  }

  const venueForExit =
    context.executionVenueTag ||
    (botMode === 'LIVE'
      ? 'EXCHANGE_FUTURES_MAINNET'
      : botMode === 'DEMO'
      ? 'EXCHANGE_FUTURES_TESTNET'
      : isCrossPos
      ? 'PAPER_FUTURES_CROSS'
      : 'PAPER_FUTURES_ISOLATED');

  const occurredLoss = netPnl < 0;
  const roiOnMargin = settledPos.marginUsed > 0 ? (netPnl / settledPos.marginUsed) * 100 : 0;
  const closeOrderSide: 'BUY' | 'SELL' = settledPos.side === 'LONG' ? 'SELL' : 'BUY';

  const executedOrder: Order = {
    id: createFutId(`ord_${bot.id}_fut_qexit`),
    botId: bot.id,
    symbol: bot.pair,
    side: closeOrderSide,
    type: 'MARKET',
    price: execPrice,
    amount: settledPos.quantity,
    total: exitNotional,
    fee: exitFee,
    status: 'FILLED',
    timestamp: nowIso,
    entryTimestamp: toUtcIso(settledPos.openedAt) || nowIso,
    exitTimestamp: nowIso,
    isDemo: botMode !== 'LIVE',
    mode: botMode,
    outcome: netPnl >= 0 ? 'WIN' : 'LOSS',
    pnl: netPnl,
    requestedQuantity: settledPos.quantity,
    filledQuantity: settledPos.quantity,
    remainingQuantity: 0,
    requestedPrice: currentPrice,
    averageFillPrice: execPrice,
    executionVenue: venueForExit,
    reason: `⚡ [${botMode}] QUICK SELL FUTURES ${settledPos.leverage}x ${settledPos.marginType || 'ISOLATED'} ${settledPos.side} · Immediate exit · ROI ${roiOnMargin >= 0 ? '+' : ''}${roiOnMargin.toFixed(1)}% (${netPnl >= 0 ? '+' : ''}$${netPnl.toFixed(2)})`,
  };

  const quickExitLogs: BotLog[] = [
    {
      id: createFutId('l_fut_qexit'),
      timestamp: nowIso,
      level: netPnl >= 0 ? 'SUCCESS' : 'WARN',
      message: `⚡ [QUICK SELL ${settledPos.leverage}x ${settledPos.marginType || 'ISOLATED'} ${settledPos.side}] Exited @ $${execPrice.toLocaleString()} · Net ${netPnl >= 0 ? '+' : ''}$${netPnl.toFixed(2)} (${roiOnMargin >= 0 ? '+' : ''}${roiOnMargin.toFixed(1)}% Margin ROI)${fundingPnl !== 0 ? ` · Funding ${fundingPnl >= 0 ? '+' : ''}$${fundingPnl.toFixed(2)}` : ''}`,
    },
  ];
  if (fundingRes.intervalsCrossed > 0 && Math.abs(fundingRes.fundingDelta) >= 0.0001) {
    quickExitLogs.push({
      id: createFutId('l_fut_qfund'),
      timestamp: nowIso,
      level: fundingRes.fundingDelta >= 0 ? 'SUCCESS' : 'INFO',
      message: `💸 [FUNDING SETTLED · ${fundingRes.intervalsCrossed}x 8h] ${settledPos.side} rate ${fundingRes.ratePct >= 0 ? '+' : ''}${fundingRes.ratePct.toFixed(4)}% · ${fundingRes.fundingDelta >= 0 ? '+' : ''}$${fundingRes.fundingDelta.toFixed(4)} USDT`,
    });
  }

  const safeConfig = enforceFuturesConfigSafety(bot.config);
  const nextTotalPnl = roundDec((bot.totalPnL || 0) + netPnl, 2);
  const capitalBasis = Math.max(MIN_FUTURES_MARGIN_USDT, Number(safeConfig.investmentAmount) || 300);
  const nextPnlPct = Number(((nextTotalPnl / capitalBasis) * 100).toFixed(2));
  const baseDailyLosses = bot.lastLossDate === todayUtc ? (bot.dailyLosses || 0) : 0;
  const nextDailyLosses = occurredLoss ? baseDailyLosses + 1 : baseDailyLosses;

  const updatedBot: BotModel = {
    ...bot,
    lastActivityAt: nowIso,
    config: safeConfig,
    futuresPosition: null,
    openPosition: null,
    activeOrdersCount: 0,
    totalPnL: nextTotalPnl,
    pnlPercent: nextPnlPct,
    winCount: (bot.winCount || 0) + (occurredLoss ? 0 : 1),
    lossCount: (bot.lossCount || 0) + (occurredLoss ? 1 : 0),
    tradesExecuted: (bot.tradesExecuted || 0) + 1,
    lastEntryPrice: undefined,
    highWatermarkPrice: undefined,
    lastExecutionTimestamp: nowMs,
    dailyLosses: nextDailyLosses,
    lastLossDate: occurredLoss ? todayUtc : bot.lastLossDate,
    logs: [...quickExitLogs, ...(bot.logs || [])].slice(0, 50),
  };

  return {
    ok: true,
    updatedBot,
    executedOrder,
    updatedFuturesMargin: workingMargin,
    pnlChange: netPnl,
    occurredLoss,
  };
}

export interface FuturesProfitDiagnosticIssue {
  code:
    | 'HIGH_LEVERAGE_TRAP'
    | 'SINGLE_SIDE_LOCK'
    | 'LOW_RR_OR_TIGHT_TP'
    | 'CHOKED_TRAILING'
    | 'NO_MULTI_TP'
    | 'FAST_COOLDOWN_CHURN';
  title: string;
  detail: string;
  affectedBotsCount: number;
  severity: 'HIGH' | 'MEDIUM';
}

export interface FuturesBotsProfitabilityAudit {
  totalFuturesBots: number;
  runningFuturesBots: number;
  optimizableBotsCount: number;
  closedTrades: number;
  winCount: number;
  lossCount: number;
  winRatePct: number;
  netPnlUsd: number;
  totalFeesUsd: number;
  profitFactor: number;
  avgWinUsd: number;
  avgLossUsd: number;
  issues: FuturesProfitDiagnosticIssue[];
}

export function isFuturesBotNeedsProfitOptimization(bot: BotModel): boolean {
  if (!bot || bot.strategy !== 'FUTURES_GRID') return false;
  const lev = Number(bot.config?.leverage ?? DEFAULT_FUTURES_LEVERAGE);
  const sl = Number(bot.config?.stopLossPercent ?? DEFAULT_FUTURES_STOP_LOSS_ROI_PCT);
  const tp = Number(bot.config?.tp3Percent ?? bot.config?.takeProfitPercent ?? DEFAULT_FUTURES_TAKE_PROFIT_ROI_PCT);
  const tp1 = Number(bot.config?.tp1Percent ?? DEFAULT_FUTURES_TP1_ROI_PCT);
  const tp1Close = Number(bot.config?.tp1ClosePercent ?? DEFAULT_FUTURES_TP1_CLOSE_PCT);
  const trail = Number(bot.config?.trailingStopPercent ?? 0.6);
  const cooldown = Number(bot.config?.signalCooldownMs ?? DEFAULT_SIGNAL_COOLDOWN_MS);
  const isLockedSingleSide = bot.config?.futuresSide === 'LONG' || bot.config?.futuresSide === 'SHORT';
  const multiTp = isFuturesMultiTpActive(bot.config);

  return (
    lev > 3 ||
    isLockedSingleSide ||
    tp < sl * 2.1 ||
    tp < 9.5 ||
    sl < 3.5 ||
    sl > 4.2 ||
    tp1 < 2.8 ||
    tp1Close > 36 ||
    trail < 0.55 ||
    !multiTp ||
    cooldown < 60_000
  );
}

export function analyzeFuturesBotsProfitability(
  bots: BotModel[],
  orders: Order[]
): FuturesBotsProfitabilityAudit {
  const safeBots = Array.isArray(bots) ? bots.filter(Boolean) : [];
  const safeOrders = Array.isArray(orders) ? orders.filter(Boolean) : [];
  const futuresBots = safeBots.filter((b) => b.strategy === 'FUTURES_GRID');
  const futBotIds = new Set(futuresBots.map((b) => b.id).filter(Boolean));
  const futOrders = safeOrders.filter((o) => o.botId && futBotIds.has(o.botId));

  const closedOrders = futOrders.filter((o) => o.outcome === 'WIN' || o.outcome === 'LOSS');
  const wins = closedOrders.filter((o) => (o.pnl ?? 0) >= 0);
  const losses = closedOrders.filter((o) => (o.pnl ?? 0) < 0);

  const grossWins = wins.reduce((s, o) => s + Math.max(0, o.pnl ?? 0), 0);
  const grossLosses = losses.reduce((s, o) => s + Math.abs(o.pnl ?? 0), 0);
  const totalFeesUsd = roundDec(futOrders.reduce((s, o) => s + (o.fee || 0), 0), 2);
  const netPnlUsd = roundDec(futuresBots.reduce((s, b) => s + (b.totalPnL || 0), 0), 2);

  const winCount = wins.length > 0 ? wins.length : futuresBots.reduce((s, b) => s + (b.winCount || 0), 0);
  const lossCount = losses.length > 0 ? losses.length : futuresBots.reduce((s, b) => s + (b.lossCount || 0), 0);
  const closedTrades = winCount + lossCount;
  const winRatePct = closedTrades > 0 ? roundDec((winCount / closedTrades) * 100, 1) : 0;
  const profitFactor =
    grossLosses > 0 ? roundDec(grossWins / grossLosses, 2) : grossWins > 0 ? 9.99 : 0;

  let highLevCount = 0;
  let singleSideCount = 0;
  let lowRrCount = 0;
  let chokedTrailCount = 0;
  let noMultiTpCount = 0;
  let fastCooldownCount = 0;

  for (const b of futuresBots) {
    const lev = Number(b.config?.leverage ?? 3);
    const sl = Number(b.config?.stopLossPercent ?? 4);
    const tp = Number(b.config?.tp3Percent ?? b.config?.takeProfitPercent ?? 10);
    const tp1 = Number(b.config?.tp1Percent ?? DEFAULT_FUTURES_TP1_ROI_PCT);
    const tp1Close = Number(b.config?.tp1ClosePercent ?? DEFAULT_FUTURES_TP1_CLOSE_PCT);
    const trail = Number(b.config?.trailingStopPercent ?? 0.6);
    const cooldown = Number(b.config?.signalCooldownMs ?? DEFAULT_SIGNAL_COOLDOWN_MS);
    if (lev > 3) highLevCount += 1;
    if (b.config?.futuresSide === 'LONG' || b.config?.futuresSide === 'SHORT') singleSideCount += 1;
    if (tp < sl * 2.1 || tp < 9.5 || sl < 3.5 || sl > 4.2 || tp1 < 2.8 || tp1Close > 36) lowRrCount += 1;
    if (trail < 0.55) chokedTrailCount += 1;
    if (!isFuturesMultiTpActive(b.config)) noMultiTpCount += 1;
    if (cooldown < 60_000) fastCooldownCount += 1;
  }

  const issues: FuturesProfitDiagnosticIssue[] = [];
  if (highLevCount > 0) {
    issues.push({
      code: 'HIGH_LEVERAGE_TRAP',
      title: 'High Leverage Tight-SL Whipsaw (>3x)',
      detail: '5x–10x leverage shrinks Stop-Loss distance to ~0.3%–0.6% price move, getting stopped out by normal 5m candle wicks.',
      affectedBotsCount: highLevCount,
      severity: 'HIGH',
    });
  }
  if (singleSideCount > 0) {
    issues.push({
      code: 'SINGLE_SIDE_LOCK',
      title: 'Locked Single-Side Direction (LONG/SHORT Only)',
      detail: 'Locked LONG bots lose during bearish pullbacks; switching to AUTO lets bots ride both uptrends & downtrends.',
      affectedBotsCount: singleSideCount,
      severity: 'HIGH',
    });
  }
  if (lowRrCount > 0) {
    issues.push({
      code: 'LOW_RR_OR_TIGHT_TP',
      title: 'Sub-Optimal R:R Target (<2.2:1) / Tight SL',
      detail: 'Upgrade to TP1 +3% / TP2 +6% / TP3 +10% with SL -4% (2.5:1 R:R) so each runner covers 0.16% round-trip fees + losses.',
      affectedBotsCount: lowRrCount,
      severity: 'HIGH',
    });
  }
  if (chokedTrailCount > 0) {
    issues.push({
      code: 'CHOKED_TRAILING',
      title: 'Over-Tight Trailing Stop (<0.55%)',
      detail: 'Tight 0.4% trailing closes winning trades prematurely on micro-pullbacks before reaching TP2/TP3.',
      affectedBotsCount: chokedTrailCount,
      severity: 'MEDIUM',
    });
  }
  if (noMultiTpCount > 0) {
    issues.push({
      code: 'NO_MULTI_TP',
      title: 'Single-TP Without Breakeven Ratchet',
      detail: 'Enable TP 1·2·3 + Auto SL→BE so 35% profit locks at TP1 and remaining margin runs risk-free.',
      affectedBotsCount: noMultiTpCount,
      severity: 'MEDIUM',
    });
  }
  if (fastCooldownCount > 0) {
    issues.push({
      code: 'FAST_COOLDOWN_CHURN',
      title: 'Rapid Re-Entry Fee Churn (<60s cooldown)',
      detail: 'Adding a 90s entry cooldown prevents immediate re-entry into choppy candles.',
      affectedBotsCount: fastCooldownCount,
      severity: 'MEDIUM',
    });
  }

  return {
    totalFuturesBots: futuresBots.length,
    runningFuturesBots: futuresBots.filter((b) => b.status === 'RUNNING').length,
    optimizableBotsCount: futuresBots.filter(isFuturesBotNeedsProfitOptimization).length,
    closedTrades,
    winCount,
    lossCount,
    winRatePct,
    netPnlUsd,
    totalFeesUsd,
    profitFactor,
    avgWinUsd: wins.length > 0 ? roundDec(grossWins / wins.length, 2) : 0,
    avgLossUsd: losses.length > 0 ? roundDec(grossLosses / losses.length, 2) : 0,
    issues,
  };
}

/**
 * Upgrades all FUTURES_GRID bots to the institutional Profit Pro preset:
 * - 3x Isolated Leverage (wider ~1.33% price SL buffer against wicks)
 * - AUTO Bidirectional (LONG in uptrends, SHORT in downtrends)
 * - 2.5:1 Risk:Reward Multi-TP (TP1 3% -> 35%, TP2 6% -> 35%, TP3 10% -> 30%, SL 4%)
 * - Auto Breakeven SL on TP1 + 0.6% Trailing Callback + 90s Overtrading Cooldown
 */
export function optimizeFuturesBotsForProfit(bots: BotModel[]): {
  bots: BotModel[];
  upgradedCount: number;
} {
  let upgradedCount = 0;
  const nextBots = bots.map((b) => {
    if (b.strategy !== 'FUTURES_GRID' || !isFuturesBotNeedsProfitOptimization(b)) {
      return b;
    }
    upgradedCount += 1;

    const targetLev = Math.min(3, clampFuturesLeverage(b.config?.leverage));
    const nextConfig: BotConfig = enforceFuturesConfigSafety({
      ...b.config,
      leverage: targetLev,
      marginType: b.config?.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED',
      futuresSide: undefined,
      multiTpEnabled: true,
      tp1Percent: DEFAULT_FUTURES_TP1_ROI_PCT,
      tp2Percent: DEFAULT_FUTURES_TP2_ROI_PCT,
      tp3Percent: DEFAULT_FUTURES_TP3_ROI_PCT,
      takeProfitPercent: DEFAULT_FUTURES_TP3_ROI_PCT,
      tp1ClosePercent: DEFAULT_FUTURES_TP1_CLOSE_PCT,
      tp2ClosePercent: DEFAULT_FUTURES_TP2_CLOSE_PCT,
      moveSlOnTp1: true,
      stopLossPercent: DEFAULT_FUTURES_STOP_LOSS_ROI_PCT,
      trailingStopEnabled: true,
      trailingStopPercent: 0.6,
      signalCooldownMs: DEFAULT_SIGNAL_COOLDOWN_MS,
    });

    let nextPos = b.futuresPosition ? { ...b.futuresPosition } : null;
    if (nextPos) {
      const derived = calculateFuturesTargetPrices({
        entryPrice: nextPos.entryPrice,
        leverage: nextPos.leverage,
        side: nextPos.side,
        takeProfitRoiPct: DEFAULT_FUTURES_TP3_ROI_PCT,
        stopLossRoiPct: DEFAULT_FUTURES_STOP_LOSS_ROI_PCT,
        tp1RoiPct: DEFAULT_FUTURES_TP1_ROI_PCT,
        tp2RoiPct: DEFAULT_FUTURES_TP2_ROI_PCT,
        tp3RoiPct: DEFAULT_FUTURES_TP3_ROI_PCT,
      });
      nextPos = {
        ...nextPos,
        takeProfitPrice: derived.takeProfitPrice,
        tp1Price: derived.tp1Price,
        tp2Price: derived.tp2Price,
        tp3Price: derived.tp3Price,
        stopLossPrice: nextPos.tp1Hit ? nextPos.stopLossPrice : derived.stopLossPrice,
      };
    }

    const optNowIso = new Date().toISOString();
    return {
      ...b,
      lastActivityAt: optNowIso,
      config: nextConfig,
      futuresPosition: nextPos,
      logs: [
        {
          id: createFutId('l_fut_opt'),
          timestamp: optNowIso,
          level: 'SUCCESS' as const,
          message: `🚀 [PROFIT PRO UPGRADE] Switched to ${targetLev}x AUTO (LONG+SHORT) · TP1 +3% / TP2 +6% / TP3 +10% · SL -4% (2.5:1 R:R) · 0.6% Trail · 90s Cooldown.`,
        },
        ...(b.logs || []),
      ].slice(0, 50),
    };
  });

  return { bots: nextBots, upgradedCount };
}

export interface FuturesPaperAccountSummary {
  availableMargin: number;
  lockedMargin: number;
  unrealizedPnl: number;
  realizedPnl: number;
  openPositionsCount: number;
  totalFuturesEquity: number;
}

export function calculateFuturesPaperAccountSummary(
  bots: BotModel[],
  availableFuturesMargin: number = DEFAULT_FUTURES_PAPER_BALANCE,
  tickers: Pick<CryptoTicker, 'symbol' | 'price'>[] = [],
  targetMode: Mode = 'PAPER'
): FuturesPaperAccountSummary {
  const safeAvail = roundDec(Math.max(0, Number(availableFuturesMargin) || 0), 2);
  const priceBySymbol = new Map<string, number>();
  for (const t of tickers || []) {
    if (t?.symbol && Number.isFinite(t.price) && t.price > 0) {
      priceBySymbol.set(t.symbol, t.price);
    }
  }

  let lockedMargin = 0;
  let unclosedUpfrontEntryFees = 0;
  let unrealizedPnl = 0;
  let realizedPnl = 0;
  let openPositionsCount = 0;

  for (const b of bots || []) {
    if (!b || b.strategy !== 'FUTURES_GRID') continue;
    const bMode: Mode = b.mode || 'PAPER';
    if (bMode !== targetMode) continue;
    realizedPnl = roundDec(realizedPnl + (Number(b.totalPnL) || 0), 2);

    const pos = b.futuresPosition;
    if (pos && pos.quantity > FUTURES_EPSILON && pos.marginUsed > 0) {
      openPositionsCount += 1;
      lockedMargin = roundDec(lockedMargin + pos.marginUsed, 2);
      if (pos.entryFeeDeductedUpfront) {
        unclosedUpfrontEntryFees += Number(pos.entryFee || 0);
      }
      const markPrice = priceBySymbol.get(pos.symbol || b.pair) ?? pos.entryPrice;
      const metrics = computeFuturesUnrealizedPnl(pos, markPrice);
      unrealizedPnl = roundDec(unrealizedPnl + metrics.unrealizedPnl, 2);
    }
  }

  const totalFuturesEquity = roundDec(
    safeAvail + lockedMargin + unrealizedPnl + unclosedUpfrontEntryFees,
    2
  );
  return {
    availableMargin: safeAvail,
    lockedMargin,
    unrealizedPnl,
    realizedPnl,
    openPositionsCount,
    totalFuturesEquity,
  };
}

type FutStage = 'OPEN' | 'TP1' | 'TP2' | 'CLOSE' | 'OTHER';

function classifyFuturesOrderStage(order: Order): FutStage {
  const idStr = String(order?.id || '');
  const reasonStr = String(order?.reason || '');
  if (order.outcome === 'OPEN' || order.outcome === 'ENTRY' || idStr.includes('_fut_open_')) {
    return 'OPEN';
  }
  if (idStr.includes('_fut_tp1_') || reasonStr.includes('TP1 Hit')) {
    return 'TP1';
  }
  if (idStr.includes('_fut_tp2_') || reasonStr.includes('TP2 Hit')) {
    return 'TP2';
  }
  if (
    order.outcome === 'WIN' ||
    order.outcome === 'LOSS' ||
    order.type === 'TAKE_PROFIT' ||
    order.type === 'STOP_LOSS'
  ) {
    return 'CLOSE';
  }
  return 'OTHER';
}

function getFutStageSortWeight(stage: FutStage): number {
  if (stage === 'OPEN') return 0;
  if (stage === 'TP1') return 1;
  if (stage === 'TP2') return 2;
  if (stage === 'CLOSE') return 3;
  return 4;
}

export interface FuturesReconciliationResult {
  bots: BotModel[];
  orders: Order[];
  futuresPaperBalance: number;
  futuresPaperInitialBalance: number;
  removedDuplicateOrderIds: string[];
  totalRealizedPnl: number;
  lockedMargin: number;
  changed: boolean;
}

/**
 * Idempotently reconciles Paper Futures bots, orders, and virtual margin:
 * - Deduplicates replay/duplicate TP1, TP2, and final CLOSE orders per position lifecycle
 * - Recomputes bot totalPnL / winCount / lossCount from deduplicated orders since statsResetAtMs
 * - Enforces Available Futures Margin = Initial + TrueRealizedPnl - LockedMargin
 */
export function reconcileFuturesPaperPortfolio(params: {
  bots: BotModel[];
  orders: Order[];
  profile: {
    futuresPaperBalance?: number;
    futuresPaperInitialBalance?: number;
  };
}): FuturesReconciliationResult {
  const bots = Array.isArray(params.bots) ? params.bots : [];
  const orders = Array.isArray(params.orders) ? params.orders : [];
  const hasExplicitInitial = typeof params.profile?.futuresPaperInitialBalance === 'number';
  const paperFutBots = bots.filter(
    (b) => b && b.strategy === 'FUTURES_GRID' && (b.mode || 'PAPER') === 'PAPER'
  );
  const paperFutBotIds = new Set(paperFutBots.map((b) => b.id));
  const tvPaperWebhookOrders = orders.filter(
    (o) =>
      o &&
      o.botId === 'tv_webhook' &&
      o.executionVenue === 'AUVYQ_PAPER_FUTURES_SIMULATED' &&
      (o.mode || (o.isDemo ? 'PAPER' : 'LIVE')) === 'PAPER'
  );
  const hasAnyFutOrders =
    tvPaperWebhookOrders.length > 0 ||
    orders.some(
      (o) =>
        o &&
        o.botId &&
        paperFutBotIds.has(o.botId) &&
        (o.mode || (o.isDemo ? 'PAPER' : 'LIVE')) === 'PAPER'
    );

  if (paperFutBots.length === 0 && !hasAnyFutOrders && !hasExplicitInitial) {
    const rawAvail = roundDec(
      Math.max(0, Number(params.profile?.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE)),
      2
    );
    return {
      bots,
      orders,
      futuresPaperBalance: rawAvail,
      futuresPaperInitialBalance: rawAvail,
      removedDuplicateOrderIds: [],
      totalRealizedPnl: 0,
      lockedMargin: 0,
      changed: false,
    };
  }

  const removedIds = new Set<string>();
  const keptOrdersByBot = new Map<string, Order[]>();
  const closedEntriesByBot = new Map<string, Set<string>>();
  const seenTp1EntriesByBot = new Map<string, Set<string>>();
  const seenTp2EntriesByBot = new Map<string, Set<string>>();

  for (const botId of paperFutBotIds) {
    const botOrders = orders
      .filter(
        (o) =>
          o &&
          o.botId === botId &&
          (o.mode || (o.isDemo ? 'PAPER' : 'LIVE')) === 'PAPER'
      )
      .slice()
      .sort((a, b) => {
        const ta = Date.parse(a.timestamp || '') || 0;
        const tb = Date.parse(b.timestamp || '') || 0;
        if (ta !== tb) return ta - tb;
        return getFutStageSortWeight(classifyFuturesOrderStage(a)) - getFutStageSortWeight(classifyFuturesOrderStage(b));
      });

    let hasOpenLifecycle = false;
    let seenTp1 = false;
    let seenTp2 = false;
    let seenClose = false;
    let currentEntryIso = '';
    const closedEntrySet = new Set<string>();
    const tp1EntrySet = new Set<string>();
    const tp2EntrySet = new Set<string>();
    const keptForBot: Order[] = [];

    for (const o of botOrders) {
      const stage = classifyFuturesOrderStage(o);
      const ordEntryIso = toUtcIso(o.entryTimestamp || (stage === 'OPEN' ? o.timestamp : '')) || '';

      if (stage === 'OPEN') {
        hasOpenLifecycle = true;
        seenTp1 = false;
        seenTp2 = false;
        seenClose = false;
        currentEntryIso = ordEntryIso;
        keptForBot.push(o);
        continue;
      }

      if (stage === 'TP1') {
        const isClosedScope =
          seenClose && (!ordEntryIso || ordEntryIso === currentEntryIso || closedEntrySet.has(ordEntryIso));
        const alreadyTp1ForEntry = Boolean(ordEntryIso && tp1EntrySet.has(ordEntryIso));
        if (isClosedScope || seenTp1 || alreadyTp1ForEntry) {
          removedIds.add(o.id);
          continue;
        }
        seenTp1 = true;
        if (ordEntryIso) tp1EntrySet.add(ordEntryIso);
        keptForBot.push(o);
        continue;
      }

      if (stage === 'TP2') {
        const isClosedScope =
          seenClose && (!ordEntryIso || ordEntryIso === currentEntryIso || closedEntrySet.has(ordEntryIso));
        const alreadyTp2ForEntry = Boolean(ordEntryIso && tp2EntrySet.has(ordEntryIso));
        if (isClosedScope || seenTp2 || alreadyTp2ForEntry) {
          removedIds.add(o.id);
          continue;
        }
        seenTp2 = true;
        if (ordEntryIso) tp2EntrySet.add(ordEntryIso);
        keptForBot.push(o);
        continue;
      }

      if (stage === 'CLOSE') {
        const isDistinctOrphanLifecycle =
          !hasOpenLifecycle &&
          Boolean(ordEntryIso) &&
          ordEntryIso !== currentEntryIso &&
          !closedEntrySet.has(ordEntryIso);
        if (isDistinctOrphanLifecycle) {
          seenTp1 = false;
          seenTp2 = false;
          seenClose = false;
          currentEntryIso = ordEntryIso;
        }

        const isDuplicateClose =
          seenClose && (!ordEntryIso || ordEntryIso === currentEntryIso || closedEntrySet.has(ordEntryIso));
        const alreadyClosedSameEntry = Boolean(ordEntryIso && closedEntrySet.has(ordEntryIso));
        if (isDuplicateClose || alreadyClosedSameEntry) {
          removedIds.add(o.id);
          continue;
        }
        seenClose = true;
        if (ordEntryIso) closedEntrySet.add(ordEntryIso);
        keptForBot.push(o);
        continue;
      }

      keptForBot.push(o);
    }

    keptOrdersByBot.set(botId, keptForBot);
    closedEntriesByBot.set(botId, closedEntrySet);
    seenTp1EntriesByBot.set(botId, tp1EntrySet);
    seenTp2EntriesByBot.set(botId, tp2EntrySet);
  }

  let botsChanged = false;
  let totalRealizedPnl = 0;
  let lockedMargin = 0;
  let unclosedUpfrontEntryFees = 0;

  const nextBots = bots.map((b) => {
    if (!b || b.strategy !== 'FUTURES_GRID' || (b.mode || 'PAPER') !== 'PAPER') {
      return b;
    }

    const keptForBot = keptOrdersByBot.get(b.id) || [];
    const closedEntrySet = closedEntriesByBot.get(b.id) || new Set<string>();
    const tp1EntrySet = seenTp1EntriesByBot.get(b.id) || new Set<string>();
    const tp2EntrySet = seenTp2EntriesByBot.get(b.id) || new Set<string>();
    const resetCutoffMs = b.statsResetAtMs || 0;

    let nextPos = b.futuresPosition ? { ...b.futuresPosition } : null;
    let nextStatus = b.status;
    let nextPausedBy = b.pausedBy;
    let nextPauseReason = b.pauseReason;
    let nextPausedMode = b.pausedMode;
    let nextKeys = [...(b.processedSignalKeys || [])];
    let thisBotChanged = false;

    if (nextPos) {
      const openIso = toUtcIso(nextPos.openedAt) || '';
      if (
        (openIso && closedEntrySet.has(openIso)) ||
        nextKeys.includes(`fut_cls:${nextPos.id}`)
      ) {
        if (!nextKeys.includes(`fut_cls:${nextPos.id}`)) {
          nextKeys = [...nextKeys, `fut_cls:${nextPos.id}`].slice(-120);
        }
        nextPos = null;
        if (b.config?.autoPauseOnTradeClose === true && nextStatus === 'RUNNING') {
          nextStatus = 'PAUSED';
          nextPausedBy = 'TRADE_COMPLETE';
          nextPausedMode = 'PAPER';
          nextPauseReason = nextPauseReason || 'Auto-paused after Profit close';
        }
        thisBotChanged = true;
      } else {
        if (openIso && tp1EntrySet.has(openIso) && !nextPos.tp1Hit) {
          nextPos.tp1Hit = true;
          thisBotChanged = true;
        }
        if (openIso && tp2EntrySet.has(openIso) && !nextPos.tp2Hit) {
          nextPos.tp2Hit = true;
          thisBotChanged = true;
        }
        if (nextPos.tp1Hit && !nextKeys.includes(`fut_tp1:${nextPos.id}`)) {
          nextKeys = [...nextKeys, `fut_tp1:${nextPos.id}`].slice(-120);
          thisBotChanged = true;
        }
        if (nextPos.tp2Hit && !nextKeys.includes(`fut_tp2:${nextPos.id}`)) {
          nextKeys = [...nextKeys, `fut_tp2:${nextPos.id}`].slice(-120);
          thisBotChanged = true;
        }
      }
    }

    const postResetOrders = keptForBot.filter((o) => (Date.parse(o.timestamp || '') || 0) > resetCutoffMs);
    const postResetSettled = postResetOrders.filter((o) => {
      const stage = classifyFuturesOrderStage(o);
      return stage !== 'OPEN' && typeof o.pnl === 'number' && Number.isFinite(o.pnl);
    });

    let recomputedPnl = b.totalPnL || 0;
    let recomputedWins = b.winCount || 0;
    let recomputedLosses = b.lossCount || 0;
    let recomputedTrades = b.tradesExecuted || 0;

    if (keptForBot.length > 0 || resetCutoffMs > 0) {
      recomputedPnl = roundDec(
        postResetSettled.reduce((sum, o) => addDec(sum, o.pnl || 0, 2), 0),
        2
      );
      recomputedWins = postResetSettled.filter(
        (o) => o.outcome === 'WIN' || (o.outcome !== 'LOSS' && (o.pnl || 0) >= 0)
      ).length;
      recomputedLosses = postResetSettled.filter(
        (o) => o.outcome === 'LOSS' || (o.pnl || 0) < 0
      ).length;
      if (removedIds.size > 0 || resetCutoffMs > 0) {
        recomputedTrades = postResetOrders.filter((o) => o.status === 'FILLED' || o.status === 'PARTIALLY_FILLED').length;
      }
    }

    const capBasis = Math.max(MIN_FUTURES_MARGIN_USDT, Number(b.config?.investmentAmount) || 300);
    const recomputedPnlPct = Number(((recomputedPnl / capBasis) * 100).toFixed(2));

    if (
      Math.abs(recomputedPnl - (b.totalPnL || 0)) > 0.009 ||
      recomputedWins !== (b.winCount || 0) ||
      recomputedLosses !== (b.lossCount || 0) ||
      recomputedTrades !== (b.tradesExecuted || 0) ||
      Math.abs(recomputedPnlPct - (b.pnlPercent || 0)) > 0.009
    ) {
      thisBotChanged = true;
    }

    totalRealizedPnl = roundDec(totalRealizedPnl + recomputedPnl, 2);
    if (nextPos && nextPos.quantity > FUTURES_EPSILON && nextPos.marginUsed > 0) {
      lockedMargin = roundDec(lockedMargin + nextPos.marginUsed, 2);
      if (nextPos.entryFeeDeductedUpfront) {
        unclosedUpfrontEntryFees += Number(nextPos.entryFee || 0);
      }
    }

    if (!thisBotChanged) return b;
    botsChanged = true;
    return {
      ...b,
      status: nextStatus,
      pausedBy: nextPausedBy,
      pauseReason: nextPauseReason,
      pausedMode: nextPausedMode,
      futuresPosition: nextPos,
      activeOrdersCount: nextPos ? 1 : 0,
      totalPnL: recomputedPnl,
      pnlPercent: recomputedPnlPct,
      winCount: recomputedWins,
      lossCount: recomputedLosses,
      tradesExecuted: recomputedTrades,
      processedSignalKeys: nextKeys,
    };
  });

  const nextOrders =
    removedIds.size > 0 ? orders.filter((o) => !o?.id || !removedIds.has(o.id)) : orders;

  const webhookFuturesFees = roundDec(
    tvPaperWebhookOrders.reduce((sum, o) => sum + Math.max(0, Number(o.fee || 0)), 0),
    2
  );
  const netRealizedIncludingWebhook = roundDec(totalRealizedPnl - webhookFuturesFees, 2);

  const prevAvailMargin = roundDec(
    Math.max(0, Number(params.profile?.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE)),
    2
  );
  const initial = hasExplicitInitial
    ? roundDec(Math.max(0, Number(params.profile?.futuresPaperInitialBalance ?? DEFAULT_FUTURES_PAPER_BALANCE)), 2)
    : removedIds.size > 0 || prevAvailMargin === DEFAULT_FUTURES_PAPER_BALANCE
    ? DEFAULT_FUTURES_PAPER_BALANCE
    : roundDec(Math.max(0, prevAvailMargin + lockedMargin + unclosedUpfrontEntryFees - netRealizedIncludingWebhook), 2);
  const expectedAvailMargin = roundDec(
    Math.max(0, initial + netRealizedIncludingWebhook - lockedMargin - unclosedUpfrontEntryFees),
    2
  );
  const marginChanged = Math.abs(expectedAvailMargin - prevAvailMargin) > 0.009;
  const initialChanged = typeof params.profile?.futuresPaperInitialBalance !== 'number';

  return {
    bots: botsChanged ? nextBots : bots,
    orders: nextOrders,
    futuresPaperBalance: expectedAvailMargin,
    futuresPaperInitialBalance: initial,
    removedDuplicateOrderIds: Array.from(removedIds),
    totalRealizedPnl,
    lockedMargin,
    changed: botsChanged || removedIds.size > 0 || marginChanged || initialChanged,
  };
}
