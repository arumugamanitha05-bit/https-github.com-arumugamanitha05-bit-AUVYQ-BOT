import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BotModel,
  CryptoTicker,
  Order,
  OrderBookSnapshot,
  UserProfile,
} from '../types/trading';
import {
  STORAGE_STEP4_BACKUP_KEY,
  TEST_WALLET_KEYS,
  createStep4LocalStorageBackup,
  storage,
} from './storage';
import {
  TEST_BOT_A_ALLOCATION_USDT,
  TEST_BOT_A_ID,
  TEST_BOT_B_ALLOCATION_USDT,
  TEST_BOT_B_ID,
  TEST_WALLET_INITIAL_USDT,
  TEST_WALLET_UNALLOCATED_RESERVE_USDT,
  clearTestWalletSafetyPause,
  createInitialIsolatedTestWallet,
  evaluateTestWalletTick,
  getTestWalletCapitalBreakdown,
  loadOrCreateIsolatedTestWallet,
  resetIsolatedTestWallet,
  toggleTestWalletBot,
  updateTestWalletBotConfig,
  validateTestBotBuyAllocation,
} from './testWalletService';
import {
  addDec,
  executeSpotBuy,
  mulDec,
  roundDec,
} from './walletAccountingEngine';

const NOW_MS = Date.UTC(2026, 10, 18, 12, 0, 0);
const NOW_DATE = new Date(NOW_MS);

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

function makeLiveTicker(symbol: string, price: number): CryptoTicker {
  const [baseAsset = 'BTC', quoteAsset = 'USDT'] = symbol.split('/');
  return {
    symbol,
    baseAsset,
    quoteAsset,
    name: baseAsset,
    price,
    change24h: -2.0,
    high24h: price * 1.05,
    low24h: price * 0.95,
    volume24h: 10_000_000,
    sparkline: [price * 1.01, price, price, price],
    timestamp: NOW_MS,
    updatedAt: NOW_DATE.toISOString(),
    source: 'BINANCE_LIVE',
    isSynthetic: false,
  };
}

function makeLiveOrderBook(symbol: string, bestBid: number, bestAsk: number): OrderBookSnapshot {
  const binanceSym = symbol.replace('/', '').toUpperCase();
  const spread = roundDec(bestAsk - bestBid, 8);
  const midPrice = roundDec((bestAsk + bestBid) / 2, 8);
  const spreadPct = midPrice > 0 ? roundDec((spread / midPrice) * 100, 4) : 0;
  return {
    symbol: binanceSym,
    bids: [
      { price: bestBid, quantity: 10, totalUsdt: bestBid * 10 },
      { price: bestBid * 0.999, quantity: 20, totalUsdt: bestBid * 0.999 * 20 },
    ],
    asks: [
      { price: bestAsk, quantity: 10, totalUsdt: bestAsk * 10 },
      { price: bestAsk * 1.001, quantity: 20, totalUsdt: bestAsk * 1.001 * 20 },
    ],
    bestBid,
    bestAsk,
    spread,
    midPrice,
    spreadPct,
    bidLiquidityUsdt: bestBid * 30,
    askLiquidityUsdt: bestAsk * 30,
    imbalancePct: 0,
    biggestBidWall: { price: bestBid * 0.999, quantity: 20, totalUsdt: bestBid * 0.999 * 20 },
    biggestAskWall: { price: bestAsk * 1.001, quantity: 20, totalUsdt: bestAsk * 1.001 * 20 },
    lastUpdateId: 777,
    source: 'BINANCE_LIVE',
    timestamp: NOW_MS,
  };
}

