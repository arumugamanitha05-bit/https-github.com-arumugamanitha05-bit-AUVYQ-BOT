import {
  BotModel,
  CryptoTicker,
  Mode,
  Order,
  StrategyType,
} from '../types/trading';
import { ExternalPlatformId, ExternalTradeRecord } from '../types/navigation';
import { classifyTradeOutcome } from './botExecutionEngine';
import { escapeCSVValue } from './csvExport';
import {
  formatColomboDateTime,
  getColomboDateKey,
  parseUtcDate,
  toUtcIso,
} from './dateTimeService';
import {
  ScannerBotMode,
  ScannerBotTradeLog,
  ScannerSingleBotState,
} from './scannerSingleBotEngine';

export type MonthlyReportModeFilter = 'ALL' | Mode | 'SIGNAL_ONLY';

export interface MonthlyBotSummaryRow {
  botId: string;
  botName: string;
  pair: string;
  strategy: StrategyType | 'COIN_SCANNER';
  marketType: 'SPOT' | 'FUTURES' | 'SCANNER';
  mode: string;
  status: string;
  investmentUsd: number;
  leverage: number;
  tpConfigLabel: string;
  slConfigLabel: string;
  monthTrades: number;
  monthEntries: number;
  monthWins: number;
  monthLosses: number;
  monthWinRatePct: number | null;
  monthTpHits: number;
  monthSlHits: number;
  monthVolumeUsd: number;
  monthFeesUsd: number;
  monthRealizedPnlUsd: number;
  openUnrealizedPnlUsd: number;
  openEntryPrice: number | null;
  openTpPrice: number | null;
  openSlPrice: number | null;
}

export interface MonthlySignalToSlRow {
  signalId: string;
  source: 'COIN_SCANNER' | 'FUTURES_BOT' | 'SPOT_BOT' | ExternalPlatformId;
  botOrEngineName: string;
  mode: string;
  marketType: string;
  symbol: string;
  side: string;
  leverage: number;
  signalTimeIso: string;
  signalTimeSl: string;
  scanScore: number | null;
  entryPrice: number;
  tp1Price: number | null;
  tp1Hit: boolean;
  tp1TimeSl: string;
  tp2Price: number | null;
  tp2Hit: boolean;
  tp2TimeSl: string;
  tp3Price: number | null;
  tp3Hit: boolean;
  tp3TimeSl: string;
  slPrice: number | null;
  slStage:
    | 'ACTIVE'
    | 'MOVED_TO_BE'
    | 'LOCKED_AT_TP1'
    | 'BREAKEVEN_SL_HIT'
    | 'STOP_LOSS_HIT'
    | 'TRAILING_SL_HIT'
    | 'MANUAL_CLOSE'
    | 'COMPLETED_TP'
    | 'EXPIRED'
    | 'SETTLED';
  finalExitPrice: number | null;
  finalExitTimeSl: string;
  finalStatus:
    | 'RUNNING'
    | 'TP3_FINAL_WIN'
    | 'TAKE_PROFIT_WIN'
    | 'BREAKEVEN_SL_EXIT'
    | 'TRAILING_SL_EXIT'
    | 'STOP_LOSS_HIT'
    | 'MANUAL_CLOSE'
    | 'EXPIRED'
    | 'WIN_SETTLED'
    | 'LOSS_SETTLED';
  outcome: 'WIN' | 'LOSS' | 'OPEN';
  feesUsd: number;
  netPnlUsd: number;
  signalReason: string;
}

export interface MonthlyTradeReportRow {
  tradeId: string;
  timestampIso: string;
  dateSl: string;
  monthKey: string;
  sourceLabel: string;
  marketType: 'SPOT' | 'FUTURES' | 'SCANNER' | ExternalPlatformId;
  mode: string;
  symbol: string;
  side: string;
  orderType: string;
  exitStage: string;
  entryTimeSl: string;
  exitTimeSl: string;
  entryPrice: number | null;
  price: number;
  tpReference: string;
  slReference: string;
  quantity: number;
  notionalUsd: number;
  feeUsd: number;
  pnlUsd: number;
  outcome: string;
  status: string;
  reason: string;
}

export interface MonthlyClearReport {
  monthKey: string;
  monthLabel: string;
  generatedAtIso: string;
  generatedAtSl: string;
  modeFilter: MonthlyReportModeFilter;
  totalBotsCount: number;
  activeBotsCount: number;
  totalTradesCount: number;
  entriesCount: number;
  settledTradesCount: number;
  winsCount: number;
  lossesCount: number;
  winRatePct: number | null;
  signalsCount: number;
  tpHitsCount: number;
  slHitsCount: number;
  openSignalsCount: number;
  totalVolumeUsd: number;
  totalFeesUsd: number;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  netTotalPnlUsd: number;
  botSummaries: MonthlyBotSummaryRow[];
  signalToSlRows: MonthlySignalToSlRow[];
  tradeRows: MonthlyTradeReportRow[];
}

function round2(n: number): number {
  return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) / 100 : 0;
}

function round4(n: number): number {
  return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 10000) / 10000 : 0;
}

export function getColomboMonthKey(value?: string | number | Date | null): string {
  if (value === undefined || value === null || value === '') return '';
  const parsed = parseUtcDate(value);
  if (!parsed) return '';
  return getColomboDateKey(parsed).slice(0, 7);
}

export function getCurrentColomboMonthKey(now: Date = new Date()): string {
  return getColomboDateKey(now).slice(0, 7);
}

export function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [yr, mo] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(yr, (mo || 1) - 1, 15));
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

export function listAvailableReportMonths(params: {
  orders?: Order[];
  bots?: BotModel[];
  scannerTrades?: ScannerBotTradeLog[];
  externalTrades?: ExternalTradeRecord[];
  now?: Date;
}): string[] {
  const keys = new Set<string>();
  keys.add(getCurrentColomboMonthKey(params.now ?? new Date()));

  for (const ord of params.orders || []) {
    const mk = getColomboMonthKey(ord.exitTimestamp || ord.timestamp);
    if (mk) keys.add(mk);
    const emk = getColomboMonthKey(ord.entryTimestamp);
    if (emk) keys.add(emk);
  }
  for (const bot of params.bots || []) {
    const mk = getColomboMonthKey(bot.lastActivityAt || bot.startedAt || bot.createdTime);
    if (mk) keys.add(mk);
  }
  for (const tr of params.scannerTrades || []) {
    const mk = getColomboMonthKey(tr.timestamp);
    if (mk) keys.add(mk);
  }
  for (const ext of params.externalTrades || []) {
    const mk = getColomboMonthKey(ext.closedAt || ext.openedAt);
    if (mk) keys.add(mk);
  }

  return Array.from(keys).sort((a, b) => b.localeCompare(a));
}

function matchesModeFilter(
  rawMode: string | undefined,
  filter: MonthlyReportModeFilter
): boolean {
  if (filter === 'ALL') return true;
  const m = (rawMode || 'PAPER').toUpperCase();
  if (filter === 'DEMO') return m === 'DEMO' || m === 'TESTNET';
  return m === filter;
}

function resolveOrderMode(ord: Order): Mode {
  return ord.mode || (ord.isDemo ? 'PAPER' : 'LIVE');
}

function isFuturesOrder(ord: Order, botsById: Map<string, BotModel>): boolean {
  const linkedBot = ord.botId ? botsById.get(ord.botId) : undefined;
  return Boolean(
    linkedBot?.strategy === 'FUTURES_GRID' ||
      (ord.executionVenue || '').toUpperCase().includes('FUTURES') ||
      (ord.reason || '').toLowerCase().includes('futures')
  );
}

