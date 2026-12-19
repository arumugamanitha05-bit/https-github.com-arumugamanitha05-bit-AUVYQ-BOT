import {
  BookTickerQuote,
  BotModel,
  BotConfig,
  BotGridOrder,
  BotLog,
  BotStatus,
  CryptoTicker,
  DailyLossProtection,
  Mode,
  Order,
  OrderBookFillLevel,
  OrderBookSnapshot,
  OrderStatus,
  RealMarketAnalysisResult,
  SpotAssetBalance,
  SpotPosition,
  TradeOutcome,
  UserProfile,
  WalletAccount,
} from '../types/trading';
import {
  validateBookTickerQuote,
  validateOrderBookSnapshot,
} from './realMarketFeedService';
import { simulateOrderBookMatch } from './spotOrderBookExecutionEngine';
import {
  SPOT_FEE_RATE,
  addDec,
  applyBuyToHoldingsRecord,
  applySellToHoldingsRecord,
  cancelBuyOrderReservation,
  cancelSellOrderReservation,
  cloneWalletAccount,
  cloneWalletHoldings,
  divDec,
  executeSpotBuy,
  executeSpotSell,
  mulDec,
  normalizeSpotAssetBalance,
  reserveBuyOrderCash,
  reserveSellOrderAsset,
  roundDec,
  subDec,
} from './walletAccountingEngine';
import { getDateKeyInTimeZone, isValidTimeZone, parseUtcDate, toUtcIso } from './dateTimeService';

export const DEFAULT_MAX_OPEN_POSITIONS = 1;
const SPOT_EPSILON = 1e-9;
const FEE_RATE = SPOT_FEE_RATE;

let uniqueIdSeq = 0;
function createUniqueId(prefix: string): string {
  uniqueIdSeq += 1;
  return `${prefix}_${Date.now()}_${uniqueIdSeq.toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
}

// Atomic per-bot in-process execution lock to prevent simultaneous duplicate entries
const activeBotExecutionLocks = new Set<string>();

export function acquireBotExecutionLock(botId: string): boolean {
  if (!botId || activeBotExecutionLocks.has(botId)) return false;
  activeBotExecutionLocks.add(botId);
  return true;
}

export function releaseBotExecutionLock(botId: string): void {
  if (botId) activeBotExecutionLocks.delete(botId);
}

export function isBotExecutionLocked(botId: string): boolean {
  return activeBotExecutionLocks.has(botId);
}

export function runWithBotExecutionLock<T>(botId: string, fn: () => T): { acquired: boolean; result?: T } {
  if (!acquireBotExecutionLock(botId)) {
    return { acquired: false };
  }
  try {
    return { acquired: true, result: fn() };
  } finally {
    releaseBotExecutionLock(botId);
  }
}

function roundQty(qty: number): number {
  const n = Number(qty);
  if (!Number.isFinite(n) || n <= SPOT_EPSILON) return 0;
  return roundDec(n, 8);
}

export function cloneHoldings(
  holdings?: Record<string, SpotAssetBalance>
): Record<string, SpotAssetBalance> {
  return cloneWalletHoldings(holdings);
}

export function getAvailableAssetQty(
  holdings: Record<string, SpotAssetBalance> | undefined,
  baseAsset: string
): number {
  if (!holdings) return 0;
  const entry = holdings[baseAsset.toUpperCase()];
  return entry ? roundQty(Math.max(0, entry.freeQuantity ?? entry.available)) : 0;
}

export function getReservedAssetQty(
  holdings: Record<string, SpotAssetBalance> | undefined,
  baseAsset: string
): number {
  if (!holdings) return 0;
  const entry = holdings[baseAsset.toUpperCase()];
  return entry ? roundQty(Math.max(0, entry.lockedQuantity ?? entry.reserved)) : 0;
}

/**
 * Reconstructs non-negative Spot holdings from historical FILLED orders and OPEN SELL orders
 * for a given mode without mutating existing orders, bots, or wallet cash balances.
 */
export function reconstructSpotHoldingsFromOrders(
  orders: Order[],
  bots: BotModel[],
  targetMode: Mode
): Record<string, SpotAssetBalance> {
  let holdings: Record<string, SpotAssetBalance> = {};

  // Chronological order (oldest first) using decimal-safe weighted cost basis
  const chronological = [...orders]
    .filter((o) => (o.mode || (o.isDemo ? 'PAPER' : 'LIVE')) === targetMode)
    .sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());

  for (const ord of chronological) {
    const baseAsset = (ord.symbol.split('/')[0] || 'BTC').toUpperCase();
    const amt = roundQty(Math.max(0, Number(ord.amount) || 0));
    const px = Math.max(0, Number(ord.price) || 0);
    const fee = Math.max(0, Number(ord.fee) || 0);
    if (ord.status === 'FILLED' && amt > 0) {
      if (ord.side === 'BUY') {
        holdings = applyBuyToHoldingsRecord(holdings, baseAsset, amt, px, fee, ord.timestamp || new Date().toISOString());
      } else if (ord.side === 'SELL') {
        const curQty = getAvailableAssetQty(holdings, baseAsset);
        const deduct = Math.min(curQty, amt);
        if (deduct > SPOT_EPSILON) {
          const sold = applySellToHoldingsRecord(holdings, baseAsset, deduct, px, fee, false, ord.timestamp || new Date().toISOString());
          if (sold.ok) holdings = sold.holdings;
        }
      }
    }
  }

  for (const bot of bots) {
    if ((bot.mode || 'PAPER') !== targetMode) continue;
    const baseAsset = (bot.pair.split('/')[0] || 'BTC').toUpperCase();
    if (bot.openPosition && bot.openPosition.quantity > 0) {
      const existingTotal = getAvailableAssetQty(holdings, baseAsset) + getReservedAssetQty(holdings, baseAsset);
      if (bot.openPosition.quantity > existingTotal + SPOT_EPSILON) {
        const diff = subDec(bot.openPosition.quantity, existingTotal, 8);
        holdings = applyBuyToHoldingsRecord(
          holdings,
          baseAsset,
          diff,
          bot.openPosition.entryPrice,
          bot.openPosition.entryFee || 0,
          bot.openPosition.openedAt
        );
      }
    }
    for (const gridOrd of bot.activeGridOrders || []) {
      if (gridOrd.status === 'OPEN' && gridOrd.side === 'SELL' && gridOrd.amount > 0) {
        const curFree = getAvailableAssetQty(holdings, baseAsset);
        const toLock = Math.min(curFree, gridOrd.amount);
        if (toLock > SPOT_EPSILON) {
          const cur = normalizeSpotAssetBalance(baseAsset, holdings[baseAsset]);
          const nextFree = Math.max(0, subDec(cur.freeQuantity ?? cur.available, toLock, 8));
          const nextLocked = addDec(cur.lockedQuantity ?? cur.reserved, toLock, 8);
          holdings[baseAsset] = {
            ...cur,
            freeQuantity: nextFree,
            lockedQuantity: nextLocked,
            totalQuantity: addDec(nextFree, nextLocked, 8),
            available: nextFree,
            reserved: nextLocked,
          };
        }
      }
    }
  }

  const out: Record<string, SpotAssetBalance> = {};
  for (const [asset, item] of Object.entries(holdings)) {
    const norm = normalizeSpotAssetBalance(asset, item);
    if ((norm.totalQuantity ?? 0) > SPOT_EPSILON) {
      out[asset] = norm;
    }
  }
  return out;
}

export interface SpotSellValidationResult {
  valid: boolean;
  reason?: string;
  availableQty: number;
  reservedQty: number;
  maxSellableQty: number;
}

/**
 * Strict Spot SELL validation: rejects zero/negative quantities, short selling,
 * leverage, or SELL orders exceeding owned available Spot asset quantity.
 */
export function validateSpotSellOrder(params: {
  holdings: Record<string, SpotAssetBalance> | undefined;
  baseAsset: string;
  sellQty: number;
  alreadyReservedForOrder?: number;
}): SpotSellValidationResult {
  const asset = params.baseAsset.toUpperCase();
  const availableQty = getAvailableAssetQty(params.holdings, asset);
  const reservedQty = getReservedAssetQty(params.holdings, asset);
  const reservedForThisOrder = roundQty(Math.max(0, Math.min(reservedQty, params.alreadyReservedForOrder || 0)));
  const maxSellableQty = roundQty(availableQty + reservedForThisOrder);
  const requested = Number(params.sellQty);

  if (!Number.isFinite(requested) || requested <= SPOT_EPSILON) {
    return {
      valid: false,
      reason: `Rejected ${asset} SELL: quantity must be strictly positive.`,
      availableQty,
      reservedQty,
      maxSellableQty,
    };
  }

  if (requested > maxSellableQty + SPOT_EPSILON) {
    return {
      valid: false,
      reason: `Rejected ${asset} Spot SELL: requested ${requested} ${asset} exceeds available Spot balance (${maxSellableQty} ${asset}). Short selling is prohibited.`,
      availableQty,
      reservedQty,
      maxSellableQty,
    };
  }

  return {
    valid: true,
    availableQty,
    reservedQty,
    maxSellableQty,
  };
}

export function reserveSpotAssetForSell(
  holdings: Record<string, SpotAssetBalance>,
  baseAsset: string,
  qty: number
): { ok: boolean; holdings: Record<string, SpotAssetBalance>; reason?: string } {
  const asset = baseAsset.toUpperCase();
  const validation = validateSpotSellOrder({ holdings, baseAsset: asset, sellQty: qty });
  if (!validation.valid) {
    return { ok: false, holdings: cloneHoldings(holdings), reason: validation.reason };
  }
  const nowIso = new Date().toISOString();
  const next = cloneHoldings(holdings);
  const current = normalizeSpotAssetBalance(asset, next[asset], nowIso);
  const availBefore = current.freeQuantity ?? current.available;
  const reserveAmt = roundQty(Math.min(availBefore, qty));
  const nextFree = Math.max(0, subDec(availBefore, reserveAmt, 8));
  const nextLocked = addDec(current.lockedQuantity ?? current.reserved, reserveAmt, 8);
  next[asset] = {
    ...current,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: addDec(nextFree, nextLocked, 8),
    updatedAt: nowIso,
    available: nextFree,
    reserved: nextLocked,
  };
  return { ok: true, holdings: next };
}

export function releaseSpotAssetReservation(
  holdings: Record<string, SpotAssetBalance>,
  baseAsset: string,
  qty: number
): Record<string, SpotAssetBalance> {
  const asset = baseAsset.toUpperCase();
  const nowIso = new Date().toISOString();
  const next = cloneHoldings(holdings);
  if (!next[asset] || qty <= SPOT_EPSILON) return next;
  const current = normalizeSpotAssetBalance(asset, next[asset], nowIso);
  const lockedBefore = current.lockedQuantity ?? current.reserved;
  const releaseAmt = roundQty(Math.min(lockedBefore, qty));
  const nextFree = addDec(current.freeQuantity ?? current.available, releaseAmt, 8);
  const nextLocked = Math.max(0, subDec(lockedBefore, releaseAmt, 8));
  next[asset] = {
    ...current,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: addDec(nextFree, nextLocked, 8),
    updatedAt: nowIso,
    available: nextFree,
    reserved: nextLocked,
  };
  return next;
}

export function applySpotBuyFillToHoldings(
  holdings: Record<string, SpotAssetBalance>,
  baseAsset: string,
  qty: number,
  entryPrice: number,
  entryFee: number = 0
): Record<string, SpotAssetBalance> {
  return applyBuyToHoldingsRecord(holdings, baseAsset, qty, entryPrice, entryFee);
}

export function applySpotSellFillToHoldings(
  holdings: Record<string, SpotAssetBalance>,
  baseAsset: string,
  qty: number,
  fromReserved: boolean = false,
  exitPrice?: number,
  exitFee: number = 0
): { ok: boolean; holdings: Record<string, SpotAssetBalance>; reason?: string } {
  const asset = baseAsset.toUpperCase();
  const avgPriceFallback = holdings[asset]?.averageCostBasis ?? holdings[asset]?.averageCost ?? 0;
  const safePrice = exitPrice && exitPrice > 0 ? exitPrice : avgPriceFallback;
  const res = applySellToHoldingsRecord(holdings, asset, qty, safePrice, exitFee, fromReserved);
  if (!res.ok) {
    return { ok: false, holdings: cloneHoldings(holdings), reason: res.reason };
  }
  return { ok: true, holdings: res.holdings };
}

/**
 * Consistent trading day key (YYYY-MM-DD) in configured timezone (defaults to UTC)
 */
export function getTradingDateKey(date: Date = new Date(), timeZone?: string): string {
  if (timeZone && timeZone !== 'UTC' && isValidTimeZone(timeZone)) {
    return getDateKeyInTimeZone(date, timeZone);
  }
  return date.toISOString().split('T')[0];
}

/**
 * Resets daily loss counter and previous-day circuit breaker lock when calendar day changes while strictly preserving maxLossesPerDay.
 */
export function normalizeDailyLossProtection(
  protection: DailyLossProtection,
  now: Date = new Date(),
  timeZone?: string
): DailyLossProtection {
  const todayKey = getTradingDateKey(now, timeZone);
  if (protection.lastLossDate === todayKey) {
    return protection;
  }
  return {
    ...protection,
    currentDayLosses: 0,
    consecutiveLosses: 0,
    lastLossDate: todayKey,
    isCircuitBreakerTripped: false,
    trippedAt: undefined,
    trippedReason: undefined,
    trippedMode: undefined,
  };
}

/**
 * Increments daily & consecutive loss counters independently using calendar day boundary.
 * Triggers pause if either maxLossesPerDay OR consecutiveLossLimit (default 3) is reached.
 */
export function recordLossOnProtection(
  protection: DailyLossProtection,
  lossIncrement: number = 1,
  now: Date = new Date(),
  timeZone?: string
): { protection: DailyLossProtection; shouldTrip: boolean; tripReason?: string } {
  const normalized = normalizeDailyLossProtection(protection, now, timeZone);
  if (lossIncrement <= 0) {
    return { protection: normalized, shouldTrip: false };
  }
  const maxLimit = Math.max(1, normalized.maxLossesPerDay || 3);
  const consecutiveLimit = Math.max(1, normalized.consecutiveLossLimit || 3);
  const nextLossCount = (normalized.currentDayLosses || 0) + lossIncrement;
  const nextConsecutive = (normalized.consecutiveLosses || 0) + lossIncrement;
  const hitDailyLimit = Boolean(normalized.enabled && nextLossCount >= maxLimit);
  const hitConsecutiveLimit = Boolean(normalized.autoPauseBots !== false && nextConsecutive >= consecutiveLimit);
  const shouldTrip = hitDailyLimit || hitConsecutiveLimit;
  const tripReason = hitConsecutiveLimit && !hitDailyLimit
    ? `${consecutiveLimit} consecutive losing trades safety pause (${nextConsecutive}/${consecutiveLimit})`
    : hitDailyLimit
    ? `Daily limit reached (${nextLossCount}/${maxLimit} losses)`
    : undefined;

  return {
    shouldTrip,
    tripReason,
    protection: {
      ...normalized,
      currentDayLosses: nextLossCount,
      consecutiveLosses: nextConsecutive,
      lastLossDate: getTradingDateKey(now, timeZone),
    },
  };
}

/**
 * Resets consecutiveLosses to 0 when a trade closes with net profit.
 */
export function recordWinOnProtection(
  protection: DailyLossProtection,
  now: Date = new Date(),
  timeZone?: string
): DailyLossProtection {
  const normalized = normalizeDailyLossProtection(protection, now, timeZone);
  if ((normalized.consecutiveLosses || 0) === 0) {
    return normalized;
  }
  return {
    ...normalized,
    consecutiveLosses: 0,
  };
}

/**
 * Circuit Breaker pauses ONLY RUNNING bots in the affected trading mode.
 * Preserves bots in other modes and preserves already manually paused bots.
 */
export function triggerCircuitBreakerOnBots(
  bots: BotModel[],
  targetMode: Mode,
  reason: string
): BotModel[] {
  const ts = new Date().toISOString();
  return bots.map((b) => {
    const botMode: Mode = b.mode || 'PAPER';
    if (botMode !== targetMode || b.status !== 'RUNNING') {
      return b;
    }
    return {
      ...b,
      status: 'PAUSED' as BotStatus,
      pausedBy: 'CIRCUIT_BREAKER',
      pauseReason: reason,
      pausedMode: targetMode,
      lastActivityAt: ts,
      logs: [
        {
          id: createUniqueId('l_cb'),
          timestamp: ts,
          level: 'ERROR' as const,
          message: `🛑 [CIRCUIT BREAKER 🫷] Bot automatically paused (${targetMode}): ${reason}`,
        },
        ...b.logs,
      ].slice(0, 50),
    };
  });
}

/**
 * Resumes ONLY bots that were automatically paused by the Circuit Breaker for the specified mode (or all modes when targetMode === 'ALL').
 * Manually paused bots and bots from other trading modes (DEMO / LIVE) are untouched when a specific mode is passed.
 */
export function resumeCircuitBreakerBots(bots: BotModel[], targetMode: Mode | 'ALL'): BotModel[] {
  const ts = new Date().toISOString();
  return bots.map((b) => {
    const botMode: Mode = b.mode || 'PAPER';
    const modeMatches = targetMode === 'ALL' || botMode === targetMode;
    const pausedModeMatches = targetMode === 'ALL' || !b.pausedMode || b.pausedMode === targetMode;
    if (
      !modeMatches ||
      b.status !== 'PAUSED' ||
      b.pausedBy !== 'CIRCUIT_BREAKER' ||
      !pausedModeMatches
    ) {
      return b;
    }
    return {
      ...b,
      status: 'RUNNING' as BotStatus,
      pausedBy: undefined,
      pauseReason: undefined,
      pausedMode: undefined,
      startedAt: ts,
      lastActivityAt: ts,
      logs: [
        {
          id: createUniqueId('l_res'),
          timestamp: ts,
          level: 'SUCCESS' as const,
          message: `🟢 [CIRCUIT BREAKER CLEARED] Bot auto-resumed (${botMode}).`,
        },
        ...b.logs,
      ].slice(0, 50),
    };
  });
}

/**
 * Counts unique losing bot orders executed on today's calendar day after optional lastResetAtMs.
 */
export function countTodayLosingBotOrders(
  orders: Order[],
  lastResetAtMs?: number,
  now: Date = new Date(),
  timeZone?: string
): number {
  if (!Array.isArray(orders) || orders.length === 0) return 0;
  const todayKey = getTradingDateKey(now, timeZone);
  const resetCutoff = typeof lastResetAtMs === 'number' && Number.isFinite(lastResetAtMs) ? lastResetAtMs : 0;
  const seenIds = new Set<string>();
  let count = 0;

  for (const ord of orders) {
    if (!ord || !ord.id || seenIds.has(ord.id)) continue;
    seenIds.add(ord.id);
    if (!ord.botId) continue;
    if (ord.status !== 'FILLED' && ord.status !== 'PARTIALLY_FILLED') continue;
    const isLoss = ord.outcome === 'LOSS' || (typeof ord.pnl === 'number' && ord.pnl < 0);
    if (!isLoss) continue;

    const rawTs = ord.exitTimestamp || ord.timestamp;
    if (!rawTs) continue;
    const parsed = parseUtcDate(rawTs);
    if (!parsed) continue;
    const parsedMs = parsed.getTime();
    if (resetCutoff > 0 && parsedMs <= resetCutoff) continue;
    if (getTradingDateKey(parsed, timeZone) !== todayKey) continue;
    count += 1;
  }

  return count;
}

export interface ModePortfolioLossMetric {
  mode: Mode;
  netRealizedPnl: number;
  realizedLossUsd: number;
  currentEquity: number;
  startOfDayEquity: number;
  lossPercent: number;
}

export interface TodayPortfolioLossMetrics {
  byMode: Record<Mode, ModePortfolioLossMetric>;
  worstMode: Mode;
  worstLossPct: number;
  worstLossUsd: number;
}

export function computePortfolioEquityByMode(
  profile: Pick<
    UserProfile,
    'paperBalance' | 'futuresPaperBalance' | 'demoBalance' | 'liveBalance' | 'wallets'
  >,
  bots: BotModel[] = []
): Record<Mode, number> {
  const result: Record<Mode, number> = { PAPER: 0, DEMO: 0, LIVE: 0 };

  for (const mode of ['PAPER', 'DEMO', 'LIVE'] as Mode[]) {
    const wallet = profile.wallets?.[mode];
    const walletAvailable =
      typeof wallet?.availableUsdt === 'number' && Number.isFinite(wallet.availableUsdt)
        ? Math.max(0, wallet.availableUsdt)
        : mode === 'PAPER'
        ? Math.max(0, profile.paperBalance || 0)
        : mode === 'DEMO'
        ? Math.max(0, profile.demoBalance || 0)
        : Math.max(0, profile.liveBalance || 0);
    const walletReserved =
      typeof wallet?.reservedUsdt === 'number' && Number.isFinite(wallet.reservedUsdt)
        ? Math.max(0, wallet.reservedUsdt)
        : 0;

    let holdingsCost = 0;
    if (wallet?.holdings) {
      for (const h of Object.values(wallet.holdings)) {
        if (!h) continue;
        const qty = Math.max(0, h.totalQuantity ?? (h.freeQuantity ?? h.available ?? 0) + (h.lockedQuantity ?? h.reserved ?? 0));
        const basis = h.averageCostBasis ?? h.averageCost ?? 0;
        if (qty > 0 && basis > 0) {
          holdingsCost = addDec(holdingsCost, mulDec(qty, basis, 8), 8);
        }
      }
    }

    let openBotsEquity = 0;
    for (const b of bots) {
      if (!b || (b.mode || 'PAPER') !== mode) continue;
      if (b.strategy === 'FUTURES_GRID' && b.futuresPosition && b.futuresPosition.quantity > 0) {
        const margin = b.futuresPosition.marginUsed ?? b.config?.investmentAmount ?? 0;
        if (margin > 0) openBotsEquity = addDec(openBotsEquity, margin, 8);
      } else if (holdingsCost <= 0 && b.openPosition && b.openPosition.quantity > 0 && b.openPosition.entryPrice > 0) {
        openBotsEquity = addDec(
          openBotsEquity,
          mulDec(b.openPosition.quantity, b.openPosition.entryPrice, 8),
          8
        );
      }
    }

    const futuresFree =
      mode === 'PAPER' && typeof profile.futuresPaperBalance === 'number' && Number.isFinite(profile.futuresPaperBalance)
        ? Math.max(0, profile.futuresPaperBalance)
        : 0;

    result[mode] = roundDec(
      walletAvailable + walletReserved + holdingsCost + openBotsEquity + futuresFree,
      2
    );
  }

  return result;
}

export function computeTodayPortfolioLossMetrics(params: {
  orders: Order[];
  equityByMode: Partial<Record<Mode, number>>;
  lastResetAtMs?: number;
  now?: Date;
  timeZone?: string;
}): TodayPortfolioLossMetrics {
  const now = params.now ?? new Date();
  const todayKey = getTradingDateKey(now, params.timeZone);
  const resetCutoff =
    typeof params.lastResetAtMs === 'number' && Number.isFinite(params.lastResetAtMs)
      ? params.lastResetAtMs
      : 0;

  const netPnlByMode: Record<Mode, number> = { PAPER: 0, DEMO: 0, LIVE: 0 };
  const seenIds = new Set<string>();

  for (const ord of params.orders || []) {
    if (!ord || !ord.id || seenIds.has(ord.id)) continue;
    seenIds.add(ord.id);
    if (!ord.botId && ord.type !== 'STOP_LOSS') continue;
    if (ord.status !== 'FILLED' && ord.status !== 'PARTIALLY_FILLED') continue;
    if (typeof ord.pnl !== 'number' || !Number.isFinite(ord.pnl)) continue;

    const rawTs = ord.exitTimestamp || ord.timestamp;
    if (!rawTs) continue;
    const parsed = parseUtcDate(rawTs);
    if (!parsed) continue;
    const parsedMs = parsed.getTime();
    if (resetCutoff > 0 && parsedMs <= resetCutoff) continue;
    if (getTradingDateKey(parsed, params.timeZone) !== todayKey) continue;

    const ordMode: Mode = ord.mode || (ord.isDemo === false ? 'LIVE' : 'PAPER');
    netPnlByMode[ordMode] = addDec(netPnlByMode[ordMode], ord.pnl, 8);
  }

  const byMode = {} as Record<Mode, ModePortfolioLossMetric>;
  let worstMode: Mode = 'PAPER';
  let worstLossPct = 0;
  let worstLossUsd = 0;

  for (const mode of ['PAPER', 'DEMO', 'LIVE'] as Mode[]) {
    const netRealizedPnl = roundDec(netPnlByMode[mode], 2);
    const realizedLossUsd = netRealizedPnl < 0 ? roundDec(Math.abs(netRealizedPnl), 2) : 0;
    const currentEquity = Math.max(0, Number(params.equityByMode?.[mode] ?? 0) || 0);
    const startOfDayEquity =
      currentEquity > 0 ? roundDec(currentEquity + realizedLossUsd, 2) : 0;
    const lossPercent =
      realizedLossUsd > 0 && startOfDayEquity > 0
        ? roundDec((realizedLossUsd / startOfDayEquity) * 100, 2)
        : 0;

    byMode[mode] = {
      mode,
      netRealizedPnl,
      realizedLossUsd,
      currentEquity: roundDec(currentEquity, 2),
      startOfDayEquity,
      lossPercent,
    };

    if (lossPercent > worstLossPct) {
      worstLossPct = lossPercent;
      worstLossUsd = realizedLossUsd;
      worstMode = mode;
    }
  }

  return {
    byMode,
    worstMode,
    worstLossPct,
    worstLossUsd,
  };
}

export function resolveBotLossPauseDateKey(bot: BotModel, timeZone?: string): string | null {
  if (Array.isArray(bot.logs)) {
    for (const log of bot.logs) {
      if (!log?.message) continue;
      const msg = log.message;
      const looksLikeLossPauseLog =
        msg.includes('[CIRCUIT BREAKER') ||
        msg.includes('[BOT PAUSED]') ||
        /consecutive losing|Daily limit reached|Bot daily loss limit|Daily portfolio loss/i.test(msg);
      if (looksLikeLossPauseLog && log.timestamp) {
        const parsed = parseUtcDate(log.timestamp);
        if (parsed) return getTradingDateKey(parsed, timeZone);
      }
    }
  }
  if (bot.lastLossDate && /^\d{4}-\d{2}-\d{2}$/.test(bot.lastLossDate)) {
    return bot.lastLossDate;
  }
  const actParsed = parseUtcDate(bot.lastActivityAt);
  if (actParsed) return getTradingDateKey(actParsed, timeZone);
  return null;
}

export function resumePreviousDayLossPausedBots(params: {
  bots: BotModel[];
  protection: DailyLossProtection;
  todayOrderLosses?: number;
  now?: Date;
  timeZone?: string;
}): { bots: BotModel[]; resumedCount: number; botsChanged: boolean } {
  const now = params.now ?? new Date();
  const todayKey = getTradingDateKey(now, params.timeZone);
  const nowIso = now.toISOString();
  let resumedCount = 0;

  const nextBots = params.bots.map((bot) => {
    if (!bot || bot.status !== 'PAUSED') return bot;
    const reason = String(bot.pauseReason || '');
    const topLog = String(bot.logs?.[0]?.message || '');

    if (
      bot.pausedBy === 'USER' ||
      bot.pausedBy === 'PANIC' ||
      bot.pausedBy === 'TRADE_COMPLETE'
    ) {
      return bot;
    }
    if (
      /PANIC GUARD/i.test(reason) ||
      /PANIC GUARD/i.test(topLog) ||
      /Emotional Filter/i.test(reason) ||
      /Emotional Filter/i.test(topLog) ||
      /EXTREME PANIC/i.test(reason) ||
      /EXTREME PANIC/i.test(topLog) ||
      /Max Drawdown/i.test(reason) ||
      /MAX DRAWDOWN/i.test(topLog)
    ) {
      return bot;
    }

    const isLossPauseSource =
      bot.pausedBy === 'CIRCUIT_BREAKER' ||
      bot.pausedBy === 'BOT_LOSS_LIMIT' ||
      /Daily limit reached|consecutive losing|Bot daily loss limit|3-loss|safety pause|Daily portfolio loss/i.test(
        reason
      );
    if (!isLossPauseSource) {
      return bot;
    }

    const pausedDateKey = resolveBotLossPauseDateKey(bot, params.timeZone);
    const isFromPreviousDay = pausedDateKey
      ? pausedDateKey < todayKey
      : !params.protection.isCircuitBreakerTripped &&
        (params.protection.currentDayLosses || 0) === 0 &&
        (params.protection.consecutiveLosses || 0) === 0 &&
        (params.todayOrderLosses ?? 0) === 0;

    if (!isFromPreviousDay) {
      return bot;
    }

    resumedCount += 1;
    const prevLabel = pausedDateKey || 'previous day';
    return {
      ...bot,
      status: 'RUNNING' as BotStatus,
      pausedBy: undefined,
      pauseReason: undefined,
      pausedMode: undefined,
      dailyLosses: 0,
      lastLossDate: todayKey,
      startedAt: nowIso,
      lastActivityAt: nowIso,
      logs: [
        {
          id: createUniqueId('l_newday'),
          timestamp: nowIso,
          level: 'SUCCESS' as const,
          message: `☀️ [NEW DAY AUTO-RESUME] Yesterday's (${prevLabel}) safety loss pause cleared for ${todayKey} — bot resumed automatically.`,
        },
        ...(bot.logs || []),
      ].slice(0, 50),
    };
  });

  return {
    bots: resumedCount > 0 ? nextBots : params.bots,
    resumedCount,
    botsChanged: resumedCount > 0,
  };
}