test('Step 4 Test 14: Isolated $100 TEST WALLET creation leaves main user wallet/bots/orders untouched and generates 0 auto-trades', () => {
  const userProfile: Partial<UserProfile> = {
    name: 'Existing User',
    email: 'user@auvyq.io',
    paperBalance: 42123.45,
    demoBalance: 18500,
    liveBalance: 9100,
    initialPaperBalance: 50000,
  };
  const userBots: BotModel[] = [
    {
      id: 'user_main_bot_1',
      name: 'User Main Bot',
      pair: 'BTC/USDT',
      strategy: 'GRID',
      mode: 'PAPER',
      status: 'RUNNING',
      createdTime: NOW_DATE.toISOString(),
      totalPnL: 120.5,
      pnlPercent: 2.4,
      winCount: 4,
      lossCount: 1,
      tradesExecuted: 5,
      activeOrdersCount: 0,
      config: { investmentAmount: 5000 },
      logs: [],
    },
  ];
  const userOrders: Order[] = [
    {
      id: 'user_ord_1',
      botId: 'user_main_bot_1',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'LIMIT',
      price: 68000,
      amount: 0.01,
      total: 680,
      fee: 0.68,
      status: 'FILLED',
      timestamp: '2026-11-10T10:00:00Z',
      isDemo: true,
      mode: 'PAPER',
    },
  ];

  const store = installMockLocalStorage({
    auvyq_user_profile_v1: JSON.stringify(userProfile),
    auvyq_bots_v1: JSON.stringify(userBots),
    auvyq_orders_v1: JSON.stringify(userOrders),
  });

  const backup = createStep4LocalStorageBackup();
  assert.ok(backup);
  assert.ok(store.has(STORAGE_STEP4_BACKUP_KEY));

  const testState = loadOrCreateIsolatedTestWallet(NOW_DATE);
  assert.equal(testState.label, 'TEST WALLET');
  assert.equal(testState.initialBalanceUsdt, TEST_WALLET_INITIAL_USDT);
  assert.equal(testState.wallet.totalCash, 100);
  assert.equal(testState.orders.length, 0, 'Must NOT execute any automatic trades upon creation');
  assert.equal(testState.bots.length, 2);
  assert.equal(testState.bots[0].id, TEST_BOT_A_ID);
  assert.equal(testState.bots[0].status, 'PAUSED');
  assert.equal(testState.bots[0].config.investmentAmount, TEST_BOT_A_ALLOCATION_USDT);
  assert.equal(testState.bots[1].id, TEST_BOT_B_ID);
  assert.equal(testState.bots[1].status, 'PAUSED');
  assert.equal(testState.bots[1].config.investmentAmount, TEST_BOT_B_ALLOCATION_USDT);

  // Ticking while both bots are PAUSED must execute 0 trades
  const tickRes = evaluateTestWalletTick(testState, [makeLiveTicker('BTC/USDT', 50000)], { now: NOW_DATE });
  assert.equal(tickRes.executedOrders.length, 0);

  // Main user data must remain 100% untouched
  assert.equal(storage.getProfile().paperBalance, 42123.45);
  assert.equal(storage.getBots().length, 1);
  assert.equal(storage.getBots()[0].id, 'user_main_bot_1');
  assert.equal(storage.getOrders().length, 1);
  assert.equal(storage.getOrders()[0].id, 'user_ord_1');
});

test('Step 4 Test 15: Bot A ($40) and Bot B ($30) capital isolation prevents cross-bot borrowing', () => {
  const state = createInitialIsolatedTestWallet(NOW_DATE);

  // Bot A cannot spend $41
  const overA = validateTestBotBuyAllocation(state, TEST_BOT_A_ID, 41);
  assert.equal(overA.allowed, false);

  // Bot A can spend $39 (plus $0.039 fee = $39.039 <= $40)
  const okA = validateTestBotBuyAllocation(state, TEST_BOT_A_ID, 39);
  assert.equal(okA.allowed, true);

  // Bot B cannot spend $31
  const overB = validateTestBotBuyAllocation(state, TEST_BOT_B_ID, 31);
  assert.equal(overB.allowed, false);

  // Simulate Bot A realizing a -$15 loss; Bot A's remaining budget drops to $25 while Bot B keeps full $30
  const afterLossState = {
    ...state,
    wallet: {
      ...state.wallet,
      totalCash: 85,
      availableUsdt: 85,
    },
    bots: state.bots.map((b) =>
      b.id === TEST_BOT_A_ID ? { ...b, totalPnL: -15 } : b
    ),
  };

  const breakdown = getTestWalletCapitalBreakdown(afterLossState);
  assert.equal(breakdown.botA.remainingUsdt, 25);
  assert.equal(breakdown.botB.remainingUsdt, 30);

  // Bot A trying to spend $26 (exceeding its loss-adjusted $25 cap) is rejected
  const overLossA = validateTestBotBuyAllocation(afterLossState, TEST_BOT_A_ID, 26);
  assert.equal(overLossA.allowed, false);
  // Bot B spending $29.90 still allowed and isolated from Bot A's loss
  const okBotB = validateTestBotBuyAllocation(afterLossState, TEST_BOT_B_ID, 29.9);
  assert.equal(okBotB.allowed, true);
});

