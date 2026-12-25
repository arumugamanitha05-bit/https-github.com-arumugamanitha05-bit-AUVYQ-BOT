import { BotModel, Order, DemoApiKey, ExchangeKeyConfig, UserProfile, CryptoTicker, Mode, IsolatedTestWalletState, TestWalletHistoryBackup, WalletAccount, AiChatMessage } from '../types/trading';
import { INITIAL_TICKERS } from './marketData';
import { compactWalletLedgerForStorage } from './walletAccountingEngine';
import { getBotLastActivityIso, setActiveTimeZone, toUtcIso } from './dateTimeService';

const KEYS = {
  PROFILE: 'auvyq_user_profile_v1',
  BOTS: 'auvyq_bots_v1',
  ORDERS: 'auvyq_orders_v1',
  DEMO_API_KEYS: 'auvyq_demo_api_keys_v1',
  EXCHANGE_KEYS: 'auvyq_exchange_keys_v1',
  TICKERS: 'auvyq_custom_tickers_v1',
  MODE: 'auvyq_trading_mode_v1',
  AI_CHAT: 'auvyq_ai_chat_history_v1',
  AI_CHAT_RESET: 'auvyq_ai_chat_reset_v1',
  DELETED_ORDER_IDS: 'auvyq_deleted_order_ids_v1',
  DELETED_BOT_IDS: 'auvyq_deleted_bot_ids_v1',
  HISTORY_CLEARED_AT: 'auvyq_history_cleared_at_v1',
};

export const TEST_WALLET_KEYS = {
  STATE: 'auvyq_test_wallet_state_v1',
  BACKUPS: 'auvyq_test_wallet_backups_v1',
};

const DEFAULT_PROFILE: UserProfile = {
  name: 'Crypto Trader',
  email: 'trader@auvyq.io',
  paperBalance: 50000.00,
  futuresPaperBalance: 5000.00,
  futuresPaperInitialBalance: 5000.00,
  demoBalance: 0,
  liveBalance: 0,
  initialPaperBalance: 50000,
  panicKillSwitchActive: false,
  maxDailyLossLimit: 5,
  stopLossDefault: 2.5,
  dailyLossProtection: {
    enabled: true,
    maxLossesPerDay: 3, // 2-3 losses per day triggers auto-pause
    currentDayLosses: 0,
    consecutiveLosses: 0,
    consecutiveLossLimit: 3,
    autoPauseBots: true,
    lastLossDate: new Date().toISOString().split('T')[0],
    isCircuitBreakerTripped: false,
    trippedAt: undefined,
    trippedReason: undefined,
  },
  notifications: {
    tradeExecuted: true,
    stopLossTriggered: true,
    botErrorAlert: true,
    botStoppedAlert: true,
    dailyPnLSummary: true,
    soundEnabled: true,
    telegramEnabled: true,
    telegramBotToken: '',
    telegramChatId: '',
    telegramWebhook: '',
    priceMoveAlertEnabled: true,
    priceMoveThresholdPct: 3.5,
    morningGreetingEnabled: true,
    lastMorningGreetingDate: '',
  },
  theme: 'dark',
  language: 'en',
  timezone: 'Asia/Colombo',
  referralCode: 'AUV-78921',
  referralPoints: 750,
  totalReferredUsers: 3,
  referralEarningsUsdt: 75.00,
  referralsList: [
    {
      id: 'ref_101',
      friendName: 'Karthik Raja',
      friendEmail: 'karthik.r@gmail.com',
      status: 'ACTIVE_TRADER',
      joinedDate: '2026-11-02',
      pointsEarned: 250,
      bonusUsdtEarned: 25.00
    },
    {
      id: 'ref_102',
      friendName: 'Senthil Kumar',
      friendEmail: 'senthil.k@yahoo.com',
      status: 'ACTIVE_TRADER',
      joinedDate: '2026-11-05',
      pointsEarned: 250,
      bonusUsdtEarned: 25.00
    },
    {
      id: 'ref_103',
      friendName: 'Anitha V.',
      friendEmail: 'anitha.v@outlook.com',
      status: 'REGISTERED',
      joinedDate: '2026-11-09',
      pointsEarned: 250,
      bonusUsdtEarned: 25.00
    }
  ],
  autoSpotPilot: {
    enabled: false,
    maxConcurrentBots: 3,
    capitalPerBot: 500,
    strategyPreference: 'AUTO',
  },
  autoFuturesPilot: {
    enabled: false,
    maxConcurrentBots: 2,
    capitalPerBot: 300,
    leverage: 3,
    marginType: 'ISOLATED',
    sidePreference: 'AUTO',
  },
  emotionalFilter: {
    enabled: true,
    sensitivity: 'BALANCED',
    blockNewEntriesInPanic: true,
    autoTightenStopLossInPanic: true,
    pauseFuturesInExtremePanic: false,
    telegramPanicAlertEnabled: true,
  },
};

