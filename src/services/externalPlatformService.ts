import { BotModel, Mode, Order } from '../types/trading';
import {
  ExternalPlatformId,
  ExternalPlatformsState,
  ExternalTradeRecord,
} from '../types/navigation';

const EXTERNAL_PLATFORMS_STORAGE_KEY = 'auvyq_external_platforms_v1';

export interface PlatformInstrumentQuote {
  symbol: string;
  label: string;
  category: 'FOREX' | 'COMMODITY' | 'INDEX' | 'CRYPTO' | 'OTC';
  basePrice: number;
  pipSize: number;
  payoutPercent: number;
}

export const MT5_INSTRUMENTS: PlatformInstrumentQuote[] = [
  { symbol: 'EUR/USD', label: 'Euro / US Dollar', category: 'FOREX', basePrice: 1.0842, pipSize: 0.0001, payoutPercent: 0 },
  { symbol: 'GBP/USD', label: 'British Pound / USD', category: 'FOREX', basePrice: 1.2685, pipSize: 0.0001, payoutPercent: 0 },
  { symbol: 'XAU/USD', label: 'Gold Spot / USD', category: 'COMMODITY', basePrice: 2642.5, pipSize: 0.1, payoutPercent: 0 },
  { symbol: 'USD/JPY', label: 'US Dollar / Japanese Yen', category: 'FOREX', basePrice: 152.34, pipSize: 0.01, payoutPercent: 0 },
  { symbol: 'US30', label: 'Dow Jones 30 Index', category: 'INDEX', basePrice: 43820.0, pipSize: 1.0, payoutPercent: 0 },
  { symbol: 'NAS100', label: 'Nasdaq 100 Index', category: 'INDEX', basePrice: 20540.0, pipSize: 1.0, payoutPercent: 0 },
  { symbol: 'BTC/USD', label: 'Bitcoin / USD CFD', category: 'CRYPTO', basePrice: 89450.0, pipSize: 1.0, payoutPercent: 0 },
];

export const QUOTEX_INSTRUMENTS: PlatformInstrumentQuote[] = [
  { symbol: 'EUR/USD (OTC)', label: 'EUR/USD OTC', category: 'OTC', basePrice: 1.0845, pipSize: 0.0001, payoutPercent: 91 },
  { symbol: 'GBP/USD (OTC)', label: 'GBP/USD OTC', category: 'OTC', basePrice: 1.2692, pipSize: 0.0001, payoutPercent: 89 },
  { symbol: 'USD/JPY (OTC)', label: 'USD/JPY OTC', category: 'OTC', basePrice: 152.4, pipSize: 0.01, payoutPercent: 88 },
  { symbol: 'AUD/CAD (OTC)', label: 'AUD/CAD OTC', category: 'OTC', basePrice: 0.9082, pipSize: 0.0001, payoutPercent: 90 },
  { symbol: 'XAU/USD (OTC)', label: 'Gold OTC', category: 'COMMODITY', basePrice: 2643.2, pipSize: 0.1, payoutPercent: 86 },
  { symbol: 'BTC/USDT', label: 'Bitcoin Binary', category: 'CRYPTO', basePrice: 89450.0, pipSize: 0.5, payoutPercent: 85 },
];

export const POCKET_OPTION_INSTRUMENTS: PlatformInstrumentQuote[] = [
  { symbol: 'EUR/USD OTC', label: 'EUR/USD OTC', category: 'OTC', basePrice: 1.0848, pipSize: 0.0001, payoutPercent: 92 },
  { symbol: 'EUR/GBP OTC', label: 'EUR/GBP OTC', category: 'OTC', basePrice: 0.8548, pipSize: 0.0001, payoutPercent: 90 },
  { symbol: 'CHF/JPY OTC', label: 'CHF/JPY OTC', category: 'OTC', basePrice: 173.12, pipSize: 0.01, payoutPercent: 91 },
  { symbol: 'GBP/JPY OTC', label: 'GBP/JPY OTC', category: 'OTC', basePrice: 193.24, pipSize: 0.01, payoutPercent: 89 },
  { symbol: 'GOLD OTC', label: 'Gold / USD OTC', category: 'COMMODITY', basePrice: 2644.1, pipSize: 0.1, payoutPercent: 87 },
  { symbol: 'ETH/USDT', label: 'Ethereum Binary', category: 'CRYPTO', basePrice: 2450.0, pipSize: 0.1, payoutPercent: 84 },
];

