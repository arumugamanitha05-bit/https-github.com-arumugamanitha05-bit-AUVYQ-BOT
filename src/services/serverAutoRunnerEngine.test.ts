import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIENT_TAKEOVER_STALE_MS,
  evaluateServerScannerTick,
  evaluateServerUserTick,
  hasPendingNewDayLossRenewal,
  isValidRunnerUid,
  maybeLaunchAutoPilotBotsOnServer,
  reconcileRunnerSessionState,
  resolveServerRunnerSyncUpdate,
  sanitizeSessionForClient,
  sanitizeSessionForDisk,
  ServerRunnerUserSession,
  shouldServerEvaluateScanner,
  shouldServerEvaluateUser,
  shouldServerRunAutoPilot,
} from './serverAutoRunnerEngine';
import { createDefaultScannerSingleBotState } from './scannerSingleBotEngine';
import { selectAutoFuturesDeploymentBatch } from './futuresAutoScanner';
import { parseBinanceDepthResponse } from './realMarketFeedService';
import { BotModel, CryptoTicker, OrderBookSnapshot, UserProfile } from '../types/trading';

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    name: 'Test Trader',
    email: 'trader@example.com',
    paperBalance: 10000,
    futuresPaperBalance: 5000,
    demoBalance: 10000,
    liveBalance: 1000,
    initialPaperBalance: 10000,
    panicKillSwitchActive: false,
    maxDailyLossLimit: 3,
    stopLossDefault: 4,
    dailyLossProtection: {
      enabled: true,
      maxLossesPerDay: 3,
      currentDayLosses: 0,
      consecutiveLosses: 0,
      consecutiveLossLimit: 3,
      autoPauseBots: true,
      lastLossDate: new Date().toISOString().split('T')[0],
      isCircuitBreakerTripped: false,
    },
    notifications: {
      tradeExecuted: true,
      stopLossTriggered: true,
      botErrorAlert: true,
      dailyPnLSummary: true,
      soundEnabled: true,
      telegramEnabled: true,
      telegramBotToken: '123456:SECRET_BOT_TOKEN',
      telegramChatId: '987654321',
    },
    theme: 'dark',
    language: 'en',
    ...overrides,
  };
}

function makeBot(overrides: Partial<BotModel> = {}): BotModel {
  return {
    id: overrides.id ?? 'bot_srv_1',
    name: overrides.name ?? 'SOL Spot Grid',
    pair: overrides.pair ?? 'SOL/USDT',
    strategy: overrides.strategy ?? 'GRID',
    mode: overrides.mode ?? 'PAPER',
    status: overrides.status ?? 'RUNNING',
    createdTime: new Date().toISOString(),
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    config: overrides.config ?? {
      investmentAmount: 200,
      lowerPrice: 120,
      upperPrice: 160,
      gridCount: 6,
      stopLossPercent: 4,
      takeProfitPercent: 8,
    },
    logs: [],
    ...overrides,
  };
}

test('isValidRunnerUid rejects path traversal and accepts clean Firebase UIDs', () => {
  assert.equal(isValidRunnerUid('gVC4JTsv4ATlX6To8pJmQb3SqVR2'), true);
  assert.equal(isValidRunnerUid('user_123-abc'), true);
  assert.equal(isValidRunnerUid('../etc/passwd'), false);
  assert.equal(isValidRunnerUid('uid/slash'), false);
  assert.equal(isValidRunnerUid(''), false);
});