export function detectOrderExitStage(ord: Order): string {
  const reason = (ord.reason || '').toUpperCase();
  if (ord.status === 'CANCELED') return 'CANCELED';
  if (ord.status === 'EXPIRED') return 'EXPIRED';
  if (ord.status === 'OPEN') return 'OPEN';

  if (
    ord.side === 'BUY' &&
    !reason.includes('CLOSE') &&
    !reason.includes('TP') &&
    !reason.includes('STOP') &&
    !reason.includes('SL')
  ) {
    return 'ENTRY';
  }
  if (
    reason.includes('BREAKEVEN') ||
    reason.includes('BE_SL') ||
    reason.includes('PROTECTED SL') ||
    reason.includes('SL -> BE')
  ) {
    return 'BREAKEVEN_SL';
  }
  if (reason.includes('TRAILING')) return 'TRAILING_SL';
  if (
    ord.type === 'STOP_LOSS' ||
    reason.includes('STOP-LOSS') ||
    reason.includes('STOP LOSS') ||
    /\bSL\b/.test(reason)
  ) {
    return 'STOP_LOSS';
  }
  if (reason.includes('TP3')) return 'TP3';
  if (reason.includes('TP2')) return 'TP2';
  if (reason.includes('TP1')) return 'TP1';
  if (ord.type === 'TAKE_PROFIT' || reason.includes('TAKE PROFIT') || reason.includes('TP ')) {
    return 'TAKE_PROFIT';
  }
  if (reason.includes('MANUAL')) return 'MANUAL_CLOSE';
  return ord.side === 'SELL' ? 'EXIT' : 'ENTRY';
}

function isTpStage(stage: string): boolean {
  return stage === 'TP1' || stage === 'TP2' || stage === 'TP3' || stage === 'TAKE_PROFIT';
}

function isSlStage(stage: string): boolean {
  return stage === 'STOP_LOSS' || stage === 'BREAKEVEN_SL' || stage === 'TRAILING_SL';
}

function computeBotTpSlLabels(bot: BotModel): { tpLabel: string; slLabel: string } {
  const c = bot.config || ({} as BotModel['config']);
  if (bot.strategy === 'FUTURES_GRID') {
    const tp1 = c.tp1Percent ?? 3;
    const tp2 = c.tp2Percent ?? 6;
    const tp3 = c.tp3Percent ?? c.takeProfitPercent ?? 10;
    const sl = c.stopLossPercent ?? 4;
    const tpLabel = c.multiTpEnabled !== false
      ? `TP1 +${tp1}% / TP2 +${tp2}% / TP3 +${tp3}%`
      : `TP +${tp3}%`;
    return { tpLabel, slLabel: `SL -${sl}%` };
  }
  const tp = c.takeProfitPercent ?? 3;
  const sl = c.stopLossPercent ?? 4;
  return { tpLabel: `TP +${tp}%`, slLabel: `SL -${sl}%` };
}

function estimateBotPricesFromEntry(
  entryPrice: number,
  side: 'LONG' | 'SHORT',
  bot?: BotModel
): { tp1: number | null; tp2: number | null; tp3: number | null; sl: number | null } {
  if (!(entryPrice > 0)) return { tp1: null, tp2: null, tp3: null, sl: null };
  const dir = side === 'SHORT' ? -1 : 1;
  const isFut = bot?.strategy === 'FUTURES_GRID';
  const lev = isFut ? Math.max(1, Number(bot?.config?.leverage || 3)) : 1;
  const c = bot?.config;
  const tp1Pct = (isFut ? Number(c?.tp1Percent ?? 3) : Number(c?.takeProfitPercent ?? 2.5)) / 100 / lev;
  const tp2Pct = (isFut ? Number(c?.tp2Percent ?? 6) : Number(c?.takeProfitPercent ?? 3.5)) / 100 / lev;
  const tp3Pct = (isFut ? Number(c?.tp3Percent ?? c?.takeProfitPercent ?? 10) : Number(c?.takeProfitPercent ?? 5)) / 100 / lev;
  const slPct = (isFut ? Number(c?.stopLossPercent ?? 4) : Number(c?.stopLossPercent ?? 4)) / 100 / lev;

  const roundPx = (v: number) => (entryPrice < 1 ? Number(v.toFixed(5)) : Number(v.toFixed(2)));
  return {
    tp1: roundPx(entryPrice * (1 + dir * tp1Pct)),
    tp2: isFut ? roundPx(entryPrice * (1 + dir * tp2Pct)) : null,
    tp3: isFut ? roundPx(entryPrice * (1 + dir * tp3Pct)) : null,
    sl: roundPx(entryPrice * (1 - dir * slPct)),
  };
}

