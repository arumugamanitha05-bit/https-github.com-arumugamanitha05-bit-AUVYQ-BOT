import { CryptoTicker, ExchangeKeyConfig, OrderSide } from '../types/trading';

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
  stage: 'ENTRY' | 'TP1' | 'TP2' | 'TP3' | 'STOP_LOSS' | 'BREAKEVEN_SL' | 'MANUAL_CLOSE';
  price: number;
  quantity: number;
  notionalUsd: number;
  feeUsd: number;
  pnlUsd: number;
  outcome?: 'WIN' | 'LOSS';
  reason: string;
  mode: ScannerBotMode;
  venue: string;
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
  stage: 'ENTRY' | 'TP1' | 'TP2' | 'TP3' | 'STOP_LOSS' | 'BREAKEVEN_SL';
  symbol: string;
  side: 'LONG' | 'SHORT';
  htmlMessage: string;
  plainPreview: string;
}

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
      trades: Array.isArray(parsed.trades) ? parsed.trades.slice(0, 120) : [],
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

export function formatScannerChannelSignalHtml(params: {
  stage: PendingTelegramSignal['stage'];
  position: ScannerBotPosition;
  config: ScannerBotConfig;
  triggerPrice?: number;
  pnlUsd?: number;
}): { htmlMessage: string; plainPreview: string } {
  const { stage, position, config, triggerPrice, pnlUsd } = params;
  const sideIcon = position.side === 'LONG' ? '🟢 LONG' : '🔴 SHORT';
  const mktBadge =
    position.marketType === 'FUTURES' ? `FUTURES · ${position.leverage}x` : 'SPOT';
  const signalOnlyTag =
    config.mode === 'SIGNAL_ONLY'
      ? '📢 <i>Signal Only (No Auto-Trade Executed)</i>'
      : `🤖 <i>${escHtml(config.mode)} Mode</i>`;

  if (stage === 'ENTRY') {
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
      ``,
      `📌 <b>Reason:</b> ${escHtml(position.scanReason)}`,
      `🛡️ <i>SL → Breakeven on TP1 · SL → TP1 on TP2</i>`,
      signalOnlyTag,
    ].join('\n');

    const plainPreview = `${position.symbol} ${position.side} (${mktBadge}) | Entry ${fmtPx(position.entryPrice)} | TP1 ${fmtPx(position.tp1Price)} | TP2 ${fmtPx(position.tp2Price)} | TP3 ${fmtPx(position.tp3Price)} | SL ${fmtPx(position.stopLossPrice)}`;
    return { htmlMessage, plainPreview };
  }

  const stageHeaderMap: Record<Exclude<PendingTelegramSignal['stage'], 'ENTRY'>, string> = {
    TP1: `✅ <b>TP1 TARGET HIT</b> · ${escHtml(position.symbol)}`,
    TP2: `🎯 <b>TP2 TARGET HIT</b> · ${escHtml(position.symbol)}`,
    TP3: `🏆 <b>TP3 FINAL TARGET HIT</b> · ${escHtml(position.symbol)}`,
    BREAKEVEN_SL: `🛡️ <b>PROTECTED BREAKEVEN SL HIT</b> · ${escHtml(position.symbol)}`,
    STOP_LOSS: `🛑 <b>STOP-LOSS HIT</b> · ${escHtml(position.symbol)}`,
  };

  const lines = [
    stageHeaderMap[stage],
    `📊 <b>Signal:</b> ${sideIcon} (${escHtml(mktBadge)})`,
    `💵 <b>Current Price:</b> ${fmtPx(triggerPrice || position.entryPrice)}`,
    `📍 <b>Entry Price:</b> ${fmtPx(position.entryPrice)}`,
  ];
  if (stage === 'TP1' && config.moveSlToBeOnTp1) {
    lines.push(`🛡️ <b>Action:</b> Book ${config.tp1ClosePercent}% profit · Move SL → Breakeven (${fmtPx(position.stopLossPrice)})`);
    lines.push(`🎯 <b>Next Targets:</b> TP2 ${fmtPx(position.tp2Price)} · TP3 ${fmtPx(position.tp3Price)}`);
  } else if (stage === 'TP2' && config.moveSlToTp1OnTp2) {
    lines.push(`🛡️ <b>Action:</b> Book ${config.tp2ClosePercent}% profit · Lock SL → TP1 (${fmtPx(position.tp1Price)})`);
    lines.push(`🏆 <b>Final Target:</b> TP3 ${fmtPx(position.tp3Price)}`);
  } else if (typeof pnlUsd === 'number' && config.mode !== 'SIGNAL_ONLY') {
    lines.push(`💰 <b>Result:</b> ${pnlUsd >= 0 ? '+' : '-'}$${Math.abs(pnlUsd).toFixed(2)}`);
  }
  lines.push(signalOnlyTag);

  return {
    htmlMessage: lines.join('\n'),
    plainPreview: `[${stage}] ${position.symbol} @ ${fmtPx(triggerPrice || position.entryPrice)}`,
  };
}