test('shouldServerEvaluateUser takes over when display off / hidden or heartbeat stale', () => {
  const now = 1_700_000_000_000;
  const base: ServerRunnerUserSession = {
    uid: 'user_1',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    clientVisible: true,
    lastClientHeartbeatAt: now - 3000,
    lastClientSyncAt: now - 3000,
    bots: [makeBot()],
    orders: [],
    profile: makeProfile(),
    exchangeKeys: [],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  // Active visible browser recently synced -> browser handles ticks
  assert.equal(shouldServerEvaluateUser(base, now), false);

  // Mobile/desktop screen off or tab hidden -> server immediately takes over
  assert.equal(shouldServerEvaluateUser({ ...base, clientVisible: false }, now), true);

  // Browser closed or stalled past CLIENT_TAKEOVER_STALE_MS -> server takes over
  assert.equal(
    shouldServerEvaluateUser({ ...base, lastClientHeartbeatAt: now - CLIENT_TAKEOVER_STALE_MS - 1 }, now),
    true
  );

  // Force always on server -> runs regardless
  assert.equal(shouldServerEvaluateUser({ ...base, forceAlwaysServer: true }, now), true);

  // Disabled -> paused
  assert.equal(shouldServerEvaluateUser({ ...base, enabled: false, clientVisible: false }, now), false);
});

test('sanitizeSessionForDisk & sanitizeSessionForClient never leak exchange secrets or telegram token', () => {
  const session: ServerRunnerUserSession = {
    uid: 'user_1',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    clientVisible: false,
    lastClientHeartbeatAt: 1000,
    lastClientSyncAt: 1000,
    bots: [makeBot()],
    orders: [],
    profile: makeProfile(),
    exchangeKeys: [
      {
        exchangeId: 'binance',
        name: 'My Key',
        apiKey: 'PUBLIC_KEY_123456789012',
        apiSecret: 'SUPER_SECRET_KEY_123456',
        isTestnet: true,
        isConnected: true,
        ipWhitelist: [],
      },
    ],
    serverRevision: 2,
    serverTickCount: 5,
    serverTradesExecuted: 1,
    recentServerEvents: [],
  };

  const diskJson = JSON.stringify(sanitizeSessionForDisk(session));
  assert.equal(diskJson.includes('SUPER_SECRET_KEY_123456'), false);
  assert.equal(diskJson.includes('SECRET_BOT_TOKEN'), false);

  const clientJson = JSON.stringify(sanitizeSessionForClient(session, 50_000));
  assert.equal(clientJson.includes('SUPER_SECRET_KEY_123456'), false);
  assert.equal(clientJson.includes('SECRET_BOT_TOKEN'), false);
});

test('evaluateServerUserTick evaluates running PAPER Spot Grid bot when client screen is off', () => {
  const now = Date.now();
  const bot = makeBot({
    activeGridOrders: [
      {
        id: 'grid_buy_1',
        side: 'BUY',
        type: 'LIMIT',
        price: 140,
        amount: 0.5,
        total: 70,
        status: 'OPEN',
        createdAt: new Date(now - 5000).toISOString(),
        requestedQuantity: 0.5,
        filledQuantity: 0,
        remainingQuantity: 0.5,
      },
    ],
  });
  const session: ServerRunnerUserSession = {
    uid: 'user_1',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    clientVisible: false,
    lastClientHeartbeatAt: now - 30_000,
    lastClientSyncAt: now - 30_000,
    bots: [bot],
    orders: [],
    profile: makeProfile({ paperBalance: 10000 }),
    exchangeKeys: [],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  const tickers: CryptoTicker[] = [
    {
      symbol: 'SOL/USDT',
      name: 'Solana',
      price: 138,
      change24h: 2.5,
      volume24h: 1_200_000_000,
      high24h: 145,
      low24h: 132,
      sparkline: [142, 141, 140, 139, 138.5, 138],
      baseAsset: 'SOL',
      quoteAsset: 'USDT',
      timestamp: now,
      source: 'BINANCE_LIVE',
      isSynthetic: false,
    },
  ];

  const res = evaluateServerUserTick({ session, tickers, nowMs: now });
  assert.equal(res.changed, true);
  assert.equal(res.updatedSession.serverTickCount, 1);
  assert.equal(res.updatedSession.serverRevision, 2);
  assert.ok(res.updatedSession.orders.length >= 1);
  assert.ok(res.updatedSession.profile.paperBalance < 10000);
});

test('evaluateServerUserTick immediately pauses all 4 running bots across modes when 3 daily losses occurred', () => {
  const now = Date.now();
  const bots = [
    makeBot({ id: 'srv_b1', mode: 'PAPER', status: 'RUNNING' }),
    makeBot({ id: 'srv_b2', mode: 'PAPER', status: 'RUNNING' }),
    makeBot({ id: 'srv_b3', mode: 'DEMO', status: 'RUNNING' }),
    makeBot({ id: 'srv_b4', mode: 'LIVE', status: 'RUNNING' }),
  ];
  const session: ServerRunnerUserSession = {
    uid: 'user_cb_test',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    clientVisible: false,
    lastClientHeartbeatAt: now - 30_000,
    lastClientSyncAt: now - 30_000,
    bots,
    orders: [],
    profile: makeProfile({
      dailyLossProtection: {
        enabled: true,
        maxLossesPerDay: 3,
        currentDayLosses: 3,
        consecutiveLosses: 1,
        consecutiveLossLimit: 3,
        autoPauseBots: true,
        lastLossDate: new Date(now).toISOString().split('T')[0],
        isCircuitBreakerTripped: false,
      },
    }),
    exchangeKeys: [],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  const tickers: CryptoTicker[] = [
    {
      symbol: 'SOL/USDT',
      name: 'Solana',
      price: 145,
      change24h: 1.5,
      volume24h: 1_000_000_000,
      high24h: 150,
      low24h: 138,
      sparkline: [142, 143, 144, 145],
      baseAsset: 'SOL',
      quoteAsset: 'USDT',
      timestamp: now,
      source: 'BINANCE_LIVE',
      isSynthetic: false,
    },
  ];

  const res = evaluateServerUserTick({ session, tickers, nowMs: now });
  assert.equal(res.changed, true);
  assert.equal(res.updatedSession.bots.filter((b) => b.status === 'RUNNING').length, 0);
  assert.equal(
    res.updatedSession.bots.filter((b) => b.status === 'PAUSED' && b.pausedBy === 'CIRCUIT_BREAKER').length,
    4
  );
  assert.equal(res.updatedSession.profile.dailyLossProtection.isCircuitBreakerTripped, true);
  assert.ok(res.telegramAlerts.some((a) => a.eventType === 'BOT_STOPPED'));
});

test('maybeLaunchAutoPilotBotsOnServer launches Auto-Futures bots when screen is off and slots are open', () => {
  const now = Date.now();
  const session: ServerRunnerUserSession = {
    uid: 'user_autopilot_test',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
    clientVisible: false,
    lastClientHeartbeatAt: now - 20_000,
    lastClientSyncAt: now - 20_000,
    bots: [],
    orders: [],
    profile: makeProfile({
      futuresPaperBalance: 1500,
      autoFuturesPilot: {
        enabled: true,
        maxConcurrentBots: 2,
        capitalPerBot: 300,
        leverage: 3,
        marginType: 'ISOLATED',
        sidePreference: 'AUTO',
      },
    }),
    exchangeKeys: [],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  assert.equal(shouldServerRunAutoPilot(session, now), true);

  const res = maybeLaunchAutoPilotBotsOnServer({
    session,
    futuresCandidates: [
      {
        symbol: 'BTC/USDT',
        contractSymbol: 'BTCUSDT',
        name: 'BTC Perp',
        baseAsset: 'BTC',
        quoteAsset: 'USDT',
        price: 92000,
        markPrice: 92000,
        change24h: 3.1,
        high24h: 93000,
        low24h: 89000,
        volume24h: 900_000_000,
        volatilityPct: 4.5,
        rangePositionPct: 68,
        fundingRatePct: 0.01,
        score: 88,
        isUptrend: true,
        recommendedSide: 'LONG',
        recommendedLeverage: 3,
        lowerPrice: 89000,
        upperPrice: 95000,
        gridCount: 6,
        takeProfitPercent: 10,
        stopLossPercent: 4,
        tp1Percent: 3,
        tp2Percent: 6,
        tp3Percent: 10,
        reason: 'Strong Perp Uptrend',
        source: 'BINANCE_FUTURES_SCANNER',
      },
    ],
    nowMs: now,
  });

  assert.equal(res.launchedCount, 1);
  assert.equal(res.updatedSession.bots.length, 1);
  assert.equal(res.updatedSession.bots[0].pair, 'BTC/USDT');
  assert.equal(res.updatedSession.bots[0].status, 'RUNNING');
});

test('evaluateServerScannerTick evaluates scanner signal and queues Telegram alert when phone display is off', () => {
  const now = Date.now();
  const baseScanner = createDefaultScannerSingleBotState();
  const runningScanner = {
    ...baseScanner,
    status: 'RUNNING' as const,
    telegramChannel: {
      ...baseScanner.telegramChannel,
      enabled: true,
      channelId: '-1001234567890',
      botToken: '123456:SCANNER_SECRET_TOKEN',
    },
    separateApiKey: {
      ...baseScanner.separateApiKey,
      apiKey: 'SCANNER_API_KEY',
      apiSecret: 'SCANNER_API_SECRET',
    },
  };

  const session: ServerRunnerUserSession = {
    uid: 'user_scanner_test',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    clientVisible: false,
    lastClientHeartbeatAt: now - 10_000,
    lastClientSyncAt: now - 10_000,
    bots: [],
    orders: [],
    profile: makeProfile(),
    exchangeKeys: [],
    scannerBot: runningScanner,
    scannerBotRevision: 1,
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  assert.equal(shouldServerEvaluateScanner(session, now), true);

  const diskJson = JSON.stringify(sanitizeSessionForDisk(session));
  assert.equal(diskJson.includes('SCANNER_SECRET_TOKEN'), false);
  assert.equal(diskJson.includes('SCANNER_API_SECRET'), false);

  const clientJson = JSON.stringify(sanitizeSessionForClient(session, now));
  assert.equal(clientJson.includes('SCANNER_SECRET_TOKEN'), false);
  assert.equal(clientJson.includes('SCANNER_API_SECRET'), false);

  const tickers: CryptoTicker[] = [
    {
      symbol: 'SOL/USDT',
      name: 'Solana',
      price: 150,
      change24h: 4.5,
      volume24h: 850_000_000,
      high24h: 154,
      low24h: 142,
      sparkline: [144, 146, 148, 150],
      baseAsset: 'SOL',
      quoteAsset: 'USDT',
      timestamp: now,
      source: 'BINANCE_LIVE',
      isSynthetic: false,
    },
  ];

  const scRes = evaluateServerScannerTick({
    session,
    tickers,
    candidates: [
      {
        symbol: 'SOL/USDT',
        price: 150,
        change24h: 4.5,
        volatilityPct: 8.4,
        volume24h: 850_000_000,
        rangePositionPct: 67,
        score: 86,
        recommendedSide: 'LONG',
        reason: 'High Momentum Perp Setup',
        source: 'BINANCE_FUTURES_SCANNER',
      },
    ],
    nowMs: now,
  });

  assert.equal(scRes.changed, true);
  assert.equal(scRes.pendingTelegramSignals.length, 1);
  assert.equal(scRes.updatedSession.scannerBot?.activePosition?.symbol, 'SOL/USDT');
  assert.equal(scRes.updatedSession.scannerBotRevision, 2);
});

test('evaluateServerUserTick wakes up and auto-resumes panic-paused Futures bots when market returns to CALM', () => {
  const now = Date.now();
  const panicPausedBot = makeBot({
    id: 'fut_panic_only',
    name: 'Auto ETH 2x',
    pair: 'ETH/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'PAPER',
    status: 'PAUSED',
    pausedBy: 'CIRCUIT_BREAKER',
    pauseReason: 'Emotional Filter: EXTREME PANIC (78/100)',
    config: { investmentAmount: 400, leverage: 2, stopLossPercent: 4, takeProfitPercent: 10 },
  });
  const manualSpotBot = makeBot({
    id: 'spot_manual_only',
    name: 'SOL Spot',
    pair: 'SOL/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    mode: 'PAPER',
    status: 'PAUSED',
    pausedBy: 'USER',
    pauseReason: 'Manually paused by trader',
  });

  const session: ServerRunnerUserSession = {
    uid: 'user_panic_resume',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    clientVisible: false,
    lastClientHeartbeatAt: now - 30_000,
    lastClientSyncAt: now - 30_000,
    bots: [panicPausedBot, manualSpotBot],
    orders: [],
    profile: makeProfile({
      emotionalFilter: {
        enabled: true,
        sensitivity: 'BALANCED',
        blockNewEntriesInPanic: true,
        autoTightenStopLossInPanic: true,
        pauseFuturesInExtremePanic: true,
        telegramPanicAlertEnabled: false,
      },
    }),
    exchangeKeys: [],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  assert.equal(shouldServerEvaluateUser(session, now), true);

  const calmTickers: CryptoTicker[] = [
    {
      symbol: 'BTC/USDT',
      name: 'Bitcoin',
      price: 92000,
      change24h: 2.5,
      volume24h: 2_000_000_000,
      high24h: 93000,
      low24h: 89500,
      sparkline: [90500, 91000, 91500, 92000],
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      timestamp: now,
      source: 'BINANCE_LIVE',
      isSynthetic: false,
    },
    {
      symbol: 'ETH/USDT',
      name: 'Ethereum',
      price: 3200,
      change24h: 3.1,
      volume24h: 1_200_000_000,
      high24h: 3250,
      low24h: 3100,
      sparkline: [3120, 3150, 3180, 3200],
      baseAsset: 'ETH',
      quoteAsset: 'USDT',
      timestamp: now,
      source: 'BINANCE_LIVE',
      isSynthetic: false,
    },
  ];

  const res = evaluateServerUserTick({ session, tickers: calmTickers, nowMs: now });
  assert.equal(res.changed, true);
  const resumedFut = res.updatedSession.bots.find((b) => b.id === 'fut_panic_only');
  const stayedManual = res.updatedSession.bots.find((b) => b.id === 'spot_manual_only');
  assert.equal(resumedFut?.status, 'RUNNING');
  assert.equal(resumedFut?.pausedBy, undefined);
  assert.match(resumedFut?.logs?.[0]?.message || '', /\[PANIC CLEARED\]/);
  assert.equal(stayedManual?.status, 'PAUSED');
  assert.equal(stayedManual?.pausedBy, 'USER');
});

test('resolveServerRunnerSyncUpdate protects server Paper balances and closed positions against stale client syncs', () => {
  const now = Date.now();
  const serverClosedBot = makeBot({
    id: 'bot_autofut_closed',
    strategy: 'FUTURES_GRID',
    pair: 'NEAR/USDT',
    status: 'PAUSED',
    pausedBy: 'TRADE_COMPLETE',
    pauseReason: 'Auto-paused after WIN (+$1.13)',
    tradesExecuted: 2,
    winCount: 1,
    totalPnL: 1.13,
    lastExecutionTimestamp: now - 10_000,
    futuresPosition: null,
  });

  const existingSession: ServerRunnerUserSession = {
    uid: 'user_sync_guard',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
    clientVisible: true,
    lastClientHeartbeatAt: now - 5_000,
    lastClientSyncAt: now - 5_000,
    bots: [serverClosedBot],
    orders: [
      {
        id: 'ord_srv_tp',
        botId: 'bot_autofut_closed',
        symbol: 'NEAR/USDT',
        side: 'SELL',
        type: 'TAKE_PROFIT',
        price: 2.5,
        amount: 100,
        total: 250,
        fee: 0.1,
        status: 'FILLED',
        timestamp: new Date(now - 10_000).toISOString(),
        isDemo: false,
        mode: 'PAPER',
        pnl: 1.13,
        outcome: 'WIN',
      },
    ],
    profile: makeProfile({
      paperBalance: 1000,
      futuresPaperBalance: 6659.2,
    }),
    exchangeKeys: [],
    serverRevision: 252,
    serverTickCount: 500,
    serverTradesExecuted: 17,
    recentServerEvents: [],
  };

  const staleClientBot = {
    ...serverClosedBot,
    status: 'RUNNING' as const,
    pausedBy: undefined,
    pauseReason: undefined,
    tradesExecuted: 1,
    totalPnL: 0,
    lastExecutionTimestamp: now - 60_000,
    futuresPosition: {
      id: 'fpos_old',
      botId: 'bot_autofut_closed',
      symbol: 'NEAR/USDT',
      side: 'LONG' as const,
      leverage: 3,
      marginType: 'ISOLATED' as const,
      marginUsed: 300,
      quantity: 100,
      entryPrice: 2.48,
      entryTotal: 248,
      entryFee: 0.1,
      liquidationPrice: 1.7,
      takeProfitPrice: 2.55,
      stopLossPrice: 2.4,
      bestPrice: 2.5,
      openedAt: new Date(now - 60_000).toISOString(),
    },
  };

  // 1. Stale VISIBILITY_HIDE or knownServerRevision === 0 must be rejected cleanly with needsClientPull: true
  const resHide = resolveServerRunnerSyncUpdate({
    uid: 'user_sync_guard',
    existing: existingSession,
    body: {
      syncReason: 'VISIBILITY_HIDE',
      knownServerRevision: 240,
      clientVisible: false,
      bots: [staleClientBot],
      orders: [],
      profile: makeProfile({ paperBalance: 1000, futuresPaperBalance: 5000 }),
    },
    nowMs: now,
  });
  assert.equal(resHide.needsClientPull, true);
  assert.equal(resHide.shouldPersist, false);
  assert.equal(resHide.nextSession.profile.futuresPaperBalance, 6659.2);
  assert.equal(resHide.nextSession.bots[0].futuresPosition, null);

  // 2. Stale USER_ACTION (rev 250 < 252) adding a new user bot keeps server balances & closed position while adding new bot
  const userNewBot = makeBot({ id: 'bot_user_new', pair: 'ADA/USDT' });
  const resUserAction = resolveServerRunnerSyncUpdate({
    uid: 'user_sync_guard',
    existing: existingSession,
    body: {
      syncReason: 'USER_ACTION',
      knownServerRevision: 250,
      clientVisible: true,
      bots: [staleClientBot, userNewBot],
      orders: [],
      profile: makeProfile({ paperBalance: 1000, futuresPaperBalance: 5000 }),
    },
    nowMs: now,
  });
  assert.equal(resUserAction.needsClientPull, true);
  assert.equal(resUserAction.shouldPersist, true);
  assert.equal(resUserAction.nextSession.serverRevision, 253);
  assert.equal(resUserAction.nextSession.profile.futuresPaperBalance, 6659.2);
  assert.equal(resUserAction.nextSession.bots.length, 2);
  const preservedClosed = resUserAction.nextSession.bots.find((b) => b.id === 'bot_autofut_closed');
  assert.equal(preservedClosed?.futuresPosition, null);
  assert.equal(preservedClosed?.status, 'PAUSED');
  assert.equal(resUserAction.nextSession.orders.length, 1);
});

test('resolveServerRunnerSyncUpdate prevents same-revision client heartbeat from resurrecting server-closed Futures position', () => {
  const now = Date.now();
  const serverClosedBot = makeBot({
    id: 'bot_fut_closed_srv',
    pair: 'RIVER/USDT',
    strategy: 'FUTURES_GRID',
    status: 'PAUSED',
    pausedBy: 'TRADE_COMPLETE',
    pauseReason: 'Auto-paused after TP exit.',
    totalPnL: 24.5,
    winCount: 1,
    tradesExecuted: 1,
    futuresPosition: null,
    lastActivityAt: new Date(now - 1000).toISOString(),
    config: {
      investmentAmount: 300,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
    },
  });
  const closeOrder = {
    id: 'ord_fut_cls_river_1',
    botId: 'bot_fut_closed_srv',
    symbol: 'RIVER/USDT',
    side: 'SELL' as const,
    type: 'TAKE_PROFIT' as const,
    price: 12.5,
    amount: 72,
    total: 900,
    fee: 0.36,
    status: 'FILLED' as const,
    timestamp: new Date(now - 1000).toISOString(),
    entryTimestamp: new Date(now - 60000).toISOString(),
    isDemo: true,
    mode: 'PAPER' as const,
    outcome: 'WIN' as const,
    pnl: 24.5,
  };

  const existingSession: ServerRunnerUserSession = {
    uid: 'user_same_rev_guard',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
    clientVisible: true,
    lastClientHeartbeatAt: now - 2000,
    lastClientSyncAt: now - 2000,
    profile: makeProfile({
      paperBalance: 1000,
      futuresPaperInitialBalance: 5000,
      futuresPaperBalance: 5024.5,
    }),
    bots: [serverClosedBot],
    orders: [closeOrder],
    exchangeKeys: [],
    serverRevision: 10,
    serverTickCount: 100,
    serverTradesExecuted: 1,
    recentServerEvents: [],
  };

  // Same revision (10) stale React tab pushes pre-close open position & pre-close balance (4700)
  const staleTabBot = makeBot({
    id: 'bot_fut_closed_srv',
    pair: 'RIVER/USDT',
    strategy: 'FUTURES_GRID',
    status: 'RUNNING',
    futuresPosition: {
      id: 'fpos_river_1',
      botId: 'bot_fut_closed_srv',
      symbol: 'RIVER/USDT',
      side: 'LONG',
      leverage: 3,
      marginType: 'ISOLATED',
      marginUsed: 300,
      quantity: 72,
      entryPrice: 12.15,
      entryTotal: 874.8,
      entryFee: 0.35,
      liquidationPrice: 8.3,
      takeProfitPrice: 12.5,
      stopLossPrice: 11.98,
      bestPrice: 12.2,
      openedAt: new Date(now - 60000).toISOString(),
    },
    lastActivityAt: new Date(now - 60000).toISOString(),
  });

  const resSameRev = resolveServerRunnerSyncUpdate({
    uid: 'user_same_rev_guard',
    existing: existingSession,
    body: {
      syncReason: 'AUTO_HEARTBEAT',
      knownServerRevision: 10,
      clientVisible: true,
      bots: [staleTabBot],
      orders: [],
      profile: makeProfile({
        paperBalance: 1000,
        futuresPaperInitialBalance: 5000,
        futuresPaperBalance: 4700,
      }),
    },
    nowMs: now,
  });

  assert.equal(resSameRev.needsClientPull, true);
  assert.equal(resSameRev.nextSession.bots[0].futuresPosition, null);
  assert.equal(resSameRev.nextSession.bots[0].status, 'PAUSED');
  assert.equal(resSameRev.nextSession.profile.futuresPaperBalance, 5024.5);
  assert.ok(resSameRev.nextSession.serverRevision > 10);
});

test('selectAutoFuturesDeploymentBatch deduplicates duplicate symbols in candidate batch', () => {
  const candidates = [
    { symbol: 'PHA/USDT', score: 84, side: 'LONG' as const },
    { symbol: 'PHA/USDT', score: 81, side: 'LONG' as const },
    { symbol: 'SOL/USDT', score: 79, side: 'LONG' as const },
  ].map((c) => {
    const base = c.symbol.split('/')[0];
    return {
      symbol: c.symbol,
      contractSymbol: `${base}USDT`,
      name: `${base} Perp`,
      baseAsset: base,
      quoteAsset: 'USDT',
      price: 10,
      markPrice: 10,
      change24h: 4,
      high24h: 11,
      low24h: 9,
      volume24h: 100_000_000,
      volatilityPct: 4.5,
      rangePositionPct: 55,
      fundingRatePct: 0.01,
      score: c.score,
      isUptrend: true,
      recommendedSide: c.side,
      recommendedLeverage: 3,
      lowerPrice: 9.2,
      upperPrice: 10.8,
      gridCount: 4,
      takeProfitPercent: 10,
      stopLossPercent: 4,
      tp1Percent: 3,
      tp2Percent: 6,
      reason: 'Confirmed Futures uptrend',
      source: 'BINANCE_FUTURES_SCANNER' as const,
    };
  });

  const batch = selectAutoFuturesDeploymentBatch({
    candidates,
    existingBots: [],
    mode: 'PAPER',
    availableUsdt: 5000,
    desiredCount: 3,
    capitalPerBot: 300,
    enforceSpotOnlyScope: false,
  });

  assert.equal(batch.selected.length, 2);
  assert.deepEqual(
    batch.selected.map((b) => b.symbol),
    ['PHA/USDT', 'SOL/USDT']
  );
});

test('evaluateServerUserTick executes Spot orders using genuine L2 OrderBook depth (spread, VWAP, slippage) when provided', () => {
  const now = Date.now();
  const bot = makeBot({
    id: 'bot_srv_l2_fill',
    pair: 'SOL/USDT',
    strategy: 'GRID',
    activeGridOrders: [
      {
        id: 'grid_buy_l2',
        side: 'BUY',
        type: 'LIMIT',
        price: 140,
        amount: 0.5,
        total: 70,
        status: 'OPEN',
        createdAt: new Date(now - 5000).toISOString(),
        requestedQuantity: 0.5,
        filledQuantity: 0,
        remainingQuantity: 0.5,
      },
    ],
  });

  const session: ServerRunnerUserSession = {
    uid: 'user_l2_exec',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    clientVisible: false,
    lastClientHeartbeatAt: now - 30_000,
    lastClientSyncAt: now - 30_000,
    bots: [bot],
    orders: [],
    profile: makeProfile({ paperBalance: 10000 }),
    exchangeKeys: [],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  const tickers: CryptoTicker[] = [
    {
      symbol: 'SOL/USDT',
      name: 'Solana',
      price: 138,
      change24h: 1.8,
      volume24h: 950_000_000,
      high24h: 144,
      low24h: 134,
      sparkline: [141, 140, 139, 138],
      baseAsset: 'SOL',
      quoteAsset: 'USDT',
      timestamp: now,
      source: 'BINANCE_LIVE',
      isSynthetic: false,
    },
  ];

  // Multi-level ask ladder: 0.2 @ 138.00 + 0.3 @ 139.00 -> VWAP = 138.60 (slippage vs 138.00 top-of-book ask = 0.60)
  const orderBook: OrderBookSnapshot | null = parseBinanceDepthResponse(
    'SOL/USDT',
    {
      bids: [
        ['137.80', '2.0'],
        ['137.50', '5.0'],
      ],
      asks: [
        ['138.00', '0.2'],
        ['139.00', '0.3'],
        ['139.50', '1.0'],
      ],
      lastUpdateId: 9001,
    },
    now
  );
  assert.ok(orderBook);

  const orderBooksBySymbol = new Map<string, OrderBookSnapshot>([['SOL/USDT', orderBook]]);
  const res = evaluateServerUserTick({
    session,
    tickers,
    orderBooksBySymbol,
    requireOrderBook: true,
    nowMs: now,
  });

  assert.equal(res.changed, true);
  assert.equal(res.updatedSession.orders.length, 1);
  const executed = res.updatedSession.orders[0];
  assert.equal(executed.status, 'FILLED');
  assert.equal(executed.amount, 0.5);
  assert.ok(Math.abs(executed.price - 138.6) < 1e-6);
  assert.ok((executed.spreadAtExecution ?? 0) > 0);
  assert.ok((executed.slippage ?? 0) > 0);
  assert.equal(executed.fillLevels?.length, 2);
});

test('evaluateServerUserTick rejects Spot execution when requireOrderBook is true and OrderBook is unavailable, without spamming duplicate rejection logs', () => {
  const now = Date.now();
  const bot = makeBot({
    id: 'bot_srv_missing_ob',
    pair: 'SOL/USDT',
    strategy: 'GRID',
    activeGridOrders: [
      {
        id: 'grid_buy_no_ob',
        side: 'BUY',
        type: 'LIMIT',
        price: 140,
        amount: 0.5,
        total: 70,
        status: 'OPEN',
        createdAt: new Date(now - 5000).toISOString(),
        requestedQuantity: 0.5,
        filledQuantity: 0,
        remainingQuantity: 0.5,
      },
    ],
  });

  const session: ServerRunnerUserSession = {
    uid: 'user_l2_reject',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    clientVisible: false,
    lastClientHeartbeatAt: now - 30_000,
    lastClientSyncAt: now - 30_000,
    bots: [bot],
    orders: [],
    profile: makeProfile({ paperBalance: 10000 }),
    exchangeKeys: [],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  const tickers: CryptoTicker[] = [
    {
      symbol: 'SOL/USDT',
      name: 'Solana',
      price: 138,
      change24h: 1.8,
      volume24h: 950_000_000,
      high24h: 144,
      low24h: 134,
      sparkline: [141, 140, 139, 138],
      baseAsset: 'SOL',
      quoteAsset: 'USDT',
      timestamp: now,
      source: 'BINANCE_LIVE',
      isSynthetic: false,
    },
  ];

  // First tick without OrderBook when requireOrderBook: true -> blocks fill & logs rejection once
  const firstRes = evaluateServerUserTick({
    session,
    tickers,
    orderBooksBySymbol: new Map(),
    requireOrderBook: true,
    nowMs: now,
  });
  assert.equal(firstRes.updatedSession.orders.length, 0);
  assert.match(firstRes.updatedSession.bots[0].logs[0]?.message || '', /\[ORDER BOOK REJECTED\]/);
  const revAfterFirst = firstRes.updatedSession.serverRevision;
  const firstLogId = firstRes.updatedSession.bots[0].logs[0]?.id;
  const firstLogCount = firstRes.updatedSession.bots[0].logs.length;

  // Second consecutive tick still missing OrderBook -> blocks fill without spamming duplicate rejection log or bumping revision
  const secondRes = evaluateServerUserTick({
    session: firstRes.updatedSession,
    tickers,
    orderBooksBySymbol: new Map(),
    requireOrderBook: true,
    nowMs: now + 10_000,
  });
  assert.equal(secondRes.changed, false);
  assert.equal(secondRes.updatedSession.orders.length, 0);
  assert.equal(secondRes.updatedSession.serverRevision, revAfterFirst);
  assert.equal(secondRes.updatedSession.bots[0].logs.length, firstLogCount);
  assert.equal(secondRes.updatedSession.bots[0].logs[0]?.id, firstLogId);
});

test('Audit #3 & #7: resolveServerRunnerSyncUpdate preserves vault credentials on empty client sync unless explicitly cleared and preserves CROSS margin', () => {
  const now = Date.now();
  const existingSession: ServerRunnerUserSession = {
    uid: 'user_vault_preserve',
    enabled: true,
    forceAlwaysServer: true,
    autoTradeEnabled: true,
    clientVisible: true,
    lastClientHeartbeatAt: now - 5_000,
    lastClientSyncAt: now - 5_000,
    bots: [],
    orders: [],
    profile: makeProfile({ tradingViewWebhookSecret: 'tv_sec_secret_1234567890abcdef' }),
    exchangeKeys: [
      {
        exchangeId: 'binance',
        name: 'Live Binance Futures',
        apiKey: 'LIVE_API_KEY_XYZ',
        apiSecret: 'LIVE_SECRET_XYZ',
        isConnected: true,
        isTestnet: false,
        marketType: 'FUTURES',
        ipWhitelist: [],
        lastValidated: '2026-12-01',
      },
    ],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  // Fresh browser tab sends empty exchangeKeys: [] and omitted webhook secret without explicit clear flag
  const preservedRes = resolveServerRunnerSyncUpdate({
    uid: 'user_vault_preserve',
    existing: existingSession,
    body: {
      knownServerRevision: 1,
      syncReason: 'USER_ACTION',
      enabled: true,
      autoTradeEnabled: true,
      bots: [],
      orders: [],
      profile: makeProfile({ tradingViewWebhookSecret: '' }),
      exchangeKeys: [],
    },
    nowMs: now,
  });
  const preserved = preservedRes.nextSession;
  assert.equal(preserved.exchangeKeys.length, 1);
  assert.equal(preserved.exchangeKeys[0].apiKey, 'LIVE_API_KEY_XYZ');
  assert.equal(preserved.profile.tradingViewWebhookSecret, 'tv_sec_secret_1234567890abcdef');

  // Explicit clearExchangeKeys / clearWebhookSecret clears vault credentials intentionally
  const clearedRes = resolveServerRunnerSyncUpdate({
    uid: 'user_vault_preserve',
    existing: preserved,
    body: {
      knownServerRevision: preserved.serverRevision,
      syncReason: 'USER_ACTION',
      enabled: true,
      autoTradeEnabled: true,
      bots: [],
      orders: [],
      profile: makeProfile({ tradingViewWebhookSecret: '' }),
      exchangeKeys: [],
      clearExchangeKeys: true,
      clearWebhookSecret: true,
    },
    nowMs: now + 1000,
  });
  const cleared = clearedRes.nextSession;
  assert.equal(cleared.exchangeKeys.length, 0);
  assert.equal(cleared.profile.tradingViewWebhookSecret, '');

  // Auto-Futures Pilot on server preserves CROSS marginType
  const crossSession: ServerRunnerUserSession = {
    ...preserved,
    profile: makeProfile({
      autoFuturesPilot: {
        enabled: true,
        maxConcurrentBots: 1,
        capitalPerBot: 300,
        leverage: 3,
        marginType: 'CROSS',
        sidePreference: 'AUTO',
      },
    }),
  };
  const futLaunch = maybeLaunchAutoPilotBotsOnServer({
    session: crossSession,
    futuresCandidates: [
      {
        symbol: 'ETH/USDT',
        contractSymbol: 'ETHUSDT',
        name: 'Ethereum',
        baseAsset: 'ETH',
        quoteAsset: 'USDT',
        price: 3100,
        markPrice: 3100,
        change24h: 3.8,
        high24h: 3200,
        low24h: 2980,
        volume24h: 500_000_000,
        volatilityPct: 4.1,
        rangePositionPct: 62,
        fundingRatePct: 0.01,
        score: 85,
        isUptrend: true,
        recommendedSide: 'LONG',
        recommendedLeverage: 3,
        lowerPrice: 2900,
        upperPrice: 3300,
        gridCount: 6,
        takeProfitPercent: 10,
        stopLossPercent: 4,
        tp1Percent: 3,
        tp2Percent: 6,
        tp3Percent: 10,
        reason: 'Cross Uptrend',
        source: 'BINANCE_FUTURES_SCANNER',
      },
    ],
    nowMs: now + 2000,
  });
  assert.equal(futLaunch.launchedCount, 1);
  assert.equal(futLaunch.updatedSession.bots[0].config.marginType, 'CROSS');
});

test('Cloud Server Auto-Runner wakes up on new trading day when browser is closed to renew Circuit Breaker & auto-resume paused bots', () => {
  const sameDayMs = Date.parse('2026-12-14T16:00:00.000Z'); // 21:30 Asia/Colombo on 2026-12-14
  const nextDayMs = Date.parse('2026-12-14T18:35:00.000Z'); // 00:05 Asia/Colombo on 2026-12-15

  const cbPausedBot: BotModel = {
    id: 'b_srv_cb_renew',
    name: 'BTC Midnight Auto-Resume',
    pair: 'BTC/USDT',
    strategy: 'GRID',
    status: 'PAUSED',
    pausedBy: 'CIRCUIT_BREAKER',
    pauseReason: 'Daily limit reached (3/3 losses)',
    pausedMode: 'PAPER',
    mode: 'PAPER',
    config: {
      investmentAmount: 200,
      takeProfitPercent: 3,
      stopLossPercent: 1.5,
      gridCount: 5,
    },
    activeOrdersCount: 0,
    activeGridOrders: [],
    dailyLosses: 3,
    lastLossDate: '2026-12-14',
    totalPnL: -30,
    pnlPercent: -15,
    tradesExecuted: 3,
    winCount: 0,
    lossCount: 3,
    createdTime: '2026-12-14T04:00:00.000Z',
    lastActivityAt: '2026-12-14T10:00:00.000Z',
    logs: [
      {
        id: 'l_cb_prev',
        timestamp: '2026-12-14T10:00:00.000Z',
        level: 'ERROR',
        message: '🛑 [CIRCUIT BREAKER 🫷] Bot automatically paused (PAPER): Daily limit reached (3/3 losses)',
      },
    ],
  };

  const session: ServerRunnerUserSession = {
    uid: 'user_overnight_cb',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
    clientVisible: false, // Browser is closed
    lastClientHeartbeatAt: sameDayMs - CLIENT_TAKEOVER_STALE_MS - 10_000,
    lastClientSyncAt: sameDayMs - 60_000,
    bots: [cbPausedBot],
    orders: [],
    profile: makeProfile({
      timezone: 'Asia/Colombo',
      dailyLossProtection: {
        enabled: true,
        maxLossesPerDay: 3,
        currentDayLosses: 3,
        consecutiveLosses: 3,
        consecutiveLossLimit: 3,
        autoPauseBots: true,
        lastLossDate: '2026-12-14',
        isCircuitBreakerTripped: true,
        trippedReason: 'Daily limit reached (3/3 losses)',
      },
    }),
    exchangeKeys: [],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  // Same trading day: all bots paused -> server must NOT evaluate
  assert.equal(hasPendingNewDayLossRenewal(session, sameDayMs), false);
  assert.equal(shouldServerEvaluateUser(session, sameDayMs), false);

  // Midnight crossed in Asia/Colombo -> server MUST wake up even with browser closed and no tickers yet
  assert.equal(hasPendingNewDayLossRenewal(session, nextDayMs), true);
  assert.equal(shouldServerEvaluateUser(session, nextDayMs), true);

  const tickRes = evaluateServerUserTick({
    session,
    tickers: [],
    nowMs: nextDayMs,
  });

  assert.equal(tickRes.changed, true);
  assert.equal(tickRes.updatedSession.profile.dailyLossProtection.isCircuitBreakerTripped, false);
  assert.equal(tickRes.updatedSession.profile.dailyLossProtection.currentDayLosses, 0);
  assert.equal(tickRes.updatedSession.profile.dailyLossProtection.lastLossDate, '2026-12-15');
  assert.equal(tickRes.updatedSession.bots[0].status, 'RUNNING');
  assert.equal(tickRes.updatedSession.bots[0].dailyLosses, 0);

  // Subsequent tick on the same new day has bot RUNNING normally
  assert.equal(hasPendingNewDayLossRenewal(tickRes.updatedSession, nextDayMs + 10_000), false);
  assert.equal(shouldServerEvaluateUser(tickRes.updatedSession, nextDayMs + 10_000), true);
});

test('resolveServerRunnerSyncUpdate prunes deletedBotIds, deletedOrderIds, and historyClearedAtMap and persists tombstones across disk/client serialization', () => {
  const now = Date.now();
  const botKeep = makeBot({ id: 'bot_keep_1', pair: 'BTC/USDT' });
  const botDelete = makeBot({ id: 'bot_paper_del_1', pair: 'SOL/USDT' });
  const oldOrder = {
    id: 'ord_old_paper_1',
    botId: 'bot_paper_del_1',
    symbol: 'SOL/USDT',
    side: 'BUY' as const,
    type: 'MARKET' as const,
    price: 150,
    amount: 1,
    total: 150,
    fee: 0.15,
    status: 'FILLED' as const,
    timestamp: new Date(now - 60_000).toISOString(),
    isDemo: true,
    mode: 'PAPER' as const,
  };
  const liveOrder = {
    ...oldOrder,
    id: 'ord_live_keep_1',
    botId: 'bot_keep_1',
    symbol: 'BTC/USDT',
    isDemo: false,
    mode: 'LIVE' as const,
  };

  const existing: ServerRunnerUserSession = {
    uid: 'user_tombstones',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
    clientVisible: true,
    lastClientHeartbeatAt: now - 5_000,
    lastClientSyncAt: now - 5_000,
    bots: [botKeep, botDelete],
    orders: [oldOrder, liveOrder],
    profile: makeProfile(),
    exchangeKeys: [],
    serverRevision: 10,
    serverTickCount: 5,
    serverTradesExecuted: 2,
    recentServerEvents: [],
  };

  // Even a stale HEARTBEAT carrying deletedBotIds + historyClearedAtMap prunes server cache
  const staleRes = resolveServerRunnerSyncUpdate({
    uid: 'user_tombstones',
    existing,
    body: {
      syncReason: 'HEARTBEAT',
      knownServerRevision: 5,
      clientVisible: true,
      deletedBotIds: ['bot_paper_del_1'],
      historyClearedAtMap: { PAPER: now - 10_000 },
    },
    nowMs: now,
  });
  assert.equal(staleRes.shouldPersist, true);
  assert.deepEqual(
    staleRes.nextSession.bots.map((b) => b.id),
    ['bot_keep_1']
  );
  assert.deepEqual(
    staleRes.nextSession.orders.map((o) => o.id),
    ['ord_live_keep_1']
  );

  // Subsequent sync attempting to re-send deleted bot & deleted order must NOT resurrect them
  const resSync = resolveServerRunnerSyncUpdate({
    uid: 'user_tombstones',
    existing: staleRes.nextSession,
    body: {
      syncReason: 'USER_ACTION',
      knownServerRevision: staleRes.nextSession.serverRevision,
      clientVisible: true,
      bots: [botKeep, botDelete],
      orders: [oldOrder, liveOrder],
      profile: makeProfile(),
      deletedOrderIds: ['ord_live_keep_1'],
    },
    nowMs: now + 1000,
  });
  assert.deepEqual(
    resSync.nextSession.bots.map((b) => b.id),
    ['bot_keep_1']
  );
  assert.equal(resSync.nextSession.orders.length, 0);

  const disk = sanitizeSessionForDisk(resSync.nextSession) as Record<string, unknown>;
  assert.deepEqual(disk.deletedBotIds, ['bot_paper_del_1']);
  assert.deepEqual(disk.deletedOrderIds, ['ord_live_keep_1']);
  assert.deepEqual(disk.historyClearedAtMap, { PAPER: now - 10_000 });

  const client = sanitizeSessionForClient(resSync.nextSession, now + 1000);
  assert.deepEqual(client.deletedBotIds, ['bot_paper_del_1']);
  assert.deepEqual(client.deletedOrderIds, ['ord_live_keep_1']);
  assert.deepEqual(client.historyClearedAtMap, { PAPER: now - 10_000 });
});

test('resolveServerRunnerSyncUpdate clears server orders when historyClearedAtMap.ALL advances even with empty bots', () => {
  const now = Date.now();
  const existing = {
    uid: 'u_reset_all',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER' as const,
    clientVisible: true,
    lastClientHeartbeatAt: now - 5_000,
    lastClientSyncAt: now - 5_000,
    bots: [],
    orders: [
      {
        id: 'ord_future_skew_1',
        botId: 'bot_deleted',
        symbol: 'SOL/USDT',
        side: 'SELL' as const,
        type: 'TAKE_PROFIT' as const,
        price: 150,
        amount: 1,
        total: 150,
        fee: 0.1,
        status: 'FILLED' as const,
        timestamp: new Date(now + 60_000).toISOString(),
        isDemo: true,
        mode: 'PAPER' as const,
        outcome: 'WIN' as const,
        pnl: 171.13,
      },
    ],
    profile: makeProfile(),
    exchangeKeys: [],
    scannerBot: null,
    scannerBotRevision: 0,
    serverRevision: 3,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
    historyClearedAtMap: {},
  };

  const res = resolveServerRunnerSyncUpdate({
    uid: 'u_reset_all',
    existing,
    body: {
      knownServerRevision: 3,
      syncReason: 'USER_ACTION',
      bots: [],
      orders: [],
      profile: makeProfile(),
      historyClearedAtMap: { ALL: now },
    },
    nowMs: now,
  });

  assert.equal(res.nextSession.orders.length, 0);
  assert.deepEqual(res.nextSession.historyClearedAtMap, { ALL: now });
});

test('applyServerDeleteBots atomically prunes bots, records tombstones, and optionally pauses Auto-Spot/Auto-Futures Pilots', async () => {
  const { applyServerDeleteBots } = await import('./serverAutoRunnerEngine');
  const now = Date.now();
  const bot1 = makeBot({ id: 'bot_del_1', pair: 'BTC/USDT' });
  const bot2 = makeBot({ id: 'bot_del_2', pair: 'ETH/USDT' });
  const botKeep = makeBot({ id: 'bot_keep_99', pair: 'SOL/USDT' });

  const baseProfile = makeProfile();
  baseProfile.autoSpotPilot = {
    enabled: true,
    maxConcurrentBots: 3,
    capitalPerBot: 500,
    strategyPreference: 'AUTO',
  };
  baseProfile.autoFuturesPilot = {
    enabled: true,
    maxConcurrentBots: 2,
    capitalPerBot: 300,
    leverage: 3,
    marginType: 'ISOLATED',
    sidePreference: 'AUTO',
  };

  const existing: ServerRunnerUserSession = {
    uid: 'user_del_endpoint',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
    clientVisible: true,
    lastClientHeartbeatAt: now - 5_000,
    lastClientSyncAt: now - 5_000,
    bots: [bot1, bot2, botKeep],
    orders: [],
    profile: baseProfile,
    exchangeKeys: [],
    serverRevision: 42,
    serverTickCount: 10,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  const res = applyServerDeleteBots({
    uid: 'user_del_endpoint',
    existing,
    botIds: ['bot_del_1', 'bot_del_2'],
    pauseAutoSpotPilot: true,
    pauseAutoFuturesPilot: true,
    nowMs: now,
  });

  assert.equal(res.removedCount, 2);
  assert.equal(res.nextSession.serverRevision, 43);
  assert.deepEqual(res.nextSession.bots.map((b) => b.id), ['bot_keep_99']);
  assert.deepEqual(res.nextSession.deletedBotIds, ['bot_del_1', 'bot_del_2']);
  assert.equal(res.nextSession.profile.autoSpotPilot?.enabled, false);
  assert.equal(res.nextSession.profile.autoFuturesPilot?.enabled, false);

  const clientView = sanitizeSessionForClient(res.nextSession, now + 500);
  assert.equal(clientView.profilePatch.autoSpotPilot?.enabled, false);
  assert.equal(clientView.profilePatch.autoFuturesPilot?.enabled, false);

  // Stale client with old autoSpotPilot.enabled = true must NOT re-enable paused pilot or resurrect deleted bots
  const staleRes = resolveServerRunnerSyncUpdate({
    uid: 'user_del_endpoint',
    existing: res.nextSession,
    body: {
      knownServerRevision: 10,
      syncReason: 'USER_ACTION',
      bots: [bot1, botKeep],
      orders: [],
      profile: {
        ...baseProfile,
        autoSpotPilot: { ...baseProfile.autoSpotPilot!, enabled: true },
        autoFuturesPilot: { ...baseProfile.autoFuturesPilot!, enabled: true },
      },
    },
    nowMs: now + 1000,
  });
  assert.deepEqual(staleRes.nextSession.bots.map((b) => b.id), ['bot_keep_99']);
  assert.equal(staleRes.nextSession.profile.autoSpotPilot?.enabled, false);
  assert.equal(staleRes.nextSession.profile.autoFuturesPilot?.enabled, false);
});

test('maybeLaunchAutoPilotBotsOnServer respects profile timezone (Asia/Colombo vs UTC) and blocks spawning when Circuit Breaker is tripped', () => {
  // 2026-12-16T21:54:37Z is 2026-12-17 03:24 AM in Asia/Colombo (UTC+5:30), still 2026-12-16 in UTC
  const nowMs = Date.parse('2026-12-16T21:54:37.000Z');
  const prof = makeProfile({
    timezone: 'Asia/Colombo',
    dailyLossProtection: {
      enabled: true,
      maxLossesPerDay: 3,
      currentDayLosses: 3,
      consecutiveLosses: 3,
      consecutiveLossLimit: 3,
      autoPauseBots: true,
      lastLossDate: '2026-12-17',
      isCircuitBreakerTripped: true,
      trippedAt: '2026-12-16T21:54:27.444Z',
      trippedReason: 'Daily limit reached (3/3 losses)',
      trippedMode: 'PAPER',
    },
  });
  prof.autoSpotPilot = {
    enabled: true,
    maxConcurrentBots: 3,
    capitalPerBot: 500,
    strategyPreference: 'AUTO',
  };

  const session: ServerRunnerUserSession = {
    uid: 'user_colombo_tz',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
    clientVisible: false,
    lastClientHeartbeatAt: nowMs - CLIENT_TAKEOVER_STALE_MS - 10_000,
    lastClientSyncAt: nowMs - 60_000,
    bots: [],
    orders: [],
    profile: prof,
    exchangeKeys: [],
    serverRevision: 10,
    serverTickCount: 5,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  const launchRes = maybeLaunchAutoPilotBotsOnServer({
    session,
    spotCandidates: [
      {
        symbol: 'PEPE/USDT',
        baseAsset: 'PEPE',
        quoteAsset: 'USDT',
        name: 'Pepe',
        price: 0.000012,
        change24h: 4.5,
        volatilityPct: 6.2,
        volume24h: 250_000_000,
        high24h: 0.000013,
        low24h: 0.000011,
        lowerPrice: 0.000011,
        upperPrice: 0.0000135,
        gridCount: 6,
        recommendedStrategy: 'REAL_SMART_CONFLUENCE',
        score: 88,
        isUptrend: true,
        takeProfitPercent: 3.5,
        stopLossPercent: 2.0,
        source: 'BINANCE_SPOT_SCANNER',
        reason: 'Strong uptrend',
        rangePositionPct: 65,
      },
    ],
    tickers: [
      {
        symbol: 'PEPE/USDT',
        name: 'Pepe',
        price: 0.000012,
        change24h: 4.5,
        volume24h: 250_000_000,
        high24h: 0.000013,
        low24h: 0.000011,
        sparkline: [0.000011, 0.000012],
        baseAsset: 'PEPE',
        quoteAsset: 'USDT',
      },
    ],
    nowMs,
  });

  assert.equal(launchRes.launchedCount, 0);
  assert.equal(launchRes.updatedSession.bots.length, 0);
});

test('reconcileRunnerSessionState prunes phantom zero-trade Circuit-Breaker server auto-spawns and preserves explicit CB reset + resume on sync', () => {
  const trippedIso = '2026-12-16T21:54:27.444Z';
  const phantomBot1 = makeBot({
    id: 'bot_auto_srv_loop_1',
    pair: 'PEPE/USDT',
    status: 'PAUSED',
    pausedBy: 'CIRCUIT_BREAKER',
    tradesExecuted: 0,
    createdTime: '2026-12-16T21:54:37.000Z',
    lastActivityAt: '2026-12-16T21:54:37.500Z',
  });
  const phantomBot2 = makeBot({
    id: 'bot_auto_srv_loop_2',
    pair: 'PEPE/USDT',
    status: 'PAUSED',
    pausedBy: 'CIRCUIT_BREAKER',
    tradesExecuted: 0,
    createdTime: '2026-12-16T21:54:47.000Z',
    lastActivityAt: '2026-12-16T21:54:47.500Z',
  });
  const realBot = makeBot({
    id: 'bot_manual_real_1',
    pair: 'BTC/USDT',
    status: 'PAUSED',
    pausedBy: 'CIRCUIT_BREAKER',
    tradesExecuted: 2,
    lastExecutionTimestamp: Date.parse('2026-12-16T21:54:27.000Z'),
    createdTime: '2026-12-16T10:00:00.000Z',
    lastActivityAt: trippedIso,
  });

  const existing: ServerRunnerUserSession = {
    uid: 'user_prune_reset',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
    clientVisible: true,
    lastClientHeartbeatAt: Date.parse(trippedIso) + 5000,
    lastClientSyncAt: Date.parse(trippedIso) + 5000,
    bots: [phantomBot1, phantomBot2, realBot],
    orders: [],
    profile: makeProfile({
      timezone: 'Asia/Colombo',
      dailyLossProtection: {
        enabled: true,
        maxLossesPerDay: 3,
        currentDayLosses: 3,
        consecutiveLosses: 3,
        consecutiveLossLimit: 3,
        autoPauseBots: true,
        lastLossDate: '2026-12-17',
        isCircuitBreakerTripped: true,
        trippedAt: trippedIso,
        trippedReason: 'Daily limit reached (3/3 losses)',
        lastResetAtMs: 1000,
      },
    }),
    exchangeKeys: [],
    serverRevision: 20,
    serverTickCount: 10,
    serverTradesExecuted: 2,
    recentServerEvents: [],
  };

  const rec = reconcileRunnerSessionState(existing);
  assert.equal(rec.changed, true);
  assert.deepEqual(
    rec.session.bots.map((b) => b.id),
    ['bot_manual_real_1']
  );
  assert.ok(rec.session.deletedBotIds?.includes('bot_auto_srv_loop_1'));
  assert.ok(rec.session.deletedBotIds?.includes('bot_auto_srv_loop_2'));

  // Now simulate client clicking Reset + Resume All Bots slightly behind serverRevision (isStaleClient = true)
  const resumeAtMs = Date.parse('2026-12-16T21:55:00.000Z');
  const resumeIso = new Date(resumeAtMs).toISOString();
  const resumedRealBot: BotModel = {
    ...realBot,
    status: 'RUNNING',
    pausedBy: undefined,
    pauseReason: undefined,
    startedAt: resumeIso,
    lastActivityAt: resumeIso,
  };
  const syncRes = resolveServerRunnerSyncUpdate({
    uid: 'user_prune_reset',
    existing: rec.session,
    body: {
      knownServerRevision: 15, // Stale revision from background loop
      syncReason: 'USER_ACTION',
      clientVisible: true,
      bots: [resumedRealBot],
      orders: [],
      profile: makeProfile({
        timezone: 'Asia/Colombo',
        dailyLossProtection: {
          enabled: true,
          maxLossesPerDay: 3,
          currentDayLosses: 0,
          consecutiveLosses: 0,
          consecutiveLossLimit: 3,
          autoPauseBots: true,
          lastLossDate: '2026-12-17',
          isCircuitBreakerTripped: false,
          lastResetAtMs: resumeAtMs,
        },
      }),
    },
    nowMs: resumeAtMs + 500,
  });

  assert.equal(syncRes.nextSession.profile.dailyLossProtection.isCircuitBreakerTripped, false);
  assert.equal(syncRes.nextSession.profile.dailyLossProtection.currentDayLosses, 0);
  assert.equal(syncRes.nextSession.profile.dailyLossProtection.lastResetAtMs, resumeAtMs);
  assert.equal(syncRes.nextSession.bots.length, 1);
  assert.equal(syncRes.nextSession.bots[0].status, 'RUNNING');
});

test('resolveServerRunnerSyncUpdate honors Auto-Pilot OFF from client over stale serverRevision across HEARTBEAT and USER_ACTION', () => {
  const now = Date.now();
  const serverProfile = makeProfile({
    autoSpotPilot: {
      enabled: true,
      maxConcurrentBots: 3,
      capitalPerBot: 500,
      strategyPreference: 'AUTO',
      updatedAt: now - 10_000,
    },
    autoFuturesPilot: {
      enabled: true,
      maxConcurrentBots: 2,
      capitalPerBot: 300,
      leverage: 3,
      marginType: 'ISOLATED',
      sidePreference: 'AUTO',
      updatedAt: now - 10_000,
    },
  });

  const existing: ServerRunnerUserSession = {
    uid: 'user_pilot_off_stale',
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
    clientVisible: false,
    lastClientHeartbeatAt: now - CLIENT_TAKEOVER_STALE_MS - 5_000,
    lastClientSyncAt: now - 20_000,
    bots: [],
    orders: [],
    profile: serverProfile,
    exchangeKeys: [],
    serverRevision: 30,
    serverTickCount: 15,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  // Case 1: Stale HEARTBEAT carrying a newer updatedAt OFF toggle must persist OFF instead of reverting to ON
  const hbRes = resolveServerRunnerSyncUpdate({
    uid: 'user_pilot_off_stale',
    existing,
    body: {
      knownServerRevision: 25,
      syncReason: 'HEARTBEAT',
      clientVisible: true,
      bots: [],
      orders: [],
      profile: {
        ...serverProfile,
        autoSpotPilot: {
          ...serverProfile.autoSpotPilot!,
          enabled: false,
          updatedAt: now,
        },
        autoFuturesPilot: {
          ...serverProfile.autoFuturesPilot!,
          enabled: false,
          updatedAt: now,
        },
      },
    },
    nowMs: now + 100,
  });

  assert.equal(hbRes.shouldPersist, true);
  assert.equal(hbRes.nextSession.profile.autoSpotPilot?.enabled, false);
  assert.equal(hbRes.nextSession.profile.autoFuturesPilot?.enabled, false);
  assert.equal(hbRes.nextSession.serverRevision, 31);
  assert.equal(shouldServerRunAutoPilot(hbRes.nextSession, now + CLIENT_TAKEOVER_STALE_MS + 1000), false);

  // Case 2: Stale USER_ACTION turning pilots OFF even without updatedAt timestamps must still honor explicit OFF
  const uaRes = resolveServerRunnerSyncUpdate({
    uid: 'user_pilot_off_stale',
    existing: {
      ...existing,
      profile: {
        ...serverProfile,
        autoSpotPilot: { ...serverProfile.autoSpotPilot!, updatedAt: undefined },
        autoFuturesPilot: { ...serverProfile.autoFuturesPilot!, updatedAt: undefined },
      },
    },
    body: {
      knownServerRevision: 25,
      syncReason: 'USER_ACTION',
      clientVisible: true,
      bots: [],
      orders: [],
      profile: {
        ...serverProfile,
        autoSpotPilot: { ...serverProfile.autoSpotPilot!, enabled: false, updatedAt: undefined },
        autoFuturesPilot: { ...serverProfile.autoFuturesPilot!, enabled: false, updatedAt: undefined },
      },
    },
    nowMs: now + 200,
  });

  assert.equal(uaRes.nextSession.profile.autoSpotPilot?.enabled, false);
  assert.equal(uaRes.nextSession.profile.autoFuturesPilot?.enabled, false);
  assert.equal(shouldServerRunAutoPilot(uaRes.nextSession, now + CLIENT_TAKEOVER_STALE_MS + 2000), false);
});
