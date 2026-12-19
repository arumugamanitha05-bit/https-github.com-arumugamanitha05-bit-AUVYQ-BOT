import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTradingSyncTracker,
  fromTradingBotDoc,
  fromTradingOrderDoc,
  isNotFoundError,
  isOfflineOrUnavailableError,
  isOrderClearedByCutoff,
  mergeAiChatMessages,
  mergeBotsById,
  mergeNotificationPrefs,
  mergeOrdersById,
  mergeTestWalletStates,
  stripUndefinedDeep,
  toAiChatDoc,
  toIsolatedTestWalletDoc,
  toNotificationPrefsDoc,
  toTradingBotDoc,
  toTradingOrderDoc,
  toWalletSnapshotDoc,
  upsertWithRaceRecovery,
  UserNotificationPrefsFirestoreDoc,
} from './tradingFirestoreService';
import { AiChatMessage, BotModel, IsolatedTestWalletState, Order, UserProfile, WalletAccount } from '../types/trading';

function hasUndefinedDeep(value: unknown): boolean {
  if (value === undefined) return true;
  if (Array.isArray(value)) return value.some(hasUndefinedDeep);
  if (value && typeof value === 'object') {
    return Object.values(value).some(hasUndefinedDeep);
  }
  return false;
}

test('toTradingBotDoc sanitizes bounds, strips undefined, and preserves round-trip fields', () => {
  const rawBot: BotModel = {
    id: 'bot invalid/id!#1',
    name: 'A'.repeat(200),
    pair: 'BTC/USDT',
    strategy: 'GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '10:00:00',
    totalPnL: 42.5,
    pnlPercent: 8.5,
    winCount: 4,
    lossCount: 1,
    tradesExecuted: 5,
    activeOrdersCount: 3,
    highWatermarkPrice: 68500,
    activeTrailingStopPrice: 67900,
    pausedBy: undefined,
    config: {
      investmentAmount: 500,
      lowerPrice: 62000,
      upperPrice: 70000,
      gridCount: 8,
      stopLossPercent: 2.5,
      takeProfitPercent: 5,
      trailingStopEnabled: true,
      leverage: undefined,
    },
    logs: Array.from({ length: 80 }, (_, idx) => ({
      id: `log_${idx}`,
      timestamp: '10:00:00',
      level: 'INFO' as const,
      message: `msg_${idx}`,
    })),
    activeGridOrders: Array.from({ length: 60 }, (_, idx) => ({
      id: `grid_${idx}`,
      side: 'BUY' as const,
      type: 'LIMIT' as const,
      price: 63000 + idx * 10,
      amount: 0.001,
      total: 63,
      status: 'OPEN' as const,
      createdAt: '2026-01-01T00:00:00.000Z',
    })),
  };

  const doc = toTradingBotDoc('uid_123', rawBot);
  assert.equal(hasUndefinedDeep(doc), false);
  assert.match(doc.botId, /^[a-zA-Z0-9_-]+$/);
  assert.equal(doc.name.length, 120);
  assert.equal(doc.recentLogs.length, 50);
  assert.equal(doc.activeGridOrders.length, 40);

  const restored = fromTradingBotDoc(doc);
  assert.equal(restored.id, doc.botId);
  assert.equal(restored.highWatermarkPrice, 68500);
  assert.equal(restored.activeTrailingStopPrice, 67900);
  assert.equal(restored.activeGridOrders?.length, 40);
});

