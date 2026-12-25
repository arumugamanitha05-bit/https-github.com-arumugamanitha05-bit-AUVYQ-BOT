import test from 'node:test';
import assert from 'node:assert/strict';

/**
 * Pure policy verification harness modeling the Firestore rules invariants
 * and all 12 "Dirty Dozen" adversarial payloads defined in security_spec.md.
 */

interface MockAuth {
  uid: string;
  email: string;
  email_verified: boolean;
}

const SUPER_ADMIN_EMAIL = 'arumugamanitha05@gmail.com';
const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_REF_RE = /^[A-Z0-9-]+$/;

const USER_REQUIRED_KEYS = [
  'uid', 'displayName', 'email', 'emailVerified', 'authProvider',
  'role', 'accountStatus', 'statusReason', 'referralCode', 'referredByCode',
  'referralPoints', 'paperBalance', 'demoBalance', 'liveBalance',
  'createdAt', 'updatedAt'
];

function isValidUserPayload(data: Record<string, any>): boolean {
  const keys = Object.keys(data);
  if (!USER_REQUIRED_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => USER_REQUIRED_KEYS.includes(k))) return false;
  if (typeof data.uid !== 'string' || !VALID_ID_RE.test(data.uid) || data.uid.length > 128) return false;
  if (typeof data.displayName !== 'string' || data.displayName.length < 1 || data.displayName.length > 80) return false;
  if (typeof data.email !== 'string' || data.email.length < 3 || data.email.length > 160) return false;
  if (typeof data.emailVerified !== 'boolean') return false;
  if (!['password', 'google'].includes(data.authProvider)) return false;
  if (!['USER', 'SUPER_ADMIN'].includes(data.role)) return false;
  if (!['PENDING_APPROVAL', 'APPROVED', 'SUSPENDED', 'DEACTIVATED', 'BLOCKED'].includes(data.accountStatus)) return false;
  if (typeof data.statusReason !== 'string' || data.statusReason.length > 300) return false;
  if (typeof data.referralCode !== 'string' || data.referralCode.length < 4 || data.referralCode.length > 24 || !VALID_REF_RE.test(data.referralCode)) return false;
  if (typeof data.referredByCode !== 'string' || data.referredByCode.length > 24) return false;
  return true;
}

function canCreateUser(auth: MockAuth | null, docId: string, data: Record<string, any>, requestTime: number): boolean {
  if (!auth || !auth.email_verified) return false;
  if (!VALID_ID_RE.test(docId) || docId.length > 128 || docId !== auth.uid) return false;
  if (!isValidUserPayload(data)) return false;
  if (data.uid !== auth.uid || data.email !== auth.email || data.emailVerified !== true) return false;
  if (data.createdAt !== requestTime || data.updatedAt !== requestTime) return false;
  const isBootstrappedAdmin = auth.email === SUPER_ADMIN_EMAIL && auth.email_verified;
  if (isBootstrappedAdmin) {
    return data.role === 'SUPER_ADMIN' && data.accountStatus === 'APPROVED';
  }
  return (
    data.role === 'USER' &&
    data.accountStatus === 'PENDING_APPROVAL' &&
    (data.statusReason.length === 0 || /^PendingAutoPay:.{6,100}$/.test(data.statusReason)) &&
    data.referralPoints === 0
  );
}

function canUpdateUser(
  auth: MockAuth | null,
  docId: string,
  existing: Record<string, any>,
  incoming: Record<string, any>,
  requestTime: number,
  admins: Set<string>
): boolean {
  if (!auth || !auth.email_verified) return false;
  if (!VALID_ID_RE.test(docId) || !isValidUserPayload(incoming)) return false;
  if (
    incoming.uid !== existing.uid ||
    incoming.email !== existing.email ||
    incoming.authProvider !== existing.authProvider ||
    incoming.referredByCode !== existing.referredByCode ||
    incoming.createdAt !== existing.createdAt ||
    incoming.updatedAt !== requestTime
  ) {
    return false;
  }

  const changedKeys = Object.keys(incoming).filter((k) => incoming[k] !== existing[k]);
  const isAdmin = (auth.email === SUPER_ADMIN_EMAIL && auth.email_verified) || admins.has(auth.uid);

  if (isAdmin) {
    const allowed = new Set(['accountStatus', 'statusReason', 'role', 'emailVerified', 'referralPoints', 'paperBalance', 'demoBalance', 'liveBalance', 'updatedAt']);
    return changedKeys.every((k) => allowed.has(k));
  }

  if (
    auth.uid === docId &&
    existing.accountStatus === 'PENDING_APPROVAL' &&
    incoming.accountStatus === 'PENDING_APPROVAL' &&
    typeof incoming.statusReason === 'string' &&
    /^PendingAutoPay:.{6,100}$/.test(incoming.statusReason)
  ) {
    const allowed = new Set(['statusReason', 'updatedAt']);
    return changedKeys.every((k) => allowed.has(k));
  }

  if (auth.uid === docId && existing.accountStatus === 'APPROVED') {
    const allowed = new Set(['displayName', 'paperBalance', 'demoBalance', 'liveBalance', 'updatedAt']);
    return changedKeys.every((k) => allowed.has(k));
  }

  return false;
}

function canGetUser(auth: MockAuth | null, docId: string, admins: Set<string>): boolean {
  if (!auth || !auth.email_verified) return false;
  if (!VALID_ID_RE.test(docId) || docId.length > 128) return false;
  const isAdmin = (auth.email === SUPER_ADMIN_EMAIL && auth.email_verified) || admins.has(auth.uid);
  return auth.uid === docId || isAdmin;
}

function canListUsers(auth: MockAuth | null, rowUid: string): boolean {
  if (!auth || !auth.email_verified) return false;
  if (auth.email === SUPER_ADMIN_EMAIL) return true;
  return rowUid === auth.uid;
}

const NOW = 1794580000;