export function buildMonthlyClearReport(params: {
  monthKey?: string;
  modeFilter?: MonthlyReportModeFilter;
  bots: BotModel[];
  orders: Order[];
  tickers?: CryptoTicker[];
  scannerState?: ScannerSingleBotState | null;
  externalTrades?: ExternalTradeRecord[];
  now?: Date;
}): MonthlyClearReport {
  const now = params.now ?? new Date();
  const monthKey = params.monthKey || getCurrentColomboMonthKey(now);
  const modeFilter: MonthlyReportModeFilter = params.modeFilter || 'ALL';
  const monthLabel = formatMonthLabel(monthKey);

  const bots = params.bots || [];
  const orders = params.orders || [];
  const tickers = params.tickers || [];
  const scannerState = params.scannerState || null;
  const externalTrades = params.externalTrades || [];

  const botsById = new Map<string, BotModel>(bots.map((b) => [b.id, b]));
  const priceBySymbol = new Map<string, number>();
  for (const t of tickers) {
    if (t?.symbol && Number.isFinite(t.price) && t.price > 0) {
      priceBySymbol.set(t.symbol, t.price);
    }
  }

  // Fallback entry timestamp lookup by botId
  const chronologicalOrders = [...orders].sort(
    (a, b) =>
      (parseUtcDate(a.timestamp)?.getTime() || 0) - (parseUtcDate(b.timestamp)?.getTime() || 0)
  );
  const entryFallbackByOrderId = new Map<string, { ts: string; price: number }>();
  const lastEntryByBot = new Map<string, { ts: string; price: number }>();
  for (const ord of chronologicalOrders) {
    const stage = detectOrderExitStage(ord);
    if (stage === 'ENTRY' && ord.status === 'FILLED') {
      const info = { ts: ord.entryTimestamp || ord.timestamp, price: ord.averageFillPrice ?? ord.price };
      if (ord.botId) lastEntryByBot.set(ord.botId, info);
    } else if (ord.status === 'FILLED' && ord.botId) {
      const prev = lastEntryByBot.get(ord.botId);
      if (prev) entryFallbackByOrderId.set(ord.id, prev);
    }
  }

  // Filter month orders
  const monthOrders = chronologicalOrders.filter((ord) => {
    const mk = getColomboMonthKey(ord.exitTimestamp || ord.timestamp);
    if (mk !== monthKey) return false;
    return matchesModeFilter(resolveOrderMode(ord), modeFilter);
  });

  // ── 1. BOT MONTHLY SUMMARIES ───────────────────────────────────────────────
  const scopedBots = bots.filter((b) => matchesModeFilter(b.mode || 'PAPER', modeFilter));
  const botSummaries: MonthlyBotSummaryRow[] = scopedBots.map((bot) => {
    const botMonthOrders = monthOrders.filter((o) => o.botId === bot.id);
    let monthTrades = 0;
    let monthEntries = 0;
    let monthWins = 0;
    let monthLosses = 0;
    let monthTpHits = 0;
    let monthSlHits = 0;
    let monthVolumeUsd = 0;
    let monthFeesUsd = 0;
    let monthRealizedPnlUsd = 0;

    for (const ord of botMonthOrders) {
      if (ord.status !== 'FILLED' && ord.status !== 'PARTIALLY_FILLED') continue;
      monthTrades += 1;
      monthVolumeUsd += Number(ord.total || 0);
      monthFeesUsd += Number(ord.fee || 0);

      const stage = detectOrderExitStage(ord);
      const outcome = classifyTradeOutcome(ord);
      if (stage === 'ENTRY') {
        monthEntries += 1;
      } else {
        if (isTpStage(stage)) monthTpHits += 1;
        if (isSlStage(stage)) monthSlHits += 1;
        const pnl = Number(ord.pnl || 0);
        monthRealizedPnlUsd += pnl;
        if (outcome === 'WIN') monthWins += 1;
        else if (outcome === 'LOSS') monthLosses += 1;
      }
    }

    let openUnrealizedPnlUsd = 0;
    let openEntryPrice: number | null = null;
    let openTpPrice: number | null = null;
    let openSlPrice: number | null = null;

    if (bot.futuresPosition && bot.futuresPosition.quantity > 0) {
      const fp = bot.futuresPosition;
      const mark = priceBySymbol.get(bot.pair) ?? fp.bestPrice ?? fp.entryPrice;
      const dir = fp.side === 'SHORT' ? -1 : 1;
      openUnrealizedPnlUsd = round2(dir * fp.quantity * (mark - fp.entryPrice) - Number(fp.entryFee || 0));
      openEntryPrice = fp.entryPrice;
      openTpPrice = fp.tp3Price ?? fp.takeProfitPrice ?? null;
      openSlPrice = fp.stopLossPrice ?? null;
    } else if (bot.openPosition && bot.openPosition.quantity > 0) {
      const sp = bot.openPosition;
      const mark = priceBySymbol.get(bot.pair) ?? sp.entryPrice;
      openUnrealizedPnlUsd = round2((mark - sp.entryPrice) * sp.quantity - Number(sp.entryFee || 0));
      openEntryPrice = sp.entryPrice;
      const est = estimateBotPricesFromEntry(sp.entryPrice, 'LONG', bot);
      openTpPrice = est.tp1;
      openSlPrice = bot.activeTrailingStopPrice ?? est.sl;
    }

    const { tpLabel, slLabel } = computeBotTpSlLabels(bot);
    const closedCount = monthWins + monthLosses;

    return {
      botId: bot.id,
      botName: bot.name,
      pair: bot.pair,
      strategy: bot.strategy,
      marketType: bot.strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT',
      mode: bot.mode || 'PAPER',
      status: bot.status,
      investmentUsd: round2(Number(bot.config?.investmentAmount || 0)),
      leverage: bot.strategy === 'FUTURES_GRID' ? Number(bot.config?.leverage || 3) : 1,
      tpConfigLabel: tpLabel,
      slConfigLabel: slLabel,
      monthTrades,
      monthEntries,
      monthWins,
      monthLosses,
      monthWinRatePct: closedCount > 0 ? round2((monthWins / closedCount) * 100) : null,
      monthTpHits,
      monthSlHits,
      monthVolumeUsd: round2(monthVolumeUsd),
      monthFeesUsd: round2(monthFeesUsd),
      monthRealizedPnlUsd: round2(monthRealizedPnlUsd),
      openUnrealizedPnlUsd,
      openEntryPrice,
      openTpPrice,
      openSlPrice,
    };
  });

  // Add Coin Scanner Single Bot summary row if present & matches filter
  const scannerTradesChrono = [...(scannerState?.trades || [])].sort(
    (a, b) =>
      (parseUtcDate(a.timestamp)?.getTime() || 0) - (parseUtcDate(b.timestamp)?.getTime() || 0)
  );
  const monthScannerTrades = scannerTradesChrono.filter(
    (tr) => getColomboMonthKey(tr.timestamp) === monthKey && matchesModeFilter(tr.mode, modeFilter)
  );

  if (
    scannerState &&
    (matchesModeFilter(scannerState.config.mode, modeFilter) || monthScannerTrades.length > 0)
  ) {
    let scEntries = 0;
    let scWins = 0;
    let scLosses = 0;
    let scTpHits = 0;
    let scSlHits = 0;
    let scVol = 0;
    let scFees = 0;
    let scPnl = 0;

    for (const tr of monthScannerTrades) {
      scVol += Number(tr.notionalUsd || 0);
      scFees += Number(tr.feeUsd || 0);
      if (tr.stage === 'ENTRY') {
        scEntries += 1;
      } else {
        if (tr.stage === 'TP1' || tr.stage === 'TP2' || tr.stage === 'TP3') scTpHits += 1;
        if (tr.stage === 'STOP_LOSS' || tr.stage === 'BREAKEVEN_SL') scSlHits += 1;
        scPnl += Number(tr.pnlUsd || 0);
        if (tr.outcome === 'WIN') scWins += 1;
        else if (tr.outcome === 'LOSS') scLosses += 1;
      }
    }

    const activeScanPos = scannerState.activePosition;
    const scanModeMatches = matchesModeFilter(scannerState.config.mode, modeFilter);
    let scanOpenUnrealized = 0;
    if (activeScanPos && scanModeMatches && scannerState.config.mode !== 'SIGNAL_ONLY') {
      const mark = priceBySymbol.get(activeScanPos.symbol) ?? activeScanPos.bestPrice ?? activeScanPos.entryPrice;
      const dir = activeScanPos.side === 'SHORT' ? -1 : 1;
      scanOpenUnrealized = round2(
        dir * activeScanPos.quantity * (mark - activeScanPos.entryPrice) - Number(activeScanPos.entryFee || 0)
      );
    }

    const scClosed = scWins + scLosses;
    if (monthScannerTrades.length > 0 || (scanModeMatches && (scannerState.status !== 'IDLE' || activeScanPos))) {
      botSummaries.push({
        botId: 'coin_scanner_single_bot',
        botName: 'Coin Scanner Signal & Single Bot',
        pair: activeScanPos?.symbol || (scannerState.config.autoPickTopCoin ? 'AUTO TOP #1' : scannerState.config.selectedSymbol),
        strategy: 'COIN_SCANNER',
        marketType: 'SCANNER',
        mode: scannerState.config.mode,
        status: scannerState.status,
        investmentUsd: round2(scannerState.config.investmentUsd),
        leverage: scannerState.config.marketType === 'FUTURES' ? scannerState.config.leverage : 1,
        tpConfigLabel: `TP1 +${scannerState.config.tp1Percent}% / TP2 +${scannerState.config.tp2Percent}% / TP3 +${scannerState.config.tp3Percent}%`,
        slConfigLabel: `SL -${scannerState.config.stopLossPercent}%`,
        monthTrades: monthScannerTrades.length,
        monthEntries: scEntries,
        monthWins: scWins,
        monthLosses: scLosses,
        monthWinRatePct: scClosed > 0 ? round2((scWins / scClosed) * 100) : null,
        monthTpHits: scTpHits,
        monthSlHits: scSlHits,
        monthVolumeUsd: round2(scVol),
        monthFeesUsd: round2(scFees),
        monthRealizedPnlUsd: round2(scPnl),
        openUnrealizedPnlUsd: scanOpenUnrealized,
        openEntryPrice: scanModeMatches && activeScanPos ? activeScanPos.entryPrice : null,
        openTpPrice: scanModeMatches && activeScanPos ? activeScanPos.tp3Price : null,
        openSlPrice: scanModeMatches && activeScanPos ? activeScanPos.stopLossPrice : null,
      });
    }
  }

  // ── 2. SIGNAL TO SL LIFECYCLE ROWS ─────────────────────────────────────────
  const signalToSlRows: MonthlySignalToSlRow[] = [];

  // A) Coin Scanner Signal-to-SL Lifecycles
  const openScannerByKey = new Map<string, MonthlySignalToSlRow>();
  const allScannerLifecycles: MonthlySignalToSlRow[] = [];

  for (const tr of scannerTradesChrono) {
    const key = tr.positionId || `${tr.symbol}|${tr.marketType}|${tr.side}|${tr.mode}`;
    const timeSl = formatColomboDateTime(tr.timestamp, { includeOffset: true });
    const iso = toUtcIso(tr.timestamp) || tr.timestamp;

    if (tr.stage === 'ENTRY') {
      const cfgRef = scannerState?.config;
      const row: MonthlySignalToSlRow = {
        signalId: tr.positionId || tr.id,
        source: 'COIN_SCANNER',
        botOrEngineName: `Coin Scanner (${tr.venue})`,
        mode: tr.mode,
        marketType: tr.marketType,
        symbol: tr.symbol,
        side: tr.side,
        leverage: tr.leverage ?? (tr.marketType === 'FUTURES' ? (cfgRef?.leverage ?? 3) : 1),
        signalTimeIso: iso,
        signalTimeSl: timeSl,
        scanScore: tr.scanScore ?? null,
        entryPrice: tr.entryPrice ?? tr.price,
        tp1Price: tr.tp1Price ?? null,
        tp1Hit: false,
        tp1TimeSl: '',
        tp2Price: tr.tp2Price ?? null,
        tp2Hit: false,
        tp2TimeSl: '',
        tp3Price: tr.tp3Price ?? null,
        tp3Hit: false,
        tp3TimeSl: '',
        slPrice: tr.stopLossPrice ?? null,
        slStage: 'ACTIVE',
        finalExitPrice: null,
        finalExitTimeSl: '',
        finalStatus: 'RUNNING',
        outcome: 'OPEN',
        feesUsd: round2(Number(tr.feeUsd || 0)),
        netPnlUsd: 0,
        signalReason: tr.reason || 'Scanner Entry Signal',
      };
      openScannerByKey.set(key, row);
      allScannerLifecycles.push(row);
      continue;
    }

    let row = openScannerByKey.get(key);
    if (!row) {
      row = {
        signalId: tr.positionId || tr.id,
        source: 'COIN_SCANNER',
        botOrEngineName: `Coin Scanner (${tr.venue})`,
        mode: tr.mode,
        marketType: tr.marketType,
        symbol: tr.symbol,
        side: tr.side,
        leverage: tr.leverage ?? 1,
        signalTimeIso: iso,
        signalTimeSl: timeSl,
        scanScore: tr.scanScore ?? null,
        entryPrice: tr.entryPrice ?? tr.price,
        tp1Price: tr.tp1Price ?? null,
        tp1Hit: false,
        tp1TimeSl: '',
        tp2Price: tr.tp2Price ?? null,
        tp2Hit: false,
        tp2TimeSl: '',
        tp3Price: tr.tp3Price ?? null,
        tp3Hit: false,
        tp3TimeSl: '',
        slPrice: tr.stopLossPrice ?? null,
        slStage: 'ACTIVE',
        finalExitPrice: null,
        finalExitTimeSl: '',
        finalStatus: 'RUNNING',
        outcome: 'OPEN',
        feesUsd: 0,
        netPnlUsd: 0,
        signalReason: tr.reason,
      };
      openScannerByKey.set(key, row);
      allScannerLifecycles.push(row);
    }

    row.feesUsd = round2(row.feesUsd + Number(tr.feeUsd || 0));
    row.netPnlUsd = round2(row.netPnlUsd + Number(tr.pnlUsd || 0));
    if (tr.tp1Price !== undefined) row.tp1Price = tr.tp1Price;
    if (tr.tp2Price !== undefined) row.tp2Price = tr.tp2Price;
    if (tr.tp3Price !== undefined) row.tp3Price = tr.tp3Price;
    if (tr.stopLossPrice !== undefined) row.slPrice = tr.stopLossPrice;

    if (tr.stage === 'TP1') {
      row.tp1Hit = true;
      row.tp1TimeSl = timeSl;
      row.tp1Price = row.tp1Price ?? tr.price;
      row.slStage = 'MOVED_TO_BE';
    } else if (tr.stage === 'TP2') {
      row.tp2Hit = true;
      row.tp2TimeSl = timeSl;
      row.tp2Price = row.tp2Price ?? tr.price;
      row.slStage = 'LOCKED_AT_TP1';
    } else if (tr.stage === 'TP3') {
      row.tp3Hit = true;
      row.tp3TimeSl = timeSl;
      row.tp3Price = row.tp3Price ?? tr.price;
      row.slStage = 'COMPLETED_TP';
      row.finalExitPrice = tr.price;
      row.finalExitTimeSl = timeSl;
      row.finalStatus = 'TP3_FINAL_WIN';
      row.outcome = row.netPnlUsd >= 0 || tr.outcome === 'WIN' ? 'WIN' : 'LOSS';
      openScannerByKey.delete(key);
    } else if (tr.stage === 'BREAKEVEN_SL') {
      row.slStage = 'BREAKEVEN_SL_HIT';
      row.finalExitPrice = tr.price;
      row.finalExitTimeSl = timeSl;
      row.finalStatus = 'BREAKEVEN_SL_EXIT';
      row.outcome = row.netPnlUsd >= 0 ? 'WIN' : 'LOSS';
      openScannerByKey.delete(key);
    } else if (tr.stage === 'STOP_LOSS') {
      row.slStage = 'STOP_LOSS_HIT';
      row.finalExitPrice = tr.price;
      row.finalExitTimeSl = timeSl;
      row.finalStatus = 'STOP_LOSS_HIT';
      row.outcome = 'LOSS';
      openScannerByKey.delete(key);
    } else if (tr.stage === 'MANUAL_CLOSE') {
      row.slStage = 'MANUAL_CLOSE';
      row.finalExitPrice = tr.price;
      row.finalExitTimeSl = timeSl;
      row.finalStatus = 'MANUAL_CLOSE';
      row.outcome = row.netPnlUsd >= 0 ? 'WIN' : 'LOSS';
      openScannerByKey.delete(key);
    } else if (tr.stage === 'EXPIRED') {
      row.slStage = 'EXPIRED';
      row.finalExitPrice = tr.price;
      row.finalExitTimeSl = timeSl;
      row.finalStatus = 'EXPIRED';
      row.outcome = tr.outcome || (row.netPnlUsd >= 0 ? 'WIN' : 'LOSS');
      openScannerByKey.delete(key);
    }
  }

  // Enrich currently active scanner position if any
  if (scannerState?.activePosition) {
    const ap = scannerState.activePosition;
    const match =
      openScannerByKey.get(ap.id) ||
      openScannerByKey.get(`${ap.symbol}|${ap.marketType}|${ap.side}|${scannerState.config.mode}`);
    if (match) {
      match.tp1Price = ap.tp1Price;
      match.tp2Price = ap.tp2Price;
      match.tp3Price = ap.tp3Price;
      match.slPrice = ap.stopLossPrice;
      match.tp1Hit = ap.tp1Hit;
      match.tp2Hit = ap.tp2Hit;
      if (ap.tp2Hit) match.slStage = 'LOCKED_AT_TP1';
      else if (ap.tp1Hit) match.slStage = 'MOVED_TO_BE';
    } else {
      allScannerLifecycles.push({
        signalId: ap.id,
        source: 'COIN_SCANNER',
        botOrEngineName: 'Coin Scanner Signal Bot',
        mode: scannerState.config.mode,
        marketType: ap.marketType,
        symbol: ap.symbol,
        side: ap.side,
        leverage: ap.leverage,
        signalTimeIso: toUtcIso(ap.openedAt) || ap.openedAt,
        signalTimeSl: formatColomboDateTime(ap.openedAt, { includeOffset: true }),
        scanScore: ap.scanScore,
        entryPrice: ap.entryPrice,
        tp1Price: ap.tp1Price,
        tp1Hit: ap.tp1Hit,
        tp1TimeSl: '',
        tp2Price: ap.tp2Price,
        tp2Hit: ap.tp2Hit,
        tp2TimeSl: '',
        tp3Price: ap.tp3Price,
        tp3Hit: false,
        tp3TimeSl: '',
        slPrice: ap.stopLossPrice,
        slStage: ap.tp2Hit ? 'LOCKED_AT_TP1' : ap.tp1Hit ? 'MOVED_TO_BE' : 'ACTIVE',
        finalExitPrice: null,
        finalExitTimeSl: '',
        finalStatus: 'RUNNING',
        outcome: 'OPEN',
        feesUsd: round2(ap.entryFee || 0),
        netPnlUsd: 0,
        signalReason: ap.scanReason || 'Active Signal',
      });
    }
  }

  for (const row of allScannerLifecycles) {
    if (!matchesModeFilter(row.mode, modeFilter)) continue;
    const entryMonth = getColomboMonthKey(row.signalTimeIso);
    const exitMonth = row.finalExitTimeSl
      ? monthKey // check via raw date below if available
      : '';
    // Recompute month membership cleanly: entryMonth or any trade in monthKey
    const matchesMonth =
      entryMonth === monthKey ||
      scannerTradesChrono.some(
        (tr) =>
          (tr.positionId === row.signalId || tr.id === row.signalId) &&
          getColomboMonthKey(tr.timestamp) === monthKey
      );
    if (matchesMonth || (exitMonth && entryMonth === monthKey)) {
      signalToSlRows.push(row);
    }
  }

  // B) Spot & Futures Bot Signal-to-SL Lifecycles from paired orders
  const openBotLifecycleByKey = new Map<string, MonthlySignalToSlRow>();
  const allBotLifecycles: MonthlySignalToSlRow[] = [];

  for (const ord of chronologicalOrders) {
    if (ord.status !== 'FILLED' && ord.status !== 'PARTIALLY_FILLED') continue;
    const ordMode = resolveOrderMode(ord);
    const linkedBot = ord.botId ? botsById.get(ord.botId) : undefined;
    const isFut = isFuturesOrder(ord, botsById);
    const key = ord.botId || `manual_${ord.symbol}_${ordMode}`;
    const stage = detectOrderExitStage(ord);
    const timeSl = formatColomboDateTime(ord.timestamp, { includeOffset: true });
    const iso = toUtcIso(ord.timestamp) || ord.timestamp;
    const fillPx = ord.averageFillPrice ?? ord.price;

    if (stage === 'ENTRY') {
      const side: 'LONG' | 'SHORT' =
        linkedBot?.futuresPosition?.side ||
        (ord.reason || '').toUpperCase().includes('SHORT')
          ? 'SHORT'
          : 'LONG';
      const est = estimateBotPricesFromEntry(fillPx, side, linkedBot);
      const row: MonthlySignalToSlRow = {
        signalId: ord.id,
        source: isFut ? 'FUTURES_BOT' : 'SPOT_BOT',
        botOrEngineName: linkedBot ? linkedBot.name : 'Manual Crypto Trade',
        mode: ordMode,
        marketType: isFut ? 'FUTURES' : 'SPOT',
        symbol: ord.symbol,
        side,
        leverage: isFut ? Number(linkedBot?.config?.leverage || 3) : 1,
        signalTimeIso: iso,
        signalTimeSl: timeSl,
        scanScore: null,
        entryPrice: fillPx,
        tp1Price: est.tp1,
        tp1Hit: false,
        tp1TimeSl: '',
        tp2Price: est.tp2,
        tp2Hit: false,
        tp2TimeSl: '',
        tp3Price: est.tp3,
        tp3Hit: false,
        tp3TimeSl: '',
        slPrice: est.sl,
        slStage: 'ACTIVE',
        finalExitPrice: null,
        finalExitTimeSl: '',
        finalStatus: 'RUNNING',
        outcome: 'OPEN',
        feesUsd: round2(Number(ord.fee || 0)),
        netPnlUsd: 0,
        signalReason: ord.reason || 'Bot Entry',
      };
      openBotLifecycleByKey.set(key, row);
      allBotLifecycles.push(row);
      continue;
    }

    let row = openBotLifecycleByKey.get(key);
    if (!row) {
      const side: 'LONG' | 'SHORT' =
        (ord.reason || '').toUpperCase().includes('SHORT') ? 'SHORT' : 'LONG';
      const estEntry = entryFallbackByOrderId.get(ord.id);
      const entryPx = estEntry?.price ?? fillPx;
      const est = estimateBotPricesFromEntry(entryPx, side, linkedBot);
      const entryIso = toUtcIso(ord.entryTimestamp || estEntry?.ts || ord.timestamp) || iso;
      row = {
        signalId: ord.id,
        source: isFut ? 'FUTURES_BOT' : 'SPOT_BOT',
        botOrEngineName: linkedBot ? linkedBot.name : 'Manual Crypto Trade',
        mode: ordMode,
        marketType: isFut ? 'FUTURES' : 'SPOT',
        symbol: ord.symbol,
        side,
        leverage: isFut ? Number(linkedBot?.config?.leverage || 3) : 1,
        signalTimeIso: entryIso,
        signalTimeSl: formatColomboDateTime(entryIso, { includeOffset: true }),
        scanScore: null,
        entryPrice: entryPx,
        tp1Price: est.tp1,
        tp1Hit: false,
        tp1TimeSl: '',
        tp2Price: est.tp2,
        tp2Hit: false,
        tp2TimeSl: '',
        tp3Price: est.tp3,
        tp3Hit: false,
        tp3TimeSl: '',
        slPrice: est.sl,
        slStage: 'ACTIVE',
        finalExitPrice: null,
        finalExitTimeSl: '',
        finalStatus: 'RUNNING',
        outcome: 'OPEN',
        feesUsd: 0,
        netPnlUsd: 0,
        signalReason: ord.reason || 'Bot Execution',
      };
      openBotLifecycleByKey.set(key, row);
      allBotLifecycles.push(row);
    }

    row.feesUsd = round2(row.feesUsd + Number(ord.fee || 0));
    row.netPnlUsd = round2(row.netPnlUsd + Number(ord.pnl || 0));

    if (stage === 'TP1') {
      row.tp1Hit = true;
      row.tp1Price = row.tp1Price ?? fillPx;
      row.tp1TimeSl = timeSl;
      row.slStage = 'MOVED_TO_BE';
    } else if (stage === 'TP2') {
      row.tp2Hit = true;
      row.tp2Price = row.tp2Price ?? fillPx;
      row.tp2TimeSl = timeSl;
      row.slStage = 'LOCKED_AT_TP1';
    } else if (stage === 'TP3' || stage === 'TAKE_PROFIT') {
      if (stage === 'TP3') {
        row.tp3Hit = true;
        row.tp3Price = row.tp3Price ?? fillPx;
        row.tp3TimeSl = timeSl;
      } else {
        row.tp1Hit = true;
        row.tp1TimeSl = row.tp1TimeSl || timeSl;
      }
      row.slStage = 'COMPLETED_TP';
      row.finalExitPrice = fillPx;
      row.finalExitTimeSl = timeSl;
      row.finalStatus = stage === 'TP3' ? 'TP3_FINAL_WIN' : 'TAKE_PROFIT_WIN';
      row.outcome = row.netPnlUsd >= 0 ? 'WIN' : 'LOSS';
      openBotLifecycleByKey.delete(key);
    } else if (stage === 'BREAKEVEN_SL') {
      row.slStage = 'BREAKEVEN_SL_HIT';
      row.finalExitPrice = fillPx;
      row.finalExitTimeSl = timeSl;
      row.finalStatus = 'BREAKEVEN_SL_EXIT';
      row.outcome = row.netPnlUsd >= 0 ? 'WIN' : 'LOSS';
      openBotLifecycleByKey.delete(key);
    } else if (stage === 'TRAILING_SL') {
      row.slStage = 'TRAILING_SL_HIT';
      row.finalExitPrice = fillPx;
      row.finalExitTimeSl = timeSl;
      row.finalStatus = 'TRAILING_SL_EXIT';
      row.outcome = row.netPnlUsd >= 0 ? 'WIN' : 'LOSS';
      openBotLifecycleByKey.delete(key);
    } else if (stage === 'STOP_LOSS') {
      row.slStage = 'STOP_LOSS_HIT';
      row.finalExitPrice = fillPx;
      row.finalExitTimeSl = timeSl;
      row.finalStatus = 'STOP_LOSS_HIT';
      row.outcome = 'LOSS';
      openBotLifecycleByKey.delete(key);
    } else {
      row.slStage = stage === 'MANUAL_CLOSE' ? 'MANUAL_CLOSE' : 'SETTLED';
      row.finalExitPrice = fillPx;
      row.finalExitTimeSl = timeSl;
      row.finalStatus = stage === 'MANUAL_CLOSE' ? 'MANUAL_CLOSE' : row.netPnlUsd >= 0 ? 'WIN_SETTLED' : 'LOSS_SETTLED';
      row.outcome = row.netPnlUsd >= 0 ? 'WIN' : 'LOSS';
      openBotLifecycleByKey.delete(key);
    }
  }

  // Enrich active bot positions with real current TP/SL prices
  for (const bot of scopedBots) {
    if (bot.futuresPosition && bot.futuresPosition.quantity > 0) {
      const fp = bot.futuresPosition;
      const openRow = openBotLifecycleByKey.get(bot.id);
      if (openRow) {
        openRow.tp1Price = fp.tp1Price ?? openRow.tp1Price;
        openRow.tp2Price = fp.tp2Price ?? openRow.tp2Price;
        openRow.tp3Price = fp.tp3Price ?? fp.takeProfitPrice ?? openRow.tp3Price;
        openRow.slPrice = fp.stopLossPrice;
        openRow.tp1Hit = Boolean(fp.tp1Hit);
        openRow.tp2Hit = Boolean(fp.tp2Hit);
        if (fp.tp2Hit) openRow.slStage = 'LOCKED_AT_TP1';
        else if (fp.tp1Hit) openRow.slStage = 'MOVED_TO_BE';
      } else if (getColomboMonthKey(fp.openedAt) === monthKey) {
        allBotLifecycles.push({
          signalId: fp.id,
          source: 'FUTURES_BOT',
          botOrEngineName: bot.name,
          mode: bot.mode || 'PAPER',
          marketType: 'FUTURES',
          symbol: fp.symbol,
          side: fp.side,
          leverage: fp.leverage,
          signalTimeIso: toUtcIso(fp.openedAt) || fp.openedAt,
          signalTimeSl: formatColomboDateTime(fp.openedAt, { includeOffset: true }),
          scanScore: null,
          entryPrice: fp.entryPrice,
          tp1Price: fp.tp1Price ?? null,
          tp1Hit: Boolean(fp.tp1Hit),
          tp1TimeSl: '',
          tp2Price: fp.tp2Price ?? null,
          tp2Hit: Boolean(fp.tp2Hit),
          tp2TimeSl: '',
          tp3Price: fp.tp3Price ?? fp.takeProfitPrice ?? null,
          tp3Hit: false,
          tp3TimeSl: '',
          slPrice: fp.stopLossPrice,
          slStage: fp.tp2Hit ? 'LOCKED_AT_TP1' : fp.tp1Hit ? 'MOVED_TO_BE' : 'ACTIVE',
          finalExitPrice: null,
          finalExitTimeSl: '',
          finalStatus: 'RUNNING',
          outcome: 'OPEN',
          feesUsd: round2(fp.entryFee || 0),
          netPnlUsd: 0,
          signalReason: 'Open Futures Position',
        });
      }
    }
  }

  for (const row of allBotLifecycles) {
    if (!matchesModeFilter(row.mode, modeFilter)) continue;
    const entryMk = getColomboMonthKey(row.signalTimeIso);
    const exitMk = row.finalExitTimeSl
      ? monthOrders.some((o) => o.id === row.signalId || (o.botId && formatColomboDateTime(o.timestamp, { includeOffset: true }) === row.finalExitTimeSl))
        ? monthKey
        : ''
      : '';
    if (entryMk === monthKey || exitMk === monthKey) {
      signalToSlRows.push(row);
    }
  }

  // C) External Platform Signals / Trades (MT5, Quotex, Pocket Option)
  const monthExternalTrades = externalTrades.filter((ext) => {
    const mk = getColomboMonthKey(ext.closedAt || ext.openedAt);
    return mk === monthKey && matchesModeFilter(ext.mode, modeFilter);
  });

  for (const ext of monthExternalTrades) {
    const entrySl = formatColomboDateTime(ext.openedAt, { includeOffset: true });
    const exitSl = ext.closedAt ? formatColomboDateTime(ext.closedAt, { includeOffset: true }) : '';
    const isOpen = ext.status === 'OPEN';
    const isWin = ext.outcome === 'WIN' || (!isOpen && ext.pnl >= 0);

    signalToSlRows.push({
      signalId: ext.id,
      source: ext.platform,
      botOrEngineName: `${ext.platform} Signal`,
      mode: ext.mode,
      marketType: ext.platform,
      symbol: ext.pair,
      side: ext.direction,
      leverage: ext.leverage || 1,
      signalTimeIso: toUtcIso(ext.openedAt) || ext.openedAt,
      signalTimeSl: entrySl,
      scanScore: null,
      entryPrice: ext.entryPrice,
      tp1Price: ext.takeProfit ?? null,
      tp1Hit: !isOpen && isWin,
      tp1TimeSl: !isOpen && isWin ? exitSl : '',
      tp2Price: null,
      tp2Hit: false,
      tp2TimeSl: '',
      tp3Price: null,
      tp3Hit: false,
      tp3TimeSl: '',
      slPrice: ext.stopLoss ?? null,
      slStage: isOpen ? 'ACTIVE' : isWin ? 'COMPLETED_TP' : 'STOP_LOSS_HIT',
      finalExitPrice: ext.exitPrice ?? null,
      finalExitTimeSl: exitSl,
      finalStatus: isOpen ? 'RUNNING' : isWin ? 'WIN_SETTLED' : 'LOSS_SETTLED',
      outcome: isOpen ? 'OPEN' : isWin ? 'WIN' : 'LOSS',
      feesUsd: 0,
      netPnlUsd: round2(Number(ext.pnl || 0)),
      signalReason: ext.strategyTag || ext.notes || `${ext.platform} Trade`,
    });
  }

  // Sort Signal-to-SL newest first
  signalToSlRows.sort(
    (a, b) =>
      (parseUtcDate(b.signalTimeIso)?.getTime() || 0) -
      (parseUtcDate(a.signalTimeIso)?.getTime() || 0)
  );

  // ── 3. ALL EXECUTED TRADES & ORDERS ROWS ──────────────────────────────────
  const tradeRows: MonthlyTradeReportRow[] = [];

  for (const ord of monthOrders) {
    const linkedBot = ord.botId ? botsById.get(ord.botId) : undefined;
    const isFut = isFuturesOrder(ord, botsById);
    const stage = detectOrderExitStage(ord);
    const outcome = classifyTradeOutcome(ord);
    const tsIso = toUtcIso(ord.timestamp) || ord.timestamp;
    const dateSl = formatColomboDateTime(tsIso, { includeOffset: true });
    const fallbackEntry = entryFallbackByOrderId.get(ord.id);
    const entryIso = ord.entryTimestamp || (stage === 'ENTRY' ? tsIso : fallbackEntry?.ts);
    const exitIso =
      ord.exitTimestamp ||
      (stage !== 'ENTRY' && (ord.status === 'FILLED' || ord.status === 'CANCELED' || ord.status === 'EXPIRED')
        ? tsIso
        : undefined);
    const { tpLabel, slLabel } = linkedBot
      ? computeBotTpSlLabels(linkedBot)
      : { tpLabel: '-', slLabel: '-' };

    tradeRows.push({
      tradeId: ord.id,
      timestampIso: tsIso,
      dateSl,
      monthKey,
      sourceLabel: linkedBot ? linkedBot.name : 'Manual Spot Trade',
      marketType: isFut ? 'FUTURES' : 'SPOT',
      mode: resolveOrderMode(ord),
      symbol: ord.symbol,
      side: ord.side,
      orderType: ord.type,
      exitStage: stage,
      entryTimeSl: entryIso ? formatColomboDateTime(entryIso, { includeOffset: true }) : '',
      exitTimeSl: exitIso ? formatColomboDateTime(exitIso, { includeOffset: true }) : '',
      entryPrice: stage === 'ENTRY' ? ord.averageFillPrice ?? ord.price : fallbackEntry?.price ?? null,
      price: ord.averageFillPrice ?? ord.price,
      tpReference: tpLabel,
      slReference: slLabel,
      quantity: round4(Number(ord.filledQuantity ?? ord.amount ?? 0)),
      notionalUsd: round2(Number(ord.total || 0)),
      feeUsd: round2(Number(ord.fee || 0)),
      pnlUsd: round2(Number(ord.pnl || 0)),
      outcome,
      status: ord.status,
      reason: ord.reason || 'Normal trade execution',
    });
  }

  for (const tr of monthScannerTrades) {
    const tsIso = toUtcIso(tr.timestamp) || tr.timestamp;
    tradeRows.push({
      tradeId: tr.id,
      timestampIso: tsIso,
      dateSl: formatColomboDateTime(tsIso, { includeOffset: true }),
      monthKey,
      sourceLabel: `Coin Scanner (${tr.venue})`,
      marketType: 'SCANNER',
      mode: tr.mode,
      symbol: tr.symbol,
      side: tr.side,
      orderType: tr.marketType,
      exitStage: tr.stage,
      entryTimeSl: tr.stage === 'ENTRY' ? formatColomboDateTime(tsIso, { includeOffset: true }) : '',
      exitTimeSl: tr.stage !== 'ENTRY' ? formatColomboDateTime(tsIso, { includeOffset: true }) : '',
      entryPrice: tr.entryPrice ?? null,
      price: tr.price,
      tpReference:
        tr.tp1Price || tr.tp2Price || tr.tp3Price
          ? `TP1 ${tr.tp1Price ?? '-'} / TP2 ${tr.tp2Price ?? '-'} / TP3 ${tr.tp3Price ?? '-'}`
          : '-',
      slReference: tr.stopLossPrice ? `SL $${tr.stopLossPrice}` : '-',
      quantity: round4(Number(tr.quantity || 0)),
      notionalUsd: round2(Number(tr.notionalUsd || 0)),
      feeUsd: round2(Number(tr.feeUsd || 0)),
      pnlUsd: round2(Number(tr.pnlUsd || 0)),
      outcome: tr.outcome || (tr.stage === 'ENTRY' ? 'ENTRY' : '-'),
      status: 'FILLED',
      reason: tr.reason,
    });
  }

  for (const ext of monthExternalTrades) {
    const tsIso = toUtcIso(ext.closedAt || ext.openedAt) || ext.openedAt;
    const isWin = ext.outcome === 'WIN' || (ext.status === 'SETTLED' && ext.pnl >= 0);
    tradeRows.push({
      tradeId: ext.id,
      timestampIso: tsIso,
      dateSl: formatColomboDateTime(tsIso, { includeOffset: true }),
      monthKey,
      sourceLabel: `${ext.platform} Engine`,
      marketType: ext.platform,
      mode: ext.mode,
      symbol: ext.pair,
      side: ext.direction,
      orderType: ext.platform === 'MT5' ? 'MARKET' : 'BINARY_EXPIRY',
      exitStage: ext.status === 'OPEN' ? 'OPEN' : isWin ? 'TAKE_PROFIT' : 'STOP_LOSS',
      entryTimeSl: formatColomboDateTime(ext.openedAt, { includeOffset: true }),
      exitTimeSl: ext.closedAt ? formatColomboDateTime(ext.closedAt, { includeOffset: true }) : '',
      entryPrice: ext.entryPrice,
      price: ext.exitPrice ?? ext.entryPrice,
      tpReference: ext.takeProfit ? `TP $${ext.takeProfit}` : ext.payoutPercent ? `${ext.payoutPercent}% Payout` : '-',
      slReference: ext.stopLoss ? `SL $${ext.stopLoss}` : '-',
      quantity: ext.lotSize ?? 1,
      notionalUsd: round2(Number(ext.amount || 0)),
      feeUsd: 0,
      pnlUsd: round2(Number(ext.pnl || 0)),
      outcome: ext.status === 'OPEN' ? 'OPEN' : ext.outcome || (isWin ? 'WIN' : 'LOSS'),
      status: ext.status,
      reason: ext.strategyTag || ext.notes || `${ext.platform} Execution`,
    });
  }

  // Sort trade rows newest first
  tradeRows.sort(
    (a, b) =>
      (parseUtcDate(b.timestampIso)?.getTime() || 0) -
      (parseUtcDate(a.timestampIso)?.getTime() || 0)
  );

  // ── 4. TOP-LEVEL KPI AGGREGATION ──────────────────────────────────────────
  let entriesCount = 0;
  let winsCount = 0;
  let lossesCount = 0;
  let tpHitsCount = 0;
  let slHitsCount = 0;
  let totalVolumeUsd = 0;
  let totalFeesUsd = 0;
  let realizedPnlUsd = 0;

  for (const row of tradeRows) {
    if (row.status === 'CANCELED' || row.status === 'EXPIRED') continue;
    totalVolumeUsd += row.notionalUsd;
    totalFeesUsd += row.feeUsd;

    if (row.exitStage === 'ENTRY') {
      entriesCount += 1;
    } else if (row.status !== 'OPEN') {
      if (isTpStage(row.exitStage)) tpHitsCount += 1;
      if (isSlStage(row.exitStage)) slHitsCount += 1;
      realizedPnlUsd += row.pnlUsd;
      if (row.outcome === 'WIN') winsCount += 1;
      else if (row.outcome === 'LOSS') lossesCount += 1;
    }
  }

  const settledTradesCount = winsCount + lossesCount;
  const unrealizedPnlUsd = round2(
    botSummaries.reduce((acc, b) => acc + b.openUnrealizedPnlUsd, 0)
  );
  const activeBotsCount = botSummaries.filter((b) => b.status === 'RUNNING').length;
  const openSignalsCount = signalToSlRows.filter((s) => s.finalStatus === 'RUNNING').length;

  return {
    monthKey,
    monthLabel,
    generatedAtIso: now.toISOString(),
    generatedAtSl: formatColomboDateTime(now, { includeOffset: true }),
    modeFilter,
    totalBotsCount: botSummaries.length,
    activeBotsCount,
    totalTradesCount: tradeRows.filter((r) => r.status !== 'CANCELED' && r.status !== 'EXPIRED').length,
    entriesCount,
    settledTradesCount,
    winsCount,
    lossesCount,
    winRatePct: settledTradesCount > 0 ? round2((winsCount / settledTradesCount) * 100) : null,
    signalsCount: signalToSlRows.length,
    tpHitsCount,
    slHitsCount,
    openSignalsCount,
    totalVolumeUsd: round2(totalVolumeUsd),
    totalFeesUsd: round2(totalFeesUsd),
    realizedPnlUsd: round2(realizedPnlUsd),
    unrealizedPnlUsd,
    netTotalPnlUsd: round2(realizedPnlUsd + unrealizedPnlUsd),
    botSummaries,
    signalToSlRows,
    tradeRows,
  };
}

