import { CryptoTicker, ExchangeKeyConfig, OrderBookSnapshot, OrderSide } from '../types/trading';
import { simulateOrderBookMatch } from './spotOrderBookExecutionEngine';

export type ScannerBotMode = 'SIGNAL_ONLY' | 'PAPER' | 'TESTNET' | 'LIVE';
export type ScannerMarketType = 'FUTURES' | 'SPOT';
export type ScannerSideMode = 'AUTO' | 'LONG' | 'SHORT';

export interface ScannerTelegramChannelConfig {
  enabled: boolean;
  channelInviteLink: string;
  botToken: string;
  channelId: string;
  sendEntrySignals: boolean;
  sendTpSlUpdates: boolean;
  lastMorningGreetingDate?: string;
}

export const DEFAULT_SCANNER_CHANNEL_LINK = 'https://t.me/+py-3ipqIm4hhOWY1';

export interface ScannerBotConfig {
  mode: ScannerBotMode;
  marketType: ScannerMarketType;
  sidePreference: ScannerSideMode;
  autoPickTopCoin: boolean;
  selectedSymbol: string;
  investmentUsd: number;
  leverage: number; // 1 for SPOT, 1..10 for FUTURES
  marginType?: 'ISOLATED' | 'CROSS';
  tp1Percent: number; // Margin ROI % (Futures) or Price % (Spot)
  tp2Percent: number;
  tp3Percent: number;
  tp1ClosePercent: number; // e.g. 35
  tp2ClosePercent: number; // e.g. 35 (TP3 closes remaining 30%)
  stopLossPercent: number;
  moveSlToBeOnTp1: boolean;
  moveSlToTp1OnTp2: boolean;
  autoContinueNextCoin: boolean;
  minScannerScore: number;
  cooldownMs: number;
  signalCadenceMinutes: number; // e.g. 35 => 1-2 fresh channel signals per hour
}

export interface ScannerBotPosition {
  id: string;
  symbol: string;
  marketType: ScannerMarketType;
  side: 'LONG' | 'SHORT';
  leverage: number;
  entryPrice: number;
  quantity: number;
  initialQuantity: number;
  marginUsed: number;
  initialMarginUsed: number;
  entryFee: number;
  tp1Price: number;
  tp2Price: number;
  tp3Price: number;
  stopLossPrice: number;
  tp1Hit: boolean;
  tp2Hit: boolean;
  bestPrice: number;
  openedAt: string;
  scanScore: number;
  scanReason: string;
}

export interface ScannerBotTradeLog {
  id: string;
  timestamp: string;
  symbol: string;
  marketType: ScannerMarketType;
  side: 'LONG' | 'SHORT';
  stage: 'ENTRY' | 'TP1' | 'TP2' | 'TP3' | 'STOP_LOSS' | 'BREAKEVEN_SL' | 'MANUAL_CLOSE' | 'EXPIRED';
  price: number;
  quantity: number;
  notionalUsd: number;
  feeUsd: number;
  pnlUsd: number;
  outcome?: 'WIN' | 'LOSS';
  reason: string;
  mode: ScannerBotMode;
  venue: string;
  positionId?: string;
  entryPrice?: number;
  tp1Price?: number;
  tp2Price?: number;
  tp3Price?: number;
  stopLossPrice?: number;
  leverage?: number;
  scanScore?: number;
  spreadPercent?: number;
  slippagePercent?: number;
}

export interface ScannerSingleBotState {
  status: 'IDLE' | 'RUNNING' | 'PAUSED';
  paperBalanceUsd: number;
  initialPaperBalanceUsd: number;
  realizedPnlUsd: number;
  winCount: number;
  lossCount: number;
  signalsSentCount: number;
  lastClosedAtMs?: number;
  lastSignalEntryAtMs?: number;
  lastSignalSymbol?: string;
  config: ScannerBotConfig;
  telegramChannel: ScannerTelegramChannelConfig;
  separateApiKey: ExchangeKeyConfig;
  activePosition: ScannerBotPosition | null;
  trackedSignals?: ScannerBotPosition[];
  trades: ScannerBotTradeLog[];
  logs: Array<{ id: string; timestamp: string; level: 'INFO' | 'SUCCESS' | 'WARN'; message: string }>;
}

export interface ScannedCoinCandidate {
  symbol: string;
  price: number;
  change24h: number;
  volatilityPct: number;
  volume24h: number;
  rangePositionPct: number;
  score: number;
  recommendedSide: 'LONG' | 'SHORT';
  reason: string;
  source: string;
}

export interface PendingTelegramSignal {
  id: string;
  stage: 'ENTRY' | 'TP1' | 'TP2' | 'TP3' | 'STOP_LOSS' | 'BREAKEVEN_SL' | 'EXPIRED';
  symbol: string;
  side: 'LONG' | 'SHORT';
  htmlMessage: string;
  plainPreview: string;
}

export const MAX_TRACKED_SIGNALS = 30;
export const MAX_TRACKED_SIGNAL_AGE_MS = 72 * 60 * 60_000;

const FEE_RATE = 0.0005;
const SLIPPAGE_RATE = 0.0003;
const EPS = 1e-8;

