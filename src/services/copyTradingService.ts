import {
  BacktestResult,
  BotConfig,
  BotModel,
  CopiedBotMetadata,
  CryptoTicker,
  SharedBotConfigSnapshot,
  SharedBotStrategy,
  SharedMarketType,
  StrategyType,
} from '../types/trading';
import { enforceFuturesConfigSafety } from './futuresPaperEngine';

export type CopyMarketFilter = 'ALL' | 'SPOT' | 'FUTURES';
export type CopySortBy = 'ROI' | 'WIN_RATE' | 'MOST_COPIED' | 'PNL';

export interface CopyTradingOverviewStats {
  totalStrategies: number;
  profitableCount: number;
  avgWinRate: number;
  bestRoiPercent: number;
  totalCopies: number;
}

const VALID_STRATEGIES = new Set<StrategyType>([
  'REAL_SMART_CONFLUENCE',
  'GRID',
  'DCA',
  'RSI_MOMENTUM',
  'MACD_CROSS',
  'AI_ADAPTIVE',
  'FUTURES_GRID',
  'SCALP',
]);

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  if (val === undefined || val === null) return fallback;
  return String(val).trim().slice(0, maxLen) || fallback;
}

export function sanitizeShareId(raw: string, fallbackPrefix = 'share'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

export function deriveWinRatePercent(winCount: number, lossCount: number): number {
  const wins = Math.max(0, Number(winCount || 0));
  const losses = Math.max(0, Number(lossCount || 0));
  const total = wins + losses;
  if (total <= 0) return 0;
  return Number(((wins / total) * 100).toFixed(1));
}

export function sanitizeSharedConfig(
  rawConfig: BotConfig | SharedBotConfigSnapshot | undefined,
  strategy: StrategyType
): SharedBotConfigSnapshot {
  const src = rawConfig || { investmentAmount: 500 };
  const out: SharedBotConfigSnapshot = {
    investmentAmount: Number(clampNumber(src.investmentAmount, 10, 10_000_000, 500).toFixed(2)),
  };

  if (src.gridCount !== undefined) {
    out.gridCount = Math.round(clampNumber(src.gridCount, 2, 50, 8));
  }
  if (src.lowerPrice !== undefined && Number.isFinite(Number(src.lowerPrice)) && Number(src.lowerPrice) > 0) {
    out.lowerPrice = Number(Number(src.lowerPrice).toFixed(8));
  }
  if (src.upperPrice !== undefined && Number.isFinite(Number(src.upperPrice)) && Number(src.upperPrice) > 0) {
    out.upperPrice = Number(Number(src.upperPrice).toFixed(8));
  }
  if (src.spacing === 'ARITHMETIC' || src.spacing === 'GEOMETRIC') {
    out.spacing = src.spacing;
  }
  if (src.baseOrderSize !== undefined) {
    out.baseOrderSize = Number(clampNumber(src.baseOrderSize, 5, 1_000_000, 100).toFixed(2));
  }
  if (src.safetyOrderSize !== undefined) {
    out.safetyOrderSize = Number(clampNumber(src.safetyOrderSize, 5, 1_000_000, 200).toFixed(2));
  }
  if (src.maxSafetyOrders !== undefined) {
    out.maxSafetyOrders = Math.round(clampNumber(src.maxSafetyOrders, 1, 20, 3));
  }
  if (src.priceDeviation !== undefined) {
    out.priceDeviation = Number(clampNumber(src.priceDeviation, 0.2, 25, 1.5).toFixed(2));
  }
  if (src.rsiPeriod !== undefined) {
    out.rsiPeriod = Math.round(clampNumber(src.rsiPeriod, 5, 50, 14));
  }
  if (src.rsiBuyThreshold !== undefined) {
    out.rsiBuyThreshold = Math.round(clampNumber(src.rsiBuyThreshold, 10, 60, 42));
  }
  if (src.rsiSellThreshold !== undefined) {
    out.rsiSellThreshold = Math.round(clampNumber(src.rsiSellThreshold, 45, 95, 62));
  }
  if (src.takeProfitPercent !== undefined) {
    out.takeProfitPercent = Number(clampNumber(src.takeProfitPercent, 0, 500, 2.5).toFixed(2));
  }
  if (src.stopLossPercent !== undefined) {
    out.stopLossPercent = Number(clampNumber(src.stopLossPercent, 0, 100, 3.0).toFixed(2));
  }
  if (src.trailingStopEnabled !== undefined) {
    out.trailingStopEnabled = Boolean(src.trailingStopEnabled);
  }
  if (src.trailingStopPercent !== undefined) {
    out.trailingStopPercent = Number(clampNumber(src.trailingStopPercent, 0.2, 25, 0.8).toFixed(2));
  }
  if (src.trailingUpGridEnabled !== undefined) {
    out.trailingUpGridEnabled = Boolean(src.trailingUpGridEnabled);
  }

  if (strategy === 'FUTURES_GRID') {
    out.leverage = Math.round(clampNumber(src.leverage, 2, 10, 3));
    out.marginType = 'ISOLATED';
    if (src.futuresSide === 'LONG' || src.futuresSide === 'SHORT') {
      out.futuresSide = src.futuresSide;
    }
    if (!out.stopLossPercent || out.stopLossPercent < 1.5) {
      out.stopLossPercent = 5.0;
    }
    if (!out.takeProfitPercent || out.takeProfitPercent < 1.5) {
      out.takeProfitPercent = 6.0;
    }
  }

  return out;
}

export function buildSharedStrategyPayload(params: {
  bot: BotModel;
  ownerUid: string;
  ownerDisplayName: string;
  title?: string;
  description?: string;
  existingShareId?: string;
  existingCopyCount?: number;
  existingCreatedAtIso?: string;
  isPublic?: boolean;
}): SharedBotStrategy {
  const {
    bot,
    ownerUid,
    ownerDisplayName,
    title,
    description,
    existingShareId,
    existingCopyCount = 0,
    existingCreatedAtIso,
    isPublic = true,
  } = params;

  const cleanUid = sanitizeShareId(ownerUid, 'trader');
  const cleanBotId = sanitizeShareId(bot.id, 'bot');
  const strategy: StrategyType = VALID_STRATEGIES.has(bot.strategy)
    ? bot.strategy
    : 'REAL_SMART_CONFLUENCE';
  const marketType: SharedMarketType = strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT';
  const shareId = existingShareId
    ? sanitizeShareId(existingShareId, 'share')
    : sanitizeShareId(`share_${cleanUid.slice(0, 12)}_${cleanBotId}`, 'share');

  const safeAlias =
    clampString(ownerDisplayName, 60, 'AUVYQ Trader')
      .replace(/\S+@\S+\.\S+/g, 'AUVYQ Trader') || 'AUVYQ Trader';

  const nowIso = new Date().toISOString();
  const safeWinRate = deriveWinRatePercent(bot.winCount, bot.lossCount);
  const safeTitle =
    clampString(title, 120, bot.name) || `${bot.pair} ${strategy.replace(/_/g, ' ')}`;
  const defaultDesc =
    marketType === 'FUTURES'
      ? `${bot.pair} ${strategy} · ${bot.config?.leverage || 3}x Isolated · TP ${bot.config?.takeProfitPercent ?? 6}% / SL ${bot.config?.stopLossPercent ?? 5}%`
      : `${bot.pair} ${strategy} Spot · TP ${bot.config?.takeProfitPercent ?? 2.5}% · Capital $${Math.round(bot.config?.investmentAmount || 500)}`;

  return {
    shareId,
    ownerUid: cleanUid,
    ownerDisplayName: safeAlias,
    sourceBotId: cleanBotId,
    title: safeTitle,
    description: clampString(description ?? defaultDesc, 400, defaultDesc),
    pair: clampString(bot.pair, 32, 'BTC/USDT').toUpperCase(),
    strategy,
    marketType,
    mode: 'PAPER',
    pnlPercent: Number(clampNumber(bot.pnlPercent, -100000, 1000000, 0).toFixed(2)),
    totalPnL: Number(clampNumber(bot.totalPnL, -100000000, 100000000, 0).toFixed(2)),
    winRate: Number(clampNumber(safeWinRate, 0, 100, 0).toFixed(1)),
    tradesExecuted: Math.round(clampNumber(bot.tradesExecuted, 0, 1000000, 0)),
    config: sanitizeSharedConfig(bot.config, strategy),
    copyCount: Math.max(0, Math.round(Number(existingCopyCount || 0))),
    isPublic: Boolean(isPublic),
    sourceKind: 'COMMUNITY',
    createdAtIso: existingCreatedAtIso || nowIso,
    updatedAtIso: nowIso,
  };
}

export function buildVerifiedBenchmarkStrategy(params: {
  pair: string;
  strategy: StrategyType;
  ticker?: CryptoTicker;
  backtest: BacktestResult;
  config: BotConfig;
}): SharedBotStrategy {
  const { pair, strategy, backtest, config } = params;
  const cleanPair = clampString(pair, 32, 'BTC/USDT').toUpperCase();
  const marketType: SharedMarketType = strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT';
  const base = cleanPair.split('/')[0] || 'BTC';
  const nowIso = new Date().toISOString();
  const idSafePair = cleanPair.replace(/[^a-zA-Z0-9]/g, '_');

  return {
    shareId: sanitizeShareId(`verified_${idSafePair}_${strategy}`, 'verified'),
    ownerUid: 'auvyq_live_backtest',
    ownerDisplayName: `Live Candle Benchmark (${backtest.timeframe})`,
    sourceBotId: `bench_${idSafePair}_${strategy}`,
    title: `${base} ${strategy.replace(/_/g, ' ')} Verified`,
    description: `${backtest.candleCount || 180} ${backtest.interval || '1h'} Binance candles · Profit Factor ${backtest.profitFactor.toFixed(2)} · Max DD ${backtest.maxDrawdown.toFixed(1)}%`,
    pair: cleanPair,
    strategy,
    marketType,
    mode: 'PAPER',
    pnlPercent: Number(clampNumber(backtest.roiPercent, -100000, 1000000, 0).toFixed(2)),
    totalPnL: Number(clampNumber(backtest.netProfit, -100000000, 100000000, 0).toFixed(2)),
    winRate: Number(clampNumber(backtest.winRate, 0, 100, 0).toFixed(1)),
    tradesExecuted: Math.round(clampNumber(backtest.totalTrades, 0, 1000000, 0)),
    config: sanitizeSharedConfig(config, strategy),
    copyCount: 0,
    isPublic: true,
    sourceKind: 'BACKTEST_TEMPLATE',
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  };
}

export function extractPublishableBots(bots: BotModel[]): BotModel[] {
  return [...bots]
    .filter((b) => b && b.pair && b.strategy)
    .sort((a, b) => {
      const aProfitable = a.totalPnL > 0 || a.pnlPercent > 0 ? 1 : 0;
      const bProfitable = b.totalPnL > 0 || b.pnlPercent > 0 ? 1 : 0;
      if (aProfitable !== bProfitable) return bProfitable - aProfitable;
      if (b.pnlPercent !== a.pnlPercent) return b.pnlPercent - a.pnlPercent;
      return b.tradesExecuted - a.tradesExecuted;
    });
}

export function filterAndSortSharedStrategies(
  strategies: SharedBotStrategy[],
  options: {
    marketFilter?: CopyMarketFilter;
    searchQuery?: string;
    sortBy?: CopySortBy;
  }
): SharedBotStrategy[] {
  const { marketFilter = 'ALL', searchQuery = '', sortBy = 'ROI' } = options;
  const normalized = searchQuery.trim().toLowerCase();
  const stripped = normalized.replace(/[^a-z0-9]/g, '');

  const filtered = strategies.filter((item) => {
    if (marketFilter !== 'ALL' && item.marketType !== marketFilter) {
      return false;
    }
    if (!normalized) return true;
    const pairLower = item.pair.toLowerCase();
    return (
      pairLower.includes(normalized) ||
      pairLower.replace('/', '').includes(stripped) ||
      item.title.toLowerCase().includes(normalized) ||
      item.ownerDisplayName.toLowerCase().includes(normalized) ||
      item.strategy.toLowerCase().includes(normalized)
    );
  });

  return [...filtered].sort((a, b) => {
    if (sortBy === 'WIN_RATE') {
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      return b.pnlPercent - a.pnlPercent;
    }
    if (sortBy === 'MOST_COPIED') {
      if (b.copyCount !== a.copyCount) return b.copyCount - a.copyCount;
      return b.pnlPercent - a.pnlPercent;
    }
    if (sortBy === 'PNL') {
      if (b.totalPnL !== a.totalPnL) return b.totalPnL - a.totalPnL;
      return b.pnlPercent - a.pnlPercent;
    }
    if (b.pnlPercent !== a.pnlPercent) return b.pnlPercent - a.pnlPercent;
    return b.winRate - a.winRate;
  });
}

export function computeCopyTradingOverview(strategies: SharedBotStrategy[]): CopyTradingOverviewStats {
  if (!strategies.length) {
    return {
      totalStrategies: 0,
      profitableCount: 0,
      avgWinRate: 0,
      bestRoiPercent: 0,
      totalCopies: 0,
    };
  }
  const profitableCount = strategies.filter((s) => s.pnlPercent > 0 || s.totalPnL > 0).length;
  const winRateItems = strategies.filter((s) => s.tradesExecuted > 0);
  const avgWinRate =
    winRateItems.length > 0
      ? Number(
          (
            winRateItems.reduce((sum, s) => sum + Number(s.winRate || 0), 0) / winRateItems.length
          ).toFixed(1)
        )
      : 0;
  const bestRoiPercent = Number(
    Math.max(...strategies.map((s) => Number(s.pnlPercent || 0))).toFixed(2)
  );
  const totalCopies = strategies.reduce((sum, s) => sum + Math.max(0, Number(s.copyCount || 0)), 0);

  return {
    totalStrategies: strategies.length,
    profitableCount,
    avgWinRate,
    bestRoiPercent,
    totalCopies,
  };
}

function recenterGridRange(
  sourceConfig: SharedBotConfigSnapshot,
  currentPrice?: number
): { lowerPrice?: number; upperPrice?: number } {
  const hasCurrent = Number.isFinite(currentPrice) && Number(currentPrice) > 0;
  const srcLow = Number(sourceConfig.lowerPrice || 0);
  const srcHigh = Number(sourceConfig.upperPrice || 0);

  if (!hasCurrent) {
    return {
      lowerPrice: srcLow > 0 ? srcLow : undefined,
      upperPrice: srcHigh > srcLow ? srcHigh : undefined,
    };
  }

  const px = Number(currentPrice);
  const decimals = px < 0.001 ? 8 : px < 0.1 ? 6 : px < 10 ? 4 : 2;

  if (srcLow > 0 && srcHigh > srcLow) {
    const mid = (srcLow + srcHigh) / 2;
    const halfBandRatio = Math.min(0.25, Math.max(0.02, (srcHigh - srcLow) / (2 * Math.max(mid, 1e-8))));
    return {
      lowerPrice: Number((px * (1 - halfBandRatio)).toFixed(decimals)),
      upperPrice: Number((px * (1 + halfBandRatio)).toFixed(decimals)),
    };
  }

  return {
    lowerPrice: Number((px * 0.94).toFixed(decimals)),
    upperPrice: Number((px * 1.06).toFixed(decimals)),
  };
}

export function buildCopiedBotPartial(params: {
  source: SharedBotStrategy;
  investmentAmount: number;
  currentPrice?: number;
  stopLossPercent?: number;
  takeProfitPercent?: number;
  leverage?: number;
  futuresSide?: 'AUTO' | 'LONG' | 'SHORT';
  customName?: string;
  sourceOrigin?: 'COMMUNITY' | 'MY_BOT' | 'BACKTEST_TEMPLATE';
}): Partial<BotModel> {
  const {
    source,
    investmentAmount,
    currentPrice,
    stopLossPercent,
    takeProfitPercent,
    leverage,
    futuresSide,
    customName,
    sourceOrigin,
  } = params;

  const safeInvestment = Number(clampNumber(investmentAmount, 10, 10_000_000, 250).toFixed(2));
  const strategy = VALID_STRATEGIES.has(source.strategy) ? source.strategy : 'REAL_SMART_CONFLUENCE';
  const cleanSrcConfig = sanitizeSharedConfig(source.config, strategy);

  const recentered = recenterGridRange(cleanSrcConfig, currentPrice);
  const scaleRatio =
    cleanSrcConfig.investmentAmount > 0 ? safeInvestment / cleanSrcConfig.investmentAmount : 1;

  const baseOrderSize =
    cleanSrcConfig.baseOrderSize !== undefined
      ? Number(Math.max(10, Math.min(safeInvestment, cleanSrcConfig.baseOrderSize * scaleRatio)).toFixed(2))
      : undefined;
  const safetyOrderSize =
    cleanSrcConfig.safetyOrderSize !== undefined
      ? Number(Math.max(10, Math.min(safeInvestment, cleanSrcConfig.safetyOrderSize * scaleRatio)).toFixed(2))
      : undefined;

  let nextConfig: BotConfig = {
    ...cleanSrcConfig,
    investmentAmount: safeInvestment,
    lowerPrice: recentered.lowerPrice ?? cleanSrcConfig.lowerPrice,
    upperPrice: recentered.upperPrice ?? cleanSrcConfig.upperPrice,
    baseOrderSize,
    safetyOrderSize,
    takeProfitPercent:
      takeProfitPercent !== undefined
        ? Number(clampNumber(takeProfitPercent, 0, 500, 2.5).toFixed(2))
        : cleanSrcConfig.takeProfitPercent,
    stopLossPercent:
      stopLossPercent !== undefined
        ? Number(clampNumber(stopLossPercent, 0, 100, 3.0).toFixed(2))
        : cleanSrcConfig.stopLossPercent,
  };

  if (strategy === 'FUTURES_GRID') {
    nextConfig = enforceFuturesConfigSafety({
      ...nextConfig,
      leverage: leverage !== undefined ? leverage : cleanSrcConfig.leverage,
      futuresSide:
        futuresSide === 'LONG' || futuresSide === 'SHORT'
          ? futuresSide
          : futuresSide === 'AUTO'
          ? undefined
          : cleanSrcConfig.futuresSide,
    });
  } else {
    nextConfig = {
      ...nextConfig,
      leverage: undefined,
      marginType: undefined,
      futuresSide: undefined,
    };
  }

  const origin: CopiedBotMetadata['sourceOrigin'] =
    sourceOrigin ?? source.sourceKind ?? 'COMMUNITY';

  const copiedFrom: CopiedBotMetadata = {
    shareId: sanitizeShareId(source.shareId, 'share'),
    sourceBotId: source.sourceBotId,
    ownerUid: source.ownerUid,
    ownerName: clampString(source.ownerDisplayName, 60, 'AUVYQ Trader'),
    strategyTitle: clampString(source.title, 120, source.pair),
    copiedAt: new Date().toISOString(),
    sourceOrigin: origin,
  };

  const botName =
    clampString(customName, 120) ||
    `Copy · ${source.title}`.slice(0, 120);

  return {
    name: botName,
    pair: source.pair,
    strategy,
    mode: 'PAPER',
    copiedFrom,
    config: nextConfig,
    logs: [
      {
        id: `log_copy_${Date.now()}`,
        timestamp: new Date().toLocaleTimeString(),
        level: 'INFO',
        message: `📋 Copied "${source.title}" from ${copiedFrom.ownerName} · Capital $${safeInvestment}${
          strategy === 'FUTURES_GRID' ? ` · ${nextConfig.leverage}x Isolated` : ''
        } · TP ${nextConfig.takeProfitPercent ?? '-'}% / SL ${nextConfig.stopLossPercent ?? '-'}%`,
      },
    ],
  };
}