const EXTERNAL_DUMMY_CLEANED_FLAG = 'auvyq_ext_demo_live_cleaned_v2';

export function createDefaultExternalPlatformsState(): ExternalPlatformsState {
  return {
    balances: {
      MT5: { PAPER: 10000, DEMO: 0, LIVE: 0 },
      QUOTEX: { PAPER: 5000, DEMO: 0, LIVE: 0 },
      POCKET_OPTION: { PAPER: 5000, DEMO: 0, LIVE: 0 },
    },
    configs: {
      MT5: {
        PAPER: { serverName: 'AUVYQ-MT5-Paper', loginId: 'PAPER-1001', defaultLotSize: 0.1, defaultRiskUsd: 100, autoSignalEnabled: false },
        DEMO: { serverName: '', loginId: '', defaultLotSize: 0, defaultRiskUsd: 0, autoSignalEnabled: false },
        LIVE: { serverName: '', loginId: '', defaultLotSize: 0, defaultRiskUsd: 0, autoSignalEnabled: false },
      },
      QUOTEX: {
        PAPER: { accountLabel: 'Quotex Paper Sandbox', defaultRiskUsd: 25, defaultExpirySeconds: 60, autoSignalEnabled: false },
        DEMO: { accountLabel: '', defaultRiskUsd: 0, defaultExpirySeconds: 60, autoSignalEnabled: false },
        LIVE: { accountLabel: '', defaultRiskUsd: 0, defaultExpirySeconds: 60, autoSignalEnabled: false },
      },
      POCKET_OPTION: {
        PAPER: { accountLabel: 'Pocket Option Paper', defaultRiskUsd: 20, defaultExpirySeconds: 60, autoSignalEnabled: false },
        DEMO: { accountLabel: '', defaultRiskUsd: 0, defaultExpirySeconds: 60, autoSignalEnabled: false },
        LIVE: { accountLabel: '', defaultRiskUsd: 0, defaultExpirySeconds: 60, autoSignalEnabled: false },
      },
    },
    trades: [],
  };
}

