import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIENT_TAKEOVER_STALE_MS,
  evaluateServerUserTick,
  isValidRunnerUid,
  sanitizeSessionForClient,
  sanitizeSessionForDisk,
  ServerRunnerUserSession,
  shouldServerEvaluateUser,
} from './serverAutoRunnerEngine';
import { BotModel, CryptoTicker, UserProfile } from '../types/trading';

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
