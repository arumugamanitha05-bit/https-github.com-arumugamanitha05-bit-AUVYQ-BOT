import {
  BotModel,
  BotPerformanceReport,
  CompletedTradeRecord,
  CryptoTicker,
  DataIntegrityReport,
  DataSourceCategory,
  EquityPoint,
  IntegrityIssue,
  Mode,
  Order,
  PartialPositionReport,
  PerformanceDateRange,
  StrategyType,
  StrategyValidationReport,
  ValidationStatus,
  WalletAccount,
} from '../types/trading';
import {
  addDec,
  getBotCommittedCapital,
  getBotRemainingCapital,
  mulDec,
  reconcileWalletAccount,
  roundDec,
  subDec,
} from './walletAccountingEngine';

const EPSILON = 1e-8;
export const MIN_VALIDATED_COMPLETED_TRADES = 5;

export const SUPPORTED_SPOT_STRATEGIES: StrategyType[] = [
  'REAL_SMART_CONFLUENCE',
  'GRID',
  'DCA',
  'RSI_MOMENTUM',
  'MACD_CROSS',
  'AI_ADAPTIVE',
  'SCALP',
  'TRADINGVIEW_WEBHOOK',
];

export const STRATEGY_DISPLAY_LABELS: Record<StrategyType, string> = {
  REAL_SMART_CONFLUENCE: 'Real Smart Confluence',
  GRID: 'Spot Grid Bot',
  DCA: 'DCA Safety',
  RSI_MOMENTUM: 'RSI Momentum',
  MACD_CROSS: 'MACD Cross',
  AI_ADAPTIVE: 'AI Adaptive',
  SCALP: 'High-Frequency Scalp',
  TRADINGVIEW_WEBHOOK: 'TradingView Webhook',
  FUTURES_GRID: 'Futures Grid (Disabled in Spot Phase)',
};

export function getDateRangeDays(range: PerformanceDateRange): number {
  switch (range) {
    case '7D':
      return 7;
    case '30D':
      return 30;
    case '60D':
      return 60;
    case '90D':
    default:
      return 90;
  }
}

