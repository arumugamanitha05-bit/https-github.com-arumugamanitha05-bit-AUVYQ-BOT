import {
  AutoFuturesCandidate,
  AutoSpotCandidate,
  BookTickerQuote,
  BotModel,
  BotStatus,
  CryptoTicker,
  DailyLossProtection,
  ExchangeKeyConfig,
  Mode,
  Order,
  OrderBookSnapshot,
  RealMarketAnalysisResult,
  UserProfile,
  WalletAccount,
} from '../types/trading';
import {
  checkSpotOnlyExecutionEligibility,
  DEFAULT_MAX_OPEN_POSITIONS,
  evaluateBotMarketTick,
  generateInitialGridOrders,
  getAvailableAssetQty,
  getTradingDateKey,
  normalizeDailyLossProtection,
  reconcileDailyLossCircuitBreaker,
  reconstructSpotHoldingsFromOrders,
  recordLossOnProtection,
  recordWinOnProtection,
  resolveBotLossPauseDateKey,
} from './botExecutionEngine';
import {
  checkFuturesPaperEligibility,
  DEFAULT_FUTURES_PAPER_BALANCE,
  enforceFuturesConfigSafety,
  evaluateFuturesPaperBotTick,
  reconcileFuturesPaperPortfolio,
} from './futuresPaperEngine';
import {
  bootstrapWalletAccount,
  reconcileMissingSpotBuyFillEntries,
  reconcileSpotWalletWithOpenBots,
  reserveBuyOrderCash,
  reserveSellOrderAsset,
  roundDec,
} from './walletAccountingEngine';
import {
  assessMarketPanicState,
  buildPanicGuardedBotForTick,
  isPanicPausedBot,
  normalizeEmotionalFilterConfig,
  shouldAutoResumePanicPausedBot,
} from './emotionalFilterService';
import {
  hasRealExchangeCredentials,
  resolveRealExchangeFuturesMargin,
} from './exchangeExecutionService';
import {
  formatBotStoppedTelegramMessage,
  formatTradeTelegramMessage,
} from './telegramService';
import {
  canLaunchAutoFuturesPilot,
  selectAutoFuturesDeploymentBatch,
} from './futuresAutoScanner';
import {
  selectAutoSpotDeploymentBatch,
} from './spotAutoScanner';
import {
  evaluateScannerSingleBotTick,
  PendingRealScannerOrder,
  PendingTelegramSignal,
  ScannedCoinCandidate,
  ScannerSingleBotState,
} from './scannerSingleBotEngine';

export interface ServerRunnerTelegramEvent {
  eventType: 'TRADE' | 'STOP_LOSS' | 'BOT_STOPPED';
  subject: string;
  htmlMessage: string;
  dedupeKey: string;
}

export interface ServerRunnerEventLog {
  id: string;
  timestamp: string;
  summary: string;
}

export interface ServerRunnerUserSession {
  uid: string;
  enabled: boolean;
  forceAlwaysServer: boolean;
  autoTradeEnabled: boolean;
  clientVisible: boolean;
  lastClientHeartbeatAt: number;
  lastClientSyncAt: number;
  activeMode?: Mode;
  bots: BotModel[];
  orders: Order[];
  profile: UserProfile;
  exchangeKeys: ExchangeKeyConfig[];
  scannerBot?: ScannerSingleBotState | null;
  scannerBotRevision?: number;
  serverRevision: number;
  serverTickCount: number;
  serverTradesExecuted: number;
  lastExecutedAt?: string;
  recentServerEvents: ServerRunnerEventLog[];
  deletedBotIds?: string[];
  deletedOrderIds?: string[];
  historyClearedAtMap?: Partial<Record<'ALL' | Mode, number>>;
  tvFuturesPositions?: Record<
    string,
    {
      symbol: string;
      side: 'LONG' | 'SHORT';
      quantity: number;
      entryPrice: number;
      marginUsed: number;
      leverage: number;
      openedAt: string;
    }
  >;
}

export interface PendingServerRealDispatch {
  bot: BotModel;
  botMode: Mode;
  marketType: 'SPOT' | 'FUTURES';
  exchangeKey: ExchangeKeyConfig;
  updatedBot: BotModel;
  executedOrders: Order[];
  canceledOrders: Order[];
  updatedWallet?: WalletAccount;
  preWalletUpdatedAt?: string;
  updatedFuturesMargin?: number;
  pnlChange: number;
  occurredLoss: boolean;
}

export const CLIENT_TAKEOVER_STALE_MS = 15_000;

export function isValidRunnerUid(uid: unknown): uid is string {
  return typeof uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(uid);
}

export function getBalanceForMode(prof: UserProfile, targetMode: Mode): number {
  if (targetMode === 'LIVE') return prof.liveBalance ?? 0;
  if (targetMode === 'DEMO') return prof.demoBalance ?? 0;
  return prof.paperBalance;
}

export function ensureModeWallet(
  prof: UserProfile,
  targetMode: Mode,
  currentBots: BotModel[] = [],
  currentOrders: Order[] = []
): WalletAccount {
  const currentBal = getBalanceForMode(prof, targetMode);
  const initialDeposit =
    targetMode === 'PAPER'
      ? (prof.initialPaperBalance ?? currentBal)
      : currentBal;
  const explicitHoldings = prof.spotHoldings?.[targetMode];
  const holdings =
    explicitHoldings !== undefined
      ? explicitHoldings
      : reconstructSpotHoldingsFromOrders(currentOrders, currentBots, targetMode);

  const bootstrapped = bootstrapWalletAccount({
    existingWallet: prof.wallets?.[targetMode],
    mode: targetMode,
    currentBalance: currentBal,
    initialDeposit,
    existingHoldings: holdings,
  });
  const withHoldings = reconcileSpotWalletWithOpenBots(bootstrapped, currentBots);
  return targetMode === 'PAPER'
    ? reconcileMissingSpotBuyFillEntries(withHoldings, currentBots, currentOrders)
    : withHoldings;
}

export function sanitizeUntouchedDemoLiveDummyBalances(params: {
  profile: UserProfile;
  bots?: BotModel[];
  orders?: Order[];
  exchangeKeys?: ExchangeKeyConfig[];
}): {
  profile: UserProfile;
  changed: boolean;
} {
  const { profile, bots = [], orders = [], exchangeKeys = [] } = params;
  const keys = Array.isArray(exchangeKeys) ? exchangeKeys : [];
  const botList = Array.isArray(bots) ? bots : [];
  const orderList = Array.isArray(orders) ? orders : [];

  const hasRealDemoKey = keys.some((k) => hasRealExchangeCredentials(k) && Boolean(k.isTestnet));
  const hasRealLiveKey = keys.some((k) => hasRealExchangeCredentials(k) && !Boolean(k.isTestnet));
  const hasDemoActivity =
    botList.some((b) => b.mode === 'DEMO') || orderList.some((o) => o.mode === 'DEMO');
  const hasLiveActivity =
    botList.some((b) => b.mode === 'LIVE') || orderList.some((o) => o.mode === 'LIVE');

  let changed = false;
  const nextProfile: UserProfile = { ...(profile || ({} as UserProfile)) };
  const nextWallets = nextProfile.wallets ? { ...nextProfile.wallets } : undefined;
  const nextHoldings = nextProfile.spotHoldings ? { ...nextProfile.spotHoldings } : undefined;

  if (!hasRealDemoKey && !hasDemoActivity) {
    if (nextProfile.demoBalance === 32450.2 || nextProfile.demoBalance === 50000) {
      nextProfile.demoBalance = 0;
      changed = true;
    }
    if (nextWallets && nextWallets.DEMO) {
      delete nextWallets.DEMO;
      changed = true;
    }
    if (nextHoldings && nextHoldings.DEMO) {
      delete nextHoldings.DEMO;
      changed = true;
    }
  }

  if (!hasRealLiveKey && !hasLiveActivity) {
    if (nextProfile.liveBalance === 12500 || nextProfile.liveBalance === 50000) {
      nextProfile.liveBalance = 0;
      changed = true;
    }
    if (nextWallets && nextWallets.LIVE) {
      delete nextWallets.LIVE;
      changed = true;
    }
    if (nextHoldings && nextHoldings.LIVE) {
      delete nextHoldings.LIVE;
      changed = true;
    }
  }

  if (!changed) {
    return { profile, changed: false };
  }

  if (nextWallets) nextProfile.wallets = nextWallets;
  if (nextHoldings) nextProfile.spotHoldings = nextHoldings;
  return { profile: nextProfile, changed: true };
}

export function prunePhantomCircuitBreakerAutoSpawns(params: {
  bots: BotModel[];
  protection?: DailyLossProtection;
  deletedBotIds?: string[];
}): {
  bots: BotModel[];
  deletedBotIds: string[];
  prunedCount: number;
} {
  const bots = Array.isArray(params.bots) ? params.bots : [];
  if (bots.length === 0) {
    return {
      bots,
      deletedBotIds: Array.isArray(params.deletedBotIds) ? params.deletedBotIds : [],
      prunedCount: 0,
    };
  }

  const rawTrippedAt = String(params.protection?.trippedAt || '').trim();
  const hasIsoTrippedAt =
    Boolean(params.protection?.isCircuitBreakerTripped) &&
    /(?:Z|[+-]\d{2}:?\d{2})$/i.test(rawTrippedAt);
  const trippedMs = hasIsoTrippedAt ? Date.parse(rawTrippedAt) : Number.NaN;

  const isZeroTradeCbServerAutoBot = (b: BotModel): boolean =>
    Boolean(b?.id) &&
    (b.id.startsWith('bot_auto_srv_') || b.id.startsWith('bot_autofut_srv_')) &&
    b.status === 'PAUSED' &&
    b.pausedBy === 'CIRCUIT_BREAKER' &&
    (b.tradesExecuted || 0) === 0 &&
    (b.winCount || 0) === 0 &&
    (b.lossCount || 0) === 0 &&
    !b.openPosition &&
    !b.futuresPosition &&
    !(b.activeGridOrders || []).some((o) => o.status === 'OPEN');

  // Seed seenKeys with any non-phantom bots first so legitimate bots are always kept
  const seenKeys = new Set<string>();
  for (const b of bots) {
    if (!b?.id || isZeroTradeCbServerAutoBot(b)) continue;
    const mode = b.mode || 'PAPER';
    const strat = b.strategy === 'FUTURES_GRID' ? 'FUT' : 'SPOT';
    seenKeys.add(`${mode}|${strat}|${String(b.pair || '').toUpperCase()}`);
  }

  const nextBots: BotModel[] = [];
  const prunedIds: string[] = [];

  for (const b of bots) {
    if (!b?.id) continue;
    if (!isZeroTradeCbServerAutoBot(b)) {
      nextBots.push(b);
      continue;
    }

    const createdMs = Date.parse(b.createdTime || '');
    const spawnedAfterTrip =
      Number.isFinite(trippedMs) && Number.isFinite(createdMs) && createdMs > trippedMs;

    const mode = b.mode || 'PAPER';
    const strat = b.strategy === 'FUTURES_GRID' ? 'FUT' : 'SPOT';
    const pairKey = `${mode}|${strat}|${String(b.pair || '').toUpperCase()}`;

    if (spawnedAfterTrip || seenKeys.has(pairKey)) {
      prunedIds.push(b.id);
      continue;
    }
    seenKeys.add(pairKey);
    nextBots.push(b);
  }

  if (prunedIds.length === 0) {
    return {
      bots,
      deletedBotIds: Array.isArray(params.deletedBotIds) ? params.deletedBotIds : [],
      prunedCount: 0,
    };
  }

  const deletedSet = new Set<string>(params.deletedBotIds || []);
  for (const id of prunedIds) deletedSet.add(id);

  return {
    bots: nextBots,
    deletedBotIds: Array.from(deletedSet).slice(-500),
    prunedCount: prunedIds.length,
  };
}