export interface ReconcileDailyLossCircuitBreakerResult {
  bots: BotModel[];
  protection: DailyLossProtection;
  trippedNow: boolean;
  botsChanged: boolean;
  protectionChanged: boolean;
  pausedCount: number;
  resumedCount?: number;
  pausedModes: Mode[];
  tripReason?: string;
}

/**
 * Authoritatively enforces Daily Loss & Consecutive Loss Circuit Breaker across all bots:
 * - Resets & unlocks previous-day circuit breaker locks and auto-resumes yesterday's loss-paused bots on a new day
 * - Syncs today's losing bot order count (if provided and >= counter since lastResetAtMs)
 * - Whenever today's daily limit or consecutive loss limit is active, ensures NO eligible running bot remains RUNNING
 */
export function reconcileDailyLossCircuitBreaker(params: {
  bots: BotModel[];
  protection: DailyLossProtection;
  orders?: Order[];
  fallbackMode?: Mode;
  now?: Date;
  timeZone?: string;
  maxDailyLossLimitPercent?: number;
  portfolioEquityByMode?: Partial<Record<Mode, number>>;
  profile?: Pick<
    UserProfile,
    'paperBalance' | 'futuresPaperBalance' | 'demoBalance' | 'liveBalance' | 'wallets' | 'maxDailyLossLimit'
  >;
}): ReconcileDailyLossCircuitBreakerResult {
  const now = params.now ?? new Date();
  const baseNormalized = normalizeDailyLossProtection(params.protection, now, params.timeZone);
  const todayOrderLosses = params.orders
    ? countTodayLosingBotOrders(params.orders, baseNormalized.lastResetAtMs, now, params.timeZone)
    : 0;
  const effectiveDayLosses = Math.max(baseNormalized.currentDayLosses || 0, todayOrderLosses);

  const maxDaily = Math.max(1, baseNormalized.maxLossesPerDay || 3);
  const maxConsec = Math.max(1, baseNormalized.consecutiveLossLimit || 3);
  const hitDaily = Boolean(baseNormalized.enabled && effectiveDayLosses >= maxDaily);
  const hitConsec = Boolean(
    baseNormalized.autoPauseBots !== false && (baseNormalized.consecutiveLosses || 0) >= maxConsec
  );

  const maxDailyLossPct =
    typeof params.maxDailyLossLimitPercent === 'number' && Number.isFinite(params.maxDailyLossLimitPercent)
      ? params.maxDailyLossLimitPercent
      : typeof params.profile?.maxDailyLossLimit === 'number' && Number.isFinite(params.profile.maxDailyLossLimit)
      ? params.profile.maxDailyLossLimit
      : 0;
  const equityByMode =
    params.portfolioEquityByMode ??
    (params.profile ? computePortfolioEquityByMode(params.profile, params.bots) : undefined);
  const portfolioLoss =
    baseNormalized.enabled && maxDailyLossPct > 0 && equityByMode && params.orders
      ? computeTodayPortfolioLossMetrics({
          orders: params.orders,
          equityByMode,
          lastResetAtMs: baseNormalized.lastResetAtMs,
          now,
          timeZone: params.timeZone,
        })
      : null;
  const hitPortfolioLossPct = Boolean(
    portfolioLoss && portfolioLoss.worstLossPct > 0 && portfolioLoss.worstLossPct >= maxDailyLossPct
  );

  const hasTodayLossEvidence =
    (baseNormalized.currentDayLosses || 0) > 0 ||
    (baseNormalized.consecutiveLosses || 0) > 0 ||
    todayOrderLosses > 0 ||
    hitPortfolioLossPct;
  const alreadyTripped = Boolean(baseNormalized.isCircuitBreakerTripped && hasTodayLossEvidence);
  const staleTripHealed = Boolean(baseNormalized.isCircuitBreakerTripped && !hasTodayLossEvidence);
  const shouldEnforce = hitDaily || hitConsec || hitPortfolioLossPct || alreadyTripped;

  if (!shouldEnforce) {
    const daySynced = effectiveDayLosses !== (params.protection.currentDayLosses || 0);
    const clearedLockProt: DailyLossProtection = staleTripHealed
      ? {
          ...baseNormalized,
          currentDayLosses: effectiveDayLosses,
          isCircuitBreakerTripped: false,
          trippedAt: undefined,
          trippedReason: undefined,
          trippedMode: undefined,
        }
      : daySynced
      ? { ...baseNormalized, currentDayLosses: effectiveDayLosses }
      : baseNormalized;
    const dateChanged =
      clearedLockProt !== params.protection ||
      clearedLockProt.lastLossDate !== params.protection.lastLossDate ||
      Boolean(params.protection.isCircuitBreakerTripped) !== Boolean(clearedLockProt.isCircuitBreakerTripped);

    const newDayResume = resumePreviousDayLossPausedBots({
      bots: params.bots,
      protection: clearedLockProt,
      todayOrderLosses,
      now,
      timeZone: params.timeZone,
    });

    return {
      bots: newDayResume.bots,
      protection: clearedLockProt,
      trippedNow: false,
      botsChanged: newDayResume.botsChanged,
      protectionChanged: daySynced || dateChanged || staleTripHealed,
      pausedCount: 0,
      resumedCount: newDayResume.resumedCount,
      pausedModes: [],
    };
  }

  const tripReason =
    baseNormalized.trippedReason ||
    (hitPortfolioLossPct && portfolioLoss
      ? `Daily portfolio loss limit reached (${portfolioLoss.worstMode}: -${portfolioLoss.worstLossPct.toFixed(2)}% / ${maxDailyLossPct}% max)`
      : hitConsec && !hitDaily
      ? `${maxConsec} consecutive losing trades safety pause (${baseNormalized.consecutiveLosses}/${maxConsec})`
      : `Daily limit reached (${effectiveDayLosses}/${maxDaily} losses)`);

  // When daily/consecutive/portfolio % loss threshold is reached (a global account guard) or no single trippedMode is set,
  // pause ALL running bots across modes so no running bot can keep trading past the limit.
  const pauseAllModes = hitDaily || hitConsec || hitPortfolioLossPct || !baseNormalized.trippedMode;
  const pausedModesSet = new Set<Mode>();
  let pausedCount = 0;
  const ts = now.toISOString();

  const nextBots = params.bots.map((b) => {
    if (!b || b.status !== 'RUNNING') return b;
    const botMode: Mode = b.mode || 'PAPER';
    if (!pauseAllModes && baseNormalized.trippedMode && botMode !== baseNormalized.trippedMode) {
      return b;
    }
    pausedCount += 1;
    pausedModesSet.add(botMode);
    return {
      ...b,
      status: 'PAUSED' as BotStatus,
      pausedBy: 'CIRCUIT_BREAKER' as const,
      pauseReason: tripReason,
      pausedMode: botMode,
      lastActivityAt: ts,
      logs: [
        {
          id: createUniqueId('l_cb'),
          timestamp: ts,
          level: 'ERROR' as const,
          message: `🛑 [CIRCUIT BREAKER 🫷] Bot automatically paused (${botMode}): ${tripReason}`,
        },
        ...(b.logs || []),
      ].slice(0, 50),
    };
  });

  const botsChanged = pausedCount > 0;
  const pausedModes = Array.from(pausedModesSet);
  const trippedNow = !alreadyTripped;

  // If multiple modes were paused or daily limit hit globally across modes, keep trippedMode undefined on multi-mode
  // so Resume All Bots cleanly restores every circuit-breaker-paused bot.
  let nextTrippedMode: Mode | undefined = baseNormalized.trippedMode;
  if (pausedModes.length === 1 && !baseNormalized.trippedMode) {
    nextTrippedMode = pausedModes[0];
  } else if (pausedModes.length > 1 || (baseNormalized.trippedMode && pausedModes.some((m) => m !== baseNormalized.trippedMode))) {
    nextTrippedMode = undefined;
  } else if (!nextTrippedMode && trippedNow) {
    nextTrippedMode = params.fallbackMode;
  }

  const nextProtection: DailyLossProtection = {
    ...baseNormalized,
    currentDayLosses: effectiveDayLosses,
    isCircuitBreakerTripped: true,
    trippedAt: baseNormalized.trippedAt || ts,
    trippedReason: tripReason,
    trippedMode: nextTrippedMode,
  };

  const protectionChanged =
    trippedNow ||
    nextProtection.currentDayLosses !== params.protection.currentDayLosses ||
    nextProtection.lastLossDate !== params.protection.lastLossDate ||
    nextProtection.trippedMode !== params.protection.trippedMode ||
    nextProtection.trippedReason !== params.protection.trippedReason;

  return {
    bots: botsChanged ? nextBots : params.bots,
    protection: protectionChanged ? nextProtection : params.protection,
    trippedNow,
    botsChanged,
    protectionChanged,
    pausedCount,
    pausedModes,
    tripReason,
  };
}

/**
 * Applies explicit manual pause/resume metadata while preserving user intent.
 */
export function toggleBotManualPause(bot: BotModel, targetStatus?: BotStatus): BotModel {
  const nextStatus: BotStatus = targetStatus ?? (bot.status === 'RUNNING' ? 'PAUSED' : 'RUNNING');
  const isPausing = nextStatus === 'PAUSED';
  const nowIso = new Date().toISOString();
  return {
    ...bot,
    status: nextStatus,
    pausedBy: isPausing ? 'USER' : undefined,
    pauseReason: isPausing ? 'Manually paused by trader' : undefined,
    pausedMode: undefined,
    startedAt: !isPausing ? nowIso : bot.startedAt,
    lastActivityAt: nowIso,
    logs: [
      {
        id: createUniqueId('l_man'),
        timestamp: nowIso,
        level: 'INFO' as const,
        message: isPausing ? '⏸️ Bot manually paused by trader' : '▶️ Bot manually resumed by trader',
      },
      ...bot.logs,
    ].slice(0, 50),
  };
}

export function classifyTradeOutcome(
  ord: Pick<Order, 'outcome' | 'pnl' | 'type' | 'status' | 'side' | 'reason'>
): TradeOutcome {
  if (ord.status === 'CANCELED' || ord.status === 'EXPIRED' || ord.outcome === 'CANCELED') return 'CANCELED';
  if (ord.status === 'OPEN' || ord.outcome === 'OPEN') return 'OPEN';
  if (ord.side === 'BUY') return 'ENTRY';
  if (typeof ord.pnl === 'number') {
    if (ord.pnl > 0) return 'WIN';
    if (ord.pnl < 0) return 'LOSS';
  }
  if (ord.outcome === 'WIN' || ord.outcome === 'LOSS') return ord.outcome;
  if (ord.type === 'STOP_LOSS') return 'LOSS';
  if (ord.type === 'TAKE_PROFIT') return 'WIN';
  const reasonLower = (ord.reason || '').toLowerCase();
  if (reasonLower.includes('stop-loss') || reasonLower.includes('loss') || reasonLower.includes('breached') || reasonLower.includes('-$')) {
    return 'LOSS';
  }
  if (reasonLower.includes('profit') || reasonLower.includes('take-profit') || reasonLower.includes('win') || reasonLower.includes('+$')) {
    return 'WIN';
  }
  if (ord.outcome === 'ENTRY') return 'ENTRY';
  return 'ENTRY';
}

export function calculateWinRate(winCount: number, lossCount: number): number | null {
  const wins = Math.max(0, winCount || 0);
  const losses = Math.max(0, lossCount || 0);
  const settled = wins + losses;
  if (settled === 0) return null;
  return Number(((wins / settled) * 100).toFixed(1));
}

export interface OrderCountSummary {
  totalOrders: number;
  executedTradesCount: number;
  executedVolume: number;
  winCount: number;
  lossCount: number;
  settledCount: number;
  entryCount: number;
  openCount: number;
  canceledCount: number;
  netRealizedPnl: number;
  realizedProfitSum: number;
  realizedLossSum: number;
  winRate: number | null;
  avgWin: number;
  avgLoss: number;
}

export function summarizeOrderCounts(orders: Order[]): OrderCountSummary {
  let winCount = 0;
  let lossCount = 0;
  let entryCount = 0;
  let openCount = 0;
  let canceledCount = 0;
  let executedVolume = 0;
  let realizedProfitSum = 0;
  let realizedLossSum = 0;

  for (const ord of orders) {
    const outcome = classifyTradeOutcome(ord);
    if (outcome === 'CANCELED' || ord.status === 'CANCELED' || ord.status === 'EXPIRED') {
      canceledCount += 1;
      continue;
    }
    if (outcome === 'OPEN' || ord.status === 'OPEN') {
      openCount += 1;
      continue;
    }

    executedVolume += Number(ord.total || 0);
    const pnlVal = typeof ord.pnl === 'number' ? ord.pnl : 0;

    if (outcome === 'WIN') {
      winCount += 1;
      if (pnlVal > 0) realizedProfitSum += pnlVal;
    } else if (outcome === 'LOSS') {
      lossCount += 1;
      if (pnlVal < 0) realizedLossSum += Math.abs(pnlVal);
    } else {
      entryCount += 1;
    }
  }

  const settledCount = winCount + lossCount;
  const executedTradesCount = settledCount + entryCount;
  const netRealizedPnl = Number((realizedProfitSum - realizedLossSum).toFixed(2));
  const avgWin = winCount > 0 ? realizedProfitSum / winCount : 0;
  const avgLoss = lossCount > 0 ? realizedLossSum / lossCount : 0;

  return {
    totalOrders: orders.length,
    executedTradesCount,
    executedVolume: Number(executedVolume.toFixed(2)),
    winCount,
    lossCount,
    settledCount,
    entryCount,
    openCount,
    canceledCount,
    netRealizedPnl,
    realizedProfitSum: Number(realizedProfitSum.toFixed(2)),
    realizedLossSum: Number(realizedLossSum.toFixed(2)),
    winRate: calculateWinRate(winCount, lossCount),
    avgWin: Number(avgWin.toFixed(2)),
    avgLoss: Number(avgLoss.toFixed(2)),
  };
}

function getPriceDecimals(price: number): number {
  if (price < 0.1) return 6;
  if (price < 10) return 4;
  return 2;
}

function roundPrice(price: number, referencePrice: number): number {
  const decimals = getPriceDecimals(referencePrice);
  return Number(price.toFixed(decimals));
}

function calculateSimpleRsi(prices: number[]): number {
  if (prices.length < 4) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  if (losses === 0) return gains > 0 ? 75 : 50;
  const rs = gains / losses;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}

function getAmountDecimals(price: number): number {
  if (price >= 1000) return 6;
  if (price >= 10) return 4;
  return 2;
}

export interface TrailingThresholdCalculation {
  entryPrice: number;
  feeRate: number;
  roundTripFeePct: number;
  slippagePct: number;
  profitBufferPct: number;
  minGrossExitPct: number;
  feeBreakEvenPrice: number;
  minProfitLockFloor: number;
  activationPct: number;
  activationPrice: number;
}

export const DEFAULT_ESTIMATED_SLIPPAGE_PCT = 0.0003; // 0.03% default Spot slippage allowance
export const DEFAULT_TRAILING_PROFIT_BUFFER_PCT = 0.0007; // 0.07% net buffer above fees & slippage
export const MIN_DEFAULT_GROSS_EXIT_PCT = 0.0026; // > 0.25% minimum gross exit threshold
export const DEFAULT_SIGNAL_COOLDOWN_MS = 30_000;
export const DEFAULT_MAX_PRICE_AGE_MS = 60_000;
export const DEFAULT_BEARISH_CONFIRMATION_TICKS = 2;
export const DEFAULT_BEARISH_EXIT_MIN_SCORE = -22;

/**
 * Calculates actual round-trip Spot fees, estimated slippage, and configurable net-profit buffer
 * for Trailing Stop-Loss floors. Note: this is a fee & slippage-aware floor and NOT a profit guarantee,
 * because live order execution can still experience market slippage.
 */
export function calculateFeeAwareTrailingThreshold(params: {
  entryPrice: number;
  referencePrice?: number;
  feeRate?: number;
  entryFeePaid?: number;
  entryNotional?: number;
  estimatedSlippagePercent?: number;
  profitBufferPercent?: number;
  trailingStopPercent?: number;
}): TrailingThresholdCalculation {
  const entryPrice = Math.max(SPOT_EPSILON, params.entryPrice);
  const referencePrice = params.referencePrice ?? entryPrice;
  const feeRate = Math.max(0, params.feeRate ?? FEE_RATE);
  const entryFeeRate =
    params.entryFeePaid !== undefined &&
    params.entryNotional !== undefined &&
    params.entryNotional > SPOT_EPSILON
      ? Math.max(feeRate, params.entryFeePaid / params.entryNotional)
      : feeRate;
  const slippagePct =
    params.estimatedSlippagePercent !== undefined
      ? Math.max(0, params.estimatedSlippagePercent / 100)
      : DEFAULT_ESTIMATED_SLIPPAGE_PCT;
  const profitBufferPct =
    params.profitBufferPercent !== undefined
      ? Math.max(0, params.profitBufferPercent / 100)
      : DEFAULT_TRAILING_PROFIT_BUFFER_PCT;

  // Actual round-trip fee = entry fee ratio + exit fee ratio * (1 + slippagePct)
  const roundTripFeePct = entryFeeRate + feeRate * (1 + slippagePct);
  const minGrossExitPct = Math.max(
    MIN_DEFAULT_GROSS_EXIT_PCT,
    roundTripFeePct + slippagePct + profitBufferPct
  );
  const callbackPct = Math.max(
    0.004,
    Math.min((params.trailingStopPercent ?? 1.2) / 100, 0.10)
  );
  const activationPct = Math.max(0.006, Math.min(0.0075, minGrossExitPct + callbackPct * 0.35));

  return {
    entryPrice,
    feeRate,
    roundTripFeePct,
    slippagePct,
    profitBufferPct,
    minGrossExitPct,
    feeBreakEvenPrice: roundPrice(entryPrice * (1 + roundTripFeePct + slippagePct), referencePrice),
    minProfitLockFloor: roundPrice(entryPrice * (1 + minGrossExitPct), referencePrice),
    activationPct,
    activationPrice: entryPrice * (1 + activationPct),
  };
}

export interface EstimatedExitPnlBreakdown {
  entryPrice: number;
  exitPrice: number;
  effectiveExitPriceAfterSlippage: number;
  quantity: number;
  entryFee: number;
  estimatedExitFee: number;
  slippageCost: number;
  grossPnl: number;
  estimatedNetPnl: number;
  estimatedNetPnlPct: number;
}

/**
 * Estimates net PnL of a proposed Spot exit after entry fee, exit fee, and estimated slippage.
 */
export function estimateSpotNetExitPnl(params: {
  entryPrice: number;
  exitPrice: number;
  quantity: number;
  entryFee?: number;
  feeRate?: number;
  estimatedSlippagePercent?: number;
}): EstimatedExitPnlBreakdown {
  const entryPrice = Math.max(0, params.entryPrice);
  const exitPrice = Math.max(0, params.exitPrice);
  const quantity = Math.max(0, params.quantity);
  const feeRate = Math.max(0, params.feeRate ?? FEE_RATE);
  const slippagePct =
    params.estimatedSlippagePercent !== undefined
      ? Math.max(0, params.estimatedSlippagePercent / 100)
      : DEFAULT_ESTIMATED_SLIPPAGE_PCT;

  const entryNotional = mulDec(entryPrice, quantity, 8);
  const entryFee =
    params.entryFee !== undefined && params.entryFee >= 0
      ? params.entryFee
      : mulDec(entryNotional, feeRate, 8);

  const effectiveExitPrice = mulDec(exitPrice, Math.max(0, 1 - slippagePct), 8);
  const exitNotional = mulDec(effectiveExitPrice, quantity, 8);
  const estimatedExitFee = mulDec(exitNotional, feeRate, 8);
  const slippageCost = mulDec(Math.max(0, subDec(exitPrice, effectiveExitPrice, 8)), quantity, 8);
  const grossPnl = mulDec(subDec(exitPrice, entryPrice, 8), quantity, 8);
  const estimatedNetPnl = subDec(
    subDec(subDec(grossPnl, slippageCost, 8), entryFee, 8),
    estimatedExitFee,
    8
  );
  const estimatedNetPnlPct =
    entryNotional > SPOT_EPSILON ? (estimatedNetPnl / entryNotional) * 100 : 0;

  return {
    entryPrice,
    exitPrice,
    effectiveExitPriceAfterSlippage: effectiveExitPrice,
    quantity,
    entryFee,
    estimatedExitFee,
    slippageCost,
    grossPnl,
    estimatedNetPnl,
    estimatedNetPnlPct,
  };
}