export function loadExternalPlatformsState(): ExternalPlatformsState {
  const defaults = createDefaultExternalPlatformsState();
  if (typeof window === 'undefined' || !window.localStorage) return defaults;
  try {
    const raw = window.localStorage.getItem(EXTERNAL_PLATFORMS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ExternalPlatformsState>;
    const trades = Array.isArray(parsed.trades) ? parsed.trades.slice(0, 300) : [];
    const hydrated: ExternalPlatformsState = {
      balances: {
        MT5: { ...defaults.balances.MT5, ...(parsed.balances?.MT5 || {}) },
        QUOTEX: { ...defaults.balances.QUOTEX, ...(parsed.balances?.QUOTEX || {}) },
        POCKET_OPTION: { ...defaults.balances.POCKET_OPTION, ...(parsed.balances?.POCKET_OPTION || {}) },
      },
      configs: {
        MT5: { ...defaults.configs.MT5, ...(parsed.configs?.MT5 || {}) },
        QUOTEX: { ...defaults.configs.QUOTEX, ...(parsed.configs?.QUOTEX || {}) },
        POCKET_OPTION: { ...defaults.configs.POCKET_OPTION, ...(parsed.configs?.POCKET_OPTION || {}) },
      },
      trades,
    };

    if (!window.localStorage.getItem(EXTERNAL_DUMMY_CLEANED_FLAG)) {
      const hasTrades = (p: ExternalPlatformId, m: Mode) =>
        trades.some((t) => t.platform === p && t.mode === m);

      if (!hasTrades('MT5', 'DEMO') && !hydrated.configs.MT5.DEMO?.brokerConnected) {
        if (hydrated.balances.MT5.DEMO === 10000) hydrated.balances.MT5.DEMO = 0;
        if (hydrated.configs.MT5.DEMO?.defaultLotSize === 0.1) hydrated.configs.MT5.DEMO.defaultLotSize = 0;
        if (hydrated.configs.MT5.DEMO?.defaultRiskUsd === 100) hydrated.configs.MT5.DEMO.defaultRiskUsd = 0;
      }
      if (!hasTrades('MT5', 'LIVE') && !hydrated.configs.MT5.LIVE?.brokerConnected) {
        if (hydrated.balances.MT5.LIVE === 2500) hydrated.balances.MT5.LIVE = 0;
        if (hydrated.configs.MT5.LIVE?.defaultLotSize === 0.05) hydrated.configs.MT5.LIVE.defaultLotSize = 0;
        if (hydrated.configs.MT5.LIVE?.defaultRiskUsd === 50) hydrated.configs.MT5.LIVE.defaultRiskUsd = 0;
      }
      if (hydrated.configs.MT5.DEMO?.serverName === 'MetaQuotes-Demo' && !hydrated.configs.MT5.DEMO?.loginId && !hydrated.configs.MT5.DEMO?.brokerConnected) {
        hydrated.configs.MT5.DEMO = { ...hydrated.configs.MT5.DEMO, serverName: '' };
      }

      if (!hasTrades('QUOTEX', 'DEMO') && !hydrated.configs.QUOTEX.DEMO?.loginId) {
        if (hydrated.balances.QUOTEX.DEMO === 10000) hydrated.balances.QUOTEX.DEMO = 0;
        if (hydrated.configs.QUOTEX.DEMO?.defaultRiskUsd === 25) hydrated.configs.QUOTEX.DEMO.defaultRiskUsd = 0;
      }
      if (!hasTrades('QUOTEX', 'LIVE') && !hydrated.configs.QUOTEX.LIVE?.loginId) {
        if (hydrated.balances.QUOTEX.LIVE === 1000) hydrated.balances.QUOTEX.LIVE = 0;
        if (hydrated.configs.QUOTEX.LIVE?.defaultRiskUsd === 10) hydrated.configs.QUOTEX.LIVE.defaultRiskUsd = 0;
      }

      if (!hasTrades('POCKET_OPTION', 'DEMO') && !hydrated.configs.POCKET_OPTION.DEMO?.loginId) {
        if (hydrated.balances.POCKET_OPTION.DEMO === 10000) hydrated.balances.POCKET_OPTION.DEMO = 0;
        if (hydrated.configs.POCKET_OPTION.DEMO?.defaultRiskUsd === 20) hydrated.configs.POCKET_OPTION.DEMO.defaultRiskUsd = 0;
      }
      if (!hasTrades('POCKET_OPTION', 'LIVE') && !hydrated.configs.POCKET_OPTION.LIVE?.loginId) {
        if (hydrated.balances.POCKET_OPTION.LIVE === 1000) hydrated.balances.POCKET_OPTION.LIVE = 0;
        if (hydrated.configs.POCKET_OPTION.LIVE?.defaultRiskUsd === 10) hydrated.configs.POCKET_OPTION.LIVE.defaultRiskUsd = 0;
      }

      saveExternalPlatformsState(hydrated);
      window.localStorage.setItem(EXTERNAL_DUMMY_CLEANED_FLAG, '1');
    }

    return hydrated;
  } catch {
    return defaults;
  }
}

export function saveExternalPlatformsState(state: ExternalPlatformsState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      EXTERNAL_PLATFORMS_STORAGE_KEY,
      JSON.stringify({
        ...state,
        trades: (state.trades || []).slice(0, 300),
      })
    );
  } catch {
    // Ignore storage quota warnings
  }
}

export function roundAmount(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((Number.isFinite(value) ? value : 0) * factor) / factor;
}

/**
 * Computes binary option payout & PnL at settlement.
 * CALL wins when exitPrice > entryPrice. PUT wins when exitPrice < entryPrice.
 * Exact tie returns stake (DRAW, pnl = 0).
 */
export function settleBinaryTrade(
  trade: ExternalTradeRecord,
  exitPrice: number
): { settledTrade: ExternalTradeRecord; balanceDelta: number } {
  const safeExit = Number.isFinite(exitPrice) && exitPrice > 0 ? exitPrice : trade.entryPrice;
  const stake = Math.max(0, trade.amount);
  const payoutPct = Math.max(50, Math.min(98, trade.payoutPercent ?? 88));

  let outcome: 'WIN' | 'LOSS' | 'DRAW' = 'DRAW';
  if (Math.abs(safeExit - trade.entryPrice) > 1e-10) {
    if (trade.direction === 'CALL') {
      outcome = safeExit > trade.entryPrice ? 'WIN' : 'LOSS';
    } else if (trade.direction === 'PUT') {
      outcome = safeExit < trade.entryPrice ? 'WIN' : 'LOSS';
    }
  }

  const profit = outcome === 'WIN' ? roundAmount(stake * (payoutPct / 100), 2) : outcome === 'LOSS' ? -roundAmount(stake, 2) : 0;
  // Stake was debited when opening; on WIN return stake + profit, on DRAW return stake, on LOSS return 0
  const balanceDelta = outcome === 'WIN' ? roundAmount(stake + profit, 2) : outcome === 'DRAW' ? roundAmount(stake, 2) : 0;

  return {
    settledTrade: {
      ...trade,
      status: 'SETTLED',
      exitPrice: safeExit,
      currentPrice: safeExit,
      outcome,
      pnl: profit,
      closedAt: new Date().toISOString(),
    },
    balanceDelta,
  };
}

