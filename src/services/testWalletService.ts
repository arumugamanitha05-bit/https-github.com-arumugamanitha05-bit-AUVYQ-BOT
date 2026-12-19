import {
  BookTickerQuote,
  BotConfig,
  BotModel,
  CryptoTicker,
  DailyLossProtection,
  IsolatedTestWalletState,
  Order,
  OrderBookSnapshot,
  RealMarketAnalysisResult,
  TestWalletHistoryBackup,
  WalletAccount,
} from '../types/trading';
import {
  DEFAULT_MAX_OPEN_POSITIONS,
  checkSpotOnlyExecutionEligibility,
  evaluateBotMarketTick,
  getTradingDateKey,
  normalizeDailyLossProtection,
  recordLossOnProtection,
  recordWinOnProtection,
  resumePreviousDayLossPausedBots,
  toggleBotManualPause,
  triggerCircuitBreakerOnBots,
  resumeCircuitBreakerBots,
} from './botExecutionEngine';
import { storage } from './storage';
import {
  SPOT_FEE_RATE,
  addDec,
  cloneWalletAccount,
  createWalletAccount,
  getBotCommittedCapital,
  mulDec,
  roundDec,
  subDec,
} from './walletAccountingEngine';

export const TEST_WALLET_INITIAL_USDT = 100;
export const TEST_BOT_A_ID = 'test_bot_a_40';
export const TEST_BOT_B_ID = 'test_bot_b_30';
export const TEST_BOT_A_ALLOCATION_USDT = 40;
export const TEST_BOT_B_ALLOCATION_USDT = 30;
export const TEST_WALLET_UNALLOCATED_RESERVE_USDT = 30;

export interface TestBotCapitalStatus {
  botId: string;
  botName: string;
  allocatedUsdt: number;
  committedUsdt: number;
  remainingUsdt: number;
  realizedPnlUsdt: number;
}

export interface TestWalletCapitalBreakdown {
  initialBalanceUsdt: number;
  totalCashUsdt: number;
  availableUsdt: number;
  reservedUsdt: number;
  unallocatedReserveFloorUsdt: number;
  unallocatedReserveIntact: boolean;
  allocatedTotalUsdt: number;
  botA: TestBotCapitalStatus;
  botB: TestBotCapitalStatus;
}

function createDefaultTestProtection(now: Date = new Date()): DailyLossProtection {
  return {
    enabled: true,
    maxLossesPerDay: 3,
    currentDayLosses: 0,
    consecutiveLosses: 0,
    consecutiveLossLimit: 3,
    autoPauseBots: true,
    lastLossDate: getTradingDateKey(now),
    isCircuitBreakerTripped: false,
    trippedAt: undefined,
    trippedReason: undefined,
    trippedMode: undefined,
  };
}

function createInitialTestBots(now: Date = new Date()): BotModel[] {
  const nowIso = now.toISOString();

  const botA: BotModel = {
    id: TEST_BOT_A_ID,
    name: 'TEST Bot A ($40 Spot Confluence)',
    pair: 'BTC/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    mode: 'PAPER',
    status: 'PAUSED',
    createdTime: nowIso,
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
    dailyLosses: 0,
    lastLossDate: getTradingDateKey(now),
    config: {
      investmentAmount: TEST_BOT_A_ALLOCATION_USDT,
      takeProfitPercent: 2.5,
      stopLossPercent: 1.5,
      maxLossesPerDay: 3,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      trailingProfitBufferPercent: 0.1,
      estimatedSlippagePercent: 0.03,
      maxDrawdownPercent: 8.0,
      signalCooldownMs: 30_000,
      maxPriceAgeMs: 60_000,
      bearishConfirmationTicks: 2,
      bearishExitMinScore: -22,
    },
    logs: [
      {
        id: `l_test_a_init_${now.getTime()}`,
        timestamp: nowIso,
        level: 'INFO',
        message: 'Initialized in TEST WALLET with $40.00 USDT Spot allocation (PAUSED until explicitly started).',
      },
    ],
  };

  const botB: BotModel = {
    id: TEST_BOT_B_ID,
    name: 'TEST Bot B ($30 Spot DCA)',
    pair: 'ETH/USDT',
    strategy: 'DCA',
    mode: 'PAPER',
    status: 'PAUSED',
    createdTime: nowIso,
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
    dailyLosses: 0,
    lastLossDate: getTradingDateKey(now),
    config: {
      investmentAmount: TEST_BOT_B_ALLOCATION_USDT,
      baseOrderSize: 15,
      safetyOrderSize: 15,
      maxSafetyOrders: 1,
      priceDeviation: 1.0,
      takeProfitPercent: 2.5,
      stopLossPercent: 1.5,
      maxLossesPerDay: 3,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      trailingProfitBufferPercent: 0.1,
      estimatedSlippagePercent: 0.03,
      maxDrawdownPercent: 8.0,
      signalCooldownMs: 30_000,
      maxPriceAgeMs: 60_000,
      bearishConfirmationTicks: 2,
      bearishExitMinScore: -22,
    },
    logs: [
      {
        id: `l_test_b_init_${now.getTime()}`,
        timestamp: nowIso,
        level: 'INFO',
        message: 'Initialized in TEST WALLET with $30.00 USDT Spot allocation (PAUSED until explicitly started).',
      },
    ],
  };

  return [botA, botB];
}