/**
 * Checks whether a bot configuration conforms to the Crypto Spot-only scope (no Futures, leverage, or short-selling).
 */
export function checkSpotOnlyExecutionEligibility(bot: Pick<BotModel, 'strategy' | 'config'>): {
  allowed: boolean;
  reason?: string;
} {
  if (bot.strategy === 'FUTURES_GRID') {
    return {
      allowed: false,
      reason: 'Blocked FUTURES_GRID: current phase supports Crypto Spot Paper Trading only (1x Spot accounting).',
    };
  }
  if (typeof bot.config.leverage === 'number' && bot.config.leverage > 1) {
    return {
      allowed: false,
      reason: `Blocked ${bot.config.leverage}x leveraged execution: leverage and margin trading are disabled in Spot-only scope.`,
    };
  }
  if (bot.config.futuresSide === 'SHORT') {
    return {
      allowed: false,
      reason: 'Blocked SHORT execution: short selling is disabled in Crypto Spot-only scope.',
    };
  }
  return { allowed: true };
}

export interface BotEvaluationContext {
  holdings?: Record<string, SpotAssetBalance>;
  wallet?: WalletAccount;
  openPositions?: SpotPosition[];
  existingOrders?: Order[];
  chartAnalysis?: RealMarketAnalysisResult | null;
  orderBook?: OrderBookSnapshot | null;
  bookTicker?: BookTickerQuote | null;
  requireOrderBook?: boolean;
  blockNewEntries?: boolean;
  panicBlockReason?: string;
  skipLock?: boolean;
  now?: Date;
  timeZone?: string;
}

export function formatChartAnalysisSummary(analysis: RealMarketAnalysisResult): string {
  const ind = analysis.indicators;
  const emaTrend = ind.ema9 >= ind.ema21 ? 'EMA9>EMA21' : 'EMA9<EMA21';
  const topPattern = analysis.candlestickPatterns.find((p) => p.strength >= 2);
  const patternNote = topPattern ? ` · ${topPattern.name}` : '';
  const macdNote =
    ind.macdCrossover !== 'NONE'
      ? ` · ${ind.macdCrossover}`
      : ` · MACD ${ind.macdHistogram >= 0 ? '+' : ''}${ind.macdHistogram.toFixed(4)}`;
  const scoreLabel = `${analysis.overallScore >= 0 ? '+' : ''}${analysis.overallScore}`;
  return `${analysis.timeframe} Candles · RSI(14) ${ind.rsi14.toFixed(1)} · ${emaTrend}${macdNote} · BB ${(ind.bollingerPercentB * 100).toFixed(0)}%${patternNote} · Score ${scoreLabel} [${analysis.verdict}]`;
}

/**
 * Checks whether a bot already has an open position from its own state OR external position/order records.
 */
export function resolveOpenPositionsForBot(
  bot: BotModel,
  context?: Pick<BotEvaluationContext, 'openPositions' | 'existingOrders'>
): SpotPosition[] {
  const found = new Map<string, SpotPosition>();

  if (bot.openPosition && bot.openPosition.quantity > SPOT_EPSILON) {
    found.set(bot.openPosition.id, bot.openPosition);
  }

  for (const pos of context?.openPositions || []) {
    if (pos && pos.botId === bot.id && pos.quantity > SPOT_EPSILON && !found.has(pos.id)) {
      found.set(pos.id, pos);
    }
  }

  // Fallback reconciliation from raw order history when openPositions wasn't populated yet
  if (found.size === 0 && context?.existingOrders && context.existingOrders.length > 0) {
    const botOrders = context.existingOrders
      .filter((o) => o.botId === bot.id && o.status === 'FILLED')
      .sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());

    let netQty = 0;
    let lastBuy: Order | null = null;
    for (const ord of botOrders) {
      if (ord.side === 'BUY') {
        netQty = roundQty(netQty + ord.amount);
        lastBuy = ord;
      } else if (ord.side === 'SELL') {
        netQty = roundQty(Math.max(0, netQty - ord.amount));
        if (netQty <= SPOT_EPSILON) lastBuy = null;
      }
    }

    if (netQty > SPOT_EPSILON && lastBuy) {
      const [baseAsset = 'BTC', quoteAsset = 'USDT'] = bot.pair.split('/');
      const recId = `pos_${lastBuy.id}`;
      found.set(recId, {
        id: recId,
        botId: bot.id,
        symbol: bot.pair,
        baseAsset,
        quoteAsset,
        quantity: netQty,
        entryPrice: lastBuy.price,
        entryTotal: Number((lastBuy.price * netQty).toFixed(2)),
        entryFee: Number(lastBuy.fee || 0),
        openedAt: lastBuy.timestamp,
        entryOrderId: lastBuy.id,
        mode: lastBuy.mode || bot.mode || 'PAPER',
      });
    }
  }

  return Array.from(found.values());
}

export function hasOpenPositionForBot(
  bot: BotModel,
  context?: Pick<BotEvaluationContext, 'openPositions' | 'existingOrders'>
): boolean {
  const maxAllowed = Math.min(1, Math.max(1, bot.maxOpenPositions ?? DEFAULT_MAX_OPEN_POSITIONS));
  const openList = resolveOpenPositionsForBot(bot, context);
  return openList.length >= maxAllowed;
}

/**
 * Generates initial GRID orders for GRID & FUTURES_GRID strategy bots.
 * Enforces Spot/Position safety:
 * - Returns [] for non-GRID strategies (DCA, RSI_MOMENTUM, MACD_CROSS, AI_ADAPTIVE, REAL_SMART_CONFLUENCE).
 * - Never generates unbacked SELL orders when heldAssetQty === 0.
 * - Never generates entry BUY orders if bot already holds an open position (maxOpenPositions = 1).
 */
export function generateInitialGridOrders(
  bot: BotModel,
  currentPrice: number,
  baseAsset: string = 'BTC',
  heldAssetQty: number = 0,
  heldCostBasis: number = 0
): BotGridOrder[] {
  // Enforce Crypto Spot-only scope: FUTURES_GRID cannot generate Spot grid orders
  if (bot.strategy !== 'GRID') {
    return [];
  }
  if ((typeof bot.config.leverage === 'number' && bot.config.leverage > 1) || bot.config.futuresSide === 'SHORT') {
    return [];
  }
  if (bot.openPosition && bot.openPosition.quantity > SPOT_EPSILON) {
    return [];
  }

  const investment = bot.config.investmentAmount || 5000;
  const gridCount = Math.max(2, bot.config.gridCount || 4);
  const spread = 0.0012; // 0.12% tight scalping entry interval for frequent real-market fills
  const buyLevelCount = Math.max(1, Math.floor(gridCount / 2));
  const orderAmount = Number(
    ((investment / (gridCount * 2)) / Math.max(currentPrice, 0.000001)).toFixed(getAmountDecimals(currentPrice))
  );

  const orders: BotGridOrder[] = [];
  const createdIso = new Date().toISOString();

  // BUY orders (below market price) - max 1 BUY can fill to open the single allowed position
  for (let i = 1; i <= buyLevelCount; i++) {
    const targetPrice = roundPrice(currentPrice * (1 - spread * i), currentPrice);
    orders.push({
      id: createUniqueId(`ord_${bot.id}_buy_${i}`),
      side: 'BUY',
      type: 'LIMIT',
      price: targetPrice,
      amount: orderAmount,
      total: Number((targetPrice * orderAmount).toFixed(2)),
      status: 'OPEN',
      createdAt: createdIso,
    });
  }

  // Spot SELL orders ONLY if the bot/user actually owns sufficient base asset inventory
  // Always respect heldCostBasis + 0.35% fee cushion so existing holdings are never sold at a loss
  let remainingAsset = roundQty(Math.max(0, heldAssetQty));
  const feeSafeSellFloor = heldCostBasis > 0 ? heldCostBasis * 1.0035 : 0;
  if (remainingAsset > SPOT_EPSILON && orderAmount > 0) {
    const sellLevelCount = Math.floor(gridCount / 2);
    for (let i = 1; i <= sellLevelCount; i++) {
      if (remainingAsset + SPOT_EPSILON < orderAmount) break;
      const targetPrice = roundPrice(
        Math.max(currentPrice * (1 + spread * i), feeSafeSellFloor),
        currentPrice
      );
      orders.push({
        id: createUniqueId(`ord_${bot.id}_sell_${i}`),
        side: 'SELL',
        type: 'LIMIT',
        price: targetPrice,
        amount: orderAmount,
        total: Number((targetPrice * orderAmount).toFixed(2)),
        status: 'OPEN',
        createdAt: createdIso,
      });
      remainingAsset = roundQty(Math.max(0, remainingAsset - orderAmount));
    }
  }

  return orders;
}

export interface BotTickResult {
  updatedBot: BotModel;
  executedOrders: Order[];
  canceledOrders: Order[];
  rejectedOrders: Order[];
  updatedHoldings: Record<string, SpotAssetBalance>;
  updatedWallet?: WalletAccount;
  pnlChange: number;
  occurredLoss: boolean;
}

function buildCloseOrderAndPnl(params: {
  bot: BotModel;
  position: SpotPosition;
  execPrice: number;
  orderId: string;
  orderType: Order['type'];
  reasonPrefix: string;
  isPaperMode: boolean;
  tradingMode: Mode;
  nowIso: string;
  overrideCostBasis?: number;
  overrideAllocatedEntryFee?: number;
  overrideExitFee?: number;
  overrideRealizedPnl?: number;
  analysisSummary?: string;
  requestedQuantity?: number;
  filledQuantity?: number;
  remainingQuantity?: number;
  requestedPrice?: number;
  slippage?: number;
  slippagePercent?: number;
  slippageCostUsdt?: number;
  spreadAtExecution?: number;
  spreadPercentAtExecution?: number;
  orderStatus?: OrderStatus;
  fillLevels?: OrderBookFillLevel[];
}): { order: Order; realizedPnl: number; exitFee: number } {
  const {
    bot,
    position,
    execPrice,
    orderId,
    orderType,
    reasonPrefix,
    isPaperMode,
    tradingMode,
    nowIso,
    overrideCostBasis,
    overrideAllocatedEntryFee,
    overrideExitFee,
    overrideRealizedPnl,
    analysisSummary,
    requestedQuantity,
    filledQuantity,
    remainingQuantity,
    requestedPrice,
    slippage,
    slippagePercent,
    slippageCostUsdt,
    spreadAtExecution,
    spreadPercentAtExecution,
    orderStatus,
    fillLevels,
  } = params;
  const qty = filledQuantity ?? position.quantity;
  const reqQty = requestedQuantity ?? qty;
  const remQty = remainingQuantity ?? Math.max(0, subDec(reqQty, qty, 8));
  const exitTotal = mulDec(execPrice, qty, 8);
  const exitFee = overrideExitFee ?? mulDec(exitTotal, FEE_RATE, 8);
  const basis = overrideCostBasis && overrideCostBasis > 0 ? overrideCostBasis : position.entryPrice;
  const grossPnl = mulDec(subDec(execPrice, basis, 8), qty, 8);
  const entryFeeAlloc = overrideAllocatedEntryFee ?? position.entryFee;
  const realizedPnl = overrideRealizedPnl ?? subDec(subDec(grossPnl, entryFeeAlloc, 8), exitFee, 8);
  const outcome: TradeOutcome = realizedPnl > 0 ? 'WIN' : 'LOSS';
  const status: OrderStatus = orderStatus ?? (remQty > SPOT_EPSILON ? 'PARTIALLY_FILLED' : 'FILLED');

  return {
    realizedPnl,
    exitFee,
    order: {
      id: orderId,
      botId: bot.id,
      symbol: bot.pair,
      side: 'SELL',
      type: orderType,
      price: execPrice,
      amount: qty,
      total: roundDec(exitTotal, 2),
      fee: exitFee,
      status,
      timestamp: nowIso,
      entryTimestamp: toUtcIso(position.openedAt) || nowIso,
      exitTimestamp: nowIso,
      isDemo: isPaperMode,
      mode: tradingMode,
      outcome,
      pnl: realizedPnl,
      reason: `${reasonPrefix} (${realizedPnl >= 0 ? '+' : '-'}$${Math.abs(realizedPnl).toFixed(2)} USDT net of fees)`,
      requestedQuantity: reqQty,
      filledQuantity: qty,
      remainingQuantity: remQty,
      requestedPrice: requestedPrice ?? execPrice,
      averageFillPrice: execPrice,
      slippage: slippage ?? 0,
      slippagePercent: slippagePercent ?? 0,
      slippageCostUsdt: slippageCostUsdt ?? 0,
      spreadAtExecution,
      spreadPercentAtExecution,
      fillLevels,
      ...(analysisSummary ? { analysisSummary } : {}),
    },
  };
}

/**
 * Evaluates a single running bot on a market price tick with strict Phase 1 Spot Safety
 * AND Phase 2 Wallet Ledger / Reservation / Cost-Basis Accounting:
 */
