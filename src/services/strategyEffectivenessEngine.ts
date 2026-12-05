import {
  AiBotDraft,
  BotConfig,
  BotModel,
  CryptoTicker,
  IsolatedTestWalletState,
  Mode,
  Order,
  StrategyType,
} from '../types/trading';
import { computeFuturesUnrealizedPnl } from './futuresPaperEngine';

export type EffectivenessMetric = 'net_pnl_usd' | 'roi_percent' | 'win_rate' | 'profit_factor';
export type EffectivenessMarketScope = 'ALL' | 'FUTURES' | 'SPOT';
export type EffectivenessDataSource = 'MAIN_BOTS' | 'TEST_WALLET';

export type EffectivenessTier =
  | 'ELITE'
  | 'PROFITABLE'
  | 'BREAKEVEN'
  | 'UNDERPERFORMING'
  | 'NO_TRADES';

export interface StrategyEffectivenessCell {
  strategy: StrategyType;
  strategyLabel: string;
  pair: string;
  hasData: boolean;
  botCount: number;
  runningCount: number;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  netPnlUsd: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  allocatedCapital: number;
  roiPercent: number;
  avgTradePnl: number;
  value: number | null;
  /** Normalized intensity in [-1, 1] for diverging metrics (PnL, ROI) or [0, 1] for Win Rate / Profit Factor */
  intensity: number;
  isTopCell: boolean;
  isWorstCell: boolean;
  bestBotId: string | null;
  bestBotName: string | null;
  bestConfigSummary: string;
  bestConfig: BotConfig | null;
}

export interface StrategyEffectivenessRowSummary {
  strategy: StrategyType;
  strategyLabel: string;
  botCount: number;
  runningCount: number;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  profitFactor: number;
  netPnlUsd: number;
  roiPercent: number;
  allocatedCapital: number;
}

export interface PairEffectivenessColSummary {
  pair: string;
  botCount: number;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  profitFactor: number;
  netPnlUsd: number;
  roiPercent: number;
  allocatedCapital: number;
}

export interface BotConfigurationRank {
  botId: string;
  botName: string;
  pair: string;
  strategy: StrategyType;
  strategyLabel: string;
  mode: Mode;
  status: BotModel['status'];
  marketType: 'FUTURES' | 'SPOT';
  configSummary: string;
  leverageLabel: string;
  tpSlLabel: string;
  trailingLabel: string;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  netPnlUsd: number;
  allocatedCapital: number;
  roiPercent: number;
  effectivenessTier: EffectivenessTier;
  config: BotConfig;
  cloneDraft: AiBotDraft;
}

export interface StrategyEffectivenessReport {
  metric: EffectivenessMetric;
  modeFilter: 'ALL' | Mode;
  marketScope: EffectivenessMarketScope;
  dataSource: EffectivenessDataSource;
  strategies: StrategyEffectivenessRowSummary[];
  pairs: PairEffectivenessColSummary[];
  cells: StrategyEffectivenessCell[];
  cellMap: Record<string, StrategyEffectivenessCell>;
  botRankings: BotConfigurationRank[];
  topBot: BotConfigurationRank | null;
  weakestBot: BotConfigurationRank | null;
  topPair: PairEffectivenessColSummary | null;
  topStrategy: StrategyEffectivenessRowSummary | null;
  topCell: StrategyEffectivenessCell | null;
  totalBotsCount: number;
  totalSettledTrades: number;
  totalWins: number;
  totalLosses: number;
  overallWinRate: number;
  totalNetPnlUsd: number;
  totalAllocatedCapital: number;
  overallRoiPercent: number;
  overallProfitFactor: number;
  domainMin: number;
  domainMax: number;
}

export const ALL_STRATEGY_ORDER: StrategyType[] = [
  'FUTURES_GRID',
  'REAL_SMART_CONFLUENCE',
  'DCA',
  'GRID',
  'AI_ADAPTIVE',
  'RSI_MOMENTUM',
  'MACD_CROSS',
  'SCALP',
  'TRADINGVIEW_WEBHOOK',
];