const SEEDED_BOTS: BotModel[] = [
  {
    id: 'bot_grid_btc_01',
    name: 'BTC Alpha Grid Sentinel',
    pair: 'BTC/USDT',
    strategy: 'GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: new Date(Date.now() - 86400000 * 4).toISOString(),
    startedAt: new Date(Date.now() - 86400000 * 4).toISOString(),
    lastActivityAt: new Date().toISOString(),
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    config: {
      lowerPrice: 70000,
      upperPrice: 77000,
      gridCount: 10,
      investmentAmount: 10000,
      takeProfitPercent: 0.65,
      stopLossPercent: 0,
      spacing: 'ARITHMETIC'
    },
    logs: [
      { id: 'l1', timestamp: new Date().toISOString(), level: 'INFO', message: 'Spot Hold GRID initialized (0% Stop-Loss · waits for profitable grid exits)' },
    ]
  },
  {
    id: 'bot_dca_eth_02',
    name: 'ETH Martingale DCA Turbo',
    pair: 'ETH/USDT',
    strategy: 'DCA',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: new Date(Date.now() - 86400000 * 2).toISOString(),
    startedAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    lastActivityAt: new Date().toISOString(),
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    config: {
      investmentAmount: 7500,
      baseOrderSize: 500,
      safetyOrderSize: 1000,
      maxSafetyOrders: 4,
      priceDeviation: 0.5,
      takeProfitPercent: 0.8,
      stopLossPercent: 0,
    },
    logs: [
      { id: 'l4', timestamp: new Date().toISOString(), level: 'INFO', message: 'Spot Hold DCA strategy ready' }
    ]
  },
  {
    id: 'bot_rsi_sol_03',
    name: 'SOL Momentum RSI Sniper',
    pair: 'SOL/USDT',
    strategy: 'RSI_MOMENTUM',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: new Date(Date.now() - 86400000 * 1).toISOString(),
    startedAt: new Date(Date.now() - 86400000 * 1).toISOString(),
    lastActivityAt: new Date().toISOString(),
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    config: {
      investmentAmount: 5000,
      rsiPeriod: 14,
      rsiBuyThreshold: 45,
      rsiSellThreshold: 56,
      takeProfitPercent: 0.8,
      stopLossPercent: 0,
    },
    logs: [
      { id: 'l6', timestamp: new Date().toISOString(), level: 'INFO', message: 'Spot Hold RSI strategy monitoring SOL/USDT' }
    ]
  },
  {
    id: 'bot_ai_adapt_04',
    name: 'AUVYQ Gemini Adaptive AI',
    pair: 'BTC/USDT',
    strategy: 'AI_ADAPTIVE',
    mode: 'PAPER',
    status: 'PAUSED',
    createdTime: new Date(Date.now() - 86400000 * 6).toISOString(),
    lastActivityAt: new Date(Date.now() - 86400000).toISOString(),
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    config: {
      investmentAmount: 10000,
      takeProfitPercent: 5.0,
      stopLossPercent: 0,
    },
    logs: [
      { id: 'l7', timestamp: new Date(Date.now() - 86400000).toISOString(), level: 'WARN', message: 'Bot paused by user.' }
    ]
  }
];

export const STORAGE_BACKUP_KEY = 'auvyq_backup_pre_step2_v1';
export const STORAGE_STEP3_BACKUP_KEY = 'auvyq_backup_pre_step3_v1';
export const STORAGE_STEP4_BACKUP_KEY = 'auvyq_backup_pre_step4_v1';

export interface LocalStorageBackupSnapshot {
  version: string;
  createdAt: string;
  data: Record<string, string | null>;
}

const BACKUP_TARGET_KEYS = [
  KEYS.PROFILE,
  KEYS.BOTS,
  KEYS.ORDERS,
  KEYS.DEMO_API_KEYS,
  KEYS.EXCHANGE_KEYS,
  KEYS.TICKERS,
  KEYS.MODE,
] as const;

/**
 * Removes duplicate/redundant old pre-upgrade backup bloat without ever touching live user keys
 * (PROFILE, BOTS, ORDERS, TEST_WALLET, EXCHANGE_KEYS, DEMO_API_KEYS, TICKERS, MODE).
 */
function reclaimRedundantLocalStorageSpace(aggressiveBackupPrune: boolean = false): void {
  if (typeof localStorage === 'undefined') return;
  try {
    // 1. Prune older superseded backups if newer step backups exist
    const hasStep4 = Boolean(localStorage.getItem(STORAGE_STEP4_BACKUP_KEY));
    const hasStep3 = Boolean(localStorage.getItem(STORAGE_STEP3_BACKUP_KEY));
    if (hasStep4 || hasStep3) {
      localStorage.removeItem(STORAGE_BACKUP_KEY);
    }
    if (hasStep4) {
      localStorage.removeItem(STORAGE_STEP3_BACKUP_KEY);
    }

    // 2. Trim isolated test wallet backups to latest 2 snapshots if oversized
    const testBackupsRaw = localStorage.getItem(TEST_WALLET_KEYS.BACKUPS);
    if (testBackupsRaw && testBackupsRaw.length > 100_000) {
      try {
        const parsed = JSON.parse(testBackupsRaw);
        if (Array.isArray(parsed) && parsed.length > 2) {
          localStorage.setItem(TEST_WALLET_KEYS.BACKUPS, JSON.stringify(parsed.slice(0, 2)));
        }
      } catch {
        localStorage.removeItem(TEST_WALLET_KEYS.BACKUPS);
      }
    }

    // 3. In emergency quota recovery, remove old pre-step snapshots so live state can persist
    if (aggressiveBackupPrune) {
      localStorage.removeItem(STORAGE_BACKUP_KEY);
      localStorage.removeItem(STORAGE_STEP3_BACKUP_KEY);
      localStorage.removeItem(STORAGE_STEP4_BACKUP_KEY);
    }
  } catch {
    // ignore cleanup failures
  }
}

