import {
  BotModel,
  CashReservation,
  CryptoTicker,
  LedgerTransactionType,
  Mode,
  Order,
  SpotAssetBalance,
  SpotPosition,
  WalletAccount,
  WalletLedgerEntry,
} from '../types/trading';

export const SPOT_FEE_RATE = 0.001; // 0.1% spot taker/maker fee
const INTERNAL_SCALE_DECIMALS = 8;
const SCALE = 100_000_000n; // 10^8 fixed-point integer representation
const ZERO_TOLERANCE = 1e-8;

let txSeq = 0;
function createTxId(prefix: string = 'tx'): string {
  txSeq += 1;
  return `${prefix}_${Date.now()}_${txSeq.toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
}

/**
 * Deterministic 64-bit dual FNV-1a fingerprint for compact idempotency key archival.
 * Preserves duplicate-transaction detection after appliedTransactionKeys list trimming.
 */
export function hashIdempotencyKey(key: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < key.length; i += 1) {
    const code = key.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (code + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `h_${h1.toString(36)}_${h2.toString(36)}`;
}

export function hasAppliedTransactionKey(wallet: WalletAccount, idKey: string): boolean {
  if (!idKey) return false;
  if (Array.isArray(wallet.appliedTransactionKeys) && wallet.appliedTransactionKeys.includes(idKey)) {
    return true;
  }
  if (
    Array.isArray(wallet.appliedTransactionHashes) &&
    wallet.appliedTransactionHashes.includes(hashIdempotencyKey(idKey))
  ) {
    return true;
  }
  if (Array.isArray(wallet.ledger) && wallet.ledger.some((e) => e?.idempotencyKey === idKey)) {
    return true;
  }
  return false;
}

// =============================================================================
// 1. DECIMAL-SAFE FIXED-POINT ARITHMETIC (10^8 PRECISION)
// =============================================================================

export function toScaled(value: number): bigint {
  if (!Number.isFinite(value) || value === 0) return 0n;
  const fixedStr = value.toFixed(INTERNAL_SCALE_DECIMALS);
  const negative = fixedStr.startsWith('-');
  const unsigned = negative ? fixedStr.slice(1) : fixedStr;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(INTERNAL_SCALE_DECIMALS, '0').slice(0, INTERNAL_SCALE_DECIMALS);
  const raw = BigInt(wholePart || '0') * SCALE + BigInt(paddedFrac || '0');
  return negative ? -raw : raw;
}

export function fromScaled(scaled: bigint, decimals: number = INTERNAL_SCALE_DECIMALS): number {
  if (scaled === 0n) return 0;
  const clampedDecimals = Math.max(0, Math.min(INTERNAL_SCALE_DECIMALS, decimals));
  let working = scaled;
  if (clampedDecimals < INTERNAL_SCALE_DECIMALS) {
    const factor = 10n ** BigInt(INTERNAL_SCALE_DECIMALS - clampedDecimals);
    const half = factor / 2n;
    working = working >= 0n ? ((working + half) / factor) * factor : ((working - half) / factor) * factor;
  }
  const negative = working < 0n;
  const abs = negative ? -working : working;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(INTERNAL_SCALE_DECIMALS, '0');
  const str = `${negative ? '-' : ''}${whole.toString()}.${frac}`;
  const num = Number(str);
  return Object.is(num, -0) ? 0 : num;
}

export function roundDec(value: number, decimals: number = INTERNAL_SCALE_DECIMALS): number {
  return fromScaled(toScaled(value), decimals);
}

export function addDec(a: number, b: number, decimals: number = INTERNAL_SCALE_DECIMALS): number {
  return fromScaled(toScaled(a) + toScaled(b), decimals);
}

export function subDec(a: number, b: number, decimals: number = INTERNAL_SCALE_DECIMALS): number {
  return fromScaled(toScaled(a) - toScaled(b), decimals);
}

export function mulDec(a: number, b: number, decimals: number = INTERNAL_SCALE_DECIMALS): number {
  const aS = toScaled(a);
  const bS = toScaled(b);
  if (aS === 0n || bS === 0n) return 0;
  const prod = aS * bS;
  const half = SCALE / 2n;
  const rounded = prod >= 0n ? (prod + half) / SCALE : (prod - half) / SCALE;
  return fromScaled(rounded, decimals);
}

export function divDec(a: number, b: number, decimals: number = INTERNAL_SCALE_DECIMALS): number {
  const aS = toScaled(a);
  const bS = toScaled(b);
  if (bS === 0n || aS === 0n) return 0;
  const neg = (aS < 0n) !== (bS < 0n);
  const num = (aS < 0n ? -aS : aS) * SCALE;
  const den = bS < 0n ? -bS : bS;
  const half = den / 2n;
  const q = (num + half) / den;
  return fromScaled(neg ? -q : q, decimals);
}

export function formatCurrency(value: number, decimals: number = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

// =============================================================================
// 2. EXCHANGE PAIR PRECISION & MINIMUM ORDER REQUIREMENTS
// =============================================================================

export interface PairPrecisionSpec {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  priceDecimals: number;
  qtyDecimals: number;
  stepSize: number;
  minQty: number;
  minNotional: number;
}

const KNOWN_PAIR_SPECS: Record<string, Omit<PairPrecisionSpec, 'symbol' | 'baseAsset' | 'quoteAsset'>> = {
  'BTC/USDT': { priceDecimals: 2, qtyDecimals: 6, stepSize: 0.000001, minQty: 0.00001, minNotional: 5 },
  'ETH/USDT': { priceDecimals: 2, qtyDecimals: 5, stepSize: 0.00001, minQty: 0.0001, minNotional: 5 },
  'SOL/USDT': { priceDecimals: 2, qtyDecimals: 3, stepSize: 0.001, minQty: 0.01, minNotional: 5 },
  'BNB/USDT': { priceDecimals: 2, qtyDecimals: 3, stepSize: 0.001, minQty: 0.005, minNotional: 5 },
  'XRP/USDT': { priceDecimals: 4, qtyDecimals: 2, stepSize: 0.01, minQty: 1, minNotional: 5 },
  'ADA/USDT': { priceDecimals: 4, qtyDecimals: 2, stepSize: 0.01, minQty: 1, minNotional: 5 },
  'DOGE/USDT': { priceDecimals: 6, qtyDecimals: 2, stepSize: 0.01, minQty: 1, minNotional: 5 },
};

export function getPairPrecisionSpec(symbol: string, referencePrice: number = 100): PairPrecisionSpec {
  const upper = (symbol || 'BTC/USDT').toUpperCase();
  const [baseAsset = 'BTC', quoteAsset = 'USDT'] = upper.split('/');
  const known = KNOWN_PAIR_SPECS[upper];
  if (known) {
    return { symbol: upper, baseAsset, quoteAsset, ...known };
  }
  const priceDecimals = referencePrice < 0.1 ? 6 : referencePrice < 10 ? 4 : 2;
  const qtyDecimals = referencePrice >= 1000 ? 6 : referencePrice >= 10 ? 4 : 2;
  const stepSize = Number((10 ** -qtyDecimals).toFixed(qtyDecimals));
  return {
    symbol: upper,
    baseAsset,
    quoteAsset,
    priceDecimals,
    qtyDecimals,
    stepSize,
    minQty: stepSize,
    minNotional: 5,
  };
}

export function validateAndQuantizeOrder(params: {
  symbol: string;
  price: number;
  quantity: number;
  enforceMinNotional?: boolean;
}): { valid: boolean; price: number; quantity: number; principal: number; reason?: string; spec: PairPrecisionSpec } {
  const spec = getPairPrecisionSpec(params.symbol, params.price);
  if (!Number.isFinite(params.price) || params.price <= 0) {
    return { valid: false, price: 0, quantity: 0, principal: 0, reason: 'Order price must be strictly positive.', spec };
  }
  if (!Number.isFinite(params.quantity) || params.quantity <= 0) {
    return { valid: false, price: 0, quantity: 0, principal: 0, reason: 'Order quantity must be strictly positive.', spec };
  }

  const price = roundDec(params.price, Math.max(spec.priceDecimals, 8));
  const quantity = roundDec(params.quantity, spec.qtyDecimals);
  if (quantity < spec.minQty - ZERO_TOLERANCE) {
    return {
      valid: false,
      price,
      quantity,
      principal: 0,
      reason: `Order quantity ${quantity} ${spec.baseAsset} is below minimum ${spec.minQty} ${spec.baseAsset}.`,
      spec,
    };
  }
  const principal = mulDec(price, quantity, 8);
  if (params.enforceMinNotional && principal < spec.minNotional - ZERO_TOLERANCE) {
    return {
      valid: false,
      price,
      quantity,
      principal,
      reason: `Order notional $${principal.toFixed(2)} USDT is below minimum $${spec.minNotional.toFixed(2)} USDT.`,
      spec,
    };
  }
  return { valid: true, price, quantity, principal, spec };
}

// =============================================================================
// 3. SPOT ASSET HOLDINGS (REQUIRED SCHEMA + WEIGHTED AVG COST BASIS)
// =============================================================================

export function normalizeSpotAssetBalance(
  asset: string,
  bal?: Partial<SpotAssetBalance> | null,
  updatedAt: string = new Date().toISOString()
): SpotAssetBalance {
  const sym = (bal?.asset || asset || 'BTC').toUpperCase();
  const freeQuantity = roundDec(Math.max(0, bal?.freeQuantity ?? bal?.available ?? 0), 8);
  const lockedQuantity = roundDec(Math.max(0, bal?.lockedQuantity ?? bal?.reserved ?? 0), 8);
  const totalQuantity = addDec(freeQuantity, lockedQuantity, 8);
  const averageCostBasis =
    totalQuantity > ZERO_TOLERANCE
      ? roundDec(Math.max(0, bal?.averageCostBasis ?? bal?.averageCost ?? 0), 8)
      : 0;
  const remainingEntryFee =
    totalQuantity > ZERO_TOLERANCE
      ? roundDec(Math.max(0, bal?.remainingEntryFee ?? 0), 8)
      : 0;

  return {
    asset: sym,
    freeQuantity,
    lockedQuantity,
    totalQuantity,
    averageCostBasis,
    remainingEntryFee,
    updatedAt: bal?.updatedAt || updatedAt,
    // Keep Phase 1 fields mirrored in sync
    available: freeQuantity,
    reserved: lockedQuantity,
    averageCost: averageCostBasis > ZERO_TOLERANCE ? averageCostBasis : undefined,
  };
}

export function normalizeHoldingsRecord(
  holdings?: Record<string, SpotAssetBalance>,
  updatedAt?: string
): Record<string, SpotAssetBalance> {
  const out: Record<string, SpotAssetBalance> = {};
  if (!holdings) return out;
  for (const [key, val] of Object.entries(holdings)) {
    if (!val) continue;
    const sym = (val.asset || key).toUpperCase();
    const normalized = normalizeSpotAssetBalance(sym, val, updatedAt);
    if ((normalized.totalQuantity ?? 0) > ZERO_TOLERANCE || (normalized.remainingEntryFee ?? 0) > ZERO_TOLERANCE) {
      out[sym] = normalized;
    }
  }
  return out;
}

export function cloneWalletHoldings(holdings?: Record<string, SpotAssetBalance>): Record<string, SpotAssetBalance> {
  const out: Record<string, SpotAssetBalance> = {};
  if (!holdings) return out;
  for (const [k, v] of Object.entries(holdings)) {
    if (!v) continue;
    const sym = (v.asset || k).toUpperCase();
    out[sym] = normalizeSpotAssetBalance(sym, v, v.updatedAt);
  }
  return out;
}

export function applyBuyToHoldingsRecord(
  holdings: Record<string, SpotAssetBalance>,
  baseAsset: string,
  quantity: number,
  entryPrice: number,
  entryFee: number = 0,
  updatedAt: string = new Date().toISOString()
): Record<string, SpotAssetBalance> {
  const sym = baseAsset.toUpperCase();
  const next = cloneWalletHoldings(holdings);
  const safeQty = roundDec(Math.max(0, quantity), 8);
  const safePrice = roundDec(Math.max(0, entryPrice), 8);
  const safeFee = roundDec(Math.max(0, entryFee), 8);
  if (safeQty <= ZERO_TOLERANCE || safePrice <= ZERO_TOLERANCE) return next;

  const prev = next[sym] ? normalizeSpotAssetBalance(sym, next[sym], updatedAt) : normalizeSpotAssetBalance(sym, null, updatedAt);
  const prevTotalQty = prev.totalQuantity ?? addDec(prev.available, prev.reserved, 8);
  const prevAvgCost = prev.averageCostBasis ?? prev.averageCost ?? 0;
  const prevCostSum = mulDec(prevTotalQty, prevAvgCost > 0 ? prevAvgCost : safePrice, 8);
  const addedCost = mulDec(safeQty, safePrice, 8);
  const nextTotalQty = addDec(prevTotalQty, safeQty, 8);
  const nextAvgCost = nextTotalQty > ZERO_TOLERANCE ? divDec(addDec(prevCostSum, addedCost, 8), nextTotalQty, 8) : 0;
  const nextFree = addDec(prev.freeQuantity ?? prev.available, safeQty, 8);
  const nextLocked = prev.lockedQuantity ?? prev.reserved;
  const nextFeePool = addDec(prev.remainingEntryFee ?? 0, safeFee, 8);

  next[sym] = {
    asset: sym,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: nextTotalQty,
    averageCostBasis: nextAvgCost,
    remainingEntryFee: nextFeePool,
    updatedAt,
    available: nextFree,
    reserved: nextLocked,
    averageCost: nextAvgCost > ZERO_TOLERANCE ? nextAvgCost : undefined,
  };
  return next;
}

export interface SellHoldingCalcResult {
  ok: boolean;
  holdings: Record<string, SpotAssetBalance>;
  reason?: string;
  soldQuantity: number;
  averageCostBasis: number;
  allocatedEntryFee: number;
  grossRealizedPnl: number;
  netRealizedPnl: number;
}

export function applySellToHoldingsRecord(
  holdings: Record<string, SpotAssetBalance>,
  baseAsset: string,
  quantity: number,
  exitPrice: number,
  exitFee: number = 0,
  fromReserved: boolean = false,
  updatedAt: string = new Date().toISOString(),
  fallbackEntryFeeOverride?: number
): SellHoldingCalcResult {
  const sym = baseAsset.toUpperCase();
  const next = cloneWalletHoldings(holdings);
  const current = next[sym] ? normalizeSpotAssetBalance(sym, next[sym], updatedAt) : normalizeSpotAssetBalance(sym, null, updatedAt);

  const safeQty = roundDec(Math.max(0, quantity), 8);
  const freeBefore = current.freeQuantity ?? current.available;
  const lockedBefore = current.lockedQuantity ?? current.reserved;
  const totalBefore = current.totalQuantity ?? addDec(freeBefore, lockedBefore, 8);
  const avgCostBefore = current.averageCostBasis ?? current.averageCost ?? 0;
  const maxSellable = fromReserved ? totalBefore : freeBefore;

  if (safeQty <= ZERO_TOLERANCE) {
    return {
      ok: false,
      holdings: next,
      reason: `Rejected ${sym} Spot SELL: quantity must be positive.`,
      soldQuantity: 0,
      averageCostBasis: avgCostBefore,
      allocatedEntryFee: 0,
      grossRealizedPnl: 0,
      netRealizedPnl: 0,
    };
  }

  if (safeQty > maxSellable + ZERO_TOLERANCE) {
    return {
      ok: false,
      holdings: next,
      reason: `Rejected ${sym} Spot SELL: requested ${safeQty} ${sym} exceeds available holdings (${maxSellable} ${sym}).`,
      soldQuantity: 0,
      averageCostBasis: avgCostBefore,
      allocatedEntryFee: 0,
      grossRealizedPnl: 0,
      netRealizedPnl: 0,
    };
  }

  let remainingToDeduct = safeQty;
  let nextLocked = lockedBefore;
  let nextFree = freeBefore;

  if (fromReserved && nextLocked > ZERO_TOLERANCE) {
    const takeLocked = Math.min(nextLocked, remainingToDeduct);
    nextLocked = subDec(nextLocked, takeLocked, 8);
    remainingToDeduct = subDec(remainingToDeduct, takeLocked, 8);
  }
  if (remainingToDeduct > ZERO_TOLERANCE) {
    if (remainingToDeduct > nextFree + ZERO_TOLERANCE) {
      return {
        ok: false,
        holdings: cloneWalletHoldings(holdings),
        reason: `Rejected ${sym} Spot SELL: insufficient free ${sym} balance (${nextFree} ${sym}).`,
        soldQuantity: 0,
        averageCostBasis: avgCostBefore,
        allocatedEntryFee: 0,
        grossRealizedPnl: 0,
        netRealizedPnl: 0,
      };
    }
    nextFree = Math.max(0, subDec(nextFree, remainingToDeduct, 8));
  }

  const nextTotal = addDec(nextFree, nextLocked, 8);
  const feePoolBefore = current.remainingEntryFee ?? 0;
  let allocatedEntryFee = 0;

  if (feePoolBefore > ZERO_TOLERANCE && totalBefore > ZERO_TOLERANCE) {
    if (nextTotal <= ZERO_TOLERANCE) {
      allocatedEntryFee = feePoolBefore;
    } else {
      const ratio = divDec(safeQty, totalBefore, 8);
      allocatedEntryFee = mulDec(feePoolBefore, ratio, 8);
    }
  } else if (typeof fallbackEntryFeeOverride === 'number' && fallbackEntryFeeOverride > 0) {
    allocatedEntryFee = roundDec(fallbackEntryFeeOverride, 8);
  }

  const nextFeePool = nextTotal > ZERO_TOLERANCE ? Math.max(0, subDec(feePoolBefore, allocatedEntryFee, 8)) : 0;
  const priceDiff = subDec(exitPrice, avgCostBefore > 0 ? avgCostBefore : exitPrice, 8);
  const grossRealizedPnl = mulDec(priceDiff, safeQty, 8);
  const netRealizedPnl = subDec(subDec(grossRealizedPnl, allocatedEntryFee, 8), exitFee, 8);

  const nextAvgCost = nextTotal > ZERO_TOLERANCE ? avgCostBefore : 0;

  next[sym] = {
    asset: sym,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: nextTotal,
    averageCostBasis: nextAvgCost,
    remainingEntryFee: nextFeePool,
    updatedAt,
    available: nextFree,
    reserved: nextLocked,
    averageCost: nextAvgCost > ZERO_TOLERANCE ? nextAvgCost : undefined,
  };

  return {
    ok: true,
    holdings: next,
    soldQuantity: safeQty,
    averageCostBasis: avgCostBefore,
    allocatedEntryFee,
    grossRealizedPnl,
    netRealizedPnl,
  };
}

// =============================================================================
// 4. WALLET CREATION, CLONING & BOOTSTRAP (NON-DESTRUCTIVE FOR EXISTING DATA)
// =============================================================================

export function createWalletAccount(
  mode: Mode = 'PAPER',
  initialDeposit: number = 10000,
  existingHoldings?: Record<string, SpotAssetBalance>,
  now: Date = new Date()
): WalletAccount {
  const nowIso = now.toISOString();
  const safeDeposit = roundDec(Math.max(0, initialDeposit), 8);
  const idempotencyKey = `init:${mode}:${nowIso}`;
  const initEntry: WalletLedgerEntry = {
    txId: createTxId('tx_init'),
    idempotencyKey,
    timestamp: nowIso,
    mode,
    type: 'INITIAL_DEPOSIT',
    asset: 'USDT',
    cashDelta: safeDeposit,
    availableCashDelta: safeDeposit,
    reservedCashDelta: 0,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    balanceAfter: safeDeposit,
    availableAfter: safeDeposit,
    reservedAfter: 0,
    note: `Initial ${mode} wallet deposit of $${formatCurrency(safeDeposit)} USDT`,
  };

  return {
    mode,
    initialDeposit: safeDeposit,
    preLedgerBaselineCash: safeDeposit,
    availableUsdt: safeDeposit,
    reservedUsdt: 0,
    totalCash: safeDeposit,
    realizedPnl: 0,
    totalFeesPaid: 0,
    holdings: normalizeHoldingsRecord(existingHoldings, nowIso),
    cashReservations: {},
    ledger: [initEntry],
    appliedTransactionKeys: [idempotencyKey],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Bootstraps a WalletAccount from an existing saved profile WITHOUT resetting paperBalance,
 * WITHOUT altering historical PnL, and WITHOUT inventing fake historical transactions.
 */
export function bootstrapWalletAccount(params: {
  existingWallet?: WalletAccount;
  mode: Mode;
  currentBalance: number;
  initialDeposit: number;
  existingHoldings?: Record<string, SpotAssetBalance>;
  now?: Date;
}): WalletAccount {
  const nowIso = (params.now || new Date()).toISOString();
  if (params.existingWallet) {
    const w = params.existingWallet;
    const availableUsdt = roundDec(Math.max(0, w.availableUsdt), 8);
    const reservedUsdt = roundDec(Math.max(0, w.reservedUsdt), 8);
    return {
      ...w,
      mode: params.mode,
      availableUsdt,
      reservedUsdt,
      totalCash: addDec(availableUsdt, reservedUsdt, 8),
      holdings: normalizeHoldingsRecord(w.holdings, w.updatedAt || nowIso),
      cashReservations: { ...(w.cashReservations || {}) },
      ledger: [...(w.ledger || [])],
      appliedTransactionKeys: [...(w.appliedTransactionKeys || [])],
      ...(Array.isArray(w.appliedTransactionHashes)
        ? { appliedTransactionHashes: [...w.appliedTransactionHashes] }
        : {}),
    };
  }

  const safeCurrent = roundDec(Math.max(0, params.currentBalance), 8);
  const safeInitial = roundDec(Math.max(0, params.initialDeposit), 8);

  // Preserve original balance cleanly as pre-ledger baseline without fabricating historical trades
  return {
    mode: params.mode,
    initialDeposit: safeInitial,
    preLedgerBaselineCash: safeCurrent,
    availableUsdt: safeCurrent,
    reservedUsdt: 0,
    totalCash: safeCurrent,
    realizedPnl: 0,
    totalFeesPaid: 0,
    holdings: normalizeHoldingsRecord(params.existingHoldings, nowIso),
    cashReservations: {},
    ledger: [],
    appliedTransactionKeys: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Ensures Spot holdings in `wallet.holdings` are never silently missing when Spot bots
 * in the same mode hold active `openPosition` quantities (or backed `OPEN` SELL grid orders).
 */
export function reconcileSpotWalletWithOpenBots(
  wallet: WalletAccount,
  bots: BotModel[] = [],
  now: Date = new Date()
): WalletAccount {
  if (!Array.isArray(bots) || bots.length === 0) return wallet;
  const nowIso = now.toISOString();
  const requiredByAsset = new Map<
    string,
    { totalQty: number; totalCost: number; totalFee: number; lockedSellQty: number }
  >();

  for (const bot of bots) {
    if (!bot || bot.strategy === 'FUTURES_GRID') continue;
    const botMode: Mode = bot.mode || 'PAPER';
    if (botMode !== wallet.mode) continue;
    const pos = bot.openPosition;
    if (!pos || pos.quantity <= ZERO_TOLERANCE) continue;

    const baseAsset = (pos.baseAsset || bot.pair.split('/')[0] || '').toUpperCase();
    if (!baseAsset) continue;

    let botSellLocked = 0;
    for (const go of bot.activeGridOrders || []) {
      if (go.side === 'SELL' && (go.status === 'OPEN' || go.status === 'PARTIALLY_FILLED')) {
        const rem = Math.max(0, go.remainingQuantity ?? subDec(go.requestedQuantity ?? go.amount, go.filledQuantity ?? 0, 8));
        botSellLocked = addDec(botSellLocked, rem, 8);
      }
    }

    const prev = requiredByAsset.get(baseAsset) || {
      totalQty: 0,
      totalCost: 0,
      totalFee: 0,
      lockedSellQty: 0,
    };
    const posCost = pos.entryTotal > 0 ? pos.entryTotal : mulDec(pos.entryPrice, pos.quantity, 8);
    requiredByAsset.set(baseAsset, {
      totalQty: addDec(prev.totalQty, pos.quantity, 8),
      totalCost: addDec(prev.totalCost, posCost, 8),
      totalFee: addDec(prev.totalFee, pos.entryFee || 0, 8),
      lockedSellQty: addDec(prev.lockedSellQty, Math.min(pos.quantity, botSellLocked), 8),
    });
  }

  if (requiredByAsset.size === 0) return wallet;

  let changed = false;
  const nextHoldings = cloneWalletHoldings(wallet.holdings);

  for (const [asset, req] of requiredByAsset.entries()) {
    const existing = nextHoldings[asset]
      ? normalizeSpotAssetBalance(asset, nextHoldings[asset], nowIso)
      : normalizeSpotAssetBalance(asset, null, nowIso);
    const existingTotal = existing.totalQuantity ?? 0;
    const existingLocked = existing.lockedQuantity ?? 0;
    const targetTotal = Math.max(existingTotal, req.totalQty);
    const targetLocked = Math.min(targetTotal, Math.max(existingLocked, req.lockedSellQty));

    if (
      existingTotal + ZERO_TOLERANCE < req.totalQty ||
      (req.lockedSellQty > existingLocked + ZERO_TOLERANCE && existingTotal >= req.totalQty - ZERO_TOLERANCE)
    ) {
      const avgBasis =
        existing.averageCostBasis && existing.averageCostBasis > ZERO_TOLERANCE
          ? existing.averageCostBasis
          : req.totalQty > ZERO_TOLERANCE
          ? divDec(req.totalCost, req.totalQty, 8)
          : 0;
      const nextFree = Math.max(0, subDec(targetTotal, targetLocked, 8));
      const nextFeePool = Math.max(existing.remainingEntryFee ?? 0, req.totalFee);
      nextHoldings[asset] = {
        asset,
        freeQuantity: nextFree,
        lockedQuantity: targetLocked,
        totalQuantity: targetTotal,
        averageCostBasis: avgBasis,
        remainingEntryFee: nextFeePool,
        updatedAt: existing.updatedAt || nowIso,
        available: nextFree,
        reserved: targetLocked,
        averageCost: avgBasis > ZERO_TOLERANCE ? avgBasis : undefined,
      };
      changed = true;
    }
  }

  if (!changed) return wallet;
  return {
    ...wallet,
    holdings: nextHoldings,
  };
}

/**
 * Computes true net USDT capital deposited/configured for a wallet (e.g., $50,000 initial - $49,000 manual adjustment = $1,000),
 * excluding trading cashflows (BUY_FILL/SELL_FILL/FEES).
 */
export function getWalletNetInvestedUsdt(wallet?: WalletAccount | null): number {
  if (!wallet) return 0;
  const ledger = Array.isArray(wallet.ledger) ? wallet.ledger : [];
  if (ledger.some((e) => String(e?.idempotencyKey || '').startsWith('carry:'))) {
    return roundDec(Math.max(0, wallet.initialDeposit || 0), 2);
  }
  const hasInitialTx = ledger.some((e) => e.type === 'INITIAL_DEPOSIT');
  let baseline = hasInitialTx
    ? 0
    : roundDec(Math.max(0, wallet.preLedgerBaselineCash ?? wallet.initialDeposit ?? 0), 8);
  for (const tx of ledger) {
    if (
      tx.type === 'INITIAL_DEPOSIT' ||
      tx.type === 'DEPOSIT' ||
      tx.type === 'WITHDRAWAL' ||
      tx.type === 'BALANCE_ADJUSTMENT'
    ) {
      baseline = addDec(baseline, tx.cashDelta || 0, 8);
    }
  }
  return roundDec(Math.max(0, baseline), 2);
}

/**
 * Idempotently reconciles missing BUY_FILL cash deductions when a Spot bot opened a position after
 * the wallet baseline/last balance adjustment without recording the corresponding ledger entry
 * (e.g. a Spot holding restored on reload while availableUsdt stayed un-deducted).
 */
export function reconcileMissingSpotBuyFillEntries(
  wallet: WalletAccount,
  bots: BotModel[] = [],
  orders: Order[] = [],
  now: Date = new Date()
): WalletAccount {
  const ledger = Array.isArray(wallet.ledger) ? wallet.ledger : [];
  if (ledger.length === 0 || ledger.length >= 400) return wallet;
  if (!Array.isArray(bots) || bots.length === 0) return wallet;

  let baselineCutoffMs = Date.parse(wallet.createdAt || '') || 0;
  for (const tx of ledger) {
    if (
      tx.type === 'INITIAL_DEPOSIT' ||
      tx.type === 'DEPOSIT' ||
      tx.type === 'WITHDRAWAL' ||
      tx.type === 'BALANCE_ADJUSTMENT'
    ) {
      const txMs = Date.parse(tx.timestamp || '') || 0;
      if (txMs > baselineCutoffMs) baselineCutoffMs = txMs;
    }
  }

  let working = wallet;
  let changed = false;

  for (const bot of bots) {
    if (!bot || bot.strategy === 'FUTURES_GRID') continue;
    const botMode: Mode = bot.mode || 'PAPER';
    if (botMode !== working.mode) continue;
    const pos = bot.openPosition;
    if (!pos || pos.quantity <= ZERO_TOLERANCE || !pos.entryOrderId) continue;

    const entryOrderId = pos.entryOrderId;
    const reconcileKey = `reconcile_buy_fill:${entryOrderId}`;
    const originalKey = `buy_fill:${entryOrderId}`;
    if (
      hasAppliedTransactionKey(working, originalKey) ||
      hasAppliedTransactionKey(working, reconcileKey) ||
      working.ledger.some((e) => e.orderId === entryOrderId)
    ) {
      continue;
    }

    const matchingOrder = (orders || []).find(
      (o) =>
        o &&
        o.id === entryOrderId &&
        o.side === 'BUY' &&
        (o.status === 'FILLED' || o.status === 'PARTIALLY_FILLED')
    );
    const tradeTs = Date.parse(matchingOrder?.timestamp || pos.openedAt || '') || 0;
    if (!Number.isFinite(tradeTs) || tradeTs <= baselineCutoffMs) {
      continue;
    }

    const principal = roundDec(
      pos.entryTotal > 0 ? pos.entryTotal : mulDec(pos.entryPrice, pos.quantity, 8),
      8
    );
    const entryFee = roundDec(Math.max(0, pos.entryFee || matchingOrder?.fee || 0), 8);
    const totalCost = addDec(principal, entryFee, 8);
    if (totalCost <= ZERO_TOLERANCE || working.availableUsdt + ZERO_TOLERANCE < totalCost) {
      continue;
    }

    const nextAvailable = Math.max(0, subDec(working.availableUsdt, totalCost, 8));
    const cashAfterPrincipal = subDec(working.totalCash, principal, 8);
    const availAfterPrincipal = subDec(working.availableUsdt, principal, 8);
    const nextTotalCash = addDec(nextAvailable, working.reservedUsdt, 8);
    const entryTsIso = matchingOrder?.timestamp || pos.openedAt || now.toISOString();
    const baseAsset = (pos.baseAsset || bot.pair.split('/')[0] || 'BTC').toUpperCase();
    const symbol = pos.symbol || bot.pair || `${baseAsset}/USDT`;

    const buyEntry: WalletLedgerEntry = {
      txId: createTxId('tx_rec_buy'),
      idempotencyKey: reconcileKey,
      timestamp: entryTsIso,
      mode: working.mode,
      type: 'BUY_FILL',
      asset: baseAsset,
      symbol,
      orderId: entryOrderId,
      botId: bot.id,
      cashDelta: -principal,
      availableCashDelta: -principal,
      reservedCashDelta: 0,
      assetDelta: 0,
      freeAssetDelta: 0,
      lockedAssetDelta: 0,
      price: pos.entryPrice,
      quantity: pos.quantity,
      principal,
      balanceAfter: Math.max(0, cashAfterPrincipal),
      availableAfter: Math.max(0, availAfterPrincipal),
      reservedAfter: working.reservedUsdt,
      note: `Reconciled Spot BUY ${pos.quantity} ${baseAsset} @ $${pos.entryPrice} (-$${formatCurrency(principal)} USDT)`,
    };

    const entries: WalletLedgerEntry[] = [buyEntry];
    if (entryFee > ZERO_TOLERANCE) {
      entries.push({
        txId: createTxId('tx_rec_bfee'),
        idempotencyKey: `${reconcileKey}:fee`,
        timestamp: entryTsIso,
        mode: working.mode,
        type: 'BUY_FEE',
        asset: 'USDT',
        symbol,
        orderId: entryOrderId,
        botId: bot.id,
        cashDelta: -entryFee,
        availableCashDelta: -entryFee,
        reservedCashDelta: 0,
        assetDelta: 0,
        freeAssetDelta: 0,
        lockedAssetDelta: 0,
        price: pos.entryPrice,
        quantity: pos.quantity,
        fee: entryFee,
        balanceAfter: nextTotalCash,
        availableAfter: nextAvailable,
        reservedAfter: working.reservedUsdt,
        note: `Reconciled Spot BUY fee (-$${entryFee.toFixed(4)} USDT)`,
      });
    }

    const cloned = cloneWalletAccount(working);
    cloned.availableUsdt = nextAvailable;
    cloned.totalCash = nextTotalCash;
    cloned.totalFeesPaid = addDec(cloned.totalFeesPaid, entryFee, 8);
    working = appendEntriesAndMarkKey(cloned, entries, reconcileKey, now.toISOString());
    changed = true;
  }

  return changed ? working : wallet;
}

export function cloneWalletAccount(wallet: WalletAccount): WalletAccount {
  return {
    ...wallet,
    holdings: cloneWalletHoldings(wallet.holdings),
    cashReservations: { ...wallet.cashReservations },
    ledger: [...wallet.ledger],
    appliedTransactionKeys: [...wallet.appliedTransactionKeys],
    ...(Array.isArray(wallet.appliedTransactionHashes)
      ? { appliedTransactionHashes: [...wallet.appliedTransactionHashes] }
      : {}),
  };
}

// =============================================================================
// 5. BOT CAPITAL ISOLATION HELPERS
// =============================================================================

export function getBotCommittedCapital(
  botId: string,
  wallet: WalletAccount,
  bot?: BotModel,
  excludeOrderId?: string
): number {
  let reservedByBot = 0;
  for (const res of Object.values(wallet.cashReservations || {})) {
    if (res.botId === botId && res.orderId !== excludeOrderId) {
      reservedByBot = addDec(reservedByBot, res.amount, 8);
    }
  }
  const openPosCost =
    bot?.openPosition && bot.openPosition.quantity > ZERO_TOLERANCE
      ? addDec(bot.openPosition.entryTotal || 0, bot.openPosition.entryFee || 0, 8)
      : 0;
  return addDec(reservedByBot, openPosCost, 8);
}

export function getBotRemainingCapital(
  bot: BotModel,
  wallet: WalletAccount,
  excludeOrderId?: string
): number {
  const allocated = roundDec(Math.max(0, bot.config?.investmentAmount ?? 0), 8);
  const committed = getBotCommittedCapital(bot.id, wallet, bot, excludeOrderId);
  return Math.max(0, subDec(allocated, committed, 8));
}

// =============================================================================
// 6. IDEMPOTENT TRANSACTION ENGINE (NO DUPLICATES, NO DOUBLE DEDUCTION)
// =============================================================================

export interface WalletTxResult {
  ok: boolean;
  duplicate?: boolean;
  rejected?: boolean;
  reason?: string;
  wallet: WalletAccount;
  entriesAdded: WalletLedgerEntry[];
  realizedPnl?: number;
  grossRealizedPnl?: number;
  allocatedEntryFee?: number;
  principal?: number;
  fee?: number;
}

/**
 * Compacts oldest ledger entries into a single reconciliation-exact carry-forward entry
 * and bounds appliedTransactionKeys so localStorage / memory never hits quota limits.
 */
export function compactWalletLedgerForStorage(
  wallet: WalletAccount,
  maxRecentEntries: number = 400,
  maxIdempotencyKeys: number = 1000,
  maxArchivedHashes: number = 10000
): WalletAccount {
  const ledgerLen = wallet.ledger?.length ?? 0;
  const keysLen = wallet.appliedTransactionKeys?.length ?? 0;
  const existingHashesLen = wallet.appliedTransactionHashes?.length ?? 0;
  if (ledgerLen <= maxRecentEntries && keysLen <= maxIdempotencyKeys && existingHashesLen <= maxArchivedHashes) {
    return wallet;
  }

  let nextLedger = wallet.ledger || [];
  let nextPreLedgerBaseline = wallet.preLedgerBaselineCash;
  const evictedKeysToArchive: string[] = [];

  if (maxRecentEntries <= 0) {
    // Emergency minimal mode: empty ledger with exact totalCash baseline so reconciliation holds
    for (const tx of nextLedger) {
      if (tx?.idempotencyKey) evictedKeysToArchive.push(tx.idempotencyKey);
    }
    nextLedger = [];
    nextPreLedgerBaseline = roundDec(wallet.totalCash, 8);
  } else if (ledgerLen > maxRecentEntries) {
    const keepRecent = Math.max(1, maxRecentEntries - 2);
    const cutoff = Math.max(0, ledgerLen - keepRecent);
    const head = nextLedger.slice(0, cutoff);
    const tail = nextLedger.slice(cutoff);

    let headHadInitial = false;
    let headCashSum = 0;
    let headRealizedPnl = 0;
    let headFees = 0;
    for (const tx of head) {
      if (tx?.idempotencyKey) evictedKeysToArchive.push(tx.idempotencyKey);
      if (tx.type === 'INITIAL_DEPOSIT') headHadInitial = true;
      headCashSum = addDec(headCashSum, tx.cashDelta || 0, 8);
      if (tx.type === 'REALIZED_PNL' && typeof tx.realizedPnl === 'number') {
        headRealizedPnl = addDec(headRealizedPnl, tx.realizedPnl, 8);
      }
      if (typeof tx.fee === 'number') {
        headFees = addDec(headFees, tx.fee, 8);
      }
    }

    const lastHead = head[head.length - 1];
    const carryTs = lastHead?.timestamp || wallet.createdAt || new Date().toISOString();
    const carryEntry: WalletLedgerEntry = {
      txId: lastHead?.txId || createTxId('tx_carry'),
      idempotencyKey: `carry:${wallet.mode}:${cutoff}:${carryTs}`,
      timestamp: carryTs,
      mode: wallet.mode,
      type: headHadInitial ? 'INITIAL_DEPOSIT' : 'BALANCE_ADJUSTMENT',
      asset: 'USDT',
      cashDelta: headCashSum,
      availableCashDelta: headCashSum,
      reservedCashDelta: 0,
      assetDelta: 0,
      freeAssetDelta: 0,
      lockedAssetDelta: 0,
      fee: headFees > 0 ? headFees : undefined,
      realizedPnl: !headHadInitial && headRealizedPnl !== 0 ? headRealizedPnl : undefined,
      balanceAfter: lastHead?.balanceAfter ?? headCashSum,
      availableAfter: lastHead?.availableAfter ?? headCashSum,
      reservedAfter: lastHead?.reservedAfter ?? 0,
      note: `Compacted ${head.length} earlier ledger entries (carry-forward)`,
    };

    const compactedHead: WalletLedgerEntry[] = [carryEntry];
    if (headHadInitial && Math.abs(headRealizedPnl) > ZERO_TOLERANCE) {
      compactedHead.push({
        txId: createTxId('tx_carry_pnl'),
        idempotencyKey: `carry_pnl:${wallet.mode}:${cutoff}:${carryTs}`,
        timestamp: carryTs,
        mode: wallet.mode,
        type: 'REALIZED_PNL',
        asset: 'USDT',
        cashDelta: 0,
        availableCashDelta: 0,
        reservedCashDelta: 0,
        assetDelta: 0,
        freeAssetDelta: 0,
        lockedAssetDelta: 0,
        realizedPnl: headRealizedPnl,
        balanceAfter: carryEntry.balanceAfter,
        availableAfter: carryEntry.availableAfter,
        reservedAfter: carryEntry.reservedAfter,
        note: `Compacted cumulative realized PnL summary`,
      });
    }

    nextLedger = [...compactedHead, ...tail];
  }

  let nextKeys = wallet.appliedTransactionKeys || [];
  if (keysLen > maxIdempotencyKeys) {
    const keyCutoff = keysLen - maxIdempotencyKeys;
    const evictedKeys = nextKeys.slice(0, keyCutoff);
    for (const k of evictedKeys) {
      if (k) evictedKeysToArchive.push(k);
    }
    nextKeys = nextKeys.slice(keyCutoff);
  }

  let nextHashes = Array.isArray(wallet.appliedTransactionHashes)
    ? wallet.appliedTransactionHashes
    : [];
  if (evictedKeysToArchive.length > 0 || nextHashes.length > maxArchivedHashes) {
    const hashSet = new Set(nextHashes);
    for (const k of evictedKeysToArchive) {
      if (k && !k.startsWith('carry:') && !k.startsWith('carry_pnl:')) {
        hashSet.add(hashIdempotencyKey(k));
      }
    }
    const merged = Array.from(hashSet);
    nextHashes = maxArchivedHashes > 0 && merged.length > maxArchivedHashes
      ? merged.slice(-maxArchivedHashes)
      : maxArchivedHashes === 0
      ? []
      : merged;
  }

  return {
    ...wallet,
    preLedgerBaselineCash: nextPreLedgerBaseline,
    ledger: nextLedger,
    appliedTransactionKeys: nextKeys,
    ...(nextHashes.length > 0 ? { appliedTransactionHashes: nextHashes } : {}),
  };
}

function appendEntriesAndMarkKey(
  wallet: WalletAccount,
  entries: WalletLedgerEntry[],
  idempotencyKey: string,
  nowIso: string
): WalletAccount {
  const applied = new Set(wallet.appliedTransactionKeys);
  applied.add(idempotencyKey);
  const updated: WalletAccount = {
    ...wallet,
    ledger: [...wallet.ledger, ...entries],
    appliedTransactionKeys: Array.from(applied),
    updatedAt: nowIso,
  };
  return updated.ledger.length > 800 || updated.appliedTransactionKeys.length > 1500
    ? compactWalletLedgerForStorage(updated, 450, 1000)
    : updated;
}

export function adjustWalletCash(
  wallet: WalletAccount,
  params: {
    amountDelta: number;
    type?: 'DEPOSIT' | 'WITHDRAWAL' | 'BALANCE_ADJUSTMENT';
    note?: string;
    idempotencyKey?: string;
    now?: Date;
  }
): WalletTxResult {
  const nowIso = (params.now || new Date()).toISOString();
  const idKey = params.idempotencyKey || `adj:${wallet.mode}:${nowIso}:${params.amountDelta}:${createTxId('k')}`;
  if (hasAppliedTransactionKey(wallet, idKey)) {
    return { ok: false, duplicate: true, reason: 'Duplicate wallet cash adjustment rejected.', wallet, entriesAdded: [] };
  }

  const delta = roundDec(params.amountDelta, 8);
  if (Math.abs(delta) <= ZERO_TOLERANCE) {
    return { ok: true, wallet, entriesAdded: [] };
  }

  const nextAvailable = addDec(wallet.availableUsdt, delta, 8);
  if (nextAvailable < -ZERO_TOLERANCE) {
    return {
      ok: false,
      rejected: true,
      reason: `Insufficient available USDT ($${formatCurrency(wallet.availableUsdt)}) for withdrawal of $${formatCurrency(Math.abs(delta))}.`,
      wallet,
      entriesAdded: [],
    };
  }

  const safeAvail = Math.max(0, nextAvailable);
  const nextTotalCash = addDec(safeAvail, wallet.reservedUsdt, 8);
  const txType: LedgerTransactionType =
    params.type || (delta >= 0 ? 'DEPOSIT' : 'WITHDRAWAL');

  const entry: WalletLedgerEntry = {
    txId: createTxId('tx_cash'),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: txType,
    asset: 'USDT',
    cashDelta: delta,
    availableCashDelta: delta,
    reservedCashDelta: 0,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    balanceAfter: nextTotalCash,
    availableAfter: safeAvail,
    reservedAfter: wallet.reservedUsdt,
    note: params.note || `${txType} ${delta >= 0 ? '+' : '-'}$${formatCurrency(Math.abs(delta))} USDT`,
  };

  let nextWallet: WalletAccount = {
    ...cloneWalletAccount(wallet),
    availableUsdt: safeAvail,
    totalCash: nextTotalCash,
  };
  nextWallet = appendEntriesAndMarkKey(nextWallet, [entry], idKey, nowIso);
  return { ok: true, wallet: nextWallet, entriesAdded: [entry] };
}

export function reserveBuyOrderCash(
  wallet: WalletAccount,
  params: {
    orderId: string;
    botId?: string;
    symbol: string;
    principal: number;
    feeRate?: number;
    bot?: BotModel;
    requestedPrice?: number;
    remainingQuantity?: number;
    idempotencyKey?: string;
    now?: Date;
  }
): WalletTxResult {
  const nowIso = (params.now || new Date()).toISOString();
  const idKey = params.idempotencyKey || `buy_reserve:${params.orderId}`;
  if (hasAppliedTransactionKey(wallet, idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate BUY reservation ignored for ${params.orderId}.`, wallet, entriesAdded: [] };
  }
  if (wallet.cashReservations[params.orderId]) {
    return { ok: false, duplicate: true, reason: `Order ${params.orderId} already has an active cash reservation.`, wallet, entriesAdded: [] };
  }

  const feeRate = params.feeRate ?? SPOT_FEE_RATE;
  const principal = roundDec(Math.max(0, params.principal), 8);
  const estimatedFee = mulDec(principal, feeRate, 8);
  const reserveAmount = addDec(principal, estimatedFee, 8);

  if (reserveAmount <= ZERO_TOLERANCE) {
    return { ok: false, rejected: true, reason: 'BUY reservation amount must be positive.', wallet, entriesAdded: [] };
  }

  // Per-bot capital isolation check
  if (params.bot) {
    const remainingBotCap = getBotRemainingCapital(params.bot, wallet, params.orderId);
    if (reserveAmount > remainingBotCap + ZERO_TOLERANCE) {
      return {
        ok: false,
        rejected: true,
        reason: `Bot "${params.bot.name}" capital allocation exceeded: needs $${formatCurrency(reserveAmount)}, remaining allocation $${formatCurrency(remainingBotCap)}.`,
        wallet,
        entriesAdded: [],
      };
    }
  }

  // Wallet available cash check (cannot touch another bot's reservedUsdt or go negative)
  if (reserveAmount > wallet.availableUsdt + ZERO_TOLERANCE) {
    return {
      ok: false,
      rejected: true,
      reason: `Insufficient Available USDT ($${formatCurrency(wallet.availableUsdt)}) to reserve $${formatCurrency(reserveAmount)} USDT.`,
      wallet,
      entriesAdded: [],
    };
  }

  const nextAvailable = Math.max(0, subDec(wallet.availableUsdt, reserveAmount, 8));
  const nextReserved = addDec(wallet.reservedUsdt, reserveAmount, 8);
  const nextTotalCash = addDec(nextAvailable, nextReserved, 8);

  const entry: WalletLedgerEntry = {
    txId: createTxId('tx_bres'),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: 'BUY_RESERVE',
    asset: 'USDT',
    symbol: params.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: 0,
    availableCashDelta: -reserveAmount,
    reservedCashDelta: reserveAmount,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    principal,
    fee: estimatedFee,
    balanceAfter: nextTotalCash,
    availableAfter: nextAvailable,
    reservedAfter: nextReserved,
    note: `Reserved $${formatCurrency(reserveAmount)} USDT (Principal + Est. Fee) for OPEN BUY ${params.symbol}`,
  };

  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.availableUsdt = nextAvailable;
  nextWallet.reservedUsdt = nextReserved;
  nextWallet.totalCash = nextTotalCash;
  nextWallet.cashReservations[params.orderId] = {
    orderId: params.orderId,
    botId: params.botId,
    symbol: params.symbol,
    mode: wallet.mode,
    amount: reserveAmount,
    principal,
    estimatedFee,
    createdAt: nowIso,
    ...(params.requestedPrice !== undefined ? { requestedPrice: params.requestedPrice } : {}),
    ...(params.remainingQuantity !== undefined ? { remainingQuantity: params.remainingQuantity } : {}),
  };
  nextWallet = appendEntriesAndMarkKey(nextWallet, [entry], idKey, nowIso);

  return { ok: true, wallet: nextWallet, entriesAdded: [entry], principal, fee: estimatedFee };
}

