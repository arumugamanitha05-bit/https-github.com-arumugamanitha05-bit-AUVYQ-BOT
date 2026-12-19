import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_BACKUP_KEY,
  STORAGE_STEP3_BACKUP_KEY,
  createLocalStorageBackup,
  createStep3LocalStorageBackup,
  exportLocalStorageSnapshot,
  storage,
} from './storage';
import {
  createWalletAccount,
  adjustWalletCash,
  compactWalletLedgerForStorage,
  reconcileWalletAccount,
} from './walletAccountingEngine';
import { BotModel, Order, UserProfile } from '../types/trading';

function installMockLocalStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  const mockStorage = {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    get length() {
      return store.size;
    },
  };
  (globalThis as any).localStorage = mockStorage;
  return store;
}

test('Step 2 Req 15 & 16: Order history is never auto-deleted and historical wallet balances & Futures records remain unchanged', () => {
  const legacyOrders: Order[] = [
    {
      id: 'ord_legacy_1',
      botId: 'bot_legacy_spot',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'LIMIT',
      price: 69000,
      amount: 0.01,
      total: 690,
      fee: 0.69,
      status: 'FILLED',
      timestamp: '2026-11-01T10:00:00Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'ENTRY',
    },
    {
      id: 'ord_legacy_2',
      botId: 'bot_legacy_fut',
      symbol: 'ETH/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 2600,
      amount: 0.1,
      total: 260,
      fee: 0.26,
      status: 'FILLED',
      timestamp: '2026-11-02T12:00:00Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 14.5,
    },
  ];

  const legacyProfile: UserProfile = {
    name: 'Legacy Trader',
    email: 'legacy@auvyq.io',
    paperBalance: 41234.56,
    demoBalance: 19876.54,
    liveBalance: 5432.10,
    initialPaperBalance: 50000,
    panicKillSwitchActive: false,
    maxDailyLossLimit: 5,
    stopLossDefault: 2.5,
    dailyLossProtection: {
      enabled: true,
      maxLossesPerDay: 3,
      currentDayLosses: 2,
      consecutiveLosses: 2,
      consecutiveLossLimit: 3,
      autoPauseBots: true,
      lastLossDate: '2026-11-18',
      isCircuitBreakerTripped: false,
    },
    notifications: {
      tradeExecuted: true,
      stopLossTriggered: true,
      botErrorAlert: true,
      dailyPnLSummary: true,
      soundEnabled: false,
    },
    theme: 'dark',
  };

  const legacyBots: BotModel[] = [
    {
      id: 'bot_legacy_fut',
      name: 'Legacy Futures Audit Bot',
      pair: 'ETH/USDT',
      strategy: 'FUTURES_GRID',
      mode: 'PAPER',
      status: 'PAUSED',
      createdTime: '2026-11-01T08:00:00Z',
      totalPnL: 14.5,
      pnlPercent: 2.9,
      winCount: 1,
      lossCount: 0,
      tradesExecuted: 1,
      activeOrdersCount: 0,
      config: { investmentAmount: 500, leverage: 5, futuresSide: 'LONG', marginType: 'ISOLATED' },
      logs: [],
    },
  ];

  const store = installMockLocalStorage({
    auvyq_orders_v1: JSON.stringify(legacyOrders),
    auvyq_user_profile_v1: JSON.stringify(legacyProfile),
    auvyq_bots_v1: JSON.stringify(legacyBots),
  });

  // No purge/upgrade flags exist in storage: reading must NEVER clear orders or overwrite balances/configs
  const loadedOrders = storage.getOrders();
  const loadedProfile = storage.getProfile();
  const loadedBots = storage.getBots();

  assert.equal(loadedOrders.length, 2, 'Order history must not be automatically deleted when storage flags are missing');
  assert.equal(loadedOrders[0].id, 'ord_legacy_1');
  assert.equal(loadedOrders[1].id, 'ord_legacy_2');

  assert.equal(loadedProfile.paperBalance, 41234.56, 'Historical paperBalance must remain unchanged');
  assert.equal(loadedProfile.demoBalance, 19876.54, 'Historical demoBalance must remain unchanged');
  assert.equal(loadedProfile.liveBalance, 5432.10, 'Historical liveBalance must remain unchanged');

  assert.equal(loadedBots.length, 1);
  assert.equal(loadedBots[0].strategy, 'FUTURES_GRID', 'Legacy Futures bot configuration must be preserved');
  assert.equal(loadedBots[0].config.leverage, 5);

  // Creating Step 2 and Step 3 backups & export must preserve all keys without altering live data
  const backup = createLocalStorageBackup();
  assert.ok(backup);
  assert.ok(store.has(STORAGE_BACKUP_KEY));
  const step3Backup = createStep3LocalStorageBackup();
  assert.ok(step3Backup);
  assert.ok(store.has(STORAGE_STEP3_BACKUP_KEY));
  const exportedJson = exportLocalStorageSnapshot();
  assert.ok(exportedJson.includes('41234.56'));
  assert.ok(exportedJson.includes('ord_legacy_1'));
  assert.equal(storage.getOrders().length, 2);
});