export function reconcileRunnerSessionState(session: ServerRunnerUserSession): {
  session: ServerRunnerUserSession;
  changed: boolean;
} {
  const phantomPruned = prunePhantomCircuitBreakerAutoSpawns({
    bots: session.bots || [],
    protection: session.profile?.dailyLossProtection,
    deletedBotIds: session.deletedBotIds,
  });

  const futRec = reconcileFuturesPaperPortfolio({
    bots: phantomPruned.bots,
    orders: session.orders || [],
    profile: session.profile || {},
  });

  const dummyClean = sanitizeUntouchedDemoLiveDummyBalances({
    profile: session.profile || ({} as UserProfile),
    bots: futRec.bots,
    orders: futRec.orders,
    exchangeKeys: session.exchangeKeys || [],
  });

  const baseProfile: UserProfile = {
    ...dummyClean.profile,
    futuresPaperBalance: futRec.futuresPaperBalance,
    futuresPaperInitialBalance: futRec.futuresPaperInitialBalance,
  };
  const prevWallet = baseProfile.wallets?.PAPER;
  const reconciledPaperWallet = ensureModeWallet(
    baseProfile,
    'PAPER',
    futRec.bots,
    futRec.orders
  );
  const spotWalletChanged =
    !prevWallet ||
    Math.abs((prevWallet.availableUsdt ?? 0) - (reconciledPaperWallet.availableUsdt ?? 0)) > 0.009 ||
    Math.abs((prevWallet.reservedUsdt ?? 0) - (reconciledPaperWallet.reservedUsdt ?? 0)) > 0.009 ||
    (reconciledPaperWallet.ledger?.length || 0) !== (prevWallet.ledger?.length || 0) ||
    JSON.stringify(prevWallet.holdings || {}) !== JSON.stringify(reconciledPaperWallet.holdings || {});

  const syncedPaperBal = roundDec(reconciledPaperWallet.availableUsdt, 2);
  const paperBalChanged = Math.abs((baseProfile.paperBalance ?? 0) - syncedPaperBal) > 0.009;
  const futInitialMissing = typeof session.profile?.futuresPaperInitialBalance !== 'number';
  const changed =
    phantomPruned.prunedCount > 0 ||
    futRec.changed ||
    dummyClean.changed ||
    spotWalletChanged ||
    paperBalChanged ||
    futInitialMissing;

  if (!changed) {
    return { session, changed: false };
  }

  return {
    session: {
      ...session,
      bots: futRec.bots,
      orders: futRec.orders,
      ...(phantomPruned.prunedCount > 0 ? { deletedBotIds: phantomPruned.deletedBotIds } : {}),
      profile: {
        ...baseProfile,
        paperBalance: syncedPaperBal,
        wallets: {
          ...(baseProfile.wallets || {}),
          PAPER: reconciledPaperWallet,
        },
        spotHoldings: {
          ...(baseProfile.spotHoldings || {}),
          PAPER: reconciledPaperWallet.holdings,
        },
      },
    },
    changed: true,
  };
}

export function findRunnerExchangeKey(
  keys: ExchangeKeyConfig[],
  targetMode: Mode,
  marketType: 'SPOT' | 'FUTURES'
): ExchangeKeyConfig | null {
  if (targetMode === 'PAPER') return null;
  const wantTestnet = targetMode === 'DEMO';
  const candidates = (keys || []).filter(
    (k) => hasRealExchangeCredentials(k) && Boolean(k.isTestnet) === wantTestnet
  );
  if (candidates.length === 0) return null;
  const capable = candidates.find((k) =>
    marketType === 'FUTURES'
      ? k.canTradeFutures === true || k.marketType === 'FUTURES'
      : k.canTradeSpot === true || k.marketType === 'SPOT'
  );
  return capable || null;
}

export function isServerTakeoverActive(
  session: ServerRunnerUserSession,
  nowMs: number = Date.now()
): boolean {
  if (!session.enabled) return false;
  if (session.forceAlwaysServer) return true;
  if (!session.clientVisible) return true;
  return nowMs - session.lastClientHeartbeatAt >= CLIENT_TAKEOVER_STALE_MS;
}

export function hasPendingNewDayLossRenewal(
  session: ServerRunnerUserSession,
  nowMs: number = Date.now()
): boolean {
  if (!session.enabled || !session.autoTradeEnabled) return false;
  if (session.profile?.panicKillSwitchActive) return false;
  const timeZone = session.profile?.timezone;
  const todayKey = getTradingDateKey(new Date(nowMs), timeZone);
  const prot = session.profile?.dailyLossProtection;

  if (
    prot &&
    prot.lastLossDate &&
    prot.lastLossDate < todayKey &&
    (prot.isCircuitBreakerTripped ||
      (prot.currentDayLosses || 0) > 0 ||
      (prot.consecutiveLosses || 0) > 0)
  ) {
    return true;
  }

  return (session.bots || []).some((b) => {
    if (!b || b.status !== 'PAUSED') return false;
    if (b.pausedBy === 'USER' || b.pausedBy === 'PANIC' || b.pausedBy === 'TRADE_COMPLETE') {
      return false;
    }
    const reason = String(b.pauseReason || '');
    const isLossPauseSource =
      b.pausedBy === 'CIRCUIT_BREAKER' ||
      b.pausedBy === 'BOT_LOSS_LIMIT' ||
      /Daily limit reached|consecutive losing|Bot daily loss limit|3-loss|safety pause|Daily portfolio loss/i.test(
        reason
      );
    if (!isLossPauseSource) return false;
    const pausedDateKey = resolveBotLossPauseDateKey(b, timeZone);
    return Boolean(pausedDateKey && pausedDateKey < todayKey);
  });
}

export function shouldServerEvaluateUser(
  session: ServerRunnerUserSession,
  nowMs: number = Date.now()
): boolean {
  if (!session.enabled || !session.autoTradeEnabled) return false;
  if (session.profile?.panicKillSwitchActive) return false;
  const hasRunningOrPanicPausedBot = (session.bots || []).some(
    (b) => b && (b.status === 'RUNNING' || isPanicPausedBot(b))
  );
  if (!hasRunningOrPanicPausedBot && !hasPendingNewDayLossRenewal(session, nowMs)) {
    return false;
  }
  return isServerTakeoverActive(session, nowMs);
}

export function shouldServerRunAutoPilot(
  session: ServerRunnerUserSession,
  nowMs: number = Date.now()
): boolean {
  if (!session.enabled || !session.autoTradeEnabled) return false;
  if (session.profile?.panicKillSwitchActive) return false;
  const hasPilot =
    Boolean(session.profile?.autoFuturesPilot?.enabled) ||
    Boolean(session.profile?.autoSpotPilot?.enabled);
  if (!hasPilot) return false;
  return isServerTakeoverActive(session, nowMs);
}

export function shouldServerEvaluateScanner(
  session: ServerRunnerUserSession,
  nowMs: number = Date.now()
): boolean {
  if (!session.enabled) return false;
  if (session.scannerBot?.status !== 'RUNNING') return false;
  return isServerTakeoverActive(session, nowMs);
}

function lookupByPair<T>(map: Map<string, T> | undefined, pair: string): T | null {
  if (!map || map.size === 0 || !pair) return null;
  const direct = map.get(pair);
  if (direct !== undefined) return direct;
  const normalizedTarget = pair.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  for (const [k, v] of map.entries()) {
    if (k.replace(/[^A-Za-z0-9]/g, '').toUpperCase() === normalizedTarget) {
      return v;
    }
  }
  return null;
}