function safeSetItem(
  key: string,
  primaryValue: string,
  tighterFallbacks: Array<() => string> = []
): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(key, primaryValue);
    return true;
  } catch {
    reclaimRedundantLocalStorageSpace(false);
    try {
      localStorage.setItem(key, primaryValue);
      return true;
    } catch {
      for (const buildFallback of tighterFallbacks) {
        try {
          const val = buildFallback();
          localStorage.setItem(key, val);
          return true;
        } catch {
          // continue trying tighter compaction
        }
      }
      // Emergency prune of redundant pre-step backup keys, then retry tightest payload
      reclaimRedundantLocalStorageSpace(true);
      const lastFallback = tighterFallbacks[tighterFallbacks.length - 1];
      if (lastFallback) {
        try {
          localStorage.setItem(key, lastFallback());
          return true;
        } catch {
          // do not crash live execution on browser quota exhaustion
        }
      }
      return false;
    }
  }
}

export function compactProfileForStorage(
  profile: UserProfile,
  maxLedgerPerMode: number = 200,
  maxKeysPerMode: number = 600,
  deduplicateHoldings: boolean = true
): UserProfile {
  if (!profile.wallets) return profile;
  const compactedWallets: Partial<Record<Mode, WalletAccount>> = {};
  const compactedHoldings: Partial<Record<Mode, UserProfile['spotHoldings'] extends infer _ ? any : any>> = {};

  for (const mode of ['PAPER', 'DEMO', 'LIVE'] as Mode[]) {
    const w = profile.wallets[mode];
    if (w) {
      const maxHashes = maxKeysPerMode <= 50 ? 2500 : 10000;
      compactedWallets[mode] = compactWalletLedgerForStorage(w, maxLedgerPerMode, maxKeysPerMode, maxHashes);
    }
    if (!deduplicateHoldings && profile.spotHoldings?.[mode]) {
      compactedHoldings[mode] = profile.spotHoldings[mode];
    } else if (!w && profile.spotHoldings?.[mode]) {
      compactedHoldings[mode] = profile.spotHoldings[mode];
    }
  }

  return {
    ...profile,
    wallets: Object.keys(compactedWallets).length > 0 ? compactedWallets : profile.wallets,
    spotHoldings:
      Object.keys(compactedHoldings).length > 0
        ? compactedHoldings
        : deduplicateHoldings
          ? undefined
          : profile.spotHoldings,
  };
}

/**
 * Captures a non-destructive JSON snapshot of existing AUVYQ localStorage keys
 * while bounding oversized wallet ledgers inside the backup copy to prevent 5MB quota overflow.
 */
export function buildLocalStorageBackupSnapshot(
  version: string = 'step2_pre_fix_backup_v1'
): LocalStorageBackupSnapshot {
  const data: Record<string, string | null> = {};
  for (const key of BACKUP_TARGET_KEYS) {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
      if (raw && key === KEYS.EXCHANGE_KEYS) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const scrubbed = parsed.map((item) => {
              if (!item || typeof item !== 'object') return item;
              const k = typeof item.apiKey === 'string' ? item.apiKey.trim() : '';
              return {
                ...item,
                apiKey: k.length > 10 ? `${k.slice(0, 6)}...${k.slice(-4)}` : k ? '••••••' : '',
                apiSecret: item.apiSecret ? 'REDACTED_IN_BACKUP' : '',
              };
            });
            data[key] = JSON.stringify(scrubbed);
            continue;
          }
        } catch {
          data[key] = null;
          continue;
        }
      }
      if (raw && key === KEYS.PROFILE) {
        try {
          let parsed = JSON.parse(raw) as UserProfile;
          if (parsed && typeof parsed === 'object') {
            parsed = {
              ...parsed,
              tradingViewWebhookSecret: undefined,
              ...(parsed.notifications
                ? {
                    notifications: {
                      ...parsed.notifications,
                      telegramBotToken: '',
                      telegramWebhook: '',
                    },
                  }
                : {}),
            };
          }
          if (raw.length > 150_000) {
            data[key] = JSON.stringify(compactProfileForStorage(parsed, 50, 200, true));
          } else {
            data[key] = JSON.stringify(parsed);
          }
          continue;
        } catch {
          // fall through to safe null if profile backup cannot be scrubbed
          data[key] = null;
          continue;
        }
      }
      data[key] = raw;
    } catch {
      data[key] = null;
    }
  }
  return {
    version,
    createdAt: new Date().toISOString(),
    data,
  };
}