test('compactWalletLedgerForStorage bounds ledger size while preserving exact reconciliation', () => {
  let wallet = createWalletAccount('PAPER', 10000);
  for (let i = 0; i < 650; i++) {
    const res = adjustWalletCash(wallet, {
      amountDelta: i % 2 === 0 ? 1.25 : -0.5,
      note: `step_${i}`,
      idempotencyKey: `key_${i}`,
    });
    assert.equal(res.ok, true);
    wallet = res.wallet;
  }
  assert.ok(wallet.ledger.length > 200);

  const compacted = compactWalletLedgerForStorage(wallet, 200, 300);
  assert.ok(compacted.ledger.length <= 200);
  assert.ok(compacted.appliedTransactionKeys.length <= 300);

  const report = reconcileWalletAccount({ wallet: compacted, tickers: [] });
  assert.equal(report.status, 'RECONCILED');
  assert.equal(report.discrepancies.filter((d) => d.severity === 'ERROR').length, 0);
});

test('storage.saveProfile recovers cleanly from QuotaExceededError without losing user balances or holdings', () => {
  let wallet = createWalletAccount('PAPER', 25000);
  for (let i = 0; i < 300; i++) {
    const res = adjustWalletCash(wallet, {
      amountDelta: 0.1,
      note: `entry_${i}_${'X'.repeat(60)}`,
      idempotencyKey: `q_key_${i}`,
    });
    wallet = res.wallet;
  }

  const profile: UserProfile = {
    name: 'Quota Test Trader',
    email: 'quota@auvyq.io',
    paperBalance: wallet.availableUsdt,
    demoBalance: 32450.2,
    liveBalance: 12500,
    initialPaperBalance: 25000,
    wallets: { PAPER: wallet },
    spotHoldings: {
      PAPER: {
        BTC: { asset: 'BTC', available: 0.25, reserved: 0, freeQuantity: 0.25, lockedQuantity: 0, totalQuantity: 0.25, averageCostBasis: 65000 },
      },
    },
    panicKillSwitchActive: false,
    maxDailyLossLimit: 5,
    stopLossDefault: 2.5,
    dailyLossProtection: {
      enabled: true,
      maxLossesPerDay: 3,
      currentDayLosses: 0,
      consecutiveLosses: 0,
      consecutiveLossLimit: 3,
      autoPauseBots: true,
      lastLossDate: '2026-11-19',
      isCircuitBreakerTripped: false,
    },
    notifications: {
      tradeExecuted: true,
      stopLossTriggered: true,
      botErrorAlert: true,
      dailyPnLSummary: true,
      soundEnabled: false,
    },
    theme: 'dark',
  };

  // Install a quota-limited localStorage mock (35 KB cap) pre-filled with 28 KB of superseded backups
  const store = new Map<string, string>([
    [STORAGE_BACKUP_KEY, 'B'.repeat(14_000)],
    [STORAGE_STEP3_BACKUP_KEY, 'C'.repeat(14_000)],
  ]);
  const maxBytes = 35_000;
  const totalBytes = () => Array.from(store.values()).reduce((sum, v) => sum + v.length, 0);

  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const nextTotal = totalBytes() - (store.get(k)?.length ?? 0) + v.length;
      if (nextTotal > maxBytes) {
        const err = new Error("Failed to execute 'setItem' on 'Storage': Setting the value exceeded the quota.");
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  };

  // Must not throw QuotaExceededError
  assert.doesNotThrow(() => storage.saveProfile(profile));

  const reloaded = storage.getProfile();
  assert.equal(reloaded.name, 'Quota Test Trader');
  assert.equal(reloaded.paperBalance, wallet.availableUsdt);
  assert.ok(reloaded.wallets?.PAPER);
  assert.equal(reloaded.wallets!.PAPER!.totalCash, wallet.totalCash);
  assert.equal(store.has(STORAGE_BACKUP_KEY), false);
});