export function buildManualCandidateTelegramSignal(params: {
  candidate: ScannedCoinCandidate;
  config: ScannerBotConfig;
}): PendingTelegramSignal {
  const { candidate, config } = params;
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
  now?: Date;
}): {
  updatedState: ScannerSingleBotState;
  changed: boolean;
  pendingRealOrders: PendingRealScannerOrder[];
  pendingTelegramSignals: PendingTelegramSignal[];
} {
  const { state, tickers, candidates = [], now = new Date() } = params;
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
  let changed = false;

  const findPrice = (symbol: string): number => {
    const t = tickers.find((tk) => tk.symbol === symbol);
    return t && t.price > 0 ? t.price : 0;
  };

  // 1. MANAGE ACTIVE SINGLE POSITION (TP1 -> TP2 -> TP3 -> SL)
  if (nextPos) {
    const currentPrice = findPrice(nextPos.symbol);
    if (currentPrice > 0) {
      const isLong = nextPos.side === 'LONG';
      const dir = isLong ? 1 : -1;
      nextPos.bestPrice = isLong
        ? Math.max(nextPos.bestPrice, currentPrice)
        : Math.min(nextPos.bestPrice, currentPrice);

      const closeFull = (
        stage: 'TP3' | 'STOP_LOSS' | 'BREAKEVEN_SL',
        reason: string
      ) => {
        if (!nextPos) return;
        const execPx = isLong
          ? roundPx(currentPrice * (1 - SLIPPAGE_RATE), currentPrice)
          : roundPx(currentPrice * (1 + SLIPPAGE_RATE), currentPrice);
        const exitNotional = roundDec(execPx * nextPos.quantity, 2);
        const exitFee = roundDec(exitNotional * FEE_RATE, 4);
        const rawPnl = dir * nextPos.quantity * (execPx - nextPos.entryPrice);
        const netPnl = roundDec(rawPnl - nextPos.entryFee - exitFee, 2);
        const outcome: 'WIN' | 'LOSS' = netPnl >= 0 ? 'WIN' : 'LOSS';

        if (isPaper) {
          nextPaperBal = roundDec(nextPaperBal + Math.max(0, nextPos.marginUsed + netPnl), 2);
        }
        if (!isSignalOnly) {
          nextRealizedPnl = roundDec(nextRealizedPnl + netPnl, 2);
        }
        if (netPnl >= 0) nextWins += 1;
        else nextLosses += 1;

        newTrades.push({
          id: makeId('sc_tr'),
          timestamp: nowIso,
          symbol: nextPos.symbol,
          marketType: nextPos.marketType,
          side: nextPos.side,
          stage,
          price: execPx,
          quantity: isSignalOnly ? 0 : nextPos.quantity,
          notionalUsd: isSignalOnly ? 0 : exitNotional,
          feeUsd: isSignalOnly ? 0 : roundDec(exitFee, 2),
          pnlUsd: isSignalOnly ? 0 : netPnl,
          outcome,
          reason: isSignalOnly ? `[SIGNAL ONLY] ${reason}` : reason,
          mode: cfg.mode,
          venue: venueLabel,
        });

        newLogs.push({
          id: makeId('sc_log'),
          timestamp: nowIso,
          level: netPnl >= 0 ? 'SUCCESS' : 'WARN',
          message: isSignalOnly
            ? `📢 [${stage} SIGNAL] ${nextPos.symbol} (${nextPos.side}) @ $${execPx.toLocaleString()}`
            : `[${stage}] ${nextPos.symbol} (${nextPos.side}) @ $${execPx.toLocaleString()} · Net ${netPnl >= 0 ? '+' : '-'}$${Math.abs(netPnl).toFixed(2)}`,
        });

        if (tgCfg.enabled && tgCfg.sendTpSlUpdates) {
          const formatted = formatScannerChannelSignalHtml({
            stage,
            position: nextPos,
            config: cfg,
            triggerPrice: execPx,
            pnlUsd: netPnl,
          });
          pendingTelegramSignals.push({
            id: makeId('tg_sig'),
            stage,
            symbol: nextPos.symbol,
            side: nextPos.side,
            htmlMessage: formatted.htmlMessage,
            plainPreview: formatted.plainPreview,
          });
        }

        if (isRealExchange) {
          pendingRealOrders.push({
            stage,
            symbol: nextPos.symbol,
            side: isLong ? 'SELL' : 'BUY',
            marketType: nextPos.marketType,
            quantity: nextPos.quantity,
            leverage: nextPos.leverage,
            reduceOnly: nextPos.marketType === 'FUTURES',
            positionSide: nextPos.marketType === 'FUTURES' ? nextPos.side : undefined,
          });
        }

        nextPos = null;
        nextLastClosedAtMs = nowMs;
        if (!cfg.autoContinueNextCoin) {
          nextStatus = 'PAUSED';
        }
        changed = true;
      };

      const closePartial = (
        targetQty: number,
        stage: 'TP1' | 'TP2',
        reason: string
      ) => {
        if (!nextPos || nextPos.quantity <= EPS) return;
        const dec = qtyDecimals(currentPrice);
        const closeQty = Math.min(nextPos.quantity, Number(Math.max(0, targetQty).toFixed(Math.max(2, dec))));
        const remaining = Number((nextPos.quantity - closeQty).toFixed(8));
        if (closeQty <= EPS || remaining <= EPS || remaining * currentPrice < 10) {
          closeFull('TP3', `${reason} (Full Close)`);
          return;
        }

        const ratio = Math.min(1, closeQty / nextPos.quantity);
        const releasedMargin = roundDec(nextPos.marginUsed * ratio, 2);
        const allocEntryFee = roundDec(nextPos.entryFee * ratio, 4);
        const execPx = isLong
          ? roundPx(currentPrice * (1 - SLIPPAGE_RATE), currentPrice)
          : roundPx(currentPrice * (1 + SLIPPAGE_RATE), currentPrice);
        const exitNotional = roundDec(execPx * closeQty, 2);
        const exitFee = roundDec(exitNotional * FEE_RATE, 4);
        const rawPnl = dir * closeQty * (execPx - nextPos.entryPrice);
        const netPnl = roundDec(rawPnl - allocEntryFee - exitFee, 2);

        if (isPaper) {
          nextPaperBal = roundDec(nextPaperBal + Math.max(0, releasedMargin + netPnl), 2);
        }
        if (!isSignalOnly) {
          nextRealizedPnl = roundDec(nextRealizedPnl + netPnl, 2);
        }
        if (netPnl >= 0) nextWins += 1;
        else nextLosses += 1;

        newTrades.push({
          id: makeId('sc_tr'),
          timestamp: nowIso,
          symbol: nextPos.symbol,
          marketType: nextPos.marketType,
          side: nextPos.side,
          stage,
          price: execPx,
          quantity: isSignalOnly ? 0 : closeQty,
          notionalUsd: isSignalOnly ? 0 : exitNotional,
          feeUsd: isSignalOnly ? 0 : roundDec(exitFee, 2),
          pnlUsd: isSignalOnly ? 0 : netPnl,
          outcome: netPnl >= 0 ? 'WIN' : 'LOSS',
          reason: isSignalOnly ? `[SIGNAL ONLY] ${reason}` : reason,
          mode: cfg.mode,
          venue: venueLabel,
        });

        newLogs.push({
          id: makeId('sc_log'),
          timestamp: nowIso,
          level: 'SUCCESS',
          message: isSignalOnly
            ? `📢 [${stage} SIGNAL] ${nextPos.symbol} reached $${execPx.toLocaleString()}`
            : `[${stage} HIT] ${nextPos.symbol} closed ${closeQty} @ $${execPx.toLocaleString()} · +$${netPnl.toFixed(2)}`,
        });

        if (isRealExchange) {
          pendingRealOrders.push({
            stage,
            symbol: nextPos.symbol,
            side: isLong ? 'SELL' : 'BUY',
            marketType: nextPos.marketType,
            quantity: closeQty,
            leverage: nextPos.leverage,
            reduceOnly: nextPos.marketType === 'FUTURES',
            positionSide: nextPos.marketType === 'FUTURES' ? nextPos.side : undefined,
          });
        }

        nextPos = {
          ...nextPos,
          quantity: remaining,
          marginUsed: Math.max(0, roundDec(nextPos.marginUsed - releasedMargin, 2)),
          entryFee: Math.max(0, roundDec(nextPos.entryFee - allocEntryFee, 4)),
        };

        if (tgCfg.enabled && tgCfg.sendTpSlUpdates) {
          const previewPos = {
            ...nextPos,
            stopLossPrice:
              stage === 'TP1' && cfg.moveSlToBeOnTp1
                ? roundPx(
                    nextPos.entryPrice * (1 + (isLong ? 1 : -1) * (FEE_RATE * 2 + SLIPPAGE_RATE * 2 + 0.001)),
                    currentPrice
                  )
                : stage === 'TP2' && cfg.moveSlToTp1OnTp2
                ? nextPos.tp1Price
                : nextPos.stopLossPrice,
          };
          const formatted = formatScannerChannelSignalHtml({
            stage,
            position: previewPos,
            config: cfg,
            triggerPrice: execPx,
            pnlUsd: netPnl,
          });
          pendingTelegramSignals.push({
            id: makeId('tg_sig'),
            stage,
            symbol: nextPos.symbol,
            side: nextPos.side,
            htmlMessage: formatted.htmlMessage,
            plainPreview: formatted.plainPreview,
          });
        }

        changed = true;
      };

      const hitSl = isLong ? currentPrice <= nextPos.stopLossPrice : currentPrice >= nextPos.stopLossPrice;
      const hitTp3 = isLong ? currentPrice >= nextPos.tp3Price : currentPrice <= nextPos.tp3Price;
      const hitTp2 = isLong ? currentPrice >= nextPos.tp2Price : currentPrice <= nextPos.tp2Price;
      const hitTp1 = isLong ? currentPrice >= nextPos.tp1Price : currentPrice <= nextPos.tp1Price;

      if (hitSl) {
        const isProtectedSl = nextPos.tp1Hit && cfg.moveSlToBeOnTp1;
        closeFull(
          isProtectedSl ? 'BREAKEVEN_SL' : 'STOP_LOSS',
          isProtectedSl
            ? `Protected SL Exit ($${nextPos.stopLossPrice.toLocaleString()})`
            : `Stop-Loss triggered (-${cfg.stopLossPercent}%)`
        );
      } else if (hitTp3) {
        closeFull('TP3', `TP3 Final Target (+${cfg.tp3Percent}%)`);
      } else {
        if (!nextPos.tp1Hit && hitTp1) {
          const qty1 = nextPos.initialQuantity * (Math.max(10, Math.min(80, cfg.tp1ClosePercent)) / 100);
          closePartial(qty1, 'TP1', `TP1 Target (+${cfg.tp1Percent}%)`);
          if (nextPos) {
            nextPos.tp1Hit = true;
            if (cfg.moveSlToBeOnTp1) {
              const feeBuffer = FEE_RATE * 2 + SLIPPAGE_RATE * 2 + 0.001;
              const bePx = isLong
                ? roundPx(nextPos.entryPrice * (1 + feeBuffer), currentPrice)
                : roundPx(nextPos.entryPrice * (1 - feeBuffer), currentPrice);
              nextPos.stopLossPrice = isLong
                ? Math.max(nextPos.stopLossPrice, bePx)
                : Math.min(nextPos.stopLossPrice, bePx);
              newLogs.push({
                id: makeId('sc_log'),
                timestamp: nowIso,
                level: 'INFO',
                message: `SL moved to Breakeven ($${nextPos.stopLossPrice.toLocaleString()}) after TP1`,
              });
            }
            changed = true;
          }
        }

        if (nextPos && !nextPos.tp2Hit && hitTp2) {
          const qty2 = nextPos.initialQuantity * (Math.max(10, Math.min(80, cfg.tp2ClosePercent)) / 100);
          const lockTp1Px = nextPos.tp1Price;
          closePartial(qty2, 'TP2', `TP2 Target (+${cfg.tp2Percent}%)`);
          if (nextPos) {
            nextPos.tp2Hit = true;
            if (cfg.moveSlToTp1OnTp2) {
              nextPos.stopLossPrice = isLong
                ? Math.max(nextPos.stopLossPrice, lockTp1Px)
                : Math.min(nextPos.stopLossPrice, lockTp1Px);
              newLogs.push({
                id: makeId('sc_log'),
                timestamp: nowIso,
                level: 'INFO',
                message: `SL locked at TP1 ($${nextPos.stopLossPrice.toLocaleString()}) after TP2`,
              });
            }
            changed = true;
          }
        }
      }
    }
  }

  // 1B. HOURLY SIGNAL CADENCE ROTATION (Guarantees 1–2 signals/hour in SIGNAL_ONLY mode if coin stays sideways)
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
      newLogs.push({
        id: makeId('sc_rot'),
        timestamp: nowIso,
        level: 'INFO',
        message: `⏱️ Signal cadence (${cfg.signalCadenceMinutes}m) reached — rotating from ${nextPos.symbol} to next top setup.`,
      });
      nextPos = null;
      changed = true;
    }
  }

  // 2. SINGLE-BOT ENTRY WHEN FLAT (Only 1 coin active at a time!)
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
      const chosen = cfg.autoPickTopCoin
        ? pool.find((c) => c.score >= cfg.minScannerScore && c.symbol !== nextLastSignalSymbol) ||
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
          const execPx =
            side === 'LONG'
              ? roundPx(markPx * (1 + SLIPPAGE_RATE), markPx)
              : roundPx(markPx * (1 - SLIPPAGE_RATE), markPx);
          const notional = roundDec(margin * lev, 2);
          const dec = qtyDecimals(execPx);
          const qty = Number((notional / execPx).toFixed(Math.max(2, dec)));
          const entryFee = roundDec(notional * FEE_RATE, 4);

          if (qty > EPS) {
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
            });

            newLogs.push({
              id: makeId('sc_log'),
              timestamp: nowIso,
              level: 'INFO',
              message: isSignalOnly
                ? `📢 [CHANNEL SIGNAL] ${chosen.symbol} ${lev}x ${side} @ $${execPx.toLocaleString()} | TP1 $${targets.tp1Price} · TP2 $${targets.tp2Price} · TP3 $${targets.tp3Price} · SL $${targets.stopLossPrice} (No Trade Executed)`
                : `[ENTRY] ${chosen.symbol} ${lev}x ${side} @ $${execPx.toLocaleString()} | TP1 $${targets.tp1Price} · TP2 $${targets.tp2Price} · TP3 $${targets.tp3Price} · SL $${targets.stopLossPrice}`,
            });

            if (tgCfg.enabled && tgCfg.sendEntrySignals) {
              const formatted = formatScannerChannelSignalHtml({
                stage: 'ENTRY',
                position: nextPos,
                config: cfg,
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

  if (!changed && nextPos?.bestPrice === state.activePosition?.bestPrice) {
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
      trades: [...newTrades, ...(state.trades || [])].slice(0, 120),
      logs: [...newLogs, ...(state.logs || [])].slice(0, 80),
    },
  };
}
