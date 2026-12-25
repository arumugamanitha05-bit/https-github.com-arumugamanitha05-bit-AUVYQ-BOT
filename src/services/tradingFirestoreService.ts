import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  Unsubscribe,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { toUtcIso } from './dateTimeService';
import { normalizeTelegramBotToken, normalizeTelegramChatId } from './telegramService';
import {
  AiChatMessage,
  BotGridOrder,
  BotLog,
  BotModel,
  CashReservation,
  CopiedBotMetadata,
  FuturesPosition,
  IsolatedTestWalletState,
  Mode,
  Order,
  OrderStatus,
  SpotAssetBalance,
  SpotPosition,
  StrategyType,
  UserProfile,
  WalletAccount,
  WalletLedgerEntry,
} from '../types/trading';

export const DEFAULT_AI_CHAT_ID = 'default_copilot';
export const DEFAULT_NOTIFICATION_PREF_ID = 'notifications';

const TERMINAL_ORDER_STATUSES = new Set<OrderStatus>(['FILLED', 'CANCELED', 'EXPIRED']);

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

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function clampNum(value: unknown, min: number, max: number, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function clampStr(value: unknown, maxLen: number, fallback = ''): string {
  if (value === undefined || value === null) return fallback;
  const s = String(value);
  return s.slice(0, maxLen);
}

/**
 * Recursively strips undefined values from plain objects/arrays without JSON.stringify,
 * ensuring Firestore SDK always receives clean native Maps, Lists, and primitives.
 */
export function stripUndefinedDeep<T>(input: T, maxKeys = 64, maxArray = 100): T {
  if (input === null || input === undefined) {
    return null as T;
  }
  if (typeof input === 'number') {
    return (Number.isFinite(input) ? input : 0) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input
      .slice(0, maxArray)
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item, maxKeys, maxArray)) as unknown as T;
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    let count = 0;
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (count >= maxKeys) break;
      out[k] = stripUndefinedDeep(v, maxKeys, maxArray);
      count += 1;
    }
    return out as T;
  }
  return input;
}

function sanitizeHoldingsMap(
  holdings: Record<string, SpotAssetBalance> | undefined
): Record<string, SpotAssetBalance> {
  if (!holdings) return {};
  const entries = Object.entries(holdings).slice(0, 64);
  const out: Record<string, SpotAssetBalance> = {};
  for (const [asset, bal] of entries) {
    if (!bal) continue;
    out[clampStr(asset, 24)] = stripUndefinedDeep(
      {
        asset: clampStr(bal.asset ?? asset, 24),
        freeQuantity: clampNum(bal.freeQuantity ?? bal.available, 0, 1e12, 0),
        lockedQuantity: clampNum(bal.lockedQuantity ?? bal.reserved, 0, 1e12, 0),
        totalQuantity: clampNum(
          bal.totalQuantity ?? (Number(bal.available || 0) + Number(bal.reserved || 0)),
          0,
          1e12,
          0
        ),
        averageCostBasis: clampNum(bal.averageCostBasis ?? bal.averageCost, 0, 1e9, 0),
        remainingEntryFee: clampNum(bal.remainingEntryFee, 0, 1e7, 0),
        updatedAt: bal.updatedAt ? clampStr(bal.updatedAt, 64) : new Date().toISOString(),
        available: clampNum(bal.available, 0, 1e12, 0),
        reserved: clampNum(bal.reserved, 0, 1e12, 0),
        averageCost: clampNum(bal.averageCost ?? bal.averageCostBasis, 0, 1e9, 0),
      },
      16
    );
  }
  return out;
}

function sanitizeCashReservationsMap(
  reservations: Record<string, CashReservation> | undefined
): Record<string, CashReservation> {
  if (!reservations) return {};
  const entries = Object.entries(reservations).slice(0, 100);
  const out: Record<string, CashReservation> = {};
  for (const [ordId, res] of entries) {
    if (!res) continue;
    out[sanitizeFirestoreId(ordId, 'res')] = stripUndefinedDeep(
      {
        orderId: sanitizeFirestoreId(res.orderId || ordId, 'res'),
        botId: res.botId ? sanitizeFirestoreId(res.botId, 'bot') : '',
        symbol: clampStr(res.symbol, 32),
        mode: res.mode === 'DEMO' || res.mode === 'LIVE' ? res.mode : 'PAPER',
        amount: clampNum(res.amount, 0, 1e8, 0),
        principal: clampNum(res.principal, 0, 1e8, 0),
        estimatedFee: clampNum(res.estimatedFee, 0, 1e6, 0),
        createdAt: clampStr(res.createdAt || new Date().toISOString(), 64),
        requestedPrice: res.requestedPrice !== undefined ? clampNum(res.requestedPrice, 0, 1e8, 0) : undefined,
        remainingQuantity: res.remainingQuantity !== undefined ? clampNum(res.remainingQuantity, 0, 1e10, 0) : undefined,
      },
      16
    );
  }
  return out;
}