const BOT_CSV_HEADERS = [
  'Bot ID',
  'Bot Name',
  'Pair / Target',
  'Strategy',
  'Market',
  'Mode',
  'Status',
  'Investment (USDT)',
  'Leverage',
  'TP Rule',
  'SL Rule',
  'Month Trades',
  'Month Entries',
  'Month Wins',
  'Month Losses',
  'Win Rate (%)',
  'TP Hits',
  'SL Hits',
  'Month Volume (USDT)',
  'Month Fees (USDT)',
  'Month Realized PnL (USDT)',
  'Open Unrealized PnL (USDT)',
  'Open Entry Price',
  'Open TP Price',
  'Open SL Price',
];

const SIGNAL_TO_SL_CSV_HEADERS = [
  'Signal ID',
  'Source Engine',
  'Bot / Channel Name',
  'Mode',
  'Market',
  'Symbol',
  'Side',
  'Leverage',
  'Signal Time (SL UTC+5:30)',
  'Scan Score',
  'Entry Price',
  'TP1 Price',
  'TP1 Hit',
  'TP1 Time (SL)',
  'TP2 Price',
  'TP2 Hit',
  'TP2 Time (SL)',
  'TP3 Price',
  'TP3 Hit',
  'TP3 Time (SL)',
  'SL Price',
  'SL Stage',
  'Final Exit Price',
  'Final Exit Time (SL)',
  'Final Status',
  'Outcome',
  'Fees (USDT)',
  'Net PnL (USDT)',
  'Signal Reason / Notes',
];