function baseUser(uid: string, email: string, overrides: Record<string, any> = {}): Record<string, any> {
  return {
    uid,
    displayName: 'Trader One',
    email,
    emailVerified: true,
    authProvider: 'google',
    role: 'USER',
    accountStatus: 'PENDING_APPROVAL',
    statusReason: '',
    referralCode: 'AUV-12345',
    referredByCode: '',
    referralPoints: 0,
    paperBalance: 25000,
    demoBalance: 32450.2,
    liveBalance: 12500,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

test('Dirty Dozen #1 & #2: Rejects unauthenticated and unverified email spoof attacks', () => {
  const admins = new Set<string>();
  assert.equal(canGetUser(null, 'user_1', admins), false);
  const spoofAdmin: MockAuth = { uid: 'attacker', email: SUPER_ADMIN_EMAIL, email_verified: false };
  assert.equal(canGetUser(spoofAdmin, 'user_1', admins), false);
  assert.equal(canListUsers(spoofAdmin, 'user_1'), false);
});

test('Dirty Dozen #3 & #4: Rejects self-assigned SUPER_ADMIN or self-APPROVED escalation', () => {
  const normalAuth: MockAuth = { uid: 'user_1', email: 'user1@example.com', email_verified: true };
  assert.equal(
    canCreateUser(normalAuth, 'user_1', baseUser('user_1', 'user1@example.com', { role: 'SUPER_ADMIN', accountStatus: 'APPROVED' }), NOW),
    false
  );
  const existing = baseUser('user_1', 'user1@example.com');
  assert.equal(
    canUpdateUser(normalAuth, 'user_1', existing, { ...existing, accountStatus: 'APPROVED', updatedAt: NOW + 5 }, NOW + 5, new Set()),
    false
  );
});

test('Dirty Dozen #5, #6, #9, #10: Rejects shadow fields, UID spoofing, timestamp forgery, and oversized IDs', () => {
  const normalAuth: MockAuth = { uid: 'user_1', email: 'user1@example.com', email_verified: true };
  assert.equal(
    canCreateUser(normalAuth, 'user_1', baseUser('user_1', 'user1@example.com', { isAdminBypass: true }), NOW),
    false
  );
  assert.equal(
    canCreateUser(normalAuth, 'user_2', baseUser('user_2', 'user1@example.com'), NOW),
    false
  );
  assert.equal(
    canCreateUser(normalAuth, 'user_1', baseUser('user_1', 'user1@example.com', { createdAt: NOW - 9999 }), NOW),
    false
  );
  assert.equal(
    canCreateUser(normalAuth, 'user_1', baseUser('user_1', 'user1@example.com', { displayName: 'A'.repeat(100) }), NOW),
    false
  );
});

test('Dirty Dozen #7, #8, #11: Isolates PII reads/lists and locks blocked accounts from self-mutation', () => {
  const user1: MockAuth = { uid: 'user_1', email: 'user1@example.com', email_verified: true };
  assert.equal(canGetUser(user1, 'user_2', new Set()), false);
  assert.equal(canListUsers(user1, 'user_2'), false);

  const blockedExisting = baseUser('user_1', 'user1@example.com', { accountStatus: 'BLOCKED' });
  assert.equal(
    canUpdateUser(user1, 'user_1', blockedExisting, { ...blockedExisting, displayName: 'Hacked', updatedAt: NOW + 1 }, NOW + 1, new Set()),
    false
  );
});

test('Super Admin lifecycle: Bootstrapped Super Admin can Approve, Suspend, Deactivate, and Block accounts', () => {
  const superAdmin: MockAuth = { uid: 'admin_uid', email: SUPER_ADMIN_EMAIL, email_verified: true };
  const adminCreateOk = canCreateUser(
    superAdmin,
    'admin_uid',
    baseUser('admin_uid', SUPER_ADMIN_EMAIL, { role: 'SUPER_ADMIN', accountStatus: 'APPROVED' }),
    NOW
  );
  assert.equal(adminCreateOk, true);

  const targetUser = baseUser('user_1', 'user1@example.com');
  for (const status of ['APPROVED', 'SUSPENDED', 'DEACTIVATED', 'BLOCKED'] as const) {
    assert.equal(
      canUpdateUser(
        superAdmin,
        'user_1',
        targetUser,
        { ...targetUser, accountStatus: status, statusReason: `Admin set ${status}`, updatedAt: NOW + 10 },
        NOW + 10,
        new Set(['admin_uid'])
      ),
      true
    );
  }
});

function canCreateSubcollectionRecord(
  auth: MockAuth | null,
  parentUid: string,
  parentStatus: string,
  payloadUid: string,
  amount: number = 100
): boolean {
  if (!auth || !auth.email_verified) return false;
  if (auth.uid !== parentUid || payloadUid !== auth.uid) return false;
  if (parentStatus !== 'APPROVED') return false;
  return amount > 0 && amount <= 100000000;
}

test('Wallets & Exchange Transfers Master Gate: Enforces approved owner and positive amounts', () => {
  const user1: MockAuth = { uid: 'user_1', email: 'user1@example.com', email_verified: true };
  assert.equal(canCreateSubcollectionRecord(user1, 'user_1', 'APPROVED', 'user_1', 250), true);
  assert.equal(canCreateSubcollectionRecord(user1, 'user_1', 'PENDING_APPROVAL', 'user_1', 250), false);
  assert.equal(canCreateSubcollectionRecord(user1, 'user_1', 'SUSPENDED', 'user_1', 250), false);
  assert.equal(canCreateSubcollectionRecord(user1, 'user_2', 'APPROVED', 'user_1', 250), false);
  assert.equal(canCreateSubcollectionRecord(user1, 'user_1', 'APPROVED', 'user_1', -50), false);
});

const BOT_REQUIRED_KEYS = [
  'botId', 'uid', 'name', 'pair', 'strategy', 'mode', 'status', 'createdTime',
  'totalPnL', 'pnlPercent', 'winCount', 'lossCount', 'tradesExecuted', 'activeOrdersCount',
  'investmentAmount', 'takeProfitPercent', 'stopLossPercent', 'config', 'recentLogs',
  'createdAt', 'updatedAt'
];
const BOT_ALLOWED_KEYS = [...BOT_REQUIRED_KEYS, 'startedAt', 'lastActivityAt', 'openPosition', 'activeGridOrders', 'runtimeState'];

function isValidBotPayload(data: Record<string, any>): boolean {
  const keys = Object.keys(data);
  if (!BOT_REQUIRED_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => BOT_ALLOWED_KEYS.includes(k))) return false;
  if (typeof data.botId !== 'string' || !VALID_ID_RE.test(data.botId) || data.botId.length > 128) return false;
  if (typeof data.uid !== 'string' || !VALID_ID_RE.test(data.uid) || data.uid.length > 128) return false;
  if (typeof data.name !== 'string' || data.name.length < 1 || data.name.length > 120) return false;
  if (typeof data.pair !== 'string' || data.pair.length < 3 || data.pair.length > 32) return false;
  if (!['PAPER', 'DEMO', 'LIVE'].includes(data.mode)) return false;
  if (!['RUNNING', 'PAUSED', 'STOPPED'].includes(data.status)) return false;
  if (data.startedAt !== undefined && data.startedAt !== null && (typeof data.startedAt !== 'string' || data.startedAt.length > 64)) return false;
  if (data.lastActivityAt !== undefined && data.lastActivityAt !== null && (typeof data.lastActivityAt !== 'string' || data.lastActivityAt.length > 64)) return false;
  if (!Array.isArray(data.recentLogs) || data.recentLogs.length > 50) return false;
  if (data.activeGridOrders !== undefined && (!Array.isArray(data.activeGridOrders) || data.activeGridOrders.length > 40)) return false;
  return typeof data.config === 'object' && data.config !== null && Object.keys(data.config).length <= 32;
}

const ORDER_REQUIRED_KEYS = [
  'orderId', 'uid', 'botId', 'symbol', 'side', 'type', 'price', 'amount', 'total', 'fee',
  'status', 'isDemo', 'mode', 'outcome', 'pnl', 'requestedQuantity', 'filledQuantity',
  'remainingQuantity', 'requestedPrice', 'averageFillPrice', 'slippageCostUsdt',
  'spreadPercentAtExecution', 'reason', 'timestamp', 'isTestWalletOrder', 'createdAt', 'updatedAt'
];
const ORDER_ALLOWED_KEYS = [...ORDER_REQUIRED_KEYS, 'entryTimestamp', 'exitTimestamp'];

function isValidOrderPayload(data: Record<string, any>): boolean {
  const keys = Object.keys(data);
  if (!ORDER_REQUIRED_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => ORDER_ALLOWED_KEYS.includes(k))) return false;
  if (typeof data.timestamp !== 'string' || data.timestamp.length < 1 || data.timestamp.length > 64) return false;
  if (data.entryTimestamp !== undefined && data.entryTimestamp !== null && (typeof data.entryTimestamp !== 'string' || data.entryTimestamp.length > 64)) return false;
  if (data.exitTimestamp !== undefined && data.exitTimestamp !== null && (typeof data.exitTimestamp !== 'string' || data.exitTimestamp.length > 64)) return false;
  return true;
}

function canMutateTradingOrder(
  auth: MockAuth | null,
  parentUid: string,
  parentStatus: string,
  existing: Record<string, any>,
  incoming: Record<string, any>,
  requestTime: number,
  admins: Set<string>
): boolean {
  if (!auth || !auth.email_verified) return false;
  const isAdmin = (auth.email === SUPER_ADMIN_EMAIL && auth.email_verified) || admins.has(auth.uid);
  const isApprovedOwner = auth.uid === parentUid && parentStatus === 'APPROVED';
  if (!isAdmin && !(isApprovedOwner && !['FILLED', 'CANCELED', 'EXPIRED'].includes(existing.status))) {
    return false;
  }
  if (incoming.orderId !== existing.orderId || incoming.uid !== existing.uid || incoming.createdAt !== existing.createdAt) {
    return false;
  }
  if (incoming.updatedAt !== requestTime) return false;
  if (typeof incoming.reason !== 'string' || incoming.reason.length > 300) return false;
  return true;
}

test('TradingBots & TestWallets Security Gate: Rejects shadow fields, oversized logs, unapproved owners, and UID spoofing', () => {
  const validBot: Record<string, any> = {
    botId: 'bot_1',
    uid: 'user_1',
    name: 'BTC Spot Grid',
    pair: 'BTC/USDT',
    strategy: 'GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-29T04:00:00.000Z',
    startedAt: '2026-11-29T04:05:00.000Z',
    lastActivityAt: '2026-11-29T04:10:00.000Z',
    totalPnL: 12.5,
    pnlPercent: 2.5,
    winCount: 3,
    lossCount: 1,
    tradesExecuted: 4,
    activeOrdersCount: 5,
    investmentAmount: 500,
    takeProfitPercent: 4,
    stopLossPercent: 2,
    config: { investmentAmount: 500 },
    recentLogs: [],
    createdAt: NOW,
    updatedAt: NOW,
  };
  assert.equal(isValidBotPayload(validBot), true);
  assert.equal(isValidBotPayload({ ...validBot, startedAt: null, lastActivityAt: null }), true);
  assert.equal(isValidBotPayload({ ...validBot, startedAt: 'X'.repeat(65) }), false);
  assert.equal(isValidBotPayload({ ...validBot, lastActivityAt: 'X'.repeat(65) }), false);
  assert.equal(isValidBotPayload({ ...validBot, shadowEscalation: true }), false);
  assert.equal(isValidBotPayload({ ...validBot, recentLogs: new Array(51).fill({}) }), false);
  assert.equal(isValidBotPayload({ ...validBot, name: 'X'.repeat(121) }), false);

  const validOrder: Record<string, any> = {
    orderId: 'ord_1',
    uid: 'user_1',
    botId: 'bot_1',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 72000,
    amount: 0.01,
    total: 720,
    fee: 0.72,
    status: 'FILLED',
    isDemo: false,
    mode: 'PAPER',
    outcome: 'WIN',
    pnl: 15,
    requestedQuantity: 0.01,
    filledQuantity: 0.01,
    remainingQuantity: 0,
    requestedPrice: 72000,
    averageFillPrice: 72000,
    slippageCostUsdt: 0,
    spreadPercentAtExecution: 0.02,
    reason: 'TP hit',
    timestamp: '2026-11-29T05:00:00.000Z',
    entryTimestamp: '2026-11-29T04:00:00.000Z',
    exitTimestamp: '2026-11-29T05:00:00.000Z',
    isTestWalletOrder: false,
    createdAt: NOW,
    updatedAt: NOW,
  };
  assert.equal(isValidOrderPayload(validOrder), true);
  assert.equal(isValidOrderPayload({ ...validOrder, entryTimestamp: null, exitTimestamp: null }), true);
  assert.equal(isValidOrderPayload({ ...validOrder, entryTimestamp: 'X'.repeat(65) }), false);
  assert.equal(isValidOrderPayload({ ...validOrder, exitTimestamp: 'X'.repeat(65) }), false);
});