test('storage.saveBots recovers cleanly from QuotaExceededError while keeping all bots and OPEN grid orders', () => {
  const openGrid = {
    id: 'open_grid_1',
    side: 'BUY' as const,
    type: 'LIMIT' as const,
    price: 62000,
    amount: 0.01,
    total: 620,
    status: 'OPEN' as const,
    createdAt: '2026-11-19T00:00:00Z',
  };
  const inactiveGrid = Array.from({ length: 400 }, (_, i) => ({
    id: `hist_grid_${i}`,
    side: 'SELL' as const,
    type: 'LIMIT' as const,
    price: 65000 + i,
    amount: 0.01,
    total: 650,
    status: 'FILLED' as const,
    createdAt: '2026-11-19T00:00:00Z',
    fillLevels: Array.from({ length: 10 }, () => ({ price: 65000, quantity: 0.001, notional: 65 })),
  }));
  const heavyBot: BotModel = {
    id: 'bot_heavy_grid',
    name: 'Heavy Grid Bot',
    pair: 'BTC/USDT',
    strategy: 'GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-19T00:00:00Z',
    totalPnL: 120,
    pnlPercent: 12,
    winCount: 15,
    lossCount: 2,
    tradesExecuted: 17,
    activeOrdersCount: 1,
    config: { investmentAmount: 1000, lowerPrice: 60000, upperPrice: 70000, gridCount: 10, stopLossPercent: 0 },
    activeGridOrders: [...inactiveGrid, openGrid],
    logs: Array.from({ length: 50 }, (_, i) => ({
      id: `log_${i}`,
      timestamp: '00:00:00',
      level: 'INFO' as const,
      message: `Log_${i}_${'M'.repeat(120)}`,
    })),
  };

  const store = new Map<string, string>([
    [STORAGE_BACKUP_KEY, 'X'.repeat(15_000)],
  ]);
  const maxBytes = 40_000;
  const totalBytes = () => Array.from(store.values()).reduce((sum, v) => sum + v.length, 0);

  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const nextTotal = totalBytes() - (store.get(k)?.length ?? 0) + v.length;
      if (nextTotal > maxBytes) {
        const err = new Error("Failed to execute 'setItem' on 'Storage': Setting the value of 'auvyq_bots_v1' exceeded the quota.");
        err.name = 'QuotaExceededError';
        throw err;
      }
      store.set(k, v);
    },
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  };

  assert.doesNotThrow(() => storage.saveBots([heavyBot]));
  const reloadedBots = storage.getBots();
  assert.equal(reloadedBots.length, 1);
  assert.equal(reloadedBots[0].id, 'bot_heavy_grid');
  assert.ok(reloadedBots[0].activeGridOrders?.some((o) => o.id === 'open_grid_1' && o.status === 'OPEN'));
});

test('storage.saveAiChatHistory persists AI conversations per user across refreshes and tracks resetAt', () => {
  installMockLocalStorage();
  const uid = 'uid_chat_user_1';

  const conversation = [
    {
      id: 'msg_welcome',
      role: 'assistant' as const,
      content: 'Welcome!',
      timestamp: '10:00 AM',
    },
    {
      id: 'usr_100',
      role: 'user' as const,
      content: 'Audit my BTC grid bot',
      timestamp: '10:01 AM',
      createdAtIso: '2026-11-20T10:01:00.000Z',
    },
    {
      id: 'ast_101',
      role: 'assistant' as const,
      content: 'Your BTC grid bot is healthy.',
      timestamp: '10:01 AM',
      createdAtIso: '2026-11-20T10:01:02.000Z',
      sentiment: 'BULLISH' as const,
    },
  ];

  storage.saveAiChatHistory(conversation, uid);
  const loaded = storage.getAiChatHistory(uid);
  assert.equal(loaded.length, 2, 'Welcome placeholder should be stripped while user/assistant turns persist');
  assert.equal(loaded[0].id, 'usr_100');
  assert.equal(loaded[1].id, 'ast_101');

  // Explicit reset clears user history cleanly without throwing
  const resetIso = '2026-11-20T10:05:00.000Z';
  storage.saveAiChatResetAt(resetIso, uid);
  storage.saveAiChatHistory([], uid);
  assert.equal(storage.getAiChatHistory(uid).length, 0);
  assert.equal(storage.getAiChatResetAt(uid), resetIso);
});