export function formatDurationMs(durationMs: number): string {
  const safe = Math.max(0, Math.round(durationMs));
  if (safe < 1000) return '0s';
  const totalSec = Math.floor(safe / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function getEffectiveFilledQty(ord: Order): number {
  if (ord.status === 'FILLED') {
    return Math.max(0, ord.filledQuantity ?? ord.amount ?? 0);
  }
  if (ord.status === 'PARTIALLY_FILLED') {
    return Math.max(0, ord.filledQuantity ?? ord.amount ?? 0);
  }
  return 0;
}

function getOrderTimestampMs(ord: Pick<Order, 'timestamp'>): number {
  const ms = Date.parse(ord.timestamp || '');
  return Number.isFinite(ms) ? ms : 0;
}

function filterOrdersByCategory(orders: Order[], dataCategory: DataSourceCategory): Order[] {
  if (dataCategory === 'BACKTEST') {
    return [];
  }
  if (dataCategory === 'HISTORICAL_IMPORTED') {
    return orders.filter((o) => {
      const m = o.mode || (o.isDemo ? 'PAPER' : 'LIVE');
      return m !== 'PAPER';
    });
  }
  // PAPER_TRADING
  return orders.filter((o) => {
    const m: Mode = o.mode || (o.isDemo ? 'PAPER' : 'LIVE');
    return m === 'PAPER';
  });
}

interface CycleState {
  remainingQty: number;
  remainingEntryFillCost: number;
  remainingEntryQuoteCost: number;
  remainingEntryFee: number;
  remainingEntrySlip: number;
  openedAt: string;
  entryOrderIds: string[];
  exitOrderIds: string[];
  closedQtyAccum: number;
  closedEntryFillCostAccum: number;
  closedExitFillNotionalAccum: number;
  closedEntryFeeAccum: number;
  closedExitFeeAccum: number;
  closedSlipAccum: number;
  closedGrossBeforeCostsAccum: number;
  closedGrossFromFillsAccum: number;
  closedNetPnlAccum: number;
}

function createEmptyCycle(openedAt: string): CycleState {
  return {
    remainingQty: 0,
    remainingEntryFillCost: 0,
    remainingEntryQuoteCost: 0,
    remainingEntryFee: 0,
    remainingEntrySlip: 0,
    openedAt,
    entryOrderIds: [],
    exitOrderIds: [],
    closedQtyAccum: 0,
    closedEntryFillCostAccum: 0,
    closedExitFillNotionalAccum: 0,
    closedEntryFeeAccum: 0,
    closedExitFeeAccum: 0,
    closedSlipAccum: 0,
    closedGrossBeforeCostsAccum: 0,
    closedGrossFromFillsAccum: 0,
    closedNetPnlAccum: 0,
  };
}

interface ReconstructedBotCycles {
  completedTrades: CompletedTradeRecord[];
  partialOpenPosition: PartialPositionReport | null;
  excludedOpenOrdersCount: number;
  excludedCanceledExpiredCount: number;
  buyEntriesCount: number;
  unmatchedExitOrderIds: string[];
}

export function reconstructBotTradeCycles(params: {
  bot: BotModel;
  orders: Order[];
  tickers?: CryptoTicker[];
  dateRange?: PerformanceDateRange;
  dataCategory?: DataSourceCategory;
  now?: Date;
}): ReconstructedBotCycles {
  const {
    bot,
    orders,
    tickers = [],
    dateRange,
    dataCategory = 'PAPER_TRADING',
    now = new Date(),
  } = params;

  const categoryOrders = filterOrdersByCategory(orders, dataCategory);

  // Deduplicate by order ID (read-only reconstruction; integrity checker reports duplicates separately)
  const seenOrderIds = new Set<string>();
  const botOrders: Order[] = [];
  for (const ord of categoryOrders) {
    if (!ord || ord.botId !== bot.id || !ord.id) continue;
    if (seenOrderIds.has(ord.id)) continue;
    seenOrderIds.add(ord.id);
    botOrders.push(ord);
  }

  botOrders.sort((a, b) => getOrderTimestampMs(a) - getOrderTimestampMs(b));

  const cutoffMs = dateRange ? now.getTime() - getDateRangeDays(dateRange) * 86_400_000 : null;
  const nowMs = now.getTime();

  let excludedOpenOrdersCount = 0;
  let excludedCanceledExpiredCount = 0;
  let buyEntriesCount = 0;
  const unmatchedExitOrderIds: string[] = [];
  const allCompletedTrades: CompletedTradeRecord[] = [];
  let cycle: CycleState | null = null;
  let tradeSeq = 0;

  for (const ord of botOrders) {
    if (ord.status === 'OPEN' || (ord.status as string) === 'PENDING') {
      excludedOpenOrdersCount += 1;
      continue;
    }
    if (ord.status === 'CANCELED' || ord.status === 'EXPIRED') {
      excludedCanceledExpiredCount += 1;
      continue;
    }

    const filledQty = getEffectiveFilledQty(ord);
    if (filledQty <= EPSILON || !Number.isFinite(ord.price) || ord.price <= 0) {
      continue;
    }

    const fillPrice = ord.averageFillPrice && ord.averageFillPrice > 0 ? ord.averageFillPrice : ord.price;
    const reqPrice = ord.requestedPrice && ord.requestedPrice > 0 ? ord.requestedPrice : fillPrice;
    const fee = Math.max(0, Number(ord.fee) || 0);

    if (ord.side === 'BUY') {
      buyEntriesCount += 1;
      if (!cycle) {
        cycle = createEmptyCycle(ord.timestamp || now.toISOString());
      }
      const slipCost =
        typeof ord.slippageCostUsdt === 'number'
          ? Math.max(0, ord.slippageCostUsdt)
          : Math.max(0, mulDec(subDec(fillPrice, reqPrice, 8), filledQty, 8));

      cycle.remainingQty = addDec(cycle.remainingQty, filledQty, 8);
      cycle.remainingEntryFillCost = addDec(cycle.remainingEntryFillCost, mulDec(fillPrice, filledQty, 8), 8);
      cycle.remainingEntryQuoteCost = addDec(cycle.remainingEntryQuoteCost, mulDec(reqPrice, filledQty, 8), 8);
      cycle.remainingEntryFee = addDec(cycle.remainingEntryFee, fee, 8);
      cycle.remainingEntrySlip = addDec(cycle.remainingEntrySlip, slipCost, 8);
      cycle.entryOrderIds.push(ord.id);
    } else if (ord.side === 'SELL') {
      if (!cycle || cycle.remainingQty <= EPSILON) {
        unmatchedExitOrderIds.push(ord.id);
        continue;
      }

      const closeQty = Math.min(cycle.remainingQty, filledQty);
      if (filledQty > cycle.remainingQty + 1e-6) {
        unmatchedExitOrderIds.push(ord.id);
      }
      const isFullRemainingClose = closeQty >= cycle.remainingQty - 1e-7;
      const ratio = isFullRemainingClose ? 1 : closeQty / cycle.remainingQty;

      const allocEntryFillCost = isFullRemainingClose
        ? cycle.remainingEntryFillCost
        : roundDec(cycle.remainingEntryFillCost * ratio, 8);
      const allocEntryQuoteCost = isFullRemainingClose
        ? cycle.remainingEntryQuoteCost
        : roundDec(cycle.remainingEntryQuoteCost * ratio, 8);
      const allocEntryFee = isFullRemainingClose
        ? cycle.remainingEntryFee
        : roundDec(cycle.remainingEntryFee * ratio, 8);
      const allocEntrySlip = isFullRemainingClose
        ? cycle.remainingEntrySlip
        : roundDec(cycle.remainingEntrySlip * ratio, 8);

      cycle.remainingQty = isFullRemainingClose ? 0 : Math.max(0, subDec(cycle.remainingQty, closeQty, 8));
      cycle.remainingEntryFillCost = Math.max(0, subDec(cycle.remainingEntryFillCost, allocEntryFillCost, 8));
      cycle.remainingEntryQuoteCost = Math.max(0, subDec(cycle.remainingEntryQuoteCost, allocEntryQuoteCost, 8));
      cycle.remainingEntryFee = Math.max(0, subDec(cycle.remainingEntryFee, allocEntryFee, 8));
      cycle.remainingEntrySlip = Math.max(0, subDec(cycle.remainingEntrySlip, allocEntrySlip, 8));

      const exitFillNotional = mulDec(fillPrice, closeQty, 8);
      const exitQuoteNotional = mulDec(reqPrice, closeQty, 8);
      const sellSlip =
        typeof ord.slippageCostUsdt === 'number'
          ? Math.max(0, ord.slippageCostUsdt)
          : Math.max(0, mulDec(subDec(reqPrice, fillPrice, 8), closeQty, 8));
      const totalLegSlip = addDec(allocEntrySlip, sellSlip, 8);

      const legGrossFromFills = subDec(exitFillNotional, allocEntryFillCost, 8);
      // Avoid double-counting slippage: if requestedPrice differed from fillPrice, quote gross already reflects slippage.
      // If requestedPrice === fillPrice while explicit slippageCostUsdt > 0 was provided, derive pre-slippage gross cleanly.
      const rawQuoteDiff = subDec(exitQuoteNotional, allocEntryQuoteCost, 8);
      const hasPriceSlipSpread = Math.abs(subDec(rawQuoteDiff, legGrossFromFills, 8)) > 1e-7;
      const legGrossBeforeCosts = hasPriceSlipSpread
        ? rawQuoteDiff
        : addDec(legGrossFromFills, totalLegSlip, 8);

      // Net PnL is always fill-based gross minus entry fee minus exit fee (NEVER subtracting slippage twice!)
      const calculatedNetPnl = subDec(subDec(legGrossFromFills, allocEntryFee, 8), fee, 8);
      const legNetPnl =
        typeof ord.pnl === 'number' && Math.abs(closeQty - filledQty) <= 1e-7
          ? ord.pnl
          : calculatedNetPnl;

      cycle.closedQtyAccum = addDec(cycle.closedQtyAccum, closeQty, 8);
      cycle.closedEntryFillCostAccum = addDec(cycle.closedEntryFillCostAccum, allocEntryFillCost, 8);
      cycle.closedExitFillNotionalAccum = addDec(cycle.closedExitFillNotionalAccum, exitFillNotional, 8);
      cycle.closedEntryFeeAccum = addDec(cycle.closedEntryFeeAccum, allocEntryFee, 8);
      cycle.closedExitFeeAccum = addDec(cycle.closedExitFeeAccum, fee, 8);
      cycle.closedSlipAccum = addDec(cycle.closedSlipAccum, totalLegSlip, 8);
      cycle.closedGrossBeforeCostsAccum = addDec(cycle.closedGrossBeforeCostsAccum, legGrossBeforeCosts, 8);
      cycle.closedGrossFromFillsAccum = addDec(cycle.closedGrossFromFillsAccum, legGrossFromFills, 8);
      cycle.closedNetPnlAccum = addDec(cycle.closedNetPnlAccum, legNetPnl, 8);
      cycle.exitOrderIds.push(ord.id);

      // Completed trade ONLY when position is fully closed (remainingQty <= EPSILON)
      if (cycle.remainingQty <= EPSILON) {
        tradeSeq += 1;
        const closedAt = ord.timestamp || now.toISOString();
        const openedMs = Date.parse(cycle.openedAt) || getOrderTimestampMs(ord);
        const closedMs = Date.parse(closedAt) || openedMs;
        const durationMs = Math.max(0, closedMs - openedMs);
        const totalQty = cycle.closedQtyAccum;
        const weightedEntryPrice = totalQty > EPSILON ? cycle.closedEntryFillCostAccum / totalQty : fillPrice;
        const weightedExitPrice = totalQty > EPSILON ? cycle.closedExitFillNotionalAccum / totalQty : fillPrice;
        const totalFees = addDec(cycle.closedEntryFeeAccum, cycle.closedExitFeeAccum, 8);

        allCompletedTrades.push({
          id: `trade_${bot.id}_${tradeSeq}`,
          botId: bot.id,
          botName: bot.name,
          strategy: bot.strategy,
          symbol: bot.pair,
          mode: bot.mode || 'PAPER',
          openedAt: cycle.openedAt,
          closedAt,
          durationMs,
          entryPrice: roundDec(weightedEntryPrice, 8),
          exitPrice: roundDec(weightedExitPrice, 8),
          requestedQuantity: totalQty,
          filledQuantity: totalQty,
          entryFee: roundDec(cycle.closedEntryFeeAccum, 8),
          exitFee: roundDec(cycle.closedExitFeeAccum, 8),
          totalFees: roundDec(totalFees, 8),
          slippageCostUsdt: roundDec(cycle.closedSlipAccum, 8),
          grossPnlBeforeCosts: roundDec(cycle.closedGrossBeforeCostsAccum, 8),
          grossPnlFromFills: roundDec(cycle.closedGrossFromFillsAccum, 8),
          netRealizedPnl: roundDec(cycle.closedNetPnlAccum, 8),
          outcome: cycle.closedNetPnlAccum > 0 ? 'WIN' : 'LOSS',
          entryOrderIds: [...cycle.entryOrderIds],
          exitOrderIds: [...cycle.exitOrderIds],
        });

        cycle = null;
      }
    }
  }

  // Filter completed trades by requested date window (if provided)
  const completedTrades = cutoffMs !== null
    ? allCompletedTrades.filter((t) => {
        const closedMs = Date.parse(t.closedAt);
        return Number.isFinite(closedMs) && closedMs >= cutoffMs && closedMs <= nowMs;
      })
    : allCompletedTrades;

  // Report any open or partially closed position separately
  let partialOpenPosition: PartialPositionReport | null = null;
  if (cycle && cycle.remainingQty > EPSILON) {
    const ticker = tickers.find((tk) => tk.symbol === bot.pair);
    const avgEntryPrice =
      cycle.remainingQty > EPSILON ? cycle.remainingEntryFillCost / cycle.remainingQty : 0;
    const markPrice = ticker && ticker.price > 0 ? ticker.price : avgEntryPrice;
    const unrealizedPnl = mulDec(subDec(markPrice, avgEntryPrice, 8), cycle.remainingQty, 8);
    if (cycle.closedQtyAccum > EPSILON || cycle.exitOrderIds.length > 0) {
      partialOpenPosition = {
        botId: bot.id,
        symbol: bot.pair,
        entryPrice: roundDec(avgEntryPrice, 8),
        entryQuantity: roundDec(addDec(cycle.closedQtyAccum, cycle.remainingQty, 8), 8),
        filledExitQuantity: roundDec(cycle.closedQtyAccum, 8),
        remainingQuantity: roundDec(cycle.remainingQty, 8),
        realizedPartialPnl: roundDec(cycle.closedNetPnlAccum, 8),
        feesPaid: roundDec(addDec(cycle.closedEntryFeeAccum, cycle.closedExitFeeAccum, 8), 8),
        slippageCostUsdt: roundDec(cycle.closedSlipAccum, 8),
        unrealizedPnl: roundDec(unrealizedPnl, 8),
      };
    }
  }

  return {
    completedTrades,
    partialOpenPosition,
    excludedOpenOrdersCount,
    excludedCanceledExpiredCount,
    buyEntriesCount,
    unmatchedExitOrderIds,
  };
}

function buildEquityCurveFromTrades(
  trades: CompletedTradeRecord[],
  startingCapital: number
): { equityCurve: EquityPoint[]; maxDrawdownPct: number; maxDrawdownUsd: number } {
  const safeStart = startingCapital > 0 ? startingCapital : 100;
  const sorted = [...trades].sort(
    (a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt)
  );

  let equity = safeStart;
  let peakEquity = safeStart;
  let cumulativeNetPnl = 0;
  let maxDrawdownPct = 0;
  let maxDrawdownUsd = 0;

  const equityCurve: EquityPoint[] = [];

  for (const t of sorted) {
    equity = addDec(equity, t.netRealizedPnl, 8);
    cumulativeNetPnl = addDec(cumulativeNetPnl, t.netRealizedPnl, 8);
    if (equity > peakEquity) {
      peakEquity = equity;
    }
    const ddUsd = Math.max(0, subDec(peakEquity, equity, 8));
    const ddPct = peakEquity > EPSILON ? (ddUsd / peakEquity) * 100 : 0;
    if (ddUsd > maxDrawdownUsd) maxDrawdownUsd = ddUsd;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    const d = new Date(t.closedAt);
    const label = Number.isNaN(d.getTime())
      ? t.closedAt
      : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    equityCurve.push({
      timestamp: t.closedAt,
      label,
      equity: roundDec(equity, 2),
      drawdownPct: roundDec(ddPct, 2),
      cumulativeNetPnl: roundDec(cumulativeNetPnl, 2),
    });
  }

  return {
    equityCurve,
    maxDrawdownPct: roundDec(maxDrawdownPct, 2),
    maxDrawdownUsd: roundDec(maxDrawdownUsd, 2),
  };
}

function classifyBotOrStrategyStatus(params: {
  totalCompletedTrades: number;
  netRealizedPnl: number;
  profitFactor: number | null;
  maxDrawdownPct: number;
  consecutiveLosses: number;
  isSpotSupported?: boolean;
  hasIncompleteData?: boolean;
}): {
  status: ValidationStatus;
  classification: StrategyValidationReport['classification'];
  reasons: string[];
  insufficientDataReasons: string[];
} {
  const {
    totalCompletedTrades,
    netRealizedPnl,
    profitFactor,
    maxDrawdownPct,
    consecutiveLosses,
    isSpotSupported = true,
    hasIncompleteData = false,
  } = params;

  const reasons: string[] = [];
  const insufficientDataReasons: string[] = [];

  if (!isSpotSupported) {
    insufficientDataReasons.push('Non-Spot strategy is disabled in Crypto Spot Paper Trading phase.');
    return {
      status: 'INSUFFICIENT DATA',
      classification: 'INSUFFICIENT_SAMPLE',
      reasons: ['Outside Crypto Spot-only scope (disabled).'],
      insufficientDataReasons,
    };
  }

  if (hasIncompleteData) {
    insufficientDataReasons.push('Incomplete or unmatched order/ledger records detected.');
  }

  if (totalCompletedTrades === 0) {
    insufficientDataReasons.push('0 completed round-trip Spot Paper trades in selected window.');
    return {
      status: 'INSUFFICIENT DATA',
      classification: hasIncompleteData ? 'INCOMPLETE_DATA' : 'INSUFFICIENT_SAMPLE',
      reasons: insufficientDataReasons,
      insufficientDataReasons,
    };
  }

  if (totalCompletedTrades < MIN_VALIDATED_COMPLETED_TRADES) {
    insufficientDataReasons.push(
      `Only ${totalCompletedTrades}/${MIN_VALIDATED_COMPLETED_TRADES} minimum completed trades recorded; profit claims blocked until sufficient sample size.`
    );
    return {
      status: 'UNDER OBSERVATION',
      classification: hasIncompleteData ? 'INCOMPLETE_DATA' : 'INSUFFICIENT_SAMPLE',
      reasons: insufficientDataReasons,
      insufficientDataReasons,
    };
  }

  if (hasIncompleteData) {
    return {
      status: 'INSUFFICIENT DATA',
      classification: 'INCOMPLETE_DATA',
      reasons: insufficientDataReasons,
      insufficientDataReasons,
    };
  }

  if (maxDrawdownPct >= 15 || consecutiveLosses >= 4 || (profitFactor !== null && profitFactor < 0.75)) {
    if (maxDrawdownPct >= 15) reasons.push(`High max drawdown (-${maxDrawdownPct.toFixed(2)}%).`);
    if (consecutiveLosses >= 4) reasons.push(`${consecutiveLosses} consecutive losses observed.`);
    if (profitFactor !== null && profitFactor < 0.75) reasons.push(`Low profit factor (${profitFactor.toFixed(2)}).`);
    return {
      status: 'HIGH RISK',
      classification: netRealizedPnl >= 0 ? 'POSITIVE_NET_PNL' : 'NEGATIVE_NET_PNL',
      reasons,
      insufficientDataReasons,
    };
  }

  if (netRealizedPnl <= 0 || (profitFactor !== null && profitFactor < 1.0)) {
    if (netRealizedPnl <= 0) reasons.push(`Negative Net PnL (${netRealizedPnl.toFixed(2)} USDT) after fees & slippage.`);
    if (profitFactor !== null && profitFactor < 1.0) reasons.push(`Profit Factor below 1.0 (${profitFactor.toFixed(2)}).`);
    return {
      status: 'NEGATIVE PERFORMANCE',
      classification: 'NEGATIVE_NET_PNL',
      reasons,
      insufficientDataReasons,
    };
  }

  reasons.push(
    `Positive Net PnL (+$${netRealizedPnl.toFixed(2)} USDT) over ${totalCompletedTrades} completed Paper trades (historical sample only; future profits not guaranteed).`
  );
  return {
    status: 'POSITIVE PERFORMANCE',
    classification: 'POSITIVE_NET_PNL',
    reasons,
    insufficientDataReasons,
  };
}

export function calculateBotPerformanceReport(params: {
  bot: BotModel;
  orders: Order[];
  wallet?: WalletAccount;
  tickers?: CryptoTicker[];
  dateRange?: PerformanceDateRange;
  dataCategory?: DataSourceCategory;
  now?: Date;
}): BotPerformanceReport {
  const {
    bot,
    orders,
    wallet,
    tickers = [],
    dateRange,
    dataCategory = 'PAPER_TRADING',
    now = new Date(),
  } = params;

  const rec = reconstructBotTradeCycles({
    bot,
    orders,
    tickers,
    dateRange,
    dataCategory,
    now,
  });

  const completed = [...rec.completedTrades].sort(
    (a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt)
  );

  let winningTrades = 0;
  let losingTrades = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let netWinningProfitSum = 0;
  let netLosingLossSum = 0;
  let tradingFees = 0;
  let slippageCost = 0;
  let netRealizedPnl = 0;
  let totalTradingDurationMs = 0;

  let consecutiveWins = 0;
  let consecutiveLosses = 0;
  let currentWinStreak = 0;
  let currentLossStreak = 0;

  for (const t of completed) {
    if (t.grossPnlBeforeCosts >= 0) {
      grossProfit = addDec(grossProfit, t.grossPnlBeforeCosts, 8);
    } else {
      grossLoss = addDec(grossLoss, Math.abs(t.grossPnlBeforeCosts), 8);
    }

    tradingFees = addDec(tradingFees, t.totalFees, 8);
    slippageCost = addDec(slippageCost, t.slippageCostUsdt, 8);
    netRealizedPnl = addDec(netRealizedPnl, t.netRealizedPnl, 8);
    totalTradingDurationMs += t.durationMs;

    if (t.netRealizedPnl > 0) {
      winningTrades += 1;
      netWinningProfitSum = addDec(netWinningProfitSum, t.netRealizedPnl, 8);
      currentWinStreak += 1;
      currentLossStreak = 0;
      if (currentWinStreak > consecutiveWins) consecutiveWins = currentWinStreak;
    } else {
      losingTrades += 1;
      netLosingLossSum = addDec(netLosingLossSum, Math.abs(t.netRealizedPnl), 8);
      currentLossStreak += 1;
      currentWinStreak = 0;
      if (currentLossStreak > consecutiveLosses) consecutiveLosses = currentLossStreak;
    }
  }

  const totalCompletedTrades = completed.length;
  const winRate =
    totalCompletedTrades > 0
      ? roundDec((winningTrades / totalCompletedTrades) * 100, 2)
      : null;

  const averageWinningTrade =
    winningTrades > 0 ? roundDec(netWinningProfitSum / winningTrades, 4) : 0;
  const averageLosingTrade =
    losingTrades > 0 ? roundDec(netLosingLossSum / losingTrades, 4) : 0;

  const profitFactor =
    totalCompletedTrades === 0
      ? null
      : netLosingLossSum > EPSILON
      ? roundDec(netWinningProfitSum / netLosingLossSum, 4)
      : netWinningProfitSum > EPSILON
      ? Infinity
      : 0;

  const totalAllocatedCapital = roundDec(Math.max(0, bot.config?.investmentAmount ?? 0), 2);
  const reservedCapital = wallet
    ? roundDec(getBotCommittedCapital(bot.id, wallet, bot), 2)
    : bot.openPosition && bot.openPosition.quantity > EPSILON
    ? roundDec(addDec(bot.openPosition.entryTotal || 0, bot.openPosition.entryFee || 0, 8), 2)
    : 0;
  const availableCapital = wallet
    ? roundDec(getBotRemainingCapital(bot, wallet), 2)
    : roundDec(Math.max(0, subDec(totalAllocatedCapital, reservedCapital, 8)), 2);

  // Unrealized PnL from current open position
  const ticker = tickers.find((tk) => tk.symbol === bot.pair);
  let unrealizedPnl = 0;
  if (bot.openPosition && bot.openPosition.quantity > EPSILON) {
    const mark = ticker && ticker.price > 0 ? ticker.price : bot.openPosition.entryPrice;
    unrealizedPnl = roundDec(mulDec(subDec(mark, bot.openPosition.entryPrice, 8), bot.openPosition.quantity, 8), 4);
  } else if (rec.partialOpenPosition) {
    unrealizedPnl = rec.partialOpenPosition.unrealizedPnl;
  }

  const partialOpenPositions = rec.partialOpenPosition ? [rec.partialOpenPosition] : [];
  const realizedPartialPnl = rec.partialOpenPosition
    ? rec.partialOpenPosition.realizedPartialPnl
    : 0;

  const { equityCurve, maxDrawdownPct, maxDrawdownUsd } = buildEquityCurveFromTrades(
    completed,
    totalAllocatedCapital > 0 ? totalAllocatedCapital : 100
  );

  const val = classifyBotOrStrategyStatus({
    totalCompletedTrades,
    netRealizedPnl,
    profitFactor,
    maxDrawdownPct,
    consecutiveLosses,
    isSpotSupported: bot.strategy !== 'FUTURES_GRID',
    hasIncompleteData: rec.unmatchedExitOrderIds.length > 0,
  });

  return {
    botId: bot.id,
    botName: bot.name,
    pair: bot.pair,
    strategy: bot.strategy,
    mode: bot.mode || 'PAPER',
    status: bot.status,
    dataCategory,
    totalCompletedTrades,
    winningTrades,
    losingTrades,
    winRate,
    grossProfit: roundDec(grossProfit, 4),
    grossLoss: roundDec(grossLoss, 4),
    tradingFees: roundDec(tradingFees, 4),
    slippageCost: roundDec(slippageCost, 4),
    netRealizedPnl: roundDec(netRealizedPnl, 4),
    unrealizedPnl: roundDec(unrealizedPnl, 4),
    realizedPartialPnl: roundDec(realizedPartialPnl, 4),
    partialOpenPositions,
    totalAllocatedCapital,
    availableCapital,
    reservedCapital,
    maxDrawdownPct,
    maxDrawdownUsd,
    averageWinningTrade,
    averageLosingTrade,
    profitFactor,
    consecutiveWins,
    consecutiveLosses,
    currentConsecutiveWins: currentWinStreak,
    currentConsecutiveLosses: currentLossStreak,
    totalTradingDurationMs,
    excludedOpenOrdersCount: rec.excludedOpenOrdersCount,
    excludedCanceledExpiredCount: rec.excludedCanceledExpiredCount,
    buyEntriesCount: rec.buyEntriesCount,
    completedTrades: completed,
    equityCurve,
    validationStatus: val.status,
    validationReasons: val.reasons,
    insufficientDataReasons: val.insufficientDataReasons,
  };
}

export function buildAllBotsPerformanceReports(params: {
  bots: BotModel[];
  orders: Order[];
  wallet?: WalletAccount;
  tickers?: CryptoTicker[];
  dateRange?: PerformanceDateRange;
  dataCategory?: DataSourceCategory;
  now?: Date;
}): BotPerformanceReport[] {
  return params.bots.map((bot) =>
    calculateBotPerformanceReport({
      bot,
      orders: params.orders,
      wallet: params.wallet,
      tickers: params.tickers,
      dateRange: params.dateRange,
      dataCategory: params.dataCategory,
      now: params.now,
    })
  );
}

/**
 * Analyzes every supported Crypto Spot strategy independently across actual completed Paper trades.
 * Never fabricates strategies, results, or premature profit conclusions.
 */
export function buildStrategyValidationReports(params: {
  bots: BotModel[];
  orders: Order[];
  wallet?: WalletAccount;
  tickers?: CryptoTicker[];
  dateRange?: PerformanceDateRange;
  dataCategory?: DataSourceCategory;
  now?: Date;
}): StrategyValidationReport[] {
  const {
    bots,
    orders,
    tickers = [],
    dateRange,
    dataCategory = 'PAPER_TRADING',
    now = new Date(),
  } = params;

  const extraStrategies: StrategyType[] = Array.from(
    new Set(
      bots
        .map((b) => b.strategy)
        .filter((s) => !SUPPORTED_SPOT_STRATEGIES.includes(s))
    )
  );
  const strategyList: StrategyType[] = [...SUPPORTED_SPOT_STRATEGIES, ...extraStrategies];

  return strategyList.map((strategy) => {
    const stratBots = bots.filter((b) => b.strategy === strategy);
    const isSpotSupported = strategy !== 'FUTURES_GRID';

    const botReports = stratBots.map((bot) =>
      calculateBotPerformanceReport({
        bot,
        orders,
        wallet: params.wallet,
        tickers,
        dateRange,
        dataCategory,
        now,
      })
    );

    const allCompleted = botReports
      .flatMap((r) => r.completedTrades)
      .sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt));

    let winningTrades = 0;
    let losingTrades = 0;
    let grossProfit = 0;
    let grossLoss = 0;
    let netWinningProfitSum = 0;
    let netLosingLossSum = 0;
    let tradingFees = 0;
    let slippageCost = 0;
    let netRealizedPnl = 0;
    let totalTradingDurationMs = 0;
    let consecutiveWins = 0;
    let consecutiveLosses = 0;
    let curW = 0;
    let curL = 0;

    for (const t of allCompleted) {
      if (t.grossPnlBeforeCosts >= 0) grossProfit = addDec(grossProfit, t.grossPnlBeforeCosts, 8);
      else grossLoss = addDec(grossLoss, Math.abs(t.grossPnlBeforeCosts), 8);
      tradingFees = addDec(tradingFees, t.totalFees, 8);
      slippageCost = addDec(slippageCost, t.slippageCostUsdt, 8);
      netRealizedPnl = addDec(netRealizedPnl, t.netRealizedPnl, 8);
      totalTradingDurationMs += t.durationMs;

      if (t.netRealizedPnl > 0) {
        winningTrades += 1;
        netWinningProfitSum = addDec(netWinningProfitSum, t.netRealizedPnl, 8);
        curW += 1;
        curL = 0;
        if (curW > consecutiveWins) consecutiveWins = curW;
      } else {
        losingTrades += 1;
        netLosingLossSum = addDec(netLosingLossSum, Math.abs(t.netRealizedPnl), 8);
        curL += 1;
        curW = 0;
        if (curL > consecutiveLosses) consecutiveLosses = curL;
      }
    }

    const totalCompletedTrades = allCompleted.length;
    const winRate =
      totalCompletedTrades > 0
        ? roundDec((winningTrades / totalCompletedTrades) * 100, 2)
        : null;
    const averageWinningTrade =
      winningTrades > 0 ? roundDec(netWinningProfitSum / winningTrades, 4) : 0;
    const averageLosingTrade =
      losingTrades > 0 ? roundDec(netLosingLossSum / losingTrades, 4) : 0;
    const profitFactor =
      totalCompletedTrades === 0
        ? null
        : netLosingLossSum > EPSILON
        ? roundDec(netWinningProfitSum / netLosingLossSum, 4)
        : netWinningProfitSum > EPSILON
        ? Infinity
        : 0;

    const totalAllocatedCapital = roundDec(
      stratBots.reduce((s, b) => addDec(s, b.config?.investmentAmount || 0, 8), 0),
      2
    );
    const unrealizedPnl = roundDec(
      botReports.reduce((s, r) => addDec(s, r.unrealizedPnl, 8), 0),
      4
    );
    const realizedPartialPnl = roundDec(
      botReports.reduce((s, r) => addDec(s, r.realizedPartialPnl, 8), 0),
      4
    );

    const { maxDrawdownPct, maxDrawdownUsd } = buildEquityCurveFromTrades(
      allCompleted,
      totalAllocatedCapital > 0 ? totalAllocatedCapital : 100
    );

    // Consistency check across 7D / 30D / 60D / 90D windows
    const computeWindow = (days: number): { netPnl: number | null; count: number } => {
      const winCutoff = now.getTime() - days * 86_400_000;
      const inWin = stratBots
        .flatMap((bot) =>
          reconstructBotTradeCycles({
            bot,
            orders,
            tickers,
            dataCategory,
            now,
          }).completedTrades
        )
        .filter((t) => {
          const ms = Date.parse(t.closedAt);
          return Number.isFinite(ms) && ms >= winCutoff && ms <= now.getTime();
        });
      if (inWin.length === 0) return { netPnl: null, count: 0 };
      const sum = inWin.reduce((acc, t) => addDec(acc, t.netRealizedPnl, 8), 0);
      return { netPnl: roundDec(sum, 2), count: inWin.length };
    };

    const w7 = computeWindow(7);
    const w30 = computeWindow(30);
    const w60 = computeWindow(60);
    const w90 = computeWindow(90);

    const hasIncompleteData = botReports.some((r) =>
      r.insufficientDataReasons.some((msg) => msg.toLowerCase().includes('incomplete'))
    );

    const val = classifyBotOrStrategyStatus({
      totalCompletedTrades,
      netRealizedPnl,
      profitFactor,
      maxDrawdownPct,
      consecutiveLosses,
      isSpotSupported,
      hasIncompleteData,
    });

    return {
      strategy,
      label: STRATEGY_DISPLAY_LABELS[strategy] || strategy,
      isSpotSupported,
      botsCount: stratBots.length,
      totalCompletedTrades,
      winningTrades,
      losingTrades,
      winRate,
      grossProfit: roundDec(grossProfit, 4),
      grossLoss: roundDec(grossLoss, 4),
      tradingFees: roundDec(tradingFees, 4),
      slippageCost: roundDec(slippageCost, 4),
      netRealizedPnl: roundDec(netRealizedPnl, 4),
      unrealizedPnl,
      realizedPartialPnl,
      totalAllocatedCapital,
      maxDrawdownPct,
      maxDrawdownUsd,
      averageWinningTrade,
      averageLosingTrade,
      profitFactor,
      consecutiveWins,
      consecutiveLosses,
      totalTradingDurationMs,
      validationStatus: val.status,
      classification: val.classification,
      reasons: val.reasons,
      insufficientDataReasons: val.insufficientDataReasons,
      periodConsistency: {
        netPnl7d: w7.netPnl,
        trades7d: w7.count,
        netPnl30d: w30.netPnl,
        trades30d: w30.count,
        netPnl60d: w60.netPnl,
        trades60d: w60.count,
        netPnl90d: w90.netPnl,
        trades90d: w90.count,
      },
    };
  });
}