/**
 * Computes MT5 CFD/Forex PnL given entry, exit, lotSize and symbol convention.
 */
export function calculateMt5FloatingPnl(
  symbol: string,
  direction: 'BUY' | 'SELL',
  entryPrice: number,
  currentPrice: number,
  lotSize: number
): number {
  if (!Number.isFinite(entryPrice) || !Number.isFinite(currentPrice) || entryPrice <= 0 || currentPrice <= 0) {
    return 0;
  }
  const signedMove = direction === 'BUY' ? currentPrice - entryPrice : entryPrice - currentPrice;
  const safeLots = Math.max(0.01, lotSize);

  if (symbol.includes('JPY')) {
    // 1 standard lot JPY pair ~ $1000 per 1.00 move / USDJPY
    return roundAmount((signedMove * 100000 * safeLots) / currentPrice, 2);
  }
  if (symbol.includes('XAU')) {
    // 1 standard lot Gold = 100 oz
    return roundAmount(signedMove * 100 * safeLots, 2);
  }
  if (symbol.includes('US30') || symbol.includes('NAS100') || symbol.includes('BTC')) {
    // Index / Crypto CFD: 1 lot = 1 contract per point
    return roundAmount(signedMove * safeLots, 2);
  }
  // Standard FX quote in USD (EUR/USD, GBP/USD): 1 standard lot = 100,000 units
  return roundAmount(signedMove * 100000 * safeLots, 2);
}

export function closeMt5Trade(
  trade: ExternalTradeRecord,
  exitPrice: number
): { settledTrade: ExternalTradeRecord; balanceDelta: number } {
  const safeExit = Number.isFinite(exitPrice) && exitPrice > 0 ? exitPrice : trade.entryPrice;
  const dir = trade.direction === 'SELL' ? 'SELL' : 'BUY';
  const lots = trade.lotSize || 0.1;
  const pnl = calculateMt5FloatingPnl(trade.pair, dir, trade.entryPrice, safeExit, lots);
  const outcome: 'WIN' | 'LOSS' | 'DRAW' = pnl > 0 ? 'WIN' : pnl < 0 ? 'LOSS' : 'DRAW';
  // Margin reserved when opened + realized PnL returned (never deduct below 0 total balance delta edge)
  const balanceDelta = roundAmount(Math.max(0, trade.amount + pnl), 2);

  return {
    settledTrade: {
      ...trade,
      status: 'SETTLED',
      exitPrice: safeExit,
      currentPrice: safeExit,
      outcome,
      pnl,
      closedAt: new Date().toISOString(),
    },
    balanceDelta,
  };
}

export interface PlatformProfitBreakdown {
  id: 'CRYPTO_SPOT' | 'CRYPTO_FUTURES' | 'MT5' | 'QUOTEX' | 'POCKET_OPTION';
  label: string;
  realizedPnl: number;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  volumeUsd: number;
}

export interface ConsolidatedProfitSummary {
  totalRealizedPnl: number;
  totalTrades: number;
  totalWins: number;
  totalLosses: number;
  overallWinRate: number;
  bestPlatform: PlatformProfitBreakdown | null;
  platforms: PlatformProfitBreakdown[];
}