test('TradingOrders Security Gate: Enforces terminal order lock once FILLED/CANCELED/EXPIRED', () => {
  const user1: MockAuth = { uid: 'user_1', email: 'user1@example.com', email_verified: true };
  const admin: MockAuth = { uid: 'admin_1', email: SUPER_ADMIN_EMAIL, email_verified: true };

  const openOrder = {
    orderId: 'ord_1',
    uid: 'user_1',
    status: 'OPEN',
    reason: 'Placed limit buy',
    createdAt: NOW,
    updatedAt: NOW,
  };
  const fillUpdate = {
    ...openOrder,
    status: 'FILLED',
    reason: 'Matched order book ask liquidity',
    updatedAt: NOW + 10,
  };

  assert.equal(canMutateTradingOrder(user1, 'user_1', 'APPROVED', openOrder, fillUpdate, NOW + 10, new Set()), true);

  // Subsequent non-admin mutation on terminal FILLED order MUST be denied
  assert.equal(
    canMutateTradingOrder(
      user1,
      'user_1',
      'APPROVED',
      fillUpdate,
      { ...fillUpdate, reason: 'Tamper PnL history', updatedAt: NOW + 20 },
      NOW + 20,
      new Set()
    ),
    false
  );

  // Blocked or unverified account cannot mutate even OPEN orders
  assert.equal(canMutateTradingOrder(user1, 'user_1', 'BLOCKED', openOrder, fillUpdate, NOW + 10, new Set()), false);
  assert.equal(
    canMutateTradingOrder({ ...user1, email_verified: false }, 'user_1', 'APPROVED', openOrder, fillUpdate, NOW + 10, new Set()),
    false
  );

  // Super Admin retains override capability
  assert.equal(
    canMutateTradingOrder(admin, 'user_1', 'APPROVED', fillUpdate, { ...fillUpdate, updatedAt: NOW + 20 }, NOW + 20, new Set(['admin_1'])),
    true
  );
});

const SHARED_STRATEGY_KEYS = [
  'shareId', 'ownerUid', 'ownerDisplayName', 'sourceBotId', 'title', 'description',
  'pair', 'strategy', 'marketType', 'mode', 'pnlPercent', 'totalPnL', 'winRate',
  'tradesExecuted', 'config', 'copyCount', 'isPublic', 'createdAtIso', 'updatedAtIso',
  'createdAt', 'updatedAt',
];

function isValidSharedStrategyPayload(data: Record<string, any>): boolean {
  const keys = Object.keys(data);
  if (!SHARED_STRATEGY_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => SHARED_STRATEGY_KEYS.includes(k))) return false;
  if (typeof data.shareId !== 'string' || !VALID_ID_RE.test(data.shareId) || data.shareId.length > 128) return false;
  if (typeof data.ownerUid !== 'string' || !VALID_ID_RE.test(data.ownerUid) || data.ownerUid.length > 128) return false;
  if (typeof data.ownerDisplayName !== 'string' || data.ownerDisplayName.length < 1 || data.ownerDisplayName.length > 60) return false;
  if (typeof data.title !== 'string' || data.title.length < 1 || data.title.length > 120) return false;
  if (typeof data.copyCount !== 'number' || data.copyCount < 0) return false;
  if (typeof data.isPublic !== 'boolean') return false;
  return true;
}

function canUpdateSharedStrategy(
  auth: MockAuth | null,
  callerStatus: string,
  existing: Record<string, any>,
  incoming: Record<string, any>,
  requestTime: number
): boolean {
  if (!auth || !auth.email_verified) return false;
  if (!isValidSharedStrategyPayload(incoming)) return false;
  if (
    incoming.shareId !== existing.shareId ||
    incoming.ownerUid !== existing.ownerUid ||
    incoming.sourceBotId !== existing.sourceBotId ||
    incoming.createdAt !== existing.createdAt ||
    incoming.createdAtIso !== existing.createdAtIso ||
    incoming.updatedAt !== requestTime
  ) {
    return false;
  }
  const changedKeys = Object.keys(incoming).filter((k) => incoming[k] !== existing[k]);
  if (auth.uid === existing.ownerUid && callerStatus === 'APPROVED') {
    const allowed = new Set([
      'ownerDisplayName', 'title', 'description', 'pnlPercent', 'totalPnL',
      'winRate', 'tradesExecuted', 'config', 'isPublic', 'updatedAtIso', 'updatedAt',
    ]);
    return changedKeys.every((k) => allowed.has(k));
  }
  if (callerStatus === 'APPROVED' && existing.isPublic === true) {
    const allowed = new Set(['copyCount', 'updatedAtIso', 'updatedAt']);
    return changedKeys.every((k) => allowed.has(k)) && incoming.copyCount === existing.copyCount + 1;
  }
  return false;
}

test('Copy Trading sharedStrategies Security Gate: Enforces owner-only edits, +1 copyCount increments, and blocks metric spoofing', () => {
  const owner: MockAuth = { uid: 'owner_1', email: 'owner@example.com', email_verified: true };
  const copier: MockAuth = { uid: 'copier_2', email: 'copier@example.com', email_verified: true };

  const baseShared: Record<string, any> = {
    shareId: 'share_owner_1_bot_1',
    ownerUid: 'owner_1',
    ownerDisplayName: 'Alpha Trader',
    sourceBotId: 'bot_1',
    title: 'BTC Grid Momentum',
    description: 'Spot grid preset',
    pair: 'BTC/USDT',
    strategy: 'GRID',
    marketType: 'SPOT',
    mode: 'PAPER',
    pnlPercent: 12.4,
    totalPnL: 124,
    winRate: 75,
    tradesExecuted: 8,
    config: { investmentAmount: 1000 },
    copyCount: 3,
    isPublic: true,
    createdAtIso: '2026-11-22T00:00:00.000Z',
    updatedAtIso: '2026-11-22T00:00:00.000Z',
    createdAt: NOW,
    updatedAt: NOW,
  };

  assert.equal(isValidSharedStrategyPayload(baseShared), true);
  assert.equal(isValidSharedStrategyPayload({ ...baseShared, email: 'leak@example.com' }), false);

  // Another verified APPROVED trader can increment copyCount by exactly +1
  assert.equal(
    canUpdateSharedStrategy(
      copier,
      'APPROVED',
      baseShared,
      { ...baseShared, copyCount: 4, updatedAtIso: '2026-11-22T00:05:00.000Z', updatedAt: NOW + 300 },
      NOW + 300
    ),
    true
  );

  // Non-owner cannot inflate copyCount by +10 or tamper with pnlPercent/title
  assert.equal(
    canUpdateSharedStrategy(
      copier,
      'APPROVED',
      baseShared,
      { ...baseShared, copyCount: 13, updatedAt: NOW + 300 },
      NOW + 300
    ),
    false
  );
  assert.equal(
    canUpdateSharedStrategy(
      copier,
      'APPROVED',
      baseShared,
      { ...baseShared, pnlPercent: 999, updatedAt: NOW + 300 },
      NOW + 300
    ),
    false
  );

  // Owner cannot inflate their own copyCount
  assert.equal(
    canUpdateSharedStrategy(
      owner,
      'APPROVED',
      baseShared,
      { ...baseShared, copyCount: 100, updatedAt: NOW + 300 },
      NOW + 300
    ),
    false
  );
});

const COMMUNITY_POST_KEYS = [
  'postId', 'authorUid', 'authorName', 'authorHandle', 'content', 'pair', 'hasPnl',
  'pnlPercent', 'tag', 'attachments', 'likesCount', 'commentsCount', 'isPublic',
  'createdAtIso', 'updatedAtIso', 'createdAt', 'updatedAt',
];

function isValidCommunityPostPayload(data: Record<string, any>): boolean {
  const keys = Object.keys(data);
  if (!COMMUNITY_POST_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => COMMUNITY_POST_KEYS.includes(k))) return false;
  if (typeof data.postId !== 'string' || !VALID_ID_RE.test(data.postId) || data.postId.length > 128) return false;
  if (typeof data.authorUid !== 'string' || !VALID_ID_RE.test(data.authorUid) || data.authorUid.length > 128) return false;
  if (typeof data.authorName !== 'string' || data.authorName.length < 1 || data.authorName.length > 60) return false;
  if (typeof data.authorHandle !== 'string' || data.authorHandle.length < 1 || data.authorHandle.length > 48) return false;
  if (typeof data.content !== 'string' || data.content.length > 3000) return false;
  if (typeof data.pair !== 'string' || data.pair.length > 32) return false;
  if (typeof data.hasPnl !== 'boolean' || typeof data.pnlPercent !== 'number') return false;
  if (!['PROFIT', 'STRATEGY', 'ANALYSIS', 'GENERAL'].includes(data.tag)) return false;
  if (!Array.isArray(data.attachments) || data.attachments.length > 6) return false;
  if (data.content.length === 0 && data.attachments.length === 0) return false;
  if (data.attachments.length > 0) {
    const first = data.attachments[0];
    if (
      typeof first !== 'object' ||
      first === null ||
      typeof first.url !== 'string' ||
      !/^\/api\/community\/media\/[a-zA-Z0-9_.-]+$/.test(first.url)
    ) {
      return false;
    }
  }
  if (typeof data.likesCount !== 'number' || data.likesCount < 0) return false;
  if (typeof data.commentsCount !== 'number' || data.commentsCount < 0) return false;
  if (typeof data.isPublic !== 'boolean') return false;
  return true;
}