export function evaluateServerUserTick(params: {
  session: ServerRunnerUserSession;
  tickers: CryptoTicker[];
  chartAnalysisByKey?: Map<string, RealMarketAnalysisResult>;
  orderBooksBySymbol?: Map<string, OrderBookSnapshot>;
  bookTickersBySymbol?: Map<string, BookTickerQuote>;
  fundingRateBySymbol?: Map<string, number>;
  requireOrderBook?: boolean;
  pendingBotIds?: Set<string>;
  nowMs?: number;
}): {
  updatedSession: ServerRunnerUserSession;
  changed: boolean;
  telegramAlerts: ServerRunnerTelegramEvent[];
  pendingRealDispatches: PendingServerRealDispatch[];
} {
  const {
    session,
    tickers,
    chartAnalysisByKey = new Map<string, RealMarketAnalysisResult>(),
    orderBooksBySymbol,
    bookTickersBySymbol,
    fundingRateBySymbol,
    requireOrderBook,
    pendingBotIds = new Set<string>(),
    nowMs = Date.now(),
  } = params;

  if (!shouldServerEvaluateUser(session, nowMs)) {
    return {
      updatedSession: session,
      changed: false,
      telegramAlerts: [],
      pendingRealDispatches: [],
    };
  }

  const prePortfolioRec = reconcileRunnerSessionState(session);
  const workingSessionBase = prePortfolioRec.session;
  const currentProfile = workingSessionBase.profile;
  const currentBots = workingSessionBase.bots || [];
  const currentOrders = workingSessionBase.orders || [];
  const exchangeKeys = workingSessionBase.exchangeKeys || [];
  const userTimeZone = currentProfile.timezone;
  const preReconcile = reconcileDailyLossCircuitBreaker({
    bots: currentBots,
    protection: currentProfile.dailyLossProtection,
    orders: currentOrders,
    now: new Date(nowMs),
    timeZone: userTimeZone,
    profile: currentProfile,
  });
  const normalizedProtection = preReconcile.protection;
  const workingBots = preReconcile.bots;
  const preChanged = prePortfolioRec.changed || preReconcile.botsChanged || preReconcile.protectionChanged;
  const protectionDayChanged =
    preReconcile.protectionChanged ||
    normalizedProtection.lastLossDate !== currentProfile.dailyLossProtection?.lastLossDate;

  const serverEventsToAdd: ServerRunnerEventLog[] = [];
  const telegramAlerts: ServerRunnerTelegramEvent[] = [];

  if ((preReconcile.resumedCount || 0) > 0) {
    serverEventsToAdd.push({
      id: `srv_newday_${nowMs}`,
      timestamp: new Date(nowMs).toISOString(),
      summary: `☀️ [NEW DAY AUTO-RESUME] Cleared yesterday's loss pause & resumed ${preReconcile.resumedCount} bot(s)`,
    });
  }

  if (preReconcile.trippedNow || preReconcile.pausedCount > 0) {
    const preReason =
      preReconcile.tripReason ||
      normalizedProtection.trippedReason ||
      `Daily loss limit reached (${normalizedProtection.currentDayLosses}/${normalizedProtection.maxLossesPerDay})`;
    serverEventsToAdd.push({
      id: `srv_cb_pre_${nowMs}`,
      timestamp: new Date(nowMs).toISOString(),
      summary: `🛑 [SERVER CIRCUIT BREAKER] Paused ${preReconcile.pausedCount} bot(s): ${preReason}`,
    });
    telegramAlerts.push({
      eventType: 'BOT_STOPPED',
      subject: `Circuit Breaker (${preReconcile.pausedModes.join('/') || 'ALL'})`,
      htmlMessage: formatBotStoppedTelegramMessage({
        trigger: 'CIRCUIT_BREAKER',
        mode: preReconcile.pausedModes[0] || 'PAPER',
        pausedCount: preReconcile.pausedCount,
        reason: preReason,
        language: currentProfile.language || 'en',
      }),
      dedupeKey: `srv_cb_pre:${normalizedProtection.lastLossDate}:${normalizedProtection.currentDayLosses}:${preReconcile.pausedCount}`,
    });
  }

  if (tickers.length === 0) {
    if (!preChanged) {
      return {
        updatedSession: session,
        changed: false,
        telegramAlerts: [],
        pendingRealDispatches: [],
      };
    }
    return {
      updatedSession: {
        ...workingSessionBase,
        bots: workingBots,
        profile: {
          ...currentProfile,
          dailyLossProtection: normalizedProtection,
        },
        serverRevision: session.serverRevision + 1,
        serverTickCount: session.serverTickCount + 1,
        recentServerEvents: [...serverEventsToAdd, ...session.recentServerEvents].slice(0, 20),
      },
      changed: true,
      telegramAlerts,
      pendingRealDispatches: [],
    };
  }

  const runningModes = new Set<Mode>();
  for (const b of workingBots) {
    if (b && (b.status === 'RUNNING' || isPanicPausedBot(b))) {
      runningModes.add((b.mode || 'PAPER') as Mode);
    }
  }

  if (runningModes.size === 0) {
    if (!preChanged) {
      return {
        updatedSession: session,
        changed: false,
        telegramAlerts: [],
        pendingRealDispatches: [],
      };
    }
    return {
      updatedSession: {
        ...session,
        bots: workingBots,
        profile: {
          ...currentProfile,
          dailyLossProtection: normalizedProtection,
        },
        serverRevision: session.serverRevision + 1,
        serverTickCount: session.serverTickCount + 1,
        recentServerEvents: [...serverEventsToAdd, ...session.recentServerEvents].slice(0, 20),
      },
      changed: true,
      telegramAlerts,
      pendingRealDispatches: [],
    };
  }

  const walletsByMode: Partial<Record<Mode, WalletAccount>> = {};
  const holdingsByMode: Partial<Record<Mode, Record<string, any>>> = {};
  for (const activeM of runningModes) {
    const w = ensureModeWallet(currentProfile, activeM, workingBots, currentOrders);
    walletsByMode[activeM] = w;
    holdingsByMode[activeM] = w.holdings;
  }

  const allOpenPositions = workingBots
    .map((b) => b.openPosition)
    .filter((p): p is NonNullable<typeof p> => Boolean(p && p.quantity > 0));

  const isModeBlocked = (targetMode: Mode, protection: DailyLossProtection): boolean => {
    const modeMatches = !protection.trippedMode || protection.trippedMode === targetMode;
    if (protection.isCircuitBreakerTripped && modeMatches) return true;
    if (protection.enabled) {
      const maxLimit = Math.max(1, protection.maxLossesPerDay || 3);
      if ((protection.currentDayLosses || 0) >= maxLimit) return true;
    }
    const maxConsec = Math.max(1, protection.consecutiveLossLimit || 3);
    if (protection.autoPauseBots !== false && (protection.consecutiveLosses || 0) >= maxConsec) {
      return true;
    }
    return false;
  };

  const maxDailyLimit = Math.max(1, normalizedProtection.maxLossesPerDay || 3);
  const maxConsecLimit = Math.max(1, normalizedProtection.consecutiveLossLimit || 3);
  let projectedDayLosses = normalizedProtection.currentDayLosses || 0;
  let projectedConsecLosses = normalizedProtection.consecutiveLosses || 0;
  let trippedAllThisCycle = false;
  const trippedModesThisCycle = new Set<Mode>();

  let hasChanges = preChanged;
  let walletUpdated = false;
  let futuresMarginUpdated = false;
  let workingFuturesMargin = currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE;
  const protectionEvents: Array<{ type: 'WIN' | 'LOSS'; mode: Mode }> = [];
  const historyOrdersToAdd: Order[] = [];
  const pendingRealDispatches: PendingServerRealDispatch[] = [];

  const emotionalFilterConfig = normalizeEmotionalFilterConfig(currentProfile.emotionalFilter);
  const panicAssessment = assessMarketPanicState({
    tickers,
    news: [],
    currentDayLosses: normalizedProtection.currentDayLosses,
    maxLossesPerDay: maxDailyLimit,
    config: emotionalFilterConfig,
    language: currentProfile.language || 'en',
  });

  const updatedBots = workingBots.map((rawBot) => {
    if (!rawBot) return rawBot;
    const botMode: Mode = rawBot.mode || 'PAPER';
    const modeBlocked =
      trippedAllThisCycle ||
      trippedModesThisCycle.has(botMode) ||
      isModeBlocked(botMode, normalizedProtection);

    let bot = rawBot;
    if (shouldAutoResumePanicPausedBot(rawBot, panicAssessment, modeBlocked)) {
      hasChanges = true;
      const resumeTs = new Date(nowMs).toISOString();
      bot = {
        ...rawBot,
        status: 'RUNNING' as BotStatus,
        pausedBy: undefined,
        pausedMode: undefined,
        pauseReason: undefined,
        lastActivityAt: resumeTs,
        logs: [
          {
            id: `l_srv_panclr_${nowMs}_${rawBot.id}`,
            timestamp: resumeTs,
            level: 'INFO' as const,
            message: '☀️ [PANIC CLEARED] Market returned to CALM — bot auto-resumed for trading.',
          },
          ...(rawBot.logs || []),
        ].slice(0, 50),
      };
    }

    if (bot.status !== 'RUNNING') return bot;
    const isRealExchange = botMode === 'DEMO' || botMode === 'LIVE';

    if (isRealExchange && pendingBotIds.has(bot.id)) {
      return bot;
    }

    if (modeBlocked) {
      return bot;
    }

    const matchingTicker = tickers.find((t) => t.symbol === bot.pair);
    if (!matchingTicker) return bot;

    const freshChartAnalysis =
      bot.strategy === 'FUTURES_GRID'
        ? (chartAnalysisByKey.get(`${bot.pair}:FUTURES`) ?? chartAnalysisByKey.get(bot.pair) ?? null)
        : (chartAnalysisByKey.get(bot.pair) ?? null);

    if (panicAssessment.shouldPauseFutures && bot.strategy === 'FUTURES_GRID' && !bot.futuresPosition) {
      hasChanges = true;
      const panicTs = new Date(nowMs).toISOString();
      serverEventsToAdd.push({
        id: `srv_evt_${nowMs}_${bot.id}`,
        timestamp: panicTs,
        summary: `Paused ${bot.name} (${bot.pair}) via Panic Guard`,
      });
      telegramAlerts.push({
        eventType: 'BOT_STOPPED',
        subject: `${bot.name} (${bot.pair})`,
        htmlMessage: formatBotStoppedTelegramMessage({
          trigger: 'PANIC_GUARD',
          mode: botMode,
          botName: bot.name,
          pair: bot.pair,
          reason: panicAssessment.headline,
          language: currentProfile.language || 'en',
        }),
        dedupeKey: `srv_panic_fut:${bot.id}:${Math.floor(nowMs / (15 * 60_000))}`,
      });
      return {
        ...bot,
        status: 'PAUSED' as BotStatus,
        pausedBy: 'CIRCUIT_BREAKER' as const,
        pausedMode: botMode,
        pauseReason: panicAssessment.headline,
        lastActivityAt: panicTs,
        logs: [
          {
            id: `l_srv_emo_${nowMs}_${bot.id}`,
            timestamp: panicTs,
            level: 'WARN' as const,
            message: `☁️🧠 [SERVER PANIC GUARD] Auto-paused Futures bot during ${panicAssessment.level} (${panicAssessment.panicScore}/100).`,
          },
          ...(bot.logs || []),
        ].slice(0, 50),
      };
    }

    const { tickBot: guardedBot, originalStopLoss } = buildPanicGuardedBotForTick(
      bot,
      panicAssessment
    );

    if (guardedBot.strategy === 'FUTURES_GRID') {
      const futKey = isRealExchange
        ? findRunnerExchangeKey(exchangeKeys, botMode, 'FUTURES')
        : null;
      if (isRealExchange && !futKey) {
        const warnMsg = `🔒 [${botMode} FUTURES] Connect a ${botMode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} Futures API Key & Secret in Settings to execute orders.`;
        if (bot.logs?.[0]?.message !== warnMsg) {
          hasChanges = true;
          const noKeyTs = new Date(nowMs).toISOString();
          return {
            ...bot,
            lastActivityAt: noKeyTs,
            logs: [
              {
                id: `l_srv_nokey_fut_${nowMs}_${bot.id}`,
                timestamp: noKeyTs,
                level: 'WARN' as const,
                message: warnMsg,
              },
              ...(bot.logs || []),
            ].slice(0, 50),
          };
        }
        return bot;
      }

      const futEligibility = checkFuturesPaperEligibility(guardedBot, {
        allowRealExchangeMode: isRealExchange,
      });
      if (!futEligibility.allowed) return bot;

      const futAvailMargin = isRealExchange
        ? resolveRealExchangeFuturesMargin(
            futKey,
            walletsByMode[botMode]?.availableUsdt ?? getBalanceForMode(currentProfile, botMode)
          )
        : workingFuturesMargin;

      const liveFundingPct = lookupByPair(fundingRateBySymbol, guardedBot.pair);

      const futRes = evaluateFuturesPaperBotTick(guardedBot, matchingTicker, {
        availableFuturesMargin: futAvailMargin,
        chartAnalysis: freshChartAnalysis,
        fundingRatePct: liveFundingPct ?? undefined,
        blockNewEntries: panicAssessment.shouldBlockNewEntries,
        panicBlockReason: panicAssessment.headline,
        allowRealExchangeMode: isRealExchange,
        existingOrders: [...currentOrders, ...historyOrdersToAdd],
        executionVenueTag: futKey
          ? `${futKey.exchangeId.toUpperCase()}_FUTURES_${futKey.isTestnet ? 'TESTNET' : 'MAINNET'}`
          : undefined,
        now: new Date(nowMs),
      });

      const normalizedFutBot: BotModel = {
        ...futRes.updatedBot,
        config: {
          ...futRes.updatedBot.config,
          stopLossPercent: originalStopLoss,
        },
      };

      if (isRealExchange && futRes.executedOrders.length > 0 && futKey) {
        pendingRealDispatches.push({
          bot,
          botMode,
          marketType: 'FUTURES',
          exchangeKey: futKey,
          updatedBot: normalizedFutBot,
          executedOrders: futRes.executedOrders,
          canceledOrders: [],
          updatedFuturesMargin: futRes.updatedFuturesMargin,
          pnlChange: futRes.pnlChange,
          occurredLoss: futRes.occurredLoss,
        });
        return bot;
      }

      if (!isRealExchange && futRes.updatedFuturesMargin !== workingFuturesMargin) {
        workingFuturesMargin = futRes.updatedFuturesMargin;
        futuresMarginUpdated = true;
      }

      if (
        futRes.executedOrders.length > 0 ||
        futRes.pnlChange !== 0 ||
        futRes.updatedBot.status !== bot.status ||
        futRes.updatedBot.futuresPosition?.id !== bot.futuresPosition?.id ||
        futRes.updatedBot.futuresPosition?.quantity !== bot.futuresPosition?.quantity ||
        futRes.updatedBot.futuresPosition?.stopLossPrice !== bot.futuresPosition?.stopLossPrice ||
        futRes.updatedBot.futuresPosition?.tp1Hit !== bot.futuresPosition?.tp1Hit ||
        futRes.updatedBot.futuresPosition?.tp2Hit !== bot.futuresPosition?.tp2Hit ||
        futRes.updatedBot.futuresPosition?.bestPrice !== bot.futuresPosition?.bestPrice ||
        futRes.updatedBot.futuresPosition?.accumulatedFundingPnl !==
          bot.futuresPosition?.accumulatedFundingPnl ||
        futRes.updatedBot.highWatermarkPrice !== bot.highWatermarkPrice ||
        futRes.updatedBot.activeTrailingStopPrice !== bot.activeTrailingStopPrice ||
        futRes.updatedBot.lastProcessedTickSignature !== bot.lastProcessedTickSignature ||
        futRes.updatedBot.logs?.[0]?.id !== bot.logs?.[0]?.id
      ) {
        hasChanges = true;
        if (futRes.occurredLoss) {
          projectedDayLosses += 1;
          projectedConsecLosses += 1;
          protectionEvents.push({ type: 'LOSS', mode: botMode });
          if (
            (normalizedProtection.enabled && projectedDayLosses >= maxDailyLimit) ||
            (normalizedProtection.autoPauseBots !== false && projectedConsecLosses >= maxConsecLimit)
          ) {
            trippedAllThisCycle = true;
            trippedModesThisCycle.add(botMode);
          }
        } else if (futRes.pnlChange > 0) {
          projectedConsecLosses = 0;
          protectionEvents.push({ type: 'WIN', mode: botMode });
        }

        if (futRes.executedOrders.length > 0) {
          historyOrdersToAdd.push(...futRes.executedOrders);
          for (const execOrd of futRes.executedOrders) {
            const isRisk =
              execOrd.type === 'STOP_LOSS' ||
              (execOrd.reason || '').toUpperCase().includes('LIQUIDATION');
            serverEventsToAdd.push({
              id: `srv_evt_${execOrd.id}`,
              timestamp: execOrd.timestamp || new Date(nowMs).toISOString(),
              summary: `[${botMode} FUTURES] ${bot.name}: ${execOrd.side} ${execOrd.symbol} @ $${execOrd.price}`,
            });
            telegramAlerts.push({
              eventType: isRisk ? 'STOP_LOSS' : 'TRADE',
              subject: `${execOrd.symbol} ${execOrd.side} · ${bot.name}`,
              htmlMessage: formatTradeTelegramMessage({
                order: execOrd,
                bot: normalizedFutBot,
                mode: botMode,
                language: currentProfile.language || 'en',
              }),
              dedupeKey: `order:${execOrd.id}`,
            });
          }
        }

        if (bot.status === 'RUNNING' && futRes.updatedBot.status === 'PAUSED') {
          telegramAlerts.push({
            eventType: 'BOT_STOPPED',
            subject: `${bot.name} (${bot.pair})`,
            htmlMessage: formatBotStoppedTelegramMessage({
              trigger:
                futRes.updatedBot.pausedBy === 'TRADE_COMPLETE'
                  ? 'TRADE_COMPLETE'
                  : futRes.updatedBot.pausedBy === 'BOT_LOSS_LIMIT'
                  ? 'BOT_LOSS_LIMIT'
                  : 'LIQUIDATION',
              mode: botMode,
              botName: bot.name,
              pair: bot.pair,
              reason: futRes.updatedBot.pauseReason || 'Auto-paused by Server Auto-Runner',
              language: currentProfile.language || 'en',
            }),
            dedupeKey: `bot_stop:${bot.id}:${futRes.updatedBot.pauseReason || 'paused'}`,
          });
        }
        return normalizedFutBot;
      }
      return bot;
    }

    // Spot bot route
    const spotKey = isRealExchange
      ? findRunnerExchangeKey(exchangeKeys, botMode, 'SPOT')
      : null;
    if (isRealExchange && !spotKey) {
      const warnMsg = `🔒 [${botMode} SPOT] Connect a ${botMode === 'DEMO' ? 'Demo/Testnet' : 'Live Mainnet'} Spot API Key & Secret in Settings to execute orders.`;
      if (bot.logs?.[0]?.message !== warnMsg) {
        hasChanges = true;
        const noKeySpotTs = new Date(nowMs).toISOString();
        return {
          ...bot,
          lastActivityAt: noKeySpotTs,
          logs: [
            {
              id: `l_srv_nokey_spot_${nowMs}_${bot.id}`,
              timestamp: noKeySpotTs,
              level: 'WARN' as const,
              message: warnMsg,
            },
            ...(bot.logs || []),
          ].slice(0, 50),
        };
      }
      return bot;
    }

    const spotScope = checkSpotOnlyExecutionEligibility(guardedBot);
    if (!spotScope.allowed) return bot;

    const prevWallet =
      walletsByMode[botMode] ??
      ensureModeWallet(currentProfile, botMode, workingBots, currentOrders);

    const liveSpotOrderBook = lookupByPair(orderBooksBySymbol, guardedBot.pair);
    const liveSpotBookTicker = lookupByPair(bookTickersBySymbol, guardedBot.pair);
    const shouldRequireOrderBook =
      requireOrderBook !== undefined ? requireOrderBook : orderBooksBySymbol !== undefined;

    const evalResult = evaluateBotMarketTick(guardedBot, matchingTicker, true, botMode, {
      holdings: holdingsByMode[botMode] ?? prevWallet.holdings,
      wallet: prevWallet,
      openPositions: allOpenPositions,
      existingOrders: [...currentOrders, ...historyOrdersToAdd],
      chartAnalysis: freshChartAnalysis,
      orderBook: shouldRequireOrderBook ? liveSpotOrderBook : (liveSpotOrderBook ?? undefined),
      bookTicker: liveSpotBookTicker ?? undefined,
      requireOrderBook: shouldRequireOrderBook,
      blockNewEntries: panicAssessment.shouldBlockNewEntries,
      panicBlockReason: panicAssessment.headline,
      now: new Date(nowMs),
      timeZone: userTimeZone,
    });

    const normalizedSpotBot: BotModel = {
      ...evalResult.updatedBot,
      config: {
        ...evalResult.updatedBot.config,
        stopLossPercent: originalStopLoss,
      },
    };

    if (isRealExchange && evalResult.executedOrders.length > 0 && spotKey) {
      pendingRealDispatches.push({
        bot,
        botMode,
        marketType: 'SPOT',
        exchangeKey: spotKey,
        updatedBot: normalizedSpotBot,
        executedOrders: evalResult.executedOrders,
        canceledOrders: evalResult.canceledOrders,
        updatedWallet: evalResult.updatedWallet,
        preWalletUpdatedAt: prevWallet.updatedAt,
        pnlChange: evalResult.pnlChange,
        occurredLoss: evalResult.occurredLoss,
      });
      return bot;
    }

    if (evalResult.updatedWallet && evalResult.updatedWallet !== prevWallet) {
      walletsByMode[botMode] = evalResult.updatedWallet;
      holdingsByMode[botMode] = evalResult.updatedWallet.holdings;
      walletUpdated = true;
    } else if (evalResult.executedOrders.length > 0 || evalResult.canceledOrders.length > 0) {
      holdingsByMode[botMode] = evalResult.updatedHoldings;
      walletsByMode[botMode] = {
        ...prevWallet,
        holdings: evalResult.updatedHoldings,
      };
      walletUpdated = true;
    }

    const nextTopLogMsg = evalResult.updatedBot.logs?.[0]?.message || '';
    const prevTopLogMsg = bot.logs?.[0]?.message || '';
    const isDuplicateOrderBookRejectLog =
      evalResult.executedOrders.length === 0 &&
      evalResult.canceledOrders.length === 0 &&
      evalResult.pnlChange === 0 &&
      evalResult.updatedBot.status === bot.status &&
      (nextTopLogMsg.startsWith('⚠️ [ORDER BOOK REJECTED]') ||
        nextTopLogMsg.startsWith('⚠️ [BOOK TICKER REJECTED]')) &&
      nextTopLogMsg === prevTopLogMsg;

    if (isDuplicateOrderBookRejectLog) {
      return bot;
    }

    if (
      evalResult.executedOrders.length > 0 ||
      evalResult.canceledOrders.length > 0 ||
      evalResult.pnlChange !== 0 ||
      evalResult.updatedBot.status !== bot.status ||
      evalResult.updatedBot.openPosition?.id !== bot.openPosition?.id ||
      evalResult.updatedBot.activeOrdersCount !== bot.activeOrdersCount ||
      evalResult.updatedBot.activeTrailingStopPrice !== bot.activeTrailingStopPrice ||
      evalResult.updatedBot.highWatermarkPrice !== bot.highWatermarkPrice ||
      evalResult.updatedBot.bearishConfirmationCount !== bot.bearishConfirmationCount ||
      evalResult.updatedBot.config.upperPrice !== bot.config.upperPrice ||
      evalResult.updatedBot.lastProcessedTickSignature !== bot.lastProcessedTickSignature ||
      evalResult.updatedBot.logs?.[0]?.id !== bot.logs?.[0]?.id
    ) {
      hasChanges = true;
      if (evalResult.occurredLoss) {
        projectedDayLosses += 1;
        projectedConsecLosses += 1;
        protectionEvents.push({ type: 'LOSS', mode: botMode });
        if (
          (normalizedProtection.enabled && projectedDayLosses >= maxDailyLimit) ||
          (normalizedProtection.autoPauseBots !== false && projectedConsecLosses >= maxConsecLimit)
        ) {
          trippedAllThisCycle = true;
          trippedModesThisCycle.add(botMode);
        }
      } else if (evalResult.pnlChange > 0) {
        projectedConsecLosses = 0;
        protectionEvents.push({ type: 'WIN', mode: botMode });
      }

      if (evalResult.executedOrders.length > 0) {
        historyOrdersToAdd.push(...evalResult.executedOrders);
        for (const execOrd of evalResult.executedOrders) {
          const isRisk =
            execOrd.type === 'STOP_LOSS' ||
            (execOrd.reason || '').toUpperCase().includes('RISK PROTECTION');
          serverEventsToAdd.push({
            id: `srv_evt_${execOrd.id}`,
            timestamp: execOrd.timestamp || new Date(nowMs).toISOString(),
            summary: `[${botMode} SPOT] ${bot.name}: ${execOrd.side} ${execOrd.symbol} @ $${execOrd.price}`,
          });
          telegramAlerts.push({
            eventType: isRisk ? 'STOP_LOSS' : 'TRADE',
            subject: `${execOrd.symbol} ${execOrd.side} · ${bot.name}`,
            htmlMessage: formatTradeTelegramMessage({
              order: execOrd,
              bot: normalizedSpotBot,
              mode: botMode,
              language: currentProfile.language || 'en',
            }),
            dedupeKey: `order:${execOrd.id}`,
          });
        }
      }

      if (bot.status === 'RUNNING' && evalResult.updatedBot.status === 'PAUSED') {
        telegramAlerts.push({
          eventType: 'BOT_STOPPED',
          subject: `${bot.name} (${bot.pair})`,
          htmlMessage: formatBotStoppedTelegramMessage({
            trigger:
              evalResult.updatedBot.pausedBy === 'TRADE_COMPLETE'
                ? 'TRADE_COMPLETE'
                : evalResult.updatedBot.pausedBy === 'BOT_LOSS_LIMIT'
                ? 'BOT_LOSS_LIMIT'
                : 'CIRCUIT_BREAKER',
            mode: botMode,
            botName: bot.name,
            pair: bot.pair,
            reason: evalResult.updatedBot.pauseReason || 'Auto-paused by Server Spot risk rule',
            language: currentProfile.language || 'en',
          }),
          dedupeKey: `bot_stop:${bot.id}:${evalResult.updatedBot.pauseReason || 'paused'}`,
        });
      }

      if (evalResult.canceledOrders.length > 0) {
        historyOrdersToAdd.push(...evalResult.canceledOrders);
      }

      return normalizedSpotBot;
    }

    return bot;
  });

  if (!hasChanges && !protectionDayChanged && pendingRealDispatches.length === 0) {
    return {
      updatedSession: {
        ...session,
        serverTickCount: session.serverTickCount + 1,
      },
      changed: false,
      telegramAlerts: [],
      pendingRealDispatches: [],
    };
  }

  let nextProtection = normalizedProtection;
  for (const evt of protectionEvents) {
    if (evt.type === 'WIN') {
      nextProtection = recordWinOnProtection(nextProtection, new Date(nowMs), userTimeZone);
    } else {
      nextProtection = recordLossOnProtection(nextProtection, 1, new Date(nowMs), userTimeZone).protection;
    }
  }

  let nextOrders = currentOrders;
  if (historyOrdersToAdd.length > 0) {
    const seen = new Set<string>();
    nextOrders = [...historyOrdersToAdd, ...currentOrders]
      .filter((o) => {
        if (!o?.id || seen.has(o.id)) return false;
        seen.add(o.id);
        return true;
      })
      .slice(0, 350);
  }

  const cycleFallbackMode = trippedModesThisCycle.values().next().value;
  const postCycleProfile: UserProfile = {
    ...currentProfile,
    paperBalance: walletsByMode.PAPER
      ? roundDec(walletsByMode.PAPER.availableUsdt, 2)
      : currentProfile.paperBalance,
    futuresPaperBalance: futuresMarginUpdated
      ? roundDec(workingFuturesMargin, 2)
      : (currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE),
    demoBalance: walletsByMode.DEMO
      ? roundDec(walletsByMode.DEMO.availableUsdt, 2)
      : currentProfile.demoBalance,
    liveBalance: walletsByMode.LIVE
      ? roundDec(walletsByMode.LIVE.availableUsdt, 2)
      : currentProfile.liveBalance,
    wallets: {
      ...(currentProfile.wallets || {}),
      ...(walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER } : {}),
      ...(walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO } : {}),
      ...(walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE } : {}),
    },
  };
  const postReconcile = reconcileDailyLossCircuitBreaker({
    bots: updatedBots,
    protection: nextProtection,
    orders: nextOrders,
    fallbackMode: cycleFallbackMode,
    now: new Date(nowMs),
    timeZone: userTimeZone,
    profile: postCycleProfile,
  });
  const nextBots = postReconcile.bots;
  nextProtection = postReconcile.protection;
  if (postReconcile.botsChanged || postReconcile.protectionChanged) {
    hasChanges = true;
  }
  if (postReconcile.trippedNow || postReconcile.pausedCount > 0) {
    const cbReason =
      postReconcile.tripReason ||
      nextProtection.trippedReason ||
      `Daily loss limit reached (${nextProtection.currentDayLosses}/${nextProtection.maxLossesPerDay})`;
    serverEventsToAdd.push({
      id: `srv_cb_${nowMs}`,
      timestamp: new Date(nowMs).toISOString(),
      summary: `🛑 [SERVER CIRCUIT BREAKER] Paused ${postReconcile.pausedCount} bot(s): ${cbReason}`,
    });
    telegramAlerts.push({
      eventType: 'BOT_STOPPED',
      subject: `Circuit Breaker (${postReconcile.pausedModes.join('/') || cycleFallbackMode || 'ALL'})`,
      htmlMessage: formatBotStoppedTelegramMessage({
        trigger: 'CIRCUIT_BREAKER',
        mode: postReconcile.pausedModes[0] || cycleFallbackMode || 'PAPER',
        pausedCount: postReconcile.pausedCount,
        reason: cbReason,
        language: currentProfile.language || 'en',
      }),
      dedupeKey: `srv_cb:${normalizedProtection.lastLossDate}:${nextProtection.currentDayLosses}:${postReconcile.pausedCount}`,
    });
  }

  let nextProfile = currentProfile;
  if (
    walletUpdated ||
    futuresMarginUpdated ||
    protectionDayChanged ||
    postReconcile.protectionChanged ||
    nextProtection !== normalizedProtection
  ) {
    const nextPaper = walletsByMode.PAPER
      ? roundDec(walletsByMode.PAPER.availableUsdt, 2)
      : currentProfile.paperBalance;
    const nextDemo = walletsByMode.DEMO
      ? roundDec(walletsByMode.DEMO.availableUsdt, 2)
      : currentProfile.demoBalance;
    const nextLive = walletsByMode.LIVE
      ? roundDec(walletsByMode.LIVE.availableUsdt, 2)
      : currentProfile.liveBalance;
    nextProfile = {
      ...currentProfile,
      paperBalance: nextPaper,
      futuresPaperBalance: futuresMarginUpdated
        ? roundDec(workingFuturesMargin, 2)
        : (currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE),
      demoBalance: nextDemo,
      liveBalance: nextLive,
      dailyLossProtection: nextProtection,
      wallets: {
        ...(currentProfile.wallets || {}),
        ...(walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER } : {}),
        ...(walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO } : {}),
        ...(walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE } : {}),
      },
      spotHoldings: {
        ...(currentProfile.spotHoldings || {}),
        ...(walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER.holdings } : {}),
        ...(walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO.holdings } : {}),
        ...(walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE.holdings } : {}),
      },
    };
  }

  const tradesAdded = historyOrdersToAdd.filter((o) => o.status === 'FILLED').length;
  const nowIso = new Date(nowMs).toISOString();

  return {
    updatedSession: {
      ...session,
      bots: nextBots,
      orders: nextOrders,
      profile: nextProfile,
      serverRevision: session.serverRevision + (hasChanges || protectionDayChanged ? 1 : 0),
      serverTickCount: session.serverTickCount + 1,
      serverTradesExecuted: session.serverTradesExecuted + tradesAdded,
      lastExecutedAt:
        tradesAdded > 0 || serverEventsToAdd.length > 0 ? nowIso : session.lastExecutedAt,
      recentServerEvents: [...serverEventsToAdd, ...session.recentServerEvents].slice(0, 20),
    },
    changed: hasChanges || protectionDayChanged,
    telegramAlerts,
    pendingRealDispatches,
  };
}