export function cancelBuyOrderReservation(
  wallet: WalletAccount,
  params: {
    orderId: string;
    idempotencyKey?: string;
    reason?: string;
    now?: Date;
  }
): WalletTxResult {
  const nowIso = (params.now || new Date()).toISOString();
  const idKey = params.idempotencyKey || `buy_cancel:${params.orderId}`;
  if (hasAppliedTransactionKey(wallet, idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate cancel release ignored for ${params.orderId}.`, wallet, entriesAdded: [] };
  }

  const reservation = wallet.cashReservations[params.orderId];
  if (!reservation) {
    // No cash reservation recorded for this order (e.g., pre-Phase-2 legacy order) -> safe no-op
    return { ok: true, wallet, entriesAdded: [] };
  }

  const releaseAmt = Math.min(wallet.reservedUsdt, reservation.amount);
  const nextReserved = Math.max(0, subDec(wallet.reservedUsdt, releaseAmt, 8));
  const nextAvailable = addDec(wallet.availableUsdt, releaseAmt, 8);
  const nextTotalCash = addDec(nextAvailable, nextReserved, 8);

  const entry: WalletLedgerEntry = {
    txId: createTxId('tx_rel'),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: 'ORDER_CANCEL_RELEASE',
    asset: 'USDT',
    symbol: reservation.symbol,
    orderId: params.orderId,
    botId: reservation.botId,
    cashDelta: 0,
    availableCashDelta: releaseAmt,
    reservedCashDelta: -releaseAmt,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    principal: reservation.principal,
    fee: reservation.estimatedFee,
    balanceAfter: nextTotalCash,
    availableAfter: nextAvailable,
    reservedAfter: nextReserved,
    note: params.reason || `Released $${formatCurrency(releaseAmt)} USDT reservation from canceled BUY ${reservation.symbol}`,
  };

  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.availableUsdt = nextAvailable;
  nextWallet.reservedUsdt = nextReserved;
  nextWallet.totalCash = nextTotalCash;
  delete nextWallet.cashReservations[params.orderId];
  nextWallet = appendEntriesAndMarkKey(nextWallet, [entry], idKey, nowIso);

  return { ok: true, wallet: nextWallet, entriesAdded: [entry] };
}

export function executeSpotBuy(
  wallet: WalletAccount,
  params: {
    orderId: string;
    botId?: string;
    symbol: string;
    price: number;
    quantity: number;
    feeRate?: number;
    bot?: BotModel;
    keepRemainingReservation?: boolean;
    remainingReservePrincipal?: number;
    remainingQuantity?: number;
    idempotencyKey?: string;
    now?: Date;
  }
): WalletTxResult {
  const nowIso = (params.now || new Date()).toISOString();
  const idKey = params.idempotencyKey || `buy_fill:${params.orderId}`;
  if (hasAppliedTransactionKey(wallet, idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate BUY transaction rejected for ${params.orderId}.`, wallet, entriesAdded: [] };
  }

  const feeRate = params.feeRate ?? SPOT_FEE_RATE;
  const spec = getPairPrecisionSpec(params.symbol, params.price);
  const safePrice = roundDec(params.price, 8);
  const safeQty = roundDec(params.quantity, 8);

  if (safePrice <= ZERO_TOLERANCE || safeQty <= ZERO_TOLERANCE) {
    return { ok: false, rejected: true, reason: 'BUY price and quantity must be positive.', wallet, entriesAdded: [] };
  }

  const principal = mulDec(safePrice, safeQty, 8);
  const entryFee = mulDec(principal, feeRate, 8);
  const totalCost = addDec(principal, entryFee, 8);

  const existingReservation = wallet.cashReservations[params.orderId];
  const reservedForOrder = existingReservation ? existingReservation.amount : 0;

  // Partial-fill remaining reservation retention calculation
  const keepPartial = Boolean(
    existingReservation &&
    params.keepRemainingReservation &&
    typeof params.remainingReservePrincipal === 'number' &&
    params.remainingReservePrincipal > ZERO_TOLERANCE
  );
  let retainedPrincipal = keepPartial ? roundDec(Math.max(0, params.remainingReservePrincipal!), 8) : 0;
  let retainedEstFee = keepPartial ? mulDec(retainedPrincipal, feeRate, 8) : 0;
  let retainedAmount = keepPartial ? addDec(retainedPrincipal, retainedEstFee, 8) : 0;
  if (keepPartial && retainedAmount > reservedForOrder) {
    retainedAmount = reservedForOrder;
    retainedPrincipal = divDec(retainedAmount, 1 + feeRate, 8);
    retainedEstFee = subDec(retainedAmount, retainedPrincipal, 8);
  }

  // Per-bot capital isolation check
  if (params.bot) {
    const remainingBotCap = getBotRemainingCapital(params.bot, wallet, params.orderId);
    const totalCommittedNeeded = addDec(totalCost, retainedAmount, 8);
    if (totalCommittedNeeded > remainingBotCap + ZERO_TOLERANCE) {
      return {
        ok: false,
        rejected: true,
        reason: `Bot "${params.bot.name}" allocation limit reached: required $${formatCurrency(totalCommittedNeeded)} exceeds remaining allocation $${formatCurrency(remainingBotCap)}.`,
        wallet,
        entriesAdded: [],
      };
    }
  }

  // Check if wallet has enough available + this order's own reservation
  const maxSpendable = addDec(wallet.availableUsdt, reservedForOrder, 8);
  const totalNeededFromSpendable = addDec(totalCost, retainedAmount, 8);
  if (totalNeededFromSpendable > maxSpendable + ZERO_TOLERANCE) {
    return {
      ok: false,
      rejected: true,
      reason: `Insufficient ${wallet.mode} USDT funds: need $${formatCurrency(totalNeededFromSpendable)} (incl. fee), available $${formatCurrency(maxSpendable)}.`,
      wallet,
      entriesAdded: [],
    };
  }

  // Calculate exact cash transitions
  let nextReserved = wallet.reservedUsdt;
  let nextAvailable = wallet.availableUsdt;
  let availDeltaForPrincipal = 0;
  let resDeltaForPrincipal = 0;
  let availDeltaForFee = 0;
  let resDeltaForFee = 0;

  if (existingReservation) {
    const releasedFromOrderReserve = subDec(reservedForOrder, retainedAmount, 8);
    nextReserved = addDec(Math.max(0, subDec(wallet.reservedUsdt, reservedForOrder, 8)), retainedAmount, 8);
    // Any unused difference (e.g. price improvement) returns to availableUsdt; if more needed, take from availableUsdt
    const surplus = subDec(releasedFromOrderReserve, totalCost, 8);
    nextAvailable = Math.max(0, addDec(wallet.availableUsdt, surplus, 8));

    resDeltaForPrincipal = -Math.min(releasedFromOrderReserve, principal);
    availDeltaForPrincipal = addDec(-principal, -resDeltaForPrincipal, 8);

    const remainingResAfterPrincipal = Math.max(0, addDec(releasedFromOrderReserve, resDeltaForPrincipal, 8));
    resDeltaForFee = -Math.min(remainingResAfterPrincipal, entryFee);
    availDeltaForFee = addDec(-entryFee, -resDeltaForFee, 8);
  } else {
    nextAvailable = Math.max(0, subDec(wallet.availableUsdt, totalCost, 8));
    availDeltaForPrincipal = -principal;
    availDeltaForFee = -entryFee;
  }

  const cashAfterPrincipal = subDec(wallet.totalCash, principal, 8);
  const availAfterPrincipal = addDec(wallet.availableUsdt, availDeltaForPrincipal, 8);
  const resAfterPrincipal = addDec(wallet.reservedUsdt, resDeltaForPrincipal, 8);

  const cashAfterFee = subDec(cashAfterPrincipal, entryFee, 8);
  const nextTotalCash = addDec(nextAvailable, nextReserved, 8);

  const principalEntry: WalletLedgerEntry = {
    txId: createTxId('tx_buy'),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: 'BUY_FILL',
    asset: spec.baseAsset,
    symbol: spec.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: -principal,
    availableCashDelta: availDeltaForPrincipal,
    reservedCashDelta: resDeltaForPrincipal,
    assetDelta: safeQty,
    freeAssetDelta: safeQty,
    lockedAssetDelta: 0,
    price: safePrice,
    quantity: safeQty,
    principal,
    balanceAfter: cashAfterPrincipal,
    availableAfter: Math.max(0, availAfterPrincipal),
    reservedAfter: Math.max(0, resAfterPrincipal),
    note: `Spot BUY ${safeQty} ${spec.baseAsset} @ $${safePrice} (Principal $${formatCurrency(principal)} USDT)`,
  };

  const feeEntry: WalletLedgerEntry = {
    txId: createTxId('tx_bfee'),
    idempotencyKey: `${idKey}:fee`,
    timestamp: nowIso,
    mode: wallet.mode,
    type: 'BUY_FEE',
    asset: 'USDT',
    symbol: spec.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: -entryFee,
    availableCashDelta: availDeltaForFee,
    reservedCashDelta: resDeltaForFee,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    price: safePrice,
    quantity: safeQty,
    fee: entryFee,
    balanceAfter: cashAfterFee,
    availableAfter: nextAvailable,
    reservedAfter: nextReserved,
    note: `Spot BUY entry fee (${(feeRate * 100).toFixed(2)}%): -$${entryFee.toFixed(4)} USDT`,
  };

  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.availableUsdt = nextAvailable;
  nextWallet.reservedUsdt = nextReserved;
  nextWallet.totalCash = nextTotalCash;
  nextWallet.totalFeesPaid = addDec(nextWallet.totalFeesPaid, entryFee, 8);
  if (existingReservation) {
    if (keepPartial && retainedAmount > ZERO_TOLERANCE) {
      nextWallet.cashReservations[params.orderId] = {
        ...existingReservation,
        amount: retainedAmount,
        principal: retainedPrincipal,
        estimatedFee: retainedEstFee,
        ...(params.remainingQuantity !== undefined ? { remainingQuantity: params.remainingQuantity } : {}),
      };
    } else {
      delete nextWallet.cashReservations[params.orderId];
    }
  }
  nextWallet.holdings = applyBuyToHoldingsRecord(
    nextWallet.holdings,
    spec.baseAsset,
    safeQty,
    safePrice,
    entryFee,
    nowIso
  );
  nextWallet = appendEntriesAndMarkKey(nextWallet, [principalEntry, feeEntry], idKey, nowIso);

  return {
    ok: true,
    wallet: nextWallet,
    entriesAdded: [principalEntry, feeEntry],
    principal,
    fee: entryFee,
  };
}