test('Community Feed Security Gate: Enforces approved author, valid media URLs, atomic likes/comments, and blocks shadow/dataUrl injection', () => {
  const validPost: Record<string, any> = {
    postId: 'post_1794580000_abcd',
    authorUid: 'user_1',
    authorName: 'Arumugan',
    authorHandle: '@arumugan',
    content: 'Captured +4.2% on AVAX/USDT!',
    pair: 'AVAX/USDT',
    hasPnl: true,
    pnlPercent: 4.2,
    tag: 'PROFIT',
    attachments: [
      {
        id: 'att_1',
        name: 'chart.png',
        mimeType: 'image/png',
        sizeBytes: 24500,
        kind: 'IMAGE',
        url: '/api/community/media/cm_1794580000_a1b2c3d4e5f6.png',
      },
    ],
    likesCount: 0,
    commentsCount: 0,
    isPublic: true,
    createdAtIso: '2026-11-28T00:00:00.000Z',
    updatedAtIso: '2026-11-28T00:00:00.000Z',
    createdAt: NOW,
    updatedAt: NOW,
  };

  assert.equal(isValidCommunityPostPayload(validPost), true);
  // Rejects raw data: URI / base64 inside Firestore attachment
  assert.equal(
    isValidCommunityPostPayload({
      ...validPost,
      attachments: [{ ...validPost.attachments[0], url: 'data:image/png;base64,AAAA' }],
    }),
    false
  );
  // Rejects shadow field
  assert.equal(isValidCommunityPostPayload({ ...validPost, email: 'leak@example.com' }), false);
  // Rejects empty spam post (no content & no attachment)
  assert.equal(isValidCommunityPostPayload({ ...validPost, content: '', attachments: [] }), false);
});

const PLATFORM_CONFIG_KEYS = [
  'configId', 'referralEnabled', 'pointsPerReferral', 'bonusUsdtPerReferral',
  'redeemPointsCost', 'redeemBonusUsdt', 'referralPromoText', 'offerActive',
  'planName', 'billingCycleLabel', 'regularPriceUsd', 'offerPriceUsd', 'offerBadge',
  'offerDescription', 'paymentInstructions', 'paymentContact', 'updatedByEmail',
  'updatedAtIso', 'updatedAt',
];

function isValidPlatformConfigPayload(data: Record<string, any>): boolean {
  const keys = Object.keys(data);
  if (!PLATFORM_CONFIG_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => PLATFORM_CONFIG_KEYS.includes(k))) return false;
  if (typeof data.configId !== 'string' || !VALID_ID_RE.test(data.configId) || data.configId !== 'main') return false;
  if (typeof data.referralEnabled !== 'boolean') return false;
  if (typeof data.pointsPerReferral !== 'number' || data.pointsPerReferral < 0 || data.pointsPerReferral > 5000) return false;
  if (typeof data.bonusUsdtPerReferral !== 'number' || data.bonusUsdtPerReferral < 0 || data.bonusUsdtPerReferral > 1000) return false;
  if (typeof data.redeemPointsCost !== 'number' || data.redeemPointsCost < 50 || data.redeemPointsCost > 100000) return false;
  if (typeof data.redeemBonusUsdt !== 'number' || data.redeemBonusUsdt < 1 || data.redeemBonusUsdt > 5000) return false;
  if (typeof data.referralPromoText !== 'string' || data.referralPromoText.length > 300) return false;
  if (typeof data.offerActive !== 'boolean') return false;
  if (typeof data.planName !== 'string' || data.planName.length < 1 || data.planName.length > 100) return false;
  if (typeof data.billingCycleLabel !== 'string' || data.billingCycleLabel.length < 1 || data.billingCycleLabel.length > 40) return false;
  if (typeof data.regularPriceUsd !== 'number' || data.regularPriceUsd < 0 || data.regularPriceUsd > 100000) return false;
  if (typeof data.offerPriceUsd !== 'number' || data.offerPriceUsd < 0 || data.offerPriceUsd > 100000) return false;
  if (typeof data.offerBadge !== 'string' || data.offerBadge.length > 60) return false;
  if (typeof data.offerDescription !== 'string' || data.offerDescription.length > 600) return false;
  if (typeof data.paymentInstructions !== 'string' || data.paymentInstructions.length > 600) return false;
  if (typeof data.paymentContact !== 'string' || data.paymentContact.length > 160) return false;
  if (typeof data.updatedByEmail !== 'string' || data.updatedByEmail.length < 3 || data.updatedByEmail.length > 160) return false;
  if (typeof data.updatedAtIso !== 'string' || data.updatedAtIso.length < 1 || data.updatedAtIso.length > 64) return false;
  return typeof data.updatedAt === 'number';
}

function canWritePlatformConfig(
  auth: MockAuth | null,
  docId: string,
  data: Record<string, any>,
  requestTime: number,
  admins: Set<string>
): boolean {
  if (!auth || !auth.email_verified) return false;
  const isAdminUser =
    (auth.email === SUPER_ADMIN_EMAIL && auth.email_verified) || admins.has(auth.uid);
  if (!isAdminUser) return false;
  if (!VALID_ID_RE.test(docId) || docId !== 'main') return false;
  if (!isValidPlatformConfigPayload(data)) return false;
  return data.updatedAt === requestTime;
}

test('PlatformProgramConfig Gate: Super Admin edit allowed, non-admin & invalid payloads denied', () => {
  const superAdmin: MockAuth = { uid: 'sa_1', email: SUPER_ADMIN_EMAIL, email_verified: true };
  const member: MockAuth = { uid: 'user_2', email: 'trader@example.com', email_verified: true };
  const validConfig: Record<string, any> = {
    configId: 'main',
    referralEnabled: true,
    pointsPerReferral: 350,
    bonusUsdtPerReferral: 35,
    redeemPointsCost: 700,
    redeemBonusUsdt: 70,
    referralPromoText: 'Invite friends & earn bonus points!',
    offerActive: true,
    planName: 'AUVYQ Full Premium Plan',
    billingCycleLabel: 'Monthly Access',
    regularPriceUsd: 99,
    offerPriceUsd: 49,
    offerBadge: '50% LAUNCH OFFER',
    offerDescription: 'Spot & Futures bots unlocked.',
    paymentInstructions: 'Send USDT TRC20 and share screenshot.',
    paymentContact: SUPER_ADMIN_EMAIL,
    updatedByEmail: SUPER_ADMIN_EMAIL,
    updatedAtIso: '2026-11-28T08:00:00.000Z',
    updatedAt: NOW,
  };

  assert.equal(canWritePlatformConfig(superAdmin, 'main', validConfig, NOW, new Set()), true);
  // Non-admin member cannot mutate platformConfig
  assert.equal(canWritePlatformConfig(member, 'main', validConfig, NOW, new Set()), false);
  // Non-'main' document ID rejected
  assert.equal(canWritePlatformConfig(superAdmin, 'custom', { ...validConfig, configId: 'custom' }, NOW, new Set()), false);
  // Shadow field injection rejected
  assert.equal(canWritePlatformConfig(superAdmin, 'main', { ...validConfig, adminSecret: '123' }, NOW, new Set()), false);
  // Out-of-bounds referral points (> 5000) or negative price rejected
  assert.equal(canWritePlatformConfig(superAdmin, 'main', { ...validConfig, pointsPerReferral: 9000 }, NOW, new Set()), false);
  assert.equal(canWritePlatformConfig(superAdmin, 'main', { ...validConfig, offerPriceUsd: -10 }, NOW, new Set()), false);
});

const USER_PREFS_KEYS = [
  'prefId', 'uid', 'telegramEnabled', 'telegramBotToken', 'telegramChatId',
  'telegramWebhook', 'tradeExecuted', 'stopLossTriggered', 'botErrorAlert',
  'botStoppedAlert', 'dailyPnLSummary', 'soundEnabled', 'priceMoveAlertEnabled',
  'priceMoveThresholdPct', 'updatedAtIso', 'createdAt', 'updatedAt',
];

const USER_PREFS_OPTIONAL_KEYS = ['morningGreetingEnabled', 'lastMorningGreetingDate'];
const USER_PREFS_ALLOWED_KEYS = [...USER_PREFS_KEYS, ...USER_PREFS_OPTIONAL_KEYS];

function isValidUserNotificationPrefsPayload(data: Record<string, any>): boolean {
  const keys = Object.keys(data);
  if (!USER_PREFS_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => USER_PREFS_ALLOWED_KEYS.includes(k))) return false;
  if (typeof data.prefId !== 'string' || !VALID_ID_RE.test(data.prefId) || data.prefId !== 'notifications') return false;
  if (typeof data.uid !== 'string' || !VALID_ID_RE.test(data.uid) || data.uid.length > 128) return false;
  if (typeof data.telegramEnabled !== 'boolean') return false;
  if (typeof data.telegramBotToken !== 'string' || data.telegramBotToken.length > 180) return false;
  if (typeof data.telegramChatId !== 'string' || data.telegramChatId.length > 80) return false;
  if (typeof data.telegramWebhook !== 'string' || data.telegramWebhook.length > 300) return false;
  if (typeof data.tradeExecuted !== 'boolean') return false;
  if (typeof data.stopLossTriggered !== 'boolean') return false;
  if (typeof data.botErrorAlert !== 'boolean') return false;
  if (typeof data.botStoppedAlert !== 'boolean') return false;
  if (typeof data.dailyPnLSummary !== 'boolean') return false;
  if (typeof data.soundEnabled !== 'boolean') return false;
  if (typeof data.priceMoveAlertEnabled !== 'boolean') return false;
  if (typeof data.priceMoveThresholdPct !== 'number' || data.priceMoveThresholdPct < 0.5 || data.priceMoveThresholdPct > 50) return false;
  if ('morningGreetingEnabled' in data && typeof data.morningGreetingEnabled !== 'boolean') return false;
  if ('lastMorningGreetingDate' in data && (typeof data.lastMorningGreetingDate !== 'string' || data.lastMorningGreetingDate.length > 32)) return false;
  if (typeof data.updatedAtIso !== 'string' || data.updatedAtIso.length < 1 || data.updatedAtIso.length > 64) return false;
  return typeof data.createdAt === 'number' && typeof data.updatedAt === 'number';
}