test('Step 4 Test 16: $30 unallocated reserve protection cannot be breached by bots or config edits', () => {
  let state = createInitialIsolatedTestWallet(NOW_DATE);
  const breakdownInit = getTestWalletCapitalBreakdown(state);
  assert.equal(breakdownInit.unallocatedReserveFloorUsdt, TEST_WALLET_UNALLOCATED_RESERVE_USDT);
  assert.equal(breakdownInit.unallocatedReserveIntact, true);

  // Attempt to raise Bot A allocation to $80 -> clamped to $70 max (because Bot B is $30 and $30 reserve floor must stay)
  state = updateTestWalletBotConfig(state, TEST_BOT_A_ID, { investmentAmount: 80 });
  const updatedBotA = state.bots.find((b) => b.id === TEST_BOT_A_ID)!;
  assert.equal(updatedBotA.config.investmentAmount, 40);

  // Even if Bot B allocation were lowered to $0, Bot A max is still capped at $70 (preserving $30 reserve)
  state = updateTestWalletBotConfig(state, TEST_BOT_B_ID, { investmentAmount: 0 });
  state = updateTestWalletBotConfig(state, TEST_BOT_A_ID, { investmentAmount: 95 });
  const clampedA = state.bots.find((b) => b.id === TEST_BOT_A_ID)!;
  assert.equal(clampedA.config.investmentAmount, 70);

  // Reserve floor guard blocks any buy order if available cash drops near reserve floor
  const tightState = {
    ...createInitialIsolatedTestWallet(NOW_DATE),
    wallet: {
      ...createInitialIsolatedTestWallet(NOW_DATE).wallet,
      totalCash: 65,
      availableUsdt: 35,
      reservedUsdt: 30,
    },
  };
  const reserveBlocked = validateTestBotBuyAllocation(tightState, TEST_BOT_A_ID, 10);
  assert.equal(reserveBlocked.allowed, false);
});

test('Step 4 Test 17: Three consecutive losing trades trigger safety auto-pause in isolated TEST WALLET', () => {
  let state = createInitialIsolatedTestWallet(NOW_DATE);
  // Start Bot A and Bot B explicitly
  const startRes = toggleTestWalletBot(state, TEST_BOT_A_ID);
  assert.equal(startRes.ok, true);
  state = startRes.state;
  const startBRes = toggleTestWalletBot(state, TEST_BOT_B_ID);
  assert.equal(startBRes.ok, true);
  state = startBRes.state;
  assert.equal(state.bots.find((b) => b.id === TEST_BOT_A_ID)!.status, 'RUNNING');
  assert.equal(state.bots.find((b) => b.id === TEST_BOT_B_ID)!.status, 'RUNNING');

  for (let i = 1; i <= 3; i++) {
    const qty = 0.0002; // ~$10 position at $50,000 -> within $40 allocation
    const buyPrice = 50000;
    const fee = roundDec(mulDec(mulDec(qty, buyPrice, 8), 0.001, 8), 8);
    const buyExec = executeSpotBuy(state.wallet, {
      orderId: `test_loss_buy_${i}`,
      botId: TEST_BOT_A_ID,
      symbol: 'BTC/USDT',
      quantity: qty,
      price: buyPrice,
      feeRate: 0.001,
      now: new Date(NOW_MS + i * 10_000),
    });
    assert.equal(buyExec.ok, true);

    const openPos = {
      id: `pos_loss_${i}`,
      botId: TEST_BOT_A_ID,
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      mode: 'PAPER' as const,
      entryPrice: buyPrice,
      quantity: qty,
      entryFee: fee,
      entryTotal: mulDec(buyPrice, qty, 8),
      openedAt: new Date(NOW_MS + i * 10_000).toISOString(),
      entryOrderId: `test_loss_buy_${i}`,
    };

    const preTickState = {
      ...state,
      wallet: buyExec.wallet,
      bots: state.bots.map((b) =>
        b.id === TEST_BOT_A_ID
          ? {
              ...b,
              openPosition: openPos,
              activeOrdersCount: 1,
              config: { ...b.config, stopLossPercent: 2.0 },
            }
          : b
      ),
    };

    // Crash price -5% to $47,500 -> triggers configured 2.0% STOP_LOSS exit against live book
    const crashPrice = 47500;
    const ticker = makeLiveTicker('BTC/USDT', crashPrice);
    const book = makeLiveOrderBook('BTC/USDT', crashPrice, crashPrice + 10);

    const tickOut = evaluateTestWalletTick(preTickState, [ticker], {
      orderBooksBySymbol: new Map([['BTC/USDT', book]]),
      now: new Date(NOW_MS + i * 10_000 + 2000),
    });

    assert.equal(tickOut.executedOrders.length, 1);
    assert.equal(tickOut.executedOrders[0].side, 'SELL');
    assert.equal(tickOut.executedOrders[0].type, 'STOP_LOSS');
    state = tickOut.nextState;

    if (i < 3) {
      assert.equal(state.protection.consecutiveLosses, i);
      assert.equal(state.protection.isCircuitBreakerTripped, false);
    } else {
      assert.equal(state.protection.consecutiveLosses, 3);
      assert.equal(state.protection.isCircuitBreakerTripped, true);
      assert.ok(tickOut.trippedReason);
      assert.equal(state.bots.find((b) => b.id === TEST_BOT_A_ID)!.status, 'PAUSED');
      assert.ok(
        state.bots.find((b) => b.id === TEST_BOT_A_ID)!.pausedBy === 'BOT_LOSS_LIMIT' ||
        state.bots.find((b) => b.id === TEST_BOT_A_ID)!.pausedBy === 'CIRCUIT_BREAKER'
      );
      assert.equal(state.bots.find((b) => b.id === TEST_BOT_B_ID)!.status, 'PAUSED');
      assert.equal(state.bots.find((b) => b.id === TEST_BOT_B_ID)!.pausedBy, 'CIRCUIT_BREAKER');
    }
  }

  // Starting Bot A or Bot B while circuit breaker active MUST be blocked
  const blockedStart = toggleTestWalletBot(state, TEST_BOT_B_ID, NOW_DATE);
  assert.equal(blockedStart.ok, false);

  // Clearing safety pause resets consecutive loss streak and allows manual restart
  state = clearTestWalletSafetyPause(state, false);
  assert.equal(state.protection.isCircuitBreakerTripped, false);
  const allowedRestart = toggleTestWalletBot(state, TEST_BOT_A_ID, NOW_DATE);
  assert.equal(allowedRestart.ok, true);
});