export function maybeLaunchAutoPilotBotsOnServer(params: {
  session: ServerRunnerUserSession;
  spotCandidates?: AutoSpotCandidate[];
  futuresCandidates?: AutoFuturesCandidate[];
  tickers?: CryptoTicker[];
  nowMs?: number;
}): {
  updatedSession: ServerRunnerUserSession;
  launchedCount: number;
  launchedEvents: ServerRunnerEventLog[];
} {
  const {
    session,
    spotCandidates = [],
    futuresCandidates = [],
    tickers = [],
    nowMs = Date.now(),
  } = params;

  if (!shouldServerRunAutoPilot(session, nowMs)) {
    return { updatedSession: session, launchedCount: 0, launchedEvents: [] };
  }

  const activeMode: Mode = session.activeMode || 'PAPER';
  const isRealExchange = activeMode === 'DEMO' || activeMode === 'LIVE';
  let workingBots = [...(session.bots || [])];
  let workingProfile: UserProfile = { ...session.profile };
  const cbCheck = reconcileDailyLossCircuitBreaker({
    bots: workingBots,
    protection: workingProfile.dailyLossProtection,
    orders: session.orders || [],
    fallbackMode: activeMode,
    now: new Date(nowMs),
    timeZone: workingProfile.timezone,
    profile: workingProfile,
  });
  const normProt = cbCheck.protection;
  if (cbCheck.botsChanged) {
    workingBots = cbCheck.bots;
  }
  const maxProtLimit = Math.max(1, normProt.maxLossesPerDay || 3);

  const isBlockedForMode = (): boolean => {
    const modeMatches = !normProt.trippedMode || normProt.trippedMode === activeMode;
    if (normProt.isCircuitBreakerTripped && modeMatches) return true;
    if (normProt.enabled && (normProt.currentDayLosses || 0) >= maxProtLimit) return true;
    const maxConsec = Math.max(1, normProt.consecutiveLossLimit || 3);
    if (normProt.autoPauseBots !== false && (normProt.consecutiveLosses || 0) >= maxConsec) {
      return true;
    }
    return false;
  };

  if (isBlockedForMode()) {
    return { updatedSession: session, launchedCount: 0, launchedEvents: [] };
  }

  const panicAssessment = assessMarketPanicState({
    tickers,
    news: [],
    currentDayLosses: normProt.currentDayLosses,
    maxLossesPerDay: maxProtLimit,
    config: normalizeEmotionalFilterConfig(workingProfile.emotionalFilter),
    language: workingProfile.language || 'en',
  });
  if (panicAssessment.shouldBlockNewEntries) {
    return { updatedSession: session, launchedCount: 0, launchedEvents: [] };
  }

  const nowIso = new Date(nowMs).toISOString();
  const launchedEvents: ServerRunnerEventLog[] = [];
  let launchedCount = 0;

  // 1. Server Auto-Futures Pilot
  const futPilot = workingProfile.autoFuturesPilot;
  if (futPilot?.enabled && futuresCandidates.length > 0) {
    const eligibility = canLaunchAutoFuturesPilot({
      spotOnlyMode: false,
      mode: activeMode,
      allowRealExchangeModes: true,
      autoFuturesPilot: futPilot,
    });
    const futPilotKey = isRealExchange
      ? findRunnerExchangeKey(session.exchangeKeys || [], activeMode, 'FUTURES')
      : null;
    const hasFutKey = !isRealExchange || Boolean(futPilotKey);
    const availFutures = isRealExchange
      ? resolveRealExchangeFuturesMargin(futPilotKey, getBalanceForMode(workingProfile, activeMode))
      : (workingProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE);
    const runningAutoFutCount = workingBots.filter(
      (b) =>
        (b.mode || 'PAPER') === activeMode &&
        b.status === 'RUNNING' &&
        b.strategy === 'FUTURES_GRID' &&
        (b.id.startsWith('bot_autofut_') || b.name.startsWith('Auto '))
    ).length;
    const cap = Math.max(1, Math.min(6, futPilot.maxConcurrentBots || 2));
    const lastLaunch = futPilot.lastAutoLaunchAt || 0;
    const cooldownOk = runningAutoFutCount === 0 || nowMs - lastLaunch >= 30_000;

    if (eligibility.allowed && hasFutKey && availFutures >= 50 && runningAutoFutCount < cap && cooldownOk) {
      const configuredMarginType: 'ISOLATED' | 'CROSS' =
        futPilot.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED';
      const desiredSlots = Math.max(1, cap - runningAutoFutCount);
      const batch = selectAutoFuturesDeploymentBatch({
        candidates: futuresCandidates,
        existingBots: workingBots,
        mode: activeMode,
        availableUsdt: availFutures,
        desiredCount: desiredSlots,
        capitalPerBot: futPilot.capitalPerBot || 300,
        leverage: futPilot.leverage || 3,
        marginType: configuredMarginType,
        sidePreference: futPilot.sidePreference,
        enforceSpotOnlyScope: false,
      });
      if (batch.botDrafts.length > 0) {
        const activePairsNow = new Set(
          workingBots
            .filter((b) => (b.mode || 'PAPER') === activeMode && b.status === 'RUNNING' && b.strategy === 'FUTURES_GRID')
            .map((b) => String(b.pair || '').trim().toUpperCase())
        );
        const createdFuturesBots: BotModel[] = [];
        batch.botDrafts.forEach((draft, idx) => {
          const normPair = String(draft.pair || 'BTC/USDT').trim().toUpperCase();
          if (activePairsNow.has(normPair)) return;
          activePairsNow.add(normPair);
          const safeCfg = enforceFuturesConfigSafety(
            draft.config || { investmentAmount: futPilot.capitalPerBot || 300 }
          );
          createdFuturesBots.push({
            id: `bot_autofut_srv_${nowMs.toString(36)}_${idx}`,
            name: draft.name || `Auto ${draft.pair?.split('/')[0] || 'BTC'} ${safeCfg.leverage}x Futures`,
            pair: draft.pair || 'BTC/USDT',
            strategy: 'FUTURES_GRID',
            mode: activeMode,
            status: 'RUNNING',
            createdTime: nowIso,
            startedAt: nowIso,
            lastActivityAt: nowIso,
            totalPnL: 0,
            pnlPercent: 0,
            winCount: 0,
            lossCount: 0,
            tradesExecuted: 0,
            activeOrdersCount: 0,
            maxOpenPositions: 1,
            openPosition: null,
            futuresPosition: null,
            processedSignalKeys: [],
            config: safeCfg,
            logs: [
              {
                id: `log_srv_autofut_${nowMs}_${idx}`,
                timestamp: nowIso,
                level: 'INFO' as const,
                message: `☁️🔥 [SERVER AUTO-FUTURES] Background scanner launched ${draft.pair} (${safeCfg.leverage}x ${safeCfg.futuresSide || 'AUTO'}) while screen was off.`,
              },
              ...(draft.logs || []),
            ].slice(0, 50),
          });
        });
        if (createdFuturesBots.length > 0) {
          workingBots = [...createdFuturesBots, ...workingBots];
          workingProfile = {
            ...workingProfile,
            autoFuturesPilot: {
              ...futPilot,
              marginType: configuredMarginType,
              lastAutoLaunchAt: nowMs,
            },
          };
          launchedCount += createdFuturesBots.length;
          launchedEvents.push({
            id: `srv_afut_${nowMs}`,
            timestamp: nowIso,
            summary: `☁️ [${activeMode} AUTO-FUTURES] Launched ${createdFuturesBots.map((b) => b.pair).join(', ')} in background`,
          });
        }
      }
    }
  }

  // 2. Server Auto-Spot Pilot
  const spotPilot = workingProfile.autoSpotPilot;
  if (spotPilot?.enabled && spotCandidates.length > 0) {
    const hasSpotKey =
      !isRealExchange || Boolean(findRunnerExchangeKey(session.exchangeKeys || [], activeMode, 'SPOT'));
    let workingWallet = ensureModeWallet(workingProfile, activeMode, workingBots, session.orders || []);
    const runningAutoSpotCount = workingBots.filter(
      (b) =>
        (b.mode || 'PAPER') === activeMode &&
        b.status === 'RUNNING' &&
        b.strategy !== 'FUTURES_GRID' &&
        (b.id.startsWith('bot_auto_') || b.name.startsWith('Auto '))
    ).length;
    const cap = Math.max(1, Math.min(8, spotPilot.maxConcurrentBots || 3));
    const lastLaunch = spotPilot.lastAutoLaunchAt || 0;
    const cooldownOk = runningAutoSpotCount === 0 || nowMs - lastLaunch >= 25_000;

    if (hasSpotKey && workingWallet.availableUsdt >= 50 && runningAutoSpotCount < cap && cooldownOk) {
      const configuredCap = Math.max(50, spotPilot.capitalPerBot || 500);
      const remainingSlots = Math.max(1, cap - runningAutoSpotCount);
      const batchDesired = runningAutoSpotCount === 0 ? cap : remainingSlots;
      const perBotCapital =
        workingWallet.availableUsdt >= configuredCap * batchDesired
          ? configuredCap
          : Math.max(50, Math.floor(workingWallet.availableUsdt / batchDesired));

      if (workingWallet.availableUsdt >= perBotCapital) {
        const batch = selectAutoSpotDeploymentBatch({
          candidates: spotCandidates,
          existingBots: workingBots,
          mode: activeMode,
          availableUsdt: workingWallet.availableUsdt,
          desiredCount: batchDesired,
          capitalPerBot: perBotCapital,
          strategyPreference: spotPilot.strategyPreference,
        });
        if (batch.botDrafts.length > 0) {
          const createdSpotBots: BotModel[] = [];
          for (let idx = 0; idx < batch.botDrafts.length; idx++) {
            const draft = batch.botDrafts[idx];
            const candidate = batch.selected[idx];
            const pairSymbol = draft.pair || 'BTC/USDT';
            const strategy = draft.strategy || 'REAL_SMART_CONFLUENCE';
            const initialPrice = candidate?.price || (draft.config?.lowerPrice || 100);
            const baseAsset = pairSymbol.split('/')[0] || 'BTC';
            const tempBot: BotModel = {
              id: `bot_auto_srv_${nowMs.toString(36)}_${idx}`,
              name: draft.name || `Auto ${baseAsset} Spot`,
              pair: pairSymbol,
              strategy,
              mode: activeMode,
              status: 'RUNNING',
              createdTime: nowIso,
              startedAt: nowIso,
              lastActivityAt: nowIso,
              totalPnL: 0,
              pnlPercent: 0,
              winCount: 0,
              lossCount: 0,
              tradesExecuted: 0,
              activeOrdersCount: 0,
              maxOpenPositions: DEFAULT_MAX_OPEN_POSITIONS,
              openPosition: null,
              processedSignalKeys: [],
              config: {
                ...(draft.config || { investmentAmount: perBotCapital, gridCount: 8 }),
                leverage: undefined,
                marginType: undefined,
              },
              logs: [
                {
                  id: `log_srv_autospot_${nowMs}_${idx}`,
                  timestamp: nowIso,
                  level: 'INFO' as const,
                  message: `☁️🤖 [SERVER AUTO-SPOT] Background scanner launched ${pairSymbol} while screen was off.`,
                },
                ...(draft.logs || []),
              ].slice(0, 50),
            };

            const heldAssetQty = getAvailableAssetQty(workingWallet.holdings, baseAsset);
            const heldCostBasis =
              workingWallet.holdings[baseAsset]?.averageCostBasis ??
              workingWallet.holdings[baseAsset]?.averageCost ??
              0;
            const rawInitialGrid =
              strategy === 'GRID'
                ? generateInitialGridOrders(tempBot, initialPrice, baseAsset, heldAssetQty, heldCostBasis)
                : [];
            const reservedGridOrders = [];
            for (const gridOrd of rawInitialGrid) {
              if (gridOrd.status !== 'OPEN') {
                reservedGridOrders.push(gridOrd);
                continue;
              }
              if (gridOrd.side === 'BUY') {
                const resBuy = reserveBuyOrderCash(workingWallet, {
                  orderId: gridOrd.id,
                  botId: tempBot.id,
                  symbol: pairSymbol,
                  principal: gridOrd.total,
                  bot: tempBot,
                });
                if (resBuy.ok) {
                  workingWallet = resBuy.wallet;
                  reservedGridOrders.push(gridOrd);
                }
              } else {
                const resSell = reserveSellOrderAsset(workingWallet, {
                  orderId: gridOrd.id,
                  botId: tempBot.id,
                  symbol: pairSymbol,
                  quantity: gridOrd.amount,
                });
                if (resSell.ok) {
                  workingWallet = resSell.wallet;
                  reservedGridOrders.push(gridOrd);
                }
              }
            }
            createdSpotBots.push({
              ...tempBot,
              activeGridOrders: reservedGridOrders,
              activeOrdersCount: reservedGridOrders.filter((o) => o.status === 'OPEN').length,
            });
          }

          workingBots = [...createdSpotBots, ...workingBots];
          const nextAvail = roundDec(workingWallet.availableUsdt, 2);
          workingProfile = {
            ...workingProfile,
            paperBalance: activeMode === 'PAPER' ? nextAvail : workingProfile.paperBalance,
            demoBalance: activeMode === 'DEMO' ? nextAvail : workingProfile.demoBalance,
            liveBalance: activeMode === 'LIVE' ? nextAvail : workingProfile.liveBalance,
            wallets: {
              ...(workingProfile.wallets || {}),
              [activeMode]: workingWallet,
            },
            spotHoldings: {
              ...(workingProfile.spotHoldings || {}),
              [activeMode]: workingWallet.holdings,
            },
            autoSpotPilot: {
              ...spotPilot,
              lastAutoLaunchAt: nowMs,
            },
          };
          launchedCount += createdSpotBots.length;
          launchedEvents.push({
            id: `srv_aspot_${nowMs}`,
            timestamp: nowIso,
            summary: `☁️ [${activeMode} AUTO-SPOT] Launched ${createdSpotBots.map((b) => b.pair).join(', ')} in background`,
          });
        }
      }
    }
  }

  if (launchedCount === 0) {
    return { updatedSession: session, launchedCount: 0, launchedEvents: [] };
  }

  return {
    launchedCount,
    launchedEvents,
    updatedSession: {
      ...session,
      bots: workingBots.slice(0, 80),
      profile: workingProfile,
      serverRevision: session.serverRevision + 1,
      lastExecutedAt: nowIso,
      recentServerEvents: [...launchedEvents, ...session.recentServerEvents].slice(0, 20),
    },
  };
}