function roundDec(val: number, decimals: number = 2): number {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

function roundPx(val: number, refPx: number): number {
  const px = Number.isFinite(refPx) && refPx > 0 ? refPx : val;
  if (px < 0.001) return roundDec(val, 8);
  if (px < 0.1) return roundDec(val, 6);
  if (px < 10) return roundDec(val, 4);
  return roundDec(val, 2);
}

function qtyDecimals(px: number): number {
  if (px >= 10000) return 5;
  if (px >= 1000) return 4;
  if (px >= 10) return 3;
  if (px >= 1) return 2;
  return 0;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createDefaultSeparateApiKey(): ExchangeKeyConfig {
  return {
    exchangeId: 'binance',
    name: 'Coin Scanner Dedicated API',
    apiKey: '',
    apiSecret: '',
    isTestnet: true,
    marketType: 'FUTURES',
    canTradeSpot: true,
    canTradeFutures: true,
    isConnected: false,
    ipWhitelist: [],
  };
}

export function createDefaultTelegramChannelConfig(): ScannerTelegramChannelConfig {
  return {
    enabled: true,
    channelInviteLink: DEFAULT_SCANNER_CHANNEL_LINK,
    botToken: '',
    channelId: '',
    sendEntrySignals: true,
    sendTpSlUpdates: true,
    lastMorningGreetingDate: '',
  };
}

export function createDefaultScannerSingleBotState(): ScannerSingleBotState {
  return {
    status: 'IDLE',
    paperBalanceUsd: 1000,
    initialPaperBalanceUsd: 1000,
    realizedPnlUsd: 0,
    winCount: 0,
    lossCount: 0,
    signalsSentCount: 0,
    config: {
      mode: 'SIGNAL_ONLY',
      marketType: 'FUTURES',
      sidePreference: 'AUTO',
      autoPickTopCoin: true,
      selectedSymbol: 'BTC/USDT',
      investmentUsd: 150,
      leverage: 3,
      tp1Percent: 3.0,
      tp2Percent: 6.0,
      tp3Percent: 10.0,
      tp1ClosePercent: 35,
      tp2ClosePercent: 35,
      stopLossPercent: 4.0,
      moveSlToBeOnTp1: true,
      moveSlToTp1OnTp2: true,
      autoContinueNextCoin: true,
      minScannerScore: 55,
      cooldownMs: 60_000,
      signalCadenceMinutes: 35,
    },
    telegramChannel: createDefaultTelegramChannelConfig(),
    separateApiKey: createDefaultSeparateApiKey(),
    activePosition: null,
    trackedSignals: [],
    trades: [],
    logs: [],
  };
}

export function getScannerStorageKey(uid?: string | null): string {
  const safeUid = (uid || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `auvyq_coin_scanner_single_bot_v1_${safeUid}`;
}

export function loadScannerSingleBotState(uid?: string | null): ScannerSingleBotState {
  const fallback = createDefaultScannerSingleBotState();
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(getScannerStorageKey(uid));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    const isFreshIdleUpgrade =
      !parsed.telegramChannel &&
      parsed.status === 'IDLE' &&
      !parsed.activePosition &&
      (!Array.isArray(parsed.trades) || parsed.trades.length === 0);
    return {
      ...fallback,
      ...parsed,
      config: {
        ...fallback.config,
        ...(parsed.config || {}),
        ...(isFreshIdleUpgrade ? { mode: 'SIGNAL_ONLY' as const } : {}),
      },
      telegramChannel: {
        ...fallback.telegramChannel,
        ...(parsed.telegramChannel || {}),
        channelInviteLink:
          (parsed.telegramChannel?.channelInviteLink || '').trim() || DEFAULT_SCANNER_CHANNEL_LINK,
      },
      separateApiKey: {
        ...fallback.separateApiKey,
        ...(parsed.separateApiKey || {}),
      },
      trackedSignals: Array.isArray(parsed.trackedSignals)
        ? parsed.trackedSignals.slice(0, MAX_TRACKED_SIGNALS)
        : [],
      trades: Array.isArray(parsed.trades) ? parsed.trades.slice(0, 1000) : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 80) : [],
    };
  } catch {
    return fallback;
  }
}

export function saveScannerSingleBotState(state: ScannerSingleBotState, uid?: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      getScannerStorageKey(uid),
      JSON.stringify({
        ...state,
        trades: (state.trades || []).slice(0, 120),
        logs: (state.logs || []).slice(0, 80),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function scoreLocalTickersForScanner(
  tickers: CryptoTicker[],
  config: Pick<ScannerBotConfig, 'marketType' | 'sidePreference'>
): ScannedCoinCandidate[] {
  const results: ScannedCoinCandidate[] = [];
  for (const t of tickers || []) {
    if (!t || !t.symbol?.endsWith('/USDT') || !(t.price > 0)) continue;
    const high = t.high24h > t.low24h ? t.high24h : t.price * 1.03;
    const low = t.low24h > 0 && t.high24h > t.low24h ? t.low24h : t.price * 0.97;
    const volPct = ((high - low) / Math.max(low, 1e-9)) * 100;
    if (volPct < 1.0 || volPct > 20) continue;

    const bandPct = Math.max(0, Math.min(100, ((t.price - low) / Math.max(high - low, 1e-9)) * 100));
    const bullBias = t.change24h >= 0.8 && t.change24h <= 11 && bandPct >= 35 && bandPct <= 85;
    const bearBias = config.marketType === 'FUTURES' && t.change24h <= -1.2 && t.change24h >= -12 && bandPct >= 15 && bandPct <= 60;

    const liqScore = Math.min(24, Math.log10(Math.max(1, (t.volume24h || 20_000_000) / 1_000_000)) * 8);
    const volScore = Math.max(0, 26 - Math.abs(volPct - 6) * 2);
    const trendScore = bullBias ? 35 : bearBias ? 32 : 16;
    const score = Math.max(30, Math.min(98, Math.round(liqScore + volScore + trendScore)));

    const autoSide: 'LONG' | 'SHORT' =
      config.marketType === 'SPOT'
        ? 'LONG'
        : bearBias && !bullBias
        ? 'SHORT'
        : 'LONG';
    const side: 'LONG' | 'SHORT' =
      config.marketType === 'SPOT'
        ? 'LONG'
        : config.sidePreference === 'SHORT'
        ? 'SHORT'
        : config.sidePreference === 'LONG'
        ? 'LONG'
        : autoSide;

    results.push({
      symbol: t.symbol,
      price: t.price,
      change24h: roundDec(t.change24h, 2),
      volatilityPct: roundDec(volPct, 2),
      volume24h: t.volume24h || 0,
      rangePositionPct: roundDec(bandPct, 1),
      score,
      recommendedSide: side,
      reason:
        side === 'SHORT'
          ? `Short Trend Momentum (${t.change24h.toFixed(1)}% 24h · Band ${bandPct.toFixed(0)}%)`
          : `Healthy Momentum (${t.change24h >= 0 ? '+' : ''}${t.change24h.toFixed(1)}% 24h · Vol ${volPct.toFixed(1)}%)`,
      source: 'LIVE_TRACKED_SCANNER',
    });
  }
  return results.sort((a, b) => b.score - a.score);
}

export function calculateScannerTargets(params: {
  entryPrice: number;
  side: 'LONG' | 'SHORT';
  marketType: ScannerMarketType;
  leverage: number;
  tp1Percent: number;
  tp2Percent: number;
  tp3Percent: number;
  stopLossPercent: number;
}): {
  tp1Price: number;
  tp2Price: number;
  tp3Price: number;
  stopLossPrice: number;
} {
  const lev = params.marketType === 'FUTURES' ? Math.max(1, params.leverage) : 1;
  const dir = params.side === 'LONG' ? 1 : -1;
  const tp1Move = Math.max(0.2, params.tp1Percent) / (100 * lev);
  const tp2Move = Math.max(tp1Move * 100 * lev + 0.5, params.tp2Percent) / (100 * lev);
  const tp3Move = Math.max(tp2Move * 100 * lev + 0.5, params.tp3Percent) / (100 * lev);
  const slMove = Math.max(0.4, params.stopLossPercent) / (100 * lev);

  const clampPx = (raw: number) => roundPx(Math.max(params.entryPrice * 0.05, raw), params.entryPrice);

  return {
    tp1Price: clampPx(params.entryPrice * (1 + dir * tp1Move)),
    tp2Price: clampPx(params.entryPrice * (1 + dir * tp2Move)),
    tp3Price: clampPx(params.entryPrice * (1 + dir * tp3Move)),
    stopLossPrice: clampPx(params.entryPrice * (1 - dir * slMove)),
  };
}

export function computeScannerPositionUnrealizedPnl(
  pos: ScannerBotPosition,
  markPrice: number
): { pnlUsd: number; roiPct: number } {
  if (!pos || !(markPrice > 0)) return { pnlUsd: 0, roiPct: 0 };
  const dir = pos.side === 'LONG' ? 1 : -1;
  const rawPnl = dir * pos.quantity * (markPrice - pos.entryPrice);
  const estExitFee = markPrice * pos.quantity * FEE_RATE;
  const netPnl = roundDec(rawPnl - pos.entryFee - estExitFee, 2);
  const roiPct = pos.marginUsed > 0 ? roundDec((netPnl / pos.marginUsed) * 100, 2) : 0;
  return { pnlUsd: netPnl, roiPct };
}

export interface PendingRealScannerOrder {
  stage: ScannerBotTradeLog['stage'];
  symbol: string;
  side: OrderSide;
  marketType: ScannerMarketType;
  quantity?: number;
  quoteOrderQty?: number;
  leverage: number;
  reduceOnly?: boolean;
  positionSide?: 'LONG' | 'SHORT';
}

function escHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function fmtPx(px: number): string {
  if (!Number.isFinite(px)) return '$0';
  if (px < 0.01) return `$${px.toFixed(6)}`;
  if (px < 1) return `$${px.toFixed(4)}`;
  return `$${px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

export function sanitizeChannelInviteLink(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return DEFAULT_SCANNER_CHANNEL_LINK;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(?:t\.me|telegram\.me)\//i.test(trimmed)) return `https://${trimmed}`;
  if (trimmed.startsWith('@') && trimmed.length > 2) return `https://t.me/${trimmed.slice(1)}`;
  return DEFAULT_SCANNER_CHANNEL_LINK;
}

export function fmtScannerPx(px: number): string {
  return fmtPx(px);
}

const STAGE_HEADER_MAP: Record<Exclude<PendingTelegramSignal['stage'], 'ENTRY'>, (sym: string) => string> = {
  TP1: (sym) => `✅ <b>TP1 TARGET HIT</b> · ${escHtml(sym)}`,
  TP2: (sym) => `🎯 <b>TP2 TARGET HIT</b> · ${escHtml(sym)}`,
  TP3: (sym) => `🏆 <b>TP3 FINAL TARGET HIT</b> · ${escHtml(sym)}`,
  BREAKEVEN_SL: (sym) => `🛡️ <b>PROTECTED BREAKEVEN SL HIT</b> · ${escHtml(sym)}`,
  STOP_LOSS: (sym) => `🛑 <b>STOP-LOSS HIT</b> · ${escHtml(sym)}`,
  EXPIRED: (sym) => `⌛ <b>SIGNAL WATCH CLOSED (EXPIRED)</b> · ${escHtml(sym)}`,
};

export interface ScannerTelegramScoreboard {
  totalSignals: number;
  tpHits: number;
  slHits: number;
  beSlHits: number;
  wins: number;
  losses: number;
  cumulativePnlUsd?: number;
}

function formatSignalHoldDuration(openedAtIso?: string, triggeredAtIso?: string): string | null {
  if (!openedAtIso) return null;
  const startMs = Date.parse(openedAtIso);
  if (!Number.isFinite(startMs)) return null;
  const endMs = triggeredAtIso ? Date.parse(triggeredAtIso) : Date.now();
  const safeEndMs = Number.isFinite(endMs) ? Math.max(startMs, endMs) : startMs;
  const totalMins = Math.floor((safeEndMs - startMs) / 60_000);
  if (totalMins < 1) return '< 1m';
  if (totalMins < 60) return `${totalMins}m`;
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours < 24) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

function estimateTradeLogPnlUsd(
  tr: ScannerBotTradeLog,
  config: ScannerBotConfig,
  remainingWeight: number
): { pnlUsd: number; roiPct: number; weightUsed: number } {
  const lev = Math.max(1, Number(tr.leverage) || Number(config.leverage) || 1);
  const dir = tr.side === 'LONG' ? 1 : -1;
  const entryPx = Number(tr.entryPrice) || 0;
  const exitPx = Number(tr.price) || 0;
  const spotMovePct =
    entryPx > 0 && exitPx > 0 ? dir * ((exitPx - entryPx) / entryPx) * 100 : 0;
  const roiPct = roundDec(spotMovePct * lev, 2);

  let weightUsed = remainingWeight;
  if (tr.stage === 'TP1') {
    weightUsed = Math.min(remainingWeight, Math.max(0.1, Math.min(0.8, (config.tp1ClosePercent || 35) / 100)));
  } else if (tr.stage === 'TP2') {
    weightUsed = Math.min(remainingWeight, Math.max(0.1, Math.min(0.8, (config.tp2ClosePercent || 35) / 100)));
  }

  if (config.mode !== 'SIGNAL_ONLY' && typeof tr.pnlUsd === 'number' && Number.isFinite(tr.pnlUsd)) {
    return { pnlUsd: roundDec(tr.pnlUsd, 2), roiPct, weightUsed };
  }

  const refAlloc = Math.max(10, Number(config.investmentUsd) || 150);
  const estNetPct = roiPct - lev * (FEE_RATE * 200 + SLIPPAGE_RATE * 200);
  const estPnl = roundDec(refAlloc * weightUsed * (estNetPct / 100), 2);
  return { pnlUsd: estPnl, roiPct, weightUsed };
}

export function computeScannerPerformanceSummary(state: ScannerSingleBotState): {
  totalSignals: number;
  tp1Hits: number;
  tp2Hits: number;
  tp3Hits: number;
  tpHits: number;
  slHits: number;
  beSlHits: number;
  expiredCount: number;
  openCount: number;
  winRatePct: number;
  totalNetPnlUsd: number;
  avgRoiPct: number;
  refAllocationUsd: number;
  bestTrade?: { symbol: string; stage: string; roiPct: number; pnlUsd: number };
} {
  const trades = Array.isArray(state.trades) ? [...state.trades] : [];
  const cfg = state.config;
  const refAllocationUsd = Math.max(10, Math.round(Number(cfg.investmentUsd) || 150));

  let totalSignals = 0;
  let tp1Hits = 0;
  let tp2Hits = 0;
  let tp3Hits = 0;
  let slHits = 0;
  let beSlHits = 0;
  let expiredCount = 0;

  // Replay chronologically (oldest first) so per-position partial close weights are exact
  const ordered = [...trades].reverse();
  const remainingByPos = new Map<string, number>();
  let totalNetPnlUsd = 0;
  let roiSum = 0;
  let roiCount = 0;
  let bestTrade: { symbol: string; stage: string; roiPct: number; pnlUsd: number } | undefined;

  for (const tr of ordered) {
    if (tr.stage === 'ENTRY') {
      totalSignals += 1;
      if (tr.positionId) remainingByPos.set(tr.positionId, 1);
      continue;
    }

    if (tr.stage === 'TP1') tp1Hits += 1;
    else if (tr.stage === 'TP2') tp2Hits += 1;
    else if (tr.stage === 'TP3') tp3Hits += 1;
    else if (tr.stage === 'STOP_LOSS') slHits += 1;
    else if (tr.stage === 'BREAKEVEN_SL') beSlHits += 1;
    else if (tr.stage === 'EXPIRED') expiredCount += 1;

    const posKey = tr.positionId || tr.id;
    const rem = remainingByPos.get(posKey) ?? 1;
    const est = estimateTradeLogPnlUsd(tr, cfg, rem);

    if (tr.stage === 'TP1' || tr.stage === 'TP2') {
      remainingByPos.set(posKey, Math.max(0, Number((rem - est.weightUsed).toFixed(4))));
    } else {
      remainingByPos.set(posKey, 0);
    }

    totalNetPnlUsd = roundDec(totalNetPnlUsd + est.pnlUsd, 2);
    if (tr.entryPrice && tr.price) {
      roiSum += est.roiPct;
      roiCount += 1;
    }
    if (!bestTrade || est.pnlUsd > bestTrade.pnlUsd) {
      bestTrade = {
        symbol: tr.symbol,
        stage: tr.stage,
        roiPct: est.roiPct,
        pnlUsd: est.pnlUsd,
      };
    }
  }

  const tpHits = tp1Hits + tp2Hits + tp3Hits;
  const decidedHits = tpHits + beSlHits + slHits;
  const winRatePct = decidedHits > 0 ? roundDec(((tpHits + beSlHits) / decidedHits) * 100, 1) : 0;
  const openCount =
    (state.activePosition ? 1 : 0) +
    (Array.isArray(state.trackedSignals) ? state.trackedSignals.length : 0);

  return {
    totalSignals,
    tp1Hits,
    tp2Hits,
    tp3Hits,
    tpHits,
    slHits,
    beSlHits,
    expiredCount,
    openCount,
    winRatePct,
    totalNetPnlUsd:
      cfg.mode !== 'SIGNAL_ONLY' && Number.isFinite(state.realizedPnlUsd)
        ? roundDec(state.realizedPnlUsd, 2)
        : totalNetPnlUsd,
    avgRoiPct: roiCount > 0 ? roundDec(roiSum / roiCount, 2) : 0,
    refAllocationUsd,
    bestTrade: bestTrade && bestTrade.pnlUsd > 0 ? bestTrade : undefined,
  };
}

function buildScoreboardFromTrades(
  trades: ScannerBotTradeLog[],
  wins: number,
  losses: number,
  config: ScannerBotConfig
): ScannerTelegramScoreboard {
  let totalSignals = 0;
  let tpHits = 0;
  let slHits = 0;
  let beSlHits = 0;

  const ordered = [...trades].reverse();
  const remainingByPos = new Map<string, number>();
  let cumulativePnlUsd = 0;

  for (const tr of ordered) {
    if (tr.stage === 'ENTRY') {
      totalSignals += 1;
      if (tr.positionId) remainingByPos.set(tr.positionId, 1);
      continue;
    }
    if (tr.stage === 'TP1' || tr.stage === 'TP2' || tr.stage === 'TP3') tpHits += 1;
    else if (tr.stage === 'STOP_LOSS') slHits += 1;
    else if (tr.stage === 'BREAKEVEN_SL') beSlHits += 1;

    const posKey = tr.positionId || tr.id;
    const rem = remainingByPos.get(posKey) ?? 1;
    const est = estimateTradeLogPnlUsd(tr, config, rem);
    if (tr.stage === 'TP1' || tr.stage === 'TP2') {
      remainingByPos.set(posKey, Math.max(0, Number((rem - est.weightUsed).toFixed(4))));
    } else {
      remainingByPos.set(posKey, 0);
    }
    cumulativePnlUsd = roundDec(cumulativePnlUsd + est.pnlUsd, 2);
  }

  return {
    totalSignals,
    tpHits,
    slHits,
    beSlHits,
    wins,
    losses,
    cumulativePnlUsd,
  };
}

export function formatScannerPerformanceReportHtml(params: {
  state: ScannerSingleBotState;
  channelInviteLink?: string;
}): { htmlMessage: string; plainPreview: string } {
  const { state, channelInviteLink } = params;
  const cfg = state.config;
  const resolvedLink = sanitizeChannelInviteLink(
    channelInviteLink || state.telegramChannel?.channelInviteLink
  );
  const summary = computeScannerPerformanceSummary(state);
  const pnlSign = summary.totalNetPnlUsd >= 0 ? '+' : '-';
  const pnlEmoji = summary.totalNetPnlUsd >= 0 ? '💰' : '📉';
  const pnlLabel =
    cfg.mode === 'SIGNAL_ONLY'
      ? `Benchmark Net PnL ($${summary.refAllocationUsd}/Signal)`
      : `Realized Net PnL (${cfg.mode})`;

  const lines: string[] = [
    `📊 <b>AUVYQ SIGNAL CHANNEL · PNL REPORT</b>`,
    `<i>Transparent Live Performance &amp; Accuracy Audit</i>`,
    `──────────────────`,
    `📢 <b>Total Signals Sent:</b> ${summary.totalSignals} (${summary.openCount} Active Watch)`,
    `✅ <b>Take-Profit Hits:</b> ${summary.tpHits} <i>(TP1: ${summary.tp1Hits} · TP2: ${summary.tp2Hits} · TP3: ${summary.tp3Hits})</i>`,
    `🛡️ <b>Breakeven Protected:</b> ${summary.beSlHits}`,
    `🛑 <b>Stop-Loss Hits:</b> ${summary.slHits}${summary.expiredCount > 0 ? ` · ⌛ Expired: ${summary.expiredCount}` : ''}`,
    `🎯 <b>Verified Hit Rate:</b> <b>${summary.winRatePct.toFixed(1)}%</b>`,
    `${pnlEmoji} <b>${escHtml(pnlLabel)}:</b> <b>${pnlSign}$${Math.abs(summary.totalNetPnlUsd).toFixed(2)} USDT</b>`,
    `📈 <b>Avg Stage ROI:</b> ${summary.avgRoiPct >= 0 ? '+' : ''}${summary.avgRoiPct.toFixed(2)}%`,
  ];

  if (summary.bestTrade) {
    lines.push(
      `🏆 <b>Top Performer:</b> ${escHtml(summary.bestTrade.symbol)} (${summary.bestTrade.stage} · +${summary.bestTrade.roiPct.toFixed(2)}% ROI · +$${summary.bestTrade.pnlUsd.toFixed(2)})`
    );
  }

  lines.push(
    cfg.mode === 'SIGNAL_ONLY'
      ? `📢 <i>Signal Only Benchmark (No Auto-Trade Executed)</i>`
      : `🤖 <i>${escHtml(cfg.mode)} Mode</i>`
  );
  lines.push(`🔗 <b>Join Signal Channel:</b> ${escHtml(resolvedLink)}`);

  return {
    htmlMessage: lines.join('\n'),
    plainPreview: `PnL Report: ${summary.totalSignals} Signals · ${summary.tpHits} TP · ${summary.slHits} SL · ${summary.winRatePct.toFixed(1)}% Win Rate · ${pnlSign}$${Math.abs(summary.totalNetPnlUsd).toFixed(2)}`,
  };
}

export function formatScannerChannelSignalHtml(params: {
  stage: PendingTelegramSignal['stage'];
  position: ScannerBotPosition;
  config: ScannerBotConfig;
  triggerPrice?: number;
  pnlUsd?: number;
  channelInviteLink?: string;
  triggeredAtIso?: string;
  scoreboard?: ScannerTelegramScoreboard;
}): { htmlMessage: string; plainPreview: string } {
  const {
    stage,
    position,
    config,
    triggerPrice,
    pnlUsd,
    channelInviteLink,
    triggeredAtIso,
    scoreboard,
  } = params;
  const resolvedLink = sanitizeChannelInviteLink(channelInviteLink);
  const sideIcon = position.side === 'LONG' ? '🟢 LONG' : '🔴 SHORT';
  const lev = Math.max(1, Number(position.leverage) || 1);
  const mktBadge =
    position.marketType === 'FUTURES' ? `FUTURES · ${lev}x` : 'SPOT';
  const signalOnlyTag =
    config.mode === 'SIGNAL_ONLY'
      ? '📢 <i>Signal Only (No Auto-Trade Executed)</i>'
      : `🤖 <i>${escHtml(config.mode)} Mode</i>`;
  const refAllocUsd = Math.max(10, Math.round(position.initialMarginUsed || config.investmentUsd || 150));

  if (stage === 'ENTRY') {
    const slRiskPct = Math.max(0.1, Number(config.stopLossPercent) || 4);
    const maxRrRatio = roundDec((Number(config.tp3Percent) || 10) / slRiskPct, 2);
    const htmlMessage = [
      `🚨 <b>AUVYQ COIN SCANNER SIGNAL</b> 🚨`,
      `🪙 <b>Coin:</b> ${escHtml(position.symbol)} (${escHtml(mktBadge)})`,
      `📊 <b>Direction:</b> <b>${sideIcon}</b>`,
      `⭐ <b>Scanner Score:</b> ${position.scanScore}/100`,
      ``,
      `💵 <b>Entry Price:</b> ${fmtPx(position.entryPrice)}`,
      `✅ <b>TP1 (+${config.tp1Percent}% · ${config.tp1ClosePercent}%):</b> ${fmtPx(position.tp1Price)}`,
      `✅ <b>TP2 (+${config.tp2Percent}% · ${config.tp2ClosePercent}%):</b> ${fmtPx(position.tp2Price)}`,
      `🏆 <b>TP3 (+${config.tp3Percent}%):</b> ${fmtPx(position.tp3Price)}`,
      `🛑 <b>Stop-Loss (-${config.stopLossPercent}%):</b> ${fmtPx(position.stopLossPrice)}`,
      `⚖️ <b>Risk : Reward:</b> 1 : ${maxRrRatio.toFixed(2)} (Max +${config.tp3Percent}% ROI · $${refAllocUsd} Ref)`,
      ``,
      `📌 <b>Reason:</b> ${escHtml(position.scanReason)}`,
      `🛡️ <i>SL → Breakeven on TP1 · SL → TP1 on TP2</i>`,
      signalOnlyTag,
      `🔗 <b>Join Signal Channel:</b> ${escHtml(resolvedLink)}`,
    ].join('\n');

    const plainPreview = `${position.symbol} ${position.side} (${mktBadge}) | Entry ${fmtPx(position.entryPrice)} | TP1 ${fmtPx(position.tp1Price)} | TP2 ${fmtPx(position.tp2Price)} | TP3 ${fmtPx(position.tp3Price)} | SL ${fmtPx(position.stopLossPrice)}`;
    return { htmlMessage, plainPreview };
  }

  const exitPx = triggerPrice && triggerPrice > 0 ? triggerPrice : position.entryPrice;
  const dir = position.side === 'LONG' ? 1 : -1;
  const spotMovePct =
    position.entryPrice > 0
      ? roundDec(dir * ((exitPx - position.entryPrice) / position.entryPrice) * 100, 2)
      : 0;
  const roiPct = roundDec(spotMovePct * lev, 2);
  const initialRiskPct = Math.max(0.1, Number(config.stopLossPercent) || 4);
  const rMultiple = roundDec(roiPct / initialRiskPct, 2);
  const rMultipleStr = `${rMultiple >= 0 ? '+' : ''}${rMultiple.toFixed(2)}R`;

  const bookedSharePct =
    stage === 'TP1'
      ? Math.max(10, Math.min(80, config.tp1ClosePercent || 35))
      : stage === 'TP2'
      ? Math.max(10, Math.min(80, config.tp2ClosePercent || 35))
      : 100;
  const fallbackPnlUsd = roundDec(
    refAllocUsd * (bookedSharePct / 100) * ((roiPct - lev * (FEE_RATE * 200 + SLIPPAGE_RATE * 200)) / 100),
    2
  );
  const effectivePnlUsd = typeof pnlUsd === 'number' && Number.isFinite(pnlUsd) ? pnlUsd : fallbackPnlUsd;
  const pnlSign = effectivePnlUsd >= 0 ? '+' : '-';
  const spotSign = spotMovePct >= 0 ? '+' : '';
  const roiSign = roiPct >= 0 ? '+' : '';
  const moveEmoji = roiPct >= 0 ? '📈' : '📉';
  const holdDur = formatSignalHoldDuration(position.openedAt, triggeredAtIso);

  const lines = [
    STAGE_HEADER_MAP[stage](position.symbol),
    `📊 <b>Signal:</b> ${sideIcon} (${escHtml(mktBadge)})`,
    `💵 <b>Exit / Trigger Price:</b> ${fmtPx(exitPx)}`,
    `📍 <b>Entry Price:</b> ${fmtPx(position.entryPrice)}`,
  ];
  if (stage === 'TP1' && config.moveSlToBeOnTp1) {
    lines.push(`🛡️ <b>Action:</b> Book ${config.tp1ClosePercent}% profit · Move SL → Breakeven (${fmtPx(position.stopLossPrice)})`);
    lines.push(`🎯 <b>Next Targets:</b> TP2 ${fmtPx(position.tp2Price)} · TP3 ${fmtPx(position.tp3Price)}`);
  } else if (stage === 'TP2' && config.moveSlToTp1OnTp2) {
    lines.push(`🛡️ <b>Action:</b> Book ${config.tp2ClosePercent}% profit · Lock SL → TP1 (${fmtPx(position.tp1Price)})`);
    lines.push(`🏆 <b>Final Target:</b> TP3 ${fmtPx(position.tp3Price)}`);
  } else if (stage === 'EXPIRED') {
    const tpProg = position.tp2Hit ? 'TP1 & TP2 Hit' : position.tp1Hit ? 'TP1 Hit' : 'No TP/SL Hit';
    lines.push(`⌛ <b>Status:</b> ${tpProg} · Closed from background watch list`);
  }

  lines.push(`──────────────────`);
  lines.push(
    `${moveEmoji} <b>PnL Report:</b> ${spotSign}${spotMovePct.toFixed(2)}% Spot · <b>${roiSign}${roiPct.toFixed(2)}% ROI</b>${lev > 1 ? ` (${lev}x)` : ''}`
  );

  if (config.mode === 'SIGNAL_ONLY') {
    const sliceTag = bookedSharePct < 100 ? ` · ${bookedSharePct}% Booked` : '';
    const pnlEmoji = effectivePnlUsd >= 0 ? '💰' : '📉';
    lines.push(
      `${pnlEmoji} <b>Est. PnL ($${refAllocUsd} Ref${sliceTag}):</b> <b>${pnlSign}$${Math.abs(effectivePnlUsd).toFixed(2)}</b> (${rMultipleStr})`
    );
  } else {
    const sliceTag = bookedSharePct < 100 ? ` (${bookedSharePct}% Partial)` : '';
    const pnlEmoji = effectivePnlUsd >= 0 ? '💰' : '📉';
    lines.push(
      `${pnlEmoji} <b>Realized Net PnL${sliceTag}:</b> <b>${pnlSign}$${Math.abs(effectivePnlUsd).toFixed(2)} USDT</b> (${rMultipleStr})`
    );
  }

  if (holdDur) {
    lines.push(`⏱️ <b>Hold Time:</b> ${holdDur}`);
  }

  if (scoreboard) {
    const decided = scoreboard.tpHits + scoreboard.beSlHits + scoreboard.slHits;
    if (scoreboard.totalSignals > 0 && decided > 0) {
      const winRate = roundDec(((scoreboard.tpHits + scoreboard.beSlHits) / decided) * 100, 1);
      const beSuffix = scoreboard.beSlHits > 0 ? ` · ${scoreboard.beSlHits} BE` : '';
      const cumTag =
        typeof scoreboard.cumulativePnlUsd === 'number'
          ? ` · Net ${scoreboard.cumulativePnlUsd >= 0 ? '+' : '-'}$${Math.abs(scoreboard.cumulativePnlUsd).toFixed(2)}`
          : '';
      lines.push(
        `📊 <b>Channel Scorecard:</b> ${scoreboard.totalSignals} Signals · ${scoreboard.tpHits} TP · ${scoreboard.slHits} SL${beSuffix} (${winRate.toFixed(1)}% Win${cumTag})`
      );
    } else if (scoreboard.wins + scoreboard.losses > 0) {
      const wr = roundDec((scoreboard.wins / (scoreboard.wins + scoreboard.losses)) * 100, 1);
      lines.push(
        `📊 <b>Channel Scorecard:</b> ${scoreboard.wins}W · ${scoreboard.losses}L (${wr.toFixed(1)}% Win Rate)`
      );
    }
  }

  lines.push(signalOnlyTag);
  lines.push(`🔗 <b>Join Signal Channel:</b> ${escHtml(resolvedLink)}`);

  return {
    htmlMessage: lines.join('\n'),
    plainPreview: `[${stage}] ${position.symbol} @ ${fmtPx(exitPx)} (${roiSign}${roiPct.toFixed(2)}% ROI · ${pnlSign}$${Math.abs(effectivePnlUsd).toFixed(2)})`,
  };
}

export function buildManualCandidateTelegramSignal(params: {
  candidate: ScannedCoinCandidate;
  config: ScannerBotConfig;
  channelInviteLink?: string;
}): PendingTelegramSignal {
  const { candidate, config, channelInviteLink } = params;
  const side: 'LONG' | 'SHORT' =
    config.marketType === 'SPOT'
      ? 'LONG'
      : config.sidePreference === 'AUTO'
      ? candidate.recommendedSide
      : config.sidePreference;
  const lev = config.marketType === 'FUTURES' ? Math.max(1, Math.min(10, config.leverage)) : 1;
  const targets = calculateScannerTargets({
    entryPrice: candidate.price,
    side,
    marketType: config.marketType,
    leverage: lev,
    tp1Percent: config.tp1Percent,
    tp2Percent: config.tp2Percent,
    tp3Percent: config.tp3Percent,
    stopLossPercent: config.stopLossPercent,
  });

  const mockPos: ScannerBotPosition = {
    id: makeId('sc_sig'),
    symbol: candidate.symbol,
    marketType: config.marketType,
    side,
    leverage: lev,
    entryPrice: candidate.price,
    quantity: 0,
    initialQuantity: 0,
    marginUsed: 0,
    initialMarginUsed: 0,
    entryFee: 0,
    tp1Price: targets.tp1Price,
    tp2Price: targets.tp2Price,
    tp3Price: targets.tp3Price,
    stopLossPrice: targets.stopLossPrice,
    tp1Hit: false,
    tp2Hit: false,
    bestPrice: candidate.price,
    openedAt: new Date().toISOString(),
    scanScore: candidate.score,
    scanReason: candidate.reason,
  };

  const formatted = formatScannerChannelSignalHtml({
    stage: 'ENTRY',
    position: mockPos,
    config,
    channelInviteLink,
  });

  return {
    id: makeId('tg_sig'),
    stage: 'ENTRY',
    symbol: candidate.symbol,
    side,
    htmlMessage: formatted.htmlMessage,
    plainPreview: formatted.plainPreview,
  };
}

export function evaluateScannerSingleBotTick(params: {
  state: ScannerSingleBotState;
  tickers: CryptoTicker[];
  candidates?: ScannedCoinCandidate[];
  orderBooksBySymbol?: Map<string, OrderBookSnapshot>;
  requireSpotOrderBook?: boolean;
  now?: Date;
}): {
  updatedState: ScannerSingleBotState;
  changed: boolean;
  pendingRealOrders: PendingRealScannerOrder[];
  pendingTelegramSignals: PendingTelegramSignal[];
} {
  const {
    state,
    tickers,
    candidates = [],
    orderBooksBySymbol,
    requireSpotOrderBook = false,
    now = new Date(),
  } = params;
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const cfg = state.config;
  const tgCfg = state.telegramChannel || createDefaultTelegramChannelConfig();
  const isSignalOnly = cfg.mode === 'SIGNAL_ONLY';
  const isPaper = cfg.mode === 'PAPER';
  const isRealExchange = cfg.mode === 'TESTNET' || cfg.mode === 'LIVE';
  const venueLabel = isSignalOnly
    ? 'TELEGRAM_SIGNAL_ONLY'
    : isPaper
    ? 'ISOLATED_SCANNER_PAPER'
    : `${state.separateApiKey.exchangeId.toUpperCase()}_${cfg.mode}`;

  if (state.status !== 'RUNNING') {
    return {
      updatedState: state,
      changed: false,
      pendingRealOrders: [],
      pendingTelegramSignals: [],
    };
  }

  let changed = false;
  const prevTracked: ScannerBotPosition[] = Array.isArray(state.trackedSignals)
    ? state.trackedSignals.map((p) => ({ ...p }))
    : [];
  let nextPos: ScannerBotPosition | null = state.activePosition ? { ...state.activePosition } : null;
  let nextPaperBal = state.paperBalanceUsd;
  let nextRealizedPnl = state.realizedPnlUsd;
  let nextWins = state.winCount;
  let nextLosses = state.lossCount;
  let nextStatus: ScannerSingleBotState['status'] = state.status;
  let nextLastClosedAtMs = state.lastClosedAtMs;
  let nextLastSignalEntryAtMs = state.lastSignalEntryAtMs;
  let nextLastSignalSymbol = state.lastSignalSymbol;
  const newTrades: ScannerBotTradeLog[] = [];
  const newLogs: ScannerSingleBotState['logs'] = [];
  const pendingRealOrders: PendingRealScannerOrder[] = [];
  const pendingTelegramSignals: PendingTelegramSignal[] = [];

  const findPrice = (symbol: string): number => {
    const t = tickers.find((tk) => tk.symbol === symbol);
    if (t && t.price > 0) return t.price;
    const c = candidates.find((cand) => cand.symbol === symbol);
    return c && c.price > 0 ? c.price : 0;
  };

  const resolveOrderBook = (symbol: string): OrderBookSnapshot | undefined => {
    if (!orderBooksBySymbol) return undefined;
    const clean = symbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return orderBooksBySymbol.get(symbol) || orderBooksBySymbol.get(clean);
  };

  const resolveSpotMarketFill = (
    symbol: string,
    side: 'BUY' | 'SELL',
    quantityToFill: number,
    fallbackPrice: number
  ): {
    ok: boolean;
    execPx: number;
    spreadPercent?: number;
    slippagePercent?: number;
    reason?: string;
  } => {
    const ob = resolveOrderBook(symbol);
    if (ob) {
      const sim = simulateOrderBookMatch({
        side,
        type: 'MARKET',
        symbol,
        quantityToFill,
        orderBook: ob,
        feeRate: FEE_RATE,
        nowMs,
      });
      if (!sim.matched || !(sim.averageFillPrice > 0)) {
        return {
          ok: false,
          execPx: 0,
          reason: sim.rejectReason || sim.unfilledReason || `Order book rejected ${side} for ${symbol}`,
        };
      }
      return {
        ok: true,
        execPx: sim.averageFillPrice,
        spreadPercent: sim.spreadPercent,
        slippagePercent: sim.slippagePercent,
      };
    }

    if (requireSpotOrderBook && !isSignalOnly) {
      return {
        ok: false,
        execPx: 0,
        reason: `Unavailable Binance Spot order book for ${symbol}; refusing fallback execution.`,
      };
    }

    const fallbackExec =
      side === 'BUY'
        ? roundPx(fallbackPrice * (1 + SLIPPAGE_RATE), fallbackPrice)
        : roundPx(fallbackPrice * (1 - SLIPPAGE_RATE), fallbackPrice);
    return {
      ok: true,
      execPx: fallbackExec,
    };
  };

  const recordExpiredSignal = (expiredPos: ScannerBotPosition, reason: string) => {
    const markPx = findPrice(expiredPos.symbol) || expiredPos.bestPrice || expiredPos.entryPrice;
    const dir = expiredPos.side === 'LONG' ? 1 : -1;
    const rawPnl = dir * expiredPos.quantity * (markPx - expiredPos.entryPrice);
    const estExitFee = roundDec(markPx * expiredPos.quantity * FEE_RATE, 4);
    const netPnl = roundDec(rawPnl - expiredPos.entryFee - estExitFee, 2);
    const outcome: 'WIN' | 'LOSS' = expiredPos.tp1Hit || netPnl >= 0 ? 'WIN' : 'LOSS';

    newTrades.push({
      id: makeId('sc_tr'),
      timestamp: nowIso,
      symbol: expiredPos.symbol,
      marketType: expiredPos.marketType,
      side: expiredPos.side,
      stage: 'EXPIRED',
      price: markPx,
      quantity: isSignalOnly ? 0 : expiredPos.quantity,
      notionalUsd: isSignalOnly ? 0 : roundDec(markPx * expiredPos.quantity, 2),
      feeUsd: isSignalOnly ? 0 : roundDec(estExitFee, 2),
      pnlUsd: isSignalOnly ? 0 : netPnl,
      outcome,
      reason: isSignalOnly ? `[SIGNAL ONLY] ${reason}` : reason,
      mode: cfg.mode,
      venue: venueLabel,
      positionId: expiredPos.id,
      entryPrice: expiredPos.entryPrice,
      tp1Price: expiredPos.tp1Price,
      tp2Price: expiredPos.tp2Price,
      tp3Price: expiredPos.tp3Price,
      stopLossPrice: expiredPos.stopLossPrice,
      leverage: expiredPos.leverage,
      scanScore: expiredPos.scanScore,
    });

    newLogs.push({
      id: makeId('sc_exp'),
      timestamp: nowIso,
      level: 'INFO',
      message: `⌛ [EXPIRED SIGNAL] ${expiredPos.symbol} (${expiredPos.side}) closed @ ${fmtPx(markPx)} — ${reason}`,
    });

    if (tgCfg.enabled && tgCfg.sendTpSlUpdates) {
      const formatted = formatScannerChannelSignalHtml({
        stage: 'EXPIRED',
        position: expiredPos,
        config: cfg,
        triggerPrice: markPx,
        pnlUsd: netPnl,
        channelInviteLink: tgCfg.channelInviteLink,
        triggeredAtIso: nowIso,
        scoreboard: buildScoreboardFromTrades(
          [...newTrades, ...(state.trades || [])],
          nextWins,
          nextLosses,
          cfg
        ),
      });
      pendingTelegramSignals.push({
        id: makeId('tg_sig'),
        stage: 'EXPIRED',
        symbol: expiredPos.symbol,
        side: expiredPos.side,
        htmlMessage: formatted.htmlMessage,
        plainPreview: formatted.plainPreview,
      });
    }
    changed = true;
  };

  let nextTrackedSignals: ScannerBotPosition[] = [];
  for (const sigPos of prevTracked) {
    const openedMs = Date.parse(sigPos.openedAt || '');
    if (Number.isFinite(openedMs) && nowMs - openedMs >= MAX_TRACKED_SIGNAL_AGE_MS) {
      recordExpiredSignal(sigPos, '72h Watch Window Expired');
    } else {
      nextTrackedSignals.push(sigPos);
    }
  }

  const evaluateTrackedPosition = (
    inputPos: ScannerBotPosition,
    isPrimaryActive: boolean
  ): ScannerBotPosition | null => {
    let workingPos: ScannerBotPosition | null = { ...inputPos };
    const currentPrice = findPrice(workingPos.symbol);
    if (!(currentPrice > 0)) {
      return workingPos;
    }

    const isLong = workingPos.side === 'LONG';
    const dir = isLong ? 1 : -1;
    workingPos.bestPrice = isLong
      ? Math.max(workingPos.bestPrice, currentPrice)
      : Math.min(workingPos.bestPrice, currentPrice);

    const closeFull = (
      stage: 'TP3' | 'STOP_LOSS' | 'BREAKEVEN_SL',
      reason: string
    ) => {
      if (!workingPos) return;
      let execPx = isLong
        ? roundPx(currentPrice * (1 - SLIPPAGE_RATE), currentPrice)
        : roundPx(currentPrice * (1 + SLIPPAGE_RATE), currentPrice);
      let spreadPercent: number | undefined;
      let slippagePercent: number | undefined;

      if (workingPos.marketType === 'SPOT') {
        const spotFill = resolveSpotMarketFill(
          workingPos.symbol,
          isLong ? 'SELL' : 'BUY',
          workingPos.quantity,
          currentPrice
        );
        if (!spotFill.ok) {
          if (isPrimaryActive) {
            newLogs.push({
              id: makeId('sc_ob_warn'),
              timestamp: nowIso,
              level: 'WARN',
              message: `⚠️ [SPOT ORDER BOOK WAIT] ${spotFill.reason || `Skipped ${stage} exit without live Spot depth`}`,
            });
            changed = true;
          }
          return;
        }
        execPx = spotFill.execPx;
        spreadPercent = spotFill.spreadPercent;
        slippagePercent = spotFill.slippagePercent;
      }

      const exitNotional = roundDec(execPx * workingPos.quantity, 2);
      const exitFee = roundDec(exitNotional * FEE_RATE, 4);
      const rawPnl = dir * workingPos.quantity * (execPx - workingPos.entryPrice);
      const netPnl = roundDec(rawPnl - workingPos.entryFee - exitFee, 2);
      const effectiveNetPnl = isPaper
        ? Math.max(-roundDec(workingPos.marginUsed, 2), netPnl)
        : netPnl;
      const outcome: 'WIN' | 'LOSS' = effectiveNetPnl >= 0 ? 'WIN' : 'LOSS';

      if (isPrimaryActive && isPaper) {
        nextPaperBal = roundDec(nextPaperBal + Math.max(0, workingPos.marginUsed + effectiveNetPnl), 2);
      }
      if (isPrimaryActive && !isSignalOnly) {
        nextRealizedPnl = roundDec(nextRealizedPnl + effectiveNetPnl, 2);
      }
      if (effectiveNetPnl >= 0) nextWins += 1;
      else nextLosses += 1;

      newTrades.push({
        id: makeId('sc_tr'),
        timestamp: nowIso,
        symbol: workingPos.symbol,
        marketType: workingPos.marketType,
        side: workingPos.side,
        stage,
        price: execPx,
        quantity: isSignalOnly ? 0 : workingPos.quantity,
        notionalUsd: isSignalOnly ? 0 : exitNotional,
        feeUsd: isSignalOnly ? 0 : roundDec(exitFee, 2),
        pnlUsd: isSignalOnly ? 0 : effectiveNetPnl,
        outcome,
        reason: isSignalOnly ? `[SIGNAL ONLY] ${reason}` : reason,
        mode: cfg.mode,
        venue: venueLabel,
        positionId: workingPos.id,
        entryPrice: workingPos.entryPrice,
        tp1Price: workingPos.tp1Price,
        tp2Price: workingPos.tp2Price,
        tp3Price: workingPos.tp3Price,
        stopLossPrice: workingPos.stopLossPrice,
        leverage: workingPos.leverage,
        scanScore: workingPos.scanScore,
        ...(spreadPercent !== undefined ? { spreadPercent } : {}),
        ...(slippagePercent !== undefined ? { slippagePercent } : {}),
      });

      newLogs.push({
        id: makeId('sc_log'),
        timestamp: nowIso,
        level: effectiveNetPnl >= 0 ? 'SUCCESS' : 'WARN',
        message: isSignalOnly
          ? `📢 [${stage} SIGNAL] ${workingPos.symbol} (${workingPos.side}) @ ${fmtPx(execPx)}`
          : `[${stage}] ${workingPos.symbol} (${workingPos.side}) @ ${fmtPx(execPx)} · Net ${effectiveNetPnl >= 0 ? '+' : '-'}$${Math.abs(effectiveNetPnl).toFixed(2)}`,
      });

      if (tgCfg.enabled && tgCfg.sendTpSlUpdates) {
        const formatted = formatScannerChannelSignalHtml({
          stage,
          position: workingPos,
          config: cfg,
          triggerPrice: execPx,
          pnlUsd: effectiveNetPnl,
          channelInviteLink: tgCfg.channelInviteLink,
          triggeredAtIso: nowIso,
          scoreboard: buildScoreboardFromTrades(
            [...newTrades, ...(state.trades || [])],
            nextWins,
            nextLosses,
            cfg
          ),
        });
        pendingTelegramSignals.push({
          id: makeId('tg_sig'),
          stage,
          symbol: workingPos.symbol,
          side: workingPos.side,
          htmlMessage: formatted.htmlMessage,
          plainPreview: formatted.plainPreview,
        });
      }

      if (isPrimaryActive && isRealExchange) {
        pendingRealOrders.push({
          stage,
          symbol: workingPos.symbol,
          side: isLong ? 'SELL' : 'BUY',
          marketType: workingPos.marketType,
          quantity: workingPos.quantity,
          leverage: workingPos.leverage,
          reduceOnly: workingPos.marketType === 'FUTURES',
          positionSide: workingPos.marketType === 'FUTURES' ? workingPos.side : undefined,
        });
      }

      workingPos = null;
      if (isPrimaryActive) {
        nextLastClosedAtMs = nowMs;
        if (!cfg.autoContinueNextCoin) {
          nextStatus = 'PAUSED';
        }
      }
      changed = true;
    };

    const closePartial = (
      targetQty: number,
      stage: 'TP1' | 'TP2',
      reason: string
    ) => {
      if (!workingPos || workingPos.quantity <= EPS) return;
      const dec = qtyDecimals(currentPrice);
      const closeQty = Math.min(workingPos.quantity, Number(Math.max(0, targetQty).toFixed(Math.max(2, dec))));
      const remaining = Number((workingPos.quantity - closeQty).toFixed(8));
      if (closeQty <= EPS || remaining <= EPS || (!isSignalOnly && remaining * currentPrice < 10)) {
        closeFull('TP3', `${reason} (Full Close)`);
        return;
      }

      const ratio = Math.min(1, closeQty / workingPos.quantity);
      const releasedMargin = roundDec(workingPos.marginUsed * ratio, 2);
      const allocEntryFee = roundDec(workingPos.entryFee * ratio, 4);
      let execPx = isLong
        ? roundPx(currentPrice * (1 - SLIPPAGE_RATE), currentPrice)
        : roundPx(currentPrice * (1 + SLIPPAGE_RATE), currentPrice);
      let spreadPercent: number | undefined;
      let slippagePercent: number | undefined;

      if (workingPos.marketType === 'SPOT') {
        const spotFill = resolveSpotMarketFill(
          workingPos.symbol,
          isLong ? 'SELL' : 'BUY',
          closeQty,
          currentPrice
        );
        if (!spotFill.ok) {
          if (isPrimaryActive) {
            newLogs.push({
              id: makeId('sc_ob_warn'),
              timestamp: nowIso,
              level: 'WARN',
              message: `⚠️ [SPOT ORDER BOOK WAIT] ${spotFill.reason || `Skipped ${stage} partial exit without live Spot depth`}`,
            });
            changed = true;
          }
          return;
        }
        execPx = spotFill.execPx;
        spreadPercent = spotFill.spreadPercent;
        slippagePercent = spotFill.slippagePercent;
      }

      const exitNotional = roundDec(execPx * closeQty, 2);
      const exitFee = roundDec(exitNotional * FEE_RATE, 4);
      const rawPnl = dir * closeQty * (execPx - workingPos.entryPrice);
      const netPnl = roundDec(rawPnl - allocEntryFee - exitFee, 2);
      const effectiveNetPnl = isPaper
        ? Math.max(-releasedMargin, netPnl)
        : netPnl;

      if (isPrimaryActive && isPaper) {
        nextPaperBal = roundDec(nextPaperBal + Math.max(0, releasedMargin + effectiveNetPnl), 2);
      }
      if (isPrimaryActive && !isSignalOnly) {
        nextRealizedPnl = roundDec(nextRealizedPnl + effectiveNetPnl, 2);
      }
      if (effectiveNetPnl >= 0) nextWins += 1;
      else nextLosses += 1;

      newTrades.push({
        id: makeId('sc_tr'),
        timestamp: nowIso,
        symbol: workingPos.symbol,
        marketType: workingPos.marketType,
        side: workingPos.side,
        stage,
        price: execPx,
        quantity: isSignalOnly ? 0 : closeQty,
        notionalUsd: isSignalOnly ? 0 : exitNotional,
        feeUsd: isSignalOnly ? 0 : roundDec(exitFee, 2),
        pnlUsd: isSignalOnly ? 0 : effectiveNetPnl,
        outcome: effectiveNetPnl >= 0 ? 'WIN' : 'LOSS',
        reason: isSignalOnly ? `[SIGNAL ONLY] ${reason}` : reason,
        mode: cfg.mode,
        venue: venueLabel,
        positionId: workingPos.id,
        entryPrice: workingPos.entryPrice,
        tp1Price: workingPos.tp1Price,
        tp2Price: workingPos.tp2Price,
        tp3Price: workingPos.tp3Price,
        stopLossPrice: workingPos.stopLossPrice,
        leverage: workingPos.leverage,
        scanScore: workingPos.scanScore,
        ...(spreadPercent !== undefined ? { spreadPercent } : {}),
        ...(slippagePercent !== undefined ? { slippagePercent } : {}),
      });

      newLogs.push({
        id: makeId('sc_log'),
        timestamp: nowIso,
        level: 'SUCCESS',
        message: isSignalOnly
          ? `📢 [${stage} SIGNAL] ${workingPos.symbol} reached ${fmtPx(execPx)}`
          : `[${stage} HIT] ${workingPos.symbol} closed ${closeQty} @ ${fmtPx(execPx)} · ${effectiveNetPnl >= 0 ? '+' : '-'}$${Math.abs(effectiveNetPnl).toFixed(2)}`,
      });

      if (isPrimaryActive && isRealExchange) {
        pendingRealOrders.push({
          stage,
          symbol: workingPos.symbol,
          side: isLong ? 'SELL' : 'BUY',
          marketType: workingPos.marketType,
          quantity: closeQty,
          leverage: workingPos.leverage,
          reduceOnly: workingPos.marketType === 'FUTURES',
          positionSide: workingPos.marketType === 'FUTURES' ? workingPos.side : undefined,
        });
      }

      workingPos = {
        ...workingPos,
        quantity: remaining,
        marginUsed: Math.max(0, roundDec(workingPos.marginUsed - releasedMargin, 2)),
        entryFee: Math.max(0, roundDec(workingPos.entryFee - allocEntryFee, 4)),
      };

      if (tgCfg.enabled && tgCfg.sendTpSlUpdates) {
        const previewPos = {
          ...workingPos,
          stopLossPrice:
            stage === 'TP1' && cfg.moveSlToBeOnTp1
              ? roundPx(
                  workingPos.entryPrice * (1 + (isLong ? 1 : -1) * (FEE_RATE * 2 + SLIPPAGE_RATE * 2 + 0.001)),
                  currentPrice
                )
              : stage === 'TP2' && cfg.moveSlToTp1OnTp2
              ? workingPos.tp1Price
              : workingPos.stopLossPrice,
        };
        const formatted = formatScannerChannelSignalHtml({
          stage,
          position: previewPos,
          config: cfg,
          triggerPrice: execPx,
          pnlUsd: effectiveNetPnl,
          channelInviteLink: tgCfg.channelInviteLink,
          triggeredAtIso: nowIso,
          scoreboard: buildScoreboardFromTrades(
            [...newTrades, ...(state.trades || [])],
            nextWins,
            nextLosses,
            cfg
          ),
        });
        pendingTelegramSignals.push({
          id: makeId('tg_sig'),
          stage,
          symbol: workingPos.symbol,
          side: workingPos.side,
          htmlMessage: formatted.htmlMessage,
          plainPreview: formatted.plainPreview,
        });
      }

      changed = true;
    };

    const hitSl = isLong ? currentPrice <= workingPos.stopLossPrice : currentPrice >= workingPos.stopLossPrice;
    const hitTp3 = isLong ? currentPrice >= workingPos.tp3Price : currentPrice <= workingPos.tp3Price;
    const hitTp2 = isLong ? currentPrice >= workingPos.tp2Price : currentPrice <= workingPos.tp2Price;
    const hitTp1 = isLong ? currentPrice >= workingPos.tp1Price : currentPrice <= workingPos.tp1Price;

    if (hitSl) {
      const isProtectedSl = workingPos.tp1Hit && cfg.moveSlToBeOnTp1;
      closeFull(
        isProtectedSl ? 'BREAKEVEN_SL' : 'STOP_LOSS',
        workingPos.tp2Hit && cfg.moveSlToTp1OnTp2
          ? `Protected SL @ TP1 (${fmtPx(workingPos.stopLossPrice)})`
          : isProtectedSl
          ? `Protected SL Exit (${fmtPx(workingPos.stopLossPrice)})`
          : `Stop-Loss triggered (-${cfg.stopLossPercent}%)`
      );
    } else if (hitTp3) {
      closeFull('TP3', `TP3 Final Target (+${cfg.tp3Percent}%)`);
    } else {
      if (!workingPos.tp1Hit && hitTp1) {
        const qty1 = workingPos.initialQuantity * (Math.max(10, Math.min(80, cfg.tp1ClosePercent)) / 100);
        closePartial(qty1, 'TP1', `TP1 Target (+${cfg.tp1Percent}%)`);
        if (workingPos) {
          workingPos.tp1Hit = true;
          if (cfg.moveSlToBeOnTp1) {
            const feeBuffer = FEE_RATE * 2 + SLIPPAGE_RATE * 2 + 0.001;
            const bePx = isLong
              ? roundPx(workingPos.entryPrice * (1 + feeBuffer), currentPrice)
              : roundPx(workingPos.entryPrice * (1 - feeBuffer), currentPrice);
            workingPos.stopLossPrice = isLong
              ? Math.max(workingPos.stopLossPrice, bePx)
              : Math.min(workingPos.stopLossPrice, bePx);
            newLogs.push({
              id: makeId('sc_log'),
              timestamp: nowIso,
              level: 'INFO',
              message: `${workingPos.symbol} SL moved to Breakeven (${fmtPx(workingPos.stopLossPrice)}) after TP1`,
            });
          }
          changed = true;
        }
      }

      if (workingPos && !workingPos.tp2Hit && hitTp2) {
        const qty2 = workingPos.initialQuantity * (Math.max(10, Math.min(80, cfg.tp2ClosePercent)) / 100);
        const lockTp1Px = workingPos.tp1Price;
        closePartial(qty2, 'TP2', `TP2 Target (+${cfg.tp2Percent}%)`);
        if (workingPos) {
          workingPos.tp2Hit = true;
          if (cfg.moveSlToTp1OnTp2) {
            workingPos.stopLossPrice = isLong
              ? Math.max(workingPos.stopLossPrice, lockTp1Px)
              : Math.min(workingPos.stopLossPrice, lockTp1Px);
            newLogs.push({
              id: makeId('sc_log'),
              timestamp: nowIso,
              level: 'INFO',
              message: `${workingPos.symbol} SL locked at TP1 (${fmtPx(workingPos.stopLossPrice)}) after TP2`,
            });
          }
          changed = true;
        }
      }
    }

    return workingPos;
  };

  // 1. MANAGE ACTIVE POSITION + ANY PREVIOUSLY ROTATED OPEN SIGNALS (TP1 -> TP2 -> TP3 -> SL)
  if (nextPos) {
    nextPos = evaluateTrackedPosition(nextPos, true);
  }
  if (nextTrackedSignals.length > 0) {
    const updatedTracked: ScannerBotPosition[] = [];
    for (const trackedPos of nextTrackedSignals) {
      const nextTracked = evaluateTrackedPosition(trackedPos, false);
      if (nextTracked) {
        updatedTracked.push(nextTracked);
      }
    }
    nextTrackedSignals = updatedTracked;
  }

  // 1B. HOURLY SIGNAL CADENCE ROTATION (Preserves open signal in trackedSignals so TP1/TP2/TP3/SL alerts still fire!)
  const signalCadenceMs = Math.max(0, Number(cfg.signalCadenceMinutes ?? 35)) * 60_000;
  if (
    isSignalOnly &&
    nextPos &&
    nextStatus === 'RUNNING' &&
    cfg.autoContinueNextCoin &&
    signalCadenceMs > 0 &&
    typeof nextLastSignalEntryAtMs === 'number' &&
    nowMs - nextLastSignalEntryAtMs >= signalCadenceMs
  ) {
    const checkPool = candidates.length > 0 ? candidates : scoreLocalTickersForScanner(tickers, cfg);
    const hasReadyCandidate = checkPool.some((c) => c.score >= cfg.minScannerScore);
    if (hasReadyCandidate) {
      const rotatedPos = nextPos;
      const combined = [
        rotatedPos,
        ...nextTrackedSignals.filter((s) => s.id !== rotatedPos.id),
      ];
      if (combined.length > MAX_TRACKED_SIGNALS) {
        const overflow = combined.slice(MAX_TRACKED_SIGNALS);
        for (const extraPos of overflow) {
          recordExpiredSignal(extraPos, `Max Concurrent Watch Limit (${MAX_TRACKED_SIGNALS}) Reached`);
        }
      }
      nextTrackedSignals = combined.slice(0, MAX_TRACKED_SIGNALS);
      newLogs.push({
        id: makeId('sc_rot'),
        timestamp: nowIso,
        level: 'INFO',
        message: rotatedPos.tp1Hit
          ? `⏱️ Signal cadence (${cfg.signalCadenceMinutes}m) reached — rotating to next setup while still tracking ${rotatedPos.symbol} for TP2/TP3/SL.`
          : `⏱️ Signal cadence (${cfg.signalCadenceMinutes}m) reached — rotating to next top setup while still tracking ${rotatedPos.symbol} for TP1/TP2/TP3/SL.`,
      });
      nextPos = null;
      changed = true;
    }
  }

  // 2. SINGLE-BOT ENTRY WHEN FLAT
  if (!nextPos && nextStatus === 'RUNNING') {
    const inCloseCooldown =
      typeof nextLastClosedAtMs === 'number' &&
      cfg.cooldownMs > 0 &&
      nowMs - nextLastClosedAtMs < cfg.cooldownMs;
    const inSignalRateGuard =
      isSignalOnly &&
      typeof nextLastSignalEntryAtMs === 'number' &&
      signalCadenceMs > 0 &&
      nowMs - nextLastSignalEntryAtMs < signalCadenceMs;

    if (!inCloseCooldown && !inSignalRateGuard) {
      const pool = candidates.length > 0 ? candidates : scoreLocalTickersForScanner(tickers, cfg);
      const trackedSymbols = new Set(nextTrackedSignals.map((s) => s.symbol));
      const chosen = cfg.autoPickTopCoin
        ? pool.find(
            (c) =>
              c.score >= cfg.minScannerScore &&
              c.symbol !== nextLastSignalSymbol &&
              !trackedSymbols.has(c.symbol)
          ) ||
          pool.find((c) => c.score >= cfg.minScannerScore && c.symbol !== nextLastSignalSymbol) ||
          pool.find((c) => c.score >= cfg.minScannerScore)
        : pool.find((c) => c.symbol === cfg.selectedSymbol) ||
          (() => {
            const p = findPrice(cfg.selectedSymbol);
            if (!(p > 0)) return undefined;
            return {
              symbol: cfg.selectedSymbol,
              price: p,
              change24h: 0,
              volatilityPct: 3,
              volume24h: 0,
              rangePositionPct: 50,
              score: 70,
              recommendedSide:
                cfg.marketType === 'SPOT'
                  ? ('LONG' as const)
                  : cfg.sidePreference === 'SHORT'
                  ? ('SHORT' as const)
                  : ('LONG' as const),
              reason: 'Manual Coin Selection',
              source: 'MANUAL',
            };
          })();

      if (chosen) {
        const markPx = findPrice(chosen.symbol) || chosen.price;
        const margin = Math.max(10, cfg.investmentUsd);
        const canAfford = !isPaper || nextPaperBal >= margin;

        if (markPx > 0 && canAfford) {
          const side: 'LONG' | 'SHORT' =
            cfg.marketType === 'SPOT'
              ? 'LONG'
              : cfg.sidePreference === 'AUTO'
              ? chosen.recommendedSide
              : cfg.sidePreference;
          const lev = cfg.marketType === 'FUTURES' ? Math.max(1, Math.min(10, cfg.leverage)) : 1;
          const notional = roundDec(margin * lev, 2);
          const initDec = qtyDecimals(markPx);
          const initEstQty = Number((notional / markPx).toFixed(Math.max(2, initDec)));
          let execPx =
            side === 'LONG'
              ? roundPx(markPx * (1 + SLIPPAGE_RATE), markPx)
              : roundPx(markPx * (1 - SLIPPAGE_RATE), markPx);
          let entrySpreadPercent: number | undefined;
          let entrySlippagePercent: number | undefined;
          let spotBookBlockedReason: string | undefined;

          if (cfg.marketType === 'SPOT') {
            const spotEntry = resolveSpotMarketFill(chosen.symbol, 'BUY', Math.max(initEstQty, 0.0001), markPx);
            if (!spotEntry.ok) {
              spotBookBlockedReason = spotEntry.reason || `Unavailable Binance Spot order book for ${chosen.symbol}`;
            } else {
              execPx = spotEntry.execPx;
              entrySpreadPercent = spotEntry.spreadPercent;
              entrySlippagePercent = spotEntry.slippagePercent;
            }
          }

          const dec = qtyDecimals(execPx || markPx);
          const qty = !spotBookBlockedReason && execPx > 0 ? Number((notional / execPx).toFixed(Math.max(2, dec))) : 0;
          const entryFee = roundDec(notional * FEE_RATE, 4);

          if (spotBookBlockedReason) {
            newLogs.push({
              id: makeId('sc_ob_skip'),
              timestamp: nowIso,
              level: 'WARN',
              message: `⚠️ [SPOT ORDER BOOK REJECTED] ${spotBookBlockedReason}`,
            });
            changed = true;
          } else if (qty > EPS) {
            const targets = calculateScannerTargets({
              entryPrice: execPx,
              side,
              marketType: cfg.marketType,
              leverage: lev,
              tp1Percent: cfg.tp1Percent,
              tp2Percent: cfg.tp2Percent,
              tp3Percent: cfg.tp3Percent,
              stopLossPercent: cfg.stopLossPercent,
            });

            if (isPaper) {
              nextPaperBal = roundDec(Math.max(0, nextPaperBal - margin), 2);
            }

            nextPos = {
              id: makeId('sc_pos'),
              symbol: chosen.symbol,
              marketType: cfg.marketType,
              side,
              leverage: lev,
              entryPrice: execPx,
              quantity: qty,
              initialQuantity: qty,
              marginUsed: margin,
              initialMarginUsed: margin,
              entryFee,
              tp1Price: targets.tp1Price,
              tp2Price: targets.tp2Price,
              tp3Price: targets.tp3Price,
              stopLossPrice: targets.stopLossPrice,
              tp1Hit: false,
              tp2Hit: false,
              bestPrice: execPx,
              openedAt: nowIso,
              scanScore: chosen.score,
              scanReason: chosen.reason,
            };

            newTrades.push({
              id: makeId('sc_tr'),
              timestamp: nowIso,
              symbol: chosen.symbol,
              marketType: cfg.marketType,
              side,
              stage: 'ENTRY',
              price: execPx,
              quantity: isSignalOnly ? 0 : qty,
              notionalUsd: isSignalOnly ? 0 : notional,
              feeUsd: isSignalOnly ? 0 : roundDec(entryFee, 2),
              pnlUsd: 0,
              reason: isSignalOnly
                ? `[SIGNAL ONLY · NO TRADE] Score ${chosen.score} · ${chosen.reason}`
                : `Scanner Score ${chosen.score} · ${chosen.reason}`,
              mode: cfg.mode,
              venue: venueLabel,
              positionId: nextPos.id,
              entryPrice: execPx,
              tp1Price: targets.tp1Price,
              tp2Price: targets.tp2Price,
              tp3Price: targets.tp3Price,
              stopLossPrice: targets.stopLossPrice,
              leverage: lev,
              scanScore: chosen.score,
              ...(entrySpreadPercent !== undefined ? { spreadPercent: entrySpreadPercent } : {}),
              ...(entrySlippagePercent !== undefined ? { slippagePercent: entrySlippagePercent } : {}),
            });

            newLogs.push({
              id: makeId('sc_log'),
              timestamp: nowIso,
              level: 'INFO',
              message: isSignalOnly
                ? `📢 [CHANNEL SIGNAL] ${chosen.symbol} ${lev}x ${side} @ ${fmtPx(execPx)} | TP1 ${fmtPx(targets.tp1Price)} · TP2 ${fmtPx(targets.tp2Price)} · TP3 ${fmtPx(targets.tp3Price)} · SL ${fmtPx(targets.stopLossPrice)} (No Trade Executed)`
                : `[ENTRY] ${chosen.symbol} ${lev}x ${side} @ ${fmtPx(execPx)} | TP1 ${fmtPx(targets.tp1Price)} · TP2 ${fmtPx(targets.tp2Price)} · TP3 ${fmtPx(targets.tp3Price)} · SL ${fmtPx(targets.stopLossPrice)}`,
            });

            if (tgCfg.enabled && tgCfg.sendEntrySignals) {
              const formatted = formatScannerChannelSignalHtml({
                stage: 'ENTRY',
                position: nextPos,
                config: cfg,
                channelInviteLink: tgCfg.channelInviteLink,
              });
              pendingTelegramSignals.push({
                id: makeId('tg_sig'),
                stage: 'ENTRY',
                symbol: chosen.symbol,
                side,
                htmlMessage: formatted.htmlMessage,
                plainPreview: formatted.plainPreview,
              });
            }

            if (isRealExchange) {
              pendingRealOrders.push({
                stage: 'ENTRY',
                symbol: chosen.symbol,
                side: side === 'LONG' ? 'BUY' : 'SELL',
                marketType: cfg.marketType,
                quantity: qty,
                quoteOrderQty: cfg.marketType === 'SPOT' ? margin : undefined,
                leverage: lev,
                positionSide: cfg.marketType === 'FUTURES' ? side : undefined,
              });
            }

            nextLastSignalEntryAtMs = nowMs;
            nextLastSignalSymbol = chosen.symbol;
            changed = true;
          }
        }
      }
    }
  }

  const trackedBestChanged = nextTrackedSignals.some(
    (s, idx) => s.bestPrice !== prevTracked[idx]?.bestPrice
  );
  if (!changed && !trackedBestChanged && nextPos?.bestPrice === state.activePosition?.bestPrice) {
    return {
      updatedState: state,
      changed: false,
      pendingRealOrders: [],
      pendingTelegramSignals: [],
    };
  }

  return {
    changed: true,
    pendingRealOrders,
    pendingTelegramSignals,
    updatedState: {
      ...state,
      status: nextStatus,
      paperBalanceUsd: nextPaperBal,
      realizedPnlUsd: nextRealizedPnl,
      winCount: nextWins,
      lossCount: nextLosses,
      signalsSentCount: (state.signalsSentCount || 0) + pendingTelegramSignals.length,
      lastClosedAtMs: nextLastClosedAtMs,
      lastSignalEntryAtMs: nextLastSignalEntryAtMs,
      lastSignalSymbol: nextLastSignalSymbol,
      activePosition: nextPos,
      trackedSignals: nextTrackedSignals,
      trades: [...newTrades, ...(state.trades || [])].slice(0, 1000),
      logs: [...newLogs, ...(state.logs || [])].slice(0, 80),
    },
  };
}

export function mergeScannerServerPullState(
  prev: ScannerSingleBotState,
  serverState: ScannerSingleBotState,
  unsavedTokenDraft = '',
  unsavedChannelIdDraft = ''
): ScannerSingleBotState {
  const prevTg = prev.telegramChannel || createDefaultTelegramChannelConfig();
  const srvTg = serverState.telegramChannel || createDefaultTelegramChannelConfig();
  const cleanDraftTok = String(unsavedTokenDraft || '').trim();
  const cleanPrevTok = String(prevTg.botToken || '').trim();
  const cleanSrvTok = String(srvTg.botToken || '').trim();
  const preservedBotToken =
    (cleanDraftTok.includes(':') ? cleanDraftTok : '') ||
    cleanPrevTok ||
    cleanSrvTok ||
    cleanDraftTok ||
    '';

  const cleanDraftCid = String(unsavedChannelIdDraft || '').trim();
  const preservedChannelId =
    String(srvTg.channelId || '').trim() ||
    String(prevTg.channelId || '').trim() ||
    cleanDraftCid ||
    '';

  const preservedInviteLink =
    String(srvTg.channelInviteLink || '').trim() ||
    String(prevTg.channelInviteLink || '').trim() ||
    DEFAULT_SCANNER_CHANNEL_LINK;

  const prevMorning = String(prevTg.lastMorningGreetingDate || '').trim();
  const srvMorning = String(srvTg.lastMorningGreetingDate || '').trim();
  const preservedMorningDate = prevMorning > srvMorning ? prevMorning : srvMorning;

  return {
    ...prev,
    ...serverState,
    telegramChannel: {
      ...prevTg,
      ...srvTg,
      botToken: preservedBotToken,
      channelId: preservedChannelId,
      channelInviteLink: preservedInviteLink,
      lastMorningGreetingDate: preservedMorningDate,
    },
    separateApiKey: {
      ...(prev.separateApiKey || createDefaultSeparateApiKey()),
      ...(serverState.separateApiKey || {}),
      apiKey:
        serverState.separateApiKey?.apiKey ||
        prev.separateApiKey?.apiKey ||
        '',
      apiSecret:
        prev.separateApiKey?.apiSecret ||
        serverState.separateApiKey?.apiSecret ||
        '',
    },
  };
}

export function preserveGuestTokenOnAuthLoad(
  loaded: ScannerSingleBotState,
  previousDraftOrStateToken = ''
): ScannerSingleBotState {
  const loadedTok = String(loaded.telegramChannel?.botToken || '').trim();
  const fallbackTok = String(previousDraftOrStateToken || '').trim();
  if (loadedTok || !fallbackTok.includes(':')) {
    return loaded;
  }
  return {
    ...loaded,
    telegramChannel: {
      ...(loaded.telegramChannel || createDefaultTelegramChannelConfig()),
      botToken: fallbackTok,
    },
  };
}

export interface ScannerSignalAccounting {
  entryCount: number;
  tp1Count: number;
  tp2Count: number;
  tp3Count: number;
  totalTpHits: number;
  slCount: number;
  beSlCount: number;
  expiredCount: number;
  manualCloseCount: number;
  closedSignalCount: number;
  openWatchCount: number;
  openAfterTp1Count: number;
  openWaitingTp1Count: number;
  unaccountedLegacyCount: number;
  latestTelegramStatus: 'POSTED' | 'FAILED' | 'SKIPPED' | 'NONE';
  latestTelegramMessage: string;
  latestTelegramTimestamp?: string;
}

export function computeScannerSignalAccounting(
  state: ScannerSingleBotState
): ScannerSignalAccounting {
  const trades = Array.isArray(state.trades) ? state.trades : [];
  let entryCount = 0;
  let tp1Count = 0;
  let tp2Count = 0;
  let tp3Count = 0;
  let slCount = 0;
  let beSlCount = 0;
  let expiredCount = 0;
  let manualCloseCount = 0;

  for (const tr of trades) {
    if (tr.stage === 'ENTRY') entryCount += 1;
    else if (tr.stage === 'TP1') tp1Count += 1;
    else if (tr.stage === 'TP2') tp2Count += 1;
    else if (tr.stage === 'TP3') tp3Count += 1;
    else if (tr.stage === 'STOP_LOSS') slCount += 1;
    else if (tr.stage === 'BREAKEVEN_SL') beSlCount += 1;
    else if (tr.stage === 'EXPIRED') expiredCount += 1;
    else if (tr.stage === 'MANUAL_CLOSE') manualCloseCount += 1;
  }

  const openList: ScannerBotPosition[] = [
    ...(state.activePosition ? [state.activePosition] : []),
    ...(Array.isArray(state.trackedSignals) ? state.trackedSignals : []),
  ];
  const openWatchCount = openList.length;
  const openAfterTp1Count = openList.filter((p) => Boolean(p.tp1Hit)).length;
  const openWaitingTp1Count = openWatchCount - openAfterTp1Count;

  const closedSignalCount =
    tp3Count + slCount + beSlCount + expiredCount + manualCloseCount;
  const totalTpHits = tp1Count + tp2Count + tp3Count;
  const unaccountedLegacyCount = Math.max(
    0,
    entryCount - closedSignalCount - openWatchCount
  );

  let latestTelegramStatus: ScannerSignalAccounting['latestTelegramStatus'] = 'NONE';
  let latestTelegramMessage = '';
  let latestTelegramTimestamp: string | undefined;

  for (const log of state.logs || []) {
    const msg = log?.message || '';
    if (!/TELEGRAM|Channel Setup/i.test(msg)) continue;
    latestTelegramMessage = msg;
    latestTelegramTimestamp = log.timestamp;
    if (/TELEGRAM POSTED|MANUAL BROADCAST/i.test(msg)) {
      latestTelegramStatus = 'POSTED';
    } else if (/TELEGRAM FAILED/i.test(msg)) {
      latestTelegramStatus = 'FAILED';
    } else if (/TELEGRAM SKIPPED|Channel Setup/i.test(msg)) {
      latestTelegramStatus = 'SKIPPED';
    }
    break;
  }

  return {
    entryCount,
    tp1Count,
    tp2Count,
    tp3Count,
    totalTpHits,
    slCount,
    beSlCount,
    expiredCount,
    manualCloseCount,
    closedSignalCount,
    openWatchCount,
    openAfterTp1Count,
    openWaitingTp1Count,
    unaccountedLegacyCount,
    latestTelegramStatus,
    latestTelegramMessage,
    latestTelegramTimestamp,
  };
}