/**
 * Stores a non-destructive pre-Step-2 backup snapshot in localStorage if one does not already exist
 * (or when overwriteExisting is true), returning the snapshot without mutating live trading keys.
 */
export function createLocalStorageBackup(overwriteExisting: boolean = false): LocalStorageBackupSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const existing = localStorage.getItem(STORAGE_BACKUP_KEY);
    if (existing && !overwriteExisting) {
      return JSON.parse(existing) as LocalStorageBackupSnapshot;
    }
    // Skip redundant step2 copy if newer step3/step4 backup already exists unless explicitly requested
    if (!overwriteExisting && (localStorage.getItem(STORAGE_STEP4_BACKUP_KEY) || localStorage.getItem(STORAGE_STEP3_BACKUP_KEY))) {
      return null;
    }
    const snapshot = buildLocalStorageBackupSnapshot('step2_pre_fix_backup_v1');
    localStorage.setItem(STORAGE_BACKUP_KEY, JSON.stringify(snapshot));
    return snapshot;
  } catch {
    return null;
  }
}

/**
 * Stores a non-destructive pre-Step-3 backup snapshot in localStorage before execution engine updates
 * without mutating any existing user bots, wallets, holdings, or order history.
 */
export function createStep3LocalStorageBackup(overwriteExisting: boolean = false): LocalStorageBackupSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const existing = localStorage.getItem(STORAGE_STEP3_BACKUP_KEY);
    if (existing && !overwriteExisting) {
      return JSON.parse(existing) as LocalStorageBackupSnapshot;
    }
    if (!overwriteExisting && localStorage.getItem(STORAGE_STEP4_BACKUP_KEY)) {
      return null;
    }
    const snapshot = buildLocalStorageBackupSnapshot('step3_pre_execution_upgrade_v1');
    localStorage.setItem(STORAGE_STEP3_BACKUP_KEY, JSON.stringify(snapshot));
    return snapshot;
  } catch {
    return null;
  }
}

/**
 * Stores a non-destructive pre-Step-4 backup snapshot in localStorage before validation/test wallet init
 * without modifying any existing user wallet, bots, balances, holdings, or order history.
 */
export function createStep4LocalStorageBackup(overwriteExisting: boolean = false): LocalStorageBackupSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    // Always reclaim superseded step2/step3 duplicate backups so Step 4 has headroom
    localStorage.removeItem(STORAGE_BACKUP_KEY);
    localStorage.removeItem(STORAGE_STEP3_BACKUP_KEY);
    const existing = localStorage.getItem(STORAGE_STEP4_BACKUP_KEY);
    if (existing && !overwriteExisting && existing.length <= 600_000) {
      return JSON.parse(existing) as LocalStorageBackupSnapshot;
    }
    const snapshot = buildLocalStorageBackupSnapshot('step4_pre_validation_system_v1');
    safeSetItem(STORAGE_STEP4_BACKUP_KEY, JSON.stringify(snapshot));
    return snapshot;
  } catch {
    return null;
  }
}

export function exportLocalStorageSnapshot(): string {
  return JSON.stringify(buildLocalStorageBackupSnapshot(), null, 2);
}

const SEEDED_ORDERS: Order[] = [];

const SEEDED_DEMO_KEYS: DemoApiKey[] = [];

const SEEDED_EXCHANGE_KEYS: ExchangeKeyConfig[] = [];

function isLegacyDummyDemoKey(key: DemoApiKey | null | undefined): boolean {
  if (!key || typeof key !== 'object') return true;
  return (
    key.id === 'key_demo_01' &&
    key.apiKey === 'auv_demo_7f8a91b2c3d4e5f6g7h8i9j0'
  );
}