test('toTradingOrderDoc & toWalletSnapshotDoc bound payloads cleanly without undefined', () => {
  const order: Order = {
    id: 'ord_99',
    botId: 'bot_1',
    symbol: 'ETH/USDT',
    side: 'SELL',
    type: 'MARKET',
    price: 3400,
    amount: 0.5,
    total: 1700,
    fee: 1.7,
    status: 'FILLED',
    timestamp: '2026-01-01T12:00:00.000Z',
    isDemo: false,
    mode: 'PAPER',
    outcome: 'WIN',
    pnl: 24.5,
    reason: 'R'.repeat(400),
    slippageCostUsdt: 0.45,
    spreadPercentAtExecution: 0.02,
  };

  const orderDoc = toTradingOrderDoc('uid_123', order, true);
  assert.equal(hasUndefinedDeep(orderDoc), false);
  assert.equal(orderDoc.reason.length, 300);
  assert.equal(orderDoc.isTestWalletOrder, true);

  const restoredOrder = fromTradingOrderDoc(orderDoc);
  assert.equal(restoredOrder.id, 'ord_99');
  assert.equal(restoredOrder.pnl, 24.5);

  const wallet: WalletAccount = {
    mode: 'PAPER',
    initialDeposit: 25000,
    preLedgerBaselineCash: 25000,
    availableUsdt: 24500,
    reservedUsdt: 500,
    totalCash: 25000,
    realizedPnl: 15,
    totalFeesPaid: 3.2,
    holdings: {
      BTC: {
        asset: 'BTC',
        available: 0.05,
        reserved: 0,
        freeQuantity: 0.05,
        lockedQuantity: 0,
        totalQuantity: 0.05,
        averageCostBasis: 65000,
      },
    },
    cashReservations: {},
    ledger: Array.from({ length: 130 }, (_, i) => ({
      txId: `tx_${i}`,
      idempotencyKey: `key_${i}`,
      timestamp: '2026-01-01T00:00:00.000Z',
      mode: 'PAPER' as const,
      type: 'BUY_FILL' as const,
      asset: 'USDT',
      cashDelta: -10,
      availableCashDelta: -10,
      reservedCashDelta: 0,
      assetDelta: 0.001,
      freeAssetDelta: 0.001,
      lockedAssetDelta: 0,
      balanceAfter: 25000 - i * 10,
      availableAfter: 25000 - i * 10,
      reservedAfter: 0,
      note: 'fill',
    })),
    appliedTransactionKeys: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const snap = toWalletSnapshotDoc('uid_123', wallet);
  assert.equal(hasUndefinedDeep(snap), false);
  assert.equal(snap.recentLedger.length, 100);
});

test('mergeBotsById & mergeOrdersById preserve existing local history non-destructively', () => {
  const localBot: BotModel = {
    id: 'local_bot_1',
    name: 'Local Existing Bot',
    pair: 'BTC/USDT',
    strategy: 'DCA',
    mode: 'PAPER',
    status: 'PAUSED',
    createdTime: '09:00:00',
    totalPnL: 18,
    pnlPercent: 3.6,
    winCount: 2,
    lossCount: 0,
    tradesExecuted: 2,
    activeOrdersCount: 0,
    config: { investmentAmount: 500 },
    logs: [],
  };

  // Cloud empty on first connect MUST keep localBot intact
  const mergedEmpty = mergeBotsById([localBot], []);
  assert.equal(mergedEmpty.length, 1);
  assert.equal(mergedEmpty[0].id, 'local_bot_1');

  // Deleted local bot ID must NOT be resurrected by cloud snapshot
  const mergedWithDeletion = mergeBotsById(
    [localBot],
    [{ ...localBot, id: 'deleted_bot_2', name: 'Ghost' }, localBot],
    new Set(['deleted_bot_2'])
  );
  assert.equal(mergedWithDeletion.length, 1);

  // Order merge prefers terminal FILLED over OPEN
  const openLocal: Order = {
    id: 'ord_5',
    symbol: 'SOL/USDT',
    side: 'BUY',
    type: 'LIMIT',
    price: 150,
    amount: 1,
    total: 150,
    fee: 0.15,
    status: 'OPEN',
    timestamp: '2026-01-01T10:00:00.000Z',
    isDemo: false,
    mode: 'PAPER',
  };
  const filledCloud: Order = { ...openLocal, status: 'FILLED', outcome: 'ENTRY' };
  const mergedOrders = mergeOrdersById([openLocal], [filledCloud]);
  assert.equal(mergedOrders.length, 1);
  assert.equal(mergedOrders[0].status, 'FILLED');
});

test('toIsolatedTestWalletDoc & mergeTestWalletStates preserve $100 TEST WALLET integrity', () => {
  const state: IsolatedTestWalletState = {
    walletId: 'TEST_WALLET_100',
    label: 'TEST WALLET',
    initialBalanceUsdt: 100,
    unallocatedReserveFloorUsdt: 30,
    wallet: {
      mode: 'PAPER',
      initialDeposit: 100,
      preLedgerBaselineCash: 100,
      availableUsdt: 100,
      reservedUsdt: 0,
      totalCash: 100,
      realizedPnl: 0,
      totalFeesPaid: 0,
      holdings: {},
      cashReservations: {},
      ledger: [],
      appliedTransactionKeys: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    bots: [],
    orders: [],
    protection: {
      enabled: true,
      maxLossesPerDay: 3,
      currentDayLosses: 0,
      consecutiveLosses: 0,
      consecutiveLossLimit: 3,
      autoPauseBots: true,
      lastLossDate: '2026-01-01',
      isCircuitBreakerTripped: false,
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const doc = toIsolatedTestWalletDoc('uid_1', state);
  assert.equal(hasUndefinedDeep(doc), false);
  assert.equal(doc.label, 'TEST WALLET');
  assert.equal(doc.unallocatedReserveFloorUsdt, 30);

  const cloudTestOrder: Order = {
    id: 'test_ord_1',
    botId: 'test_bot_a',
    symbol: 'BTC/USDT',
    side: 'BUY',
    type: 'MARKET',
    price: 65000,
    amount: 0.0005,
    total: 32.5,
    fee: 0.0325,
    status: 'FILLED',
    timestamp: '2026-01-01T01:00:00.000Z',
    isDemo: false,
    mode: 'PAPER',
    outcome: 'ENTRY',
  };

  const merged = mergeTestWalletStates(state, { ...doc, ordersCount: 1 }, [cloudTestOrder]);
  assert.equal(merged.orders.length, 1);
  assert.equal(merged.orders[0].id, 'test_ord_1');
});

test('isOfflineOrUnavailableError identifies offline/unavailable errors while preserving permission errors', () => {
  assert.equal(
    isOfflineOrUnavailableError(new Error('Failed to get document because the client is offline.')),
    true
  );
  assert.equal(isOfflineOrUnavailableError({ code: 'unavailable', message: 'Network unavailable' }), true);
  assert.equal(
    isOfflineOrUnavailableError({
      code: 'unknown',
      message: 'Fetching auth token failed: Firebase: Error (auth/network-request-failed).',
    }),
    true
  );
  assert.equal(
    isOfflineOrUnavailableError({ code: 'auth/network-request-failed', message: 'Network request failed' }),
    true
  );
  assert.equal(
    isOfflineOrUnavailableError({ code: 'invalid-argument', message: 'missing stream token' }),
    true
  );
  assert.equal(
    isOfflineOrUnavailableError({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }),
    false
  );
});

test('toAiChatDoc & mergeAiChatMessages persist conversation non-destructively and respect explicit resetAtIso', () => {
  const m1: AiChatMessage = {
    id: 'usr_1',
    role: 'user',
    content: 'Check BTC/USDT',
    timestamp: '10:00 AM',
    createdAtIso: '2026-11-20T10:00:00.000Z',
    suggestedBot: undefined,
  };
  const m2: AiChatMessage = {
    id: 'ast_1',
    role: 'assistant',
    content: 'BTC/USDT looks bullish.',
    timestamp: '10:00 AM',
    createdAtIso: '2026-11-20T10:00:03.000Z',
    sentiment: 'BULLISH',
  };

  const docPayload = toAiChatDoc('uid_1', [
    { id: 'msg_welcome', role: 'assistant', content: 'Hi', timestamp: '10:00 AM' },
    m1,
    m2,
  ]);
  assert.equal(hasUndefinedDeep(docPayload), false);
  assert.equal(docPayload.chatId, 'default_copilot');
  assert.equal(docPayload.messages.length, 2);

  // Hydrates cloud messages when local storage is empty
  const hydrated = mergeAiChatMessages([], docPayload, '');
  assert.equal(hydrated.length, 2);
  assert.equal(hydrated[0].id, 'usr_1');
  assert.equal(hydrated[1].id, 'ast_1');

  // Preserves local messages when cloud is empty
  const preserved = mergeAiChatMessages([m1], null, '');
  assert.equal(preserved.length, 1);
  assert.equal(preserved[0].id, 'usr_1');

  // Respects explicit remote reset over stale local messages
  const afterRemoteReset = mergeAiChatMessages(
    [m1, m2],
    {
      ...docPayload,
      messages: [],
      resetAtIso: '2026-11-20T10:05:00.000Z',
    },
    ''
  );
  assert.equal(afterRemoteReset.length, 0);
});

test('toTradingBotDoc & fromTradingBotDoc preserve all Futures Multi-TP config & 23-field FuturesPosition', () => {
  const futBot: BotModel = {
    id: 'bot_fut_multitp_fs',
    name: 'SOL 5x Multi-TP',
    pair: 'SOL/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-23T00:00:00Z',
    totalPnL: 12.4,
    pnlPercent: 4.1,
    winCount: 1,
    lossCount: 0,
    tradesExecuted: 2,
    activeOrdersCount: 1,
    config: {
      investmentAmount: 300,
      leverage: 5,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      multiTpEnabled: true,
      tp1Percent: 2.0,
      tp2Percent: 4.0,
      tp3Percent: 6.0,
      tp1ClosePercent: 40,
      tp2ClosePercent: 35,
      moveSlOnTp1: true,
      takeProfitPercent: 6.0,
      stopLossPercent: 3.0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.4,
    },
    futuresPosition: {
      id: 'fpos_1',
      botId: 'bot_fut_multitp_fs',
      symbol: 'SOL/USDT',
      side: 'LONG',
      leverage: 5,
      marginType: 'ISOLATED',
      marginUsed: 180,
      quantity: 12,
      entryPrice: 70,
      entryTotal: 840,
      entryFee: 0.34,
      liquidationPrice: 58.1,
      takeProfitPrice: 70.84,
      stopLossPrice: 70.07,
      bestPrice: 70.35,
      openedAt: '2026-11-23T00:01:00Z',
      initialQuantity: 20,
      initialMarginUsed: 300,
      tp1Price: 70.28,
      tp2Price: 70.56,
      tp3Price: 70.84,
      tp1Hit: true,
      tp2Hit: false,
    },
    logs: [],
  };

  const doc = toTradingBotDoc('uid_fut', futBot);
  assert.equal(hasUndefinedDeep(doc), false);

  const restored = fromTradingBotDoc(doc);
  assert.equal(restored.config.multiTpEnabled, true);
  assert.equal(restored.config.tp1Percent, 2.0);
  assert.equal(restored.config.tp2Percent, 4.0);
  assert.equal(restored.config.tp3Percent, 6.0);
  assert.equal(restored.futuresPosition?.tp1Price, 70.28);
  assert.equal(restored.futuresPosition?.tp2Price, 70.56);
  assert.equal(restored.futuresPosition?.tp3Price, 70.84);
  assert.equal(restored.futuresPosition?.tp1Hit, true);
  assert.equal(restored.futuresPosition?.tp2Hit, false);
  assert.equal(restored.futuresPosition?.initialQuantity, 20);
  assert.equal(restored.futuresPosition?.initialMarginUsed, 300);
});

test('toTradingBotDoc & toTradingOrderDoc normalize lifecycle and entry/exit timestamps to UTC ISO across round-trip', () => {
  const bot: BotModel = {
    id: 'bot_utc_1',
    name: 'UTC Lifecycle Bot',
    pair: 'BTC/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-29T10:30:00+05:30',
    startedAt: '2026-11-29T11:00:00+05:30',
    lastActivityAt: '2026-11-29T12:15:30+05:30',
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    config: { investmentAmount: 250 },
    logs: [{ id: 'l1', timestamp: '2026-11-29T12:15:30+05:30', level: 'INFO', message: 'Started' }],
  };

  const botDoc = toTradingBotDoc('uid_utc', bot);
  assert.equal(botDoc.createdTime, '2026-11-29T05:00:00.000Z');
  assert.equal(botDoc.startedAt, '2026-11-29T05:30:00.000Z');
  assert.equal(botDoc.lastActivityAt, '2026-11-29T06:45:30.000Z');
  assert.equal(botDoc.recentLogs[0].timestamp, '2026-11-29T06:45:30.000Z');

  const restoredBot = fromTradingBotDoc(botDoc);
  assert.equal(restoredBot.createdTime, '2026-11-29T05:00:00.000Z');
  assert.equal(restoredBot.startedAt, '2026-11-29T05:30:00.000Z');
  assert.equal(restoredBot.lastActivityAt, '2026-11-29T06:45:30.000Z');

  const exitOrder: Order = {
    id: 'ord_exit_utc',
    botId: 'bot_utc_1',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 72000,
    amount: 0.01,
    total: 720,
    fee: 0.72,
    status: 'FILLED',
    timestamp: '2026-11-29T12:45:00+05:30',
    entryTimestamp: '2026-11-29T11:30:00+05:30',
    exitTimestamp: '2026-11-29T12:45:00+05:30',
    isDemo: false,
    mode: 'PAPER',
    outcome: 'WIN',
    pnl: 15,
  };

  const orderDoc = toTradingOrderDoc('uid_utc', exitOrder, false);
  assert.equal(orderDoc.timestamp, '2026-11-29T07:15:00.000Z');
  assert.equal(orderDoc.entryTimestamp, '2026-11-29T06:00:00.000Z');
  assert.equal(orderDoc.exitTimestamp, '2026-11-29T07:15:00.000Z');

  const restoredOrder = fromTradingOrderDoc(orderDoc);
  assert.equal(restoredOrder.timestamp, '2026-11-29T07:15:00.000Z');
  assert.equal(restoredOrder.entryTimestamp, '2026-11-29T06:00:00.000Z');
  assert.equal(restoredOrder.exitTimestamp, '2026-11-29T07:15:00.000Z');
});

test('toNotificationPrefsDoc normalizes Telegram credentials and mergeNotificationPrefs preserves non-empty local creds', () => {
  const localNotifications: UserProfile['notifications'] = {
    tradeExecuted: true,
    stopLossTriggered: true,
    botErrorAlert: true,
    botStoppedAlert: true,
    dailyPnLSummary: true,
    soundEnabled: true,
    telegramEnabled: true,
    telegramBotToken: 'bot123456789:AAHxyz_1234567890abcdef',
    telegramChatId: ' 987654321 ',
    telegramWebhook: '',
    priceMoveAlertEnabled: true,
    priceMoveThresholdPct: 120,
  };

  const docPayload = toNotificationPrefsDoc('uid/pref#1', localNotifications);
  assert.equal(hasUndefinedDeep(docPayload), false);
  assert.equal(docPayload.prefId, 'notifications');
  assert.equal(docPayload.uid, 'uid_pref_1');
  assert.equal(docPayload.telegramBotToken, '123456789:AAHxyz_1234567890abcdef');
  assert.equal(docPayload.telegramChatId, '987654321');
  assert.equal(docPayload.priceMoveThresholdPct, 50);

  // Hydrates empty local credentials from cloud doc
  const emptyLocal: UserProfile['notifications'] = {
    ...localNotifications,
    telegramBotToken: '',
    telegramChatId: '',
  };
  const cloudDoc: UserNotificationPrefsFirestoreDoc = {
    ...docPayload,
    priceMoveThresholdPct: 4.5,
    soundEnabled: false,
    createdAt: null,
    updatedAt: null,
  };
  const hydrated = mergeNotificationPrefs(emptyLocal, cloudDoc);
  assert.equal(hydrated.telegramBotToken, '123456789:AAHxyz_1234567890abcdef');
  assert.equal(hydrated.telegramChatId, '987654321');
  assert.equal(hydrated.priceMoveThresholdPct, 4.5);
  assert.equal(hydrated.soundEnabled, false);

  // Preserves local creds when cloud doc has empty credentials
  const emptyCloudDoc: UserNotificationPrefsFirestoreDoc = {
    ...cloudDoc,
    telegramBotToken: '',
    telegramChatId: '',
  };
  const preserved = mergeNotificationPrefs(localNotifications, emptyCloudDoc);
  assert.equal(preserved.telegramBotToken, '123456789:AAHxyz_1234567890abcdef');
  assert.equal(preserved.telegramChatId, '987654321');

  // Hydrates token saved alone before Chat ID was entered
  const tokenOnlyLocal: UserProfile['notifications'] = {
    ...localNotifications,
    telegramBotToken: '',
    telegramChatId: '-10011223344',
  };
  const tokenOnlyCloud: UserNotificationPrefsFirestoreDoc = {
    ...cloudDoc,
    telegramBotToken: '555666777:AAH_TOKEN_ONLY_SAVED',
    telegramChatId: '',
  };
  const mergedTokenOnly = mergeNotificationPrefs(tokenOnlyLocal, tokenOnlyCloud);
  assert.equal(mergedTokenOnly.telegramBotToken, '555666777:AAH_TOKEN_ONLY_SAVED');
  assert.equal(mergedTokenOnly.telegramChatId, '-10011223344');

  const localNewerMorning = {
    ...localNotifications,
    morningGreetingEnabled: true,
    lastMorningGreetingDate: '2026-12-10',
  };
  const cloudOlderMorning: UserNotificationPrefsFirestoreDoc = {
    ...cloudDoc,
    morningGreetingEnabled: false,
    lastMorningGreetingDate: '2026-12-09',
  };
  const mergedMorning = mergeNotificationPrefs(localNewerMorning, cloudOlderMorning);
  assert.equal(mergedMorning.morningGreetingEnabled, false);
  assert.equal(mergedMorning.lastMorningGreetingDate, '2026-12-10');
});

test('mergeBotsById honors statsResetAtMs so stale cloud profits never resurrect zeroed bot PnL', () => {
  const resetTs = 1_764_400_000_000;
  const localResetBot: BotModel = {
    id: 'bot_paper_reset',
    name: 'Paper Winner Reset',
    pair: 'BTC/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'PAPER',
    status: 'PAUSED',
    createdTime: '2026-11-28T00:00:00.000Z',
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    statsResetAtMs: resetTs,
    lastExecutionTimestamp: resetTs,
    config: { investmentAmount: 500, leverage: 5 },
    logs: [],
  };
  const staleCloudBot: BotModel = {
    ...localResetBot,
    totalPnL: 245.5,
    pnlPercent: 49.1,
    winCount: 8,
    lossCount: 2,
    tradesExecuted: 10,
    statsResetAtMs: undefined,
    lastExecutionTimestamp: resetTs - 60_000,
    logs: [{ id: 'old_1', timestamp: '2026-11-28T10:00:00.000Z', level: 'SUCCESS', message: 'Old profit +$245.50' }],
  };

  // Local reset is newer -> stale cloud profit must NOT resurrect
  const keptLocal = mergeBotsById([localResetBot], [staleCloudBot]);
  assert.equal(keptLocal.length, 1);
  assert.equal(keptLocal[0].totalPnL, 0);
  assert.equal(keptLocal[0].tradesExecuted, 0);
  assert.equal(keptLocal[0].winCount, 0);
  assert.equal(keptLocal[0].logs.length, 0);

  // Cloud reset is newer -> local stale profit gets zeroed by cloud reset
  const adoptedCloudReset = mergeBotsById([staleCloudBot], [localResetBot]);
  assert.equal(adoptedCloudReset[0].totalPnL, 0);
  assert.equal(adoptedCloudReset[0].tradesExecuted, 0);
  assert.equal(adoptedCloudReset[0].statsResetAtMs, resetTs);

  // Round-trip through Firestore doc preserves statsResetAtMs
  const doc = toTradingBotDoc('uid_1', localResetBot);
  const restored = fromTradingBotDoc(doc);
  assert.equal(restored.statsResetAtMs, resetTs);
});

test('mergeOrdersById respects clearedAtMap cutoffs per mode while preserving Live orders and post-reset Paper orders', () => {
  const cutoffMs = Date.parse('2026-11-29T06:00:00.000Z');
  const clearedAtMap = { PAPER: cutoffMs };

  const oldPaperOrder: Order = {
    id: 'ord_old_paper',
    symbol: 'ETH/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 3500,
    amount: 1,
    total: 3500,
    fee: 1,
    status: 'FILLED',
    timestamp: '2026-11-29T05:30:00.000Z',
    isDemo: true,
    mode: 'PAPER',
    outcome: 'WIN',
    pnl: 120,
  };
  const newPaperOrder: Order = {
    ...oldPaperOrder,
    id: 'ord_new_paper',
    timestamp: '2026-11-29T06:05:00.000Z',
    pnl: 18,
  };
  const liveOrderBeforeCutoff: Order = {
    ...oldPaperOrder,
    id: 'ord_live_1',
    isDemo: false,
    mode: 'LIVE',
    pnl: 42,
  };

  assert.equal(isOrderClearedByCutoff(oldPaperOrder, clearedAtMap), true);
  assert.equal(isOrderClearedByCutoff(newPaperOrder, clearedAtMap), false);
  assert.equal(isOrderClearedByCutoff(liveOrderBeforeCutoff, clearedAtMap), false);

  const merged = mergeOrdersById([], [oldPaperOrder, newPaperOrder, liveOrderBeforeCutoff], new Set(), clearedAtMap);
  assert.deepEqual(
    merged.map((o) => o.id),
    ['ord_new_paper', 'ord_live_1']
  );
});

test('isNotFoundError detects Firestore No document to update errors without false positives on permission errors', () => {
  assert.equal(
    isNotFoundError(new Error('No document to update: projects/p/databases/d/documents/users/u/tradingBots/bot_autofut_aox7yg_0')),
    true
  );
  assert.equal(isNotFoundError({ code: 'not-found', message: 'Document does not exist' }), true);
  assert.equal(isNotFoundError({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }), false);
  const tracker = createTradingSyncTracker();
  assert.ok(tracker.deletedBotIds instanceof Set);
});

test('mergeBotsById never reopens closed Futures/Spot positions or undoes auto-pause when tradesExecuted matches', () => {
  const closedLocalBot: BotModel = {
    id: 'bot_fut_closed_local',
    name: 'NEAR 3x',
    pair: 'NEAR/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'PAPER',
    status: 'PAUSED',
    pausedBy: 'TRADE_COMPLETE',
    pauseReason: 'Auto-paused after WIN',
    createdTime: '2026-12-06T00:00:00Z',
    totalPnL: 1.13,
    pnlPercent: 0.37,
    winCount: 1,
    lossCount: 0,
    tradesExecuted: 2,
    activeOrdersCount: 0,
    lastExecutionTimestamp: 1_765_000_000_000,
    futuresPosition: null,
    config: { investmentAmount: 300, leverage: 3 },
    logs: [],
  };

  const staleCloudWithOpenPos: BotModel = {
    ...closedLocalBot,
    status: 'RUNNING',
    pausedBy: undefined,
    pauseReason: undefined,
    lastExecutionTimestamp: 1_765_000_005_000, // Even slightly skewed clock timestamp
    futuresPosition: {
      id: 'fpos_stale',
      botId: 'bot_fut_closed_local',
      symbol: 'NEAR/USDT',
      side: 'LONG',
      leverage: 3,
      marginType: 'ISOLATED',
      marginUsed: 300,
      quantity: 100,
      entryPrice: 2.5,
      entryTotal: 250,
      entryFee: 0.1,
      liquidationPrice: 1.7,
      takeProfitPrice: 2.6,
      stopLossPrice: 2.4,
      bestPrice: 2.5,
      openedAt: '2026-12-06T00:00:00Z',
    },
  };

  const keptClosed = mergeBotsById([closedLocalBot], [staleCloudWithOpenPos]);
  assert.equal(keptClosed[0].futuresPosition, null);
  assert.equal(keptClosed[0].status, 'PAUSED');

  // Conversely, when cloud has the closed position & local still has old open position at equal tradesExecuted, adopt cloud close!
  const adoptedClosed = mergeBotsById([staleCloudWithOpenPos], [closedLocalBot]);
  assert.equal(adoptedClosed[0].futuresPosition, null);
  assert.equal(adoptedClosed[0].status, 'PAUSED');
});

test('stripUndefinedDeep coerces NaN/Infinity to 0 and strips undefined values', () => {
  const cleaned = stripUndefinedDeep({
    pnl: Number.NaN,
    ratio: Number.POSITIVE_INFINITY,
    drawdown: Number.NEGATIVE_INFINITY,
    valid: 12.5,
    omitted: undefined,
    nested: { bad: Number.NaN, undef: undefined, ok: 'yes' },
    arr: [1, undefined, Number.NaN, 3],
  });
  assert.deepEqual(cleaned, {
    pnl: 0,
    ratio: 0,
    drawdown: 0,
    valid: 12.5,
    nested: { bad: 0, ok: 'yes' },
    arr: [1, 0, 3],
  });
});

test('upsertWithRaceRecovery skips blind offline setDoc and recovers from setDoc permission-denied & updateDoc not-found races', async () => {
  // 1. Offline + absent from local cache: must return false and NEVER call runSetDoc
  const knownOffline = new Set<string>();
  let setCalls = 0;
  let updateCalls = 0;
  const offlineMissed = await upsertWithRaceRecovery({
    knownIds: knownOffline,
    docId: 'bot_autofut_f9jyob_0',
    checkServer: async () => {
      throw { code: 'unavailable', message: 'Failed to get document because the client is offline.' };
    },
    checkCache: async () => ({ exists: () => false }),
    runSetDoc: async () => {
      setCalls += 1;
    },
    runUpdateDoc: async () => {
      updateCalls += 1;
    },
  });
  assert.equal(offlineMissed, false);
  assert.equal(setCalls, 0);
  assert.equal(updateCalls, 0);
  assert.equal(knownOffline.has('bot_autofut_f9jyob_0'), false);

  // 2. Offline + present in local cache: must add knownId and route to runUpdateDoc
  const cachedRes = await upsertWithRaceRecovery({
    knownIds: knownOffline,
    docId: 'bot_autofut_f9jyob_0',
    checkServer: async () => {
      throw { code: 'unavailable', message: 'Network unavailable' };
    },
    checkCache: async () => ({ exists: () => true, data: () => ({ status: 'PAUSED' }) }),
    runSetDoc: async () => {
      setCalls += 1;
    },
    runUpdateDoc: async () => {
      updateCalls += 1;
    },
  });
  assert.equal(cachedRes, true);
  assert.equal(setCalls, 0);
  assert.equal(updateCalls, 1);
  assert.equal(knownOffline.has('bot_autofut_f9jyob_0'), true);

  // 3. Online setDoc collision (doc actually exists on server -> createdAt mismatch throws permission-denied):
  //    recheck server confirms doc exists, marks knownId, and transparently falls back to runUpdateDoc.
  const knownRace = new Set<string>();
  let raceSetCalls = 0;
  let raceUpdateCalls = 0;
  let serverCheckCalls = 0;
  const racedRes = await upsertWithRaceRecovery({
    knownIds: knownRace,
    docId: 'bot_autofut_f9jyob_0',
    checkServer: async () => {
      serverCheckCalls += 1;
      // First pre-check saw cache miss / concurrent create hasn't finished yet; second recheck sees existing doc
      return serverCheckCalls === 1 ? { exists: () => false } : { exists: () => true };
    },
    checkCache: async () => ({ exists: () => false }),
    runSetDoc: async () => {
      raceSetCalls += 1;
      throw { code: 'permission-denied', message: 'Missing or insufficient permissions.' };
    },
    runUpdateDoc: async () => {
      raceUpdateCalls += 1;
    },
  });
  assert.equal(racedRes, true);
  assert.equal(raceSetCalls, 1);
  assert.equal(raceUpdateCalls, 1);
  assert.equal(knownRace.has('bot_autofut_f9jyob_0'), true);

  // 4. Genuine permission-denied when doc does NOT exist on server must still throw
  await assert.rejects(
    () =>
      upsertWithRaceRecovery({
        knownIds: new Set<string>(),
        docId: 'bot_forbidden',
        checkServer: async () => ({ exists: () => false }),
        checkCache: async () => ({ exists: () => false }),
        runSetDoc: async () => {
          throw { code: 'permission-denied', message: 'Missing or insufficient permissions.' };
        },
        runUpdateDoc: async () => {},
      }),
    (err: { code?: string }) => err?.code === 'permission-denied'
  );

  // 5. Known doc deleted externally -> updateDoc throws not-found -> clears knownId & falls back to runSetDoc
  const knownMissing = new Set<string>(['bot_deleted_elsewhere']);
  let missingSetCalls = 0;
  let missingUpdateCalls = 0;
  const recreated = await upsertWithRaceRecovery({
    knownIds: knownMissing,
    docId: 'bot_deleted_elsewhere',
    checkServer: async () => ({ exists: () => false }),
    checkCache: async () => ({ exists: () => false }),
    runSetDoc: async () => {
      missingSetCalls += 1;
    },
    runUpdateDoc: async () => {
      missingUpdateCalls += 1;
      throw { code: 'not-found', message: 'No document to update' };
    },
  });
  assert.equal(recreated, true);
  assert.equal(missingUpdateCalls, 1);
  assert.equal(missingSetCalls, 1);
  assert.equal(knownMissing.has('bot_deleted_elsewhere'), true);

  // 6. Terminal existing doc is skipped cleanly without calling runSetDoc or runUpdateDoc
  let termSetCalls = 0;
  let termUpdateCalls = 0;
  const knownTerminal = new Set<string>();
  const skipped = await upsertWithRaceRecovery<{ status?: string }>({
    knownIds: knownTerminal,
    docId: 'ord_filled_1',
    checkServer: async () => ({ exists: () => true, data: () => ({ status: 'FILLED' }) }),
    checkCache: async () => ({ exists: () => false }),
    shouldSkipExisting: (data) => data?.status === 'FILLED',
    runSetDoc: async () => {
      termSetCalls += 1;
    },
    runUpdateDoc: async () => {
      termUpdateCalls += 1;
    },
  });
  assert.equal(skipped, true);
  assert.equal(termSetCalls, 0);
  assert.equal(termUpdateCalls, 0);
  assert.equal(knownTerminal.has('ord_filled_1'), true);
});

test('upsertWithRaceRecovery repairs legacy schema docs when updateDoc fails permission-denied and doc exists on server', async () => {
  const knownIds = new Set<string>(['bot_grid_btc_01']);
  let repairCalls = 0;
  let updateCalls = 0;

  const repaired = await upsertWithRaceRecovery({
    knownIds,
    docId: 'bot_grid_btc_01',
    checkServer: async () => ({ exists: () => true, data: () => ({ legacyField: true }) }),
    checkCache: async () => ({ exists: () => true }),
    runSetDoc: async () => {},
    runUpdateDoc: async () => {
      updateCalls += 1;
      throw { code: 'permission-denied', message: 'Missing or insufficient permissions.' };
    },
    runRepairExistingDoc: async () => {
      repairCalls += 1;
    },
  });

  assert.equal(repaired, true);
  assert.equal(updateCalls, 1);
  assert.equal(repairCalls, 1);
  assert.equal(knownIds.has('bot_grid_btc_01'), true);

  // Genuine unauthorized permission-denied (doc does NOT exist on server) must NOT call repair and must rethrow
  let unauthRepairCalls = 0;
  await assert.rejects(
    () =>
      upsertWithRaceRecovery({
        knownIds: new Set<string>(['bot_unauth']),
        docId: 'bot_unauth',
        checkServer: async () => ({ exists: () => false }),
        checkCache: async () => ({ exists: () => false }),
        runSetDoc: async () => {},
        runUpdateDoc: async () => {
          throw { code: 'permission-denied', message: 'Missing or insufficient permissions.' };
        },
        runRepairExistingDoc: async () => {
          unauthRepairCalls += 1;
        },
      }),
    (err: { code?: string }) => err?.code === 'permission-denied'
  );
  assert.equal(unauthRepairCalls, 0);
});