function canReadUserNotificationPrefs(auth: MockAuth | null, userId: string, prefId: string): boolean {
  if (!auth || !auth.email_verified) return false;
  if (!VALID_ID_RE.test(userId) || !VALID_ID_RE.test(prefId)) return false;
  return prefId === 'notifications' && auth.uid === userId;
}

function canCreateUserNotificationPrefs(
  auth: MockAuth | null,
  userId: string,
  prefId: string,
  data: Record<string, any>,
  requestTime: number
): boolean {
  if (!auth || !auth.email_verified) return false;
  if (!VALID_ID_RE.test(userId) || !VALID_ID_RE.test(prefId)) return false;
  if (prefId !== 'notifications' || auth.uid !== userId) return false;
  if (!isValidUserNotificationPrefsPayload(data)) return false;
  return (
    data.prefId === prefId &&
    data.uid === auth.uid &&
    data.createdAt === requestTime &&
    data.updatedAt === requestTime
  );
}

function canUpdateUserNotificationPrefs(
  auth: MockAuth | null,
  userId: string,
  prefId: string,
  existing: Record<string, any>,
  incoming: Record<string, any>,
  requestTime: number
): boolean {
  if (!auth || !auth.email_verified) return false;
  if (!VALID_ID_RE.test(userId) || !VALID_ID_RE.test(prefId)) return false;
  if (prefId !== 'notifications' || auth.uid !== userId) return false;
  if (!isValidUserNotificationPrefsPayload(incoming)) return false;
  if (
    incoming.prefId !== existing.prefId ||
    incoming.uid !== existing.uid ||
    incoming.createdAt !== existing.createdAt ||
    incoming.updatedAt !== requestTime
  ) {
    return false;
  }
  return true;
}

test('UserNotificationPrefs Gate: strictly owner-only (denies Super Admin non-owner, unverified, wrong prefId, ghost fields & out-of-range threshold)', () => {
  const owner: MockAuth = { uid: 'user_tg_1', email: 'trader@example.com', email_verified: true };
  const unverifiedOwner: MockAuth = { uid: 'user_tg_1', email: 'trader@example.com', email_verified: false };
  const superAdmin: MockAuth = { uid: 'sa_1', email: SUPER_ADMIN_EMAIL, email_verified: true };
  const otherUser: MockAuth = { uid: 'user_tg_2', email: 'other@example.com', email_verified: true };

  const validPrefs: Record<string, any> = {
    prefId: 'notifications',
    uid: 'user_tg_1',
    telegramEnabled: true,
    telegramBotToken: '123456789:AAHxyz_1234567890abcdef',
    telegramChatId: '987654321',
    telegramWebhook: '',
    tradeExecuted: true,
    stopLossTriggered: true,
    botErrorAlert: true,
    botStoppedAlert: true,
    dailyPnLSummary: true,
    soundEnabled: true,
    priceMoveAlertEnabled: true,
    priceMoveThresholdPct: 3.5,
    updatedAtIso: '2026-11-29T06:00:00.000Z',
    createdAt: NOW,
    updatedAt: NOW,
  };

  assert.equal(canReadUserNotificationPrefs(owner, 'user_tg_1', 'notifications'), true);
  assert.equal(canReadUserNotificationPrefs(superAdmin, 'user_tg_1', 'notifications'), false);
  assert.equal(canReadUserNotificationPrefs(otherUser, 'user_tg_1', 'notifications'), false);
  assert.equal(canReadUserNotificationPrefs(unverifiedOwner, 'user_tg_1', 'notifications'), false);

  assert.equal(canCreateUserNotificationPrefs(owner, 'user_tg_1', 'notifications', validPrefs, NOW), true);
  assert.equal(canCreateUserNotificationPrefs(superAdmin, 'user_tg_1', 'notifications', validPrefs, NOW), false);
  assert.equal(canCreateUserNotificationPrefs(owner, 'user_tg_1', 'other_pref', { ...validPrefs, prefId: 'other_pref' }, NOW), false);
  assert.equal(canCreateUserNotificationPrefs(owner, 'user_tg_1', 'notifications', { ...validPrefs, adminBypass: true }, NOW), false);
  assert.equal(canCreateUserNotificationPrefs(owner, 'user_tg_1', 'notifications', { ...validPrefs, priceMoveThresholdPct: 100 }, NOW), false);

  const later = NOW + 5000;
  assert.equal(
    canUpdateUserNotificationPrefs(
      owner,
      'user_tg_1',
      'notifications',
      validPrefs,
      {
        ...validPrefs,
        telegramChatId: '111222333',
        morningGreetingEnabled: false,
        lastMorningGreetingDate: '2026-12-10',
        updatedAt: later,
      },
      later
    ),
    true
  );
  // Attempting to mutate uid or createdAt on update must fail
  assert.equal(
    canUpdateUserNotificationPrefs(
      owner,
      'user_tg_1',
      'notifications',
      validPrefs,
      { ...validPrefs, uid: 'user_tg_2', updatedAt: later },
      later
    ),
    false
  );
});

function canDeleteTradingOrder(
  auth: MockAuth | null,
  userId: string,
  orderId: string,
  parentAccountStatus: string,
  admins: Set<string>
): boolean {
  if (!auth || !auth.email_verified) return false;
  if (!VALID_ID_RE.test(userId) || !VALID_ID_RE.test(orderId)) return false;
  const isAdminUser =
    (auth.email === SUPER_ADMIN_EMAIL && auth.email_verified) || admins.has(auth.uid);
  const isApprovedOwner = auth.uid === userId && parentAccountStatus === 'APPROVED';
  return isApprovedOwner || isAdminUser;
}

test('TradingOrders Delete Gate: approved owner & admin may clear history; pending/blocked/unverified/other users denied', () => {
  const owner: MockAuth = { uid: 'user_ord_1', email: 'trader@example.com', email_verified: true };
  const unverifiedOwner: MockAuth = { uid: 'user_ord_1', email: 'trader@example.com', email_verified: false };
  const otherUser: MockAuth = { uid: 'user_ord_2', email: 'other@example.com', email_verified: true };
  const superAdmin: MockAuth = { uid: 'sa_1', email: SUPER_ADMIN_EMAIL, email_verified: true };

  assert.equal(canDeleteTradingOrder(owner, 'user_ord_1', 'ord_paper_1', 'APPROVED', new Set()), true);
  assert.equal(canDeleteTradingOrder(owner, 'user_ord_1', 'ord_paper_1', 'PENDING_APPROVAL', new Set()), false);
  assert.equal(canDeleteTradingOrder(owner, 'user_ord_1', 'ord_paper_1', 'BLOCKED', new Set()), false);
  assert.equal(canDeleteTradingOrder(unverifiedOwner, 'user_ord_1', 'ord_paper_1', 'APPROVED', new Set()), false);
  assert.equal(canDeleteTradingOrder(otherUser, 'user_ord_1', 'ord_paper_1', 'APPROVED', new Set()), false);
  assert.equal(canDeleteTradingOrder(superAdmin, 'user_ord_1', 'ord_paper_1', 'APPROVED', new Set()), true);
});

const TOURNAMENT_REQUIRED_KEYS = [
  'tournamentId', 'hostUid', 'hostName', 'isOfficial', 'title', 'description',
  'mode', 'marketScope', 'scoringMetric', 'status', 'prizeLabel', 'maxParticipants',
  'participantCount', 'minTradesToQualify', 'startAtIso', 'endAtIso', 'winnerUid',
  'winnerName', 'isPublic', 'createdAtIso', 'updatedAtIso', 'createdAt', 'updatedAt',
];
const TOURNAMENT_ALLOWED_KEYS = [...TOURNAMENT_REQUIRED_KEYS, 'tradingType'];

function isValidTournamentPayload(data: Record<string, any>): boolean {
  const keys = Object.keys(data);
  if (!TOURNAMENT_REQUIRED_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => TOURNAMENT_ALLOWED_KEYS.includes(k))) return false;
  if (typeof data.tournamentId !== 'string' || !VALID_ID_RE.test(data.tournamentId) || data.tournamentId.length > 128) return false;
  if (typeof data.hostUid !== 'string' || !VALID_ID_RE.test(data.hostUid) || data.hostUid.length > 128) return false;
  if (typeof data.hostName !== 'string' || data.hostName.length < 1 || data.hostName.length > 60) return false;
  if (typeof data.isOfficial !== 'boolean') return false;
  if (typeof data.title !== 'string' || data.title.length < 3 || data.title.length > 100) return false;
  if (typeof data.description !== 'string' || data.description.length > 400) return false;
  if (!['PAPER', 'DEMO', 'LIVE'].includes(data.mode)) return false;
  if (!['ALL', 'FUTURES', 'SPOT', 'FOREX', 'BINARY_OTC', 'CURRENCIES', 'LOCAL_SHARES'].includes(data.marketScope)) return false;
  if ('tradingType' in data && !['ALL', 'MANUAL_ONLY', 'BOT_ONLY'].includes(data.tradingType)) return false;
  if (!['ROI_PCT', 'NET_PNL', 'WIN_RATE'].includes(data.scoringMetric)) return false;
  if (!['UPCOMING', 'ACTIVE', 'ENDED'].includes(data.status)) return false;
  if (typeof data.maxParticipants !== 'number' || data.maxParticipants < 2 || data.maxParticipants > 500) return false;
  if (typeof data.participantCount !== 'number' || data.participantCount < 0 || data.participantCount > data.maxParticipants) return false;
  return true;
}