export interface TradingBotFirestoreDoc {
  botId: string;
  uid: string;
  name: string;
  pair: string;
  strategy: StrategyType;
  mode: Mode;
  status: 'RUNNING' | 'PAUSED' | 'STOPPED';
  createdTime: string;
  startedAt?: string | null;
  lastActivityAt?: string | null;
  totalPnL: number;
  pnlPercent: number;
  winCount: number;
  lossCount: number;
  tradesExecuted: number;
  activeOrdersCount: number;
  investmentAmount: number;
  takeProfitPercent: number;
  stopLossPercent: number;
  config: Record<string, unknown>;
  openPosition: Record<string, unknown> | null;
  activeGridOrders: Record<string, unknown>[];
  runtimeState: Record<string, unknown>;
  recentLogs: BotLog[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TradingOrderFirestoreDoc {
  orderId: string;
  uid: string;
  botId: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  type: 'MARKET' | 'LIMIT' | 'STOP_LOSS' | 'TAKE_PROFIT';
  price: number;
  amount: number;
  total: number;
  fee: number;
  status: OrderStatus;
  isDemo: boolean;
  mode: Mode;
  outcome: string;
  pnl: number;
  requestedQuantity: number;
  filledQuantity: number;
  remainingQuantity: number;
  requestedPrice: number;
  averageFillPrice: number;
  slippageCostUsdt: number;
  spreadPercentAtExecution: number;
  reason: string;
  timestamp: string;
  entryTimestamp?: string | null;
  exitTimestamp?: string | null;
  isTestWalletOrder: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IsolatedTestWalletFirestoreDoc {
  testWalletId: string;
  uid: string;
  label: string;
  initialBalanceUsdt: number;
  unallocatedReserveFloorUsdt: number;
  totalCash: number;
  availableUsdt: number;
  reservedUsdt: number;
  realizedPnl: number;
  totalFeesPaid: number;
  holdings: Record<string, SpotAssetBalance>;
  cashReservations: Record<string, CashReservation>;
  bots: Record<string, unknown>[];
  protection: Record<string, unknown>;
  ordersCount: number;
  createdAtIso: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WalletSnapshotFirestoreDoc {
  modeId: Mode;
  uid: string;
  mode: Mode;
  initialDeposit: number;
  totalCash: number;
  availableUsdt: number;
  reservedUsdt: number;
  realizedPnl: number;
  totalFeesPaid: number;
  holdings: Record<string, SpotAssetBalance>;
  cashReservations: Record<string, CashReservation>;
  recentLedger: WalletLedgerEntry[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiChatFirestoreDoc {
  chatId: string;
  uid: string;
  messages: AiChatMessage[];
  updatedAtIso: string;
  resetAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserNotificationPrefsFirestoreDoc {
  prefId: 'notifications';
  uid: string;
  telegramEnabled: boolean;
  telegramBotToken: string;
  telegramChatId: string;
  telegramWebhook: string;
  tradeExecuted: boolean;
  stopLossTriggered: boolean;
  botErrorAlert: boolean;
  botStoppedAlert: boolean;
  dailyPnLSummary: boolean;
  soundEnabled: boolean;
  priceMoveAlertEnabled: boolean;
  priceMoveThresholdPct: number;
  morningGreetingEnabled: boolean;
  lastMorningGreetingDate?: string;
  updatedAtIso: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function toTradingBotDoc(
  uid: string,
  bot: BotModel
): Omit<TradingBotFirestoreDoc, 'createdAt' | 'updatedAt'> {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const cleanBotId = sanitizeFirestoreId(bot.id, 'bot');
  const strategy: StrategyType = VALID_STRATEGIES.has(bot.strategy)
    ? bot.strategy
    : 'REAL_SMART_CONFLUENCE';
  const mode: Mode = bot.mode === 'DEMO' || bot.mode === 'LIVE' ? bot.mode : 'PAPER';
  const status: 'RUNNING' | 'PAUSED' | 'STOPPED' =
    bot.status === 'RUNNING' || bot.status === 'PAUSED' || bot.status === 'STOPPED'
      ? bot.status
      : 'PAUSED';

  const cleanConfig = stripUndefinedDeep(bot.config || { investmentAmount: 0 }, 32) as unknown as Record<
    string,
    unknown
  >;

  const rawPos = bot.strategy === 'FUTURES_GRID' ? (bot.futuresPosition ?? bot.openPosition) : bot.openPosition;
  const normalizedRawPos = rawPos
    ? {
        ...rawPos,
        ...(typeof rawPos.openedAt === 'string' && rawPos.openedAt
          ? { openedAt: toUtcIso(rawPos.openedAt) ?? clampStr(rawPos.openedAt, 64) }
          : {}),
      }
    : null;
  const cleanOpenPosition = normalizedRawPos
    ? (stripUndefinedDeep(normalizedRawPos, 32) as unknown as Record<string, unknown>)
    : null;

  const cleanGridOrders = (bot.activeGridOrders || [])
    .slice(0, 40)
    .map((g) =>
      stripUndefinedDeep(
        {
          id: sanitizeFirestoreId(g.id, 'grid'),
          side: g.side,
          type: g.type,
          price: clampNum(g.price, 0, 1e8, 0),
          amount: clampNum(g.amount, 0, 1e8, 0),
          total: clampNum(g.total, 0, 1e8, 0),
          status: g.status,
          createdAt: toUtcIso(g.createdAt) ?? (clampStr(g.createdAt || new Date().toISOString(), 64) || new Date().toISOString()),
          reason: g.reason ? clampStr(g.reason, 200) : undefined,
          requestedQuantity: g.requestedQuantity,
          filledQuantity: g.filledQuantity,
          remainingQuantity: g.remainingQuantity,
          requestedPrice: g.requestedPrice,
          averageFillPrice: g.averageFillPrice,
        },
        20
      )
    );

  const cleanRuntimeState = stripUndefinedDeep(
    {
      maxOpenPositions: bot.maxOpenPositions,
      lastEntryPrice: bot.lastEntryPrice,
      highWatermarkPrice: bot.highWatermarkPrice,
      activeTrailingStopPrice: bot.activeTrailingStopPrice,
      averageCostBasis: bot.averageCostBasis,
      lastExecutionTimestamp: bot.lastExecutionTimestamp,
      statsResetAtMs: bot.statsResetAtMs,
      bearishConfirmationCount: bot.bearishConfirmationCount,
      pausedBy: bot.pausedBy,
      pauseReason: bot.pauseReason ? clampStr(bot.pauseReason, 240) : undefined,
      pausedMode: bot.pausedMode,
      dailyLosses: bot.dailyLosses,
      lastLossDate: bot.lastLossDate ? clampStr(bot.lastLossDate, 32) : undefined,
      lastProcessedTickSignature: bot.lastProcessedTickSignature
        ? clampStr(bot.lastProcessedTickSignature, 80)
        : undefined,
      copiedFrom: bot.copiedFrom
        ? stripUndefinedDeep(
            {
              shareId: clampStr(bot.copiedFrom.shareId, 128),
              sourceBotId: bot.copiedFrom.sourceBotId ? clampStr(bot.copiedFrom.sourceBotId, 128) : undefined,
              ownerUid: bot.copiedFrom.ownerUid ? clampStr(bot.copiedFrom.ownerUid, 128) : undefined,
              ownerName: clampStr(bot.copiedFrom.ownerName, 60),
              strategyTitle: clampStr(bot.copiedFrom.strategyTitle, 120),
              copiedAt: toUtcIso(bot.copiedFrom.copiedAt) ?? clampStr(bot.copiedFrom.copiedAt, 64),
              sourceOrigin: bot.copiedFrom.sourceOrigin,
            },
            8
          )
        : undefined,
    },
    16
  ) as Record<string, unknown>;

  const recentLogs: BotLog[] = (bot.logs || []).slice(0, 50).map((log) =>
    stripUndefinedDeep(
      {
        id: clampStr(log.id || `log_${Date.now()}`, 64) || `log_${Date.now()}`,
        timestamp: toUtcIso(log.timestamp) ?? clampStr(log.timestamp || '', 64),
        level:
          log.level === 'SUCCESS' || log.level === 'WARN' || log.level === 'ERROR'
            ? log.level
            : ('INFO' as const),
        message: clampStr(log.message || '', 300),
      },
      8
    )
  );

  const normalizedCreatedTime =
    toUtcIso(bot.createdTime) ?? (clampStr(bot.createdTime, 64, new Date().toISOString()) || new Date().toISOString());
  const normalizedStartedAt = bot.startedAt
    ? (toUtcIso(bot.startedAt) ?? (bot.startedAt.trim() ? clampStr(bot.startedAt, 64) : null))
    : status === 'RUNNING'
    ? (toUtcIso(normalizedCreatedTime) ?? null)
    : null;
  const normalizedLastActivityAt = bot.lastActivityAt
    ? (toUtcIso(bot.lastActivityAt) ?? (bot.lastActivityAt.trim() ? clampStr(bot.lastActivityAt, 64) : null))
    : (toUtcIso(normalizedCreatedTime) ?? null);

  const rawPair = clampStr(bot.pair, 32, 'BTC/USDT').trim();
  const safePair = rawPair.length >= 3 ? rawPair : 'BTC/USDT';

  return {
    botId: cleanBotId,
    uid: cleanUid,
    name: clampStr(bot.name, 120, 'Spot Strategy Bot') || 'Spot Strategy Bot',
    pair: safePair,
    strategy,
    mode,
    status,
    createdTime: normalizedCreatedTime,
    startedAt: normalizedStartedAt,
    lastActivityAt: normalizedLastActivityAt,
    totalPnL: clampNum(bot.totalPnL, -1e8, 1e8, 0),
    pnlPercent: clampNum(bot.pnlPercent, -1e5, 1e6, 0),
    winCount: Math.round(clampNum(bot.winCount, 0, 1e6, 0)),
    lossCount: Math.round(clampNum(bot.lossCount, 0, 1e6, 0)),
    tradesExecuted: Math.round(clampNum(bot.tradesExecuted, 0, 1e6, 0)),
    activeOrdersCount: Math.round(clampNum(bot.activeOrdersCount, 0, 1e4, 0)),
    investmentAmount: clampNum(bot.config?.investmentAmount, 0, 1e8, 0),
    takeProfitPercent: clampNum(bot.config?.takeProfitPercent, 0, 1e4, 0),
    stopLossPercent: clampNum(bot.config?.stopLossPercent, 0, 100, 0),
    config: cleanConfig,
    openPosition: cleanOpenPosition,
    activeGridOrders: cleanGridOrders,
    runtimeState: cleanRuntimeState,
    recentLogs,
  };
}

export function fromTradingBotDoc(docData: TradingBotFirestoreDoc): BotModel {
  const runtime = (docData.runtimeState || {}) as Record<string, unknown>;
  const safeConfig =
    docData.config && typeof docData.config === 'object'
      ? (docData.config as unknown as BotModel['config'])
      : {
          investmentAmount: Number(docData.investmentAmount || 0),
        };
  const rawFutPos =
    docData.strategy === 'FUTURES_GRID' &&
    docData.openPosition &&
    typeof docData.openPosition === 'object' &&
    ((docData.openPosition as Record<string, unknown>).side === 'LONG' ||
      (docData.openPosition as Record<string, unknown>).side === 'SHORT')
      ? (docData.openPosition as Record<string, unknown>)
      : null;

  const normalizedFuturesPos: FuturesPosition | null = rawFutPos
    ? (() => {
        const entryPrice = Number(rawFutPos.entryPrice || 0);
        const quantity = Number(rawFutPos.quantity || 0);
        const leverage = Math.max(1, Number(rawFutPos.leverage ?? safeConfig.leverage ?? 3) || 3);
        const entryTotal = Number(rawFutPos.entryTotal ?? entryPrice * quantity) || 0;
        const marginUsed = Number(rawFutPos.marginUsed ?? (leverage > 0 ? entryTotal / leverage : 0)) || 0;
        const rawOpenedAt = typeof rawFutPos.openedAt === 'string' ? rawFutPos.openedAt : '';
        return {
          ...(rawFutPos as unknown as FuturesPosition),
          side: rawFutPos.side === 'SHORT' ? 'SHORT' : 'LONG',
          leverage,
          marginType: rawFutPos.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED',
          entryPrice: Number.isFinite(entryPrice) ? entryPrice : 0,
          quantity: Number.isFinite(quantity) ? quantity : 0,
          entryTotal: Number.isFinite(entryTotal) ? entryTotal : 0,
          marginUsed: Number.isFinite(marginUsed) ? marginUsed : 0,
          entryFee: Number(rawFutPos.entryFee || 0) || 0,
          liquidationPrice: Number(rawFutPos.liquidationPrice || 0) || 0,
          takeProfitPrice: Number(rawFutPos.takeProfitPrice || 0) || 0,
          stopLossPrice: Number(rawFutPos.stopLossPrice || 0) || 0,
          openedAt: rawOpenedAt ? (toUtcIso(rawOpenedAt) ?? rawOpenedAt) : new Date().toISOString(),
        };
      })()
    : null;

  const rawSpotPos =
    docData.strategy !== 'FUTURES_GRID' &&
    docData.openPosition &&
    typeof docData.openPosition === 'object'
      ? (docData.openPosition as unknown as SpotPosition)
      : null;
  const normalizedSpotPos: SpotPosition | null = rawSpotPos
    ? {
        ...rawSpotPos,
        openedAt:
          typeof rawSpotPos.openedAt === 'string' && rawSpotPos.openedAt
            ? (toUtcIso(rawSpotPos.openedAt) ?? rawSpotPos.openedAt)
            : new Date().toISOString(),
      }
    : null;

  const createdTime =
    typeof docData.createdTime === 'string' && docData.createdTime
      ? (toUtcIso(docData.createdTime) ?? docData.createdTime)
      : new Date().toISOString();
  const startedAt =
    typeof docData.startedAt === 'string' && docData.startedAt
      ? (toUtcIso(docData.startedAt) ?? docData.startedAt)
      : undefined;
  const lastActivityAt =
    typeof docData.lastActivityAt === 'string' && docData.lastActivityAt
      ? (toUtcIso(docData.lastActivityAt) ?? docData.lastActivityAt)
      : undefined;

  return {
    id: typeof docData.botId === 'string' && docData.botId ? docData.botId : `bot_${Date.now()}`,
    name: typeof docData.name === 'string' && docData.name ? docData.name : 'Strategy Bot',
    pair: typeof docData.pair === 'string' && docData.pair ? docData.pair : 'BTC/USDT',
    strategy: VALID_STRATEGIES.has(docData.strategy) ? docData.strategy : 'REAL_SMART_CONFLUENCE',
    mode: docData.mode === 'DEMO' || docData.mode === 'LIVE' ? docData.mode : 'PAPER',
    status: docData.status === 'RUNNING' || docData.status === 'PAUSED' || docData.status === 'STOPPED' ? docData.status : 'PAUSED',
    createdTime,
    ...(startedAt ? { startedAt } : {}),
    ...(lastActivityAt ? { lastActivityAt } : {}),
    totalPnL: Number(docData.totalPnL || 0) || 0,
    pnlPercent: Number(docData.pnlPercent || 0) || 0,
    winCount: Number(docData.winCount || 0) || 0,
    lossCount: Number(docData.lossCount || 0) || 0,
    tradesExecuted: Number(docData.tradesExecuted || 0) || 0,
    activeOrdersCount: Number(docData.activeOrdersCount || 0) || 0,
    openPosition: normalizedSpotPos,
    futuresPosition: normalizedFuturesPos,
    activeGridOrders: Array.isArray(docData.activeGridOrders)
      ? (docData.activeGridOrders as unknown as BotGridOrder[])
      : undefined,
    maxOpenPositions:
      typeof runtime.maxOpenPositions === 'number' ? runtime.maxOpenPositions : undefined,
    lastEntryPrice: typeof runtime.lastEntryPrice === 'number' ? runtime.lastEntryPrice : undefined,
    highWatermarkPrice:
      typeof runtime.highWatermarkPrice === 'number' ? runtime.highWatermarkPrice : undefined,
    activeTrailingStopPrice:
      typeof runtime.activeTrailingStopPrice === 'number'
        ? runtime.activeTrailingStopPrice
        : undefined,
    averageCostBasis:
      typeof runtime.averageCostBasis === 'number' ? runtime.averageCostBasis : undefined,
    lastExecutionTimestamp:
      typeof runtime.lastExecutionTimestamp === 'number'
        ? runtime.lastExecutionTimestamp
        : undefined,
    statsResetAtMs:
      typeof runtime.statsResetAtMs === 'number'
        ? runtime.statsResetAtMs
        : undefined,
    bearishConfirmationCount:
      typeof runtime.bearishConfirmationCount === 'number'
        ? runtime.bearishConfirmationCount
        : undefined,
    pausedBy: runtime.pausedBy as BotModel['pausedBy'],
    pauseReason: typeof runtime.pauseReason === 'string' ? runtime.pauseReason : undefined,
    pausedMode: runtime.pausedMode as Mode | undefined,
    dailyLosses: typeof runtime.dailyLosses === 'number' ? runtime.dailyLosses : undefined,
    lastLossDate: typeof runtime.lastLossDate === 'string' ? runtime.lastLossDate : undefined,
    lastProcessedTickSignature:
      typeof runtime.lastProcessedTickSignature === 'string'
        ? runtime.lastProcessedTickSignature
        : undefined,
    copiedFrom:
      runtime.copiedFrom && typeof runtime.copiedFrom === 'object'
        ? (runtime.copiedFrom as CopiedBotMetadata)
        : undefined,
    config: safeConfig,
    logs: Array.isArray(docData.recentLogs) ? docData.recentLogs : [],
  };
}

export function toTradingOrderDoc(
  uid: string,
  order: Order,
  isTestWalletOrder = false
): Omit<TradingOrderFirestoreDoc, 'createdAt' | 'updatedAt'> {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const cleanOrderId = sanitizeFirestoreId(order.id, 'ord');
  const mode: Mode = order.mode === 'DEMO' || order.mode === 'LIVE' ? order.mode : 'PAPER';
  const status: OrderStatus =
    order.status === 'OPEN' ||
    order.status === 'PARTIALLY_FILLED' ||
    order.status === 'FILLED' ||
    order.status === 'CANCELED' ||
    order.status === 'EXPIRED'
      ? order.status
      : 'FILLED';

  const requestedQuantity = clampNum(order.requestedQuantity ?? order.amount, 0, 1e8, 0);
  const filledQuantity = clampNum(order.filledQuantity ?? order.amount, 0, 1e8, 0);
  const remainingQuantity = clampNum(
    order.remainingQuantity ?? Math.max(0, requestedQuantity - filledQuantity),
    0,
    1e8,
    0
  );

  const normalizedTs =
    toUtcIso(order.timestamp) ?? (clampStr(order.timestamp || new Date().toISOString(), 64) || new Date().toISOString());
  const normalizedEntryTimestamp = order.entryTimestamp
    ? (toUtcIso(order.entryTimestamp) ?? (order.entryTimestamp.trim() ? clampStr(order.entryTimestamp, 64) : null))
    : order.side === 'BUY' && status === 'FILLED'
    ? (toUtcIso(normalizedTs) ?? null)
    : null;
  const normalizedExitTimestamp = order.exitTimestamp
    ? (toUtcIso(order.exitTimestamp) ?? (order.exitTimestamp.trim() ? clampStr(order.exitTimestamp, 64) : null))
    : order.side === 'SELL' && status === 'FILLED'
    ? (toUtcIso(normalizedTs) ?? null)
    : null;

  return {
    orderId: cleanOrderId,
    uid: cleanUid,
    botId: order.botId ? sanitizeFirestoreId(order.botId, 'bot') : '',
    symbol: clampStr(order.symbol, 32, 'BTC/USDT') || 'BTC/USDT',
    side: order.side === 'SELL' ? 'SELL' : 'BUY',
    type:
      order.type === 'LIMIT' || order.type === 'STOP_LOSS' || order.type === 'TAKE_PROFIT'
        ? order.type
        : 'MARKET',
    price: clampNum(order.price, 0, 1e8, 0),
    amount: clampNum(order.amount, 0, 1e8, 0),
    total: clampNum(order.total, 0, 1e8, 0),
    fee: clampNum(order.fee, 0, 1e6, 0),
    status,
    isDemo: Boolean(order.isDemo),
    mode,
    outcome: clampStr(order.outcome || '', 24),
    pnl: clampNum(order.pnl, -1e8, 1e8, 0),
    requestedQuantity,
    filledQuantity,
    remainingQuantity,
    requestedPrice: clampNum(order.requestedPrice ?? order.price, 0, 1e8, 0),
    averageFillPrice: clampNum(order.averageFillPrice ?? order.price, 0, 1e8, 0),
    slippageCostUsdt: clampNum(order.slippageCostUsdt, 0, 1e6, 0),
    spreadPercentAtExecution: clampNum(order.spreadPercentAtExecution, 0, 100, 0),
    reason: clampStr(order.reason || '', 300),
    timestamp: normalizedTs,
    entryTimestamp: normalizedEntryTimestamp,
    exitTimestamp: normalizedExitTimestamp,
    isTestWalletOrder: Boolean(isTestWalletOrder),
  };
}

export function fromTradingOrderDoc(docData: TradingOrderFirestoreDoc): Order {
  const normalizedTs = toUtcIso(docData.timestamp) ?? docData.timestamp;
  const entryTimestamp =
    typeof docData.entryTimestamp === 'string' && docData.entryTimestamp
      ? (toUtcIso(docData.entryTimestamp) ?? docData.entryTimestamp)
      : undefined;
  const exitTimestamp =
    typeof docData.exitTimestamp === 'string' && docData.exitTimestamp
      ? (toUtcIso(docData.exitTimestamp) ?? docData.exitTimestamp)
      : undefined;

  return {
    id: docData.orderId,
    botId: docData.botId || undefined,
    symbol: docData.symbol,
    side: docData.side,
    type: docData.type,
    price: Number(docData.price || 0),
    amount: Number(docData.amount || 0),
    total: Number(docData.total || 0),
    fee: Number(docData.fee || 0),
    status: docData.status,
    timestamp: normalizedTs,
    ...(entryTimestamp ? { entryTimestamp } : {}),
    ...(exitTimestamp ? { exitTimestamp } : {}),
    isDemo: Boolean(docData.isDemo),
    mode: docData.mode || 'PAPER',
    outcome: (docData.outcome || undefined) as Order['outcome'],
    pnl: Number(docData.pnl || 0),
    requestedQuantity: Number(docData.requestedQuantity ?? docData.amount ?? 0),
    filledQuantity: Number(docData.filledQuantity ?? docData.amount ?? 0),
    remainingQuantity: Number(docData.remainingQuantity ?? 0),
    requestedPrice: Number(docData.requestedPrice ?? docData.price ?? 0),
    averageFillPrice: Number(docData.averageFillPrice ?? docData.price ?? 0),
    slippageCostUsdt: Number(docData.slippageCostUsdt ?? 0),
    spreadPercentAtExecution: Number(docData.spreadPercentAtExecution ?? 0),
    reason: docData.reason || undefined,
  };
}

export function toIsolatedTestWalletDoc(
  uid: string,
  state: IsolatedTestWalletState
): Omit<IsolatedTestWalletFirestoreDoc, 'createdAt' | 'updatedAt'> {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const testWalletId = sanitizeFirestoreId(state.walletId || 'TEST_WALLET_100', 'TEST_WALLET');
  const sanitizedBots = (state.bots || []).slice(0, 10).map((b) => {
    const docBot = toTradingBotDoc(cleanUid, b);
    return stripUndefinedDeep(
      {
        id: b.id,
        name: docBot.name,
        pair: docBot.pair,
        strategy: docBot.strategy,
        mode: docBot.mode,
        status: docBot.status,
        createdTime: docBot.createdTime,
        startedAt: docBot.startedAt ?? undefined,
        lastActivityAt: docBot.lastActivityAt ?? undefined,
        totalPnL: docBot.totalPnL,
        pnlPercent: docBot.pnlPercent,
        winCount: docBot.winCount,
        lossCount: docBot.lossCount,
        tradesExecuted: docBot.tradesExecuted,
        activeOrdersCount: docBot.activeOrdersCount,
        openPosition: docBot.openPosition,
        lastEntryPrice: b.lastEntryPrice,
        highWatermarkPrice: b.highWatermarkPrice,
        activeTrailingStopPrice: b.activeTrailingStopPrice,
        averageCostBasis: b.averageCostBasis,
        lastExecutionTimestamp: b.lastExecutionTimestamp,
        pausedBy: b.pausedBy,
        pauseReason: b.pauseReason ? clampStr(b.pauseReason, 200) : undefined,
        dailyLosses: b.dailyLosses,
        lastLossDate: b.lastLossDate,
        config: docBot.config,
        logs: docBot.recentLogs.slice(0, 15),
      },
      32
    );
  });

  return {
    testWalletId,
    uid: cleanUid,
    label: clampStr(state.label || 'TEST WALLET', 40) || 'TEST WALLET',
    initialBalanceUsdt: clampNum(state.initialBalanceUsdt, 0, 100000, 100),
    unallocatedReserveFloorUsdt: clampNum(state.unallocatedReserveFloorUsdt, 0, 100000, 30),
    totalCash: clampNum(state.wallet?.totalCash, 0, 1e6, 100),
    availableUsdt: clampNum(state.wallet?.availableUsdt, 0, 1e6, 100),
    reservedUsdt: clampNum(state.wallet?.reservedUsdt, 0, 1e6, 0),
    realizedPnl: clampNum(state.wallet?.realizedPnl, -1e6, 1e6, 0),
    totalFeesPaid: clampNum(state.wallet?.totalFeesPaid, 0, 1e5, 0),
    holdings: sanitizeHoldingsMap(state.wallet?.holdings),
    cashReservations: sanitizeCashReservationsMap(state.wallet?.cashReservations),
    bots: sanitizedBots,
    protection: stripUndefinedDeep(state.protection || {}, 20) as unknown as Record<
      string,
      unknown
    >,
    ordersCount: Math.round(clampNum(state.orders?.length ?? 0, 0, 1e6, 0)),
    createdAtIso: clampStr(state.createdAt || new Date().toISOString(), 64) || new Date().toISOString(),
    updatedAtIso: clampStr(state.updatedAt || new Date().toISOString(), 64) || new Date().toISOString(),
  };
}

export function toWalletSnapshotDoc(
  uid: string,
  wallet: WalletAccount
): Omit<WalletSnapshotFirestoreDoc, 'createdAt' | 'updatedAt'> {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const mode: Mode = wallet.mode === 'DEMO' || wallet.mode === 'LIVE' ? wallet.mode : 'PAPER';
  const recentLedger = (wallet.ledger || [])
    .slice(0, 100)
    .map((entry) => stripUndefinedDeep(entry, 24));

  return {
    modeId: mode,
    uid: cleanUid,
    mode,
    initialDeposit: clampNum(wallet.initialDeposit, 0, 1e8, 0),
    totalCash: clampNum(wallet.totalCash, 0, 1e8, 0),
    availableUsdt: clampNum(wallet.availableUsdt, 0, 1e8, 0),
    reservedUsdt: clampNum(wallet.reservedUsdt, 0, 1e8, 0),
    realizedPnl: clampNum(wallet.realizedPnl, -1e8, 1e8, 0),
    totalFeesPaid: clampNum(wallet.totalFeesPaid, 0, 1e8, 0),
    holdings: sanitizeHoldingsMap(wallet.holdings),
    cashReservations: sanitizeCashReservationsMap(wallet.cashReservations),
    recentLedger,
  };
}

/**
 * Non-destructive merge helpers: never deletes local user bots/orders when cloud is empty
 * or lags behind local execution state.
 */
export function mergeBotsById(
  localBots: BotModel[],
  cloudBots: BotModel[],
  locallyDeletedIds?: Set<string>
): BotModel[] {
  const byId = new Map<string, BotModel>();
  for (const lb of localBots) {
    if (!lb?.id) continue;
    if (locallyDeletedIds?.has(lb.id)) continue;
    byId.set(lb.id, lb);
  }
  for (const cb of cloudBots) {
    if (!cb?.id) continue;
    if (locallyDeletedIds?.has(cb.id)) continue;
    const existing = byId.get(cb.id);
    if (!existing) {
      byId.set(cb.id, cb);
      continue;
    }
    const localReset = existing.statsResetAtMs || 0;
    const cloudReset = cb.statsResetAtMs || 0;
    if (localReset > cloudReset) {
      // Local bot stats were reset/adjusted more recently than this cloud snapshot — preserve zeroed/adjusted stats
      continue;
    }
    if (cloudReset > localReset) {
      byId.set(cb.id, {
        ...existing,
        ...cb,
        logs: Array.isArray(cb.logs) ? cb.logs : [],
      });
      continue;
    }
    const existingTrades = existing.tradesExecuted || 0;
    const cloudTrades = cb.tradesExecuted || 0;
    const isHardPaused = (bot: BotModel): boolean =>
      bot.status === 'PAUSED' &&
      (bot.pausedBy === 'TRADE_COMPLETE' ||
        bot.pausedBy === 'BOT_LOSS_LIMIT' ||
        bot.pausedBy === 'CIRCUIT_BREAKER' ||
        bot.pauseReason === 'TRADE_COMPLETE' ||
        bot.pauseReason === 'BOT_LOSS_LIMIT' ||
        bot.pauseReason === 'CIRCUIT_BREAKER' ||
        String(bot.pauseReason || '').startsWith('Auto-paused'));

    const existingLastActMs = Date.parse(existing.lastActivityAt || '') || 0;
    const cloudLastActMs = Date.parse(cb.lastActivityAt || '') || 0;
    const cloudStartedMs = Date.parse(cb.startedAt || '') || 0;
    const existingStartedMs = Date.parse(existing.startedAt || '') || 0;

    const localClosedPos =
      cloudTrades <= existingTrades &&
      ((!existing.futuresPosition && Boolean(cb.futuresPosition)) ||
        (!existing.openPosition && Boolean(cb.openPosition)));
    const cloudClosedPos =
      cloudTrades >= existingTrades &&
      ((!cb.futuresPosition && Boolean(existing.futuresPosition)) ||
        (!cb.openPosition && Boolean(existing.openPosition)));

    const existingTpScore =
      (existing.futuresPosition?.tp1Hit ? 1 : 0) + (existing.futuresPosition?.tp2Hit ? 2 : 0);
    const cloudTpScore =
      (cb.futuresPosition?.tp1Hit ? 1 : 0) + (cb.futuresPosition?.tp2Hit ? 2 : 0);
    const sameOpenFutPos =
      Boolean(existing.futuresPosition?.id) &&
      existing.futuresPosition?.id === cb.futuresPosition?.id;
    const localMoreFutProgress =
      cloudTrades === existingTrades && sameOpenFutPos && existingTpScore > cloudTpScore;
    const cloudMoreFutProgress =
      cloudTrades === existingTrades && sameOpenFutPos && cloudTpScore > existingTpScore;

    const explicitCloudResumeAfterPause =
      cloudStartedMs > existingLastActMs + 500 && cloudLastActMs >= existingLastActMs;
    const explicitLocalResumeAfterPause =
      existingStartedMs > cloudLastActMs + 500 && existingLastActMs >= cloudLastActMs;

    const localAutoPaused =
      cloudTrades === existingTrades &&
      isHardPaused(existing) &&
      cb.status === 'RUNNING' &&
      !explicitCloudResumeAfterPause;
    const cloudAutoPaused =
      cloudTrades === existingTrades &&
      isHardPaused(cb) &&
      existing.status === 'RUNNING' &&
      !explicitLocalResumeAfterPause;

    const mergedKeys = Array.from(
      new Set([...(existing.processedSignalKeys || []), ...(cb.processedSignalKeys || [])])
    ).slice(-120);

    if (localClosedPos || localAutoPaused || localMoreFutProgress) {
      if (mergedKeys.length > (existing.processedSignalKeys?.length || 0)) {
        byId.set(cb.id, { ...existing, processedSignalKeys: mergedKeys });
      }
      continue;
    }

    const cloudProgress = cloudTrades * 1000 + (cb.logs?.length || 0);
    const localProgress = existingTrades * 1000 + (existing.logs?.length || 0);
    const cloudTs = cb.lastExecutionTimestamp || 0;
    const localTs = existing.lastExecutionTimestamp || 0;
    if (
      cloudClosedPos ||
      cloudAutoPaused ||
      cloudMoreFutProgress ||
      cloudTs > localTs ||
      (cloudTs === localTs && cloudProgress > localProgress)
    ) {
      byId.set(cb.id, {
        ...existing,
        ...cb,
        processedSignalKeys: mergedKeys,
        logs: (cb.logs?.length || 0) >= (existing.logs?.length || 0) ? cb.logs : existing.logs,
      });
    } else if (mergedKeys.length > (existing.processedSignalKeys?.length || 0)) {
      byId.set(cb.id, { ...existing, processedSignalKeys: mergedKeys });
    }
  }
  return Array.from(byId.values());
}

function getOrderStatusRank(status: OrderStatus): number {
  if (TERMINAL_ORDER_STATUSES.has(status)) return 3;
  if (status === 'PARTIALLY_FILLED') return 2;
  return 1;
}

export function isOrderClearedByCutoff(
  order: Order,
  clearedAtMap?: Partial<Record<'ALL' | Mode, number>>
): boolean {
  if (!clearedAtMap) return false;
  const orderMode: Mode = order.mode || (order.isDemo ? 'PAPER' : 'LIVE');
  const cutoffMs = Math.max(clearedAtMap.ALL || 0, clearedAtMap[orderMode] || 0);
  if (cutoffMs <= 0) return false;
  const orderTs = Date.parse(order.timestamp || '');
  if (!Number.isFinite(orderTs)) return true;
  return orderTs <= cutoffMs;
}

export function mergeOrdersById(
  localOrders: Order[],
  cloudOrders: Order[],
  locallyDeletedIds?: Set<string>,
  clearedAtMap?: Partial<Record<'ALL' | Mode, number>>
): Order[] {
  const byId = new Map<string, Order>();
  for (const lo of localOrders) {
    if (!lo?.id) continue;
    if (locallyDeletedIds?.has(lo.id)) continue;
    if (isOrderClearedByCutoff(lo, clearedAtMap)) continue;
    byId.set(lo.id, lo);
  }
  for (const co of cloudOrders) {
    if (!co?.id) continue;
    if (locallyDeletedIds?.has(co.id)) continue;
    if (isOrderClearedByCutoff(co, clearedAtMap)) continue;
    const existing = byId.get(co.id);
    if (!existing) {
      byId.set(co.id, co);
      continue;
    }
    const cloudRank = getOrderStatusRank(co.status);
    const localRank = getOrderStatusRank(existing.status);
    const cloudFilled = co.filledQuantity ?? co.amount ?? 0;
    const localFilled = existing.filledQuantity ?? existing.amount ?? 0;
    if (cloudRank > localRank || (cloudRank === localRank && cloudFilled > localFilled)) {
      byId.set(co.id, { ...existing, ...co });
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.timestamp || '0') - Date.parse(a.timestamp || '0')
  );
}

export function mergeTestWalletStates(
  localState: IsolatedTestWalletState,
  cloudDoc: IsolatedTestWalletFirestoreDoc | null,
  cloudTestOrders: Order[]
): IsolatedTestWalletState {
  if (!cloudDoc && cloudTestOrders.length === 0) {
    return localState;
  }
  const mergedOrders = mergeOrdersById(localState.orders || [], cloudTestOrders);
  if (!cloudDoc) {
    return mergedOrders.length === (localState.orders || []).length
      ? localState
      : { ...localState, orders: mergedOrders };
  }

  const cloudUpdatedMs = Date.parse(cloudDoc.updatedAtIso || '0');
  const localUpdatedMs = Date.parse(localState.updatedAt || '0');
  const cloudHasMoreOrders = (cloudDoc.ordersCount || 0) > (localState.orders?.length || 0);

  if (cloudHasMoreOrders || (cloudUpdatedMs > localUpdatedMs && localState.orders.length === 0)) {
    const hydratedBots = (cloudDoc.bots || []).map((raw) => {
      const b = raw as Partial<BotModel>;
      const existingLocal = localState.bots.find((lb) => lb.id === b.id);
      return {
        ...(existingLocal || {}),
        ...(b as BotModel),
        logs: Array.isArray(b.logs) ? b.logs : existingLocal?.logs || [],
      };
    });

    return {
      ...localState,
      wallet: {
        ...localState.wallet,
        initialDeposit: Number(cloudDoc.initialBalanceUsdt ?? localState.wallet.initialDeposit),
        totalCash: Number(cloudDoc.totalCash ?? localState.wallet.totalCash),
        availableUsdt: Number(cloudDoc.availableUsdt ?? localState.wallet.availableUsdt),
        reservedUsdt: Number(cloudDoc.reservedUsdt ?? localState.wallet.reservedUsdt),
        realizedPnl: Number(cloudDoc.realizedPnl ?? localState.wallet.realizedPnl),
        totalFeesPaid: Number(cloudDoc.totalFeesPaid ?? localState.wallet.totalFeesPaid),
        holdings: cloudDoc.holdings || localState.wallet.holdings,
        cashReservations: cloudDoc.cashReservations || localState.wallet.cashReservations,
        updatedAt: cloudDoc.updatedAtIso || localState.wallet.updatedAt,
      },
      bots: hydratedBots.length > 0 ? hydratedBots : localState.bots,
      orders: mergedOrders,
      protection:
        (cloudDoc.protection as unknown as IsolatedTestWalletState['protection']) ||
        localState.protection,
      createdAt: cloudDoc.createdAtIso || localState.createdAt,
      updatedAt: cloudDoc.updatedAtIso || localState.updatedAt,
    };
  }

  return mergedOrders.length === (localState.orders || []).length
    ? localState
    : { ...localState, orders: mergedOrders };
}

export interface TradingSyncTracker {
  knownBotIds: Set<string>;
  deletedBotIds?: Set<string>;
  botSyncGeneration?: number;
  botSignatures: Map<string, string>;
  knownOrderIds: Set<string>;
  terminalOrderIds: Set<string>;
  orderSignatures: Map<string, string>;
  knownTestWalletIds: Set<string>;
  testWalletSignatures: Map<string, string>;
  knownWalletSnapshotIds: Set<string>;
  walletSnapshotSignatures: Map<string, string>;
  knownAiChatIds?: Set<string>;
  aiChatSignatures?: Map<string, string>;
  knownPrefIds?: Set<string>;
  prefSignatures?: Map<string, string>;
  activeSyncChannels?: Map<string, Promise<void>>;
}

export function createTradingSyncTracker(): TradingSyncTracker {
  return {
    knownBotIds: new Set<string>(),
    deletedBotIds: new Set<string>(),
    botSyncGeneration: 0,
    botSignatures: new Map<string, string>(),
    knownOrderIds: new Set<string>(),
    terminalOrderIds: new Set<string>(),
    orderSignatures: new Map<string, string>(),
    knownTestWalletIds: new Set<string>(),
    testWalletSignatures: new Map<string, string>(),
    knownWalletSnapshotIds: new Set<string>(),
    walletSnapshotSignatures: new Map<string, string>(),
    knownAiChatIds: new Set<string>(),
    aiChatSignatures: new Map<string, string>(),
    knownPrefIds: new Set<string>(),
    prefSignatures: new Map<string, string>(),
    activeSyncChannels: new Map<string, Promise<void>>(),
  };
}

export function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function isNotFoundError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown })?.message === 'string'
        ? (error as { message: string }).message
        : String(error);
  const msg = rawMessage.toLowerCase();
  return (
    code === 'not-found' ||
    msg.includes('no document to update') ||
    msg.includes('not_found')
  );
}

export function isOfflineOrUnavailableError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown })?.message === 'string'
        ? (error as { message: string }).message
        : String(error);
  const msg = rawMessage.toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'cancelled' ||
    code === 'auth/network-request-failed' ||
    (code === 'unknown' && (msg.includes('network') || msg.includes('auth token'))) ||
    msg.includes('client is offline') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('fetching auth token failed') ||
    msg.includes('network-request-failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('network error') ||
    msg.includes('missing stream token')
  );
}

function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof (error as { message?: unknown })?.message === 'string'
        ? (error as { message: string }).message
        : String(error);
  const msg = rawMessage.toLowerCase();
  return (
    code === 'permission-denied' ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

export interface UpsertRecoveryHooks<TExisting = Record<string, unknown>> {
  knownIds: Set<string>;
  docId: string;
  checkServer: () => Promise<{ exists: () => boolean; data?: () => TExisting | undefined } | null>;
  checkCache: () => Promise<{ exists: () => boolean; data?: () => TExisting | undefined } | null>;
  runSetDoc: () => Promise<void>;
  runUpdateDoc: () => Promise<void>;
  runRepairExistingDoc?: () => Promise<void>;
  shouldSkipExisting?: (existingData: TExisting | undefined) => boolean;
}

/**
 * Safely writes a Firestore doc without ever issuing a colliding setDoc (createdAt overwrite)
 * on an already-existing server document when local cache / another tab raced ahead.
 * Returns `false` if offline & uncertain so signature isn't marked synced prematurely.
 */
export async function upsertWithRaceRecovery<TExisting = Record<string, unknown>>(
  hooks: UpsertRecoveryHooks<TExisting>
): Promise<boolean> {
  const {
    knownIds,
    docId,
    checkServer,
    checkCache,
    runSetDoc,
    runUpdateDoc,
    runRepairExistingDoc,
    shouldSkipExisting,
  } = hooks;
  let existsRemote = knownIds.has(docId);

  if (!existsRemote) {
    try {
      const snap = await checkServer();
      existsRemote = Boolean(snap?.exists());
      if (existsRemote) {
        knownIds.add(docId);
        if (shouldSkipExisting?.(snap?.data?.())) {
          return true;
        }
      }
    } catch (serverErr) {
      if (!isOfflineOrUnavailableError(serverErr)) throw serverErr;
      const cacheSnap = await checkCache().catch(() => null);
      if (cacheSnap?.exists()) {
        existsRemote = true;
        knownIds.add(docId);
        if (shouldSkipExisting?.(cacheSnap.data?.())) {
          return true;
        }
      } else {
        // Offline and absent from local cache: cannot confirm whether doc already exists on server.
        // Skip blind setDoc so we don't queue an invalid createdAt overwrite; retry once online.
        return false;
      }
    }
  }

  const updateOrRepair = async (err: unknown): Promise<boolean> => {
    if (!isPermissionDeniedError(err)) throw err;
    if (shouldSkipExisting || runRepairExistingDoc) {
      const recheck = await checkServer().catch(() => null);
      if (recheck?.exists()) {
        if (shouldSkipExisting?.(recheck.data?.())) {
          return true;
        }
        if (runRepairExistingDoc) {
          await runRepairExistingDoc();
          knownIds.add(docId);
          return true;
        }
      }
    }
    throw err;
  };

  if (!existsRemote) {
    try {
      await runSetDoc();
      knownIds.add(docId);
      return true;
    } catch (setErr) {
      if (!isPermissionDeniedError(setErr)) throw setErr;
      const recheck = await checkServer().catch(() => null);
      if (!recheck?.exists()) throw setErr;
      knownIds.add(docId);
      if (shouldSkipExisting?.(recheck.data?.())) {
        return true;
      }
      try {
        await runUpdateDoc();
        return true;
      } catch (fallbackUpdateErr) {
        return updateOrRepair(fallbackUpdateErr);
      }
    }
  }

  try {
    await runUpdateDoc();
    return true;
  } catch (updateErr) {
    if (isNotFoundError(updateErr)) {
      knownIds.delete(docId);
      try {
        await runSetDoc();
        knownIds.add(docId);
        return true;
      } catch (retrySetErr) {
        if (!isPermissionDeniedError(retrySetErr)) throw retrySetErr;
        const recheck = await checkServer().catch(() => null);
        if (!recheck?.exists()) throw retrySetErr;
        knownIds.add(docId);
        if (shouldSkipExisting?.(recheck.data?.())) {
          return true;
        }
        try {
          await runUpdateDoc();
          return true;
        } catch (fallbackUpdateErr) {
          return updateOrRepair(fallbackUpdateErr);
        }
      }
    }
    return updateOrRepair(updateErr);
  }
}

async function runSerializedSync(
  tracker: TradingSyncTracker,
  channelKey: string,
  task: () => Promise<void>
): Promise<void> {
  if (!tracker.activeSyncChannels) {
    tracker.activeSyncChannels = new Map<string, Promise<void>>();
  }
  const previous = tracker.activeSyncChannels.get(channelKey);
  if (previous) {
    await previous.catch(() => {});
  }
  const current = task().finally(() => {
    if (tracker.activeSyncChannels?.get(channelKey) === current) {
      tracker.activeSyncChannels.delete(channelKey);
    }
  });
  tracker.activeSyncChannels.set(channelKey, current);
  return current;
}

export function subscribeToUserTradingBots(
  uid: string,
  tracker: TradingSyncTracker,
  onData: (bots: BotModel[], meta?: { fromCache: boolean }) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const path = `users/${cleanUid}/tradingBots`;
  const q = query(
    collection(db, path),
    where('uid', '==', cleanUid),
    orderBy('updatedAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const bots: BotModel[] = [];
      const remoteIds = new Set<string>();
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as TradingBotFirestoreDoc;
        remoteIds.add(data.botId);
        tracker.knownBotIds.add(data.botId);
        bots.push(fromTradingBotDoc(data));
      });
      for (const prevId of Array.from(tracker.knownBotIds)) {
        if (!remoteIds.has(prevId)) {
          tracker.knownBotIds.delete(prevId);
          tracker.botSignatures.delete(prevId);
        }
      }
      onData(bots, { fromCache: Boolean(snapshot.metadata?.fromCache) });
    },
    (error) => {
      if (isOfflineOrUnavailableError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export function subscribeToUserTradingOrders(
  uid: string,
  tracker: TradingSyncTracker,
  onData: (orders: { regularOrders: Order[]; testWalletOrders: Order[] }) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const path = `users/${cleanUid}/tradingOrders`;
  const q = query(
    collection(db, path),
    where('uid', '==', cleanUid),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const regularOrders: Order[] = [];
      const testWalletOrders: Order[] = [];
      const remoteOrderIds = new Set<string>();
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as TradingOrderFirestoreDoc;
        remoteOrderIds.add(data.orderId);
        tracker.knownOrderIds.add(data.orderId);
        if (TERMINAL_ORDER_STATUSES.has(data.status)) {
          tracker.terminalOrderIds.add(data.orderId);
        }
        const mapped = fromTradingOrderDoc(data);
        if (data.isTestWalletOrder) {
          testWalletOrders.push(mapped);
        } else {
          regularOrders.push(mapped);
        }
      });
      for (const prevId of Array.from(tracker.knownOrderIds)) {
        if (!remoteOrderIds.has(prevId)) {
          tracker.knownOrderIds.delete(prevId);
          tracker.terminalOrderIds.delete(prevId);
          tracker.orderSignatures.delete(prevId);
        }
      }
      onData({ regularOrders, testWalletOrders });
    },
    (error) => {
      if (isOfflineOrUnavailableError(error)) return;
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export function subscribeToUserIsolatedTestWallet(
  uid: string,
  tracker: TradingSyncTracker,
  onData: (docData: IsolatedTestWalletFirestoreDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const docId = 'TEST_WALLET_100';
  const path = `users/${cleanUid}/testWallets/${docId}`;
  return onSnapshot(
    doc(db, path),
    (docSnap) => {
      if (!docSnap.exists()) {
        tracker.knownTestWalletIds.delete(docId);
        tracker.testWalletSignatures.delete(docId);
        onData(null);
        return;
      }
      tracker.knownTestWalletIds.add(docId);
      onData(docSnap.data() as IsolatedTestWalletFirestoreDoc);
    },
    (error) => {
      if (isOfflineOrUnavailableError(error)) return;
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export async function syncTradingBotsToFirestore(
  uid: string,
  bots: BotModel[],
  tracker?: TradingSyncTracker | null
): Promise<void> {
  const safeTracker = tracker || createTradingSyncTracker();
  const scheduledGen = safeTracker.botSyncGeneration || 0;
  return runSerializedSync(safeTracker, 'tradingBots', async () => {
    if (isBrowserOffline()) return;
    if ((safeTracker.botSyncGeneration || 0) !== scheduledGen) return;
    const cleanUid = sanitizeFirestoreId(uid, 'user');

    for (const bot of bots) {
      if ((safeTracker.botSyncGeneration || 0) !== scheduledGen) return;
      const payload = toTradingBotDoc(cleanUid, bot);
      if (safeTracker.deletedBotIds?.has(payload.botId)) {
        continue;
      }

      const sig = `${payload.status}|${payload.startedAt ?? ''}|${payload.lastActivityAt ?? ''}|${bot.statsResetAtMs ?? 0}|${payload.tradesExecuted}|${payload.winCount}|${payload.lossCount}|${payload.totalPnL.toFixed(4)}|${payload.activeOrdersCount}|${payload.recentLogs.length}|${Boolean(payload.openPosition)}|${payload.stopLossPercent}|${payload.takeProfitPercent}|${payload.activeGridOrders.length}`;

      if (safeTracker.botSignatures.get(payload.botId) === sig) {
        continue;
      }

      const path = `users/${cleanUid}/tradingBots/${payload.botId}`;
      const docRef = doc(db, path);
      try {
        if ((safeTracker.botSyncGeneration || 0) !== scheduledGen || safeTracker.deletedBotIds?.has(payload.botId)) {
          continue;
        }
        const written = await upsertWithRaceRecovery({
          knownIds: safeTracker.knownBotIds,
          docId: payload.botId,
          checkServer: () => getDocFromServer(docRef),
          checkCache: () => getDoc(docRef),
          runSetDoc: () =>
            setDoc(docRef, {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          runUpdateDoc: () =>
            updateDoc(docRef, {
              name: payload.name,
              pair: payload.pair,
              strategy: payload.strategy,
              status: payload.status,
              startedAt: payload.startedAt ?? null,
              lastActivityAt: payload.lastActivityAt ?? null,
              totalPnL: payload.totalPnL,
              pnlPercent: payload.pnlPercent,
              winCount: payload.winCount,
              lossCount: payload.lossCount,
              tradesExecuted: payload.tradesExecuted,
              activeOrdersCount: payload.activeOrdersCount,
              investmentAmount: payload.investmentAmount,
              takeProfitPercent: payload.takeProfitPercent,
              stopLossPercent: payload.stopLossPercent,
              config: payload.config,
              openPosition: payload.openPosition,
              activeGridOrders: payload.activeGridOrders,
              runtimeState: payload.runtimeState,
              recentLogs: payload.recentLogs,
              updatedAt: serverTimestamp(),
            }),
          runRepairExistingDoc: async () => {
            await deleteDoc(docRef);
            await setDoc(docRef, {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          },
        });
        if (written) {
          safeTracker.botSignatures.set(payload.botId, sig);
        }
      } catch (error) {
        if (isOfflineOrUnavailableError(error)) return;
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    }
  });
}

export async function deleteTradingBotFromFirestore(
  uid: string,
  botId: string,
  tracker?: TradingSyncTracker | null
): Promise<void> {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const cleanBotId = sanitizeFirestoreId(botId, 'bot');
  const path = `users/${cleanUid}/tradingBots/${cleanBotId}`;
  if (tracker) {
    tracker.botSyncGeneration = (tracker.botSyncGeneration || 0) + 1;
    if (!tracker.deletedBotIds) tracker.deletedBotIds = new Set<string>();
    tracker.deletedBotIds.add(cleanBotId);
    tracker.knownBotIds.delete(cleanBotId);
    tracker.botSignatures.delete(cleanBotId);
  }

  const execDelete = async () => {
    if (isBrowserOffline()) return;
    try {
      await deleteDoc(doc(db, path));
      tracker?.knownBotIds.delete(cleanBotId);
      tracker?.botSignatures.delete(cleanBotId);
    } catch (error) {
      if (isOfflineOrUnavailableError(error) || isNotFoundError(error)) return;
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  if (tracker) {
    return runSerializedSync(tracker, 'tradingBots', execDelete);
  }
  return execDelete();
}

export async function deleteTradingBotsBatchFromFirestore(
  uid: string,
  botIds: string[],
  tracker?: TradingSyncTracker | null
): Promise<number> {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const path = `users/${cleanUid}/tradingBots`;
  const cleanIds = Array.from(
    new Set(
      (botIds || [])
        .filter((id) => typeof id === 'string' && id.trim().length > 0)
        .map((id) => sanitizeFirestoreId(id, 'bot'))
    )
  );
  if (cleanIds.length === 0) return 0;

  if (tracker) {
    tracker.botSyncGeneration = (tracker.botSyncGeneration || 0) + 1;
    if (!tracker.deletedBotIds) tracker.deletedBotIds = new Set<string>();
    for (const cleanBotId of cleanIds) {
      tracker.deletedBotIds.add(cleanBotId);
      tracker.knownBotIds.delete(cleanBotId);
      tracker.botSignatures.delete(cleanBotId);
    }
  }

  const execBatchDelete = async (): Promise<number> => {
    if (isBrowserOffline()) return 0;
    let deletedCount = 0;
    try {
      for (let i = 0; i < cleanIds.length; i += 400) {
        const chunk = cleanIds.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const cleanBotId of chunk) {
          batch.delete(doc(db, `${path}/${cleanBotId}`));
        }
        await batch.commit();
        for (const cleanBotId of chunk) {
          tracker?.knownBotIds.delete(cleanBotId);
          tracker?.botSignatures.delete(cleanBotId);
        }
        deletedCount += chunk.length;
      }
      return deletedCount;
    } catch (error) {
      if (isOfflineOrUnavailableError(error) || isNotFoundError(error)) return deletedCount;
      handleFirestoreError(error, OperationType.DELETE, path);
      return deletedCount;
    }
  };

  if (tracker) {
    let deleted = 0;
    await runSerializedSync(tracker, 'tradingBots', async () => {
      deleted = await execBatchDelete();
    });
    return deleted;
  }
  return execBatchDelete();
}

export async function deleteAllTradingBotsFromFirestore(
  uid: string,
  tracker?: TradingSyncTracker | null
): Promise<number> {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const path = `users/${cleanUid}/tradingBots`;
  if (tracker) {
    tracker.botSyncGeneration = (tracker.botSyncGeneration || 0) + 1;
    if (!tracker.deletedBotIds) tracker.deletedBotIds = new Set<string>();
    for (const knownId of Array.from(tracker.knownBotIds)) {
      tracker.deletedBotIds.add(knownId);
    }
    tracker.knownBotIds.clear();
    tracker.botSignatures.clear();
  }

  const execDeleteAll = async (): Promise<number> => {
    if (isBrowserOffline()) return 0;
    try {
      const q = query(collection(db, path), where('uid', '==', cleanUid));
      const snap = await getDocs(q);
      const docIds = snap.docs.map((d) => d.id);
      if (docIds.length === 0) return 0;
      if (tracker) {
        if (!tracker.deletedBotIds) tracker.deletedBotIds = new Set<string>();
        docIds.forEach((id) => tracker.deletedBotIds!.add(id));
      }
      let deletedCount = 0;
      for (let i = 0; i < docIds.length; i += 400) {
        const chunk = docIds.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const cleanBotId of chunk) {
          batch.delete(doc(db, `${path}/${cleanBotId}`));
        }
        await batch.commit();
        for (const cleanBotId of chunk) {
          tracker?.knownBotIds.delete(cleanBotId);
          tracker?.botSignatures.delete(cleanBotId);
        }
        deletedCount += chunk.length;
      }
      return deletedCount;
    } catch (error) {
      if (isOfflineOrUnavailableError(error) || isNotFoundError(error)) return 0;
      handleFirestoreError(error, OperationType.DELETE, path);
      return 0;
    }
  };

  if (tracker) {
    let deleted = 0;
    await runSerializedSync(tracker, 'tradingBots', async () => {
      deleted = await execDeleteAll();
    });
    return deleted;
  }
  return execDeleteAll();
}

export async function syncTradingOrdersToFirestore(
  uid: string,
  orders: Order[],
  isTestWalletOrder: boolean,
  tracker: TradingSyncTracker,
  maxOrdersPerSync = 150
): Promise<void> {
  return runSerializedSync(tracker, 'tradingOrders', async () => {
    if (isBrowserOffline()) return;
    const cleanUid = sanitizeFirestoreId(uid, 'user');
    const slice = orders.slice(0, maxOrdersPerSync);

    for (const order of slice) {
      const payload = toTradingOrderDoc(cleanUid, order, isTestWalletOrder);
      if (tracker.terminalOrderIds.has(payload.orderId)) {
        continue;
      }

      const sig = `${payload.status}|${payload.filledQuantity}|${payload.remainingQuantity}|${payload.averageFillPrice}|${payload.total}|${payload.fee}|${payload.pnl}|${payload.outcome}|${payload.entryTimestamp ?? ''}|${payload.exitTimestamp ?? ''}`;
      if (tracker.orderSignatures.get(payload.orderId) === sig) {
        continue;
      }

      const path = `users/${cleanUid}/tradingOrders/${payload.orderId}`;
      const docRef = doc(db, path);
      const buildOrderUpdatePatch = () => ({
        price: payload.price,
        amount: payload.amount,
        total: payload.total,
        fee: payload.fee,
        status: payload.status,
        outcome: payload.outcome,
        pnl: payload.pnl,
        filledQuantity: payload.filledQuantity,
        remainingQuantity: payload.remainingQuantity,
        averageFillPrice: payload.averageFillPrice,
        slippageCostUsdt: payload.slippageCostUsdt,
        spreadPercentAtExecution: payload.spreadPercentAtExecution,
        reason: payload.reason,
        entryTimestamp: payload.entryTimestamp ?? null,
        exitTimestamp: payload.exitTimestamp ?? null,
        updatedAt: serverTimestamp(),
      });
      try {
        const written = await upsertWithRaceRecovery<Partial<TradingOrderFirestoreDoc>>({
          knownIds: tracker.knownOrderIds,
          docId: payload.orderId,
          checkServer: () => getDocFromServer(docRef),
          checkCache: () => getDoc(docRef),
          shouldSkipExisting: (existingData) => {
            if (existingData?.status && TERMINAL_ORDER_STATUSES.has(existingData.status)) {
              tracker.terminalOrderIds.add(payload.orderId);
              tracker.orderSignatures.set(payload.orderId, sig);
              return true;
            }
            return false;
          },
          runSetDoc: () =>
            setDoc(docRef, {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          runUpdateDoc: () => updateDoc(docRef, buildOrderUpdatePatch()),
        });

        if (written) {
          tracker.orderSignatures.set(payload.orderId, sig);
          if (TERMINAL_ORDER_STATUSES.has(payload.status)) {
            tracker.terminalOrderIds.add(payload.orderId);
          }
        }
      } catch (error) {
        if (isOfflineOrUnavailableError(error)) return;
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    }
  });
}

export async function deleteSingleTradingOrderFromFirestore(
  uid: string,
  orderId: string,
  tracker?: TradingSyncTracker
): Promise<boolean> {
  if (isBrowserOffline()) return false;
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const cleanOrderId = sanitizeFirestoreId(orderId, 'ord');
  const path = `users/${cleanUid}/tradingOrders/${cleanOrderId}`;
  try {
    await deleteDoc(doc(db, path));
    tracker?.knownOrderIds.delete(cleanOrderId);
    tracker?.terminalOrderIds.delete(cleanOrderId);
    tracker?.orderSignatures.delete(cleanOrderId);
    return true;
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) return false;
    handleFirestoreError(error, OperationType.DELETE, path);
    return false;
  }
}

export async function deleteRegularTradingOrdersFromFirestore(
  uid: string,
  orderIds: string[],
  tracker?: TradingSyncTracker,
  targetMode: 'ALL' | Mode = 'ALL'
): Promise<number> {
  const execDelete = async (): Promise<number> => {
    if (isBrowserOffline()) return 0;
    const cleanUid = sanitizeFirestoreId(uid, 'user');
    const path = `users/${cleanUid}/tradingOrders`;
    const targetIds = new Set<string>(
      orderIds.map((id) => sanitizeFirestoreId(id, 'ord')).filter(Boolean)
    );

    try {
      const q = query(collection(db, path), where('uid', '==', cleanUid));
      const snap = await getDocs(q);
      snap.forEach((docSnap) => {
        const data = docSnap.data() as Partial<TradingOrderFirestoreDoc>;
        if (!data?.isTestWalletOrder) {
          const docMode: Mode =
            data?.mode === 'DEMO' || data?.mode === 'LIVE' || data?.mode === 'PAPER'
              ? data.mode
              : data?.isDemo === false
              ? 'LIVE'
              : 'PAPER';
          if (targetMode === 'ALL' || docMode === targetMode) {
            targetIds.add(docSnap.id);
          }
        }
      });

      const idList = Array.from(targetIds);
      let deletedCount = 0;
      for (let i = 0; i < idList.length; i += 400) {
        const chunk = idList.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const cleanOrdId of chunk) {
          batch.delete(doc(db, `${path}/${cleanOrdId}`));
        }
        await batch.commit();
        for (const cleanOrdId of chunk) {
          tracker?.knownOrderIds.delete(cleanOrdId);
          tracker?.terminalOrderIds.delete(cleanOrdId);
          tracker?.orderSignatures.delete(cleanOrdId);
        }
        deletedCount += chunk.length;
      }
      return deletedCount;
    } catch (error) {
      if (isOfflineOrUnavailableError(error)) return 0;
      handleFirestoreError(error, OperationType.DELETE, path);
      return 0;
    }
  };

  if (tracker) {
    let deleted = 0;
    await runSerializedSync(tracker, 'tradingOrders', async () => {
      deleted = await execDelete();
    });
    return deleted;
  }
  return execDelete();
}

export async function syncIsolatedTestWalletToFirestore(
  uid: string,
  state: IsolatedTestWalletState,
  tracker: TradingSyncTracker
): Promise<void> {
  return runSerializedSync(tracker, 'testWallets', async () => {
    if (isBrowserOffline()) return;
    const cleanUid = sanitizeFirestoreId(uid, 'user');
    const payload = toIsolatedTestWalletDoc(cleanUid, state);
    const sig = `${payload.totalCash.toFixed(4)}|${payload.availableUsdt.toFixed(4)}|${payload.reservedUsdt.toFixed(4)}|${payload.realizedPnl.toFixed(4)}|${payload.ordersCount}|${payload.bots.map((b) => `${b.id}:${b.status}:${b.tradesExecuted}`).join(',')}|${payload.updatedAtIso}`;

    if (tracker.testWalletSignatures.get(payload.testWalletId) === sig) {
      return;
    }

    const path = `users/${cleanUid}/testWallets/${payload.testWalletId}`;
    const docRef = doc(db, path);
    try {
      const written = await upsertWithRaceRecovery({
        knownIds: tracker.knownTestWalletIds,
        docId: payload.testWalletId,
        checkServer: () => getDocFromServer(docRef),
        checkCache: () => getDoc(docRef),
        runSetDoc: () =>
          setDoc(docRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        runUpdateDoc: () =>
          updateDoc(docRef, {
            initialBalanceUsdt: payload.initialBalanceUsdt,
            unallocatedReserveFloorUsdt: payload.unallocatedReserveFloorUsdt,
            totalCash: payload.totalCash,
            availableUsdt: payload.availableUsdt,
            reservedUsdt: payload.reservedUsdt,
            realizedPnl: payload.realizedPnl,
            totalFeesPaid: payload.totalFeesPaid,
            holdings: payload.holdings,
            cashReservations: payload.cashReservations,
            bots: payload.bots,
            protection: payload.protection,
            ordersCount: payload.ordersCount,
            createdAtIso: payload.createdAtIso,
            updatedAtIso: payload.updatedAtIso,
            updatedAt: serverTimestamp(),
          }),
        runRepairExistingDoc: async () => {
          await deleteDoc(docRef);
          await setDoc(docRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        },
      });
      if (written) {
        tracker.testWalletSignatures.set(payload.testWalletId, sig);
      }
    } catch (error) {
      if (isOfflineOrUnavailableError(error)) return;
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export async function syncWalletSnapshotToFirestore(
  uid: string,
  wallet: WalletAccount,
  tracker: TradingSyncTracker
): Promise<void> {
  return runSerializedSync(tracker, `walletSnapshots:${wallet.mode || 'PAPER'}`, async () => {
    if (isBrowserOffline()) return;
    const cleanUid = sanitizeFirestoreId(uid, 'user');
    const payload = toWalletSnapshotDoc(cleanUid, wallet);
    const sig = `${payload.totalCash.toFixed(4)}|${payload.availableUsdt.toFixed(4)}|${payload.reservedUsdt.toFixed(4)}|${payload.realizedPnl.toFixed(4)}|${payload.totalFeesPaid.toFixed(4)}|${Object.keys(payload.holdings).length}|${Object.keys(payload.cashReservations).length}|${payload.recentLedger.length}`;

    if (tracker.walletSnapshotSignatures.get(payload.modeId) === sig) {
      return;
    }

    const path = `users/${cleanUid}/walletSnapshots/${payload.modeId}`;
    const docRef = doc(db, path);
    try {
      const written = await upsertWithRaceRecovery({
        knownIds: tracker.knownWalletSnapshotIds,
        docId: payload.modeId,
        checkServer: () => getDocFromServer(docRef),
        checkCache: () => getDoc(docRef),
        runSetDoc: () =>
          setDoc(docRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        runUpdateDoc: () =>
          updateDoc(docRef, {
            initialDeposit: payload.initialDeposit,
            totalCash: payload.totalCash,
            availableUsdt: payload.availableUsdt,
            reservedUsdt: payload.reservedUsdt,
            realizedPnl: payload.realizedPnl,
            totalFeesPaid: payload.totalFeesPaid,
            holdings: payload.holdings,
            cashReservations: payload.cashReservations,
            recentLedger: payload.recentLedger,
            updatedAt: serverTimestamp(),
          }),
        runRepairExistingDoc: async () => {
          await deleteDoc(docRef);
          await setDoc(docRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        },
      });
      if (written) {
        tracker.walletSnapshotSignatures.set(payload.modeId, sig);
      }
    } catch (error) {
      if (isOfflineOrUnavailableError(error)) return;
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export function toAiChatDoc(
  uid: string,
  messages: AiChatMessage[],
  chatId = DEFAULT_AI_CHAT_ID,
  resetAtIso = ''
): Omit<AiChatFirestoreDoc, 'createdAt' | 'updatedAt'> {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const cleanChatId = sanitizeFirestoreId(chatId, DEFAULT_AI_CHAT_ID);
  const sanitizedMessages: AiChatMessage[] = (messages || [])
    .filter((m) => m && typeof m.id === 'string' && m.id !== 'msg_welcome' && typeof m.content === 'string')
    .slice(-80)
    .map((m) =>
      stripUndefinedDeep<AiChatMessage>(
        {
          id: clampStr(m.id, 64) || `msg_${Date.now()}`,
          role: m.role === 'user' ? 'user' : 'assistant',
          content: clampStr(m.content, 8000),
          timestamp: clampStr(m.timestamp || '', 64),
          createdAtIso: m.createdAtIso ? clampStr(m.createdAtIso, 64) : undefined,
          sentiment: m.sentiment,
          followUpPrompts: Array.isArray(m.followUpPrompts)
            ? m.followUpPrompts.slice(0, 3).map((fp) => clampStr(fp, 200))
            : undefined,
          suggestedBot: m.suggestedBot ? stripUndefinedDeep(m.suggestedBot, 16) : undefined,
          source: m.source ? clampStr(m.source, 64) : undefined,
          isError: m.isError ? Boolean(m.isError) : undefined,
        },
        16
      )
    );

  return {
    chatId: cleanChatId,
    uid: cleanUid,
    messages: sanitizedMessages,
    updatedAtIso: new Date().toISOString(),
    resetAtIso: clampStr(resetAtIso, 64),
  };
}

export function mergeAiChatMessages(
  localMessages: AiChatMessage[],
  cloudDoc: AiChatFirestoreDoc | null,
  localResetAtIso = ''
): AiChatMessage[] {
  const realLocal = (localMessages || []).filter((m) => m && m.id && m.id !== 'msg_welcome');
  if (!cloudDoc) {
    return realLocal.slice(-80);
  }

  const realCloud = (cloudDoc.messages || []).filter((m) => m && m.id && m.id !== 'msg_welcome');
  const cloudResetMs = cloudDoc.resetAtIso ? Date.parse(cloudDoc.resetAtIso) : 0;
  const localResetMs = localResetAtIso ? Date.parse(localResetAtIso) : 0;

  if (localResetMs > cloudResetMs && realLocal.length === 0) {
    const postLocalResetCloud = realCloud.filter((m) => {
      const msgMs = m.createdAtIso ? Date.parse(m.createdAtIso) : 0;
      return msgMs > localResetMs;
    });
    return postLocalResetCloud.slice(-80);
  }

  if (cloudResetMs > localResetMs) {
    const postCloudResetLocal = realLocal.filter((m) => {
      const msgMs = m.createdAtIso ? Date.parse(m.createdAtIso) : 0;
      return msgMs > cloudResetMs;
    });
    const byIdAfterReset = new Map<string, AiChatMessage>();
    for (const cm of realCloud) byIdAfterReset.set(cm.id, cm);
    for (const lm of postCloudResetLocal) byIdAfterReset.set(lm.id, lm);
    return Array.from(byIdAfterReset.values()).slice(-80);
  }

  if (realLocal.length === 0) {
    return realCloud.slice(-80);
  }
  if (realCloud.length === 0) {
    return realLocal.slice(-80);
  }

  const byId = new Map<string, AiChatMessage>();
  for (const cm of realCloud) {
    byId.set(cm.id, cm);
  }
  for (const lm of realLocal) {
    const existing = byId.get(lm.id);
    if (!existing) {
      byId.set(lm.id, lm);
      continue;
    }
    const useLocal =
      (!lm.isError && existing.isError) ||
      (lm.content || '').length >= (existing.content || '').length;
    byId.set(lm.id, useLocal ? { ...existing, ...lm } : existing);
  }

  const merged = Array.from(byId.values());
  merged.sort((a, b) => {
    const aMs = a.createdAtIso ? Date.parse(a.createdAtIso) : Number.NaN;
    const bMs = b.createdAtIso ? Date.parse(b.createdAtIso) : Number.NaN;
    if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
      return aMs - bMs;
    }
    return 0;
  });
  return merged.slice(-80);
}

export function subscribeToAiChatHistory(
  uid: string,
  tracker: TradingSyncTracker,
  onData: (docData: AiChatFirestoreDoc | null) => void,
  onError?: (err: Error) => void,
  chatId = DEFAULT_AI_CHAT_ID
): Unsubscribe {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const cleanChatId = sanitizeFirestoreId(chatId, DEFAULT_AI_CHAT_ID);
  const path = `users/${cleanUid}/aiChats/${cleanChatId}`;
  return onSnapshot(
    doc(db, path),
    (docSnap) => {
      if (!docSnap.exists()) {
        tracker.knownAiChatIds?.delete(cleanChatId);
        tracker.aiChatSignatures?.delete(cleanChatId);
        onData(null);
        return;
      }
      tracker.knownAiChatIds?.add(cleanChatId);
      onData(docSnap.data() as AiChatFirestoreDoc);
    },
    (error) => {
      if (isOfflineOrUnavailableError(error)) return;
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export async function syncAiChatHistoryToFirestore(
  uid: string,
  messages: AiChatMessage[],
  tracker: TradingSyncTracker,
  chatId = DEFAULT_AI_CHAT_ID,
  resetAtIso = ''
): Promise<void> {
  return runSerializedSync(tracker, `aiChats:${chatId}`, async () => {
    if (isBrowserOffline()) return;
    if (!tracker.knownAiChatIds) tracker.knownAiChatIds = new Set<string>();
    if (!tracker.aiChatSignatures) tracker.aiChatSignatures = new Map<string, string>();

    const cleanUid = sanitizeFirestoreId(uid, 'user');
    const payload = toAiChatDoc(cleanUid, messages, chatId, resetAtIso);
    const sig = `${payload.resetAtIso}|${payload.messages
      .map((m) => `${m.id}:${m.content.length}:${Boolean(m.isError)}:${Boolean(m.suggestedBot)}`)
      .join(',')}`;

    if (tracker.aiChatSignatures.get(payload.chatId) === sig) {
      return;
    }

    const path = `users/${cleanUid}/aiChats/${payload.chatId}`;
    const docRef = doc(db, path);
    const writeOnce = async (): Promise<boolean> =>
      upsertWithRaceRecovery({
        knownIds: tracker.knownAiChatIds!,
        docId: payload.chatId,
        checkServer: () => getDocFromServer(docRef),
        checkCache: () => getDoc(docRef),
        runSetDoc: () =>
          setDoc(docRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        runUpdateDoc: () =>
          updateDoc(docRef, {
            messages: payload.messages,
            updatedAtIso: payload.updatedAtIso,
            resetAtIso: payload.resetAtIso,
            updatedAt: serverTimestamp(),
          }),
      });

    try {
      const written = await writeOnce();
      if (written) {
        tracker.aiChatSignatures.set(payload.chatId, sig);
      }
    } catch (error) {
      const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
      if (msg.includes('missing stream token') && !isBrowserOffline()) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        try {
          const written = await writeOnce();
          if (written) {
            tracker.aiChatSignatures.set(payload.chatId, sig);
          }
          return;
        } catch (retryError) {
          if (isOfflineOrUnavailableError(retryError)) return;
          handleFirestoreError(retryError, OperationType.WRITE, path);
        }
      }
      if (isOfflineOrUnavailableError(error)) return;
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

export function toNotificationPrefsDoc(
  uid: string,
  notifications?: UserProfile['notifications'] | null
): Omit<UserNotificationPrefsFirestoreDoc, 'createdAt' | 'updatedAt'> {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const cleanToken = clampStr(normalizeTelegramBotToken(notifications?.telegramBotToken), 180);
  const cleanChatId = clampStr(normalizeTelegramChatId(notifications?.telegramChatId), 80);
  const cleanWebhook = clampStr((notifications?.telegramWebhook || '').trim(), 300);

  return {
    prefId: DEFAULT_NOTIFICATION_PREF_ID,
    uid: cleanUid,
    telegramEnabled: notifications?.telegramEnabled !== false,
    telegramBotToken: cleanToken,
    telegramChatId: cleanChatId,
    telegramWebhook: cleanWebhook,
    tradeExecuted: notifications?.tradeExecuted !== false,
    stopLossTriggered: notifications?.stopLossTriggered !== false,
    botErrorAlert: notifications?.botErrorAlert !== false,
    botStoppedAlert: notifications?.botStoppedAlert !== false,
    dailyPnLSummary: notifications?.dailyPnLSummary !== false,
    soundEnabled: notifications?.soundEnabled !== false,
    priceMoveAlertEnabled: notifications?.priceMoveAlertEnabled !== false,
    priceMoveThresholdPct: clampNum(notifications?.priceMoveThresholdPct, 0.5, 50, 3.5),
    morningGreetingEnabled: notifications?.morningGreetingEnabled !== false,
    lastMorningGreetingDate: clampStr(notifications?.lastMorningGreetingDate || '', 32),
    updatedAtIso: new Date().toISOString(),
  };
}

export function mergeNotificationPrefs(
  localNotifications: UserProfile['notifications'],
  cloudDoc: UserNotificationPrefsFirestoreDoc | null
): UserProfile['notifications'] {
  if (!cloudDoc) return localNotifications;
  const localToken = normalizeTelegramBotToken(localNotifications?.telegramBotToken);
  const localChatId = normalizeTelegramChatId(localNotifications?.telegramChatId);
  const cloudToken = normalizeTelegramBotToken(cloudDoc.telegramBotToken);
  const cloudChatId = normalizeTelegramChatId(cloudDoc.telegramChatId);
  const cloudMorningDate = clampStr(cloudDoc.lastMorningGreetingDate || '', 32);
  const localMorningDate = clampStr(localNotifications?.lastMorningGreetingDate || '', 32);
  const latestMorningDate =
    cloudMorningDate > localMorningDate ? cloudMorningDate : localMorningDate;

  // Preserve non-empty local credentials when cloud is empty, and hydrate independently if cloud has either field
  return {
    ...localNotifications,
    telegramEnabled: cloudDoc.telegramEnabled,
    telegramBotToken: cloudToken || localToken,
    telegramChatId: cloudChatId || localChatId,
    telegramWebhook: cloudDoc.telegramWebhook || localNotifications.telegramWebhook || '',
    tradeExecuted: cloudDoc.tradeExecuted,
    stopLossTriggered: cloudDoc.stopLossTriggered,
    botErrorAlert: cloudDoc.botErrorAlert,
    botStoppedAlert: cloudDoc.botStoppedAlert,
    dailyPnLSummary: cloudDoc.dailyPnLSummary,
    soundEnabled: cloudDoc.soundEnabled,
    priceMoveAlertEnabled: cloudDoc.priceMoveAlertEnabled,
    priceMoveThresholdPct: cloudDoc.priceMoveThresholdPct,
    morningGreetingEnabled: cloudDoc.morningGreetingEnabled !== false,
    lastMorningGreetingDate: latestMorningDate,
  };
}

export function subscribeToUserNotificationPrefs(
  uid: string,
  tracker: TradingSyncTracker,
  onData: (docData: UserNotificationPrefsFirestoreDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const cleanUid = sanitizeFirestoreId(uid, 'user');
  const path = `users/${cleanUid}/preferences/${DEFAULT_NOTIFICATION_PREF_ID}`;
  return onSnapshot(
    doc(db, path),
    (docSnap) => {
      if (!docSnap.exists()) {
        tracker.knownPrefIds?.delete(DEFAULT_NOTIFICATION_PREF_ID);
        tracker.prefSignatures?.delete(DEFAULT_NOTIFICATION_PREF_ID);
        onData(null);
        return;
      }
      if (!tracker.knownPrefIds) tracker.knownPrefIds = new Set<string>();
      tracker.knownPrefIds.add(DEFAULT_NOTIFICATION_PREF_ID);
      onData(docSnap.data() as UserNotificationPrefsFirestoreDoc);
    },
    (error) => {
      if (isOfflineOrUnavailableError(error)) return;
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        if (onError) onError(e as Error);
      }
    }
  );
}

export async function syncNotificationPrefsToFirestore(
  uid: string,
  notifications: UserProfile['notifications'] | undefined | null,
  tracker: TradingSyncTracker
): Promise<void> {
  return runSerializedSync(tracker, `preferences:${DEFAULT_NOTIFICATION_PREF_ID}`, async () => {
    if (isBrowserOffline()) return;
    if (!tracker.knownPrefIds) tracker.knownPrefIds = new Set<string>();
    if (!tracker.prefSignatures) tracker.prefSignatures = new Map<string, string>();

    const cleanUid = sanitizeFirestoreId(uid, 'user');
    const payload = toNotificationPrefsDoc(cleanUid, notifications);
    const sig = JSON.stringify({
      telegramEnabled: payload.telegramEnabled,
      telegramBotToken: payload.telegramBotToken,
      telegramChatId: payload.telegramChatId,
      telegramWebhook: payload.telegramWebhook,
      tradeExecuted: payload.tradeExecuted,
      stopLossTriggered: payload.stopLossTriggered,
      botErrorAlert: payload.botErrorAlert,
      botStoppedAlert: payload.botStoppedAlert,
      dailyPnLSummary: payload.dailyPnLSummary,
      soundEnabled: payload.soundEnabled,
      priceMoveAlertEnabled: payload.priceMoveAlertEnabled,
      priceMoveThresholdPct: payload.priceMoveThresholdPct,
      morningGreetingEnabled: payload.morningGreetingEnabled,
      lastMorningGreetingDate: payload.lastMorningGreetingDate,
    });

    if (tracker.prefSignatures.get(DEFAULT_NOTIFICATION_PREF_ID) === sig) {
      return;
    }

    const path = `users/${cleanUid}/preferences/${DEFAULT_NOTIFICATION_PREF_ID}`;
    const docRef = doc(db, path);
    try {
      const written = await upsertWithRaceRecovery({
        knownIds: tracker.knownPrefIds,
        docId: DEFAULT_NOTIFICATION_PREF_ID,
        checkServer: () => getDocFromServer(docRef),
        checkCache: () => getDoc(docRef),
        runSetDoc: () =>
          setDoc(docRef, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        runUpdateDoc: () =>
          updateDoc(docRef, {
            telegramEnabled: payload.telegramEnabled,
            telegramBotToken: payload.telegramBotToken,
            telegramChatId: payload.telegramChatId,
            telegramWebhook: payload.telegramWebhook,
            tradeExecuted: payload.tradeExecuted,
            stopLossTriggered: payload.stopLossTriggered,
            botErrorAlert: payload.botErrorAlert,
            botStoppedAlert: payload.botStoppedAlert,
            dailyPnLSummary: payload.dailyPnLSummary,
            soundEnabled: payload.soundEnabled,
            priceMoveAlertEnabled: payload.priceMoveAlertEnabled,
            priceMoveThresholdPct: payload.priceMoveThresholdPct,
            morningGreetingEnabled: payload.morningGreetingEnabled,
            lastMorningGreetingDate: payload.lastMorningGreetingDate,
            updatedAtIso: payload.updatedAtIso,
            updatedAt: serverTimestamp(),
          }),
      });
      if (written) {
        tracker.prefSignatures.set(DEFAULT_NOTIFICATION_PREF_ID, sig);
      }
    } catch (error) {
      if (isOfflineOrUnavailableError(error)) return;
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  });
}