export function buildConsolidatedProfitSummary(params: {
  bots: BotModel[];
  orders: Order[];
  externalTrades: ExternalTradeRecord[];
  modeFilter: 'ALL' | Mode;
}): ConsolidatedProfitSummary {
  const { bots, orders, externalTrades, modeFilter } = params;
  const futuresBotIds = new Set(
    bots.filter((b) => b.strategy === 'FUTURES_GRID').map((b) => b.id)
  );

  const matchesMode = (m?: Mode) => modeFilter === 'ALL' || (m || 'PAPER') === modeFilter;

  const spotOrders = orders.filter((o) => {
    if (o.status !== 'FILLED' && o.status !== 'PARTIALLY_FILLED') return false;
    if (!matchesMode(o.mode || (o.isDemo ? 'PAPER' : 'LIVE'))) return false;
    const isFut =
      (o.botId && futuresBotIds.has(o.botId)) ||
      (o.executionVenue || '').includes('FUTURES') ||
      (o.reason || '').toLowerCase().includes('futures');
    return !isFut;
  });

  const futuresOrders = orders.filter((o) => {
    if (o.status !== 'FILLED' && o.status !== 'PARTIALLY_FILLED') return false;
    if (!matchesMode(o.mode || (o.isDemo ? 'PAPER' : 'LIVE'))) return false;
    const isFut =
      (o.botId && futuresBotIds.has(o.botId)) ||
      (o.executionVenue || '').includes('FUTURES') ||
      (o.reason || '').toLowerCase().includes('futures');
    return isFut;
  });

  const summarizeCryptoOrders = (
    id: 'CRYPTO_SPOT' | 'CRYPTO_FUTURES',
    label: string,
    list: Order[]
  ): PlatformProfitBreakdown => {
    let realizedPnl = 0;
    let winCount = 0;
    let lossCount = 0;
    let volumeUsd = 0;
    for (const o of list) {
      volumeUsd += Number.isFinite(o.total) ? o.total : 0;
      if (typeof o.pnl === 'number') {
        realizedPnl += o.pnl;
      }
      if (o.outcome === 'WIN' || (typeof o.pnl === 'number' && o.pnl > 0)) winCount += 1;
      else if (o.outcome === 'LOSS' || (typeof o.pnl === 'number' && o.pnl < 0)) lossCount += 1;
    }
    const settled = winCount + lossCount;
    return {
      id,
      label,
      realizedPnl: roundAmount(realizedPnl, 2),
      tradesCount: list.length,
      winCount,
      lossCount,
      winRate: settled > 0 ? roundAmount((winCount / settled) * 100, 1) : 0,
      volumeUsd: roundAmount(volumeUsd, 2),
    };
  };

  const summarizeExternal = (
    id: ExternalPlatformId,
    label: string
  ): PlatformProfitBreakdown => {
    const list = externalTrades.filter(
      (t) => t.platform === id && t.status === 'SETTLED' && matchesMode(t.mode)
    );
    let realizedPnl = 0;
    let winCount = 0;
    let lossCount = 0;
    let volumeUsd = 0;
    for (const t of list) {
      realizedPnl += t.pnl;
      volumeUsd += t.amount;
      if (t.outcome === 'WIN') winCount += 1;
      else if (t.outcome === 'LOSS') lossCount += 1;
    }
    const settled = winCount + lossCount;
    return {
      id,
      label,
      realizedPnl: roundAmount(realizedPnl, 2),
      tradesCount: list.length,
      winCount,
      lossCount,
      winRate: settled > 0 ? roundAmount((winCount / settled) * 100, 1) : 0,
      volumeUsd: roundAmount(volumeUsd, 2),
    };
  };

  const platforms: PlatformProfitBreakdown[] = [
    summarizeCryptoOrders('CRYPTO_FUTURES', 'Crypto Futures Bot', futuresOrders),
    summarizeCryptoOrders('CRYPTO_SPOT', 'Crypto Spot Bot', spotOrders),
    summarizeExternal('MT5', 'MT5 Forex & Gold Bot'),
    summarizeExternal('QUOTEX', 'Quotex Binary Bot'),
    summarizeExternal('POCKET_OPTION', 'Pocket Option Binary Bot'),
  ];

  const totalRealizedPnl = roundAmount(
    platforms.reduce((acc, p) => acc + p.realizedPnl, 0),
    2
  );
  const totalTrades = platforms.reduce((acc, p) => acc + p.tradesCount, 0);
  const totalWins = platforms.reduce((acc, p) => acc + p.winCount, 0);
  const totalLosses = platforms.reduce((acc, p) => acc + p.lossCount, 0);
  const settledTotal = totalWins + totalLosses;
  const overallWinRate = settledTotal > 0 ? roundAmount((totalWins / settledTotal) * 100, 1) : 0;

  const activePlatforms = platforms.filter((p) => p.tradesCount > 0);
  const bestPlatform =
    activePlatforms.length > 0
      ? [...activePlatforms].sort((a, b) => b.realizedPnl - a.realizedPnl)[0]
      : null;

  return {
    totalRealizedPnl,
    totalTrades,
    totalWins,
    totalLosses,
    overallWinRate,
    bestPlatform,
    platforms,
  };
}