function canCreateTournament(
  auth: MockAuth | null,
  tournamentId: string,
  data: Record<string, any>,
  parentApproved: boolean,
  requestTime: number,
  admins: Set<string>
): boolean {
  if (!auth || !auth.email_verified || !parentApproved) return false;
  if (!VALID_ID_RE.test(tournamentId) || !isValidTournamentPayload(data)) return false;
  const isAdminUser = auth.email === SUPER_ADMIN_EMAIL || admins.has(auth.uid);
  if (data.tournamentId !== tournamentId || data.hostUid !== auth.uid) return false;
  if (data.isOfficial && !isAdminUser) return false;
  if (data.participantCount !== 0 || data.winnerUid !== '' || data.winnerName !== '' || data.isPublic !== true) return false;
  return data.createdAt === requestTime && data.updatedAt === requestTime;
}

function canUpdateTournamentEntry(
  auth: MockAuth | null,
  entryUid: string,
  tournamentStatus: string,
  existing: Record<string, any>,
  incoming: Record<string, any>,
  parentApproved: boolean,
  requestTime: number,
  admins: Set<string>
): boolean {
  if (!auth || !auth.email_verified) return false;
  const isAdminUser = auth.email === SUPER_ADMIN_EMAIL || admins.has(auth.uid);
  if (
    incoming.entryUid !== existing.entryUid ||
    incoming.tournamentId !== existing.tournamentId ||
    incoming.uid !== existing.uid ||
    incoming.joinedAtIso !== existing.joinedAtIso ||
    incoming.baselineRealizedPnl !== existing.baselineRealizedPnl ||
    incoming.capitalBase !== existing.capitalBase ||
    incoming.createdAt !== existing.createdAt ||
    incoming.updatedAt !== requestTime
  ) {
    return false;
  }
  if (isAdminUser) return true;
  if (auth.uid !== entryUid || !parentApproved || tournamentStatus === 'ENDED') return false;
  const allowed = new Set([
    'displayName', 'realizedPnl', 'roiPercent', 'winRate', 'tradesCount',
    'winCount', 'lossCount', 'activeBotsCount', 'bestPair', 'lastSyncedAtIso', 'updatedAt',
  ]);
  const changed = Object.keys(incoming).filter((k) => incoming[k] !== existing[k]);
  return changed.every((k) => allowed.has(k));
}

test('Tournaments Gate: blocks non-admin isOfficial, non-zero initial participants, ENDED entry mutation & baseline tampering', () => {
  const trader: MockAuth = { uid: 'trader_1', email: 'trader@example.com', email_verified: true };
  const admin: MockAuth = { uid: 'sa_1', email: SUPER_ADMIN_EMAIL, email_verified: true };

  const baseTournament = {
    tournamentId: 'tour_1',
    hostUid: 'trader_1',
    hostName: 'Trader One',
    isOfficial: false,
    title: '24H Paper Sprint',
    description: 'Fast paper sprint',
    mode: 'PAPER',
    marketScope: 'SPOT',
    tradingType: 'MANUAL_ONLY',
    scoringMetric: 'ROI_PCT',
    status: 'ACTIVE',
    prizeLabel: 'Top Winner Badge',
    maxParticipants: 100,
    participantCount: 0,
    minTradesToQualify: 1,
    startAtIso: '2026-11-30T10:00:00.000Z',
    endAtIso: '2026-12-01T10:00:00.000Z',
    winnerUid: '',
    winnerName: '',
    isPublic: true,
    createdAtIso: '2026-11-30T10:00:00.000Z',
    updatedAtIso: '2026-11-30T10:00:00.000Z',
    createdAt: NOW,
    updatedAt: NOW,
  };

  assert.equal(canCreateTournament(trader, 'tour_1', baseTournament, true, NOW, new Set()), true);
  assert.equal(canCreateTournament(trader, 'tour_1', { ...baseTournament, tradingType: 'CHEAT_MODE' }, true, NOW, new Set()), false);
  assert.equal(canCreateTournament(trader, 'tour_1', { ...baseTournament, isOfficial: true }, true, NOW, new Set()), false);
  assert.equal(canCreateTournament(admin, 'tour_1', { ...baseTournament, hostUid: 'sa_1', isOfficial: true }, true, NOW, new Set(['sa_1'])), true);
  assert.equal(canCreateTournament(trader, 'tour_1', { ...baseTournament, participantCount: 10 }, true, NOW, new Set()), false);
  assert.equal(canCreateTournament(trader, 'tour_1', baseTournament, false, NOW, new Set()), false);

  const baseEntry = {
    entryUid: 'trader_1',
    tournamentId: 'tour_1',
    uid: 'trader_1',
    displayName: 'Trader One',
    isPublic: true,
    joinedAtIso: '2026-11-30T10:05:00.000Z',
    baselineRealizedPnl: 50,
    baselineTradesCount: 5,
    baselineWinCount: 3,
    baselineLossCount: 2,
    capitalBase: 1000,
    realizedPnl: 0,
    roiPercent: 0,
    winRate: 0,
    tradesCount: 0,
    winCount: 0,
    lossCount: 0,
    activeBotsCount: 1,
    bestPair: 'BTC/USDT',
    lastSyncedAtIso: '2026-11-30T10:05:00.000Z',
    createdAt: NOW,
    updatedAt: NOW,
  };

  // Valid live score sync while ACTIVE
  assert.equal(
    canUpdateTournamentEntry(trader, 'trader_1', 'ACTIVE', baseEntry, { ...baseEntry, realizedPnl: 125, roiPercent: 12.5, updatedAt: NOW + 60 }, true, NOW + 60, new Set()),
    true
  );
  // Reject tampering with baselineRealizedPnl
  assert.equal(
    canUpdateTournamentEntry(trader, 'trader_1', 'ACTIVE', baseEntry, { ...baseEntry, baselineRealizedPnl: -999, updatedAt: NOW + 60 }, true, NOW + 60, new Set()),
    false
  );
  // Reject trader mutating entry once tournament ENDED
  assert.equal(
    canUpdateTournamentEntry(trader, 'trader_1', 'ENDED', baseEntry, { ...baseEntry, realizedPnl: 999, updatedAt: NOW + 60 }, true, NOW + 60, new Set()),
    false
  );
});

test('AutoPay Anti-Bypass Gate: blocks self-approval via AutoPay: prefix on create & update, permits PendingAutoPay while staying PENDING_APPROVAL', () => {
  const normalUser: MockAuth = { uid: 'user_autopay', email: 'autopay@example.com', email_verified: true };

  // Forged self-approval during account creation MUST fail
  assert.equal(
    canCreateUser(
      normalUser,
      'user_autopay',
      baseUser('user_autopay', 'autopay@example.com', {
        accountStatus: 'APPROVED',
        statusReason: 'AutoPay:FAKE_TX_123456',
      }),
      NOW
    ),
    false
  );

  // Submitting PendingAutoPay reference on creation while staying PENDING_APPROVAL is permitted
  const pendingAccount = baseUser('user_autopay', 'autopay@example.com', {
    accountStatus: 'PENDING_APPROVAL',
    statusReason: 'PendingAutoPay:TRX9842109854',
  });
  assert.equal(canCreateUser(normalUser, 'user_autopay', pendingAccount, NOW), true);

  // Updating from PENDING_APPROVAL -> APPROVED using AutoPay: MUST fail for non-admin owner
  assert.equal(
    canUpdateUser(
      normalUser,
      'user_autopay',
      pendingAccount,
      {
        ...pendingAccount,
        accountStatus: 'APPROVED',
        statusReason: 'AutoPay:FAKE_TX_123456',
        updatedAt: NOW + 30,
      },
      NOW + 30,
      new Set()
    ),
    false
  );

  // Updating only PendingAutoPay reference while staying PENDING_APPROVAL is permitted
  assert.equal(
    canUpdateUser(
      normalUser,
      'user_autopay',
      pendingAccount,
      {
        ...pendingAccount,
        statusReason: 'PendingAutoPay:NEW_HASH_999888',
        updatedAt: NOW + 30,
      },
      NOW + 30,
      new Set()
    ),
    true
  );
});

function isParentApprovedRule(
  auth: MockAuth | null,
  userId: string,
  parentAccountStatus: string | null
): boolean {
  if (!auth || !auth.email_verified) return false;
  const isBootstrappedSuperAdmin =
    auth.email === SUPER_ADMIN_EMAIL && auth.email_verified;
  if (isBootstrappedSuperAdmin && auth.uid === userId) return true;
  return parentAccountStatus === 'APPROVED';
}