test('Demo & Live default balances are 0 and legacy dummy Exchange/Demo keys are filtered out while real keys persist', () => {
  installMockLocalStorage({
    auvyq_demo_api_keys_v1: JSON.stringify([
      {
        id: 'key_demo_01',
        name: 'Python Trading Script Key',
        apiKey: 'auv_demo_7f8a91b2c3d4e5f6g7h8i9j0',
        apiSecret: 'sec_8f7e6d5c4b3a2f1e0d9c8b7a6f5e4d3c2b1a',
        permissions: ['READ', 'TRADE'],
        createdAt: '2026-11-01',
        lastUsed: 'Just now',
      },
      {
        id: 'key_demo_user_1',
        name: 'User Real Script Key',
        apiKey: 'auv_demo_user_custom_1234567890abcdef',
        apiSecret: 'sec_custom_9876543210fedcba',
        permissions: ['READ', 'TRADE'],
        createdAt: '2026-12-01',
        lastUsed: 'Never',
      },
    ]),
    auvyq_exchange_keys_v1: JSON.stringify([
      {
        exchangeId: 'binance',
        name: 'Binance Production (Add API Key)',
        apiKey: 'vmPU...9kL2',
        apiSecret: '••••••••••••••••••••••••••••••••',
        isConnected: false,
        isTestnet: false,
        ipWhitelist: [],
        lastValidated: 'Not configured',
      },
      {
        exchangeId: 'bybit',
        name: 'Bybit Testnet (Add API Key)',
        apiKey: 'by_test_88a91',
        apiSecret: '••••••••••••••••••••••••••••••••',
        isConnected: false,
        isTestnet: true,
        ipWhitelist: [],
        lastValidated: 'Not configured',
      },
      {
        exchangeId: 'binance',
        name: 'User Live Account',
        apiKey: 'RealBinanceKey1234567890abcdef',
        apiSecret: 'RealBinanceSecret1234567890abcdef',
        isConnected: true,
        isTestnet: false,
        ipWhitelist: [],
        lastValidated: 'Verified',
      },
    ]),
  });

  const freshDemoKeys = storage.getDemoApiKeys();
  assert.equal(freshDemoKeys.length, 1);
  assert.equal(freshDemoKeys[0].id, 'key_demo_user_1');

  const freshExchangeKeys = storage.getExchangeKeys();
  assert.equal(freshExchangeKeys.length, 1);
  assert.equal(freshExchangeKeys[0].name, 'User Live Account');

  installMockLocalStorage();
  const defaultProf = storage.getProfile();
  assert.equal(defaultProf.demoBalance, 0);
  assert.equal(defaultProf.liveBalance, 0);
  assert.equal(storage.getDemoApiKeys().length, 0);
  assert.equal(storage.getExchangeKeys().length, 0);
});

test('storage deletedBotIds tombstones persist across refreshes and support scoped removal', () => {
  installMockLocalStorage();
  const uid = 'gVC4JTsv4ATlX6To8pJmQb3SqVR2';

  storage.addDeletedBotIds(['bot_grid_btc_01', 'bot_paper_2'], uid);
  const loadedGlobal = storage.getDeletedBotIds();
  const loadedScoped = storage.getDeletedBotIds(uid);

  assert.equal(loadedGlobal.has('bot_grid_btc_01'), true);
  assert.equal(loadedGlobal.has('bot_paper_2'), true);
  assert.equal(loadedScoped.has('bot_grid_btc_01'), true);
  assert.equal(loadedScoped.has('bot_paper_2'), true);

  storage.removeDeletedBotIds(['bot_grid_btc_01'], uid);
  const afterRemove = storage.getDeletedBotIds(uid);
  assert.equal(afterRemove.has('bot_grid_btc_01'), false);
  assert.equal(afterRemove.has('bot_paper_2'), true);
});

test('storage.hasExplicitBotsState distinguishes fresh new desktop fallback from explicit saveBots([])', () => {
  installMockLocalStorage();
  assert.equal(storage.hasExplicitBotsState(), false);
  const seeded = storage.getBots();
  assert.ok(seeded.length > 0);
  assert.equal(storage.hasExplicitBotsState(), false);

  storage.saveBots([]);
  assert.equal(storage.hasExplicitBotsState(), true);
  assert.deepEqual(storage.getBots(), []);
});