export function evaluateServerScannerTick(params: {
  session: ServerRunnerUserSession;
  tickers: CryptoTicker[];
  candidates?: ScannedCoinCandidate[];
  orderBooksBySymbol?: Map<string, OrderBookSnapshot>;
  requireSpotOrderBook?: boolean;
  nowMs?: number;
}): {
  updatedSession: ServerRunnerUserSession;
  changed: boolean;
  pendingTelegramSignals: PendingTelegramSignal[];
  pendingRealOrders: PendingRealScannerOrder[];
} {
  const {
    session,
    tickers,
    candidates = [],
    orderBooksBySymbol,
    requireSpotOrderBook = false,
    nowMs = Date.now(),
  } = params;
  if (!shouldServerEvaluateScanner(session, nowMs) || !session.scannerBot || tickers.length === 0) {
    return {
      updatedSession: session,
      changed: false,
      pendingTelegramSignals: [],
      pendingRealOrders: [],
    };
  }

  const currScanner = session.scannerBot;
  const isRealMode = currScanner.config.mode === 'TESTNET' || currScanner.config.mode === 'LIVE';
  if (isRealMode && !hasRealExchangeCredentials(currScanner.separateApiKey)) {
    const nowIso = new Date(nowMs).toISOString();
    const pausedScanner: ScannerSingleBotState = {
      ...currScanner,
      status: 'PAUSED',
      logs: [
        {
          id: `sc_srv_key_${nowMs}`,
          timestamp: nowIso,
          level: 'WARN' as const,
          message: '☁️⏸️ Server paused Scanner Bot: connect dedicated Exchange API key for TESTNET/LIVE.',
        },
        ...(currScanner.logs || []),
      ].slice(0, 80),
    };
    return {
      changed: true,
      pendingTelegramSignals: [],
      pendingRealOrders: [],
      updatedSession: {
        ...session,
        scannerBot: pausedScanner,
        scannerBotRevision: (session.scannerBotRevision || 0) + 1,
        serverRevision: session.serverRevision + 1,
      },
    };
  }

  const res = evaluateScannerSingleBotTick({
    state: currScanner,
    tickers,
    candidates,
    orderBooksBySymbol,
    requireSpotOrderBook,
    now: new Date(nowMs),
  });

  if (!res.changed) {
    return {
      updatedSession: session,
      changed: false,
      pendingTelegramSignals: [],
      pendingRealOrders: [],
    };
  }

  const nowIso = new Date(nowMs).toISOString();
  const signalEvents: ServerRunnerEventLog[] = res.pendingTelegramSignals.map((sig) => ({
    id: `srv_sc_${sig.id}`,
    timestamp: nowIso,
    summary: `📡 [SERVER SCAN SIGNAL] ${sig.stage} · ${sig.symbol} (${sig.side})`,
  }));

  return {
    changed: true,
    pendingTelegramSignals: res.pendingTelegramSignals,
    pendingRealOrders: res.pendingRealOrders,
    updatedSession: {
      ...session,
      scannerBot: res.updatedState,
      scannerBotRevision: (session.scannerBotRevision || 0) + 1,
      serverRevision: session.serverRevision + 1,
      lastExecutedAt:
        res.pendingTelegramSignals.length > 0 ? nowIso : session.lastExecutedAt,
      recentServerEvents: [...signalEvents, ...session.recentServerEvents].slice(0, 20),
    },
  };
}