test('Step 4 Test 19: Isolated $100 TEST WALLET persists across reload and safe reset backs up prior history', () => {
  const store = installMockLocalStorage({
    auvyq_user_profile_v1: JSON.stringify({
      name: 'Keep Me',
      email: 'keep@auvyq.io',
      paperBalance: 55555.55,
      demoBalance: 10000,
      liveBalance: 2000,
    }),
  });

  // First load creates & saves TEST WALLET
  let state = loadOrCreateIsolatedTestWallet(NOW_DATE);
  state = {
    ...state,
    wallet: {
      ...state.wallet,
      totalCash: 104.25,
      availableUsdt: 104.25,
    },
    bots: state.bots.map((b) =>
      b.id === TEST_BOT_A_ID ? { ...b, totalPnL: 4.25, winCount: 1 } : b
    ),
  };
  storage.saveTestWalletState(state);

  // Simulate full browser reload reading back from localStorage
  assert.ok(store.has(TEST_WALLET_KEYS.STATE));
  const reloaded = loadOrCreateIsolatedTestWallet();
  assert.equal(reloaded.wallet.totalCash, 104.25);
  assert.equal(reloaded.bots.find((b) => b.id === TEST_BOT_A_ID)!.totalPnL, 4.25);

  // Unconfirmed reset MUST refuse
  const unconfirmed = resetIsolatedTestWallet(reloaded, { confirmed: false });
  assert.equal(unconfirmed.ok, false);
  assert.equal(unconfirmed.nextState.wallet.totalCash, 104.25);

  // Confirmed reset MUST store complete history backup first and restore fresh $100 TEST WALLET
  const confirmed = resetIsolatedTestWallet(reloaded, { confirmed: true, now: NOW_DATE });
  assert.equal(confirmed.ok, true);
  assert.ok(confirmed.backup);
  assert.equal(confirmed.backup!.state.wallet.totalCash, 104.25);
  assert.equal(confirmed.nextState.wallet.totalCash, 100);
  assert.equal(confirmed.nextState.bots[0].status, 'PAUSED');
  assert.equal(storage.getTestWalletBackups().length, 1);

  // Main user balance remains completely untouched by TEST WALLET reset
  assert.equal(storage.getProfile().paperBalance, 55555.55);
});