export const STRATEGY_DISPLAY_NAMES: Record<StrategyType, string> = {
  FUTURES_GRID: 'Futures Leverage Grid',
  REAL_SMART_CONFLUENCE: 'Smart Confluence',
  DCA: 'Martingale DCA',
  GRID: 'Spot Grid',
  AI_ADAPTIVE: 'AI Adaptive',
  RSI_MOMENTUM: 'RSI Momentum',
  MACD_CROSS: 'MACD Crossover',
  SCALP: 'Intraday Scalp',
  TRADINGVIEW_WEBHOOK: 'TradingView Webhook',
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round2(val: number): number {
  return Number((Number.isFinite(val) ? val : 0).toFixed(2));
}

export function formatBotConfigLabels(bot: BotModel): {
  leverageLabel: string;
  tpSlLabel: string;
  trailingLabel: string;
  summary: string;
} {
  const cfg = bot.config || { investmentAmount: 500 };
  const isFutures = bot.strategy === 'FUTURES_GRID';

  const leverageLabel = isFutures
    ? `${cfg.leverage || 3}x ${cfg.futuresSide || 'AUTO'} · ${cfg.marginType || 'ISOLATED'}`
    : bot.strategy === 'GRID'
    ? `${cfg.gridCount || 8} Grids`
    : bot.strategy === 'DCA'
    ? `${cfg.maxSafetyOrders || 3} SO · -${cfg.priceDeviation || 2}%`
    : 'Spot 1x';

  const tpVal = isFutures
    ? cfg.multiTpEnabled
      ? `${cfg.tp1Percent ?? 3}/${cfg.tp2Percent ?? 6}/${cfg.tp3Percent ?? cfg.takeProfitPercent ?? 10}%`
      : `${cfg.takeProfitPercent ?? 6}%`
    : `${cfg.takeProfitPercent ?? 2.5}%`;

  const slVal =
    (cfg.stopLossPercent ?? 0) <= 0 ? '0% Hold' : `-${cfg.stopLossPercent}% SL`;

  const tpSlLabel = `TP ${tpVal} · ${slVal}`;

  const trailingLabel = cfg.trailingStopEnabled
    ? `Trail ${cfg.trailingStopPercent ?? (isFutures ? 0.6 : 1.2)}%`
    : 'Trail OFF';

  return {
    leverageLabel,
    tpSlLabel,
    trailingLabel,
    summary: `${leverageLabel} · ${tpSlLabel} · ${trailingLabel}`,
  };
}

export function buildCloneDraftFromBot(bot: BotModel, roiPercent: number, winRate: number): AiBotDraft {
  const cfg = bot.config || { investmentAmount: 500 };
  const safePair = typeof bot.pair === 'string' && bot.pair ? bot.pair : 'BTC/USDT';
  const safeStrategy: StrategyType = bot.strategy || 'GRID';
  const safeStrategyName = STRATEGY_DISPLAY_NAMES[safeStrategy] || safeStrategy;
  const safeBotName = typeof bot.name === 'string' && bot.name ? bot.name : 'Strategy Bot';
  return {
    name: `${safePair.split('/')[0]} ${safeStrategyName} Clone`,
    symbol: safePair,
    strategy: safeStrategy,
    targetMode: bot.mode || 'PAPER',
    investmentAmount: cfg.investmentAmount,
    lowerPrice: cfg.lowerPrice,
    upperPrice: cfg.upperPrice,
    gridCount: cfg.gridCount,
    spacing: cfg.spacing,
    trailingUpGridEnabled: cfg.trailingUpGridEnabled,
    baseOrderSize: cfg.baseOrderSize,
    safetyOrderSize: cfg.safetyOrderSize,
    maxSafetyOrders: cfg.maxSafetyOrders,
    priceDeviation: cfg.priceDeviation,
    rsiPeriod: cfg.rsiPeriod,
    rsiBuyThreshold: cfg.rsiBuyThreshold,
    rsiSellThreshold: cfg.rsiSellThreshold,
    leverage: cfg.leverage,
    futuresSide: cfg.futuresSide,
    marginType: cfg.marginType,
    multiTpEnabled: cfg.multiTpEnabled,
    tp1Percent: cfg.tp1Percent,
    tp2Percent: cfg.tp2Percent,
    tp3Percent: cfg.tp3Percent,
    tp1ClosePercent: cfg.tp1ClosePercent,
    tp2ClosePercent: cfg.tp2ClosePercent,
    moveSlOnTp1: cfg.moveSlOnTp1,
    takeProfitPercent: cfg.takeProfitPercent,
    stopLossPercent: cfg.stopLossPercent,
    trailingStopEnabled: cfg.trailingStopEnabled,
    trailingStopPercent: cfg.trailingStopPercent,
    rationale: `Cloned from top-performing "${safeBotName}" (${roiPercent >= 0 ? '+' : ''}${roiPercent.toFixed(1)}% ROI · ${winRate.toFixed(0)}% Win Rate).`,
  };
}

function classifyEffectivenessTier(
  tradesCount: number,
  netPnlUsd: number,
  profitFactor: number,
  roiPercent: number
): EffectivenessTier {
  if (tradesCount === 0 && Math.abs(netPnlUsd) < 0.01) return 'NO_TRADES';
  if (netPnlUsd > 0 && profitFactor >= 1.5 && roiPercent >= 2.0) return 'ELITE';
  if (netPnlUsd > 0) return 'PROFITABLE';
  if (Math.abs(netPnlUsd) < 0.5) return 'BREAKEVEN';
  return 'UNDERPERFORMING';
}

function computeBotStats(
  bot: BotModel,
  botOrders: Order[],
  tickers: CryptoTicker[],
  includeUnrealized: boolean
): {
  tradesCount: number;
  winCount: number;
  lossCount: number;
  grossProfit: number;
  grossLoss: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  netPnlUsd: number;
  allocatedCapital: number;
  winRate: number;
  profitFactor: number;
  roiPercent: number;
} {
  const closedOrders = botOrders.filter(
    (o) =>
      o.status === 'FILLED' &&
      (o.outcome === 'WIN' || o.outcome === 'LOSS' || (typeof o.pnl === 'number' && Math.abs(o.pnl) > 1e-8))
  );

  let winCount = 0;
  let lossCount = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let realizedFromOrders = 0;

  for (const ord of closedOrders) {
    const p = Number(ord.pnl || 0);
    realizedFromOrders += p;
    if (ord.outcome === 'WIN' || (ord.outcome !== 'LOSS' && p > 0)) {
      winCount += 1;
      if (p > 0) grossProfit += p;
    } else if (ord.outcome === 'LOSS' || p < 0) {
      lossCount += 1;
      if (p < 0) grossLoss += Math.abs(p);
    }
  }

  // Fallback to bot summary counters if historical orders aren't present in memory
  const hasOrderCounts = winCount + lossCount > 0;
  if (!hasOrderCounts) {
    winCount = bot.winCount || 0;
    lossCount = bot.lossCount || 0;
    const totalPnl = Number(bot.totalPnL || 0);
    if (totalPnl > 0) grossProfit = totalPnl;
    else if (totalPnl < 0) grossLoss = Math.abs(totalPnl);
  }

  const tradesCount = hasOrderCounts
    ? winCount + lossCount
    : Math.max(bot.tradesExecuted || 0, winCount + lossCount);

  const realizedPnlUsd = hasOrderCounts ? realizedFromOrders : Number(bot.totalPnL || 0);

  let unrealizedPnlUsd = 0;
  if (includeUnrealized) {
    const ticker = tickers.find((t) => t.symbol === bot.pair);
    if (bot.futuresPosition && bot.futuresPosition.quantity > 1e-8) {
      const mark = ticker?.price || bot.futuresPosition.bestPrice || bot.futuresPosition.entryPrice;
      unrealizedPnlUsd = computeFuturesUnrealizedPnl(
        {
          ...bot.futuresPosition,
          entryFee: bot.futuresPosition.entryFee ?? 0,
        },
        mark
      ).unrealizedPnl;
    } else if (bot.openPosition && bot.openPosition.quantity > 1e-8) {
      const mark = ticker?.price || bot.openPosition.entryPrice;
      unrealizedPnlUsd =
        (mark - bot.openPosition.entryPrice) * bot.openPosition.quantity -
        (bot.openPosition.entryFee || 0);
    }
  }

  const netPnlUsd = realizedPnlUsd + unrealizedPnlUsd;
  const allocatedCapital = Math.max(50, Number(bot.config?.investmentAmount || 500));
  const settled = winCount + lossCount;
  const winRate = settled > 0 ? (winCount / settled) * 100 : 0;

  let profitFactor = 0;
  if (grossLoss > 0.001) {
    profitFactor = clamp(grossProfit / grossLoss, 0, 9.99);
  } else if (grossProfit > 0.001) {
    profitFactor = 4.0; // Pure winners without realized loss capped cleanly for matrix scale
  }

  const roiPercent = (netPnlUsd / allocatedCapital) * 100;

  return {
    tradesCount,
    winCount,
    lossCount,
    grossProfit: round2(grossProfit),
    grossLoss: round2(grossLoss),
    realizedPnlUsd: round2(realizedPnlUsd),
    unrealizedPnlUsd: round2(unrealizedPnlUsd),
    netPnlUsd: round2(netPnlUsd),
    allocatedCapital: round2(allocatedCapital),
    winRate: round2(winRate),
    profitFactor: round2(profitFactor),
    roiPercent: round2(roiPercent),
  };
}

export function buildStrategyEffectivenessReport(params: {
  bots: BotModel[];
  orders?: Order[];
  tickers?: CryptoTicker[];
  testWalletState?: IsolatedTestWalletState;
  dataSource?: EffectivenessDataSource;
  modeFilter?: 'ALL' | Mode;
  marketScope?: EffectivenessMarketScope;
  metric?: EffectivenessMetric;
  includeUnrealized?: boolean;
  showAllStrategies?: boolean;
  searchQuery?: string;
}): StrategyEffectivenessReport {
  const {
    bots,
    orders = [],
    tickers = [],
    testWalletState,
    dataSource = 'MAIN_BOTS',
    modeFilter = 'ALL',
    marketScope = 'ALL',
    metric = 'net_pnl_usd',
    includeUnrealized = true,
    showAllStrategies = false,
    searchQuery = '',
  } = params;

  const activeBotsPool = (
    dataSource === 'TEST_WALLET' && testWalletState ? testWalletState.bots : bots || []
  ).filter(Boolean);
  const activeOrdersPool = (
    dataSource === 'TEST_WALLET' && testWalletState ? testWalletState.orders : orders || []
  ).filter(Boolean);

  const query = searchQuery.trim().toLowerCase();

  // Filter bots by mode, market scope, and search
  const filteredBots = activeBotsPool.filter((bot) => {
    const botMode = bot.mode || 'PAPER';
    if (dataSource === 'MAIN_BOTS' && modeFilter !== 'ALL' && botMode !== modeFilter) return false;
    if (marketScope === 'FUTURES' && bot.strategy !== 'FUTURES_GRID') return false;
    if (marketScope === 'SPOT' && bot.strategy === 'FUTURES_GRID') return false;
    if (query) {
      const stratName = STRATEGY_DISPLAY_NAMES[bot.strategy] || String(bot.strategy || '');
      const matches =
        String(bot.pair || '').toLowerCase().includes(query) ||
        String(bot.name || '').toLowerCase().includes(query) ||
        String(bot.strategy || '').toLowerCase().includes(query) ||
        stratName.toLowerCase().includes(query);
      if (!matches) return false;
    }
    return true;
  });

  // Group orders by botId
  const ordersByBot = new Map<string, Order[]>();
  for (const ord of activeOrdersPool) {
    if (!ord.botId) continue;
    const arr = ordersByBot.get(ord.botId) || [];
    arr.push(ord);
    ordersByBot.set(ord.botId, arr);
  }

  // Compute BotConfigurationRank for every filtered bot
  const botRankings: BotConfigurationRank[] = filteredBots.map((bot, idx) => {
    const safeBotId = typeof bot.id === 'string' && bot.id ? bot.id : `bot_rank_${idx}`;
    const safeBotName = typeof bot.name === 'string' && bot.name ? bot.name : 'Strategy Bot';
    const safePair = typeof bot.pair === 'string' && bot.pair ? bot.pair : 'BTC/USDT';
    const safeStrategy: StrategyType = bot.strategy || 'GRID';
    const botOrders = ordersByBot.get(safeBotId) || [];
    const stats = computeBotStats(bot, botOrders, tickers, includeUnrealized);
    const labels = formatBotConfigLabels(bot);
    const tier = classifyEffectivenessTier(
      stats.tradesCount,
      stats.netPnlUsd,
      stats.profitFactor,
      stats.roiPercent
    );
    return {
      botId: safeBotId,
      botName: safeBotName,
      pair: safePair,
      strategy: safeStrategy,
      strategyLabel: STRATEGY_DISPLAY_NAMES[safeStrategy] || safeStrategy,
      mode: bot.mode || 'PAPER',
      status: bot.status || 'PAUSED',
      marketType: safeStrategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT',
      configSummary: labels.summary,
      leverageLabel: labels.leverageLabel,
      tpSlLabel: labels.tpSlLabel,
      trailingLabel: labels.trailingLabel,
      tradesCount: stats.tradesCount,
      winCount: stats.winCount,
      lossCount: stats.lossCount,
      winRate: stats.winRate,
      grossProfit: stats.grossProfit,
      grossLoss: stats.grossLoss,
      profitFactor: stats.profitFactor,
      realizedPnlUsd: stats.realizedPnlUsd,
      unrealizedPnlUsd: stats.unrealizedPnlUsd,
      netPnlUsd: stats.netPnlUsd,
      allocatedCapital: stats.allocatedCapital,
      roiPercent: stats.roiPercent,
      effectivenessTier: tier,
      config: bot.config || { investmentAmount: 500 },
      cloneDraft: buildCloneDraftFromBot(bot, stats.roiPercent, stats.winRate),
    };
  });

  // Sort rankings by active metric (with settled bots prioritized over 0-trade bots on tie)
  botRankings.sort((a, b) => {
    const scoreOf = (r: BotConfigurationRank) => {
      if (metric === 'roi_percent') return r.roiPercent;
      if (metric === 'win_rate') return r.tradesCount > 0 ? r.winRate : -1;
      if (metric === 'profit_factor') return r.tradesCount > 0 ? r.profitFactor : -1;
      return r.netPnlUsd;
    };
    const diff = scoreOf(b) - scoreOf(a);
    if (Math.abs(diff) > 1e-6) return diff;
    return b.netPnlUsd - a.netPnlUsd || b.tradesCount - a.tradesCount;
  });

  // Collect active pairs
  const pairSet = new Set<string>();
  botRankings.forEach((b) => pairSet.add(b.pair));

  const pairsList: PairEffectivenessColSummary[] = Array.from(pairSet).map((pair) => {
    const group = botRankings.filter((b) => b.pair === pair);
    const botCount = group.length;
    const tradesCount = group.reduce((s, r) => s + r.tradesCount, 0);
    const winCount = group.reduce((s, r) => s + r.winCount, 0);
    const lossCount = group.reduce((s, r) => s + r.lossCount, 0);
    const grossProfit = group.reduce((s, r) => s + r.grossProfit, 0);
    const grossLoss = group.reduce((s, r) => s + r.grossLoss, 0);
    const netPnlUsd = round2(group.reduce((s, r) => s + r.netPnlUsd, 0));
    const allocatedCapital = round2(group.reduce((s, r) => s + r.allocatedCapital, 0));
    const settled = winCount + lossCount;
    const winRate = settled > 0 ? round2((winCount / settled) * 100) : 0;
    const profitFactor =
      grossLoss > 0.001
        ? round2(clamp(grossProfit / grossLoss, 0, 9.99))
        : grossProfit > 0.001
        ? 4.0
        : 0;
    const roiPercent = allocatedCapital > 0 ? round2((netPnlUsd / allocatedCapital) * 100) : 0;

    return {
      pair,
      botCount,
      tradesCount,
      winCount,
      lossCount,
      winRate,
      profitFactor,
      netPnlUsd,
      roiPercent,
      allocatedCapital,
    };
  });

  // Sort pairs by Net PnL desc, capped cleanly at 10 columns for readability
  pairsList.sort((a, b) => b.netPnlUsd - a.netPnlUsd || b.tradesCount - a.tradesCount);
  const pairs = pairsList.slice(0, 10);

  // Determine strategies to display
  const activeStrategySet = new Set<StrategyType>(botRankings.map((r) => r.strategy));
  const strategiesToShow = ALL_STRATEGY_ORDER.filter((st) => {
    if (marketScope === 'FUTURES' && st !== 'FUTURES_GRID') return false;
    if (marketScope === 'SPOT' && st === 'FUTURES_GRID') return false;
    return showAllStrategies || activeStrategySet.has(st);
  });

  const strategies: StrategyEffectivenessRowSummary[] = strategiesToShow.map((strategy) => {
    const group = botRankings.filter((b) => b.strategy === strategy);
    const botCount = group.length;
    const runningCount = group.filter((b) => b.status === 'RUNNING').length;
    const tradesCount = group.reduce((s, r) => s + r.tradesCount, 0);
    const winCount = group.reduce((s, r) => s + r.winCount, 0);
    const lossCount = group.reduce((s, r) => s + r.lossCount, 0);
    const grossProfit = group.reduce((s, r) => s + r.grossProfit, 0);
    const grossLoss = group.reduce((s, r) => s + r.grossLoss, 0);
    const netPnlUsd = round2(group.reduce((s, r) => s + r.netPnlUsd, 0));
    const allocatedCapital = round2(group.reduce((s, r) => s + r.allocatedCapital, 0));
    const settled = winCount + lossCount;
    const winRate = settled > 0 ? round2((winCount / settled) * 100) : 0;
    const profitFactor =
      grossLoss > 0.001
        ? round2(clamp(grossProfit / grossLoss, 0, 9.99))
        : grossProfit > 0.001
        ? 4.0
        : 0;
    const roiPercent = allocatedCapital > 0 ? round2((netPnlUsd / allocatedCapital) * 100) : 0;

    return {
      strategy,
      strategyLabel: STRATEGY_DISPLAY_NAMES[strategy],
      botCount,
      runningCount,
      tradesCount,
      winCount,
      lossCount,
      winRate,
      profitFactor,
      netPnlUsd,
      roiPercent,
      allocatedCapital,
    };
  });

  strategies.sort((a, b) => b.netPnlUsd - a.netPnlUsd || b.botCount - a.botCount);

  // Build matrix cells for Strategy × Pair
  const rawCells: StrategyEffectivenessCell[] = [];
  for (const row of strategies) {
    for (const col of pairs) {
      const matching = botRankings.filter((b) => b.strategy === row.strategy && b.pair === col.pair);
      const botCount = matching.length;
      const runningCount = matching.filter((b) => b.status === 'RUNNING').length;
      const tradesCount = matching.reduce((s, r) => s + r.tradesCount, 0);
      const winCount = matching.reduce((s, r) => s + r.winCount, 0);
      const lossCount = matching.reduce((s, r) => s + r.lossCount, 0);
      const grossProfit = round2(matching.reduce((s, r) => s + r.grossProfit, 0));
      const grossLoss = round2(matching.reduce((s, r) => s + r.grossLoss, 0));
      const realizedPnlUsd = round2(matching.reduce((s, r) => s + r.realizedPnlUsd, 0));
      const unrealizedPnlUsd = round2(matching.reduce((s, r) => s + r.unrealizedPnlUsd, 0));
      const netPnlUsd = round2(realizedPnlUsd + unrealizedPnlUsd);
      const allocatedCapital = round2(matching.reduce((s, r) => s + r.allocatedCapital, 0));
      const settled = winCount + lossCount;
      const winRate = settled > 0 ? round2((winCount / settled) * 100) : 0;
      const profitFactor =
        grossLoss > 0.001
          ? round2(clamp(grossProfit / grossLoss, 0, 9.99))
          : grossProfit > 0.001
          ? 4.0
          : 0;
      const roiPercent = allocatedCapital > 0 ? round2((netPnlUsd / allocatedCapital) * 100) : 0;
      const avgTradePnl = tradesCount > 0 ? round2(netPnlUsd / tradesCount) : 0;

      const hasData = botCount > 0 && (tradesCount > 0 || Math.abs(netPnlUsd) >= 0.01);
      const value = !hasData
        ? null
        : metric === 'roi_percent'
        ? roiPercent
        : metric === 'win_rate'
        ? winRate
        : metric === 'profit_factor'
        ? profitFactor
        : netPnlUsd;

      const bestBot = matching[0] || null;

      rawCells.push({
        strategy: row.strategy,
        strategyLabel: row.strategyLabel,
        pair: col.pair,
        hasData,
        botCount,
        runningCount,
        tradesCount,
        winCount,
        lossCount,
        winRate,
        grossProfit,
        grossLoss,
        profitFactor,
        netPnlUsd,
        realizedPnlUsd,
        unrealizedPnlUsd,
        allocatedCapital,
        roiPercent,
        avgTradePnl,
        value,
        intensity: 0,
        isTopCell: false,
        isWorstCell: false,
        bestBotId: bestBot ? bestBot.botId : null,
        bestBotName: bestBot ? bestBot.botName : null,
        bestConfigSummary: bestBot ? bestBot.configSummary : 'No bot configured',
        bestConfig: bestBot ? bestBot.config : null,
      });
    }
  }

  // Compute dynamic domain and normalized color intensity across populated cells
  const populatedValues = rawCells
    .filter((c) => c.hasData && c.value !== null)
    .map((c) => c.value as number);

  let domainMin = metric === 'win_rate' ? 0 : metric === 'profit_factor' ? 0 : -50;
  let domainMax = metric === 'win_rate' ? 100 : metric === 'profit_factor' ? 3 : 50;

  if (populatedValues.length > 0) {
    if (metric === 'win_rate') {
      domainMin = 20;
      domainMax = 90;
    } else if (metric === 'profit_factor') {
      domainMin = 0.2;
      domainMax = Math.max(2.5, Math.min(4.0, Math.max(...populatedValues)));
    } else {
      const maxAbs = Math.max(
        metric === 'roi_percent' ? 4 : 20,
        ...populatedValues.map((v) => Math.abs(v))
      );
      domainMin = -round2(maxAbs);
      domainMax = round2(maxAbs);
    }
  }

  let topCell: StrategyEffectivenessCell | null = null;
  let worstCell: StrategyEffectivenessCell | null = null;

  for (const c of rawCells) {
    if (c.hasData && c.value !== null) {
      if (metric === 'win_rate' || metric === 'profit_factor') {
        const span = Math.max(0.01, domainMax - domainMin);
        c.intensity = clamp((c.value - domainMin) / span, 0, 1);
      } else {
        const absMax = Math.max(1e-6, domainMax);
        c.intensity = clamp(c.value / absMax, -1, 1);
      }

      if (!topCell || c.value > (topCell.value ?? -Infinity)) topCell = c;
      if (!worstCell || c.value < (worstCell.value ?? Infinity)) worstCell = c;
    }
  }

  if (topCell) topCell.isTopCell = true;
  if (worstCell && worstCell !== topCell && (worstCell.value ?? 0) < 0) {
    worstCell.isWorstCell = true;
  }

  const cellMap: Record<string, StrategyEffectivenessCell> = {};
  for (const c of rawCells) {
    cellMap[`${c.strategy}__${c.pair}`] = c;
  }

  const totalSettledTrades = botRankings.reduce((s, r) => s + r.tradesCount, 0);
  const totalWins = botRankings.reduce((s, r) => s + r.winCount, 0);
  const totalLosses = botRankings.reduce((s, r) => s + r.lossCount, 0);
  const overallSettled = totalWins + totalLosses;
  const overallWinRate = overallSettled > 0 ? round2((totalWins / overallSettled) * 100) : 0;
  const totalNetPnlUsd = round2(botRankings.reduce((s, r) => s + r.netPnlUsd, 0));
  const totalAllocatedCapital = round2(botRankings.reduce((s, r) => s + r.allocatedCapital, 0));
  const overallRoiPercent =
    totalAllocatedCapital > 0 ? round2((totalNetPnlUsd / totalAllocatedCapital) * 100) : 0;
  const totalGrossProfit = botRankings.reduce((s, r) => s + r.grossProfit, 0);
  const totalGrossLoss = botRankings.reduce((s, r) => s + r.grossLoss, 0);
  const overallProfitFactor =
    totalGrossLoss > 0.001
      ? round2(clamp(totalGrossProfit / totalGrossLoss, 0, 9.99))
      : totalGrossProfit > 0.001
      ? 4.0
      : 0;

  const botsWithActivity = botRankings.filter((b) => b.tradesCount > 0 || Math.abs(b.netPnlUsd) >= 0.01);
  const topBot = botsWithActivity[0] || botRankings[0] || null;
  const weakestBot =
    botsWithActivity.length > 1
      ? [...botsWithActivity].sort((a, b) => a.netPnlUsd - b.netPnlUsd)[0]
      : null;

  const topPair = pairs.find((p) => p.tradesCount > 0 || Math.abs(p.netPnlUsd) >= 0.01) || pairs[0] || null;
  const topStrategy =
    strategies.find((s) => s.tradesCount > 0 || Math.abs(s.netPnlUsd) >= 0.01) ||
    strategies[0] ||
    null;

  return {
    metric,
    modeFilter,
    marketScope,
    dataSource,
    strategies,
    pairs,
    cells: rawCells,
    cellMap,
    botRankings,
    topBot,
    weakestBot: weakestBot && weakestBot.botId !== topBot?.botId ? weakestBot : null,
    topPair,
    topStrategy,
    topCell,
    totalBotsCount: botRankings.length,
    totalSettledTrades,
    totalWins,
    totalLosses,
    overallWinRate,
    totalNetPnlUsd,
    totalAllocatedCapital,
    overallRoiPercent,
    overallProfitFactor,
    domainMin,
    domainMax,
  };
}