const TRADE_CSV_HEADERS = [
  'Trade / Order ID',
  'Date & Time (SL UTC+5:30)',
  'Month',
  'Bot / Platform',
  'Market',
  'Mode',
  'Pair',
  'Side',
  'Order Type',
  'Stage (Entry/TP/SL)',
  'Entry Time (SL)',
  'Exit Time (SL)',
  'Entry Price',
  'Execution Price',
  'TP Target Ref',
  'SL Target Ref',
  'Quantity',
  'Notional (USDT)',
  'Fee (USDT)',
  'PnL (USDT)',
  'Outcome',
  'Status',
  'Reason',
];

function csvRow(values: Array<string | number | boolean | null | undefined>): string {
  return values
    .map((v) => {
      if (v === null || v === undefined) return '""';
      if (typeof v === 'boolean') return escapeCSVValue(v ? 'YES' : 'NO');
      return escapeCSVValue(v);
    })
    .join(',');
}

function mapBotCsvRow(b: MonthlyBotSummaryRow): string {
  return csvRow([
    b.botId,
    b.botName,
    b.pair,
    b.strategy,
    b.marketType,
    b.mode,
    b.status,
    b.investmentUsd.toFixed(2),
    `${b.leverage}x`,
    b.tpConfigLabel,
    b.slConfigLabel,
    b.monthTrades,
    b.monthEntries,
    b.monthWins,
    b.monthLosses,
    b.monthWinRatePct !== null ? b.monthWinRatePct.toFixed(1) : '-',
    b.monthTpHits,
    b.monthSlHits,
    b.monthVolumeUsd.toFixed(2),
    b.monthFeesUsd.toFixed(2),
    b.monthRealizedPnlUsd.toFixed(2),
    b.openUnrealizedPnlUsd.toFixed(2),
    b.openEntryPrice ?? '',
    b.openTpPrice ?? '',
    b.openSlPrice ?? '',
  ]);
}