/**
 * Only returns a "best validated strategy" when at least one Spot strategy achieves
 * POSITIVE PERFORMANCE with sufficient completed Paper Trading samples. Otherwise returns null.
 */
export function findBestValidatedStrategy(
  reports: StrategyValidationReport[]
): StrategyValidationReport | null {
  const candidates = reports.filter(
    (r) =>
      r.isSpotSupported &&
      r.validationStatus === 'POSITIVE PERFORMANCE' &&
      r.totalCompletedTrades >= MIN_VALIDATED_COMPLETED_TRADES &&
      r.netRealizedPnl > 0
  );
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => b.netRealizedPnl - a.netRealizedPnl)[0];
}

/**
 * Read-only Data Integrity & Reconciliation Audit.
 * Detects and reports issues without modifying historical records, orders, or bot counters.
 */
export function runDataIntegrityCheck(params: {
  bots: BotModel[];
  orders: Order[];
  wallet?: WalletAccount | null;
  tickers?: CryptoTicker[];
  now?: Date;
}): DataIntegrityReport {
  const { bots, orders, wallet = null, tickers = [], now = new Date() } = params;
  const issues: IntegrityIssue[] = [];

  // 1. Check duplicate Order IDs
  const seenOrderIds = new Map<string, number>();
  let duplicateOrdersCount = 0;
  let incompleteOrdersCount = 0;

  for (const ord of orders) {
    if (!ord || !ord.id) {
      incompleteOrdersCount += 1;
      issues.push({
        code: 'INCOMPLETE_ORDER_DATA',
        severity: 'ERROR',
        message: 'Encountered order record missing required order ID.',
      });
      continue;
    }
    const prev = seenOrderIds.get(ord.id) || 0;
    seenOrderIds.set(ord.id, prev + 1);
    if (prev === 1) {
      duplicateOrdersCount += 1;
      issues.push({
        code: 'DUPLICATE_ORDER_ID',
        severity: 'ERROR',
        message: `Duplicate order ID detected: ${ord.id} (${ord.symbol}).`,
        orderId: ord.id,
        botId: ord.botId,
      });
    }

    if (ord.status === 'FILLED' || ord.status === 'PARTIALLY_FILLED') {
      const filledQty = getEffectiveFilledQty(ord);
      if (
        !ord.symbol ||
        !ord.timestamp ||
        !Number.isFinite(ord.price) ||
        ord.price <= 0 ||
        filledQty <= EPSILON
      ) {
        incompleteOrdersCount += 1;
        issues.push({
          code: 'INCOMPLETE_ORDER_DATA',
          severity: 'ERROR',
          message: `Executed order ${ord.id} has incomplete price/quantity/symbol/timestamp fields.`,
          orderId: ord.id,
          botId: ord.botId,
        });
      }
    }
  }

  // 2. Check missing entry / exit records per bot/symbol from chronological filled orders
  let unmatchedExitOrdersCount = 0;
  const groupedByBotAndSymbol = new Map<string, Order[]>();
  const uniqueOrders: Order[] = [];
  const dedupeSet = new Set<string>();
  for (const o of orders) {
    if (!o?.id || dedupeSet.has(o.id)) continue;
    dedupeSet.add(o.id);
    uniqueOrders.push(o);
  }
  for (const o of uniqueOrders) {
    if (o.status !== 'FILLED' && o.status !== 'PARTIALLY_FILLED') continue;
    const key = `${o.botId || 'manual'}__${o.symbol}`;
    const list = groupedByBotAndSymbol.get(key) || [];
    list.push(o);
    groupedByBotAndSymbol.set(key, list);
  }

  for (const [key, list] of groupedByBotAndSymbol.entries()) {
    list.sort((a, b) => getOrderTimestampMs(a) - getOrderTimestampMs(b));
    let runningPosQty = 0;
    for (const o of list) {
      const qty = getEffectiveFilledQty(o);
      if (o.side === 'BUY') {
        runningPosQty = addDec(runningPosQty, qty, 8);
      } else if (o.side === 'SELL') {
        if (qty > runningPosQty + 1e-6) {
          unmatchedExitOrdersCount += 1;
          issues.push({
            code: 'MISSING_ENTRY_RECORD',
            severity: 'ERROR',
            message: `SELL order ${o.id} (${o.symbol}, qty ${qty}) has no matching prior BUY entry (available tracked qty: ${runningPosQty}).`,
            orderId: o.id,
            botId: o.botId,
            expected: qty,
            actual: runningPosQty,
          });
        }
        runningPosQty = Math.max(0, subDec(runningPosQty, qty, 8));
      }
    }
    if (runningPosQty > 1e-6) {
      const [botIdPart, sym] = key.split('__');
      const owningBot = bots.find((b) => b.id === botIdPart);
      if (owningBot && (!owningBot.openPosition || owningBot.openPosition.quantity <= EPSILON)) {
        issues.push({
          code: 'MISSING_EXIT_RECORD',
          severity: 'WARN',
          message: `Open BUY inventory (${runningPosQty} ${sym}) in order history has no closing SELL record or active bot openPosition.`,
          botId: owningBot.id,
          expected: runningPosQty,
          actual: 0,
        });
      }
    }
  }

  // 3. Wallet ledger reconciliation & duplicate fill keys / unmatched fees
  let walletReconciliationStatus: DataIntegrityReport['walletReconciliationStatus'] = 'NO_WALLET';
  let unresolvedDiscrepanciesCount = 0;
  let ledgerEntriesCount = 0;

  if (wallet) {
    ledgerEntriesCount = wallet.ledger.length;
    const seenTxKeys = new Set<string>();
    const ledgerFeeByOrder = new Map<string, number>();

    for (const entry of wallet.ledger) {
      if (entry.idempotencyKey) {
        if (seenTxKeys.has(entry.idempotencyKey)) {
          issues.push({
            code: 'DUPLICATE_FILL_KEY',
            severity: 'ERROR',
            message: `Duplicate wallet ledger idempotency key detected: ${entry.idempotencyKey}.`,
            txId: entry.txId,
            orderId: entry.orderId,
            botId: entry.botId,
          });
        }
        seenTxKeys.add(entry.idempotencyKey);
      }
      if ((entry.type === 'BUY_FEE' || entry.type === 'SELL_FEE') && entry.orderId) {
        ledgerFeeByOrder.set(
          entry.orderId,
          addDec(ledgerFeeByOrder.get(entry.orderId) || 0, Math.abs(entry.fee ?? entry.cashDelta ?? 0), 8)
        );
      }
    }

    // Unmatched fee checks for orders present in ledger
    for (const ord of uniqueOrders) {
      if (!ord.id || !ledgerFeeByOrder.has(ord.id)) continue;
      const ledgerFee = ledgerFeeByOrder.get(ord.id) || 0;
      const ordFee = Number(ord.fee || 0);
      if (Math.abs(subDec(ledgerFee, ordFee, 8)) > 0.01) {
        issues.push({
          code: 'UNMATCHED_FEE',
          severity: 'ERROR',
          message: `Order ${ord.id} recorded fee ($${ordFee.toFixed(4)}) diverges from wallet ledger fee ($${ledgerFee.toFixed(4)}).`,
          orderId: ord.id,
          botId: ord.botId,
          expected: ledgerFee,
          actual: ordFee,
        });
      }
    }

    const recon = reconcileWalletAccount({
      wallet,
      orders: uniqueOrders,
      bots,
      tickers,
      now,
    });
    walletReconciliationStatus = recon.status;

    for (const disc of recon.discrepancies) {
      if (disc.severity === 'INFO') continue;
      unresolvedDiscrepanciesCount += 1;
      issues.push({
        code:
          disc.code === 'REALIZED_PNL_MISMATCH'
            ? 'ORDER_LEDGER_PNL_MISMATCH'
            : disc.code === 'CASH_LEDGER_MISMATCH' || disc.code === 'AVAILABLE_PLUS_RESERVED_MISMATCH'
            ? 'UNEXPLAINED_WALLET_DELTA'
            : 'LEDGER_BALANCE_MISMATCH',
        severity: disc.severity,
        message: disc.message,
        expected: disc.expected,
        actual: disc.actual,
        orderId: disc.relatedOrderIds[0],
        botId: disc.relatedBotIds[0],
        txId: disc.relatedTransactionIds[0],
      });
    }
  }

  // 4. Bot counter divergence diagnostic (read-only; NEVER auto-fixes)
  for (const bot of bots) {
    if ((bot.mode || 'PAPER') !== 'PAPER') continue;
    const report = calculateBotPerformanceReport({
      bot,
      orders: uniqueOrders,
      wallet: wallet || undefined,
      tickers,
      dataCategory: 'PAPER_TRADING',
      now,
    });
    const closedTotalFromTrades = addDec(report.netRealizedPnl, report.realizedPartialPnl, 8);
    if (
      (bot.winCount > 0 || bot.lossCount > 0 || Math.abs(bot.totalPnL) > 0.05) &&
      (Math.abs(subDec(bot.totalPnL, closedTotalFromTrades, 8)) > 0.25 ||
        Math.abs(bot.winCount - report.winningTrades) > 0 ||
        Math.abs(bot.lossCount - report.losingTrades) > 0)
    ) {
      issues.push({
        code: 'BOT_COUNTER_DIVERGENCE',
        severity: 'WARN',
        message: `Bot "${bot.name}" stored summary (${bot.winCount}W/${bot.lossCount}L, $${bot.totalPnL.toFixed(2)}) differs from reconstructed Paper orders (${report.winningTrades}W/${report.losingTrades}L, $${closedTotalFromTrades.toFixed(2)}); preserved untouched.`,
        botId: bot.id,
        expected: closedTotalFromTrades,
        actual: bot.totalPnL,
      });
    }
  }

  const hasErrorsOrWarnings = issues.some((i) => i.severity === 'ERROR' || i.severity === 'WARN');

  return {
    status: hasErrorsOrWarnings ? 'ISSUES_DETECTED' : 'CLEAN',
    checkedAt: now.toISOString(),
    issues,
    walletReconciliationStatus,
    summary: {
      totalOrdersInspected: orders.length,
      duplicateOrdersCount,
      unmatchedExitOrdersCount,
      incompleteOrdersCount,
      ledgerEntriesCount,
      unresolvedDiscrepanciesCount,
    },
  };
}