test('isParentApproved & Server Auto-Runner Order Gate: permits verified bootstrapped Super Admin own subcollections while blocking unapproved/unverified users', () => {
  const superAdmin: MockAuth = {
    uid: 'gVC4JTsv4ATlX6To8pJmQb3SqVR2',
    email: SUPER_ADMIN_EMAIL,
    email_verified: true,
  };
  const spoofAdmin: MockAuth = {
    uid: 'gVC4JTsv4ATlX6To8pJmQb3SqVR2',
    email: SUPER_ADMIN_EMAIL,
    email_verified: false,
  };
  const normalPending: MockAuth = {
    uid: 'user_pending',
    email: 'pending@example.com',
    email_verified: true,
  };

  assert.equal(isParentApprovedRule(superAdmin, superAdmin.uid, null), true);
  assert.equal(isParentApprovedRule(superAdmin, 'other_pending_uid', 'PENDING_APPROVAL'), false);
  assert.equal(isParentApprovedRule(spoofAdmin, spoofAdmin.uid, null), false);
  assert.equal(isParentApprovedRule(normalPending, normalPending.uid, 'PENDING_APPROVAL'), false);
  assert.equal(isParentApprovedRule(normalPending, normalPending.uid, 'APPROVED'), true);

  const serverAutoOrder: Record<string, any> = {
    orderId: 'ord_bot_auto_srv_mxfi8d0g_1_buy_1_1796783043042_1_5i8ga',
    uid: superAdmin.uid,
    botId: 'bot_auto_srv_mxfi8d0g_1',
    symbol: 'BTC/USDT',
    side: 'BUY',
    type: 'LIMIT',
    price: 47320.96,
    amount: 0.000219,
    total: 10.36,
    fee: 0.01036329,
    status: 'FILLED',
    isDemo: true,
    mode: 'PAPER',
    outcome: 'ENTRY',
    pnl: 0,
    requestedQuantity: 0.000219,
    filledQuantity: 0.000219,
    remainingQuantity: 0,
    requestedPrice: 47320.96,
    averageFillPrice: 47320.96,
    slippageCostUsdt: 0,
    spreadPercentAtExecution: 0,
    reason: 'Grid Buy filled at $47320.96 (Market $47290.8) (Fee: $0.0104)',
    timestamp: '2026-12-09T02:30:01.635Z',
    entryTimestamp: '2026-12-09T02:30:01.635Z',
    exitTimestamp: null,
    isTestWalletOrder: false,
    createdAt: NOW,
    updatedAt: NOW,
  };
  assert.equal(isValidOrderPayload(serverAutoOrder), true);
});

const AUDIT_LOG_ALLOWED_ACTIONS = new Set([
  'APPROVED',
  'SUSPENDED',
  'DEACTIVATED',
  'BLOCKED',
  'PROMOTED_ADMIN',
  'DELETED',
]);

function canDeleteUserAndLogAudit(
  auth: MockAuth | null,
  targetUid: string,
  auditAction: string,
  admins: Set<string>
): boolean {
  if (!auth || !auth.email_verified) return false;
  const isAdminUser =
    (auth.email === SUPER_ADMIN_EMAIL && auth.email_verified) || admins.has(auth.uid);
  if (!isAdminUser) return false;
  if (!VALID_ID_RE.test(targetUid) || targetUid === auth.uid) return false;
  return AUDIT_LOG_ALLOWED_ACTIONS.has(auditAction);
}

test('User Deletion & DELETED Audit Log Gate: permits Super Admin deleting non-self accounts and recording DELETED audit log, blocks self-delete and non-admins', () => {
  const superAdmin: MockAuth = {
    uid: 'gVC4JTsv4ATlX6To8pJmQb3SqVR2',
    email: SUPER_ADMIN_EMAIL,
    email_verified: true,
  };
  const normalUser: MockAuth = {
    uid: 'user_1',
    email: 'user1@example.com',
    email_verified: true,
  };

  assert.equal(
    canDeleteUserAndLogAudit(superAdmin, 'suspended_user_1', 'DELETED', new Set([superAdmin.uid])),
    true
  );
  assert.equal(
    canDeleteUserAndLogAudit(superAdmin, superAdmin.uid, 'DELETED', new Set([superAdmin.uid])),
    false
  );
  assert.equal(
    canDeleteUserAndLogAudit(normalUser, 'suspended_user_1', 'DELETED', new Set([superAdmin.uid])),
    false
  );
  assert.equal(
    canDeleteUserAndLogAudit(superAdmin, 'suspended_user_1', 'UNKNOWN_ACTION', new Set([superAdmin.uid])),
    false
  );
});

import { createHash } from 'node:crypto';

function emailLockIdRule(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase(), 'utf8').digest('hex').toLowerCase();
}

function isValidEmailRegistrationLockRule(data: Record<string, any>): boolean {
  const req = ['emailKey', 'normalizedEmail', 'ownerUid', 'approvedUid', 'accountStatus', 'createdAt', 'updatedAt'];
  const keys = Object.keys(data);
  if (!req.every((k) => keys.includes(k)) || !keys.every((k) => req.includes(k))) return false;
  if (typeof data.emailKey !== 'string' || !/^[a-f0-9]{64}$/.test(data.emailKey)) return false;
  if (
    typeof data.normalizedEmail !== 'string' ||
    data.normalizedEmail.length < 3 ||
    data.normalizedEmail.length > 160 ||
    data.normalizedEmail !== data.normalizedEmail.trim().toLowerCase()
  ) {
    return false;
  }
  if (typeof data.ownerUid !== 'string' || !VALID_ID_RE.test(data.ownerUid)) return false;
  if (
    typeof data.approvedUid !== 'string' ||
    data.approvedUid.length > 128 ||
    (data.approvedUid.length > 0 && !VALID_ID_RE.test(data.approvedUid))
  ) {
    return false;
  }
  if (!['PENDING_APPROVAL', 'APPROVED', 'SUSPENDED', 'DEACTIVATED', 'BLOCKED', 'DELETED'].includes(data.accountStatus)) {
    return false;
  }
  return typeof data.createdAt === 'number' && typeof data.updatedAt === 'number';
}

function canGetEmailLockRule(auth: MockAuth | null, emailKey: string, admins: Set<string>): boolean {
  if (!VALID_ID_RE.test(emailKey)) return false;
  if (!auth || !auth.email_verified) return false;
  const isAdmin = (auth.email === SUPER_ADMIN_EMAIL && auth.email_verified) || admins.has(auth.uid);
  if (isAdmin) return true;
  return typeof auth.email === 'string' && emailKey === emailLockIdRule(auth.email);
}

function canListEmailLocksRule(auth: MockAuth | null, admins: Set<string>): boolean {
  if (!auth || !auth.email_verified) return false;
  return (auth.email === SUPER_ADMIN_EMAIL && auth.email_verified) || admins.has(auth.uid);
}

function canCreateSingleEmailRegistrationRule(params: {
  auth: MockAuth | null;
  emailKey: string;
  lockData: Record<string, any>;
  existingLock: Record<string, any> | null;
  userDocAfterExists: boolean;
  requestTime: number;
}): boolean {
  const { auth, emailKey, lockData, existingLock, userDocAfterExists, requestTime } = params;
  if (existingLock) return false;
  if (!auth || !auth.email_verified || !VALID_ID_RE.test(emailKey)) return false;
  if (!isValidEmailRegistrationLockRule(lockData)) return false;
  if (lockData.emailKey !== emailKey || emailKey !== emailLockIdRule(lockData.normalizedEmail)) return false;
  if (lockData.createdAt !== requestTime || lockData.updatedAt !== requestTime) return false;
  if (typeof auth.email !== 'string' || emailKey !== emailLockIdRule(auth.email)) return false;
  if (lockData.normalizedEmail !== auth.email.trim().toLowerCase()) return false;
  if (lockData.ownerUid !== auth.uid || !userDocAfterExists) return false;

  const isBootstrappedAdmin = auth.email === SUPER_ADMIN_EMAIL && auth.email_verified;
  if (isBootstrappedAdmin && lockData.approvedUid === auth.uid && lockData.accountStatus === 'APPROVED') {
    return true;
  }
  return lockData.approvedUid === '' && lockData.accountStatus === 'PENDING_APPROVAL';
}

function canAdminApproveWithEmailLockRule(params: {
  auth: MockAuth | null;
  targetUid: string;
  existingUser: Record<string, any>;
  incomingUser: Record<string, any>;
  existingLock: Record<string, any> | null;
  incomingLockAfter: Record<string, any> | null;
  admins: Set<string>;
  requestTime: number;
}): boolean {
  const { auth, targetUid, existingUser, incomingUser, existingLock, incomingLockAfter, admins, requestTime } = params;
  if (!canUpdateUser(auth, targetUid, existingUser, incomingUser, requestTime, admins)) return false;

  if (existingLock && incomingLockAfter) {
    if (!isValidEmailRegistrationLockRule(incomingLockAfter)) return false;
    if (
      incomingLockAfter.emailKey !== existingLock.emailKey ||
      incomingLockAfter.normalizedEmail !== existingLock.normalizedEmail ||
      incomingLockAfter.ownerUid !== existingLock.ownerUid ||
      incomingLockAfter.createdAt !== existingLock.createdAt ||
      incomingLockAfter.updatedAt !== requestTime
    ) {
      return false;
    }
    if (existingLock.approvedUid !== '' && incomingLockAfter.approvedUid !== existingLock.approvedUid) {
      return false;
    }
    if (incomingLockAfter.approvedUid !== '' && incomingLockAfter.approvedUid !== existingLock.ownerUid) {
      return false;
    }
    if (incomingLockAfter.accountStatus === 'APPROVED' && incomingLockAfter.approvedUid !== existingLock.ownerUid) {
      return false;
    }
  }

  if (
    incomingUser.accountStatus !== 'APPROVED' ||
    existingUser.accountStatus === 'APPROVED' ||
    existingUser.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL
  ) {
    return true;
  }

  if (!incomingLockAfter) return false;
  return (
    incomingLockAfter.emailKey === emailLockIdRule(existingUser.email) &&
    incomingLockAfter.ownerUid === targetUid &&
    incomingLockAfter.approvedUid === targetUid &&
    incomingLockAfter.accountStatus === 'APPROVED'
  );
}