export function reserveSellOrderAsset(
  wallet: WalletAccount,
  params: {
    orderId: string;
    botId?: string;
    symbol: string;
    quantity: number;
    idempotencyKey?: string;
    now?: Date;
  }
): WalletTxResult {
  const nowIso = (params.now || new Date()).toISOString();
  const idKey = params.idempotencyKey || `sell_reserve:${params.orderId}`;
  if (hasAppliedTransactionKey(wallet, idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate SELL reservation ignored for ${params.orderId}.`, wallet, entriesAdded: [] };
  }

  const [baseAsset = 'BTC'] = (params.symbol || 'BTC/USDT').toUpperCase().split('/');
  const qty = roundDec(Math.max(0, params.quantity), 8);
  const current = wallet.holdings[baseAsset]
    ? normalizeSpotAssetBalance(baseAsset, wallet.holdings[baseAsset], nowIso)
    : normalizeSpotAssetBalance(baseAsset, null, nowIso);
  const freeBefore = current.freeQuantity ?? current.available;

  if (qty <= ZERO_TOLERANCE || qty > freeBefore + ZERO_TOLERANCE) {
    return {
      ok: false,
      rejected: true,
      reason: `Rejected ${baseAsset} SELL reservation: requested ${qty} exceeds free balance ${freeBefore} ${baseAsset}.`,
      wallet,
      entriesAdded: [],
    };
  }

  const nextFree = Math.max(0, subDec(freeBefore, qty, 8));
  const nextLocked = addDec(current.lockedQuantity ?? current.reserved, qty, 8);
  const nextTotal = addDec(nextFree, nextLocked, 8);

  const entry: WalletLedgerEntry = {
    txId: createTxId('tx_sres'),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: 'SELL_RESERVE',
    asset: baseAsset,
    symbol: params.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: 0,
    availableCashDelta: 0,
    reservedCashDelta: 0,
    assetDelta: 0,
    freeAssetDelta: -qty,
    lockedAssetDelta: qty,
    quantity: qty,
    balanceAfter: wallet.totalCash,
    availableAfter: wallet.availableUsdt,
    reservedAfter: wallet.reservedUsdt,
    note: `Reserved ${qty} ${baseAsset} for OPEN SELL order`,
  };

  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.holdings[baseAsset] = {
    ...current,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: nextTotal,
    updatedAt: nowIso,
    available: nextFree,
    reserved: nextLocked,
  };
  nextWallet = appendEntriesAndMarkKey(nextWallet, [entry], idKey, nowIso);

  return { ok: true, wallet: nextWallet, entriesAdded: [entry] };
}

export function cancelSellOrderReservation(
  wallet: WalletAccount,
  params: {
    orderId: string;
    botId?: string;
    symbol: string;
    quantity: number;
    idempotencyKey?: string;
    reason?: string;
    now?: Date;
  }
): WalletTxResult {
  const nowIso = (params.now || new Date()).toISOString();
  const idKey = params.idempotencyKey || `sell_cancel:${params.orderId}`;
  if (hasAppliedTransactionKey(wallet, idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate SELL cancel release ignored for ${params.orderId}.`, wallet, entriesAdded: [] };
  }

  const [baseAsset = 'BTC'] = (params.symbol || 'BTC/USDT').toUpperCase().split('/');
  const current = wallet.holdings[baseAsset]
    ? normalizeSpotAssetBalance(baseAsset, wallet.holdings[baseAsset], nowIso)
    : null;

  if (!current || (current.lockedQuantity ?? current.reserved) <= ZERO_TOLERANCE || params.quantity <= ZERO_TOLERANCE) {
    return { ok: true, wallet, entriesAdded: [] };
  }

  const lockedBefore = current.lockedQuantity ?? current.reserved;
  const releaseAmt = Math.min(lockedBefore, roundDec(params.quantity, 8));
  const nextLocked = Math.max(0, subDec(lockedBefore, releaseAmt, 8));
  const nextFree = addDec(current.freeQuantity ?? current.available, releaseAmt, 8);
  const nextTotal = addDec(nextFree, nextLocked, 8);

  const entry: WalletLedgerEntry = {
    txId: createTxId('tx_srel'),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: 'ORDER_CANCEL_RELEASE',
    asset: baseAsset,
    symbol: params.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: 0,
    availableCashDelta: 0,
    reservedCashDelta: 0,
    assetDelta: 0,
    freeAssetDelta: releaseAmt,
    lockedAssetDelta: -releaseAmt,
    quantity: releaseAmt,
    balanceAfter: wallet.totalCash,
    availableAfter: wallet.availableUsdt,
    reservedAfter: wallet.reservedUsdt,
    note: params.reason || `Released ${releaseAmt} ${baseAsset} reservation from canceled SELL ${params.symbol}`,
  };

  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.holdings[baseAsset] = {
    ...current,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: nextTotal,
    updatedAt: nowIso,
    available: nextFree,
    reserved: nextLocked,
  };
  nextWallet = appendEntriesAndMarkKey(nextWallet, [entry], idKey, nowIso);

  return { ok: true, wallet: nextWallet, entriesAdded: [entry] };
}