function mapSignalToSlCsvRow(s: MonthlySignalToSlRow): string {
  return csvRow([
    s.signalId,
    s.source,
    s.botOrEngineName,
    s.mode,
    s.marketType,
    s.symbol,
    s.side,
    `${s.leverage}x`,
    s.signalTimeSl,
    s.scanScore ?? '',
    s.entryPrice,
    s.tp1Price ?? '',
    s.tp1Hit ? 'HIT' : 'NO',
    s.tp1TimeSl,
    s.tp2Price ?? '',
    s.tp2Hit ? 'HIT' : 'NO',
    s.tp2TimeSl,
    s.tp3Price ?? '',
    s.tp3Hit ? 'HIT' : 'NO',
    s.tp3TimeSl,
    s.slPrice ?? '',
    s.slStage,
    s.finalExitPrice ?? '',
    s.finalExitTimeSl,
    s.finalStatus,
    s.outcome,
    s.feesUsd.toFixed(2),
    s.netPnlUsd.toFixed(2),
    s.signalReason,
  ]);
}

function mapTradeCsvRow(t: MonthlyTradeReportRow): string {
  return csvRow([
    t.tradeId,
    t.dateSl,
    t.monthKey,
    t.sourceLabel,
    t.marketType,
    t.mode,
    t.symbol,
    t.side,
    t.orderType,
    t.exitStage,
    t.entryTimeSl,
    t.exitTimeSl,
    t.entryPrice ?? '',
    t.price,
    t.tpReference,
    t.slReference,
    t.quantity,
    t.notionalUsd.toFixed(2),
    t.feeUsd.toFixed(2),
    t.pnlUsd.toFixed(2),
    t.outcome,
    t.status,
    t.reason,
  ]);
}