test('Single-Email Registration & Approval Invariant: enforces 1 registration and 1 approval per normalized email in rules', () => {
  const superAdmin: MockAuth = {
    uid: 'gVC4JTsv4ATlX6To8pJmQb3SqVR2',
    email: SUPER_ADMIN_EMAIL,
    email_verified: true,
  };
  const admins = new Set<string>([superAdmin.uid]);

  const user1Auth: MockAuth = { uid: 'uid_primary_1', email: 'Trader.One@Example.COM', email_verified: true };
  const user2Auth: MockAuth = { uid: 'uid_dup_2', email: 'trader.one@example.com', email_verified: true };
  const unverifiedAuth: MockAuth = { uid: 'uid_unverified', email: 'trader.one@example.com', email_verified: false };
  const otherAuth: MockAuth = { uid: 'uid_other', email: 'other@example.com', email_verified: true };
  const lockKey = emailLockIdRule('trader.one@example.com');

  const validLock1 = {
    emailKey: lockKey,
    normalizedEmail: 'trader.one@example.com',
    ownerUid: user1Auth.uid,
    approvedUid: '',
    accountStatus: 'PENDING_APPROVAL',
    createdAt: NOW,
    updatedAt: NOW,
  };

  assert.equal(canGetEmailLockRule(null, lockKey, admins), false);
  assert.equal(canGetEmailLockRule(unverifiedAuth, lockKey, admins), false);
  assert.equal(canGetEmailLockRule(otherAuth, lockKey, admins), false);
  assert.equal(canGetEmailLockRule(user1Auth, lockKey, admins), true);
  assert.equal(canGetEmailLockRule(superAdmin, lockKey, admins), true);
  assert.equal(canListEmailLocksRule(user1Auth, admins), false);
  assert.equal(canListEmailLocksRule(superAdmin, admins), true);

  assert.equal(
    canCreateSingleEmailRegistrationRule({
      auth: unverifiedAuth,
      emailKey: lockKey,
      lockData: { ...validLock1, ownerUid: unverifiedAuth.uid },
      existingLock: null,
      userDocAfterExists: true,
      requestTime: NOW,
    }),
    false
  );
  assert.equal(
    canCreateSingleEmailRegistrationRule({
      auth: user1Auth,
      emailKey: lockKey,
      lockData: { ...validLock1, approvedUid: user1Auth.uid, accountStatus: 'APPROVED' },
      existingLock: null,
      userDocAfterExists: true,
      requestTime: NOW,
    }),
    false
  );

  assert.equal(
    canCreateSingleEmailRegistrationRule({
      auth: user1Auth,
      emailKey: lockKey,
      lockData: validLock1,
      existingLock: null,
      userDocAfterExists: true,
      requestTime: NOW,
    }),
    true
  );

  assert.equal(
    canCreateSingleEmailRegistrationRule({
      auth: user2Auth,
      emailKey: lockKey,
      lockData: { ...validLock1, ownerUid: user2Auth.uid },
      existingLock: validLock1,
      userDocAfterExists: true,
      requestTime: NOW + 10,
    }),
    false
  );
  assert.equal(
    canCreateSingleEmailRegistrationRule({
      auth: user2Auth,
      emailKey: lockKey,
      lockData: { ...validLock1, ownerUid: user2Auth.uid },
      existingLock: { ...validLock1, accountStatus: 'DELETED' },
      userDocAfterExists: true,
      requestTime: NOW + 10,
    }),
    false
  );

  const user1Existing = baseUser(user1Auth.uid, 'trader.one@example.com');
  const user2Existing = baseUser(user2Auth.uid, 'trader.one@example.com');
  const approvedLock1 = {
    ...validLock1,
    approvedUid: user1Auth.uid,
    accountStatus: 'APPROVED',
    updatedAt: NOW + 20,
  };

  assert.equal(
    canAdminApproveWithEmailLockRule({
      auth: superAdmin,
      targetUid: user1Auth.uid,
      existingUser: user1Existing,
      incomingUser: { ...user1Existing, accountStatus: 'APPROVED', updatedAt: NOW + 20 },
      existingLock: validLock1,
      incomingLockAfter: approvedLock1,
      admins,
      requestTime: NOW + 20,
    }),
    true
  );

  assert.equal(
    canAdminApproveWithEmailLockRule({
      auth: superAdmin,
      targetUid: user2Auth.uid,
      existingUser: user2Existing,
      incomingUser: { ...user2Existing, accountStatus: 'APPROVED', updatedAt: NOW + 30 },
      existingLock: approvedLock1,
      incomingLockAfter: { ...approvedLock1, approvedUid: user2Auth.uid, updatedAt: NOW + 30 },
      admins,
      requestTime: NOW + 30,
    }),
    false
  );

  assert.equal(
    canAdminApproveWithEmailLockRule({
      auth: superAdmin,
      targetUid: user1Auth.uid,
      existingUser: { ...user1Existing, accountStatus: 'SUSPENDED' },
      incomingUser: { ...user1Existing, accountStatus: 'APPROVED', updatedAt: NOW + 40 },
      existingLock: { ...approvedLock1, accountStatus: 'SUSPENDED' },
      incomingLockAfter: { ...approvedLock1, accountStatus: 'APPROVED', updatedAt: NOW + 40 },
      admins,
      requestTime: NOW + 40,
    }),
    true
  );
});

function isValidTradingBotPayload(data: Record<string, any>): boolean {
  const keys = Object.keys(data);
  if (!BOT_REQUIRED_KEYS.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => BOT_ALLOWED_KEYS.includes(k))) return false;
  if (typeof data.botId !== 'string' || !VALID_ID_RE.test(data.botId) || data.botId.length > 128) return false;
  if (typeof data.uid !== 'string' || !VALID_ID_RE.test(data.uid) || data.uid.length > 128) return false;
  if (typeof data.name !== 'string' || data.name.length < 1 || data.name.length > 120) return false;
  if (typeof data.pair !== 'string' || data.pair.length < 3 || data.pair.length > 32) return false;
  if (!['REAL_SMART_CONFLUENCE', 'GRID', 'DCA', 'RSI_MOMENTUM', 'MACD_CROSS', 'AI_ADAPTIVE', 'FUTURES_GRID', 'SCALP'].includes(data.strategy)) return false;
  if (!['PAPER', 'DEMO', 'LIVE'].includes(data.mode)) return false;
  if (!['RUNNING', 'PAUSED', 'STOPPED'].includes(data.status)) return false;
  if (typeof data.createdTime !== 'string' || data.createdTime.length < 1 || data.createdTime.length > 64) return false;
  if ('startedAt' in data && data.startedAt !== null && (typeof data.startedAt !== 'string' || data.startedAt.length > 64)) return false;
  if ('lastActivityAt' in data && data.lastActivityAt !== null && (typeof data.lastActivityAt !== 'string' || data.lastActivityAt.length > 64)) return false;
  if (typeof data.config !== 'object' || data.config === null || Array.isArray(data.config) || Object.keys(data.config).length > 32) return false;
  if ('openPosition' in data && data.openPosition !== null && (typeof data.openPosition !== 'object' || Array.isArray(data.openPosition) || Object.keys(data.openPosition).length > 32)) return false;
  if ('activeGridOrders' in data && (!Array.isArray(data.activeGridOrders) || data.activeGridOrders.length > 40 || (data.activeGridOrders.length > 0 && typeof data.activeGridOrders[0] !== 'object'))) return false;
  if ('runtimeState' in data && (typeof data.runtimeState !== 'object' || data.runtimeState === null || Array.isArray(data.runtimeState) || Object.keys(data.runtimeState).length > 16)) return false;
  if (!Array.isArray(data.recentLogs) || data.recentLogs.length > 50 || (data.recentLogs.length > 0 && typeof data.recentLogs[0] !== 'object')) return false;
  return true;
}

test('tradingBots rule accepts auto-launched Spot/Grid bot payloads for verified owner super admin', () => {
  const NOW = 1_700_000_000_000;
  const uid = 'gVC4JTsv4ATlX6To8pJmQb3SqVR2';
  const auth: MockAuth = {
    uid,
    email: SUPER_ADMIN_EMAIL,
    email_verified: true,
  };
  const payload = {
    botId: 'bot_auto_ttk2o4',
    uid,
    name: 'Auto SOL GRID Spot',
    pair: 'SOL/USDT',
    strategy: 'GRID',
    mode: 'DEMO',
    status: 'RUNNING',
    createdTime: '2026-12-19T05:00:00.000Z',
    startedAt: '2026-12-19T05:00:00.000Z',
    lastActivityAt: '2026-12-19T05:00:00.000Z',
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 4,
    investmentAmount: 500,
    takeProfitPercent: 3.5,
    stopLossPercent: 2.0,
    config: { investmentAmount: 500, gridCount: 4, takeProfitPercent: 3.5, stopLossPercent: 2.0 },
    openPosition: null,
    activeGridOrders: [
      { id: 'ord_1', side: 'BUY', type: 'LIMIT', price: 150, amount: 1, total: 150, status: 'OPEN', createdAt: '2026-12-19T05:00:00.000Z' },
    ],
    runtimeState: { maxOpenPositions: 1 },
    recentLogs: [
      { id: 'log_1', timestamp: '2026-12-19T05:00:00.000Z', level: 'INFO', message: 'Auto spot launched' },
    ],
    createdAt: NOW,
    updatedAt: NOW,
  };

  assert.equal(auth.email_verified && auth.uid === uid && isValidTradingBotPayload(payload), true);
  assert.equal(isValidTradingBotPayload({ ...payload, pair: 'AB' }), false);
});