/**
 * Creates a brand-new isolated $100 USDT Spot-only TEST WALLET:
 * - Bot A allocation: $40
 * - Bot B allocation: $30
 * - Unallocated Reserve: $30
 * - Both bots start PAUSED; zero trades are ever generated automatically.
 */
export function createInitialIsolatedTestWallet(now: Date = new Date()): IsolatedTestWalletState {
  const nowIso = now.toISOString();
  const wallet = createWalletAccount('PAPER', TEST_WALLET_INITIAL_USDT, undefined, now);
  return {
    walletId: 'TEST_WALLET_100',
    label: 'TEST WALLET',
    initialBalanceUsdt: TEST_WALLET_INITIAL_USDT,
    unallocatedReserveFloorUsdt: TEST_WALLET_UNALLOCATED_RESERVE_USDT,
    wallet,
    bots: createInitialTestBots(now),
    orders: [],
    protection: createDefaultTestProtection(now),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Loads the persisted isolated $100 TEST WALLET from its dedicated localStorage key,
 * or initializes & persists a fresh $100 TEST WALLET without touching user wallets/bots/orders.
 */
export function loadOrCreateIsolatedTestWallet(now: Date = new Date()): IsolatedTestWalletState {
  const existing = storage.getTestWalletState();
  if (existing && existing.walletId === 'TEST_WALLET_100' && existing.wallet) {
    return existing;
  }
  const created = createInitialIsolatedTestWallet(now);
  storage.saveTestWalletState(created);
  return created;
}

export function getTestWalletCapitalBreakdown(
  state: IsolatedTestWalletState
): TestWalletCapitalBreakdown {
  const reserveFloor = state.unallocatedReserveFloorUsdt ?? TEST_WALLET_UNALLOCATED_RESERVE_USDT;
  const bots = state.bots || [];
  const botA = bots.find((b) => b.id === TEST_BOT_A_ID) || bots[0];
  const botB = bots.find((b) => b.id === TEST_BOT_B_ID) || bots[1];

  const computeBotCap = (bot?: BotModel, fallbackAlloc: number = 0): TestBotCapitalStatus => {
    if (!bot) {
      return {
        botId: 'unknown',
        botName: 'Unknown Test Bot',
        allocatedUsdt: fallbackAlloc,
        committedUsdt: 0,
        remainingUsdt: 0,
        realizedPnlUsdt: 0,
      };
    }
    const allocatedUsdt = roundDec(Math.max(0, bot.config?.investmentAmount ?? fallbackAlloc), 8);
    const committedUsdt = getBotCommittedCapital(bot.id, state.wallet, bot);
    // Realized losses shrink that bot's own loss-adjusted budget so another bot's capital & reserve stay protected
    const lossAdjustedMax = Math.max(0, addDec(allocatedUsdt, Math.min(0, bot.totalPnL || 0), 8));
    const remainingUsdt = Math.max(0, subDec(lossAdjustedMax, committedUsdt, 8));
    return {
      botId: bot.id,
      botName: bot.name,
      allocatedUsdt,
      committedUsdt,
      remainingUsdt,
      realizedPnlUsdt: roundDec(bot.totalPnL || 0, 8),
    };
  };

  const botAStatus = computeBotCap(botA, TEST_BOT_A_ALLOCATION_USDT);
  const botBStatus = computeBotCap(botB, TEST_BOT_B_ALLOCATION_USDT);

  // Enforce strict reserve protection on remaining spendable cash
  const spendableAfterReserve = Math.max(0, subDec(state.wallet.availableUsdt, reserveFloor, 8));
  const botAMax = Math.min(
    botAStatus.remainingUsdt,
    Math.max(0, subDec(spendableAfterReserve, botBStatus.remainingUsdt, 8))
  );
  const botBMax = Math.min(
    botBStatus.remainingUsdt,
    Math.max(0, subDec(spendableAfterReserve, botAStatus.remainingUsdt, 8))
  );

  botAStatus.remainingUsdt = roundDec(Math.min(botAStatus.remainingUsdt, botAMax > 0 ? botAStatus.remainingUsdt : botAMax), 8);
  botBStatus.remainingUsdt = roundDec(Math.min(botBStatus.remainingUsdt, botBMax > 0 ? botBStatus.remainingUsdt : botBMax), 8);

  // Also ensure total cash minus uncommitted allocations never dips below unallocatedReserveFloorUsdt
  const totalUncommittedBots = addDec(botAStatus.remainingUsdt, botBStatus.remainingUsdt, 8);
  const unallocatedAvailable = Math.max(0, subDec(state.wallet.availableUsdt, totalUncommittedBots, 8));

  return {
    initialBalanceUsdt: state.initialBalanceUsdt,
    totalCashUsdt: state.wallet.totalCash,
    availableUsdt: state.wallet.availableUsdt,
    reservedUsdt: state.wallet.reservedUsdt,
    unallocatedReserveFloorUsdt: reserveFloor,
    unallocatedReserveIntact: unallocatedAvailable + 1e-6 >= reserveFloor,
    allocatedTotalUsdt: addDec(botAStatus.allocatedUsdt, botBStatus.allocatedUsdt, 8),
    botA: botAStatus,
    botB: botBStatus,
  };
}

/**
 * Validates whether a proposed BUY order total (including fee) inside the isolated $100 TEST WALLET
 * respects BOTH the individual bot's allocation ($40 or $30) AND the protected $30 unallocated reserve.
 */
export function validateTestBotBuyAllocation(
  state: IsolatedTestWalletState,
  botId: string,
  buyPrincipalUsdt: number,
  feeRate: number = SPOT_FEE_RATE
): { allowed: boolean; totalRequiredUsdt: number; remainingForBotUsdt: number; reason?: string } {
  const breakdown = getTestWalletCapitalBreakdown(state);
  const target = botId === breakdown.botA.botId ? breakdown.botA : breakdown.botB.botId === botId ? breakdown.botB : null;
  if (!target) {
    return {
      allowed: false,
      totalRequiredUsdt: 0,
      remainingForBotUsdt: 0,
      reason: `Unknown test wallet bot ID: ${botId}`,
    };
  }

  const fee = mulDec(Math.max(0, buyPrincipalUsdt), feeRate, 8);
  const totalRequired = addDec(Math.max(0, buyPrincipalUsdt), fee, 8);
  const otherRemaining =
    target.botId === breakdown.botA.botId ? breakdown.botB.remainingUsdt : breakdown.botA.remainingUsdt;
  const maxAllowedByReserve = Math.max(
    0,
    subDec(subDec(state.wallet.availableUsdt, breakdown.unallocatedReserveFloorUsdt, 8), otherRemaining, 8)
  );
  const remainingForBot = Math.max(0, Math.min(target.remainingUsdt, maxAllowedByReserve));

  if (totalRequired > target.remainingUsdt + 1e-8) {
    return {
      allowed: false,
      totalRequiredUsdt: totalRequired,
      remainingForBotUsdt: remainingForBot,
      reason: `TEST WALLET allocation exceeded for "${target.botName}": order requires $${totalRequired.toFixed(2)} USDT, exceeding remaining $${target.remainingUsdt.toFixed(2)} of $${target.allocatedUsdt.toFixed(2)} allocation.`,
    };
  }

  if (totalRequired > maxAllowedByReserve + 1e-8) {
    return {
      allowed: false,
      totalRequiredUsdt: totalRequired,
      remainingForBotUsdt: remainingForBot,
      reason: `Protected $30.00 unallocated reserve guard: max spendable for "${target.botName}" is $${maxAllowedByReserve.toFixed(2)} USDT.`,
    };
  }

  return {
    allowed: true,
    totalRequiredUsdt: totalRequired,
    remainingForBotUsdt: remainingForBot,
  };
}

export function toggleTestWalletBot(
  state: IsolatedTestWalletState,
  botId: string,
  now: Date = new Date()
): { ok: boolean; state: IsolatedTestWalletState; reason?: string } {
  const target = state.bots.find((b) => b.id === botId);
  if (!target) {
    return { ok: false, state, reason: `Test bot ${botId} not found.` };
  }

  if (target.status !== 'RUNNING') {
    const prot = normalizeDailyLossProtection(state.protection, now);
    const maxDaily = Math.max(1, prot.maxLossesPerDay || 3);
    const consecLimit = Math.max(1, prot.consecutiveLossLimit || 3);
    if (
      prot.isCircuitBreakerTripped ||
      (prot.enabled && (prot.currentDayLosses || 0) >= maxDaily) ||
      (prot.autoPauseBots !== false && (prot.consecutiveLosses || 0) >= consecLimit)
    ) {
      return {
        ok: false,
        state,
        reason: `Cannot start "${target.name}" while TEST WALLET safety pause (${prot.consecutiveLosses}/${consecLimit} consecutive losses) is active. Clear safety pause first.`,
      };
    }
  }

  const nextBots = state.bots.map((b) => (b.id === botId ? toggleBotManualPause(b) : b));
  const nextState: IsolatedTestWalletState = {
    ...state,
    bots: nextBots,
    updatedAt: new Date().toISOString(),
  };
  return { ok: true, state: nextState };
}

export function updateTestWalletBotConfig(
  state: IsolatedTestWalletState,
  botId: string,
  configPatch: Partial<BotConfig>
): IsolatedTestWalletState {
  // Never allow investmentAmount changes to breach $70 total bot allocation (protects $30 reserve)
  const nextBots = state.bots.map((b) => {
    if (b.id !== botId) return b;
    const defaultAlloc =
      b.id === TEST_BOT_A_ID ? TEST_BOT_A_ALLOCATION_USDT : TEST_BOT_B_ALLOCATION_USDT;
    const requestedAlloc = configPatch.investmentAmount ?? b.config.investmentAmount ?? defaultAlloc;
    const otherAllocSum = state.bots
      .filter((o) => o.id !== botId)
      .reduce((s, o) => addDec(s, o.config.investmentAmount || 0, 8), 0);
    const maxAllowedAlloc = Math.max(
      0,
      subDec(state.initialBalanceUsdt, addDec(state.unallocatedReserveFloorUsdt, otherAllocSum, 8), 8)
    );
    const safeAlloc = Math.min(requestedAlloc, maxAllowedAlloc);
    const nextCfg: BotConfig = {
      ...b.config,
      ...configPatch,
      investmentAmount: safeAlloc,
      leverage: undefined,
      futuresSide: undefined,
      marginType: undefined,
    };
    return {
      ...b,
      config: nextCfg,
    };
  });

  return {
    ...state,
    bots: nextBots,
    updatedAt: new Date().toISOString(),
  };
}

export function clearTestWalletSafetyPause(
  state: IsolatedTestWalletState,
  resumePausedByBreaker: boolean = false
): IsolatedTestWalletState {
  const nextProtection: DailyLossProtection = {
    ...normalizeDailyLossProtection(state.protection),
    currentDayLosses: 0,
    consecutiveLosses: 0,
    isCircuitBreakerTripped: false,
    trippedAt: undefined,
    trippedReason: undefined,
    trippedMode: undefined,
  };

  const nextBots = resumePausedByBreaker
    ? resumeCircuitBreakerBots(state.bots, 'PAPER')
    : state.bots;

  return {
    ...state,
    bots: nextBots,
    protection: nextProtection,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Evaluates RUNNING bots inside the isolated $100 TEST WALLET against genuine market data & Spot order books.
 * Enforces:
 * - Only explicitly RUNNING bots trade (never starts PAUSED bots automatically)
 * - Crypto Spot Paper Trading ONLY (1x Spot, no Futures/margin/short selling)
 * - Per-bot capital isolation ($40 Bot A, $30 Bot B) & protected $30 Unallocated Reserve
 * - 3 consecutive loss auto-pause safety stop
 */
export function evaluateTestWalletTick(
  state: IsolatedTestWalletState,
  tickers: CryptoTicker[],
  context?: {
    orderBooksBySymbol?: Map<string, OrderBookSnapshot>;
    bookTickersBySymbol?: Map<string, BookTickerQuote>;
    chartAnalysisBySymbol?: Map<string, RealMarketAnalysisResult>;
    requireOrderBook?: boolean;
    now?: Date;
  }
): {
  nextState: IsolatedTestWalletState;
  executedOrders: Order[];
  canceledOrders: Order[];
  trippedReason?: string;
} {
  const nowDate = context?.now || new Date();
  let normalizedProt = normalizeDailyLossProtection(state.protection, nowDate);
  const hasTestLossEvidence =
    (normalizedProt.currentDayLosses || 0) > 0 || (normalizedProt.consecutiveLosses || 0) > 0;
  if (normalizedProt.isCircuitBreakerTripped && !hasTestLossEvidence) {
    normalizedProt = {
      ...normalizedProt,
      isCircuitBreakerTripped: false,
      trippedAt: undefined,
      trippedReason: undefined,
      trippedMode: undefined,
    };
  }
  const protChangedDay =
    normalizedProt.lastLossDate !== state.protection.lastLossDate ||
    Boolean(normalizedProt.isCircuitBreakerTripped) !== Boolean(state.protection.isCircuitBreakerTripped);

  const newDayResume = !normalizedProt.isCircuitBreakerTripped
    ? resumePreviousDayLossPausedBots({
        bots: state.bots,
        protection: normalizedProt,
        todayOrderLosses: 0,
        now: nowDate,
      })
    : { bots: state.bots, resumedCount: 0, botsChanged: false };

  const isBreakerBlocked = (p: DailyLossProtection): boolean => {
    const maxDaily = Math.max(1, p.maxLossesPerDay || 3);
    const consecLimit = Math.max(1, p.consecutiveLossLimit || 3);
    if (p.isCircuitBreakerTripped) return true;
    if (p.enabled && (p.currentDayLosses || 0) >= maxDaily) return true;
    if (p.autoPauseBots !== false && (p.consecutiveLosses || 0) >= consecLimit) return true;
    return false;
  };

  let workingWallet = cloneWalletAccount(state.wallet);
  let nextProtection = normalizedProt;
  const executedOrders: Order[] = [];
  const canceledOrders: Order[] = [];
  let trippedReason: string | undefined;
  let anyChanged = protChangedDay || newDayResume.botsChanged;

  const updatedBots = newDayResume.bots.map((bot) => {
    if (bot.status !== 'RUNNING') return bot;
    const spotCheck = checkSpotOnlyExecutionEligibility(bot);
    if (!spotCheck.allowed) return bot;
    if (isBreakerBlocked(nextProtection)) return bot;

    const ticker = tickers.find((t) => t.symbol === bot.pair);
    if (!ticker) return bot;

    // Temporarily cap bot's effective investmentAmount so losses never borrow from the other bot or $30 reserve
    const currentSnapshotState: IsolatedTestWalletState = {
      ...state,
      wallet: workingWallet,
      bots: state.bots,
    };
    const breakdown = getTestWalletCapitalBreakdown(currentSnapshotState);
    const botStatus = bot.id === breakdown.botA.botId ? breakdown.botA : breakdown.botB;
    const reserveRemainingCap = Math.max(
      0,
      subDec(
        subDec(workingWallet.availableUsdt, state.unallocatedReserveFloorUsdt, 8),
        bot.id === breakdown.botA.botId ? breakdown.botB.remainingUsdt : breakdown.botA.remainingUsdt,
        8
      )
    );
    const cappedEffectiveInvestment = roundDec(
      addDec(botStatus.committedUsdt, Math.min(botStatus.remainingUsdt, reserveRemainingCap), 8),
      8
    );

    const scopedBot: BotModel = {
      ...bot,
      maxOpenPositions: 1,
      config: {
        ...bot.config,
        investmentAmount: Math.min(bot.config.investmentAmount || cappedEffectiveInvestment, cappedEffectiveInvestment),
      },
    };

    const evalRes = evaluateBotMarketTick(scopedBot, ticker, true, 'PAPER', {
      holdings: workingWallet.holdings,
      wallet: workingWallet,
      existingOrders: [...state.orders, ...executedOrders],
      orderBook: context?.orderBooksBySymbol?.get(bot.pair) ?? null,
      bookTicker: context?.bookTickersBySymbol?.get(bot.pair) ?? null,
      chartAnalysis: context?.chartAnalysisBySymbol?.get(bot.pair) ?? null,
      requireOrderBook: context?.requireOrderBook ?? true,
      skipLock: true,
      now: nowDate,
    });

    if (evalRes.updatedWallet) {
      workingWallet = evalRes.updatedWallet;
    }

    if (evalRes.executedOrders.length > 0) {
      executedOrders.push(...evalRes.executedOrders);
      anyChanged = true;
    }
    if (evalRes.canceledOrders.length > 0) {
      canceledOrders.push(...evalRes.canceledOrders);
      anyChanged = true;
    }

    if (evalRes.occurredLoss) {
      const lossRes = recordLossOnProtection(nextProtection, 1, nowDate);
      nextProtection = lossRes.protection;
      if (lossRes.shouldTrip) {
        trippedReason = lossRes.tripReason || '3 consecutive losing trades safety pause';
        nextProtection = {
          ...nextProtection,
          isCircuitBreakerTripped: true,
          trippedAt: nowDate.toLocaleTimeString(),
          trippedReason,
          trippedMode: 'PAPER',
        };
      }
      anyChanged = true;
    } else if (evalRes.pnlChange > 0) {
      nextProtection = recordWinOnProtection(nextProtection, nowDate);
      anyChanged = true;
    }

    if (
      evalRes.updatedBot.status !== bot.status ||
      evalRes.updatedBot.openPosition?.id !== bot.openPosition?.id ||
      evalRes.updatedBot.activeOrdersCount !== bot.activeOrdersCount ||
      evalRes.updatedBot.totalPnL !== bot.totalPnL ||
      evalRes.updatedBot.logs[0]?.id !== bot.logs[0]?.id
    ) {
      anyChanged = true;
    }

    // Restore original configured allocation display ($40 / $30)
    return {
      ...evalRes.updatedBot,
      config: {
        ...evalRes.updatedBot.config,
        investmentAmount: bot.config.investmentAmount,
      },
    };
  });

  const finalBots = trippedReason
    ? triggerCircuitBreakerOnBots(updatedBots, 'PAPER', trippedReason)
    : updatedBots;

  const seenIds = new Set<string>();
  const nextOrders = [...executedOrders, ...canceledOrders, ...state.orders].filter((o) => {
    if (!o?.id || seenIds.has(o.id)) return false;
    seenIds.add(o.id);
    return true;
  });

  const nextState: IsolatedTestWalletState = anyChanged
    ? {
        ...state,
        wallet: workingWallet,
        bots: finalBots,
        orders: nextOrders,
        protection: nextProtection,
        updatedAt: nowDate.toISOString(),
      }
    : state;

  return {
    nextState,
    executedOrders,
    canceledOrders,
    trippedReason,
  };
}

/**
 * Safely resets ONLY the isolated $100 TEST WALLET after requiring explicit confirmation
 * and writing a complete historical backup of test wallet, ledger, bots, and orders.
 * Never affects main user wallets, balances, bots, or order history.
 */
export function resetIsolatedTestWallet(
  currentState: IsolatedTestWalletState,
  options: {
    confirmed: boolean;
    reason?: string;
    now?: Date;
  }
): {
  ok: boolean;
  reason?: string;
  backup?: TestWalletHistoryBackup;
  nextState: IsolatedTestWalletState;
} {
  if (!options.confirmed) {
    return {
      ok: false,
      reason: 'Explicit confirmation is required before resetting the isolated $100 TEST WALLET.',
      nextState: currentState,
    };
  }

  const nowDate = options.now || new Date();
  const nowIso = nowDate.toISOString();

  const backup: TestWalletHistoryBackup = {
    version: 'step4_test_wallet_backup_v1',
    backedUpAt: nowIso,
    reason: options.reason || 'Pre-reset complete isolated TEST WALLET history backup',
    state: JSON.parse(JSON.stringify(currentState)) as IsolatedTestWalletState,
  };

  const existingBackups = storage.getTestWalletBackups();
  storage.saveTestWalletBackups([backup, ...existingBackups]);

  const fresh = createInitialIsolatedTestWallet(nowDate);
  const nextState: IsolatedTestWalletState = {
    ...fresh,
    lastResetAt: nowIso,
    lastBackupAt: nowIso,
  };
  storage.saveTestWalletState(nextState);

  return {
    ok: true,
    backup,
    nextState,
  };
}

export function exportTestWalletBackupJson(state: IsolatedTestWalletState): string {
  const payload = {
    version: 'step4_test_wallet_snapshot_v1',
    exportedAt: new Date().toISOString(),
    label: state.label,
    walletId: state.walletId,
    state,
    historicalResetBackups: storage.getTestWalletBackups(),
  };
  return JSON.stringify(payload, null, 2);
}