export function executeSpotSell(
  wallet: WalletAccount,
  params: {
    orderId: string;
    botId?: string;
    symbol: string;
    price: number;
    quantity: number;
    feeRate?: number;
    fromReserved?: boolean;
    fallbackEntryFee?: number;
    idempotencyKey?: string;
    now?: Date;
  }
): WalletTxResult {
  const nowIso = (params.now || new Date()).toISOString();
  const idKey = params.idempotencyKey || `sell_fill:${params.orderId}`;
  if (hasAppliedTransactionKey(wallet, idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate SELL transaction rejected for ${params.orderId}.`, wallet, entriesAdded: [] };
  }

  const feeRate = params.feeRate ?? SPOT_FEE_RATE;
  const spec = getPairPrecisionSpec(params.symbol, params.price);
  const safePrice = roundDec(params.price, 8);
  const safeQty = roundDec(params.quantity, 8);

  if (safePrice <= ZERO_TOLERANCE || safeQty <= ZERO_TOLERANCE) {
    return { ok: false, rejected: true, reason: 'SELL price and quantity must be positive.', wallet, entriesAdded: [] };
  }

  const proceeds = mulDec(safePrice, safeQty, 8);
  const exitFee = mulDec(proceeds, feeRate, 8);

  const sellRes = applySellToHoldingsRecord(
    wallet.holdings,
    spec.baseAsset,
    safeQty,
    safePrice,
    exitFee,
    Boolean(params.fromReserved),
    nowIso,
    params.fallbackEntryFee
  );

  if (!sellRes.ok) {
    return {
      ok: false,
      rejected: true,
      reason: sellRes.reason,
      wallet,
      entriesAdded: [],
    };
  }

  const prevHolding = wallet.holdings[spec.baseAsset];
  const nextHolding = sellRes.holdings[spec.baseAsset];
  const prevFree = prevHolding ? (prevHolding.freeQuantity ?? prevHolding.available) : 0;
  const prevLocked = prevHolding ? (prevHolding.lockedQuantity ?? prevHolding.reserved) : 0;
  const nextFree = nextHolding ? (nextHolding.freeQuantity ?? nextHolding.available) : 0;
  const nextLocked = nextHolding ? (nextHolding.lockedQuantity ?? nextHolding.reserved) : 0;

  const cashAfterProceeds = addDec(wallet.totalCash, proceeds, 8);
  const availAfterProceeds = addDec(wallet.availableUsdt, proceeds, 8);

  const nextAvailable = Math.max(0, subDec(availAfterProceeds, exitFee, 8));
  const nextTotalCash = addDec(nextAvailable, wallet.reservedUsdt, 8);

  const proceedsEntry: WalletLedgerEntry = {
    txId: createTxId('tx_sell'),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: 'SELL_PROCEEDS',
    asset: spec.baseAsset,
    symbol: spec.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: proceeds,
    availableCashDelta: proceeds,
    reservedCashDelta: 0,
    assetDelta: -safeQty,
    freeAssetDelta: subDec(nextFree, prevFree, 8),
    lockedAssetDelta: subDec(nextLocked, prevLocked, 8),
    price: safePrice,
    quantity: safeQty,
    principal: proceeds,
    balanceAfter: cashAfterProceeds,
    availableAfter: availAfterProceeds,
    reservedAfter: wallet.reservedUsdt,
    note: `Spot SELL ${safeQty} ${spec.baseAsset} @ $${safePrice} (Proceeds +$${formatCurrency(proceeds)} USDT)`,
  };

  const feeEntry: WalletLedgerEntry = {
    txId: createTxId('tx_sfee'),
    idempotencyKey: `${idKey}:fee`,
    timestamp: nowIso,
    mode: wallet.mode,
    type: 'SELL_FEE',
    asset: 'USDT',
    symbol: spec.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: -exitFee,
    availableCashDelta: -exitFee,
    reservedCashDelta: 0,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    price: safePrice,
    quantity: safeQty,
    fee: exitFee,
    balanceAfter: nextTotalCash,
    availableAfter: nextAvailable,
    reservedAfter: wallet.reservedUsdt,
    note: `Spot SELL exit fee (${(feeRate * 100).toFixed(2)}%): -$${exitFee.toFixed(4)} USDT`,
  };

  // Realized PnL audit record has cashDelta = 0 so it is NEVER double-counted in wallet cash
  const pnlEntry: WalletLedgerEntry = {
    txId: createTxId('tx_pnl'),
    idempotencyKey: `${idKey}:pnl`,
    timestamp: nowIso,
    mode: wallet.mode,
    type: 'REALIZED_PNL',
    asset: 'USDT',
    symbol: spec.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: 0,
    availableCashDelta: 0,
    reservedCashDelta: 0,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    price: safePrice,
    quantity: safeQty,
    grossPnl: sellRes.grossRealizedPnl,
    allocatedEntryFee: sellRes.allocatedEntryFee,
    fee: exitFee,
    realizedPnl: sellRes.netRealizedPnl,
    balanceAfter: nextTotalCash,
    availableAfter: nextAvailable,
    reservedAfter: wallet.reservedUsdt,
    note: `Net Realized PnL (${sellRes.netRealizedPnl >= 0 ? '+' : '-'}$${Math.abs(sellRes.netRealizedPnl).toFixed(4)} USDT) [Gross ${sellRes.grossRealizedPnl.toFixed(4)} - EntryFee ${sellRes.allocatedEntryFee.toFixed(4)} - ExitFee ${exitFee.toFixed(4)}]`,
  };

  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.availableUsdt = nextAvailable;
  nextWallet.totalCash = nextTotalCash;
  nextWallet.realizedPnl = addDec(nextWallet.realizedPnl, sellRes.netRealizedPnl, 8);
  nextWallet.totalFeesPaid = addDec(nextWallet.totalFeesPaid, exitFee, 8);
  nextWallet.holdings = sellRes.holdings;
  nextWallet = appendEntriesAndMarkKey(nextWallet, [proceedsEntry, feeEntry, pnlEntry], idKey, nowIso);

  return {
    ok: true,
    wallet: nextWallet,
    entriesAdded: [proceedsEntry, feeEntry, pnlEntry],
    principal: proceeds,
    fee: exitFee,
    grossRealizedPnl: sellRes.grossRealizedPnl,
    allocatedEntryFee: sellRes.allocatedEntryFee,
    realizedPnl: sellRes.netRealizedPnl,
  };
}

// =============================================================================
// 7. UNREALIZED PNL & TOTAL EQUITY MODEL (SINGLE COUNTING)
// =============================================================================

export interface AssetValuation {
  asset: string;
  symbol: string;
  freeQuantity: number;
  lockedQuantity: number;
  totalQuantity: number;
  averageCostBasis: number;
  currentPrice: number;
  costValue: number;
  marketValue: number;
  unrealizedPnl: number;
}

export interface WalletEquitySummary {
  mode: Mode;
  availableUsdt: number;
  reservedUsdt: number;
  totalCash: number;
  spotMarketValue: number;
  totalCostBasis: number;
  unrealizedPnl: number;
  realizedPnl: number;
  totalFeesPaid: number;
  totalEquity: number;
  assetValuations: AssetValuation[];
}

export function calculateAssetUnrealizedPnl(
  holding: SpotAssetBalance,
  currentMarketPrice: number
): number {
  const remainingQty = holding.totalQuantity ?? addDec(holding.available, holding.reserved, 8);
  const avgCost = holding.averageCostBasis ?? holding.averageCost ?? 0;
  if (remainingQty <= ZERO_TOLERANCE || currentMarketPrice <= 0 || avgCost <= 0) return 0;
  return mulDec(subDec(currentMarketPrice, avgCost, 8), remainingQty, 8);
}

export function calculateWalletEquitySummary(
  wallet: WalletAccount,
  tickers: Pick<CryptoTicker, 'symbol' | 'baseAsset' | 'price'>[]
): WalletEquitySummary {
  const availableUsdt = roundDec(Math.max(0, wallet.availableUsdt), 8);
  const reservedUsdt = roundDec(Math.max(0, wallet.reservedUsdt), 8);
  const totalCash = addDec(availableUsdt, reservedUsdt, 8);

  const priceByAsset = new Map<string, { price: number; symbol: string }>();
  for (const t of tickers) {
    const asset = (t.baseAsset || t.symbol.split('/')[0] || '').toUpperCase();
    if (asset && t.price > 0 && !priceByAsset.has(asset)) {
      priceByAsset.set(asset, { price: t.price, symbol: t.symbol });
    }
  }

  const assetValuations: AssetValuation[] = [];
  let spotMarketValue = 0;
  let totalCostBasis = 0;
  let unrealizedPnl = 0;

  for (const [key, raw] of Object.entries(wallet.holdings || {})) {
    if (!raw) continue;
    const h = normalizeSpotAssetBalance(key, raw);
    const totalQty = h.totalQuantity ?? 0;
    if (totalQty <= ZERO_TOLERANCE) continue;

    const avgCost = h.averageCostBasis ?? 0;
    const marketInfo = priceByAsset.get(h.asset || key.toUpperCase());
    const markPrice = marketInfo?.price ?? avgCost;
    const mktVal = mulDec(markPrice, totalQty, 8);
    const costVal = mulDec(avgCost, totalQty, 8);
    const uPnl = avgCost > 0 ? mulDec(subDec(markPrice, avgCost, 8), totalQty, 8) : 0;

    spotMarketValue = addDec(spotMarketValue, mktVal, 8);
    totalCostBasis = addDec(totalCostBasis, costVal, 8);
    unrealizedPnl = addDec(unrealizedPnl, uPnl, 8);

    assetValuations.push({
      asset: h.asset || key.toUpperCase(),
      symbol: marketInfo?.symbol || `${h.asset || key.toUpperCase()}/USDT`,
      freeQuantity: h.freeQuantity ?? h.available,
      lockedQuantity: h.lockedQuantity ?? h.reserved,
      totalQuantity: totalQty,
      averageCostBasis: avgCost,
      currentPrice: markPrice,
      costValue: costVal,
      marketValue: mktVal,
      unrealizedPnl: uPnl,
    });
  }

  // Total Equity = Available USDT + Reserved USDT + Market Value of All Spot Holdings
  // Strictly single-counted: Realized PnL and Fees are already reflected inside totalCash.
  const totalEquity = addDec(totalCash, spotMarketValue, 8);

  return {
    mode: wallet.mode,
    availableUsdt,
    reservedUsdt,
    totalCash,
    spotMarketValue,
    totalCostBasis,
    unrealizedPnl,
    realizedPnl: roundDec(wallet.realizedPnl, 8),
    totalFeesPaid: roundDec(wallet.totalFeesPaid, 8),
    totalEquity,
    assetValuations,
  };
}

// =============================================================================
// 8. FULL LEDGER RECONCILIATION ENGINE
// =============================================================================

export interface WalletDiscrepancy {
  code:
    | 'CASH_LEDGER_MISMATCH'
    | 'AVAILABLE_PLUS_RESERVED_MISMATCH'
    | 'RESERVATION_SUM_MISMATCH'
    | 'HOLDING_QUANTITY_MISMATCH'
    | 'NEGATIVE_BALANCE'
    | 'EQUITY_MISMATCH'
    | 'REALIZED_PNL_MISMATCH'
    | 'PRE_LEDGER_HISTORICAL_DELTA'
    | 'BOT_ALLOCATION_EXCEEDED';
  category: 'WALLET' | 'RESERVATIONS' | 'HOLDINGS' | 'EQUITY' | 'PNL' | 'BOT_ALLOCATIONS';
  severity: 'INFO' | 'ERROR';
  message: string;
  expected: number;
  actual: number;
  diff: number;
  relatedTransactionIds: string[];
  relatedOrderIds: string[];
  relatedBotIds: string[];
}

export interface WalletReconciliationReport {
  status: 'RECONCILED' | 'DISCREPANCY_DETECTED';
  isBalanced: boolean;
  mode: Mode;
  initialDeposit: number;
  preLedgerBaselineCash: number;
  netCashMovements: number;
  expectedCashFromLedger: number;
  actualTotalCash: number;
  availableUsdt: number;
  reservedUsdt: number;
  spotMarketValue: number;
  expectedTotalEquity: number;
  actualTotalEquity: number;
  ledgerRealizedPnl: number;
  unrealizedPnl: number;
  discrepancies: WalletDiscrepancy[];
  checkedAt: string;
}

export function reconcileWalletAccount(params: {
  wallet: WalletAccount;
  tickers: Pick<CryptoTicker, 'symbol' | 'baseAsset' | 'price'>[];
  bots?: BotModel[];
  orders?: Order[];
  now?: Date;
}): WalletReconciliationReport {
  const { wallet, tickers, bots = [], orders = [] } = params;
  const checkedAt = (params.now || new Date()).toISOString();
  const discrepancies: WalletDiscrepancy[] = [];

  // 1. Reconstruct cash from initial deposit (or pre-ledger baseline) + net ledger cash movements
  let initialDepositFromLedger = 0;
  let netCashMovements = 0;
  let ledgerRealizedPnl = 0;
  const ledgerTxByOrder = new Map<string, string[]>();

  const hasInitialTx = wallet.ledger.some((e) => e.type === 'INITIAL_DEPOSIT');

  for (const tx of wallet.ledger) {
    if (tx.type === 'INITIAL_DEPOSIT') {
      initialDepositFromLedger = addDec(initialDepositFromLedger, tx.cashDelta, 8);
    } else {
      netCashMovements = addDec(netCashMovements, tx.cashDelta, 8);
    }
    if (tx.type === 'REALIZED_PNL' && typeof tx.realizedPnl === 'number') {
      ledgerRealizedPnl = addDec(ledgerRealizedPnl, tx.realizedPnl, 8);
    }
    if (tx.orderId) {
      const list = ledgerTxByOrder.get(tx.orderId) || [];
      list.push(tx.txId);
      ledgerTxByOrder.set(tx.orderId, list);
    }
  }

  const startingBaseline = hasInitialTx ? initialDepositFromLedger : wallet.preLedgerBaselineCash;
  const expectedCashFromLedger = addDec(startingBaseline, netCashMovements, 8);
  const actualTotalCash = roundDec(wallet.totalCash, 8);
  const availPlusReserved = addDec(wallet.availableUsdt, wallet.reservedUsdt, 8);

  if (wallet.availableUsdt < -ZERO_TOLERANCE || wallet.reservedUsdt < -ZERO_TOLERANCE) {
    discrepancies.push({
      code: 'NEGATIVE_BALANCE',
      category: 'WALLET',
      severity: 'ERROR',
      message: 'Negative wallet balance detected.',
      expected: 0,
      actual: Math.min(wallet.availableUsdt, wallet.reservedUsdt),
      diff: Math.min(wallet.availableUsdt, wallet.reservedUsdt),
      relatedTransactionIds: wallet.ledger.slice(-5).map((l) => l.txId),
      relatedOrderIds: [],
      relatedBotIds: [],
    });
  }

  if (Math.abs(subDec(expectedCashFromLedger, actualTotalCash, 8)) > 1e-6) {
    discrepancies.push({
      code: 'CASH_LEDGER_MISMATCH',
      category: 'WALLET',
      severity: 'ERROR',
      message: `Expected cash from ledger (${expectedCashFromLedger}) does not equal current wallet cash (${actualTotalCash}).`,
      expected: expectedCashFromLedger,
      actual: actualTotalCash,
      diff: subDec(actualTotalCash, expectedCashFromLedger, 8),
      relatedTransactionIds: wallet.ledger.map((l) => l.txId),
      relatedOrderIds: [],
      relatedBotIds: [],
    });
  }

  if (Math.abs(subDec(availPlusReserved, actualTotalCash, 8)) > 1e-6) {
    discrepancies.push({
      code: 'AVAILABLE_PLUS_RESERVED_MISMATCH',
      category: 'WALLET',
      severity: 'ERROR',
      message: `Available (${wallet.availableUsdt}) + Reserved (${wallet.reservedUsdt}) != Total Cash (${actualTotalCash}).`,
      expected: availPlusReserved,
      actual: actualTotalCash,
      diff: subDec(actualTotalCash, availPlusReserved, 8),
      relatedTransactionIds: [],
      relatedOrderIds: [],
      relatedBotIds: [],
    });
  }

  // Informational reporting if a pre-Phase-2 localStorage balance didn't match initialPaperBalance before ledger creation
  if (!hasInitialTx && Math.abs(subDec(wallet.preLedgerBaselineCash, wallet.initialDeposit, 8)) > 0.01) {
    discrepancies.push({
      code: 'PRE_LEDGER_HISTORICAL_DELTA',
      category: 'WALLET',
      severity: 'INFO',
      message: `Pre-Phase-2 wallet cash ($${formatCurrency(wallet.preLedgerBaselineCash)}) differs from initialPaperBalance ($${formatCurrency(wallet.initialDeposit)}); original data preserved without fabricating transactions.`,
      expected: wallet.initialDeposit,
      actual: wallet.preLedgerBaselineCash,
      diff: subDec(wallet.preLedgerBaselineCash, wallet.initialDeposit, 8),
      relatedTransactionIds: [],
      relatedOrderIds: orders.map((o) => o.id),
      relatedBotIds: bots.map((b) => b.id),
    });
  }

  // 2. Check active cash reservations match reservedUsdt
  let reservationSum = 0;
  const reservationOrderIds: string[] = [];
  for (const res of Object.values(wallet.cashReservations || {})) {
    reservationSum = addDec(reservationSum, res.amount, 8);
    reservationOrderIds.push(res.orderId);
  }
  if (Math.abs(subDec(reservationSum, wallet.reservedUsdt, 8)) > 1e-6) {
    discrepancies.push({
      code: 'RESERVATION_SUM_MISMATCH',
      category: 'RESERVATIONS',
      severity: 'ERROR',
      message: `Sum of active cash reservations (${reservationSum}) differs from reservedUsdt (${wallet.reservedUsdt}).`,
      expected: reservationSum,
      actual: wallet.reservedUsdt,
      diff: subDec(wallet.reservedUsdt, reservationSum, 8),
      relatedTransactionIds: reservationOrderIds.flatMap((id) => ledgerTxByOrder.get(id) || []),
      relatedOrderIds: reservationOrderIds,
      relatedBotIds: [],
    });
  }

  // 3. Check holdings integrity (free + locked === total, non-negative)
  for (const [asset, raw] of Object.entries(wallet.holdings || {})) {
    if (!raw) continue;
    const freeQ = raw.freeQuantity ?? raw.available ?? 0;
    const lockedQ = raw.lockedQuantity ?? raw.reserved ?? 0;
    const totalQ = raw.totalQuantity ?? addDec(freeQ, lockedQ, 8);
    if (freeQ < -ZERO_TOLERANCE || lockedQ < -ZERO_TOLERANCE || Math.abs(subDec(addDec(freeQ, lockedQ, 8), totalQ, 8)) > 1e-7) {
      discrepancies.push({
        code: 'HOLDING_QUANTITY_MISMATCH',
        category: 'HOLDINGS',
        severity: 'ERROR',
        message: `Asset ${asset} holding mismatch: free(${freeQ}) + locked(${lockedQ}) != total(${totalQ}).`,
        expected: addDec(freeQ, lockedQ, 8),
        actual: totalQ,
        diff: subDec(totalQ, addDec(freeQ, lockedQ, 8), 8),
        relatedTransactionIds: wallet.ledger.filter((l) => l.asset === asset).map((l) => l.txId),
        relatedOrderIds: [],
        relatedBotIds: [],
      });
    }
  }

  // 4. Equity reconciliation
  const equity = calculateWalletEquitySummary(wallet, tickers);
  const expectedTotalEquity = addDec(addDec(equity.availableUsdt, equity.reservedUsdt, 8), equity.spotMarketValue, 8);
  if (Math.abs(subDec(expectedTotalEquity, equity.totalEquity, 8)) > 1e-6) {
    discrepancies.push({
      code: 'EQUITY_MISMATCH',
      category: 'EQUITY',
      severity: 'ERROR',
      message: `Total Equity (${equity.totalEquity}) differs from Available + Reserved + Spot Value (${expectedTotalEquity}).`,
      expected: expectedTotalEquity,
      actual: equity.totalEquity,
      diff: subDec(equity.totalEquity, expectedTotalEquity, 8),
      relatedTransactionIds: [],
      relatedOrderIds: [],
      relatedBotIds: [],
    });
  }

  // 5. Completed trades PnL reconciliation (for orders that have ledger entries)
  const modeOrdersWithLedgerPnl = orders.filter(
    (o) =>
      (o.mode || (o.isDemo ? 'PAPER' : 'LIVE')) === wallet.mode &&
      o.side === 'SELL' &&
      (o.status === 'FILLED' || o.status === 'PARTIALLY_FILLED') &&
      typeof o.pnl === 'number' &&
      ledgerTxByOrder.has(o.id)
  );
  if (modeOrdersWithLedgerPnl.length > 0) {
    let orderPnlSum = 0;
    for (const o of modeOrdersWithLedgerPnl) {
      orderPnlSum = addDec(orderPnlSum, o.pnl || 0, 8);
    }
    if (Math.abs(subDec(orderPnlSum, ledgerRealizedPnl, 8)) > 0.05) {
      discrepancies.push({
        code: 'REALIZED_PNL_MISMATCH',
        category: 'PNL',
        severity: 'ERROR',
        message: `Order realized PnL sum (${orderPnlSum}) diverges from ledger realized PnL (${ledgerRealizedPnl}).`,
        expected: ledgerRealizedPnl,
        actual: orderPnlSum,
        diff: subDec(orderPnlSum, ledgerRealizedPnl, 8),
        relatedTransactionIds: modeOrdersWithLedgerPnl.flatMap((o) => ledgerTxByOrder.get(o.id) || []),
        relatedOrderIds: modeOrdersWithLedgerPnl.map((o) => o.id),
        relatedBotIds: [],
      });
    }
  }

  // 6. Bot allocation check
  for (const bot of bots) {
    if ((bot.mode || 'PAPER') !== wallet.mode) continue;
    const allocated = bot.config?.investmentAmount ?? 0;
    const committed = getBotCommittedCapital(bot.id, wallet, bot);
    const hasLedgerBotTx = wallet.ledger.some((l) => l.botId === bot.id);
    if (hasLedgerBotTx && committed > allocated + 0.05) {
      discrepancies.push({
        code: 'BOT_ALLOCATION_EXCEEDED',
        category: 'BOT_ALLOCATIONS',
        severity: 'ERROR',
        message: `Bot "${bot.name}" committed capital ($${formatCurrency(committed)}) exceeds allocation ($${formatCurrency(allocated)}).`,
        expected: allocated,
        actual: committed,
        diff: subDec(committed, allocated, 8),
        relatedTransactionIds: wallet.ledger.filter((l) => l.botId === bot.id).map((l) => l.txId),
        relatedOrderIds: [],
        relatedBotIds: [bot.id],
      });
    }
  }

  const hasHardErrors = discrepancies.some((d) => d.severity === 'ERROR');

  return {
    status: hasHardErrors ? 'DISCREPANCY_DETECTED' : 'RECONCILED',
    isBalanced: !hasHardErrors,
    mode: wallet.mode,
    initialDeposit: wallet.initialDeposit,
    preLedgerBaselineCash: wallet.preLedgerBaselineCash,
    netCashMovements,
    expectedCashFromLedger,
    actualTotalCash,
    availableUsdt: equity.availableUsdt,
    reservedUsdt: equity.reservedUsdt,
    spotMarketValue: equity.spotMarketValue,
    expectedTotalEquity,
    actualTotalEquity: equity.totalEquity,
    ledgerRealizedPnl,
    unrealizedPnl: equity.unrealizedPnl,
    discrepancies,
    checkedAt,
  };
}

/**
 * Releases orphaned BUY cash reservations (belonging to deleted or inactive bots)
 * and unlocks excess Spot SELL locked quantities that are no longer backed by any active bot order.
 */
export function reconcileOrphanedWalletLocks(
  wallet: WalletAccount,
  activeBots: BotModel[] = [],
  options?: {
    deletedBotIds?: Set<string>;
    releaseAllUnbackedReservations?: boolean;
    now?: Date;
  }
): {
  wallet: WalletAccount;
  changed: boolean;
  releasedReserveUsdt: number;
  unlockedAssetsCount: number;
} {
  const now = options?.now || new Date();
  const nowIso = now.toISOString();
  const deletedBotIds = options?.deletedBotIds || new Set<string>();
  const releaseAllUnbacked = Boolean(options?.releaseAllUnbackedReservations);

  const modeBots = (Array.isArray(activeBots) ? activeBots : []).filter(
    (b) => b && b.strategy !== 'FUTURES_GRID' && (b.mode || 'PAPER') === wallet.mode
  );
  const modeBotIds = new Set(modeBots.map((b) => b.id));
  const activeBuyOrderIds = new Set<string>();
  const requiredSellLockedByAsset = new Map<string, number>();

  for (const bot of modeBots) {
    const baseAsset = (bot.openPosition?.baseAsset || bot.pair.split('/')[0] || '').toUpperCase();
    for (const ord of bot.activeGridOrders || []) {
      if (ord.status !== 'OPEN' && ord.status !== 'PARTIALLY_FILLED') continue;
      if (ord.side === 'BUY') {
        activeBuyOrderIds.add(ord.id);
      } else if (ord.side === 'SELL' && baseAsset) {
        const rem = Math.max(
          0,
          ord.remainingQuantity ?? subDec(ord.requestedQuantity ?? ord.amount, ord.filledQuantity ?? 0, 8)
        );
        if (rem > ZERO_TOLERANCE) {
          requiredSellLockedByAsset.set(
            baseAsset,
            addDec(requiredSellLockedByAsset.get(baseAsset) || 0, rem, 8)
          );
        }
      }
    }
  }

  let working = wallet;
  let changed = false;
  let releasedReserveUsdt = 0;

  for (const res of Object.values(working.cashReservations || {})) {
    const belongsToDeletedBot = Boolean(res.botId && deletedBotIds.has(res.botId));
    const botMissing = Boolean(res.botId && !modeBotIds.has(res.botId));
    const orderUnbacked = releaseAllUnbacked && !activeBuyOrderIds.has(res.orderId);
    if (!belongsToDeletedBot && !botMissing && !orderUnbacked) continue;

    const rel = cancelBuyOrderReservation(working, {
      orderId: res.orderId,
      idempotencyKey: `orphan_rel:${res.orderId}:${now.getTime()}`,
      reason: belongsToDeletedBot
        ? `Released cash reservation upon deleting bot`
        : `Released orphaned cash reservation (no active bot order)`,
      now,
    });
    if (rel.ok && rel.entriesAdded.length > 0) {
      working = rel.wallet;
      releasedReserveUsdt = addDec(releasedReserveUsdt, res.amount, 8);
      changed = true;
    }
  }

  let unlockedAssetsCount = 0;
  const nextHoldings = cloneWalletHoldings(working.holdings);
  let holdingsChanged = false;

  for (const [asset, raw] of Object.entries(nextHoldings)) {
    const norm = normalizeSpotAssetBalance(asset, raw, nowIso);
    const totalQty = norm.totalQuantity ?? 0;
    const lockedQty = norm.lockedQuantity ?? 0;
    const reqLocked = Math.min(totalQty, requiredSellLockedByAsset.get(asset.toUpperCase()) || 0);
    if (lockedQty > reqLocked + ZERO_TOLERANCE) {
      const nextFree = Math.max(0, subDec(totalQty, reqLocked, 8));
      nextHoldings[asset] = {
        ...norm,
        freeQuantity: nextFree,
        lockedQuantity: reqLocked,
        totalQuantity: totalQty,
        available: nextFree,
        reserved: reqLocked,
        updatedAt: nowIso,
      };
      holdingsChanged = true;
      unlockedAssetsCount += 1;
    }
  }

  if (holdingsChanged) {
    working = {
      ...working,
      holdings: nextHoldings,
      updatedAt: nowIso,
    };
    changed = true;
  }

  return {
    wallet: working,
    changed,
    releasedReserveUsdt: roundDec(releasedReserveUsdt, 2),
    unlockedAssetsCount,
  };
}

/**
 * Unlocks and sells Spot holdings (all or filtered target assets) back to available USDT
 * using live market prices and balanced Spot SELL accounting.
 */
export function liquidateSpotHoldingsToUsdt(
  wallet: WalletAccount,
  params: {
    tickers: CryptoTicker[];
    targetAssets?: string[];
    maxQuantityByAsset?: Record<string, number>;
    feeRate?: number;
    reasonPrefix?: string;
    now?: Date;
  }
): {
  wallet: WalletAccount;
  soldAssets: Array<{
    asset: string;
    symbol: string;
    quantity: number;
    price: number;
    proceedsUsdt: number;
    feeUsdt: number;
    realizedPnl: number;
  }>;
  totalProceedsUsdt: number;
  changed: boolean;
} {
  const now = params.now || new Date();
  const nowIso = now.toISOString();
  const targetSet =
    params.targetAssets && params.targetAssets.length > 0
      ? new Set(params.targetAssets.map((a) => a.toUpperCase()))
      : null;

  let working = cloneWalletAccount(wallet);
  const soldAssets: Array<{
    asset: string;
    symbol: string;
    quantity: number;
    price: number;
    proceedsUsdt: number;
    feeUsdt: number;
    realizedPnl: number;
  }> = [];
  let totalProceedsUsdt = 0;

  const entries = Object.entries(working.holdings || {});
  for (const [assetKey, rawHolding] of entries) {
    const asset = assetKey.toUpperCase();
    if (targetSet && !targetSet.has(asset)) continue;
    const norm = normalizeSpotAssetBalance(asset, rawHolding, nowIso);
    const totalQty = norm.totalQuantity ?? 0;
    if (totalQty <= ZERO_TOLERANCE) continue;

    const cap = params.maxQuantityByAsset?.[asset];
    const sellQty = cap !== undefined ? Math.min(totalQty, Math.max(0, cap)) : totalQty;
    if (sellQty <= ZERO_TOLERANCE) continue;

    const symbol = `${asset}/USDT`;
    const ticker = (params.tickers || []).find(
      (t) => t.symbol === symbol || t.baseAsset?.toUpperCase() === asset
    );
    const sellPrice = roundDec(
      ticker?.price && ticker.price > 0
        ? ticker.price
        : (norm.averageCostBasis ?? norm.averageCost ?? 0),
      8
    );
    if (sellPrice <= ZERO_TOLERANCE) continue;

    // Ensure the quantity to sell is unlocked into freeQuantity before executing Spot market SELL
    if ((norm.freeQuantity ?? 0) + ZERO_TOLERANCE < sellQty) {
      const nextFree = Math.min(totalQty, Math.max(norm.freeQuantity ?? 0, sellQty));
      const nextLocked = Math.max(0, subDec(totalQty, nextFree, 8));
      working.holdings[assetKey] = {
        ...norm,
        freeQuantity: nextFree,
        lockedQuantity: nextLocked,
        totalQuantity: totalQty,
        available: nextFree,
        reserved: nextLocked,
        updatedAt: nowIso,
      };
    }

    const orderId = `ord_liq_${asset}_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`;
    const sellRes = executeSpotSell(working, {
      orderId,
      symbol,
      price: sellPrice,
      quantity: sellQty,
      feeRate: params.feeRate ?? SPOT_FEE_RATE,
      fromReserved: false,
      idempotencyKey: `liq_sell:${orderId}`,
      now,
    });
    if (sellRes.ok) {
      working = sellRes.wallet;
      const proceedsEntry = sellRes.entriesAdded.find((e) => e.type === 'SELL_PROCEEDS');
      const feeEntry = sellRes.entriesAdded.find((e) => e.type === 'SELL_FEE');
      const pnlEntry = sellRes.entriesAdded.find((e) => e.type === 'REALIZED_PNL');
      const proceeds = proceedsEntry?.principal ?? mulDec(sellPrice, sellQty, 8);
      const fee = feeEntry?.fee ?? 0;
      const netCash = subDec(proceeds, fee, 8);
      totalProceedsUsdt = addDec(totalProceedsUsdt, netCash, 8);
      soldAssets.push({
        asset,
        symbol,
        quantity: sellQty,
        price: sellPrice,
        proceedsUsdt: roundDec(netCash, 2),
        feeUsdt: roundDec(fee, 6),
        realizedPnl: roundDec(pnlEntry?.realizedPnl ?? 0, 2),
      });
    }
  }

  return {
    wallet: working,
    soldAssets,
    totalProceedsUsdt: roundDec(totalProceedsUsdt, 2),
    changed: soldAssets.length > 0,
  };
}