export function generateMonthlyBotsCSVContent(report: MonthlyClearReport): string {
  const lines = [
    csvRow(BOT_CSV_HEADERS),
    ...report.botSummaries.map(mapBotCsvRow),
  ];
  return '\uFEFF' + lines.join('\n');
}

export function generateMonthlySignalToSlCSVContent(report: MonthlyClearReport): string {
  const lines = [
    csvRow(SIGNAL_TO_SL_CSV_HEADERS),
    ...report.signalToSlRows.map(mapSignalToSlCsvRow),
  ];
  return '\uFEFF' + lines.join('\n');
}

export function generateMonthlyTradesCSVContent(report: MonthlyClearReport): string {
  const lines = [
    csvRow(TRADE_CSV_HEADERS),
    ...report.tradeRows.map(mapTradeCsvRow),
  ];
  return '\uFEFF' + lines.join('\n');
}

export function generateMonthlyFullCSVContent(report: MonthlyClearReport): string {
  const lines: string[] = [
    csvRow(['AUVYQ MONTHLY CLEAR REPORT (BOT · TRADE · SIGNAL TO SL)', report.monthLabel, `Mode: ${report.modeFilter}`, `Generated (SL): ${report.generatedAtSl}`]),
    csvRow(['Metric', 'Value']),
    csvRow(['Report Month', `${report.monthKey} (${report.monthLabel})`]),
    csvRow(['Mode Scope', report.modeFilter]),
    csvRow(['Total Bots / Active Running', `${report.totalBotsCount} total / ${report.activeBotsCount} running`]),
    csvRow(['Total Signals Tracked (Signal to SL)', report.signalsCount]),
    csvRow(['Open / Active Signals', report.openSignalsCount]),
    csvRow(['Total Executed Trades', report.totalTradesCount]),
    csvRow(['Settled Trades (Wins / Losses)', `${report.settledTradesCount} (${report.winsCount}W / ${report.lossesCount}L)`]),
    csvRow(['Win Rate (%)', report.winRatePct !== null ? `${report.winRatePct.toFixed(1)}%` : '0.0%']),
    csvRow(['TP Hits (TP1/TP2/TP3/TP)', report.tpHitsCount]),
    csvRow(['SL Exits (SL / Breakeven / Trailing)', report.slHitsCount]),
    csvRow(['Total Volume (USDT)', report.totalVolumeUsd.toFixed(2)]),
    csvRow(['Total Fees Paid (USDT)', report.totalFeesUsd.toFixed(2)]),
    csvRow(['Realized PnL (USDT)', report.realizedPnlUsd.toFixed(2)]),
    csvRow(['Open Unrealized PnL (USDT)', report.unrealizedPnlUsd.toFixed(2)]),
    csvRow(['Net Monthly Total PnL (USDT)', report.netTotalPnlUsd.toFixed(2)]),
    '',
    csvRow(['[SECTION 1] BOT MONTHLY SUMMARY']),
    csvRow(BOT_CSV_HEADERS),
    ...report.botSummaries.map(mapBotCsvRow),
    '',
    csvRow(['[SECTION 2] SIGNAL TO SL LIFECYCLE REPORT (ENTRY -> TP1 -> TP2 -> TP3 -> SL / EXIT)']),
    csvRow(SIGNAL_TO_SL_CSV_HEADERS),
    ...report.signalToSlRows.map(mapSignalToSlCsvRow),
    '',
    csvRow(['[SECTION 3] ALL MONTHLY TRADES & ORDERS']),
    csvRow(TRADE_CSV_HEADERS),
    ...report.tradeRows.map(mapTradeCsvRow),
  ];

  return '\uFEFF' + lines.join('\n');
}

export function downloadCSVContent(csvContent: string, filename: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