function isLegacyDummyExchangeKey(key: ExchangeKeyConfig | null | undefined): boolean {
  if (!key || typeof key !== 'object') return true;
  const apiKey = (key.apiKey || '').trim();
  const apiSecret = (key.apiSecret || '').trim();
  if (apiKey === 'vmPU...9kL2' || apiKey === 'by_test_88a91') return true;
  if (!key.isConnected && (apiKey.includes('...') || apiSecret.includes('••'))) return true;
  return false;
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

function normalizeBotLifecycleTimestamps(bot: BotModel): BotModel {
  const createdUtc = toUtcIso(bot.createdTime) ?? bot.createdTime;
  const startedUtc =
    toUtcIso(bot.startedAt) ??
    (bot.startedAt || (bot.status === 'RUNNING' ? createdUtc : undefined));
  const lastActivityUtc =
    toUtcIso(bot.lastActivityAt) ?? bot.lastActivityAt ?? getBotLastActivityIso(bot) ?? createdUtc;
  return {
    ...bot,
    createdTime: createdUtc,
    ...(startedUtc ? { startedAt: startedUtc } : {}),
    ...(lastActivityUtc ? { lastActivityAt: lastActivityUtc } : {}),
    logs: Array.isArray(bot.logs) ? bot.logs.filter(Boolean) : [],
    activeGridOrders: Array.isArray(bot.activeGridOrders) ? dedupeById(bot.activeGridOrders) : bot.activeGridOrders,
  };
}

function normalizeOrderTimestamps(ord: Order): Order {
  const ts = toUtcIso(ord.timestamp) ?? ord.timestamp;
  const entryTs = ord.entryTimestamp ? (toUtcIso(ord.entryTimestamp) ?? ord.entryTimestamp) : undefined;
  const exitTs = ord.exitTimestamp ? (toUtcIso(ord.exitTimestamp) ?? ord.exitTimestamp) : undefined;
  return {
    ...ord,
    timestamp: ts,
    ...(entryTs ? { entryTimestamp: entryTs } : {}),
    ...(exitTs ? { exitTimestamp: exitTs } : {}),
  };
}

export const storage = {
  createBackup: createLocalStorageBackup,
  createStep3Backup: createStep3LocalStorageBackup,
  createStep4Backup: createStep4LocalStorageBackup,
  exportSnapshot: exportLocalStorageSnapshot,

  getTestWalletState(): IsolatedTestWalletState | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(TEST_WALLET_KEYS.STATE);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as IsolatedTestWalletState;
      if (!parsed || parsed.walletId !== 'TEST_WALLET_100' || !parsed.wallet) return null;
      return {
        ...parsed,
        bots: dedupeById(parsed.bots || []).map(normalizeBotLifecycleTimestamps),
        orders: dedupeById(parsed.orders || []).map(normalizeOrderTimestamps),
      };
    } catch {
      return null;
    }
  },

  saveTestWalletState(state: IsolatedTestWalletState): void {
    if (typeof localStorage === 'undefined') return;
    const sanitized: IsolatedTestWalletState = {
      ...state,
      bots: dedupeById(state.bots || []),
      orders: dedupeById(state.orders || []),
      wallet: compactWalletLedgerForStorage(state.wallet, 200, 600),
    };
    safeSetItem(TEST_WALLET_KEYS.STATE, JSON.stringify(sanitized), [
      () =>
        JSON.stringify({
          ...sanitized,
          wallet: compactWalletLedgerForStorage(state.wallet, 50, 200),
          bots: sanitized.bots.map((b) => ({ ...b, logs: (b.logs || []).slice(0, 15) })),
        }),
    ]);
  },

  getTestWalletBackups(): TestWalletHistoryBackup[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(TEST_WALLET_KEYS.BACKUPS);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveTestWalletBackups(backups: TestWalletHistoryBackup[]): void {
    safeSetItem(
      TEST_WALLET_KEYS.BACKUPS,
      JSON.stringify(backups.slice(0, 5)),
      [() => JSON.stringify(backups.slice(0, 2)), () => JSON.stringify(backups.slice(0, 1))]
    );
  },

  getProfile(): UserProfile {
    try {
      const data = localStorage.getItem(KEYS.PROFILE);
      if (!data) return DEFAULT_PROFILE;
      const parsed = JSON.parse(data);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return DEFAULT_PROFILE;
      const restoredHoldings = parsed.spotHoldings ? { ...parsed.spotHoldings } : {};
      if (parsed.wallets) {
        for (const m of ['PAPER', 'DEMO', 'LIVE'] as Mode[]) {
          if (!restoredHoldings[m] && parsed.wallets[m]?.holdings) {
            restoredHoldings[m] = parsed.wallets[m].holdings;
          }
        }
      }
      // Preserve legacy stored balances, wallets, holdings, and Futures config verbatim without mutating localStorage
      const hydratedTz = setActiveTimeZone(parsed.timezone || DEFAULT_PROFILE.timezone);
      return {
        ...DEFAULT_PROFILE,
        ...parsed,
        timezone: hydratedTz,
        spotHoldings: Object.keys(restoredHoldings).length > 0 ? restoredHoldings : parsed.spotHoldings,
        futuresPaperBalance:
          parsed.futuresPaperBalance !== undefined
            ? parsed.futuresPaperBalance
            : DEFAULT_PROFILE.futuresPaperBalance,
        futuresPaperInitialBalance:
          parsed.futuresPaperInitialBalance !== undefined
            ? parsed.futuresPaperInitialBalance
            : DEFAULT_PROFILE.futuresPaperInitialBalance,
        demoBalance: parsed.demoBalance !== undefined ? parsed.demoBalance : DEFAULT_PROFILE.demoBalance,
        liveBalance: parsed.liveBalance !== undefined ? parsed.liveBalance : DEFAULT_PROFILE.liveBalance,
        dailyLossProtection: {
          ...DEFAULT_PROFILE.dailyLossProtection,
          ...(parsed.dailyLossProtection || {}),
        },
        notifications: {
          ...DEFAULT_PROFILE.notifications,
          ...(parsed.notifications || {}),
        },
        autoSpotPilot: parsed.autoSpotPilot ?? DEFAULT_PROFILE.autoSpotPilot,
        autoFuturesPilot: parsed.autoFuturesPilot
          ? {
              ...parsed.autoFuturesPilot,
              leverage:
                parsed.autoFuturesPilot.leverage === 5 && !parsed.autoFuturesPilot.userSetLeverage
                  ? 3
                  : Math.max(1, Math.min(10, Number(parsed.autoFuturesPilot.leverage) || 3)),
            }
          : DEFAULT_PROFILE.autoFuturesPilot,
        emotionalFilter: {
          ...DEFAULT_PROFILE.emotionalFilter!,
          ...(parsed.emotionalFilter || {}),
        },
      };
    } catch {
      return DEFAULT_PROFILE;
    }
  },
  getMode(): Mode {
    try {
      const m = localStorage.getItem(KEYS.MODE);
      if (m === 'DEMO' || m === 'LIVE') return m;
      return 'DEMO';
    } catch {
      return 'DEMO';
    }
  },
  saveMode(mode: Mode): void {
    safeSetItem(KEYS.MODE, mode === 'LIVE' ? 'LIVE' : 'DEMO');
  },
  saveProfile(profile: UserProfile): void {
    if (profile.timezone) {
      setActiveTimeZone(profile.timezone);
    }
    const compactedPrimary = compactProfileForStorage(profile, 200, 600, true);
    safeSetItem(KEYS.PROFILE, JSON.stringify(compactedPrimary), [
      () => JSON.stringify(compactProfileForStorage(profile, 50, 200, true)),
      () => JSON.stringify(compactProfileForStorage(profile, 0, 50, true)),
    ]);
  },

  hasExplicitBotsState(): boolean {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(KEYS.BOTS) !== null;
    } catch {
      return false;
    }
  },
  getBots(): BotModel[] {
    try {
      const data = localStorage.getItem(KEYS.BOTS);
      const parsed = data ? JSON.parse(data) : SEEDED_BOTS;
      const rawList: BotModel[] = Array.isArray(parsed) ? parsed : SEEDED_BOTS;
      return dedupeById(rawList).map(normalizeBotLifecycleTimestamps);
    } catch {
      return SEEDED_BOTS;
    }
  },
  saveBots(bots: BotModel[]): void {
    const deduped = dedupeById(bots);
    const compactGridOrders = (orders: BotModel['activeGridOrders'], maxInactive: number, stripFillLevels: boolean) => {
      if (!orders) return orders;
      const active = orders.filter((o) => o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED');
      const inactive = orders.filter((o) => o.status !== 'OPEN' && o.status !== 'PARTIALLY_FILLED');
      const keptInactive = (maxInactive >= 0 ? inactive.slice(-maxInactive) : inactive).map((o) =>
        stripFillLevels ? { ...o, fillLevels: undefined } : o
      );
      return [...keptInactive, ...active];
    };

    safeSetItem(KEYS.BOTS, JSON.stringify(deduped), [
      () =>
        JSON.stringify(
          deduped.map((b) => ({
            ...b,
            logs: (b.logs || []).slice(0, 15),
            activeGridOrders: compactGridOrders(b.activeGridOrders, -1, true),
          }))
        ),
      () =>
        JSON.stringify(
          deduped.map((b) => ({
            ...b,
            logs: (b.logs || []).slice(0, 5),
            processedSignalKeys: (b.processedSignalKeys || []).slice(-100),
            activeGridOrders: compactGridOrders(b.activeGridOrders, 30, true),
          }))
        ),
      () =>
        JSON.stringify(
          deduped.map((b) => {
            const activePosIds = [b.openPosition?.id, b.openPosition?.entryOrderId, b.futuresPosition?.id].filter(Boolean) as string[];
            const allKeys = b.processedSignalKeys || [];
            const pinned = activePosIds.length > 0
              ? allKeys.filter((k) => activePosIds.some((id) => k.includes(id)))
              : [];
            const merged = Array.from(new Set([...pinned, ...allKeys.slice(-30)]));
            return {
              ...b,
              logs: (b.logs || []).slice(0, 2),
              processedSignalKeys: merged.length > 0 ? merged : undefined,
              activeGridOrders: compactGridOrders(b.activeGridOrders, 0, true),
            };
          })
        ),
    ]);
  },

  getOrders(): Order[] {
    try {
      const data = localStorage.getItem(KEYS.ORDERS);
      const parsed = data ? JSON.parse(data) : SEEDED_ORDERS;
      const list: Order[] = Array.isArray(parsed) ? parsed : SEEDED_ORDERS;
      return dedupeById(list).map(normalizeOrderTimestamps);
    } catch {
      return SEEDED_ORDERS;
    }
  },
  saveOrders(orders: Order[]): void {
    const deduped = dedupeById(orders);
    safeSetItem(KEYS.ORDERS, JSON.stringify(deduped), [
      () =>
        JSON.stringify(
          deduped.map((o, idx) =>
            idx < 100 ? o : { ...o, fillLevels: undefined, analysisSummary: undefined }
          )
        ),
      () =>
        JSON.stringify(
          deduped.slice(0, 500).map((o) => ({
            ...o,
            fillLevels: undefined,
            analysisSummary: undefined,
          }))
        ),
    ]);
  },
  clearOrders(): void {
    safeSetItem(KEYS.ORDERS, JSON.stringify([]));
  },

  getDemoApiKeys(): DemoApiKey[] {
    try {
      const data = localStorage.getItem(KEYS.DEMO_API_KEYS);
      if (!data) return SEEDED_DEMO_KEYS;
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return SEEDED_DEMO_KEYS;
      return parsed.filter((k) => !isLegacyDummyDemoKey(k));
    } catch {
      return SEEDED_DEMO_KEYS;
    }
  },
  saveDemoApiKeys(keys: DemoApiKey[]): void {
    safeSetItem(KEYS.DEMO_API_KEYS, JSON.stringify(keys));
  },

  getExchangeKeys(): ExchangeKeyConfig[] {
    try {
      const data = localStorage.getItem(KEYS.EXCHANGE_KEYS);
      if (!data) return SEEDED_EXCHANGE_KEYS;
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return SEEDED_EXCHANGE_KEYS;
      return parsed.filter((k) => !isLegacyDummyExchangeKey(k));
    } catch {
      return SEEDED_EXCHANGE_KEYS;
    }
  },
  saveExchangeKeys(keys: ExchangeKeyConfig[]): void {
    safeSetItem(KEYS.EXCHANGE_KEYS, JSON.stringify(keys));
  },

  resetPaperBalance(amount: number = 50000): UserProfile {
    const profile = this.getProfile();
    profile.paperBalance = amount;
    profile.initialPaperBalance = amount;
    this.saveProfile(profile);
    return profile;
  },

  resetDemoBalance(amount: number = 0): UserProfile {
    const profile = this.getProfile();
    profile.demoBalance = amount;
    this.saveProfile(profile);
    return profile;
  },

  getTickers(): CryptoTicker[] {
    try {
      const data = localStorage.getItem(KEYS.TICKERS);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
      return INITIAL_TICKERS;
    } catch {
      return INITIAL_TICKERS;
    }
  },

  saveTickers(tickers: CryptoTicker[]): void {
    safeSetItem(KEYS.TICKERS, JSON.stringify(tickers), [
      () =>
        JSON.stringify(
          tickers.map((t) => ({
            ...t,
            sparkline: (t.sparkline || []).slice(-12),
          }))
        ),
    ]);
  },

  addTicker(ticker: CryptoTicker): CryptoTicker[] {
    const current = this.getTickers();
    const existingIndex = current.findIndex(t => t.symbol === ticker.symbol);
    let updated: CryptoTicker[];
    if (existingIndex >= 0) {
      updated = [...current];
      updated[existingIndex] = ticker;
    } else {
      updated = [...current, ticker];
    }
    this.saveTickers(updated);
    return updated;
  },

  removeTicker(symbol: string): CryptoTicker[] {
    const current = this.getTickers();
    // Keep at least one ticker
    if (current.length <= 1) return current;
    const updated = current.filter(t => t.symbol !== symbol);
    this.saveTickers(updated);
    return updated;
  },

  getAiChatHistory(uid?: string): AiChatMessage[] {
    try {
      if (typeof localStorage === 'undefined') return [];
      const key = uid ? `${KEYS.AI_CHAT}_${uid}` : KEYS.AI_CHAT;
      const raw = localStorage.getItem(key) ?? (uid ? localStorage.getItem(KEYS.AI_CHAT) : null);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter(
            (m) =>
              m &&
              typeof m.id === 'string' &&
              m.id !== 'msg_welcome' &&
              typeof m.content === 'string'
          )
        : [];
    } catch {
      return [];
    }
  },

  saveAiChatHistory(messages: AiChatMessage[], uid?: string): void {
    if (typeof localStorage === 'undefined') return;
    const key = uid ? `${KEYS.AI_CHAT}_${uid}` : KEYS.AI_CHAT;
    const bounded = (messages || [])
      .filter((m) => m && typeof m.id === 'string' && m.id !== 'msg_welcome')
      .slice(-80);
    safeSetItem(key, JSON.stringify(bounded), [
      () => JSON.stringify(bounded.slice(-40)),
      () => JSON.stringify(bounded.slice(-20)),
    ]);
  },

  getAiChatResetAt(uid?: string): string {
    try {
      if (typeof localStorage === 'undefined') return '';
      const key = uid ? `${KEYS.AI_CHAT_RESET}_${uid}` : KEYS.AI_CHAT_RESET;
      return localStorage.getItem(key) ?? '';
    } catch {
      return '';
    }
  },

  saveAiChatResetAt(isoTimestamp: string, uid?: string): void {
    if (typeof localStorage === 'undefined') return;
    const key = uid ? `${KEYS.AI_CHAT_RESET}_${uid}` : KEYS.AI_CHAT_RESET;
    safeSetItem(key, isoTimestamp);
  },

  getDeletedOrderIds(uid?: string): Set<string> {
    try {
      if (typeof localStorage === 'undefined') return new Set<string>();
      const out = new Set<string>();
      const baseRaw = localStorage.getItem(KEYS.DELETED_ORDER_IDS);
      if (baseRaw) {
        const parsed = JSON.parse(baseRaw);
        if (Array.isArray(parsed)) parsed.forEach((id) => typeof id === 'string' && id && out.add(id));
      }
      if (uid) {
        const scopedRaw = localStorage.getItem(`${KEYS.DELETED_ORDER_IDS}_${uid}`);
        if (scopedRaw) {
          const parsed = JSON.parse(scopedRaw);
          if (Array.isArray(parsed)) parsed.forEach((id) => typeof id === 'string' && id && out.add(id));
        }
      }
      return out;
    } catch {
      return new Set<string>();
    }
  },

  addDeletedOrderIds(ids: string[], uid?: string): void {
    if (typeof localStorage === 'undefined' || !Array.isArray(ids) || ids.length === 0) return;
    const cleanIds = ids.filter((id) => typeof id === 'string' && id.length > 0);
    if (cleanIds.length === 0) return;
    const key = uid ? `${KEYS.DELETED_ORDER_IDS}_${uid}` : KEYS.DELETED_ORDER_IDS;
    const existing = this.getDeletedOrderIds(uid);
    cleanIds.forEach((id) => existing.add(id));
    const bounded = Array.from(existing).slice(-1500);
    safeSetItem(key, JSON.stringify(bounded));
  },

  getDeletedBotIds(uid?: string): Set<string> {
    try {
      if (typeof localStorage === 'undefined') return new Set<string>();
      const out = new Set<string>();
      const baseRaw = localStorage.getItem(KEYS.DELETED_BOT_IDS);
      if (baseRaw) {
        const parsed = JSON.parse(baseRaw);
        if (Array.isArray(parsed)) parsed.forEach((id) => typeof id === 'string' && id && out.add(id));
      }
      if (uid) {
        const scopedRaw = localStorage.getItem(`${KEYS.DELETED_BOT_IDS}_${uid}`);
        if (scopedRaw) {
          const parsed = JSON.parse(scopedRaw);
          if (Array.isArray(parsed)) parsed.forEach((id) => typeof id === 'string' && id && out.add(id));
        }
      }
      return out;
    } catch {
      return new Set<string>();
    }
  },

  addDeletedBotIds(ids: string[], uid?: string): void {
    if (typeof localStorage === 'undefined' || !Array.isArray(ids) || ids.length === 0) return;
    const cleanIds = ids.filter((id) => typeof id === 'string' && id.length > 0);
    if (cleanIds.length === 0) return;
    const targetKeys = uid ? [KEYS.DELETED_BOT_IDS, `${KEYS.DELETED_BOT_IDS}_${uid}`] : [KEYS.DELETED_BOT_IDS];
    for (const key of targetKeys) {
      const existing = new Set<string>();
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) parsed.forEach((id) => typeof id === 'string' && id && existing.add(id));
        }
      } catch {
        // ignore parse errors
      }
      cleanIds.forEach((id) => existing.add(id));
      const bounded = Array.from(existing).slice(-500);
      safeSetItem(key, JSON.stringify(bounded));
    }
  },

  removeDeletedBotIds(ids: string[], uid?: string): void {
    if (typeof localStorage === 'undefined' || !Array.isArray(ids) || ids.length === 0) return;
    const removeSet = new Set(ids.filter((id) => typeof id === 'string' && id.length > 0));
    if (removeSet.size === 0) return;
    const targetKeys = uid ? [KEYS.DELETED_BOT_IDS, `${KEYS.DELETED_BOT_IDS}_${uid}`] : [KEYS.DELETED_BOT_IDS];
    for (const key of targetKeys) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) continue;
        const next = parsed.filter((id) => typeof id === 'string' && !removeSet.has(id));
        safeSetItem(key, JSON.stringify(next));
      } catch {
        // ignore
      }
    }
  },

  getHistoryClearedMap(uid?: string): Partial<Record<'ALL' | Mode, number>> {
    try {
      if (typeof localStorage === 'undefined') return {};
      const merged: Partial<Record<'ALL' | Mode, number>> = {};
      const readKey = (k: string) => {
        const raw = localStorage.getItem(k);
        if (!raw) return;
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object') return;
        (['ALL', 'PAPER', 'DEMO', 'LIVE'] as const).forEach((scope) => {
          const val = Number(parsed[scope]);
          if (Number.isFinite(val) && val > 0) {
            merged[scope] = Math.max(merged[scope] || 0, val);
          }
        });
      };
      readKey(KEYS.HISTORY_CLEARED_AT);
      if (uid) readKey(`${KEYS.HISTORY_CLEARED_AT}_${uid}`);
      return merged;
    } catch {
      return {};
    }
  },

  saveHistoryClearedAt(scope: 'ALL' | Mode, epochMs: number, uid?: string): void {
    if (typeof localStorage === 'undefined' || !Number.isFinite(epochMs) || epochMs <= 0) return;
    const key = uid ? `${KEYS.HISTORY_CLEARED_AT}_${uid}` : KEYS.HISTORY_CLEARED_AT;
    const cur = this.getHistoryClearedMap(uid);
    const next = { ...cur, [scope]: Math.max(cur[scope] || 0, epochMs) };
    safeSetItem(key, JSON.stringify(next));
  },
};