export function evaluateBotMarketTick(
  bot: BotModel,
  ticker: CryptoTicker,
  isPaperMode: boolean = true,
  tradingMode: Mode = isPaperMode ? 'PAPER' : 'LIVE',
  context?: BotEvaluationContext
): BotTickResult {
  const baseAsset = (ticker.baseAsset || bot.pair.split('/')[0] || 'BTC').toUpperCase();
  const quoteAsset = (ticker.quoteAsset || bot.pair.split('/')[1] || 'USDT').toUpperCase();

  let workingWallet: WalletAccount | undefined = context?.wallet
    ? cloneWalletAccount(context.wallet)
    : undefined;

  // Derive fallback holdings only if caller didn't supply explicit wallet or holdings
  const hasExplicitHoldings = Boolean(workingWallet || (context && context.holdings !== undefined));
  let workingHoldings: Record<string, SpotAssetBalance> = workingWallet
    ? cloneHoldings(workingWallet.holdings)
    : hasExplicitHoldings
    ? cloneHoldings(context!.holdings)
    : (() => {
        let init: Record<string, SpotAssetBalance> = {};
        const existingPos = resolveOpenPositionsForBot(bot, context)[0];
        if (existingPos && existingPos.quantity > 0) {
          init = applyBuyToHoldingsRecord(
            init,
            baseAsset,
            existingPos.quantity,
            existingPos.entryPrice,
            existingPos.entryFee || 0,
            existingPos.openedAt
          );
          const openSellsQty = (bot.activeGridOrders || [])
            .filter((o) => o.status === 'OPEN' && o.side === 'SELL')
            .reduce((s, o) => addDec(s, o.amount, 8), 0);
          if (openSellsQty > SPOT_EPSILON) {
            const res = reserveSpotAssetForSell(init, baseAsset, Math.min(existingPos.quantity, openSellsQty));
            if (res.ok) init = res.holdings;
          }
        }
        return init;
      })();

  if (bot.status !== 'RUNNING') {
    return {
      updatedBot: bot,
      executedOrders: [],
      canceledOrders: [],
      rejectedOrders: [],
      updatedHoldings: workingHoldings,
      updatedWallet: workingWallet,
      pnlChange: 0,
      occurredLoss: false,
    };
  }

  if (!context?.skipLock && !acquireBotExecutionLock(bot.id)) {
    return {
      updatedBot: bot,
      executedOrders: [],
      canceledOrders: [],
      rejectedOrders: [],
      updatedHoldings: workingHoldings,
      pnlChange: 0,
      occurredLoss: false,
    };
  }

  try {
    const nowDate = context?.now || new Date();
    const nowMs = nowDate.getTime();
    const nowIso = nowDate.toISOString();
    const todayUtc = getTradingDateKey(nowDate, context?.timeZone);
    const currentPrice = ticker.price;

    // 1. Enforce Crypto Spot-only scope (block FUTURES_GRID, leverage > 1, margin, short-selling)
    const spotEligibility = checkSpotOnlyExecutionEligibility(bot);
    if (!spotEligibility.allowed) {
      const blockedReason = spotEligibility.reason || 'Blocked non-Spot execution in Spot-only scope.';
      return {
        updatedBot: {
          ...bot,
          lastActivityAt: nowIso,
          logs: [
            {
              id: createUniqueId('l_spot_only'),
              timestamp: nowIso,
              level: 'WARN' as const,
              message: `🛑 [SPOT-ONLY SCOPE] ${blockedReason}`,
            },
            ...bot.logs,
          ].slice(0, 50),
        },
        executedOrders: [],
        canceledOrders: [],
        rejectedOrders: [
          {
            id: createUniqueId(`ord_${bot.id}_spot_only_rej`),
            botId: bot.id,
            symbol: bot.pair,
            side: 'BUY',
            type: 'MARKET',
            price: Number.isFinite(currentPrice) ? currentPrice : 0,
            amount: 0,
            total: 0,
            fee: 0,
            status: 'CANCELED',
            timestamp: nowIso,
            isDemo: isPaperMode,
            mode: tradingMode,
            outcome: 'CANCELED',
            reason: blockedReason,
          },
        ],
        updatedHoldings: workingHoldings,
        updatedWallet: workingWallet,
        pnlChange: 0,
        occurredLoss: false,
      };
    }

    // 2. Market data availability & timestamp freshness validation
    if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
      return {
        updatedBot: {
          ...bot,
          lastActivityAt: nowIso,
          logs: [
            {
              id: createUniqueId('l_badpx'),
              timestamp: nowIso,
              level: 'WARN' as const,
              message: `⚠️ [MARKET DATA REJECTED] Invalid or unavailable price for ${bot.pair} — skipping execution.`,
            },
            ...bot.logs,
          ].slice(0, 50),
        },
        executedOrders: [],
        canceledOrders: [],
        rejectedOrders: [],
        updatedHoldings: workingHoldings,
        updatedWallet: workingWallet,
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
      const ageSec = Number.isFinite(tickerTs) ? Math.round((nowMs - tickerTs) / 1000) : -1;
      return {
        updatedBot: {
          ...bot,
          lastActivityAt: nowIso,
          logs: [
            {
              id: createUniqueId('l_stale'),
              timestamp: nowIso,
              level: 'WARN' as const,
              message: `⚠️ [STALE MARKET DATA] Rejected quote (${ageSec}s old > ${Math.round(maxPriceAgeMs / 1000)}s max age) — no trade executed.`,
            },
            ...bot.logs,
          ].slice(0, 50),
        },
        executedOrders: [],
        canceledOrders: [],
        rejectedOrders: [],
        updatedHoldings: workingHoldings,
        updatedWallet: workingWallet,
        pnlChange: 0,
        occurredLoss: false,
      };
    }

    const isSyntheticTicker =
      ticker.isSynthetic === true ||
      ticker.source === 'SYNTHETIC' ||
      ticker.source === 'FALLBACK';

    // Step 3: Validate genuine Binance Spot order book & optional bookTicker when provided or required
    const useOrderBookExecution = context?.orderBook !== undefined || Boolean(context?.requireOrderBook);
    let activeOrderBook: OrderBookSnapshot | null = null;
    if (useOrderBookExecution) {
      const obValidation = validateOrderBookSnapshot(context?.orderBook, nowMs, maxPriceAgeMs);
      const bookSymClean = (context?.orderBook?.symbol || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      const botSymClean = bot.pair.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (!obValidation.valid || !context?.orderBook || bookSymClean !== botSymClean) {
        const rejMsg = !obValidation.valid
          ? (obValidation.reason || `Unavailable Binance Spot order book for ${bot.pair}.`)
          : `Order book symbol mismatch (${bookSymClean} != ${botSymClean}).`;
        return {
          updatedBot: {
            ...bot,
            lastActivityAt: nowIso,
            logs: [
              {
                id: createUniqueId('l_ob_rej'),
                timestamp: nowIso,
                level: 'WARN' as const,
                message: `⚠️ [ORDER BOOK REJECTED] ${rejMsg}`,
              },
              ...bot.logs,
            ].slice(0, 50),
          },
          executedOrders: [],
          canceledOrders: [],
          rejectedOrders: [],
          updatedHoldings: workingHoldings,
          updatedWallet: workingWallet,
          pnlChange: 0,
          occurredLoss: false,
        };
      }
      if (context?.bookTicker) {
        const btCheck = validateBookTickerQuote(context.bookTicker, nowMs, maxPriceAgeMs);
        if (!btCheck.valid) {
          return {
            updatedBot: {
              ...bot,
              lastActivityAt: nowIso,
              logs: [
                {
                  id: createUniqueId('l_bt_rej'),
                  timestamp: nowIso,
                  level: 'WARN' as const,
                  message: `⚠️ [BOOK TICKER REJECTED] ${btCheck.reason || 'Invalid or stale bookTicker'}`,
                },
                ...bot.logs,
              ].slice(0, 50),
            },
            executedOrders: [],
            canceledOrders: [],
            rejectedOrders: [],
            updatedHoldings: workingHoldings,
            updatedWallet: workingWallet,
            pnlChange: 0,
            occurredLoss: false,
          };
        }
      }
      activeOrderBook = context.orderBook;
    }

    const executedHistoryOrders: Order[] = [];
    const canceledHistoryOrders: Order[] = [];
    const rejectedOrders: Order[] = [];
    const newLogs: BotLog[] = [];

    let pnlDelta = 0;
    let winDelta = 0;
    let lossDelta = 0;
    let occurredLoss = false;
    let nextConfig: BotConfig = { ...bot.config };
    let nextOpenPosition: SpotPosition | null = resolveOpenPositionsForBot(bot, context)[0] || null;
    let nextLastEntryPrice: number | undefined = nextOpenPosition?.entryPrice ?? bot.lastEntryPrice;
    let nextHighWatermark: number | undefined = nextOpenPosition
      ? Math.max(bot.highWatermarkPrice ?? nextOpenPosition.entryPrice, nextOpenPosition.entryPrice)
      : undefined;
    let nextActiveTrailingStop: number | undefined = nextOpenPosition ? bot.activeTrailingStopPrice : undefined;
    let nextLastExecutionTimestamp = bot.lastExecutionTimestamp;
    let nextBearishConfirmCount = nextOpenPosition ? (bot.bearishConfirmationCount || 0) : 0;

    // Reset per-bot daily loss count on UTC day rollover without altering configured limit
    let nextDailyLosses = bot.lastLossDate === todayUtc ? (bot.dailyLosses || 0) : 0;
    let nextLastLossDate = todayUtc;
    let nextStatus: BotStatus = bot.status;
    let nextPausedBy = bot.pausedBy;
    let nextPauseReason = bot.pauseReason;
    let nextPausedMode = bot.pausedMode;

    const existingOrderIds = new Set<string>((context?.existingOrders || []).map((o) => o.id));
    const processedSignalKeys = [...(bot.processedSignalKeys || [])];
    const processedKeySet = new Set<string>(processedSignalKeys);

    const tickSig = `${currentPrice}|${(ticker.sparkline || []).slice(-6).join(',')}`;
    const isDuplicateTick = bot.lastProcessedTickSignature === tickSig;

    // Crypto Spot GRID only (FUTURES_GRID blocked above)
    const isGridBot = bot.strategy === 'GRID';
    const hadNoGridOrders = isGridBot && (!bot.activeGridOrders || bot.activeGridOrders.length === 0);
    const heldInitBasis =
      workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
    let currentGridOrders: BotGridOrder[] = isGridBot
      ? hadNoGridOrders
        ? generateInitialGridOrders(
            { ...bot, openPosition: nextOpenPosition },
            currentPrice,
            baseAsset,
            nextOpenPosition ? 0 : getAvailableAssetQty(workingHoldings, baseAsset),
            heldInitBasis
          )
        : [...(bot.activeGridOrders || [])]
      : [];

    // Reserve cash / assets for freshly initialized Grid orders when wallet tracking is active
    if (workingWallet && hadNoGridOrders && currentGridOrders.length > 0) {
      const reservedInitialOrders: BotGridOrder[] = [];
      for (const initOrd of currentGridOrders) {
        if (initOrd.side === 'BUY') {
          const rBuy = reserveBuyOrderCash(workingWallet, {
            orderId: initOrd.id,
            botId: bot.id,
            symbol: bot.pair,
            principal: mulDec(initOrd.price, initOrd.amount, 8),
            bot: { ...bot, openPosition: nextOpenPosition },
            now: nowDate,
          });
          if (rBuy.ok) {
            workingWallet = rBuy.wallet;
            reservedInitialOrders.push(initOrd);
          }
        } else {
          const rSell = reserveSellOrderAsset(workingWallet, {
            orderId: initOrd.id,
            botId: bot.id,
            symbol: bot.pair,
            quantity: initOrd.amount,
            now: nowDate,
          });
          if (rSell.ok) {
            workingWallet = rSell.wallet;
            workingHoldings = cloneHoldings(workingWallet.holdings);
            reservedInitialOrders.push(initOrd);
          }
        }
      }
      currentGridOrders = reservedInitialOrders;
    }

    const chartAnalysis =
      context?.chartAnalysis && context.chartAnalysis.candleCount >= 20
        ? context.chartAnalysis
        : null;
    const chartSummaryText = chartAnalysis ? formatChartAnalysisSummary(chartAnalysis) : undefined;

    if (hadNoGridOrders && currentGridOrders.length > 0) {
      const gridLabel = bot.strategy === 'FUTURES_GRID' ? 'Futures GRID' : 'Spot GRID';
      const chartNote = chartAnalysis
        ? ` · Chart ${chartAnalysis.timeframe} RSI(14) ${chartAnalysis.indicators.rsi14.toFixed(1)} [${chartAnalysis.verdict}]`
        : '';
      newLogs.push({
        id: createUniqueId('l_init'),
        timestamp: nowIso,
        level: 'INFO',
        message: `🤖 [INIT] Synced ${currentGridOrders.length} active ${gridLabel} orders around $${currentPrice.toLocaleString()} USDT${chartNote}`,
      });
    }

    const updatedGridOrders: BotGridOrder[] = [];
    let closedPositionThisTick = false;

    const releaseOrderReservation = (go: BotGridOrder, reason: string) => {
      const totalQty = go.requestedQuantity ?? go.amount;
      const filledSoFar = go.filledQuantity ?? 0;
      const remainingQty = Math.max(0, go.remainingQuantity ?? subDec(totalQty, filledSoFar, 8));
      if (go.side === 'SELL') {
        if (remainingQty <= SPOT_EPSILON) return;
        if (workingWallet) {
          const relSell = cancelSellOrderReservation(workingWallet, {
            orderId: go.id,
            botId: bot.id,
            symbol: bot.pair,
            quantity: remainingQty,
            reason,
            now: nowDate,
          });
          workingWallet = relSell.wallet;
          workingHoldings = cloneHoldings(workingWallet.holdings);
        } else {
          workingHoldings = releaseSpotAssetReservation(workingHoldings, baseAsset, remainingQty);
        }
      } else if (go.side === 'BUY' && workingWallet) {
        const relBuy = cancelBuyOrderReservation(workingWallet, {
          orderId: go.id,
          reason,
          now: nowDate,
        });
        workingWallet = relBuy.wallet;
      }
    };

    const cancelAllOpenGridOrders = (reason: string, sideFilter?: 'BUY' | 'SELL') => {
      for (let i = 0; i < currentGridOrders.length; i++) {
        const go = currentGridOrders[i];
        if ((go.status === 'OPEN' || go.status === 'PARTIALLY_FILLED') && (!sideFilter || go.side === sideFilter)) {
          releaseOrderReservation(go, reason);
          const remQty = Math.max(
            0,
            go.remainingQuantity ?? subDec(go.requestedQuantity ?? go.amount, go.filledQuantity ?? 0, 8)
          );
          currentGridOrders[i] = { ...go, status: 'CANCELED', outcome: 'CANCELED', reason };
          canceledHistoryOrders.push({
            id: go.id,
            botId: bot.id,
            symbol: bot.pair,
            side: go.side,
            type: go.type,
            price: go.averageFillPrice ?? go.price,
            amount: go.amount,
            total: go.total,
            fee: 0,
            status: 'CANCELED',
            timestamp: nowIso,
            isDemo: isPaperMode,
            mode: tradingMode,
            outcome: 'CANCELED',
            reason,
            requestedQuantity: go.requestedQuantity ?? go.amount,
            filledQuantity: go.filledQuantity ?? 0,
            remainingQuantity: remQty,
            requestedPrice: go.requestedPrice ?? go.price,
            averageFillPrice: go.averageFillPrice,
            expiresAt: go.expiresAt,
          });
        }
      }
    };

    const recordBotLossAndCheckLimit = (realizedPnl: number) => {
      if (realizedPnl < 0) {
        occurredLoss = true;
        nextDailyLosses += 1;
        const botMaxLosses = bot.config.maxLossesPerDay;
        if (typeof botMaxLosses === 'number' && botMaxLosses > 0 && nextDailyLosses >= botMaxLosses) {
          nextStatus = 'PAUSED';
          nextPausedBy = 'BOT_LOSS_LIMIT';
          nextPauseReason = `Bot daily loss limit reached (${nextDailyLosses}/${botMaxLosses})`;
          nextPausedMode = tradingMode;
          newLogs.push({
            id: createUniqueId('l_blim'),
            timestamp: nowIso,
            level: 'ERROR',
            message: `🛑 [BOT PAUSED] ${nextPauseReason}`,
          });
        }
      }
    };

    const executeCloseSell = (params: {
      pos: SpotPosition;
      orderId: string;
      orderType: Order['type'];
      execPrice: number;
      qty: number;
      fromReserved: boolean;
      reasonPrefix: string;
      isLimitBookSell?: boolean;
      idempotencyKey?: string;
    }): { ok: boolean; order?: Order; realizedPnl: number; soldQty: number; remainingQty: number; reason?: string } => {
      const { pos, orderId, orderType, execPrice, qty, fromReserved, reasonPrefix, isLimitBookSell, idempotencyKey } = params;

      let actualExecPrice = execPrice;
      let actualSoldQty = qty;
      let actualRemainingQty = 0;
      let requestedPrice = execPrice;
      let slippage = 0;
      let slippagePercent = 0;
      let slippageCostUsdt = 0;
      let spreadAtExecution: number | undefined = undefined;
      let spreadPercentAtExecution: number | undefined = undefined;
      let fillLevels: OrderBookFillLevel[] | undefined = undefined;

      if (activeOrderBook) {
        const sim = simulateOrderBookMatch({
          side: 'SELL',
          type: isLimitBookSell ? orderType : 'MARKET',
          symbol: bot.pair,
          quantityToFill: qty,
          limitPrice: isLimitBookSell ? execPrice : undefined,
          orderBook: activeOrderBook,
          nowMs,
          maxAgeMs: maxPriceAgeMs,
        });
        if (!sim.matched || sim.filledQuantity <= SPOT_EPSILON) {
          return {
            ok: false,
            realizedPnl: 0,
            soldQty: 0,
            remainingQty: qty,
            reason: sim.rejectReason || sim.unfilledReason || 'Insufficient BID liquidity on Spot order book.',
          };
        }
        actualExecPrice = sim.averageFillPrice;
        actualSoldQty = sim.filledQuantity;
        actualRemainingQty = sim.remainingQuantity;
        requestedPrice = sim.requestedPrice;
        slippage = sim.slippage;
        slippagePercent = sim.slippagePercent;
        slippageCostUsdt = sim.slippageCostUsdt;
        spreadAtExecution = sim.spread;
        spreadPercentAtExecution = sim.spreadPercent;
        fillLevels = sim.fillLevels;
      }

      const proportionalPosFee = mulDec(
        pos.entryFee,
        divDec(actualSoldQty, Math.max(pos.quantity, SPOT_EPSILON), 8),
        8
      );

      if (workingWallet) {
        const wSell = executeSpotSell(workingWallet, {
          orderId,
          botId: bot.id,
          symbol: bot.pair,
          price: actualExecPrice,
          quantity: actualSoldQty,
          fromReserved,
          fallbackEntryFee: proportionalPosFee,
          idempotencyKey,
          now: nowDate,
        });
        if (!wSell.ok) {
          return { ok: false, realizedPnl: 0, soldQty: 0, remainingQty: qty, reason: wSell.reason };
        }
        workingWallet = wSell.wallet;
        workingHoldings = cloneHoldings(workingWallet.holdings);
        const holdingCost = workingWallet.holdings[baseAsset]?.averageCostBasis;
        const { order } = buildCloseOrderAndPnl({
          bot,
          position: { ...pos, quantity: actualSoldQty },
          execPrice: actualExecPrice,
          orderId,
          orderType,
          reasonPrefix,
          isPaperMode,
          tradingMode,
          nowIso,
          overrideCostBasis: holdingCost && holdingCost > 0 ? holdingCost : pos.entryPrice,
          overrideAllocatedEntryFee: wSell.allocatedEntryFee,
          overrideExitFee: wSell.fee,
          overrideRealizedPnl: wSell.realizedPnl,
          analysisSummary: chartSummaryText,
          requestedQuantity: qty,
          filledQuantity: actualSoldQty,
          remainingQuantity: actualRemainingQty,
          requestedPrice,
          slippage,
          slippagePercent,
          slippageCostUsdt,
          spreadAtExecution,
          spreadPercentAtExecution,
          orderStatus: actualRemainingQty > SPOT_EPSILON ? 'PARTIALLY_FILLED' : 'FILLED',
          fillLevels,
        });
        return {
          ok: true,
          order,
          realizedPnl: wSell.realizedPnl ?? 0,
          soldQty: actualSoldQty,
          remainingQty: actualRemainingQty,
        };
      }

      const sellResult = applySellToHoldingsRecord(
        workingHoldings,
        baseAsset,
        actualSoldQty,
        actualExecPrice,
        mulDec(mulDec(actualExecPrice, actualSoldQty, 8), FEE_RATE, 8),
        fromReserved,
        nowIso,
        proportionalPosFee
      );
      if (!sellResult.ok) {
        return { ok: false, realizedPnl: 0, soldQty: 0, remainingQty: qty, reason: sellResult.reason };
      }
      workingHoldings = sellResult.holdings;
      const { order, realizedPnl } = buildCloseOrderAndPnl({
        bot,
        position: { ...pos, quantity: actualSoldQty },
        execPrice: actualExecPrice,
        orderId,
        orderType,
        reasonPrefix,
        isPaperMode,
        tradingMode,
        nowIso,
        overrideCostBasis: sellResult.averageCostBasis > 0 ? sellResult.averageCostBasis : pos.entryPrice,
        overrideAllocatedEntryFee: sellResult.allocatedEntryFee,
        overrideRealizedPnl: sellResult.netRealizedPnl,
        analysisSummary: chartSummaryText,
        requestedQuantity: qty,
        filledQuantity: actualSoldQty,
        remainingQuantity: actualRemainingQty,
        requestedPrice,
        slippage,
        slippagePercent,
        slippageCostUsdt,
        spreadAtExecution,
        spreadPercentAtExecution,
        orderStatus: actualRemainingQty > SPOT_EPSILON ? 'PARTIALLY_FILLED' : 'FILLED',
        fillLevels,
      });
      return {
        ok: true,
        order,
        realizedPnl,
        soldQty: actualSoldQty,
        remainingQty: actualRemainingQty,
      };
    };

    // =========================================================================
    // PHASE A: PROTECTIVE CONDITIONS FIRST (ONLY ON EXISTING OPEN POSITION)
    // Order of precedence: 1) Stop Loss -> 2) Trailing Stop Loss -> 3) Take Profit
    // =========================================================================
    if (nextOpenPosition && nextOpenPosition.quantity > SPOT_EPSILON) {
      const pos = nextOpenPosition;
      const stopLossPct = (bot.config.stopLossPercent ?? 0) / 100;
      const slTriggerPrice = stopLossPct > 0 ? pos.entryPrice * (1 - stopLossPct) : -1;
      const openSellReservedForPos = currentGridOrders
        .filter((o) => (o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED') && o.side === 'SELL')
        .reduce(
          (s, o) => addDec(s, Math.max(0, o.remainingQuantity ?? subDec(o.requestedQuantity ?? o.amount, o.filledQuantity ?? 0, 8)), 8),
          0
        );

      const applySellOutcomeToPosition = (sellRes: {
        order: Order;
        realizedPnl: number;
        soldQty: number;
        remainingQty: number;
      }) => {
        const soldOrder = sellRes.order;
        const realizedPnl = sellRes.realizedPnl;
        const soldQty = sellRes.soldQty;
        const remQty = sellRes.remainingQty;
        pnlDelta = addDec(pnlDelta, realizedPnl, 8);
        if (realizedPnl > 0) winDelta += 1;
        else lossDelta += 1;
        recordBotLossAndCheckLimit(realizedPnl);

        executedHistoryOrders.push(soldOrder);
        if (remQty <= SPOT_EPSILON) {
          nextOpenPosition = null;
          nextLastEntryPrice = undefined;
          nextHighWatermark = undefined;
          nextActiveTrailingStop = undefined;
          closedPositionThisTick = true;
        } else {
          const soldRatio = divDec(soldQty, Math.max(pos.quantity, SPOT_EPSILON), 8);
          const feeUsed = mulDec(pos.entryFee, Math.min(1, soldRatio), 8);
          nextOpenPosition = {
            ...pos,
            quantity: remQty,
            entryTotal: mulDec(pos.entryPrice, remQty, 8),
            entryFee: Math.max(0, subDec(pos.entryFee, feeUsed, 8)),
          };
          closedPositionThisTick = false;
        }
        nextLastExecutionTimestamp = nowMs;
        nextBearishConfirmCount = 0;
        return { soldOrder, realizedPnl, soldQty, remQty };
      };

      // 1. STOP LOSS & EMERGENCY MAX DRAWDOWN PROTECTION ON OPEN POSITION
      if (stopLossPct > 0 && currentPrice <= slTriggerPrice) {
        const slValidation = validateSpotSellOrder({
          holdings: workingHoldings,
          baseAsset,
          sellQty: pos.quantity,
          alreadyReservedForOrder: openSellReservedForPos,
        });

        if (slValidation.valid) {
          // Release open SELL reservations tied to this position so full qty exits cleanly
          if (openSellReservedForPos > 0) {
            cancelAllOpenGridOrders('Stop-Loss triggered on open position', 'SELL');
          }
          const slOrderId = createUniqueId(`ord_${bot.id}_sl`);
          const sellResult = executeCloseSell({
            pos,
            orderId: slOrderId,
            orderType: 'STOP_LOSS',
            execPrice: currentPrice,
            qty: pos.quantity,
            fromReserved: false,
            reasonPrefix: `[RISK PROTECTION] Stop-Loss hit at $${currentPrice.toFixed(getPriceDecimals(currentPrice))} (Entry $${pos.entryPrice.toFixed(getPriceDecimals(pos.entryPrice))})`,
          });

          if (sellResult.ok && sellResult.order) {
            const { soldOrder, realizedPnl, soldQty } = applySellOutcomeToPosition({
              order: sellResult.order,
              realizedPnl: sellResult.realizedPnl,
              soldQty: sellResult.soldQty,
              remainingQty: sellResult.remainingQty,
            });

            newLogs.push({
              id: createUniqueId('l_sl'),
              timestamp: nowIso,
              level: 'ERROR',
              message: `🔴 [RISK PROTECTION · STOP-LOSS] Closed ${soldQty} ${baseAsset} at $${soldOrder.price} (Net PnL: ${realizedPnl >= 0 ? '+' : '-'}$${Math.abs(realizedPnl).toFixed(2)} USDT)`,
            });
          }
        } else {
          rejectedOrders.push({
            id: createUniqueId(`ord_${bot.id}_sl_rej`),
            botId: bot.id,
            symbol: bot.pair,
            side: 'SELL',
            type: 'STOP_LOSS',
            price: currentPrice,
            amount: pos.quantity,
            total: roundDec(mulDec(currentPrice, pos.quantity, 8), 2),
            fee: 0,
            status: 'CANCELED',
            timestamp: nowIso,
            isDemo: isPaperMode,
            mode: tradingMode,
            outcome: 'CANCELED',
            reason: slValidation.reason,
          });
        }
      }

      // 1b. EMERGENCY MAX DRAWDOWN PROTECTION (when maxDrawdownPercent configured)
      const maxDrawdownPct = (bot.config.maxDrawdownPercent ?? 0) / 100;
      if (!closedPositionThisTick && maxDrawdownPct > 0 && currentPrice <= pos.entryPrice * (1 - maxDrawdownPct) && nextOpenPosition) {
        const activePos = nextOpenPosition;
        const ddValidation = validateSpotSellOrder({
          holdings: workingHoldings,
          baseAsset,
          sellQty: activePos.quantity,
          alreadyReservedForOrder: openSellReservedForPos,
        });
        if (ddValidation.valid) {
          if (openSellReservedForPos > 0) {
            cancelAllOpenGridOrders('Emergency max drawdown triggered on open position', 'SELL');
          }
          const ddOrderId = createUniqueId(`ord_${bot.id}_dd`);
          const sellResult = executeCloseSell({
            pos: activePos,
            orderId: ddOrderId,
            orderType: 'STOP_LOSS',
            execPrice: currentPrice,
            qty: activePos.quantity,
            fromReserved: false,
            reasonPrefix: `[RISK PROTECTION] Emergency Max Drawdown (-${(maxDrawdownPct * 100).toFixed(1)}%) exit at $${currentPrice.toFixed(getPriceDecimals(currentPrice))}`,
          });
          if (sellResult.ok && sellResult.order) {
            const { soldOrder, realizedPnl, soldQty } = applySellOutcomeToPosition({
              order: sellResult.order,
              realizedPnl: sellResult.realizedPnl,
              soldQty: sellResult.soldQty,
              remainingQty: sellResult.remainingQty,
            });

            newLogs.push({
              id: createUniqueId('l_dd'),
              timestamp: nowIso,
              level: 'ERROR',
              message: `🚨 [RISK PROTECTION · MAX DRAWDOWN] Emergency exit ${soldQty} ${baseAsset} at $${soldOrder.price} (Net PnL: ${realizedPnl >= 0 ? '+' : '-'}$${Math.abs(realizedPnl).toFixed(2)} USDT)`,
            });
          }
        }
      }

      // 2. TRAILING STOP LOSS & EARLY BREAKEVEN PROFIT SHIELD (FEE, SLIPPAGE & BUFFER-AWARE)
      if (!closedPositionThisTick && bot.config.trailingStopEnabled && nextOpenPosition) {
        const activePos = nextOpenPosition;
        const walletAvgBasis =
          workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
        const entryRef = Math.max(activePos.entryPrice, walletAvgBasis > 0 ? walletAvgBasis : 0);
        const peak = Math.max(nextHighWatermark ?? entryRef, currentPrice);
        nextHighWatermark = peak;

        const baseCallbackPct = Math.max(0.004, Math.min((bot.config.trailingStopPercent ?? 1.2) / 100, 0.10));
        const peakGainRatio = (peak - entryRef) / Math.max(entryRef, SPOT_EPSILON);
        const configuredTpRatio = Math.max(0, (bot.config.takeProfitPercent ?? 0) / 100);
        const widenTrailForRunner = configuredTpRatio >= 0.02 && bot.strategy !== 'SCALP';
        const effectiveBaseCallbackPct = widenTrailForRunner
          ? Math.max(baseCallbackPct, 0.01)
          : baseCallbackPct;
        // Tighten callback dynamically once >= 70% of Take-Profit target has been reached
        const callbackPct =
          configuredTpRatio >= 0.012 && peakGainRatio >= configuredTpRatio * 0.7
            ? Math.min(effectiveBaseCallbackPct, Math.max(0.005, peakGainRatio * 0.35))
            : effectiveBaseCallbackPct;

        const trailingCalc = calculateFeeAwareTrailingThreshold({
          entryPrice: entryRef,
          referencePrice: currentPrice,
          entryFeePaid: activePos.entryFee,
          entryNotional: activePos.entryTotal,
          estimatedSlippagePercent: bot.config.estimatedSlippagePercent,
          profitBufferPercent: bot.config.trailingProfitBufferPercent,
          trailingStopPercent: bot.config.trailingStopPercent,
        });
        const minProfitLockFloor = trailingCalc.minProfitLockFloor;
        const stage2ProfitFloor = widenTrailForRunner
          ? roundPrice(
              Math.max(minProfitLockFloor, entryRef * (1 + Math.min(0.008, configuredTpRatio * 0.28))),
              currentPrice
            )
          : minProfitLockFloor;
        // For >= 2.0% TP Spot runners, delay Stage 2 trailing until +0.80%..+1.10% so winners aren't choked at +0.70% while still locking faster
        const activationPrice = widenTrailForRunner
          ? Math.max(
              trailingCalc.activationPrice,
              entryRef * (1 + Math.min(0.011, configuredTpRatio * 0.40))
            )
          : trailingCalc.activationPrice;
        const hasStopLoss = (bot.config.stopLossPercent ?? 0) > 0;
        // Stage 1 Early Breakeven Shield: arm faster (+0.85% for >=3% TP) so green trades lock fees instead of reversing into SL
        const earlyBreakevenArmPrice = roundPrice(
          configuredTpRatio >= 0.03
            ? entryRef * Math.max(1.0085, 1 + configuredTpRatio * 0.28)
            : entryRef * Math.max(1.0055, 1 + trailingCalc.minGrossExitPct + 0.002),
          currentPrice
        );
        const effectiveTrailingFloor = nextActiveTrailingStop
          ? Math.max(nextActiveTrailingStop, minProfitLockFloor)
          : undefined;

        if (
          effectiveTrailingFloor &&
          currentPrice <= effectiveTrailingFloor &&
          (hasStopLoss || currentPrice >= trailingCalc.feeBreakEvenPrice)
        ) {
          const trailValidation = validateSpotSellOrder({
            holdings: workingHoldings,
            baseAsset,
            sellQty: activePos.quantity,
            alreadyReservedForOrder: openSellReservedForPos,
          });

          if (trailValidation.valid) {
            if (openSellReservedForPos > 0) {
              cancelAllOpenGridOrders('Trailing Stop-Loss triggered on open position', 'SELL');
            }
            const trailOrderId = createUniqueId(`ord_${bot.id}_trail_sl`);
            const trailOrderType: Order['type'] =
              currentPrice >= trailingCalc.feeBreakEvenPrice ? 'TAKE_PROFIT' : 'STOP_LOSS';
            const sellResult = executeCloseSell({
              pos: activePos,
              orderId: trailOrderId,
              orderType: trailOrderType,
              execPrice: currentPrice,
              qty: activePos.quantity,
              fromReserved: false,
              reasonPrefix: `[STRATEGY SIGNAL] Fee/Slippage-Aware ${peak >= activationPrice ? 'Trailing SL' : 'Breakeven Shield'} exit at $${currentPrice.toFixed(getPriceDecimals(currentPrice))} (Floor $${effectiveTrailingFloor.toFixed(getPriceDecimals(currentPrice))}, Peak $${peak.toFixed(getPriceDecimals(currentPrice))}; subject to slippage)`,
            });
            if (sellResult.ok && sellResult.order) {
              const { soldOrder, realizedPnl, soldQty } = applySellOutcomeToPosition({
                order: sellResult.order,
                realizedPnl: sellResult.realizedPnl,
                soldQty: sellResult.soldQty,
                remainingQty: sellResult.remainingQty,
              });

              newLogs.push({
                id: createUniqueId('l_tsl'),
                timestamp: nowIso,
                level: realizedPnl > 0 ? 'SUCCESS' : 'WARN',
                message: `🔒 [TRAILING SL EXIT] Closed ${soldQty} ${baseAsset} at $${soldOrder.price} (Net PnL: ${realizedPnl >= 0 ? '+' : '-'}$${Math.abs(realizedPnl).toFixed(2)} USDT)`,
              });
            }
          }
        } else if (peak >= activationPrice) {
          const candidateFloor = roundPrice(Math.max(stage2ProfitFloor, peak * (1 - callbackPct)), currentPrice);
          const prevFloor = nextActiveTrailingStop || 0;
          if (candidateFloor > prevFloor) {
            nextActiveTrailingStop = candidateFloor;
            if (!prevFloor) {
              newLogs.push({
                id: createUniqueId('l_tsl_arm'),
                timestamp: nowIso,
                level: 'INFO',
                message: `🛡️ [TRAILING SL ARMED] Fee & slippage-aware floor set at $${candidateFloor} (+${(trailingCalc.minGrossExitPct * 100).toFixed(2)}% threshold; Peak $${peak})`,
              });
            }
          }
        } else if (hasStopLoss && peak >= earlyBreakevenArmPrice && !nextActiveTrailingStop) {
          nextActiveTrailingStop = minProfitLockFloor;
          newLogs.push({
            id: createUniqueId('l_be_arm'),
            timestamp: nowIso,
            level: 'INFO',
            message: `🛡️ [BREAKEVEN SHIELD ARMED] Trade moved into green profit (Peak $${peak}) · Floor locked @ $${minProfitLockFloor} (fees covered)`,
          });
        }
      }

      // 3. NON-GRID CONFIGURED TAKE-PROFIT ON OPEN POSITION (ALSO CLEARS BLENDED WALLET COST BASIS + FEES + SLIPPAGE)
      if (!closedPositionThisTick && !isGridBot && nextOpenPosition) {
        const activePos = nextOpenPosition;
        const tpPct = (bot.config.takeProfitPercent ?? 0) / 100;
        const walletAvgBasis =
          workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
        const tpBasis = Math.max(activePos.entryPrice, walletAvgBasis > 0 ? walletAvgBasis : 0);
        const tpEstimate = estimateSpotNetExitPnl({
          entryPrice: tpBasis,
          exitPrice: currentPrice,
          quantity: activePos.quantity,
          entryFee: activePos.entryFee,
          estimatedSlippagePercent: bot.config.estimatedSlippagePercent,
        });
        const tpMinThreshold = calculateFeeAwareTrailingThreshold({
          entryPrice: tpBasis,
          referencePrice: currentPrice,
          entryFeePaid: activePos.entryFee,
          entryNotional: activePos.entryTotal,
          estimatedSlippagePercent: bot.config.estimatedSlippagePercent,
          profitBufferPercent: bot.config.trailingProfitBufferPercent,
        }).minProfitLockFloor;
        if (
          tpPct > 0 &&
          currentPrice >= tpBasis * (1 + tpPct) &&
          currentPrice >= tpMinThreshold &&
          tpEstimate.estimatedNetPnl > 0
        ) {
          const tpValidation = validateSpotSellOrder({
            holdings: workingHoldings,
            baseAsset,
            sellQty: activePos.quantity,
          });
          if (tpValidation.valid) {
            const tpOrderId = createUniqueId(`ord_${bot.id}_tp`);
            const sellResult = executeCloseSell({
              pos: activePos,
              orderId: tpOrderId,
              orderType: 'TAKE_PROFIT',
              execPrice: currentPrice,
              qty: activePos.quantity,
              fromReserved: false,
              reasonPrefix: `[STRATEGY SIGNAL] Take-Profit target reached at $${currentPrice.toFixed(getPriceDecimals(currentPrice))}`,
            });
            if (sellResult.ok && sellResult.order) {
              const { soldOrder, realizedPnl, soldQty } = applySellOutcomeToPosition({
                order: sellResult.order,
                realizedPnl: sellResult.realizedPnl,
                soldQty: sellResult.soldQty,
                remainingQty: sellResult.remainingQty,
              });

              newLogs.push({
                id: createUniqueId('l_tp'),
                timestamp: nowIso,
                level: realizedPnl > 0 ? 'SUCCESS' : 'WARN',
                message: `🟢 [TAKE-PROFIT] Closed ${soldQty} ${baseAsset} at $${soldOrder.price} (Net PnL: ${realizedPnl >= 0 ? '+' : '-'}$${Math.abs(realizedPnl).toFixed(2)} USDT)`,
              });
            }
          }
        }
      }
    }

    // =========================================================================
    // PHASE B: STRATEGY-SPECIFIC EXECUTION (STRICTLY SEPARATED)
    // =========================================================================
    if (isGridBot) {
      let openedPositionThisTick = false;

      for (let i = 0; i < currentGridOrders.length; i++) {
        const order = currentGridOrders[i];
        if (order.status !== 'OPEN' && order.status !== 'PARTIALLY_FILLED') {
          updatedGridOrders.push(order);
          continue;
        }

        const totalOrderQty = order.requestedQuantity ?? order.amount;
        const priorFilledQty = order.filledQuantity ?? 0;
        const remainingOrderQty = Math.max(0, order.remainingQuantity ?? subDec(totalOrderQty, priorFilledQty, 8));

        // 0. CHECK ORDER EXPIRY
        if (order.expiresAt) {
          const expMs = Date.parse(order.expiresAt);
          if (Number.isFinite(expMs) && nowMs >= expMs) {
            const expiredReason = `Order #${order.id.slice(-4)} expired (${order.expiresAt})`;
            releaseOrderReservation(order, expiredReason);
            updatedGridOrders.push({
              ...order,
              status: 'EXPIRED',
              outcome: 'CANCELED',
              reason: expiredReason,
            });
            canceledHistoryOrders.push({
              id: order.id,
              botId: bot.id,
              symbol: bot.pair,
              side: order.side,
              type: order.type,
              price: order.averageFillPrice ?? order.price,
              amount: order.amount,
              total: order.total,
              fee: 0,
              status: 'EXPIRED',
              timestamp: nowIso,
              isDemo: isPaperMode,
              mode: tradingMode,
              outcome: 'CANCELED',
              reason: expiredReason,
              requestedQuantity: totalOrderQty,
              filledQuantity: priorFilledQty,
              remainingQuantity: remainingOrderQty,
              requestedPrice: order.requestedPrice ?? order.price,
              averageFillPrice: order.averageFillPrice,
              expiresAt: order.expiresAt,
            });
            newLogs.push({
              id: createUniqueId('l_exp'),
              timestamp: nowIso,
              level: 'WARN',
              message: `⌛ [ORDER EXPIRED] Released remaining ${remainingOrderQty} ${baseAsset} from ${order.side} #${order.id.slice(-4)}.`,
            });
            continue;
          }
        }

        // Prevent duplicate order processing for unexecuted OPEN orders
        if (order.status === 'OPEN' && (order.fillCount ?? 0) === 0 && existingOrderIds.has(order.id)) {
          releaseOrderReservation(order, 'Duplicate order ID rejected');
          updatedGridOrders.push({
            ...order,
            status: 'CANCELED',
            outcome: 'CANCELED',
            reason: 'Duplicate order ID rejected',
          });
          continue;
        }

        const isBuyTriggered = activeOrderBook
          ? order.side === 'BUY' && activeOrderBook.bestAsk <= order.price + 1e-12
          : order.side === 'BUY' && currentPrice <= order.price;
        const isSellTriggered = activeOrderBook
          ? order.side === 'SELL' && activeOrderBook.bestBid + 1e-12 >= order.price
          : order.side === 'SELL' && currentPrice >= order.price;

        // 1. GRID BUY FILL -> Enforce maxOpenPositions = 1 strictly while PRESERVING valid lower Grid BUY levels
        if (isBuyTriggered) {
          if (isSyntheticTicker || remainingOrderQty <= SPOT_EPSILON) {
            updatedGridOrders.push(order);
            continue;
          }
          const isContinuationOfSamePartialBuy =
            nextOpenPosition !== null && nextOpenPosition.entryOrderId === order.id;
          if (
            closedPositionThisTick ||
            (context?.blockNewEntries && !isContinuationOfSamePartialBuy) ||
            (!isContinuationOfSamePartialBuy &&
              (nextOpenPosition !== null || hasOpenPositionForBot({ ...bot, openPosition: nextOpenPosition }, context)))
          ) {
            // Do NOT open new BUY fills during Emotional Panic Filter block or when a position is open
            updatedGridOrders.push(order);
            continue;
          }

          let fillQtyThisStep = remainingOrderQty;
          let execBuyPrice = order.price;
          let nextRemQty = 0;
          let buySlippage = 0;
          let buySlippagePct = 0;
          let buySlippageCost = 0;
          let buySpread: number | undefined = undefined;
          let buySpreadPct: number | undefined = undefined;
          let buyFillLevels: OrderBookFillLevel[] | undefined = undefined;

          if (activeOrderBook) {
            const sim = simulateOrderBookMatch({
              side: 'BUY',
              type: order.type,
              symbol: bot.pair,
              quantityToFill: remainingOrderQty,
              limitPrice: order.price,
              orderBook: activeOrderBook,
              nowMs,
              maxAgeMs: maxPriceAgeMs,
            });
            if (!sim.matched || sim.filledQuantity <= SPOT_EPSILON) {
              // Liquidity insufficient or best ASK moved above limit: keep BUY level OPEN safely
              updatedGridOrders.push(order);
              continue;
            }
            fillQtyThisStep = sim.filledQuantity;
            execBuyPrice = sim.averageFillPrice;
            nextRemQty = sim.remainingQuantity;
            buySlippage = sim.slippage;
            buySlippagePct = sim.slippagePercent;
            buySlippageCost = sim.slippageCostUsdt;
            buySpread = sim.spread;
            buySpreadPct = sim.spreadPercent;
            buyFillLevels = sim.fillLevels;
          }

          let buyPrincipal = mulDec(execBuyPrice, fillQtyThisStep, 8);
          let buyFee = mulDec(buyPrincipal, FEE_RATE, 8);
          const nextFillCount = (order.fillCount ?? 0) + 1;
          const isPartialBuy = nextRemQty > SPOT_EPSILON;
          const buyIdemKey =
            nextFillCount > 1 || isPartialBuy ? `buy_fill:${order.id}:${nextFillCount}` : undefined;

          if (workingWallet) {
            const buyTx = executeSpotBuy(workingWallet, {
              orderId: order.id,
              botId: bot.id,
              symbol: bot.pair,
              price: execBuyPrice,
              quantity: fillQtyThisStep,
              bot: { ...bot, openPosition: nextOpenPosition },
              keepRemainingReservation: isPartialBuy,
              remainingReservePrincipal: isPartialBuy ? mulDec(order.price, nextRemQty, 8) : 0,
              remainingQuantity: nextRemQty,
              idempotencyKey: buyIdemKey,
              now: nowDate,
            });
            if (!buyTx.ok) {
              const rejReason = buyTx.reason || 'Insufficient funds for Spot BUY.';
              releaseOrderReservation(order, rejReason);
              updatedGridOrders.push({
                ...order,
                status: 'CANCELED',
                outcome: 'CANCELED',
                reason: rejReason,
              });
              const rejRecord: Order = {
                id: order.id,
                botId: bot.id,
                symbol: bot.pair,
                side: 'BUY',
                type: order.type,
                price: order.price,
                amount: order.amount,
                total: order.total,
                fee: 0,
                status: 'CANCELED',
                timestamp: nowIso,
                isDemo: isPaperMode,
                mode: tradingMode,
                outcome: 'CANCELED',
                reason: rejReason,
              };
              rejectedOrders.push(rejRecord);
              canceledHistoryOrders.push(rejRecord);
              newLogs.push({
                id: createUniqueId('l_brej'),
                timestamp: nowIso,
                level: 'WARN',
                message: `⚠️ [REJECTED BUY] ${rejReason}`,
              });
              continue;
            }
            workingWallet = buyTx.wallet;
            workingHoldings = cloneHoldings(workingWallet.holdings);
            buyPrincipal = buyTx.principal ?? buyPrincipal;
            buyFee = buyTx.fee ?? buyFee;
          } else {
            workingHoldings = applySpotBuyFillToHoldings(workingHoldings, baseAsset, fillQtyThisStep, execBuyPrice, buyFee);
          }

          if (isContinuationOfSamePartialBuy && nextOpenPosition) {
            const mergedQty = addDec(nextOpenPosition.quantity, fillQtyThisStep, 8);
            const mergedTotal = addDec(nextOpenPosition.entryTotal, buyPrincipal, 8);
            const mergedFee = addDec(nextOpenPosition.entryFee, buyFee, 8);
            nextOpenPosition = {
              ...nextOpenPosition,
              quantity: mergedQty,
              entryPrice: divDec(mergedTotal, Math.max(mergedQty, SPOT_EPSILON), 8),
              entryTotal: mergedTotal,
              entryFee: mergedFee,
            };
          } else {
            nextOpenPosition = {
              id: createUniqueId(`pos_${bot.id}`),
              botId: bot.id,
              symbol: bot.pair,
              baseAsset,
              quoteAsset,
              quantity: fillQtyThisStep,
              entryPrice: execBuyPrice,
              entryTotal: buyPrincipal,
              entryFee: buyFee,
              openedAt: nowIso,
              entryOrderId: order.id,
              mode: tradingMode,
            };
          }

          nextLastEntryPrice = execBuyPrice;
          nextHighWatermark = Math.max(execBuyPrice, currentPrice);
          nextLastExecutionTimestamp = nowMs;
          nextBearishConfirmCount = 0;
          openedPositionThisTick = true;

          const nextCumFilledQty = addDec(priorFilledQty, fillQtyThisStep, 8);
          const nextCumAvgPrice =
            priorFilledQty > SPOT_EPSILON && (order.averageFillPrice ?? 0) > 0
              ? divDec(addDec(mulDec(order.averageFillPrice!, priorFilledQty, 8), buyPrincipal, 8), nextCumFilledQty, 8)
              : execBuyPrice;
          const nextGridBuyStatus: OrderStatus = isPartialBuy ? 'PARTIALLY_FILLED' : 'FILLED';
          const buyReason = activeOrderBook
            ? `Grid Buy ${isPartialBuy ? 'partial fill' : 'filled'} (${fillQtyThisStep}/${totalOrderQty} @ VWAP $${execBuyPrice}, Slip ${buySlippagePct.toFixed(3)}%)`
            : `Grid Buy filled at $${execBuyPrice} (Market $${currentPrice})`;

          updatedGridOrders.push({
            ...order,
            status: nextGridBuyStatus,
            outcome: 'ENTRY',
            reason: buyReason,
            requestedQuantity: totalOrderQty,
            filledQuantity: nextCumFilledQty,
            remainingQuantity: nextRemQty,
            requestedPrice: order.requestedPrice ?? order.price,
            averageFillPrice: nextCumAvgPrice,
            slippage: buySlippage,
            slippagePercent: buySlippagePct,
            slippageCostUsdt: addDec(order.slippageCostUsdt ?? 0, buySlippageCost, 8),
            spreadAtExecution: buySpread,
            spreadPercentAtExecution: buySpreadPct,
            fillLevels: buyFillLevels,
            fillCount: nextFillCount,
          });

          const historyId = nextFillCount > 1 ? `${order.id}_f${nextFillCount}` : order.id;
          executedHistoryOrders.push({
            id: historyId,
            botId: bot.id,
            symbol: bot.pair,
            side: 'BUY',
            type: order.type,
            price: execBuyPrice,
            amount: fillQtyThisStep,
            total: roundDec(buyPrincipal, 2),
            fee: buyFee,
            status: nextGridBuyStatus,
            timestamp: nowIso,
            entryTimestamp: nowIso,
            isDemo: isPaperMode,
            mode: tradingMode,
            outcome: 'ENTRY',
            reason: `${buyReason} (Fee: $${buyFee.toFixed(4)})`,
            requestedQuantity: totalOrderQty,
            filledQuantity: nextCumFilledQty,
            remainingQuantity: nextRemQty,
            requestedPrice: order.requestedPrice ?? order.price,
            averageFillPrice: execBuyPrice,
            slippage: buySlippage,
            slippagePercent: buySlippagePct,
            slippageCostUsdt: buySlippageCost,
            spreadAtExecution: buySpread,
            spreadPercentAtExecution: buySpreadPct,
            fillLevels: buyFillLevels,
            executionSequence: nextFillCount,
            ...(chartSummaryText ? { analysisSummary: chartSummaryText } : {}),
          });

          newLogs.push({
            id: createUniqueId('l_gbuy'),
            timestamp: nowIso,
            level: 'SUCCESS',
            message: `🟢 [${isPartialBuy ? 'PARTIAL BUY' : 'FILLED BUY'}] Limit Buy ${fillQtyThisStep} ${baseAsset} @ $${execBuyPrice} USDT (Fee: $${buyFee.toFixed(4)})`,
          });

          // Valid lower Grid BUY orders remain OPEN with cash reservations intact (maxOpenPositions = 1 prevents simultaneous fills)

          // Place 1 rebalancing Take-Profit SELL backed by and reserving the newly filled asset qty.
          // Only apply 0.55% scalp cap in Spot-Hold mode (SL <= 0); when SL > 0, preserve configured TP target so wins outpace SL.
          const isSpotHoldGrid = (bot.config.stopLossPercent ?? 0) <= 0;
          const configuredTpRatio = (bot.config.takeProfitPercent || (isSpotHoldGrid ? 1.2 : 2.5)) / 100;
          const useScalpStepCap = isSpotHoldGrid && ((bot.config.gridCount || 4) >= 8 || configuredTpRatio > 0.025);
          const tpRatio = Math.max(
            0.0035,
            useScalpStepCap ? Math.min(configuredTpRatio, 0.0055) : Math.min(configuredTpRatio, 0.08)
          );
          const postBuyAvgBasis =
            workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
          const tpReferencePrice = Math.max(execBuyPrice, postBuyAvgBasis > 0 ? postBuyAvgBasis : 0);
          const takeProfitPrice = roundPrice(tpReferencePrice * (1 + tpRatio), execBuyPrice);
          const tpOrderId = createUniqueId(`ord_${bot.id}_tp_sell`);
          let reservedSellOk = false;

          if (workingWallet) {
            const wResSell = reserveSellOrderAsset(workingWallet, {
              orderId: tpOrderId,
              botId: bot.id,
              symbol: bot.pair,
              quantity: fillQtyThisStep,
              now: nowDate,
            });
            if (wResSell.ok) {
              workingWallet = wResSell.wallet;
              workingHoldings = cloneHoldings(workingWallet.holdings);
              reservedSellOk = true;
            }
          } else {
            const reserveAttempt = reserveSpotAssetForSell(workingHoldings, baseAsset, fillQtyThisStep);
            if (reserveAttempt.ok) {
              workingHoldings = reserveAttempt.holdings;
              reservedSellOk = true;
            }
          }

          if (reservedSellOk) {
            updatedGridOrders.push({
              id: tpOrderId,
              side: 'SELL',
              type: 'TAKE_PROFIT',
              price: takeProfitPrice,
              amount: fillQtyThisStep,
              total: roundDec(mulDec(takeProfitPrice, fillQtyThisStep, 8), 2),
              status: 'OPEN',
              createdAt: nowIso,
              requestedQuantity: fillQtyThisStep,
              filledQuantity: 0,
              remainingQuantity: fillQtyThisStep,
              requestedPrice: takeProfitPrice,
            });
          }
          continue;
        }

        // 2. GRID SELL VALIDATION & EXECUTION
        if (isSellTriggered && remainingOrderQty > SPOT_EPSILON) {
          // A SELL must never execute without owned Spot holdings & valid entry/position
          const currentReserved = getReservedAssetQty(workingHoldings, baseAsset);
          const reservedForOrder = Math.min(currentReserved, remainingOrderQty);
          const sellValidation = validateSpotSellOrder({
            holdings: workingHoldings,
            baseAsset,
            sellQty: remainingOrderQty,
            alreadyReservedForOrder: reservedForOrder,
          });

          if (!sellValidation.valid || (!nextOpenPosition && !hasExplicitHoldings)) {
            const rejReason =
              sellValidation.reason ||
              `Rejected ${baseAsset} Grid SELL: no active position or Spot holdings available.`;
            releaseOrderReservation(order, rejReason);
            updatedGridOrders.push({
              ...order,
              status: 'CANCELED',
              outcome: 'CANCELED',
              reason: rejReason,
            });
            const rejRecord: Order = {
              id: order.id,
              botId: bot.id,
              symbol: bot.pair,
              side: 'SELL',
              type: order.type,
              price: order.price,
              amount: order.amount,
              total: order.total,
              fee: 0,
              status: 'CANCELED',
              timestamp: nowIso,
              isDemo: isPaperMode,
              mode: tradingMode,
              outcome: 'CANCELED',
              reason: rejReason,
            };
            rejectedOrders.push(rejRecord);
            canceledHistoryOrders.push(rejRecord);
            newLogs.push({
              id: createUniqueId('l_srej'),
              timestamp: nowIso,
              level: 'WARN',
              message: `⚠️ [REJECTED SELL] ${rejReason}`,
            });
            continue;
          }

          const execPrice = order.price;
          const walletAvgBasis =
            workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
          const sellBasisRef = Math.max(
            nextOpenPosition?.entryPrice ?? 0,
            walletAvgBasis > 0 ? walletAvgBasis : 0
          );

          // Spot Hold / Take-Profit Profit-Floor Guard: never fill a Grid LIMIT/TP SELL below cost basis + fee cushion!
          if (
            order.type !== 'STOP_LOSS' &&
            sellBasisRef > 0 &&
            execPrice < sellBasisRef * 1.0025 &&
            ((bot.config.stopLossPercent ?? 0) === 0 || order.type === 'TAKE_PROFIT')
          ) {
            const safeFloorPrice = roundPrice(Math.max(order.price, sellBasisRef * 1.0038), currentPrice);
            updatedGridOrders.push({
              ...order,
              price: safeFloorPrice,
              total: roundDec(mulDec(safeFloorPrice, remainingOrderQty, 8), 2),
              requestedPrice: safeFloorPrice,
            });
            continue;
          }

          const priorBotBuy = (context?.existingOrders || []).find(
            (o) =>
              o.botId === bot.id &&
              o.side === 'BUY' &&
              (o.status === 'FILLED' || o.status === 'PARTIALLY_FILLED')
          );
          const syntheticOpenedAt =
            toUtcIso(priorBotBuy?.entryTimestamp || priorBotBuy?.timestamp) ||
            toUtcIso(order.createdAt) ||
            nowIso;

          const syntheticPos: SpotPosition = nextOpenPosition || {
            id: `pos_${order.id}`,
            botId: bot.id,
            symbol: bot.pair,
            baseAsset,
            quoteAsset,
            quantity: remainingOrderQty,
            entryPrice: workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? order.price,
            entryTotal: mulDec(workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? order.price, remainingOrderQty, 8),
            entryFee: mulDec(mulDec(workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? order.price, remainingOrderQty, 8), FEE_RATE, 8),
            openedAt: syntheticOpenedAt,
            entryOrderId: order.id,
            mode: tradingMode,
          };

          const nextFillCount = (order.fillCount ?? 0) + 1;
          const sellIdemKey = nextFillCount > 1 ? `sell_fill:${order.id}:${nextFillCount}` : undefined;
          const sellResult = executeCloseSell({
            pos: syntheticPos,
            orderId: nextFillCount > 1 ? `${order.id}_f${nextFillCount}` : order.id,
            orderType: order.type,
            execPrice,
            qty: remainingOrderQty,
            fromReserved: reservedForOrder > 0,
            reasonPrefix: `Grid Sell filled @ $${execPrice}`,
            isLimitBookSell: true,
            idempotencyKey: sellIdemKey,
          });

          if (!sellResult.ok || !sellResult.order) {
            if (activeOrderBook && sellResult.reason?.toLowerCase().includes('liquidity')) {
              // Keep limit SELL open on insufficient BID depth instead of canceling prematurely
              updatedGridOrders.push(order);
              continue;
            }
            const rejReason = sellResult.reason || `Insufficient ${baseAsset} Spot holdings.`;
            releaseOrderReservation(order, rejReason);
            updatedGridOrders.push({ ...order, status: 'CANCELED', outcome: 'CANCELED', reason: rejReason });
            const rejRecord: Order = {
              id: order.id,
              botId: bot.id,
              symbol: bot.pair,
              side: 'SELL',
              type: order.type,
              price: order.price,
              amount: order.amount,
              total: order.total,
              fee: 0,
              status: 'CANCELED',
              timestamp: nowIso,
              isDemo: isPaperMode,
              mode: tradingMode,
              outcome: 'CANCELED',
              reason: rejReason,
            };
            rejectedOrders.push(rejRecord);
            canceledHistoryOrders.push(rejRecord);
            continue;
          }

          const filledSellOrder = sellResult.order;
          const soldQtyThisStep = sellResult.soldQty;
          const nextRemSellQty = sellResult.remainingQty;
          const isPartialSell = nextRemSellQty > SPOT_EPSILON;
          const nextSellStatus: OrderStatus = isPartialSell ? 'PARTIALLY_FILLED' : 'FILLED';
          const realizedPnl = sellResult.realizedPnl;
          const sellOutcome: TradeOutcome = realizedPnl > 0 ? 'WIN' : 'LOSS';

          pnlDelta = addDec(pnlDelta, realizedPnl, 8);
          if (realizedPnl > 0) winDelta += 1;
          else lossDelta += 1;
          recordBotLossAndCheckLimit(realizedPnl);

          // Update or close position cleanly using actual sold quantity
          if (nextOpenPosition) {
            const remainingPosQty = roundQty(Math.max(0, subDec(nextOpenPosition.quantity, soldQtyThisStep, 8)));
            if (remainingPosQty <= SPOT_EPSILON) {
              nextOpenPosition = null;
              nextLastEntryPrice = undefined;
              nextHighWatermark = undefined;
              nextActiveTrailingStop = undefined;
              closedPositionThisTick = true;
            } else {
              const soldRatio = divDec(soldQtyThisStep, Math.max(nextOpenPosition.quantity, SPOT_EPSILON), 8);
              const feeUsed = mulDec(nextOpenPosition.entryFee, Math.min(1, soldRatio), 8);
              nextOpenPosition = {
                ...nextOpenPosition,
                quantity: remainingPosQty,
                entryTotal: mulDec(nextOpenPosition.entryPrice, remainingPosQty, 8),
                entryFee: Math.max(0, subDec(nextOpenPosition.entryFee, feeUsed, 8)),
              };
            }
          }
          nextLastExecutionTimestamp = nowMs;
          nextBearishConfirmCount = 0;

          const nextCumSellFilled = addDec(priorFilledQty, soldQtyThisStep, 8);
          updatedGridOrders.push({
            ...order,
            status: nextSellStatus,
            outcome: sellOutcome,
            pnl: addDec(order.pnl ?? 0, realizedPnl, 8),
            reason: filledSellOrder.reason,
            requestedQuantity: totalOrderQty,
            filledQuantity: nextCumSellFilled,
            remainingQuantity: nextRemSellQty,
            requestedPrice: order.requestedPrice ?? order.price,
            averageFillPrice: filledSellOrder.averageFillPrice ?? filledSellOrder.price,
            slippage: filledSellOrder.slippage,
            slippagePercent: filledSellOrder.slippagePercent,
            slippageCostUsdt: addDec(order.slippageCostUsdt ?? 0, filledSellOrder.slippageCostUsdt ?? 0, 8),
            spreadAtExecution: filledSellOrder.spreadAtExecution,
            spreadPercentAtExecution: filledSellOrder.spreadPercentAtExecution,
            fillLevels: filledSellOrder.fillLevels,
            fillCount: nextFillCount,
          });

          executedHistoryOrders.push({
            ...filledSellOrder,
            requestedQuantity: totalOrderQty,
            filledQuantity: nextCumSellFilled,
            remainingQuantity: nextRemSellQty,
            executionSequence: nextFillCount,
          });

          newLogs.push({
            id: createUniqueId('l_gsell'),
            timestamp: nowIso,
            level: realizedPnl > 0 ? 'SUCCESS' : 'WARN',
            message: `🟢 [${isPartialSell ? 'PARTIAL SELL' : 'FILLED SELL'}] Spot Sell ${soldQtyThisStep} ${baseAsset} @ $${filledSellOrder.price} · Net PnL: ${realizedPnl >= 0 ? '+' : '-'}$${Math.abs(realizedPnl).toFixed(2)} USDT`,
          });

          // Only queue next grid rebuy if position is fully closed, no valid lower BUY already sits close enough, AND wallet allows cash reservation
          if (nextOpenPosition === null && !isPartialSell && !isSyntheticTicker) {
            const existingOpenBuys = [
              ...updatedGridOrders,
              ...currentGridOrders.slice(i + 1),
            ].filter((o) => (o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED') && o.side === 'BUY');
            const hasNearbyOrPreservedBuy = existingOpenBuys.some(
              (o) => Math.abs(o.price - currentPrice) / Math.max(currentPrice, 0.000001) <= 0.04
            );
            const upperCap = nextConfig.upperPrice ?? Infinity;
            if (!hasNearbyOrPreservedBuy && currentPrice <= upperCap) {
              const rebuyPrice = roundPrice(currentPrice * 0.9985, currentPrice);
              const rebuyId = createUniqueId(`ord_${bot.id}_re_buy`);
              const rebuyPrincipal = mulDec(rebuyPrice, order.amount, 8);
              let canPlaceRebuy = true;
              if (workingWallet) {
                const rBuy = reserveBuyOrderCash(workingWallet, {
                  orderId: rebuyId,
                  botId: bot.id,
                  symbol: bot.pair,
                  principal: rebuyPrincipal,
                  bot: { ...bot, openPosition: null },
                  now: nowDate,
                });
                canPlaceRebuy = rBuy.ok;
                if (rBuy.ok) workingWallet = rBuy.wallet;
              }
              if (canPlaceRebuy) {
                updatedGridOrders.push({
                  id: rebuyId,
                  side: 'BUY',
                  type: 'LIMIT',
                  price: rebuyPrice,
                  amount: order.amount,
                  total: roundDec(rebuyPrincipal, 2),
                  status: 'OPEN',
                  createdAt: nowIso,
                  requestedQuantity: order.amount,
                  filledQuantity: 0,
                  remainingQuantity: order.amount,
                  requestedPrice: rebuyPrice,
                });
              }
            }
          }
          continue;
        }

        // 3. OUT-OF-RANGE CANCELLATION
        // Preserve valid lower Grid BUY levels inside grid band or within 5% drift; do not chase pumps upward!
        const priceDeviationPct = Math.abs(currentPrice - order.price) / Math.max(currentPrice, 0.000001);
        const isProtectedSpotTpSell =
          order.side === 'SELL' &&
          nextOpenPosition !== null &&
          (order.type === 'TAKE_PROFIT' ||
            (bot.config.stopLossPercent ?? 0) === 0 ||
            order.price >= nextOpenPosition.entryPrice);
        const isWithinConfiguredBuyBand =
          order.side === 'BUY' &&
          typeof nextConfig.lowerPrice === 'number' &&
          order.price >= nextConfig.lowerPrice * 0.995 &&
          order.price <= currentPrice;
        const maxDriftPct = order.side === 'BUY' ? 0.05 : 0.035;
        const isOutOfRange =
          !isProtectedSpotTpSell &&
          !isWithinConfiguredBuyBand &&
          priceDeviationPct > maxDriftPct;
        if (isOutOfRange) {
          const canceledReason = `Price drifted ${(priceDeviationPct * 100).toFixed(1)}% away to $${currentPrice.toFixed(getPriceDecimals(currentPrice))} (Auto-Canceled)`;
          releaseOrderReservation(order, canceledReason);
          updatedGridOrders.push({
            ...order,
            status: 'CANCELED',
            outcome: 'CANCELED',
            reason: canceledReason,
          });
          canceledHistoryOrders.push({
            id: order.id,
            botId: bot.id,
            symbol: bot.pair,
            side: order.side,
            type: order.type,
            price: order.price,
            amount: order.amount,
            total: order.total,
            fee: 0,
            status: 'CANCELED',
            timestamp: nowIso,
            isDemo: isPaperMode,
            mode: tradingMode,
            outcome: 'CANCELED',
            reason: canceledReason,
          });
          newLogs.push({
            id: createUniqueId('l_can'),
            timestamp: nowIso,
            level: 'WARN',
            message: `⚪ [ORDER CANCELED] Canceled ${order.side} Limit #${order.id.slice(-4)}: Market moved to $${currentPrice}.`,
          });

          const isOverboughtForGridBuy =
            Boolean(chartAnalysis) &&
            (chartAnalysis!.indicators.rsi14 >= 64 || chartAnalysis!.indicators.bollingerPercentB >= 0.88);
          const alreadyHasLowerOpenBuy =
            updatedGridOrders.some((o) => (o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED') && o.side === 'BUY') ||
            currentGridOrders.slice(i + 1).some((o) => (o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED') && o.side === 'BUY');
          const upperBoundCheck = typeof nextConfig.upperPrice === 'number' ? currentPrice <= nextConfig.upperPrice : true;

          // Only place replacement BUY if ALL lower BUY orders are gone, no position is open, not overbought, and inside band (prevents top-chasing)
          if (
            order.side === 'BUY' &&
            !nextOpenPosition &&
            !openedPositionThisTick &&
            !isOverboughtForGridBuy &&
            !alreadyHasLowerOpenBuy &&
            upperBoundCheck &&
            !isSyntheticTicker
          ) {
            const newCloserPrice = roundPrice(currentPrice * 0.9985, currentPrice);
            const replId = createUniqueId(`ord_${bot.id}_rebalanced`);
            const replPrincipal = mulDec(newCloserPrice, order.amount, 8);
            let canReplBuy = true;
            if (workingWallet) {
              const rBuy = reserveBuyOrderCash(workingWallet, {
                orderId: replId,
                botId: bot.id,
                symbol: bot.pair,
                principal: replPrincipal,
                bot: { ...bot, openPosition: nextOpenPosition },
                now: nowDate,
              });
              canReplBuy = rBuy.ok;
              if (rBuy.ok) workingWallet = rBuy.wallet;
            }
            if (canReplBuy) {
              updatedGridOrders.push({
                id: replId,
                side: 'BUY',
                type: 'LIMIT',
                price: newCloserPrice,
                amount: order.amount,
                total: roundDec(replPrincipal, 2),
                status: 'OPEN',
                createdAt: nowIso,
              });
            }
          } else if (order.side === 'SELL' && validateSpotSellOrder({ holdings: workingHoldings, baseAsset, sellQty: order.amount }).valid) {
            const heldAvgCost =
              workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
            const sellCostFloor = Math.max(
              nextOpenPosition?.entryPrice ?? 0,
              heldAvgCost > 0 ? heldAvgCost : 0
            );
            const safeMinSell = Math.max(
              currentPrice * 1.0035,
              sellCostFloor > 0 ? sellCostFloor * 1.0035 : 0
            );
            const newCloserPrice = roundPrice(safeMinSell, currentPrice);
            const replSellId = createUniqueId(`ord_${bot.id}_rebalanced`);
            let reservedOk = false;
            if (workingWallet) {
              const rSell = reserveSellOrderAsset(workingWallet, {
                orderId: replSellId,
                botId: bot.id,
                symbol: bot.pair,
                quantity: order.amount,
                now: nowDate,
              });
              if (rSell.ok) {
                workingWallet = rSell.wallet;
                workingHoldings = cloneHoldings(workingWallet.holdings);
                reservedOk = true;
              }
            } else {
              const res = reserveSpotAssetForSell(workingHoldings, baseAsset, order.amount);
              if (res.ok) {
                workingHoldings = res.holdings;
                reservedOk = true;
              }
            }
            if (reservedOk) {
              updatedGridOrders.push({
                id: replSellId,
                side: 'SELL',
                type: 'LIMIT',
                price: newCloserPrice,
                amount: order.amount,
                total: roundDec(mulDec(newCloserPrice, order.amount, 8), 2),
                status: 'OPEN',
                createdAt: nowIso,
              });
            }
          }
          continue;
        }

        // Order remains OPEN (Never evaluate BUY LIMIT Stop Loss).
        // Only tighten wide Grid TP down to +0.55% in Spot-Hold mode (SL <= 0); if SL > 0, keep full R:R Take-Profit target!
        const isSpotHoldGridOrder = (bot.config.stopLossPercent ?? 0) <= 0;
        const shouldTightenWideGridTp =
          isSpotHoldGridOrder &&
          order.side === 'SELL' &&
          order.type === 'TAKE_PROFIT' &&
          nextOpenPosition !== null &&
          ((bot.config.gridCount || 4) >= 8 || ((bot.config.takeProfitPercent || 1.2) / 100) > 0.025) &&
          order.price > nextOpenPosition.entryPrice * 1.012;
        if (shouldTightenWideGridTp && nextOpenPosition) {
          const tightenedPrice = roundPrice(
            Math.max(nextOpenPosition.entryPrice * 1.0055, currentPrice * 1.003),
            currentPrice
          );
          if (tightenedPrice < order.price) {
            updatedGridOrders.push({
              ...order,
              price: tightenedPrice,
              total: roundDec(mulDec(tightenedPrice, order.amount, 8), 2),
            });
            continue;
          }
        }
        updatedGridOrders.push(order);
      }

      // GRID Re-anchoring: preserve valid lower levels without chasing rallies; only add when ALL open BUYs are far stale (>1.2%) & budget permits
      const isOverboughtReanchor =
        Boolean(chartAnalysis) &&
        (chartAnalysis!.indicators.rsi14 >= 64 || chartAnalysis!.indicators.bollingerPercentB >= 0.88);
      const upperGridCap = nextConfig.upperPrice ?? Infinity;
      if (
        !nextOpenPosition &&
        !closedPositionThisTick &&
        executedHistoryOrders.length === 0 &&
        canceledHistoryOrders.length === 0 &&
        !isOverboughtReanchor &&
        !isSyntheticTicker &&
        currentPrice <= upperGridCap
      ) {
        const openBuyOrders = updatedGridOrders.filter((o) => o.status === 'OPEN' && o.side === 'BUY');
        const gridCount = Math.max(2, bot.config.gridCount || 4);
        const maxOpenBuySlots = Math.max(1, Math.floor(gridCount / 2) + 1);
        const minDistPct = openBuyOrders.length > 0
          ? Math.min(...openBuyOrders.map((o) => Math.abs(o.price - currentPrice) / Math.max(currentPrice, 0.000001)))
          : 1;
        const alreadyHasValidLowerBuyInBand =
          typeof nextConfig.lowerPrice === 'number' &&
          openBuyOrders.some((o) => o.price >= nextConfig.lowerPrice! && o.price < currentPrice);

        if (
          minDistPct > 0.012 &&
          !alreadyHasValidLowerBuyInBand &&
          openBuyOrders.length < maxOpenBuySlots
        ) {
          const investment = bot.config.investmentAmount || 5000;
          const orderAmount = Number(
            ((investment / (gridCount * 2)) / Math.max(currentPrice, 0.000001)).toFixed(getAmountDecimals(currentPrice))
          );
          const buyPrice = roundPrice(currentPrice * 0.9985, currentPrice);
          const syncBuyId = createUniqueId(`ord_${bot.id}_scalp_buy`);
          const syncPrincipal = mulDec(buyPrice, orderAmount, 8);
          let canSyncBuy = orderAmount > 0;

          if (canSyncBuy && workingWallet) {
            const rBuy = reserveBuyOrderCash(workingWallet, {
              orderId: syncBuyId,
              botId: bot.id,
              symbol: bot.pair,
              principal: syncPrincipal,
              bot: { ...bot, openPosition: nextOpenPosition },
              now: nowDate,
            });
            canSyncBuy = rBuy.ok;
            if (rBuy.ok) workingWallet = rBuy.wallet;
          }

          if (canSyncBuy) {
            updatedGridOrders.push({
              id: syncBuyId,
              side: 'BUY',
              type: 'LIMIT',
              price: buyPrice,
              amount: orderAmount,
              total: roundDec(syncPrincipal, 2),
              status: 'OPEN',
              createdAt: nowIso,
            });
            newLogs.push({
              id: createUniqueId('l_sync'),
              timestamp: nowIso,
              level: 'INFO',
              message: `🎯 [GRID SYNC] Anchored stale BUY level @ $${buyPrice} around $${currentPrice}`,
            });
          }
        }
      }

      // GRID Trailing Up-Grid (applies ONLY to GRID bots)
      if (bot.config.trailingUpGridEnabled) {
        const currentLower = nextConfig.lowerPrice ?? roundPrice(currentPrice * 0.94, currentPrice);
        const currentUpper = nextConfig.upperPrice ?? roundPrice(currentPrice * 1.06, currentPrice);

        if (currentPrice > currentUpper) {
          const bandWidth = Math.max(currentUpper - currentLower, currentPrice * 0.04);
          const shift = Math.max(currentPrice - currentUpper + bandWidth * 0.2, bandWidth * 0.25);
          const newLower = roundPrice(currentLower + shift, currentPrice);
          const newUpper = roundPrice(currentUpper + shift, currentPrice);
          nextConfig = { ...nextConfig, lowerPrice: newLower, upperPrice: newUpper };

          for (let i = 0; i < updatedGridOrders.length; i++) {
            const ord = updatedGridOrders[i];
            if (ord.status === 'OPEN' && ord.side === 'BUY' && ord.price < newLower) {
              const shiftReason = `Trailing Up-Grid shifted floor to $${newLower} (Zero-loss rebalance)`;
              releaseOrderReservation(ord, shiftReason);
              updatedGridOrders[i] = { ...ord, status: 'CANCELED', outcome: 'CANCELED', reason: shiftReason };
              canceledHistoryOrders.push({
                id: ord.id,
                botId: bot.id,
                symbol: bot.pair,
                side: ord.side,
                type: ord.type,
                price: ord.price,
                amount: ord.amount,
                total: ord.total,
                fee: 0,
                status: 'CANCELED',
                timestamp: nowIso,
                isDemo: isPaperMode,
                mode: tradingMode,
                outcome: 'CANCELED',
                reason: shiftReason,
              });
            }
          }

          if (!nextOpenPosition) {
            const investment = nextConfig.investmentAmount || 5000;
            const gridCount = Math.max(2, nextConfig.gridCount || 4);
            const orderAmount = Number(
              ((investment / (gridCount * 2)) / Math.max(currentPrice, 0.000001)).toFixed(getAmountDecimals(currentPrice))
            );
            const trailBuyPrice = roundPrice(currentPrice * 0.996, currentPrice);
            const tBuyId = createUniqueId(`ord_${bot.id}_tgrid_buy`);
            const tPrincipal = mulDec(trailBuyPrice, orderAmount, 8);
            let canPlaceTBuy = orderAmount > 0;
            if (canPlaceTBuy && workingWallet) {
              const rBuy = reserveBuyOrderCash(workingWallet, {
                orderId: tBuyId,
                botId: bot.id,
                symbol: bot.pair,
                principal: tPrincipal,
                bot: { ...bot, openPosition: nextOpenPosition },
                now: nowDate,
              });
              canPlaceTBuy = rBuy.ok;
              if (rBuy.ok) workingWallet = rBuy.wallet;
            }
            if (canPlaceTBuy) {
              updatedGridOrders.push({
                id: tBuyId,
                side: 'BUY',
                type: 'LIMIT',
                price: trailBuyPrice,
                amount: orderAmount,
                total: roundDec(tPrincipal, 2),
                status: 'OPEN',
                createdAt: nowIso,
              });
            }
          }

          newLogs.push({
            id: createUniqueId('l_tgrid'),
            timestamp: nowIso,
            level: 'SUCCESS',
            message: `📈 [TRAILING UP-GRID] Breakout $${currentPrice} > $${currentUpper} · Shifted band to $${newLower}–$${newUpper}`,
          });
        }
      }
    } else {
      // =======================================================================
      // NON-GRID STRATEGIES: DCA | RSI_MOMENTUM | MACD_CROSS | AI_ADAPTIVE | REAL_SMART_CONFLUENCE
      // Uses real Binance OHLCV candlestick indicators (RSI14, EMA9/21/50, MACD, Bollinger, Patterns)
      // when chartAnalysis is provided; falls back seamlessly to tick sparkline when absent.
      // Strictly NO grid order creation! Single-position lifecycle only.
      // =======================================================================
      const hasTickSparkline = Boolean(ticker.sparkline && ticker.sparkline.length >= 4);
      if (
        !closedPositionThisTick &&
        !isDuplicateTick &&
        (hasTickSparkline || Boolean(chartAnalysis))
      ) {
        const recentWindow = hasTickSparkline ? ticker.sparkline.slice(-6) : [currentPrice];
        const avgWindow = recentWindow.reduce((sum, p) => sum + p, 0) / recentWindow.length;
        const deviationPct = (currentPrice - avgWindow) / Math.max(avgWindow, 0.000001);
        const rsi = chartAnalysis
          ? chartAnalysis.indicators.rsi14
          : calculateSimpleRsi(ticker.sparkline.slice(-10));
        const investment = bot.config.investmentAmount || 5000;
        const tradeUsd = Math.min(investment, Math.min(investment * 0.25, 1250));
        const tradeAmt = Number(
          (tradeUsd / Math.max(currentPrice, 0.000001)).toFixed(getAmountDecimals(currentPrice))
        );
        const tradeTotal = mulDec(tradeAmt, currentPrice, 8);

        let signalSide: 'BUY' | 'SELL' | null = null;
        let signalReason = '';

        // Fee & slippage-aware minimum profitable exit calculation
        const walletAvgBasis =
          workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
        const effectiveSignalBasis = nextOpenPosition
          ? Math.max(nextOpenPosition.entryPrice, walletAvgBasis > 0 ? walletAvgBasis : 0)
          : 0;
        const exitThresholdCalc = nextOpenPosition
          ? calculateFeeAwareTrailingThreshold({
              entryPrice: effectiveSignalBasis,
              referencePrice: currentPrice,
              entryFeePaid: nextOpenPosition.entryFee,
              entryNotional: nextOpenPosition.entryTotal,
              estimatedSlippagePercent: bot.config.estimatedSlippagePercent,
              profitBufferPercent: bot.config.trailingProfitBufferPercent,
            })
          : null;
        const exitNetPnlEstimate = nextOpenPosition
          ? estimateSpotNetExitPnl({
              entryPrice: effectiveSignalBasis,
              exitPrice: currentPrice,
              quantity: nextOpenPosition.quantity,
              entryFee: nextOpenPosition.entryFee,
              estimatedSlippagePercent: bot.config.estimatedSlippagePercent,
            })
          : null;
        const hasPositiveNetExit =
          Boolean(exitNetPnlEstimate) &&
          exitNetPnlEstimate!.estimatedNetPnl > 0 &&
          Boolean(exitThresholdCalc) &&
          currentPrice >= exitThresholdCalc!.feeBreakEvenPrice;

        const minProfitableExitPrice = nextOpenPosition
          ? Math.max(effectiveSignalBasis * 1.0028, exitThresholdCalc?.minProfitLockFloor ?? 0)
          : 0;
        const configuredSlRatio = Math.max(0, (bot.config.stopLossPercent ?? 0) / 100);
        const minRewardExitPrice =
          nextOpenPosition && configuredSlRatio > 0 && bot.strategy !== 'SCALP'
            ? Math.max(minProfitableExitPrice, effectiveSignalBasis * (1 + Math.max(0.007, configuredSlRatio * 0.75)))
            : minProfitableExitPrice;
        const configuredTpRatio = (bot.config.takeProfitPercent ?? 0) / 100;
        const bearishMinProfitExitPrice =
          nextOpenPosition && configuredSlRatio > 0 && configuredTpRatio >= 0.02 && bot.strategy !== 'SCALP'
            ? Math.max(minProfitableExitPrice, effectiveSignalBasis * (1 + Math.max(0.006, configuredSlRatio * 0.45)))
            : minProfitableExitPrice;
        const letWinnersRun =
          Boolean(bot.config.trailingStopEnabled) &&
          configuredTpRatio >= 0.015 &&
          bot.strategy !== 'SCALP';
        const quickScalpTakeProfitPrice = nextOpenPosition
          ? effectiveSignalBasis *
            (1 + (letWinnersRun ? Math.max(0.012, configuredTpRatio * 0.85) : 0.0055))
          : 0;
        const lastTwo = recentWindow.slice(-2);
        const fastEma = (lastTwo[0] + lastTwo[lastTwo.length - 1]) / 2;
        const slowEma = avgWindow;
        const prevTickPrice = recentWindow.length >= 2 ? recentWindow[recentWindow.length - 2] : currentPrice;
        const hasSparklineMovement = recentWindow.some((p) => Math.abs(p - currentPrice) > 1e-9);
        const requiredBearishTicks = Math.max(1, bot.config.bearishConfirmationTicks ?? DEFAULT_BEARISH_CONFIRMATION_TICKS);
        const bearishExitMinScore = bot.config.bearishExitMinScore ?? DEFAULT_BEARISH_EXIT_MIN_SCORE;

        if (chartAnalysis) {
          const ind = chartAnalysis.indicators;
          const overallScore = chartAnalysis.overallScore;
          const emaBullish = ind.ema9 > ind.ema21;
          const emaBearish = ind.ema9 < ind.ema21;
          const bullishPattern = chartAnalysis.candlestickPatterns.find((p) => p.bias === 'BULLISH' && p.strength >= 2);
          const bearishPattern = chartAnalysis.candlestickPatterns.find((p) => p.bias === 'BEARISH' && p.strength >= 2);
          const structureZone = chartAnalysis.technicalStructure.priceZone;
          const tf = chartAnalysis.timeframe;
          const isFallingKnifeBreakdown = overallScore <= -18 && emaBearish && ind.macdHistogram < 0;
          const hasReversalTrigger =
            Boolean(bullishPattern) ||
            ind.macdCrossover === 'BULLISH_CROSS' ||
            ind.rsi14 <= 28;
          const hasSpotStopLoss = (bot.config.stopLossPercent ?? 0) > 0;
          const isMacroDowntrend = Boolean(ind.ema50 && ind.ema21 < ind.ema50 * 0.996);
          const macroTrendAllowsEntry =
            !hasSpotStopLoss ||
            !isMacroDowntrend ||
            (hasReversalTrigger && ind.rsi14 <= 32 && overallScore >= 10);
          const entryMomentumAllowed = (!isFallingKnifeBreakdown || hasReversalTrigger) && macroTrendAllowsEntry;

          if (bot.strategy === 'RSI_MOMENTUM') {
            const suppressRsiExit = typeof bot.config.rsiSellThreshold === 'number' && bot.config.rsiSellThreshold > 100;
            const effectiveRsiBuy = Math.max(44, Math.min(bot.config.rsiBuyThreshold ?? 45, 48));
            const effectiveRsiSell = Math.min(bot.config.rsiSellThreshold ?? 58, letWinnersRun ? 66 : 60);
            if (
              !nextOpenPosition &&
              !isSyntheticTicker &&
              macroTrendAllowsEntry &&
              (ind.rsi14 <= effectiveRsiBuy ||
                (ind.bollingerPercentB <= 0.28 && entryMomentumAllowed) ||
                (ind.score >= 18 && emaBullish && ind.rsi14 <= 64))
            ) {
              signalSide = 'BUY';
              signalReason = `[STRATEGY SIGNAL] ${tf} Chart RSI(14) ${ind.rsi14.toFixed(1)} · BB ${(ind.bollingerPercentB * 100).toFixed(0)}% · Score ${overallScore >= 0 ? '+' : ''}${overallScore} triggered BUY`;
            } else if (
              nextOpenPosition &&
              !suppressRsiExit &&
              hasPositiveNetExit &&
              currentPrice >= minRewardExitPrice &&
              (ind.rsi14 >= effectiveRsiSell ||
                ind.bollingerPercentB >= (letWinnersRun ? 0.92 : 0.85) ||
                currentPrice >= quickScalpTakeProfitPrice)
            ) {
              signalSide = 'SELL';
              signalReason = `[STRATEGY SIGNAL] ${tf} Chart RSI(14) ${ind.rsi14.toFixed(1)} net-profitable exit`;
            }
          } else if (bot.strategy === 'DCA') {
            const dipThreshold = -Math.max(0.0003, Math.min((bot.config.priceDeviation ?? 0.5) / 1000, 0.0008));
            if (
              !nextOpenPosition &&
              !isSyntheticTicker &&
              (ind.bollingerPercentB <= 0.35 ||
                ind.rsi14 <= 46 ||
                structureZone === 'NEAR_SUPPORT' ||
                structureZone === 'GOLDEN_POCKET_618' ||
                deviationPct <= dipThreshold)
            ) {
              signalSide = 'BUY';
              signalReason = `[STRATEGY SIGNAL] ${tf} Chart DCA Dip (${structureZone}, RSI(14) ${ind.rsi14.toFixed(1)}, BB ${(ind.bollingerPercentB * 100).toFixed(0)}%) BUY`;
            } else if (
              nextOpenPosition &&
              hasPositiveNetExit &&
              currentPrice >= minRewardExitPrice &&
              (ind.bollingerPercentB >= (letWinnersRun ? 0.85 : 0.72) ||
                ind.rsi14 >= (letWinnersRun ? 65 : 58) ||
                currentPrice >= quickScalpTakeProfitPrice)
            ) {
              signalSide = 'SELL';
              signalReason = `[STRATEGY SIGNAL] ${tf} Chart DCA Cycle exit (RSI(14) ${ind.rsi14.toFixed(1)}, BB ${(ind.bollingerPercentB * 100).toFixed(0)}%)`;
            }
          } else if (bot.strategy === 'MACD_CROSS' || bot.strategy === 'AI_ADAPTIVE') {
            const label = bot.strategy === 'AI_ADAPTIVE' ? 'AI Adaptive' : 'MACD Cross';
            if (
              !nextOpenPosition &&
              !isSyntheticTicker &&
              entryMomentumAllowed &&
              (ind.macdCrossover === 'BULLISH_CROSS' ||
                (ind.macdHistogram > 0 && emaBullish) ||
                (Boolean(bullishPattern) && ind.rsi14 <= 55) ||
                ind.score >= 22)
            ) {
              signalSide = 'BUY';
              signalReason = `[STRATEGY SIGNAL] ${tf} Chart ${label} (${ind.macdCrossover !== 'NONE' ? ind.macdCrossover : emaBullish ? 'EMA9>EMA21' : 'MACD+'}${bullishPattern ? ` · ${bullishPattern.name}` : ''}) BUY`;
            } else if (nextOpenPosition) {
              const strongBearishBar =
                (overallScore <= bearishExitMinScore && ind.macdHistogram < 0 && emaBearish) ||
                (ind.macdCrossover === 'BEARISH_CROSS' && emaBearish && ind.rsi14 < 50) ||
                (ind.score <= -25 && Boolean(bearishPattern) && emaBearish);
              nextBearishConfirmCount = strongBearishBar ? nextBearishConfirmCount + 1 : 0;
              const confirmedBearishExit = strongBearishBar && nextBearishConfirmCount >= requiredBearishTicks;
              const overboughtProfitExit =
                currentPrice >= minRewardExitPrice &&
                (currentPrice >= quickScalpTakeProfitPrice ||
                  ind.rsi14 >= (letWinnersRun ? 69 : 64));

              if (
                hasPositiveNetExit &&
                ((confirmedBearishExit && currentPrice >= bearishMinProfitExitPrice) || overboughtProfitExit)
              ) {
                signalSide = 'SELL';
                signalReason = `[STRATEGY SIGNAL] ${tf} Chart ${label} ${confirmedBearishExit ? `confirmed bearish exit (${nextBearishConfirmCount}/${requiredBearishTicks})` : 'profit target exit'} (Score ${overallScore}, RSI ${ind.rsi14.toFixed(1)})`;
              }
            }
          } else if (bot.strategy === 'REAL_SMART_CONFLUENCE') {
            const hasSpotSl = (bot.config.stopLossPercent ?? 0) > 0;
            const notOverboughtForSl = !hasSpotSl || (ind.rsi14 <= 68 && ind.bollingerPercentB <= 0.90);
            if (
              !nextOpenPosition &&
              !isSyntheticTicker &&
              entryMomentumAllowed &&
              ((overallScore >= 8 && notOverboughtForSl) ||
                (ind.score >= 15 && notOverboughtForSl) ||
                (ind.rsi14 <= 42 && (emaBullish || overallScore >= -5)) ||
                (emaBullish && ind.macdHistogram >= 0 && notOverboughtForSl) ||
                (ind.bollingerPercentB <= 0.28 && overallScore >= -8) ||
                Boolean(bullishPattern))
            ) {
              signalSide = 'BUY';
              signalReason = `[STRATEGY SIGNAL] ${tf} Candle Confluence (${chartAnalysis.verdict} ${overallScore >= 0 ? '+' : ''}${overallScore} · RSI ${ind.rsi14.toFixed(1)}${bullishPattern ? ` · ${bullishPattern.name}` : ''}) BUY`;
            } else if (nextOpenPosition) {
              const strongBearishBar =
                (overallScore <= bearishExitMinScore && ind.macdHistogram < 0 && emaBearish) ||
                (ind.macdCrossover === 'BEARISH_CROSS' && emaBearish && ind.rsi14 < 50) ||
                (ind.score <= -25 && Boolean(bearishPattern) && emaBearish);
              nextBearishConfirmCount = strongBearishBar ? nextBearishConfirmCount + 1 : 0;
              const confirmedBearishExit = strongBearishBar && nextBearishConfirmCount >= requiredBearishTicks;
              const overboughtProfitExit =
                currentPrice >= minRewardExitPrice &&
                (ind.rsi14 >= (letWinnersRun ? 68 : 62) ||
                  currentPrice >= quickScalpTakeProfitPrice);

              if (
                hasPositiveNetExit &&
                ((confirmedBearishExit && currentPrice >= bearishMinProfitExitPrice) || overboughtProfitExit)
              ) {
                signalSide = 'SELL';
                signalReason = `[STRATEGY SIGNAL] ${tf} Candle Confluence ${confirmedBearishExit ? `confirmed bearish exit (${nextBearishConfirmCount}/${requiredBearishTicks})` : 'profit exit'} (${chartAnalysis.verdict} ${overallScore >= 0 ? '+' : ''}${overallScore} · RSI ${ind.rsi14.toFixed(1)})`;
              }
            }
          } else if (bot.strategy === 'SCALP') {
            if (
              !nextOpenPosition &&
              !isSyntheticTicker &&
              entryMomentumAllowed &&
              ((ind.rsi14 <= 46 && overallScore >= -5) ||
                (ind.bollingerPercentB <= 0.30 && ind.rsi14 <= 52 && overallScore >= -8) ||
                (overallScore >= 12 && emaBullish && ind.rsi14 <= 56) ||
                (deviationPct <= -0.0005 && currentPrice >= prevTickPrice * 0.999 && overallScore >= -5))
            ) {
              signalSide = 'BUY';
              signalReason = `[STRATEGY SIGNAL] ${tf} High-Frequency Scalp Entry (RSI ${ind.rsi14.toFixed(1)}, BB ${(ind.bollingerPercentB * 100).toFixed(0)}%) BUY`;
            } else if (
              nextOpenPosition &&
              hasPositiveNetExit &&
              currentPrice >= minProfitableExitPrice &&
              (currentPrice >= quickScalpTakeProfitPrice || ind.rsi14 >= 60)
            ) {
              signalSide = 'SELL';
              signalReason = `[STRATEGY SIGNAL] ${tf} Scalp Net-Profit Exit (RSI ${ind.rsi14.toFixed(1)}, Est. Net +$${exitNetPnlEstimate!.estimatedNetPnl.toFixed(2)} after fees & slippage)`;
            }
          }
        } else if (hasSparklineMovement && !isSyntheticTicker) {
          // Fallback live-tick sparkline signal evaluation (only for non-synthetic ticks with genuine price delta)
          if (bot.strategy === 'RSI_MOMENTUM') {
            const suppressRsiExit = typeof bot.config.rsiSellThreshold === 'number' && bot.config.rsiSellThreshold > 100;
            const effectiveRsiBuy = Math.max(46, Math.min(bot.config.rsiBuyThreshold ?? 46, 48));
            const effectiveRsiSell = Math.min(bot.config.rsiSellThreshold ?? 56, 56);
            if (!nextOpenPosition && (rsi <= effectiveRsiBuy || deviationPct <= -0.0004)) {
              signalSide = 'BUY';
              signalReason = `[STRATEGY SIGNAL] RSI Momentum signal (RSI ${rsi}) triggered Market BUY`;
            } else if (
              nextOpenPosition &&
              !suppressRsiExit &&
              hasPositiveNetExit &&
              currentPrice >= minProfitableExitPrice &&
              (rsi >= effectiveRsiSell || deviationPct >= 0.0008 || currentPrice >= quickScalpTakeProfitPrice)
            ) {
              signalSide = 'SELL';
              signalReason = `[STRATEGY SIGNAL] RSI Momentum net-profitable exit (RSI ${rsi})`;
            }
          } else if (bot.strategy === 'DCA') {
            const dipThreshold = -Math.max(0.0003, Math.min((bot.config.priceDeviation ?? 0.5) / 1000, 0.0008));
            if (!nextOpenPosition && deviationPct <= dipThreshold) {
              signalSide = 'BUY';
              signalReason = `[STRATEGY SIGNAL] DCA entry dip (${(deviationPct * 100).toFixed(2)}% below avg) executed`;
            } else if (
              nextOpenPosition &&
              hasPositiveNetExit &&
              currentPrice >= minProfitableExitPrice &&
              (deviationPct >= 0.0004 || currentPrice >= quickScalpTakeProfitPrice)
            ) {
              signalSide = 'SELL';
              signalReason = `[STRATEGY SIGNAL] DCA Cycle net-profitable exit (+${(deviationPct * 100).toFixed(2)}% above avg)`;
            }
          } else if (bot.strategy === 'MACD_CROSS' || bot.strategy === 'AI_ADAPTIVE') {
            const label = bot.strategy === 'AI_ADAPTIVE' ? 'AI Adaptive' : 'MACD Cross';
            if (
              !nextOpenPosition &&
              ((fastEma > slowEma * 1.0005 && currentPrice >= prevTickPrice) ||
                (deviationPct <= -0.0006 && currentPrice >= prevTickPrice))
            ) {
              signalSide = 'BUY';
              signalReason = `[STRATEGY SIGNAL] ${label} bullish signal triggered Market BUY`;
            } else if (nextOpenPosition) {
              const strongSparkBearish = fastEma < slowEma * 0.9985 && currentPrice < prevTickPrice;
              nextBearishConfirmCount = strongSparkBearish ? nextBearishConfirmCount + 1 : 0;
              const confirmedBearish = strongSparkBearish && nextBearishConfirmCount >= requiredBearishTicks;
              if (hasPositiveNetExit && ((confirmedBearish && currentPrice >= bearishMinProfitExitPrice) || currentPrice >= quickScalpTakeProfitPrice)) {
                signalSide = 'SELL';
                signalReason = `[STRATEGY SIGNAL] ${label} ${confirmedBearish ? `confirmed bearish exit (${nextBearishConfirmCount}/${requiredBearishTicks})` : 'profit exit'} closed position`;
              }
            }
          } else if (bot.strategy === 'REAL_SMART_CONFLUENCE') {
            if (
              !nextOpenPosition &&
              rsi <= 62 &&
              (rsi <= 46 ||
                (fastEma > slowEma * 1.0005 && currentPrice >= prevTickPrice) ||
                deviationPct <= -0.0005)
            ) {
              signalSide = 'BUY';
              signalReason = `[STRATEGY SIGNAL] Smart Confluence (RSI ${rsi}, EMA trend) triggered Market BUY`;
            } else if (nextOpenPosition) {
              const strongSparkBearish = fastEma < slowEma * 0.9985 && currentPrice < prevTickPrice;
              nextBearishConfirmCount = strongSparkBearish ? nextBearishConfirmCount + 1 : 0;
              const confirmedBearish = strongSparkBearish && nextBearishConfirmCount >= requiredBearishTicks;
              if (
                hasPositiveNetExit &&
                ((confirmedBearish && currentPrice >= bearishMinProfitExitPrice) ||
                  (currentPrice >= minRewardExitPrice && (rsi >= 58 || currentPrice >= quickScalpTakeProfitPrice)))
              ) {
                signalSide = 'SELL';
                signalReason = `[STRATEGY SIGNAL] Smart Confluence ${confirmedBearish ? `confirmed bearish exit (${nextBearishConfirmCount}/${requiredBearishTicks})` : `profit exit (RSI ${rsi})`} closed position`;
              }
            }
          } else if (bot.strategy === 'SCALP') {
            if (
              !nextOpenPosition &&
              ((rsi <= 44 && currentPrice >= prevTickPrice) || deviationPct <= -0.0008)
            ) {
              signalSide = 'BUY';
              signalReason = `[STRATEGY SIGNAL] High-Frequency Scalp signal (RSI ${rsi}) triggered Market BUY`;
            } else if (
              nextOpenPosition &&
              hasPositiveNetExit &&
              currentPrice >= minProfitableExitPrice &&
              (currentPrice >= quickScalpTakeProfitPrice || rsi >= 58 || deviationPct >= 0.0006)
            ) {
              signalSide = 'SELL';
              signalReason = `[STRATEGY SIGNAL] Scalp Net-Profit Exit (RSI ${rsi}, Est. Net +$${exitNetPnlEstimate!.estimatedNetPnl.toFixed(2)} after fees & slippage)`;
            }
          }
        }

        if (signalSide === 'BUY') {
          const eventTsKey = tickerTs !== undefined ? `:${tickerTs}` : '';
          const signalKey = `${bot.strategy}:BUY:${tickSig}${eventTsKey}`;
          const alreadyProcessedSignal = processedKeySet.has(signalKey);
          const positionExists =
            nextOpenPosition !== null || hasOpenPositionForBot({ ...bot, openPosition: nextOpenPosition }, context);
          const cooldownMs = Math.max(0, bot.config.signalCooldownMs ?? DEFAULT_SIGNAL_COOLDOWN_MS);
          const inCooldown =
            typeof nextLastExecutionTimestamp === 'number' &&
            cooldownMs > 0 &&
            nowMs - nextLastExecutionTimestamp < cooldownMs;

          if (context?.blockNewEntries && !positionExists) {
            const alreadyLoggedPanic = (bot.logs[0]?.message || '').includes('[EMOTIONAL FILTER]');
            if (!alreadyLoggedPanic) {
              newLogs.push({
                id: createUniqueId('l_emo_blk'),
                timestamp: nowIso,
                level: 'WARN',
                message: `🧠 [EMOTIONAL FILTER] ${context.panicBlockReason || 'Market Panic Guard blocked new Spot BUY entry.'}`,
              });
            }
          } else if (inCooldown) {
            const waitSec = Math.ceil((cooldownMs - (nowMs - nextLastExecutionTimestamp!)) / 1000);
            newLogs.push({
              id: createUniqueId('l_cool'),
              timestamp: nowIso,
              level: 'INFO',
              message: `⏳ [SIGNAL COOLDOWN] Skipped BUY re-entry (${waitSec}s remaining) to avoid tick overtrading.`,
            });
          } else if (!alreadyProcessedSignal && !positionExists && tradeAmt > 0) {
            const orderId = createUniqueId(`ord_${bot.id}_sig_buy`);
            if (!existingOrderIds.has(orderId)) {
              let buyExecPrice = currentPrice;
              let buyExecQty = tradeAmt;
              let buyRemainingQty = 0;
              let buyRequestedPrice = currentPrice;
              let buySlippage = 0;
              let buySlippagePct = 0;
              let buySlippageCost = 0;
              let buySpread: number | undefined = undefined;
              let buySpreadPct: number | undefined = undefined;
              let buyFillLevels: OrderBookFillLevel[] | undefined = undefined;
              let canExecuteSignalBuy = true;

              if (activeOrderBook) {
                const sim = simulateOrderBookMatch({
                  side: 'BUY',
                  type: 'MARKET',
                  symbol: bot.pair,
                  quantityToFill: tradeAmt,
                  orderBook: activeOrderBook,
                  nowMs,
                  maxAgeMs: maxPriceAgeMs,
                });
                if (!sim.matched || sim.filledQuantity <= SPOT_EPSILON) {
                  canExecuteSignalBuy = false;
                  const rejReason = sim.rejectReason || sim.unfilledReason || 'Insufficient ASK liquidity on Spot order book.';
                  rejectedOrders.push({
                    id: orderId,
                    botId: bot.id,
                    symbol: bot.pair,
                    side: 'BUY',
                    type: 'MARKET',
                    price: currentPrice,
                    amount: tradeAmt,
                    total: roundDec(tradeTotal, 2),
                    fee: 0,
                    status: 'CANCELED',
                    timestamp: nowIso,
                    isDemo: isPaperMode,
                    mode: tradingMode,
                    outcome: 'CANCELED',
                    reason: rejReason,
                    requestedQuantity: tradeAmt,
                    filledQuantity: 0,
                    remainingQuantity: tradeAmt,
                  });
                  newLogs.push({
                    id: createUniqueId('l_sbrej'),
                    timestamp: nowIso,
                    level: 'WARN',
                    message: `⚠️ [REJECTED SIGNAL BUY] ${rejReason}`,
                  });
                } else {
                  buyExecPrice = sim.averageFillPrice;
                  buyExecQty = sim.filledQuantity;
                  buyRemainingQty = sim.remainingQuantity;
                  buyRequestedPrice = sim.requestedPrice;
                  buySlippage = sim.slippage;
                  buySlippagePct = sim.slippagePercent;
                  buySlippageCost = sim.slippageCostUsdt;
                  buySpread = sim.spread;
                  buySpreadPct = sim.spreadPercent;
                  buyFillLevels = sim.fillLevels;
                }
              }

              let buyPrincipal = mulDec(buyExecPrice, buyExecQty, 8);
              let buyFee = mulDec(buyPrincipal, FEE_RATE, 8);

              if (canExecuteSignalBuy && workingWallet) {
                const buyTx = executeSpotBuy(workingWallet, {
                  orderId,
                  botId: bot.id,
                  symbol: bot.pair,
                  price: buyExecPrice,
                  quantity: buyExecQty,
                  bot: { ...bot, openPosition: nextOpenPosition },
                  now: nowDate,
                });
                if (!buyTx.ok) {
                  canExecuteSignalBuy = false;
                  const rejReason = buyTx.reason || 'Insufficient funds for Signal BUY.';
                  rejectedOrders.push({
                    id: orderId,
                    botId: bot.id,
                    symbol: bot.pair,
                    side: 'BUY',
                    type: 'MARKET',
                    price: buyExecPrice,
                    amount: buyExecQty,
                    total: roundDec(buyPrincipal, 2),
                    fee: 0,
                    status: 'CANCELED',
                    timestamp: nowIso,
                    isDemo: isPaperMode,
                    mode: tradingMode,
                    outcome: 'CANCELED',
                    reason: rejReason,
                    requestedQuantity: tradeAmt,
                    filledQuantity: 0,
                    remainingQuantity: tradeAmt,
                    requestedPrice: buyRequestedPrice,
                  });
                  newLogs.push({
                    id: createUniqueId('l_sbrej'),
                    timestamp: nowIso,
                    level: 'WARN',
                    message: `⚠️ [REJECTED SIGNAL BUY] ${rejReason}`,
                  });
                } else {
                  workingWallet = buyTx.wallet;
                  workingHoldings = cloneHoldings(workingWallet.holdings);
                  buyPrincipal = buyTx.principal ?? buyPrincipal;
                  buyFee = buyTx.fee ?? buyFee;
                }
              } else if (canExecuteSignalBuy) {
                workingHoldings = applySpotBuyFillToHoldings(workingHoldings, baseAsset, buyExecQty, buyExecPrice, buyFee);
              }

              if (canExecuteSignalBuy) {
                nextOpenPosition = {
                  id: createUniqueId(`pos_${bot.id}`),
                  botId: bot.id,
                  symbol: bot.pair,
                  baseAsset,
                  quoteAsset,
                  quantity: buyExecQty,
                  entryPrice: buyExecPrice,
                  entryTotal: buyPrincipal,
                  entryFee: buyFee,
                  openedAt: nowIso,
                  entryOrderId: orderId,
                  mode: tradingMode,
                };
                nextLastEntryPrice = buyExecPrice;
                nextHighWatermark = Math.max(buyExecPrice, currentPrice);
                nextLastExecutionTimestamp = nowMs;
                nextBearishConfirmCount = 0;

                processedSignalKeys.push(signalKey);
                processedKeySet.add(signalKey);

                const sigBuyStatus: OrderStatus = buyRemainingQty > SPOT_EPSILON ? 'PARTIALLY_FILLED' : 'FILLED';
                const slippageSuffix = activeOrderBook
                  ? ` (VWAP $${buyExecPrice}, Slippage ${buySlippagePct.toFixed(3)}%)`
                  : '';

                executedHistoryOrders.push({
                  id: orderId,
                  botId: bot.id,
                  symbol: bot.pair,
                  side: 'BUY',
                  type: 'MARKET',
                  price: buyExecPrice,
                  amount: buyExecQty,
                  total: roundDec(buyPrincipal, 2),
                  fee: buyFee,
                  status: sigBuyStatus,
                  timestamp: nowIso,
                  entryTimestamp: nowIso,
                  isDemo: isPaperMode,
                  mode: tradingMode,
                  outcome: 'ENTRY',
                  reason: `${signalReason}${slippageSuffix}`,
                  requestedQuantity: tradeAmt,
                  filledQuantity: buyExecQty,
                  remainingQuantity: buyRemainingQty,
                  requestedPrice: buyRequestedPrice,
                  averageFillPrice: buyExecPrice,
                  slippage: buySlippage,
                  slippagePercent: buySlippagePct,
                  slippageCostUsdt: buySlippageCost,
                  spreadAtExecution: buySpread,
                  spreadPercentAtExecution: buySpreadPct,
                  fillLevels: buyFillLevels,
                  ...(chartSummaryText ? { analysisSummary: chartSummaryText } : {}),
                });

                newLogs.push({
                  id: createUniqueId('l_sbuy'),
                  timestamp: nowIso,
                  level: 'SUCCESS',
                  message: `🟢 [${chartAnalysis ? 'CHART SIGNAL BUY' : 'SIGNAL BUY'}] ${signalReason} · ${buyExecQty} ${baseAsset} @ $${buyExecPrice} ($${roundDec(buyPrincipal, 2)} USDT)`,
                });
              }
            }
          }
        } else if (signalSide === 'SELL') {
          if (nextOpenPosition && nextOpenPosition.quantity > SPOT_EPSILON) {
            const signalKey = `${bot.strategy}:SELL:${nextOpenPosition.id}:${tickSig}`;
            if (!processedKeySet.has(signalKey)) {
              const pos = nextOpenPosition;
              const sellValidation = validateSpotSellOrder({
                holdings: workingHoldings,
                baseAsset,
                sellQty: pos.quantity,
              });
              if (sellValidation.valid) {
                const sellOrderId = createUniqueId(`ord_${bot.id}_sig_sell`);
                const sellResult = executeCloseSell({
                  pos,
                  orderId: sellOrderId,
                  orderType: 'MARKET',
                  execPrice: currentPrice,
                  qty: pos.quantity,
                  fromReserved: false,
                  reasonPrefix: signalReason,
                });
                if (sellResult.ok && sellResult.order) {
                  const sellOrder = sellResult.order;
                  const realizedPnl = sellResult.realizedPnl;
                  const soldQty = sellResult.soldQty;
                  const remQty = sellResult.remainingQty;

                  pnlDelta = addDec(pnlDelta, realizedPnl, 8);
                  if (realizedPnl > 0) winDelta += 1;
                  else lossDelta += 1;
                  recordBotLossAndCheckLimit(realizedPnl);

                  processedSignalKeys.push(signalKey);
                  processedKeySet.add(signalKey);
                  executedHistoryOrders.push(sellOrder);

                  if (remQty <= SPOT_EPSILON) {
                    nextOpenPosition = null;
                    nextLastEntryPrice = undefined;
                    nextHighWatermark = undefined;
                    nextActiveTrailingStop = undefined;
                    closedPositionThisTick = true;
                  } else {
                    const soldRatio = divDec(soldQty, Math.max(pos.quantity, SPOT_EPSILON), 8);
                    const feeUsed = mulDec(pos.entryFee, Math.min(1, soldRatio), 8);
                    nextOpenPosition = {
                      ...pos,
                      quantity: remQty,
                      entryTotal: mulDec(pos.entryPrice, remQty, 8),
                      entryFee: Math.max(0, subDec(pos.entryFee, feeUsed, 8)),
                    };
                  }
                  nextLastExecutionTimestamp = nowMs;
                  nextBearishConfirmCount = 0;

                  newLogs.push({
                    id: createUniqueId('l_ssell'),
                    timestamp: nowIso,
                    level: realizedPnl > 0 ? 'SUCCESS' : 'WARN',
                    message: `🟢 [${chartAnalysis ? 'CHART SIGNAL SELL' : 'SIGNAL SELL'}] ${signalReason} · ${soldQty} ${baseAsset} @ $${sellOrder.price} (Net PnL ${realizedPnl >= 0 ? '+' : '-'}$${Math.abs(realizedPnl).toFixed(2)} USDT)`,
                  });
                }
              } else {
                rejectedOrders.push({
                  id: createUniqueId(`ord_${bot.id}_sig_sell_rej`),
                  botId: bot.id,
                  symbol: bot.pair,
                  side: 'SELL',
                  type: 'MARKET',
                  price: currentPrice,
                  amount: pos.quantity,
                  total: roundDec(mulDec(currentPrice, pos.quantity, 8), 2),
                  fee: 0,
                  status: 'CANCELED',
                  timestamp: nowIso,
                  isDemo: isPaperMode,
                  mode: tradingMode,
                  outcome: 'CANCELED',
                  reason: sellValidation.reason,
                });
              }
            }
          }
        }
      }
    }

    // Auto-Pause After Trade Close (Profit or Loss)
    const closedRealizedOrders = executedHistoryOrders.filter(
      (o) => o.side === 'SELL' && (o.outcome === 'WIN' || o.outcome === 'LOSS')
    );
    if (
      bot.config.autoPauseOnTradeClose === true &&
      closedRealizedOrders.length > 0 &&
      nextOpenPosition === null
    ) {
      if (isGridBot) {
        const autoPauseCancelReason = 'Auto-paused after trade completion';
        for (let i = 0; i < updatedGridOrders.length; i++) {
          const go = updatedGridOrders[i];
          if (go.status === 'OPEN' || go.status === 'PARTIALLY_FILLED') {
            releaseOrderReservation(go, autoPauseCancelReason);
            const remQty = Math.max(
              0,
              go.remainingQuantity ?? subDec(go.requestedQuantity ?? go.amount, go.filledQuantity ?? 0, 8)
            );
            updatedGridOrders[i] = { ...go, status: 'CANCELED', outcome: 'CANCELED', reason: autoPauseCancelReason };
            canceledHistoryOrders.push({
              id: go.id,
              botId: bot.id,
              symbol: bot.pair,
              side: go.side,
              type: go.type,
              price: go.averageFillPrice ?? go.price,
              amount: go.amount,
              total: go.total,
              fee: 0,
              status: 'CANCELED',
              timestamp: nowIso,
              isDemo: isPaperMode,
              mode: tradingMode,
              outcome: 'CANCELED',
              reason: autoPauseCancelReason,
              requestedQuantity: go.requestedQuantity ?? go.amount,
              filledQuantity: go.filledQuantity ?? 0,
              remainingQuantity: remQty,
              requestedPrice: go.requestedPrice ?? go.price,
              averageFillPrice: go.averageFillPrice,
              expiresAt: go.expiresAt,
            });
          }
        }
      }

      if (nextStatus === 'RUNNING') {
        const netClosedPnl = closedRealizedOrders.reduce(
          (sum, o) => addDec(sum, typeof o.pnl === 'number' ? o.pnl : 0, 8),
          0
        );
        const isWinClose = netClosedPnl >= 0;
        nextStatus = 'PAUSED';
        nextPausedBy = 'TRADE_COMPLETE';
        nextPausedMode = tradingMode;
        nextPauseReason = isWinClose
          ? `Auto-paused after Profit close (+$${netClosedPnl.toFixed(2)} USDT)`
          : `Auto-paused after Loss close (-$${Math.abs(netClosedPnl).toFixed(2)} USDT)`;
        newLogs.push({
          id: createUniqueId('l_apause'),
          timestamp: nowIso,
          level: isWinClose ? 'SUCCESS' : 'WARN',
          message: `⏸️ [AUTO-PAUSE · TRADE COMPLETE] Bot paused automatically after closing trade (${isWinClose ? 'PROFIT' : 'LOSS'} ${isWinClose ? '+' : '-'}$${Math.abs(netClosedPnl).toFixed(2)} USDT).`,
        });
      }
    }

    // Preserve ALL OPEN, PARTIALLY_FILLED, and historical/inactive Grid orders (do NOT silently truncate historical Grid records)
    const seenGridIds = new Set<string>();
    const dedupedGridOrders = updatedGridOrders.filter((o) => {
      if (!o.id || seenGridIds.has(o.id)) return false;
      seenGridIds.add(o.id);
      return true;
    });

    const openGridOrders = dedupedGridOrders.filter((o) => o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED');
    const inactiveGridOrders = dedupedGridOrders.filter((o) => o.status !== 'OPEN' && o.status !== 'PARTIALLY_FILLED');
    const finalGridOrders = isGridBot ? [...inactiveGridOrders, ...openGridOrders] : [];

    const activeOrdersCount = isGridBot ? openGridOrders.length : (nextOpenPosition ? 1 : 0);
    const totalPnL = roundDec(addDec(bot.totalPnL, pnlDelta, 8), 2);
    const pnlPercent = Number(((totalPnL / (nextConfig.investmentAmount || 5000)) * 100).toFixed(2));

    const hasMeaningfulActivity =
      executedHistoryOrders.length > 0 ||
      canceledHistoryOrders.length > 0 ||
      rejectedOrders.length > 0 ||
      newLogs.length > 0 ||
      nextStatus !== bot.status;

    const updatedBot: BotModel = {
      ...bot,
      status: nextStatus,
      pausedBy: nextPausedBy,
      pauseReason: nextPauseReason,
      pausedMode: nextPausedMode,
      startedAt: bot.startedAt ?? (bot.status === 'RUNNING' ? bot.createdTime : undefined),
      lastActivityAt: hasMeaningfulActivity ? nowIso : (bot.lastActivityAt ?? bot.createdTime),
      config: nextConfig,
      maxOpenPositions: Math.min(1, Math.max(1, bot.maxOpenPositions ?? DEFAULT_MAX_OPEN_POSITIONS)),
      openPosition: nextOpenPosition,
      lastEntryPrice: nextLastEntryPrice,
      highWatermarkPrice: nextHighWatermark,
      activeTrailingStopPrice: nextActiveTrailingStop,
      averageCostBasis: workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? bot.averageCostBasis,
      lastExecutionTimestamp: nextLastExecutionTimestamp,
      processedSignalKeys: (() => {
        const recent = processedSignalKeys.slice(-200);
        const activeOpenPos = nextOpenPosition;
        if (!activeOpenPos) return recent;
        const pinned = processedSignalKeys.filter(
          (k) =>
            k.includes(activeOpenPos.id) ||
            (activeOpenPos.entryOrderId && k.includes(activeOpenPos.entryOrderId))
        );
        return pinned.length > 0 ? Array.from(new Set([...pinned, ...recent])) : recent;
      })(),
      lastProcessedTickSignature: tickSig,
      bearishConfirmationCount: nextBearishConfirmCount,
      dailyLosses: nextDailyLosses,
      lastLossDate: nextLastLossDate,
      totalPnL,
      pnlPercent,
      tradesExecuted: bot.tradesExecuted + executedHistoryOrders.length,
      winCount: bot.winCount + winDelta,
      lossCount: bot.lossCount + lossDelta,
      activeOrdersCount,
      activeGridOrders: finalGridOrders,
      logs: [...newLogs, ...bot.logs].slice(0, 50),
    };

    return {
      updatedBot,
      executedOrders: executedHistoryOrders,
      canceledOrders: canceledHistoryOrders,
      rejectedOrders,
      updatedHoldings: workingHoldings,
      updatedWallet: workingWallet,
      pnlChange: pnlDelta,
      occurredLoss,
    };
  } finally {
    if (!context?.skipLock) {
      releaseBotExecutionLock(bot.id);
    }
  }
}

/**
 * Manually cancel an active order on a bot
 */
export function manuallyCancelBotOrder(bot: BotModel, orderId: string): BotModel {
  const targetOrder = (bot.activeGridOrders || []).find((o) => o.id === orderId);
  if (!targetOrder || (targetOrder.status !== 'OPEN' && targetOrder.status !== 'PARTIALLY_FILLED')) {
    return bot;
  }

  const nowIso = new Date().toISOString();
  const updatedOrders = (bot.activeGridOrders || []).map((o) => {
    if (o.id === orderId) {
      return {
        ...o,
        status: 'CANCELED' as const,
        outcome: 'CANCELED' as const,
        remainingQuantity: 0,
        reason: 'Manually canceled by trader',
      };
    }
    return o;
  });

  const cancelLog: BotLog = {
    id: createUniqueId('l_mcan'),
    timestamp: nowIso,
    level: 'WARN',
    message: `⚪ [MANUAL CANCEL] Canceled ${targetOrder.side || 'LIMIT'} Order #${orderId.slice(-4)} by user request`,
  };

  return {
    ...bot,
    lastActivityAt: nowIso,
    activeOrdersCount: updatedOrders.filter((o) => o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED').length,
    activeGridOrders: updatedOrders,
    logs: [cancelLog, ...bot.logs].slice(0, 50),
  };
}

export interface QuickSellSpotResult {
  ok: boolean;
  reason?: string;
  updatedBot: BotModel;
  executedOrder?: Order;
  canceledOrders: Order[];
  updatedWallet: WalletAccount;
  updatedHoldings: Record<string, SpotAssetBalance>;
  realizedPnl: number;
  occurredLoss: boolean;
}

/**
 * Immediately market-sells a bot's open Spot position, cancels any pending OPEN grid orders
 * on that bot to release reservations cleanly, and reconciles the Spot WalletAccount ledger.
 */
export function executeQuickSellForSpotBot(
  bot: BotModel,
  ticker: CryptoTicker,
  context: {
    wallet: WalletAccount;
    orderBook?: OrderBookSnapshot | null;
    now?: Date;
    timeZone?: string;
  }
): QuickSellSpotResult {
  const nowDate = context.now || new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const todayUtc = getTradingDateKey(nowDate, context.timeZone);
  const tradingMode: Mode = bot.mode || 'PAPER';
  const isPaperMode = tradingMode !== 'LIVE';
  let workingWallet = cloneWalletAccount(context.wallet);

  const eligibility = checkSpotOnlyExecutionEligibility(bot);
  if (!eligibility.allowed) {
    return {
      ok: false,
      reason: eligibility.reason || 'Spot Paper Trading eligibility check failed.',
      updatedBot: bot,
      canceledOrders: [],
      updatedWallet: workingWallet,
      updatedHoldings: cloneHoldings(workingWallet.holdings),
      realizedPnl: 0,
      occurredLoss: false,
    };
  }

  const pos = bot.openPosition;
  if (!pos || pos.quantity <= SPOT_EPSILON) {
    return {
      ok: false,
      reason: `Bot "${bot.name}" does not have an active OPEN_POSITION to sell.`,
      updatedBot: bot,
      canceledOrders: [],
      updatedWallet: workingWallet,
      updatedHoldings: cloneHoldings(workingWallet.holdings),
      realizedPnl: 0,
      occurredLoss: false,
    };
  }

  const currentPrice = ticker?.price ?? 0;
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
    return {
      ok: false,
      reason: `Valid live market price unavailable for ${bot.pair}.`,
      updatedBot: bot,
      canceledOrders: [],
      updatedWallet: workingWallet,
      updatedHoldings: cloneHoldings(workingWallet.holdings),
      realizedPnl: 0,
      occurredLoss: false,
    };
  }

  const [baseAssetRaw = 'BTC'] = bot.pair.split('/');
  const baseAsset = baseAssetRaw.toUpperCase();

  // 1. Cancel any active OPEN/PARTIALLY_FILLED grid orders so reservations release cleanly
  const canceledOrders: Order[] = [];
  const nextGridOrders: BotGridOrder[] = (bot.activeGridOrders || []).map((ord) => {
    if (ord.status !== 'OPEN' && ord.status !== 'PARTIALLY_FILLED') return ord;
    const remQty = ord.remainingQuantity ?? ord.amount;
    if (ord.side === 'BUY') {
      const rel = cancelBuyOrderReservation(workingWallet, {
        orderId: ord.id,
        reason: `Released cash reservation upon Quick Sell on "${bot.name}"`,
        now: nowDate,
      });
      if (rel.ok) workingWallet = rel.wallet;
    } else if (ord.side === 'SELL' && remQty > SPOT_EPSILON) {
      const rel = cancelSellOrderReservation(workingWallet, {
        orderId: ord.id,
        botId: bot.id,
        symbol: bot.pair,
        quantity: remQty,
        reason: `Released asset reservation upon Quick Sell on "${bot.name}"`,
        now: nowDate,
      });
      if (rel.ok) workingWallet = rel.wallet;
    }
    canceledOrders.push({
      id: createUniqueId(`ord_${bot.id}_qcan`),
      botId: bot.id,
      symbol: bot.pair,
      side: ord.side,
      type: ord.type,
      price: ord.price,
      amount: remQty,
      total: Number((ord.price * remQty).toFixed(2)),
      fee: 0,
      status: 'CANCELED',
      timestamp: nowIso,
      isDemo: isPaperMode,
      mode: tradingMode,
      outcome: 'CANCELED',
      reason: 'Canceled automatically for immediate Quick Sell exit',
    });
    return {
      ...ord,
      status: 'CANCELED' as const,
      outcome: 'CANCELED' as const,
      reason: 'Canceled automatically for immediate Quick Sell exit',
    };
  });

  // 2. Clamp tiny float dust if wallet holding differs by < 1e-5 from pos.quantity
  const holdingRec = workingWallet.holdings[baseAsset];
  const heldTotal = holdingRec
    ? addDec(holdingRec.freeQuantity ?? holdingRec.available, holdingRec.lockedQuantity ?? holdingRec.reserved, 8)
    : 0;
  const sellQty =
    heldTotal > SPOT_EPSILON && heldTotal < pos.quantity && pos.quantity - heldTotal <= 1e-5
      ? heldTotal
      : pos.quantity;

  // 3. Determine realistic market exit price (using live BID order book depth if available)
  let actualExecPrice = roundPrice(currentPrice * 0.9996, currentPrice);
  let requestedPrice = currentPrice;
  let slippage = Number(Math.abs(currentPrice - actualExecPrice).toFixed(8));
  let slippagePercent = 0.04;
  let slippageCostUsdt = roundDec(mulDec(slippage, sellQty, 8), 4);
  let spreadAtExecution: number | undefined;
  let spreadPercentAtExecution: number | undefined;
  let fillLevels: OrderBookFillLevel[] | undefined;

  if (context.orderBook) {
    const sim = simulateOrderBookMatch({
      side: 'SELL',
      type: 'MARKET',
      symbol: bot.pair,
      quantityToFill: sellQty,
      orderBook: context.orderBook,
      nowMs,
      maxAgeMs: 120_000,
    });
    if (sim.matched && sim.filledQuantity >= sellQty - SPOT_EPSILON) {
      actualExecPrice = sim.averageFillPrice;
      requestedPrice = sim.requestedPrice;
      slippage = sim.slippage;
      slippagePercent = sim.slippagePercent;
      slippageCostUsdt = sim.slippageCostUsdt;
      spreadAtExecution = sim.spread;
      spreadPercentAtExecution = sim.spreadPercent;
      fillLevels = sim.fillLevels;
    }
  }

  const orderId = createUniqueId(`ord_${bot.id}_qsell`);
  const sellRes = executeSpotSell(workingWallet, {
    orderId,
    botId: bot.id,
    symbol: bot.pair,
    price: actualExecPrice,
    quantity: sellQty,
    fromReserved: true,
    fallbackEntryFee: pos.entryFee,
    idempotencyKey: `quick_sell:${orderId}`,
    now: nowDate,
  });

  if (!sellRes.ok) {
    return {
      ok: false,
      reason: sellRes.reason || `Quick Sell rejected for ${bot.pair}.`,
      updatedBot: bot,
      canceledOrders: [],
      updatedWallet: cloneWalletAccount(context.wallet),
      updatedHoldings: cloneHoldings(context.wallet.holdings),
      realizedPnl: 0,
      occurredLoss: false,
    };
  }

  workingWallet = sellRes.wallet;
  const workingHoldings = cloneHoldings(workingWallet.holdings);
  const netRealizedPnl = roundDec(sellRes.realizedPnl ?? 0, 2);
  const holdingCost = workingWallet.holdings[baseAsset]?.averageCostBasis;

  const { order } = buildCloseOrderAndPnl({
    bot,
    position: { ...pos, quantity: sellQty },
    execPrice: actualExecPrice,
    orderId,
    orderType: 'MARKET',
    reasonPrefix: '⚡ [QUICK SELL]',
    isPaperMode,
    tradingMode,
    nowIso,
    overrideCostBasis: holdingCost && holdingCost > 0 ? holdingCost : pos.entryPrice,
    overrideAllocatedEntryFee: sellRes.allocatedEntryFee,
    overrideExitFee: sellRes.fee,
    overrideRealizedPnl: netRealizedPnl,
    requestedQuantity: sellQty,
    filledQuantity: sellQty,
    remainingQuantity: 0,
    requestedPrice,
    slippage,
    slippagePercent,
    slippageCostUsdt,
    spreadAtExecution,
    spreadPercentAtExecution,
    orderStatus: 'FILLED',
    fillLevels,
  });
  order.executionVenue = 'PAPER_QUICK_SELL';

  const occurredLoss = netRealizedPnl < 0;
  const baseDailyLosses = bot.lastLossDate === todayUtc ? (bot.dailyLosses || 0) : 0;
  const nextDailyLosses = occurredLoss ? baseDailyLosses + 1 : baseDailyLosses;
  const totalPnL = roundDec(addDec(bot.totalPnL, netRealizedPnl, 8), 2);
  const pnlPercent = Number(((totalPnL / Math.max(bot.config.investmentAmount || 5000, 1)) * 100).toFixed(2));

  const quickSellLog: BotLog = {
    id: createUniqueId('l_qsell'),
    timestamp: nowIso,
    level: netRealizedPnl >= 0 ? 'SUCCESS' : 'WARN',
    message: `⚡ [QUICK SELL] Exited ${sellQty} ${baseAsset} @ $${actualExecPrice.toLocaleString()} · Net ${netRealizedPnl >= 0 ? '+' : ''}$${netRealizedPnl.toFixed(2)} USDT`,
  };

  const updatedBot: BotModel = {
    ...bot,
    lastActivityAt: nowIso,
    openPosition: null,
    activeOrdersCount: 0,
    activeGridOrders: nextGridOrders,
    activeTrailingStopPrice: undefined,
    highWatermarkPrice: undefined,
    bearishConfirmationCount: 0,
    lastEntryPrice: undefined,
    averageCostBasis: workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? bot.averageCostBasis,
    lastExecutionTimestamp: nowMs,
    dailyLosses: nextDailyLosses,
    lastLossDate: occurredLoss ? todayUtc : bot.lastLossDate,
    totalPnL,
    pnlPercent,
    tradesExecuted: bot.tradesExecuted + 1,
    winCount: bot.winCount + (netRealizedPnl >= 0 ? 1 : 0),
    lossCount: bot.lossCount + (occurredLoss ? 1 : 0),
    logs: [quickSellLog, ...bot.logs].slice(0, 50),
  };

  return {
    ok: true,
    updatedBot,
    executedOrder: order,
    canceledOrders,
    updatedWallet: workingWallet,
    updatedHoldings: workingHoldings,
    realizedPnl: netRealizedPnl,
    occurredLoss,
  };
}

/**
 * Checks whether a Spot bot has payoff-skewing traps (inverted R:R, tiny TP, over-tight trailing, or rapid churn cooldown)
 * that cause small ~$1 wins alongside oversized -$15..-25 losses.
 */
export function isSpotBotNeedsProfitOptimization(bot: BotModel): boolean {
  if (bot.strategy === 'FUTURES_GRID') return false;
  const sl = Number(bot.config?.stopLossPercent ?? 0);
  const tp = Number(bot.config?.takeProfitPercent ?? 0);
  const trailEnabled = bot.config?.trailingStopEnabled !== false;
  const trail = Number(bot.config?.trailingStopPercent ?? 0);
  const cooldown = Number(bot.config?.signalCooldownMs ?? DEFAULT_SIGNAL_COOLDOWN_MS);
  const isScalp = bot.strategy === 'SCALP';

  if (sl > 0 && tp < sl * 1.5) return true;
  if (!isScalp && (tp <= 0 || tp < 2.0)) return true;
  if (!isScalp && trailEnabled && trail > 0 && trail < 1.0) return true;
  if (cooldown < 60_000) return true;
  return false;
}

/**
 * Upgrades Spot bots to eliminate tiny-win / big-loss asymmetry:
 * - Enforces >= 2:1 Risk:Reward when Stop-Loss > 0 (and caps oversized >4% SL to 4%)
 * - Sets >= 2.5% Take-Profit on non-SCALP bots so wins outpace fees and losses
 * - Sets >= 1.2% Trailing Stop callback (0.8% on SCALP) + >= 60s signal cooldown
 */
export function optimizeSpotBotsForProfit(bots: BotModel[]): {
  bots: BotModel[];
  upgradedCount: number;
} {
  let upgradedCount = 0;
  const nextBots = bots.map((b) => {
    if (!isSpotBotNeedsProfitOptimization(b)) {
      return b;
    }
    upgradedCount += 1;

    const isScalp = b.strategy === 'SCALP';
    const rawSl = Number(b.config?.stopLossPercent ?? 0);
    const nextSl = rawSl > 0 ? Number(Math.max(1.5, Math.min(rawSl, 4.0)).toFixed(1)) : 0;
    const rawTp = Number(b.config?.takeProfitPercent ?? 0);
    const minTp = nextSl > 0
      ? Math.max(isScalp ? 1.8 : 2.5, Number((nextSl * 2.0).toFixed(1)))
      : isScalp
      ? 1.4
      : 2.5;
    const nextTp = Number(Math.max(minTp, rawTp).toFixed(1));
    const rawTrail = Number(b.config?.trailingStopPercent ?? 0);
    const nextTrail = isScalp
      ? Number(Math.max(0.8, rawTrail || 0.8).toFixed(1))
      : Number(Math.max(1.2, rawTrail || 1.2).toFixed(1));
    const nextCooldown = Math.max(60_000, Number(b.config?.signalCooldownMs ?? DEFAULT_SIGNAL_COOLDOWN_MS));

    const nowIso = new Date().toISOString();
    return {
      ...b,
      lastActivityAt: nowIso,
      config: {
        ...b.config,
        stopLossPercent: nextSl,
        takeProfitPercent: nextTp,
        trailingStopEnabled: b.config?.trailingStopEnabled !== false,
        trailingStopPercent: nextTrail,
        signalCooldownMs: nextCooldown,
      },
      logs: [
        {
          id: createUniqueId('l_spot_opt'),
          timestamp: nowIso,
          level: 'SUCCESS' as const,
          message: `🚀 [SPOT PROFIT OPTIMIZER] Upgraded to TP +${nextTp}% · SL ${nextSl > 0 ? `-${nextSl}% (2:1 R:R)` : '0% (Spot Hold)'} · ${nextTrail}% Trail · ${Math.round(nextCooldown / 1000)}s Cooldown.`,
        },
        ...(b.logs || []),
      ].slice(0, 50),
    };
  });

  return { bots: nextBots, upgradedCount };
}