function scrubScannerBotSecrets(
  scannerBot: ScannerSingleBotState | null | undefined,
  stripApiKeyToo: boolean
): ScannerSingleBotState | null | undefined {
  if (!scannerBot) return scannerBot;
  return {
    ...scannerBot,
    telegramChannel: {
      ...scannerBot.telegramChannel,
      botToken: '',
    },
    separateApiKey: {
      ...scannerBot.separateApiKey,
      apiKey: stripApiKeyToo ? '' : scannerBot.separateApiKey?.apiKey || '',
      apiSecret: '',
    },
  };
}

export function sanitizeSessionForDisk(session: ServerRunnerUserSession): Record<string, unknown> {
  const safeNotifications = session.profile?.notifications
    ? {
        ...session.profile.notifications,
        telegramBotToken: undefined,
        telegramWebhook: undefined,
      }
    : undefined;

  return {
    uid: session.uid,
    enabled: session.enabled,
    forceAlwaysServer: session.forceAlwaysServer,
    autoTradeEnabled: session.autoTradeEnabled,
    activeMode: session.activeMode || 'PAPER',
    lastClientSyncAt: session.lastClientSyncAt,
    bots: (session.bots || []).slice(0, 80),
    orders: (session.orders || []).slice(0, 350),
    profile: {
      ...session.profile,
      tradingViewWebhookSecret: undefined,
      notifications: safeNotifications,
    },
    scannerBot: scrubScannerBotSecrets(session.scannerBot, true) || null,
    scannerBotRevision: session.scannerBotRevision || 0,
    serverRevision: session.serverRevision,
    serverTickCount: session.serverTickCount,
    serverTradesExecuted: session.serverTradesExecuted,
    lastExecutedAt: session.lastExecutedAt || null,
    recentServerEvents: (session.recentServerEvents || []).slice(0, 20),
    ...(Array.isArray(session.deletedBotIds) && session.deletedBotIds.length > 0
      ? { deletedBotIds: session.deletedBotIds.slice(-500) }
      : {}),
    ...(Array.isArray(session.deletedOrderIds) && session.deletedOrderIds.length > 0
      ? { deletedOrderIds: session.deletedOrderIds.slice(-1500) }
      : {}),
    ...(session.historyClearedAtMap && Object.keys(session.historyClearedAtMap).length > 0
      ? { historyClearedAtMap: session.historyClearedAtMap }
      : {}),
    ...(session.tvFuturesPositions && Object.keys(session.tvFuturesPositions).length > 0
      ? { tvFuturesPositions: session.tvFuturesPositions }
      : {}),
  };
}

export function sanitizeSessionForClient(session: ServerRunnerUserSession, nowMs: number = Date.now()) {
  const runningBotsCount = (session.bots || []).filter((b) => b && b.status === 'RUNNING').length;
  const isEvaluatingOnServer =
    shouldServerEvaluateUser(session, nowMs) ||
    shouldServerEvaluateScanner(session, nowMs) ||
    shouldServerRunAutoPilot(session, nowMs);
  const modeStatus: 'SERVER_RUNNING' | 'BROWSER_STANDBY' | 'PAUSED' = !session.enabled
    ? 'PAUSED'
    : isEvaluatingOnServer
    ? 'SERVER_RUNNING'
    : 'BROWSER_STANDBY';

  return {
    enabled: session.enabled,
    forceAlwaysServer: session.forceAlwaysServer,
    modeStatus,
    runningBotsCount,
    serverRevision: session.serverRevision,
    serverTickCount: session.serverTickCount,
    serverTradesExecuted: session.serverTradesExecuted,
    lastExecutedAt: session.lastExecutedAt || null,
    lastClientSyncAt: session.lastClientSyncAt,
    recentServerEvents: session.recentServerEvents || [],
    bots: session.bots || [],
    orders: session.orders || [],
    ...(Array.isArray(session.deletedBotIds) && session.deletedBotIds.length > 0
      ? { deletedBotIds: session.deletedBotIds.slice(-500) }
      : {}),
    ...(Array.isArray(session.deletedOrderIds) && session.deletedOrderIds.length > 0
      ? { deletedOrderIds: session.deletedOrderIds.slice(-1500) }
      : {}),
    ...(session.historyClearedAtMap && Object.keys(session.historyClearedAtMap).length > 0
      ? { historyClearedAtMap: session.historyClearedAtMap }
      : {}),
    ...(session.scannerBot
      ? {
          scannerBot: scrubScannerBotSecrets(session.scannerBot, false),
          scannerBotRevision: session.scannerBotRevision || 0,
        }
      : {}),
    profilePatch: {
      paperBalance: session.profile?.paperBalance,
      futuresPaperBalance: session.profile?.futuresPaperBalance,
      futuresPaperInitialBalance: session.profile?.futuresPaperInitialBalance,
      demoBalance: session.profile?.demoBalance,
      liveBalance: session.profile?.liveBalance,
      wallets: session.profile?.wallets,
      spotHoldings: session.profile?.spotHoldings,
      dailyLossProtection: session.profile?.dailyLossProtection,
      autoSpotPilot: session.profile?.autoSpotPilot,
      autoFuturesPilot: session.profile?.autoFuturesPilot,
    },
  };
}

function getRunnerOrderRank(status: Order['status'] | undefined): number {
  if (status === 'FILLED' || status === 'CANCELED' || status === 'EXPIRED') return 3;
  if (status === 'PARTIALLY_FILLED') return 2;
  return 1;
}

export function mergeRunnerOrdersSafely(existingOrders: Order[], incomingOrders: Order[]): Order[] {
  const byId = new Map<string, Order>();
  for (const o of existingOrders || []) {
    if (o?.id) byId.set(o.id, o);
  }
  for (const o of incomingOrders || []) {
    if (!o?.id) continue;
    const prev = byId.get(o.id);
    if (!prev) {
      byId.set(o.id, o);
      continue;
    }
    const prevRank = getRunnerOrderRank(prev.status);
    const nextRank = getRunnerOrderRank(o.status);
    if (nextRank > prevRank || (nextRank === prevRank && (o.filledQuantity || 0) > (prev.filledQuantity || 0))) {
      byId.set(o.id, o);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (Date.parse(b.timestamp || '') || 0) - (Date.parse(a.timestamp || '') || 0))
    .slice(0, 350);
}

function hasServerClosedPositionReset(existing: BotModel, incoming: BotModel): boolean {
  const existingTrades = existing.tradesExecuted || 0;
  const incomingTrades = incoming.tradesExecuted || 0;
  if (incomingTrades > existingTrades) return false;
  const existingClosedFut = !existing.futuresPosition && Boolean(incoming.futuresPosition);
  const existingClosedSpot = !existing.openPosition && Boolean(incoming.openPosition);
  const sameFutPos =
    Boolean(existing.futuresPosition?.id) &&
    existing.futuresPosition?.id === incoming.futuresPosition?.id;
  const exTpScore =
    (existing.futuresPosition?.tp1Hit ? 1 : 0) + (existing.futuresPosition?.tp2Hit ? 2 : 0);
  const inTpScore =
    (incoming.futuresPosition?.tp1Hit ? 1 : 0) + (incoming.futuresPosition?.tp2Hit ? 2 : 0);
  const existingMoreProgress = incomingTrades === existingTrades && sameFutPos && exTpScore > inTpScore;
  return existingClosedFut || existingClosedSpot || existingMoreProgress;
}

function isHardAutoPausedBot(bot: BotModel): boolean {
  return (
    bot.status === 'PAUSED' &&
    (bot.pausedBy === 'TRADE_COMPLETE' ||
      bot.pausedBy === 'BOT_LOSS_LIMIT' ||
      bot.pausedBy === 'CIRCUIT_BREAKER' ||
      bot.pauseReason === 'TRADE_COMPLETE' ||
      bot.pauseReason === 'BOT_LOSS_LIMIT' ||
      bot.pauseReason === 'CIRCUIT_BREAKER' ||
      String(bot.pauseReason || '').startsWith('Auto-paused'))
  );
}

export function mergeRunnerBotsSafely(existingBots: BotModel[], incomingBots: BotModel[]): BotModel[] {
  const byId = new Map<string, BotModel>();
  for (const eb of existingBots || []) {
    if (eb?.id) byId.set(eb.id, eb);
  }
  for (const ib of incomingBots || []) {
    if (!ib?.id) continue;
    const existing = byId.get(ib.id);
    if (!existing) {
      byId.set(ib.id, ib);
      continue;
    }
    const ebReset = existing.statsResetAtMs || 0;
    const ibReset = ib.statsResetAtMs || 0;
    if (ebReset > ibReset) {
      continue;
    }
    if (ibReset > ebReset) {
      byId.set(ib.id, ib);
      continue;
    }

    const ebTrades = existing.tradesExecuted || 0;
    const ibTrades = ib.tradesExecuted || 0;
    const mergedKeys = Array.from(
      new Set([...(existing.processedSignalKeys || []), ...(ib.processedSignalKeys || [])])
    ).slice(-120);

    if (ibTrades < ebTrades || hasServerClosedPositionReset(existing, ib)) {
      if (mergedKeys.length > (existing.processedSignalKeys?.length || 0)) {
        byId.set(ib.id, { ...existing, processedSignalKeys: mergedKeys });
      }
      continue;
    }

    const ebTs = existing.lastExecutionTimestamp || 0;
    const ibTs = ib.lastExecutionTimestamp || 0;
    const ebActMs = Date.parse(existing.lastActivityAt || '') || 0;
    const ibActMs = Date.parse(ib.lastActivityAt || '') || 0;
    const ibStartedMs = Date.parse(ib.startedAt || '') || 0;
    const explicitClientResumeAfterPause = ibStartedMs > ebActMs + 500 && ibActMs >= ebActMs;

    if (
      ebTrades === ibTrades &&
      isHardAutoPausedBot(existing) &&
      ib.status === 'RUNNING' &&
      !explicitClientResumeAfterPause
    ) {
      if (mergedKeys.length > (existing.processedSignalKeys?.length || 0)) {
        byId.set(ib.id, { ...existing, processedSignalKeys: mergedKeys });
      }
      continue;
    }

    if (ebTrades === ibTrades && ebTs > ibTs) {
      // Server execution timestamp is newer; allow explicit user pause or explicit user resume, never clobber positions
      if (ib.status === 'PAUSED' && existing.status === 'RUNNING') {
        byId.set(ib.id, {
          ...existing,
          status: 'PAUSED',
          pausedBy: ib.pausedBy || 'USER',
          pauseReason: ib.pauseReason,
          pausedMode: ib.pausedMode,
          lastActivityAt: ib.lastActivityAt || existing.lastActivityAt,
          processedSignalKeys: mergedKeys,
        });
      } else if (explicitClientResumeAfterPause && ib.status === 'RUNNING' && existing.status === 'PAUSED') {
        byId.set(ib.id, {
          ...existing,
          status: 'RUNNING',
          pausedBy: undefined,
          pauseReason: undefined,
          pausedMode: undefined,
          startedAt: ib.startedAt,
          lastActivityAt: ib.lastActivityAt,
          config: ib.config || existing.config,
          name: ib.name || existing.name,
          processedSignalKeys: mergedKeys,
        });
      } else if (mergedKeys.length > (existing.processedSignalKeys?.length || 0)) {
        byId.set(ib.id, { ...existing, processedSignalKeys: mergedKeys });
      }
      continue;
    }

    if (ibTrades > ebTrades || ibTs > ebTs || explicitClientResumeAfterPause) {
      byId.set(ib.id, {
        ...existing,
        ...ib,
        processedSignalKeys: mergedKeys,
        logs: (ib.logs?.length || 0) >= (existing.logs?.length || 0) ? ib.logs : existing.logs,
      });
    } else {
      // Same execution count & timestamp: keep server execution state/positions/PnL, allow client config/status tweaks
      byId.set(ib.id, {
        ...existing,
        config: ib.config || existing.config,
        name: ib.name || existing.name,
        status: ib.status,
        pausedBy: ib.status === 'RUNNING' ? undefined : (ib.pausedBy ?? existing.pausedBy),
        pauseReason: ib.status === 'RUNNING' ? undefined : (ib.pauseReason ?? existing.pauseReason),
        pausedMode: ib.status === 'RUNNING' ? undefined : (ib.pausedMode ?? existing.pausedMode),
        processedSignalKeys: mergedKeys,
      });
    }
  }
  return Array.from(byId.values()).slice(0, 80);
}

function resolvePilotConfigUpdate<T extends { enabled: boolean; updatedAt?: number }>(
  existingPilot: T | undefined,
  incomingPilot: T | undefined,
  isStaleClient: boolean,
  syncReason: string
): T | undefined {
  if (!incomingPilot) return existingPilot;
  if (!existingPilot) return incomingPilot;
  const incomingUpdated = Number(incomingPilot.updatedAt || 0);
  const existingUpdated = Number(existingPilot.updatedAt || 0);
  if (incomingUpdated > existingUpdated) {
    return incomingPilot;
  }
  if (existingUpdated > incomingUpdated) {
    return existingPilot;
  }
  if (syncReason === 'USER_ACTION' && incomingPilot.enabled === false && existingPilot.enabled === true) {
    return incomingPilot;
  }
  return isStaleClient ? existingPilot : incomingPilot;
}

export function resolveServerRunnerSyncUpdate(params: {
  uid: string;
  existing?: ServerRunnerUserSession;
  body: Record<string, any>;
  nowMs?: number;
}): {
  nextSession: ServerRunnerUserSession;
  needsClientPull: boolean;
  shouldPersist: boolean;
} {
  const { uid, existing, body, nowMs = Date.now() } = params;
  const knownServerRevision =
    typeof body.knownServerRevision === 'number' ? body.knownServerRevision : 0;
  const syncReason = String(body.syncReason || 'HEARTBEAT');
  const isStaleClient = Boolean(existing && knownServerRevision < existing.serverRevision);

  const mergeTombstoneIds = (prev?: string[], inc?: unknown, maxLen = 500): string[] => {
    const set = new Set<string>();
    if (Array.isArray(prev)) {
      for (const id of prev) {
        if (typeof id === 'string' && id) set.add(id);
      }
    }
    if (Array.isArray(inc)) {
      for (const id of inc) {
        if (typeof id === 'string' && id) set.add(id);
      }
    }
    return Array.from(set).slice(-maxLen);
  };

  const mergeClearedMap = (
    prev?: Partial<Record<'ALL' | Mode, number>>,
    inc?: unknown
  ): Partial<Record<'ALL' | Mode, number>> => {
    const out: Partial<Record<'ALL' | Mode, number>> = { ...(prev || {}) };
    if (inc && typeof inc === 'object') {
      for (const scope of ['ALL', 'PAPER', 'DEMO', 'LIVE'] as const) {
        const val = Number((inc as Record<string, unknown>)[scope]);
        if (Number.isFinite(val) && val > 0) {
          out[scope] = Math.max(out[scope] || 0, val);
        }
      }
    }
    return out;
  };

  const isOrderClearedOnServer = (
    ord: Order,
    clearedMap: Partial<Record<'ALL' | Mode, number>>
  ): boolean => {
    const ordMode: Mode = ord.mode || (ord.isDemo ? 'PAPER' : 'LIVE');
    const cutoff = Math.max(clearedMap.ALL || 0, clearedMap[ordMode] || 0);
    if (cutoff <= 0) return false;
    const ordMs = Date.parse(ord.timestamp || '');
    return Number.isFinite(ordMs) ? ordMs <= cutoff : true;
  };

  const mergedDeletedBotIds = mergeTombstoneIds(existing?.deletedBotIds, body.deletedBotIds, 500);
  const mergedDeletedOrderIds = mergeTombstoneIds(existing?.deletedOrderIds, body.deletedOrderIds, 1500);
  const mergedClearedMap = mergeClearedMap(existing?.historyClearedAtMap, body.historyClearedAtMap);
  const deletedBotSet = new Set(mergedDeletedBotIds);
  const deletedOrderSet = new Set(mergedDeletedOrderIds);

  if (
    existing &&
    isStaleClient &&
    (knownServerRevision <= 0 || syncReason === 'HEARTBEAT' || syncReason === 'VISIBILITY_HIDE')
  ) {
    const incomingNotif = body.profile?.notifications;
    const existingMorningDate = String(existing.profile.notifications?.lastMorningGreetingDate || '');
    const incomingMorningDate = String(incomingNotif?.lastMorningGreetingDate || '');
    const latestMorningDate = existingMorningDate >= incomingMorningDate ? existingMorningDate : incomingMorningDate;
    const mergedKeys =
      Array.isArray(body.exchangeKeys) && body.exchangeKeys.length > 0
        ? (body.exchangeKeys as ExchangeKeyConfig[])
        : existing.exchangeKeys;
    const prunedBots = (existing.bots || []).filter((b) => b?.id && !deletedBotSet.has(b.id));
    const prunedOrders = (existing.orders || []).filter(
      (o) => o?.id && !deletedOrderSet.has(o.id) && !isOrderClearedOnServer(o, mergedClearedMap)
    );
    const prunedTombstones =
      prunedBots.length !== (existing.bots || []).length ||
      prunedOrders.length !== (existing.orders || []).length;
    const existingCleaned = sanitizeUntouchedDemoLiveDummyBalances({
      profile: existing.profile,
      bots: prunedBots,
      orders: prunedOrders,
      exchangeKeys: mergedKeys,
    });
    const incomingAutoSpot = body.profile?.autoSpotPilot as UserProfile['autoSpotPilot'] | undefined;
    const incomingAutoFutures = body.profile?.autoFuturesPilot as UserProfile['autoFuturesPilot'] | undefined;
    const nextAutoSpot = resolvePilotConfigUpdate(
      existingCleaned.profile.autoSpotPilot,
      incomingAutoSpot,
      true,
      syncReason
    );
    const nextAutoFutures = resolvePilotConfigUpdate(
      existingCleaned.profile.autoFuturesPilot,
      incomingAutoFutures,
      true,
      syncReason
    );
    const pilotConfigChanged =
      Boolean(
        nextAutoSpot &&
          (nextAutoSpot.enabled !== existingCleaned.profile.autoSpotPilot?.enabled ||
            (nextAutoSpot.updatedAt || 0) > (existingCleaned.profile.autoSpotPilot?.updatedAt || 0))
      ) ||
      Boolean(
        nextAutoFutures &&
          (nextAutoFutures.enabled !== existingCleaned.profile.autoFuturesPilot?.enabled ||
            (nextAutoFutures.updatedAt || 0) > (existingCleaned.profile.autoFuturesPilot?.updatedAt || 0))
      );

    const baseHeartbeatProfile: UserProfile = pilotConfigChanged
      ? {
          ...existingCleaned.profile,
          ...(nextAutoSpot ? { autoSpotPilot: nextAutoSpot } : {}),
          ...(nextAutoFutures ? { autoFuturesPilot: nextAutoFutures } : {}),
        }
      : existingCleaned.profile;

    const nextProfile: UserProfile = incomingNotif?.telegramBotToken && String(incomingNotif.telegramBotToken).includes(':')
      ? {
          ...baseHeartbeatProfile,
          notifications: {
            ...baseHeartbeatProfile.notifications,
            telegramBotToken: incomingNotif.telegramBotToken,
            telegramChatId: incomingNotif.telegramChatId || baseHeartbeatProfile.notifications?.telegramChatId,
            telegramEnabled: incomingNotif.telegramEnabled ?? baseHeartbeatProfile.notifications?.telegramEnabled,
            lastMorningGreetingDate: latestMorningDate,
          },
        }
      : baseHeartbeatProfile;
    const updatedHeartbeat: ServerRunnerUserSession = {
      ...existing,
      bots: prunedBots,
      orders: prunedOrders,
      deletedBotIds: mergedDeletedBotIds,
      deletedOrderIds: mergedDeletedOrderIds,
      historyClearedAtMap: mergedClearedMap,
      clientVisible: typeof body.clientVisible === 'boolean' ? body.clientVisible : existing.clientVisible,
      lastClientHeartbeatAt: nowMs,
      exchangeKeys: mergedKeys,
      profile: nextProfile,
      serverRevision:
        existingCleaned.changed || prunedTombstones || pilotConfigChanged
          ? existing.serverRevision + 1
          : existing.serverRevision,
    };
    return {
      nextSession: updatedHeartbeat,
      needsClientPull: true,
      shouldPersist: existingCleaned.changed || prunedTombstones || pilotConfigChanged,
    };
  }

  const rawIncomingBots = Array.isArray(body.bots)
    ? (body.bots as BotModel[]).slice(0, 80)
    : (existing?.bots || []);
  const incomingBots = rawIncomingBots.filter((b) => b?.id && !deletedBotSet.has(b.id));
  const rawIncomingOrders = Array.isArray(body.orders)
    ? (body.orders as Order[]).slice(0, 350)
    : (existing?.orders || []);
  const incomingOrders = rawIncomingOrders.filter(
    (o) => o?.id && !deletedOrderSet.has(o.id) && !isOrderClearedOnServer(o, mergedClearedMap)
  );
  const rawProfile: UserProfile =
    body.profile && typeof body.profile === 'object'
      ? (body.profile as UserProfile)
      : (existing?.profile || ({} as UserProfile));
  const incomingToken = String(rawProfile?.notifications?.telegramBotToken || '').trim();
  const preservedToken = incomingToken.includes(':')
    ? incomingToken
    : String(existing?.profile?.notifications?.telegramBotToken || '').trim();
  const existingMorningDate = String(existing?.profile?.notifications?.lastMorningGreetingDate || '');
  const incomingMorningDate = String(rawProfile?.notifications?.lastMorningGreetingDate || '');
  const latestMorningDate = existingMorningDate >= incomingMorningDate ? existingMorningDate : incomingMorningDate;

  const mergedNotif = {
    ...(existing?.profile?.notifications || {}),
    ...(rawProfile.notifications || {}),
    telegramBotToken: preservedToken || rawProfile?.notifications?.telegramBotToken || '',
    lastMorningGreetingDate: latestMorningDate,
  };

  // Detect explicit history reset from an up-to-date client (including when bots were already deleted)
  const clientResetAll =
    !isStaleClient &&
    (mergedClearedMap.ALL || 0) > (existing?.historyClearedAtMap?.ALL || 0);
  const clientResetHistory =
    !isStaleClient &&
    (clientResetAll ||
      incomingBots.some((ib) => {
        const prev = existing?.bots?.find((eb) => eb.id === ib.id);
        return (ib.statsResetAtMs || 0) > (prev?.statsResetAtMs || 0);
      }));

  // Always protect existing closed positions & higher-progress bots even if two tabs share knownServerRevision
  const incomingBotIdSet = new Set(incomingBots.map((b) => b?.id).filter(Boolean));
  const existingScopedBots = existing
    ? (isStaleClient
        ? existing.bots || []
        : (existing.bots || []).filter((eb) => eb?.id && incomingBotIdSet.has(eb.id))
      ).filter((eb) => eb?.id && !deletedBotSet.has(eb.id))
    : [];

  const finalBots = (existing
    ? mergeRunnerBotsSafely(existingScopedBots, incomingBots)
    : incomingBots
  ).filter((b) => b?.id && !deletedBotSet.has(b.id));

  const existingScopedOrders = (existing?.orders || []).filter(
    (o) => o?.id && !deletedOrderSet.has(o.id) && !isOrderClearedOnServer(o, mergedClearedMap)
  );
  const finalOrders = (existing
    ? clientResetHistory
      ? incomingOrders
      : mergeRunnerOrdersSafely(existingScopedOrders, incomingOrders)
    : incomingOrders
  ).filter((o) => o?.id && !deletedOrderSet.has(o.id) && !isOrderClearedOnServer(o, mergedClearedMap));

  // Did merge reject any stale incoming open position in favor of an already-closed server bot?
  const serverPreservedClosedPosition = Boolean(
    existing &&
      finalBots.some((fb) => {
        const ib = incomingBots.find((b) => b.id === fb.id);
        return ib && ((!fb.futuresPosition && Boolean(ib.futuresPosition)) || (!fb.openPosition && Boolean(ib.openPosition)));
      })
  );

  const incomingWebhookSecret = String(rawProfile?.tradingViewWebhookSecret || '').trim();
  const preservedWebhookSecret =
    body.clearWebhookSecret === true
      ? ''
      : incomingWebhookSecret.length >= 16
      ? incomingWebhookSecret
      : String(existing?.profile?.tradingViewWebhookSecret || '').trim() || incomingWebhookSecret;

  const incomingKeysPreview = Array.isArray(body.exchangeKeys) && body.exchangeKeys.length > 0
    ? (body.exchangeKeys as ExchangeKeyConfig[])
    : (existing?.exchangeKeys || []);
  const sanitizedExistingProfile = existing
    ? sanitizeUntouchedDemoLiveDummyBalances({
        profile: existing.profile,
        bots: finalBots,
        orders: finalOrders,
        exchangeKeys: incomingKeysPreview,
      }).profile
    : undefined;
  const sanitizedIncomingProfile = sanitizeUntouchedDemoLiveDummyBalances({
    profile: rawProfile,
    bots: finalBots,
    orders: finalOrders,
    exchangeKeys: incomingKeysPreview,
  }).profile;

  // When a stale client sends USER_ACTION OR another tab tries to overwrite a server-closed position, keep server balances,
  // but honor an explicit newer Circuit Breaker reset (lastResetAtMs) triggered by the user.
  const incomingResetMs = Number(sanitizedIncomingProfile.dailyLossProtection?.lastResetAtMs || 0);
  const existingResetMs = Number(sanitizedExistingProfile?.dailyLossProtection?.lastResetAtMs || 0);
  const hasNewerClientProtectionReset =
    syncReason === 'USER_ACTION' && incomingResetMs > existingResetMs;
  const keepServerBalances = Boolean(existing && (isStaleClient || serverPreservedClosedPosition));
  const resolvedAutoSpotPilot = sanitizedExistingProfile
    ? resolvePilotConfigUpdate(
        sanitizedExistingProfile.autoSpotPilot,
        sanitizedIncomingProfile.autoSpotPilot,
        isStaleClient,
        syncReason
      )
    : sanitizedIncomingProfile.autoSpotPilot;
  const resolvedAutoFuturesPilot = sanitizedExistingProfile
    ? resolvePilotConfigUpdate(
        sanitizedExistingProfile.autoFuturesPilot,
        sanitizedIncomingProfile.autoFuturesPilot,
        isStaleClient,
        syncReason
      )
    : sanitizedIncomingProfile.autoFuturesPilot;

  const incomingProfile: UserProfile = keepServerBalances && sanitizedExistingProfile
    ? {
        ...sanitizedIncomingProfile,
        ...(preservedWebhookSecret ? { tradingViewWebhookSecret: preservedWebhookSecret } : {}),
        paperBalance: sanitizedExistingProfile.paperBalance,
        futuresPaperBalance: sanitizedExistingProfile.futuresPaperBalance,
        futuresPaperInitialBalance: sanitizedExistingProfile.futuresPaperInitialBalance,
        demoBalance: sanitizedExistingProfile.demoBalance,
        liveBalance: sanitizedExistingProfile.liveBalance,
        wallets: sanitizedExistingProfile.wallets,
        spotHoldings: sanitizedExistingProfile.spotHoldings,
        dailyLossProtection: hasNewerClientProtectionReset
          ? sanitizedIncomingProfile.dailyLossProtection
          : sanitizedExistingProfile.dailyLossProtection,
        ...(resolvedAutoSpotPilot ? { autoSpotPilot: resolvedAutoSpotPilot } : {}),
        ...(resolvedAutoFuturesPilot ? { autoFuturesPilot: resolvedAutoFuturesPilot } : {}),
        notifications: mergedNotif,
      }
    : {
        ...sanitizedIncomingProfile,
        ...(resolvedAutoSpotPilot ? { autoSpotPilot: resolvedAutoSpotPilot } : {}),
        ...(resolvedAutoFuturesPilot ? { autoFuturesPilot: resolvedAutoFuturesPilot } : {}),
        ...(preservedWebhookSecret ? { tradingViewWebhookSecret: preservedWebhookSecret } : {}),
        notifications: mergedNotif,
      };

  const incomingKeysArr = Array.isArray(body.exchangeKeys)
    ? (body.exchangeKeys as ExchangeKeyConfig[])
    : null;
  const shouldKeepExistingKeys = Boolean(
    existing?.exchangeKeys?.length &&
      (!incomingKeysArr || (incomingKeysArr.length === 0 && body.clearExchangeKeys !== true))
  );
  const rawExchangeKeys = shouldKeepExistingKeys
    ? (existing?.exchangeKeys || [])
    : (incomingKeysArr || existing?.exchangeKeys || []);
  const incomingExchangeKeys = rawExchangeKeys.map((k) => {
    const prevKey = existing?.exchangeKeys?.find(
      (ek) => ek.exchangeId === k.exchangeId && ek.isTestnet === k.isTestnet && ek.apiKey === k.apiKey
    );
    const cleanSecret = String(k.apiSecret || '').trim();
    return {
      ...k,
      apiSecret:
        cleanSecret && !cleanSecret.includes('***')
          ? cleanSecret
          : prevKey?.apiSecret || cleanSecret,
    };
  });

  const incomingActiveMode: Mode =
    body.activeMode === 'LIVE' || body.activeMode === 'DEMO' || body.activeMode === 'PAPER'
      ? body.activeMode
      : (existing?.activeMode || 'PAPER');

  const enabled =
    typeof body.enabled === 'boolean'
      ? body.enabled
      : typeof incomingProfile?.serverAutoRunEnabled === 'boolean'
      ? incomingProfile.serverAutoRunEnabled
      : (existing?.enabled ?? true);

  const forceAlwaysServer =
    typeof body.forceAlwaysServer === 'boolean'
      ? body.forceAlwaysServer
      : (existing?.forceAlwaysServer ?? false);

  const assembledSession: ServerRunnerUserSession = {
    uid,
    enabled,
    forceAlwaysServer,
    autoTradeEnabled: typeof body.autoTradeEnabled === 'boolean' ? body.autoTradeEnabled : (existing?.autoTradeEnabled ?? true),
    activeMode: incomingActiveMode,
    clientVisible: typeof body.clientVisible === 'boolean' ? body.clientVisible : true,
    lastClientHeartbeatAt: nowMs,
    lastClientSyncAt: nowMs,
    bots: finalBots,
    orders: finalOrders,
    profile: incomingProfile,
    exchangeKeys: incomingExchangeKeys,
    scannerBot: existing?.scannerBot || null,
    scannerBotRevision: existing?.scannerBotRevision || 0,
    serverRevision: existing
      ? isStaleClient || syncReason === 'USER_ACTION' || serverPreservedClosedPosition
        ? existing.serverRevision + 1
        : existing.serverRevision
      : 1,
    serverTickCount: existing?.serverTickCount || 0,
    serverTradesExecuted: existing?.serverTradesExecuted || 0,
    lastExecutedAt: existing?.lastExecutedAt,
    recentServerEvents: existing?.recentServerEvents || [],
    deletedBotIds: mergedDeletedBotIds,
    deletedOrderIds: mergedDeletedOrderIds,
    historyClearedAtMap: mergedClearedMap,
  };

  // Run idempotent Futures & Spot ledger reconciliation on the synced session
  const reconciled = reconcileRunnerSessionState(assembledSession);

  return {
    nextSession: reconciled.session,
    needsClientPull: Boolean(existing && (isStaleClient || serverPreservedClosedPosition || reconciled.changed)),
    shouldPersist: true,
  };
}

export function applyServerDeleteBots(params: {
  uid: string;
  existing?: ServerRunnerUserSession;
  botIds: string[];
  pauseAutoSpotPilot?: boolean;
  pauseAutoFuturesPilot?: boolean;
  nowMs?: number;
}): {
  nextSession: ServerRunnerUserSession;
  removedCount: number;
} {
  const {
    uid,
    existing,
    botIds,
    pauseAutoSpotPilot = false,
    pauseAutoFuturesPilot = false,
    nowMs = Date.now(),
  } = params;

  const cleanIds = Array.from(
    new Set(
      (Array.isArray(botIds) ? botIds : []).filter(
        (id): id is string => typeof id === 'string' && id.trim().length > 0
      )
    )
  ).slice(-500);

  const deletedSet = new Set<string>(existing?.deletedBotIds || []);
  for (const id of cleanIds) deletedSet.add(id);
  const mergedDeletedBotIds = Array.from(deletedSet).slice(-500);

  const prevBots = existing?.bots || [];
  const nextBots = prevBots.filter((b) => b?.id && !deletedSet.has(b.id));
  const removedCount = Math.max(0, prevBots.length - nextBots.length);

  const baseProfile: UserProfile = existing?.profile || ({} as UserProfile);
  const nextProfile: UserProfile = {
    ...baseProfile,
    ...(pauseAutoSpotPilot
      ? {
          autoSpotPilot: {
            maxConcurrentBots: 3,
            capitalPerBot: 500,
            strategyPreference: 'AUTO' as const,
            ...(baseProfile.autoSpotPilot || {}),
            enabled: false,
            updatedAt: nowMs,
          },
        }
      : {}),
    ...(pauseAutoFuturesPilot
      ? {
          autoFuturesPilot: {
            maxConcurrentBots: 2,
            capitalPerBot: 300,
            leverage: 3,
            marginType: 'ISOLATED' as const,
            sidePreference: 'AUTO' as const,
            ...(baseProfile.autoFuturesPilot || {}),
            enabled: false,
            updatedAt: nowMs,
          },
        }
      : {}),
  };

  const nextSession: ServerRunnerUserSession = {
    uid,
    enabled: existing?.enabled ?? true,
    forceAlwaysServer: existing?.forceAlwaysServer ?? false,
    autoTradeEnabled: existing?.autoTradeEnabled ?? true,
    activeMode: existing?.activeMode || 'PAPER',
    clientVisible: existing?.clientVisible ?? true,
    lastClientHeartbeatAt: nowMs,
    lastClientSyncAt: nowMs,
    bots: nextBots,
    orders: existing?.orders || [],
    profile: nextProfile,
    exchangeKeys: existing?.exchangeKeys || [],
    scannerBot: existing?.scannerBot || null,
    scannerBotRevision: existing?.scannerBotRevision || 0,
    serverRevision: Math.max(1, (existing?.serverRevision || 0) + 1),
    serverTickCount: existing?.serverTickCount || 0,
    serverTradesExecuted: existing?.serverTradesExecuted || 0,
    lastExecutedAt: existing?.lastExecutedAt,
    recentServerEvents: existing?.recentServerEvents || [],
    deletedBotIds: mergedDeletedBotIds,
    deletedOrderIds: existing?.deletedOrderIds,
    historyClearedAtMap: existing?.historyClearedAtMap,
  };

  return { nextSession, removedCount };
}

