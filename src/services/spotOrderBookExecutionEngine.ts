import {
  BotModel,
  Mode,
  Order,
  OrderBookFillLevel,
  OrderBookLevel,
  OrderBookSnapshot,
  OrderSide,
  OrderStatus,
  OrderType,
  TradeOutcome,
  WalletAccount,
} from '../types/trading';
import {
  DEFAULT_ORDER_BOOK_MAX_AGE_MS,
  calculateOrderBookSpread,
  validateOrderBookSnapshot,
} from './realMarketFeedService';
import {
  SPOT_FEE_RATE,
  addDec,
  cancelBuyOrderReservation,
  cancelSellOrderReservation,
  cloneWalletAccount,
  divDec,
  executeSpotBuy,
  executeSpotSell,
  getPairPrecisionSpec,
  mulDec,
  roundDec,
  subDec,
} from './walletAccountingEngine';

const EPSILON = 1e-8;

export interface SpotOrderRequest {
  id: string;
  botId?: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  requestedQuantity: number;
  filledQuantity?: number;
  remainingQuantity?: number;
  requestedPrice?: number;
  averageFillPrice?: number;
  fee?: number;
  slippage?: number;
  slippagePercent?: number;
  slippageCostUsdt?: number;
  pnl?: number;
  status: OrderStatus;
  timestamp: string;
  expiresAt?: string;
  reason?: string;
  isDemo?: boolean;
  mode?: Mode;
  fillSequence?: number;
  fromReserved?: boolean;
  fallbackEntryFee?: number;
}

export interface BookMatchSimulationResult {
  matched: boolean;
  rejectReason?: string;
  unfilledReason?: string;
  requestedPrice: number;
  topOfBookPrice: number;
  filledQuantity: number;
  remainingQuantity: number;
  averageFillPrice: number;
  principal: number;
  fee: number;
  slippage: number;
  slippagePercent: number;
  slippageCostUsdt: number;
  spread: number;
  spreadPercent: number;
  fillLevels: OrderBookFillLevel[];
}

export interface SpotBookExecutionResult {
  ok: boolean;
  duplicate?: boolean;
  rejected?: boolean;
  expired?: boolean;
  unfilled?: boolean;
  partial?: boolean;
  reason: string;
  status: OrderStatus | 'REJECTED';
  order: Order;
  wallet: WalletAccount;
  filledThisStep: number;
  remainingQuantity: number;
  averageFillPrice: number;
  feeThisStep: number;
  realizedPnlThisStep?: number;
  slippage: number;
  slippagePercent: number;
  slippageCostUsdt: number;
  spread: number;
  spreadPercent: number;
  fillLevels: OrderBookFillLevel[];
}

function quantizeQty(qty: number, stepDecimals: number): number {
  if (!Number.isFinite(qty) || qty <= EPSILON) return 0;
  return roundDec(qty, Math.max(stepDecimals, 8));
}

function normalizeBookSymbol(symbol: string): string {
  return (symbol || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

/**
 * Pure simulation against genuine L2 order-book depth without mutating wallets.
 * Rejects invalid/stale books and never invents synthetic liquidity.
 */
export function simulateOrderBookMatch(params: {
  side: OrderSide;
  type: OrderType;
  symbol: string;
  quantityToFill: number;
  limitPrice?: number;
  orderBook: OrderBookSnapshot | null | undefined;
  feeRate?: number;
  nowMs?: number;
  maxAgeMs?: number;
}): BookMatchSimulationResult {
  const {
    side,
    type,
    symbol,
    quantityToFill,
    limitPrice,
    orderBook,
    feeRate = SPOT_FEE_RATE,
    nowMs = Date.now(),
    maxAgeMs = DEFAULT_ORDER_BOOK_MAX_AGE_MS,
  } = params;

  const bookCheck = validateOrderBookSnapshot(orderBook, nowMs, maxAgeMs);
  if (!bookCheck.valid || !orderBook) {
    return {
      matched: false,
      rejectReason: bookCheck.reason || 'Reliable Binance Spot order book unavailable.',
      requestedPrice: limitPrice ?? 0,
      topOfBookPrice: 0,
      filledQuantity: 0,
      remainingQuantity: Math.max(0, quantityToFill),
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: 0,
      spreadPercent: 0,
      fillLevels: [],
    };
  }

  if (normalizeBookSymbol(orderBook.symbol) !== normalizeBookSymbol(symbol)) {
    return {
      matched: false,
      rejectReason: `Order book symbol mismatch: expected ${symbol}, got ${orderBook.symbol}.`,
      requestedPrice: limitPrice ?? 0,
      topOfBookPrice: 0,
      filledQuantity: 0,
      remainingQuantity: Math.max(0, quantityToFill),
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: 0,
      spreadPercent: 0,
      fillLevels: [],
    };
  }

  if (!Number.isFinite(quantityToFill) || quantityToFill <= EPSILON) {
    return {
      matched: false,
      rejectReason: 'Order quantity must be strictly positive.',
      requestedPrice: limitPrice ?? 0,
      topOfBookPrice: side === 'BUY' ? orderBook.asks[0].price : orderBook.bids[0].price,
      filledQuantity: 0,
      remainingQuantity: 0,
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: bookCheck.spread || 0,
      spreadPercent: bookCheck.spreadPct || 0,
      fillLevels: [],
    };
  }

  const isLimit = type === 'LIMIT' || type === 'TAKE_PROFIT';
  if (isLimit && (!Number.isFinite(limitPrice) || (limitPrice ?? 0) <= 0)) {
    return {
      matched: false,
      rejectReason: `${type} order requires a strictly positive requested limit price.`,
      requestedPrice: 0,
      topOfBookPrice: side === 'BUY' ? orderBook.asks[0].price : orderBook.bids[0].price,
      filledQuantity: 0,
      remainingQuantity: quantityToFill,
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: bookCheck.spread || 0,
      spreadPercent: bookCheck.spreadPct || 0,
      fillLevels: [],
    };
  }

  const spreadInfo = calculateOrderBookSpread(orderBook.bids[0].price, orderBook.asks[0].price);
  const topOfBookPrice = side === 'BUY' ? orderBook.asks[0].price : orderBook.bids[0].price;
  const requestedPrice = isLimit ? limitPrice! : topOfBookPrice;

  // Limit price gate:
  // BUY Limit fills only when market ASK <= limitPrice
  // SELL Limit fills only when market BID >= limitPrice
  if (isLimit && side === 'BUY' && topOfBookPrice > limitPrice! + 1e-12) {
    return {
      matched: false,
      unfilledReason: `BUY Limit @ $${limitPrice} waiting: market best ASK is $${topOfBookPrice}.`,
      requestedPrice,
      topOfBookPrice,
      filledQuantity: 0,
      remainingQuantity: quantityToFill,
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: spreadInfo.spread,
      spreadPercent: spreadInfo.spreadPct,
      fillLevels: [],
    };
  }

  if (isLimit && side === 'SELL' && topOfBookPrice + 1e-12 < limitPrice!) {
    return {
      matched: false,
      unfilledReason: `SELL Limit @ $${limitPrice} waiting: market best BID is $${topOfBookPrice}.`,
      requestedPrice,
      topOfBookPrice,
      filledQuantity: 0,
      remainingQuantity: quantityToFill,
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: spreadInfo.spread,
      spreadPercent: spreadInfo.spreadPct,
      fillLevels: [],
    };
  }

  const levels: OrderBookLevel[] = side === 'BUY' ? orderBook.asks : orderBook.bids;
  let remainingToFill = roundDec(quantityToFill, 8);
  let filledQty = 0;
  let notionalSum = 0;
  const fillLevels: OrderBookFillLevel[] = [];

  for (const lvl of levels) {
    if (remainingToFill <= EPSILON) break;
    if (isLimit && side === 'BUY' && lvl.price > limitPrice! + 1e-12) break;
    if (isLimit && side === 'SELL' && lvl.price + 1e-12 < limitPrice!) break;

    const takeQty = Math.min(remainingToFill, roundDec(lvl.quantity, 8));
    if (takeQty <= EPSILON) continue;

    const lvlNotional = mulDec(lvl.price, takeQty, 8);
    fillLevels.push({ price: lvl.price, quantity: takeQty, notional: lvlNotional });
    filledQty = addDec(filledQty, takeQty, 8);
    notionalSum = addDec(notionalSum, lvlNotional, 8);
    remainingToFill = Math.max(0, subDec(remainingToFill, takeQty, 8));
  }

  if (filledQty <= EPSILON) {
    return {
      matched: false,
      rejectReason: `Insufficient order-book ${side === 'BUY' ? 'ASK' : 'BID'} liquidity for ${symbol}.`,
      requestedPrice,
      topOfBookPrice,
      filledQuantity: 0,
      remainingQuantity: roundDec(quantityToFill, 8),
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: spreadInfo.spread,
      spreadPercent: spreadInfo.spreadPct,
      fillLevels: [],
    };
  }

  const avgFillPrice = divDec(notionalSum, filledQty, 8);
  const fee = mulDec(notionalSum, feeRate, 8);
  // Adverse slippage per unit relative to top-of-book quote (positive = worse price vs top of book, negative = price improvement)
  const slippagePerUnit =
    side === 'BUY' ? subDec(avgFillPrice, topOfBookPrice, 8) : subDec(topOfBookPrice, avgFillPrice, 8);
  const slippagePercent =
    topOfBookPrice > EPSILON ? roundDec((slippagePerUnit / topOfBookPrice) * 100, 6) : 0;
  const slippageCostUsdt = mulDec(slippagePerUnit, filledQty, 8);

  return {
    matched: true,
    requestedPrice,
    topOfBookPrice,
    filledQuantity: filledQty,
    remainingQuantity: remainingToFill,
    averageFillPrice: avgFillPrice,
    principal: notionalSum,
    fee,
    slippage: slippagePerUnit,
    slippagePercent,
    slippageCostUsdt,
    spread: spreadInfo.spread,
    spreadPercent: spreadInfo.spreadPct,
    fillLevels,
  };
}

/**
 * Cancels an OPEN or PARTIALLY_FILLED order cleanly, releasing any remaining
 * BUY cash reservation or SELL asset lock while keeping settled fills intact.
 */
export function cancelSpotOrder(params: {
  order: SpotOrderRequest;
  wallet: WalletAccount;
  reason?: string;
  now?: Date;
}): { ok: boolean; order: Order; wallet: WalletAccount; reason?: string } {
  const nowDate = params.now || new Date();
  const nowIso = nowDate.toISOString();
  const ord = params.order;

  if (ord.status === 'FILLED' || ord.status === 'CANCELED' || ord.status === 'EXPIRED') {
    const unchangedOrder: Order = {
      id: ord.id,
      botId: ord.botId,
      symbol: ord.symbol,
      side: ord.side,
      type: ord.type,
      price: ord.averageFillPrice ?? ord.requestedPrice ?? 0,
      amount: ord.filledQuantity ?? ord.requestedQuantity,
      total: roundDec(mulDec(ord.averageFillPrice ?? ord.requestedPrice ?? 0, ord.filledQuantity ?? ord.requestedQuantity, 8), 2),
      fee: ord.fee ?? 0,
      status: ord.status,
      timestamp: ord.timestamp,
      isDemo: ord.isDemo ?? true,
      mode: ord.mode ?? params.wallet.mode,
      reason: ord.reason,
      requestedQuantity: ord.requestedQuantity,
      filledQuantity: ord.filledQuantity ?? 0,
      remainingQuantity: ord.remainingQuantity ?? 0,
      requestedPrice: ord.requestedPrice,
      averageFillPrice: ord.averageFillPrice,
      expiresAt: ord.expiresAt,
    };
    return {
      ok: false,
      order: unchangedOrder,
      wallet: cloneWalletAccount(params.wallet),
      reason: `Cannot cancel order ${ord.id} with status ${ord.status}.`,
    };
  }

  const remainingQty = Math.max(0, ord.remainingQuantity ?? subDec(ord.requestedQuantity, ord.filledQuantity ?? 0, 8));
  const cancelReason = params.reason || `Order ${ord.id} canceled`;
  let nextWallet = cloneWalletAccount(params.wallet);

  if (ord.side === 'BUY') {
    const rel = cancelBuyOrderReservation(nextWallet, {
      orderId: ord.id,
      reason: cancelReason,
      idempotencyKey: `buy_cancel:${ord.id}`,
      now: nowDate,
    });
    nextWallet = rel.wallet;
  } else if (ord.side === 'SELL' && remainingQty > EPSILON) {
    const rel = cancelSellOrderReservation(nextWallet, {
      orderId: ord.id,
      botId: ord.botId,
      symbol: ord.symbol,
      quantity: remainingQty,
      reason: cancelReason,
      idempotencyKey: `sell_cancel:${ord.id}`,
      now: nowDate,
    });
    nextWallet = rel.wallet;
  }

  const filledQty = ord.filledQuantity ?? 0;
  const displayPx = filledQty > EPSILON && (ord.averageFillPrice ?? 0) > 0 ? ord.averageFillPrice! : (ord.requestedPrice ?? 0);

  const canceledOrder: Order = {
    id: ord.id,
    botId: ord.botId,
    symbol: ord.symbol,
    side: ord.side,
    type: ord.type,
    price: displayPx,
    amount: filledQty > EPSILON ? filledQty : ord.requestedQuantity,
    total: roundDec(mulDec(displayPx, filledQty > EPSILON ? filledQty : ord.requestedQuantity, 8), 2),
    fee: ord.fee ?? 0,
    status: 'CANCELED',
    timestamp: nowIso,
    isDemo: ord.isDemo ?? true,
    mode: ord.mode ?? params.wallet.mode,
    outcome: 'CANCELED',
    pnl: ord.pnl,
    reason: cancelReason,
    requestedQuantity: ord.requestedQuantity,
    filledQuantity: filledQty,
    remainingQuantity: remainingQty,
    requestedPrice: ord.requestedPrice,
    averageFillPrice: ord.averageFillPrice,
    slippage: ord.slippage,
    slippagePercent: ord.slippagePercent,
    slippageCostUsdt: ord.slippageCostUsdt,
    expiresAt: ord.expiresAt,
  };

  return { ok: true, order: canceledOrder, wallet: nextWallet };
}

/**
 * Expires an OPEN or PARTIALLY_FILLED order whose TTL/expiresAt elapsed,
 * releasing any remaining BUY cash or SELL asset reservation cleanly.
 */
export function expireSpotOrder(params: {
  order: SpotOrderRequest;
  wallet: WalletAccount;
  reason?: string;
  now?: Date;
}): { ok: boolean; order: Order; wallet: WalletAccount } {
  const nowDate = params.now || new Date();
  const expireReason = params.reason || `Order ${params.order.id} expired (unfilled quantity released)`;
  const canceled = cancelSpotOrder({
    order: params.order,
    wallet: params.wallet,
    reason: expireReason,
    now: nowDate,
  });

  const expiredOrder: Order = {
    ...canceled.order,
    status: 'EXPIRED',
    outcome: 'CANCELED',
    reason: expireReason,
  };

  return { ok: canceled.ok, order: expiredOrder, wallet: canceled.wallet };
}

/**
 * Executes a Spot Paper BUY or SELL order against a live Binance Spot OrderBookSnapshot,
 * computing VWAP fill prices across multi-level liquidity, fees, slippage, partial fills,
 * limit matching, expiry, duplicate-fill prevention, and exact wallet accounting integration.
 */
export function executeSpotOrderAgainstBook(params: {
  order: SpotOrderRequest;
  orderBook: OrderBookSnapshot | null | undefined;
  wallet: WalletAccount;
  bot?: BotModel;
  feeRate?: number;
  now?: Date;
  maxAgeMs?: number;
}): SpotBookExecutionResult {
  const nowDate = params.now || new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const feeRate = params.feeRate ?? SPOT_FEE_RATE;
  const ord = params.order;
  const tradingMode = ord.mode ?? params.wallet.mode;
  const isPaper = ord.isDemo ?? tradingMode === 'PAPER';

  const priorFilled = Math.max(0, ord.filledQuantity ?? 0);
  const remainingBefore = Math.max(
    0,
    ord.remainingQuantity ?? subDec(ord.requestedQuantity, priorFilled, 8)
  );
  const spec = getPairPrecisionSpec(ord.symbol, ord.requestedPrice ?? params.orderBook?.bestAsk ?? 100);

  const buildOrderRecord = (overrides: Partial<Order>): Order => {
    const filledQty = overrides.filledQuantity ?? priorFilled;
    const avgPx = overrides.averageFillPrice ?? ord.averageFillPrice ?? ord.requestedPrice ?? 0;
    const qtyForTotal = filledQty > EPSILON ? filledQty : ord.requestedQuantity;
    return {
      id: ord.id,
      botId: ord.botId,
      symbol: ord.symbol,
      side: ord.side,
      type: ord.type,
      price: avgPx,
      amount: filledQty > EPSILON ? filledQty : ord.requestedQuantity,
      total: roundDec(mulDec(avgPx, qtyForTotal, 8), 2),
      fee: overrides.fee ?? ord.fee ?? 0,
      status: overrides.status ?? ord.status,
      timestamp: nowIso,
      isDemo: isPaper,
      mode: tradingMode,
      reason: overrides.reason ?? ord.reason,
      outcome: overrides.outcome,
      pnl: overrides.pnl,
      requestedQuantity: ord.requestedQuantity,
      filledQuantity: filledQty,
      remainingQuantity: overrides.remainingQuantity ?? remainingBefore,
      requestedPrice: overrides.requestedPrice ?? ord.requestedPrice,
      averageFillPrice: avgPx,
      slippage: overrides.slippage ?? ord.slippage ?? 0,
      slippagePercent: overrides.slippagePercent ?? ord.slippagePercent ?? 0,
      slippageCostUsdt: overrides.slippageCostUsdt ?? ord.slippageCostUsdt ?? 0,
      spreadAtExecution: overrides.spreadAtExecution,
      spreadPercentAtExecution: overrides.spreadPercentAtExecution,
      expiresAt: ord.expiresAt,
      fillLevels: overrides.fillLevels,
      executionSequence: overrides.executionSequence ?? ord.fillSequence,
    };
  };

  // 1. Prevent duplicate fills on completed/terminated orders
  if (ord.status === 'FILLED' || ord.status === 'CANCELED' || ord.status === 'EXPIRED' || remainingBefore <= EPSILON) {
    return {
      ok: false,
      duplicate: true,
      reason: `Duplicate fill prevented: order ${ord.id} already in status ${ord.status}.`,
      status: ord.status,
      order: buildOrderRecord({ status: ord.status }),
      wallet: cloneWalletAccount(params.wallet),
      filledThisStep: 0,
      remainingQuantity: remainingBefore,
      averageFillPrice: ord.averageFillPrice ?? 0,
      feeThisStep: 0,
      slippage: ord.slippage ?? 0,
      slippagePercent: ord.slippagePercent ?? 0,
      slippageCostUsdt: ord.slippageCostUsdt ?? 0,
      spread: 0,
      spreadPercent: 0,
      fillLevels: [],
    };
  }

  // 2. Check order expiry before attempting execution
  if (ord.expiresAt) {
    const expiryMs = Date.parse(ord.expiresAt);
    if (Number.isFinite(expiryMs) && nowMs >= expiryMs) {
      const expRes = expireSpotOrder({
        order: ord,
        wallet: params.wallet,
        reason: `Order ${ord.id} expired at ${ord.expiresAt}`,
        now: nowDate,
      });
      return {
        ok: false,
        expired: true,
        reason: expRes.order.reason || 'Order expired',
        status: 'EXPIRED',
        order: expRes.order,
        wallet: expRes.wallet,
        filledThisStep: 0,
        remainingQuantity: remainingBefore,
        averageFillPrice: ord.averageFillPrice ?? 0,
        feeThisStep: 0,
        slippage: 0,
        slippagePercent: 0,
        slippageCostUsdt: 0,
        spread: 0,
        spreadPercent: 0,
        fillLevels: [],
      };
    }
  }

  // 3. Reject execution on unavailable, invalid, or stale order book
  const sim = simulateOrderBookMatch({
    side: ord.side,
    type: ord.type,
    symbol: ord.symbol,
    quantityToFill: remainingBefore,
    limitPrice: ord.requestedPrice,
    orderBook: params.orderBook,
    feeRate,
    nowMs,
    maxAgeMs: params.maxAgeMs,
  });

  if (!sim.matched) {
    if (sim.unfilledReason) {
      const openStatus: OrderStatus = priorFilled > EPSILON ? 'PARTIALLY_FILLED' : 'OPEN';
      return {
        ok: true,
        unfilled: true,
        partial: priorFilled > EPSILON,
        reason: sim.unfilledReason,
        status: openStatus,
        order: buildOrderRecord({
          status: openStatus,
          requestedPrice: sim.requestedPrice,
          spreadAtExecution: sim.spread,
          spreadPercentAtExecution: sim.spreadPercent,
          reason: sim.unfilledReason,
          outcome: 'OPEN',
        }),
        wallet: cloneWalletAccount(params.wallet),
        filledThisStep: 0,
        remainingQuantity: remainingBefore,
        averageFillPrice: ord.averageFillPrice ?? 0,
        feeThisStep: 0,
        slippage: 0,
        slippagePercent: 0,
        slippageCostUsdt: 0,
        spread: sim.spread,
        spreadPercent: sim.spreadPercent,
        fillLevels: [],
      };
    }

    return {
      ok: false,
      rejected: true,
      reason: sim.rejectReason || 'Order execution rejected due to unavailable/invalid order book.',
      status: 'REJECTED',
      order: buildOrderRecord({
        status: priorFilled > EPSILON ? 'PARTIALLY_FILLED' : 'CANCELED',
        reason: sim.rejectReason,
        outcome: 'CANCELED',
      }),
      wallet: cloneWalletAccount(params.wallet),
      filledThisStep: 0,
      remainingQuantity: remainingBefore,
      averageFillPrice: ord.averageFillPrice ?? 0,
      feeThisStep: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: sim.spread,
      spreadPercent: sim.spreadPercent,
      fillLevels: [],
    };
  }

  // 4. Quantize filled qty to pair step precision & update remaining
  const stepQty = quantizeQty(sim.filledQuantity, spec.qtyDecimals);
  if (stepQty <= EPSILON) {
    return {
      ok: false,
      rejected: true,
      reason: `Matched quantity ${sim.filledQuantity} is below minimum step precision for ${ord.symbol}.`,
      status: 'REJECTED',
      order: buildOrderRecord({ status: 'CANCELED', outcome: 'CANCELED' }),
      wallet: cloneWalletAccount(params.wallet),
      filledThisStep: 0,
      remainingQuantity: remainingBefore,
      averageFillPrice: 0,
      feeThisStep: 0,
      slippage: sim.slippage,
      slippagePercent: sim.slippagePercent,
      slippageCostUsdt: 0,
      spread: sim.spread,
      spreadPercent: sim.spreadPercent,
      fillLevels: [],
    };
  }

  const nextRemainingQty = Math.max(0, subDec(remainingBefore, stepQty, 8));
  const cumulativeFilledQty = addDec(priorFilled, stepQty, 8);
  const nextStatus: OrderStatus = nextRemainingQty <= EPSILON ? 'FILLED' : 'PARTIALLY_FILLED';
  const fillSeq = (ord.fillSequence ?? 0) + 1;
  const idKey =
    fillSeq === 1 && nextRemainingQty <= EPSILON
      ? `${ord.side.toLowerCase()}_fill:${ord.id}`
      : `${ord.side.toLowerCase()}_fill:${ord.id}:${fillSeq}`;

  // Combine cumulative weighted average fill price if there were earlier partial fills
  const cumulativeAvgPrice =
    priorFilled > EPSILON && (ord.averageFillPrice ?? 0) > 0
      ? divDec(
          addDec(mulDec(ord.averageFillPrice!, priorFilled, 8), sim.principal, 8),
          cumulativeFilledQty,
          8
        )
      : sim.averageFillPrice;

  if (ord.side === 'BUY') {
    const reserveLimitPx = ord.requestedPrice ?? sim.topOfBookPrice;
    const remainingReservePrincipal =
      nextRemainingQty > EPSILON ? mulDec(reserveLimitPx, nextRemainingQty, 8) : 0;

    const buyTx = executeSpotBuy(params.wallet, {
      orderId: ord.id,
      botId: ord.botId,
      symbol: ord.symbol,
      price: sim.averageFillPrice,
      quantity: stepQty,
      feeRate,
      bot: params.bot,
      keepRemainingReservation: nextRemainingQty > EPSILON,
      remainingReservePrincipal,
      remainingQuantity: nextRemainingQty,
      idempotencyKey: idKey,
      now: nowDate,
    });

    if (!buyTx.ok) {
      return {
        ok: false,
        duplicate: buyTx.duplicate,
        rejected: !buyTx.duplicate,
        reason: buyTx.reason || 'Spot BUY accounting rejected.',
        status: buyTx.duplicate ? ord.status : 'REJECTED',
        order: buildOrderRecord({
          status: priorFilled > EPSILON ? 'PARTIALLY_FILLED' : 'CANCELED',
          outcome: 'CANCELED',
          reason: buyTx.reason,
        }),
        wallet: buyTx.wallet,
        filledThisStep: 0,
        remainingQuantity: remainingBefore,
        averageFillPrice: ord.averageFillPrice ?? 0,
        feeThisStep: 0,
        slippage: sim.slippage,
        slippagePercent: sim.slippagePercent,
        slippageCostUsdt: sim.slippageCostUsdt,
        spread: sim.spread,
        spreadPercent: sim.spreadPercent,
        fillLevels: [],
      };
    }

    const totalFee = addDec(ord.fee ?? 0, buyTx.fee ?? sim.fee, 8);
    const totalSlippageCost = addDec(ord.slippageCostUsdt ?? 0, sim.slippageCostUsdt, 8);
    const execReason =
      ord.reason ||
      `${ord.type} BUY ${nextStatus === 'PARTIALLY_FILLED' ? 'partial fill' : 'filled'} (${stepQty}/${ord.requestedQuantity} @ VWAP $${sim.averageFillPrice.toFixed(2)}, Slippage ${sim.slippagePercent.toFixed(3)}%)`;

    const updatedOrder = buildOrderRecord({
      status: nextStatus,
      outcome: 'ENTRY',
      requestedPrice: sim.requestedPrice,
      filledQuantity: cumulativeFilledQty,
      remainingQuantity: nextRemainingQty,
      averageFillPrice: cumulativeAvgPrice,
      fee: totalFee,
      slippage: sim.slippage,
      slippagePercent: sim.slippagePercent,
      slippageCostUsdt: totalSlippageCost,
      spreadAtExecution: sim.spread,
      spreadPercentAtExecution: sim.spreadPercent,
      fillLevels: sim.fillLevels,
      executionSequence: fillSeq,
      reason: execReason,
    });

    return {
      ok: true,
      partial: nextStatus === 'PARTIALLY_FILLED',
      reason: execReason,
      status: nextStatus,
      order: updatedOrder,
      wallet: buyTx.wallet,
      filledThisStep: stepQty,
      remainingQuantity: nextRemainingQty,
      averageFillPrice: sim.averageFillPrice,
      feeThisStep: buyTx.fee ?? sim.fee,
      slippage: sim.slippage,
      slippagePercent: sim.slippagePercent,
      slippageCostUsdt: sim.slippageCostUsdt,
      spread: sim.spread,
      spreadPercent: sim.spreadPercent,
      fillLevels: sim.fillLevels,
    };
  }

  // SELL side
  const sellTx = executeSpotSell(params.wallet, {
    orderId: ord.id,
    botId: ord.botId,
    symbol: ord.symbol,
    price: sim.averageFillPrice,
    quantity: stepQty,
    feeRate,
    fromReserved: Boolean(ord.fromReserved),
    fallbackEntryFee: ord.fallbackEntryFee,
    idempotencyKey: idKey,
    now: nowDate,
  });

  if (!sellTx.ok) {
    return {
      ok: false,
      duplicate: sellTx.duplicate,
      rejected: !sellTx.duplicate,
      reason: sellTx.reason || 'Spot SELL accounting rejected.',
      status: sellTx.duplicate ? ord.status : 'REJECTED',
      order: buildOrderRecord({
        status: priorFilled > EPSILON ? 'PARTIALLY_FILLED' : 'CANCELED',
        outcome: 'CANCELED',
        reason: sellTx.reason,
      }),
      wallet: sellTx.wallet,
      filledThisStep: 0,
      remainingQuantity: remainingBefore,
      averageFillPrice: ord.averageFillPrice ?? 0,
      feeThisStep: 0,
      slippage: sim.slippage,
      slippagePercent: sim.slippagePercent,
      slippageCostUsdt: sim.slippageCostUsdt,
      spread: sim.spread,
      spreadPercent: sim.spreadPercent,
      fillLevels: [],
    };
  }

  const realizedStepPnl = roundDec(sellTx.realizedPnl ?? 0, 8);
  const cumulativePnl = addDec(ord.pnl ?? 0, realizedStepPnl, 8);
  const totalFee = addDec(ord.fee ?? 0, sellTx.fee ?? sim.fee, 8);
  const totalSlippageCost = addDec(ord.slippageCostUsdt ?? 0, sim.slippageCostUsdt, 8);
  const outcome: TradeOutcome = cumulativePnl > 0 ? 'WIN' : 'LOSS';
  const execReason =
    ord.reason ||
    `${ord.type} SELL ${nextStatus === 'PARTIALLY_FILLED' ? 'partial fill' : 'filled'} (${stepQty}/${ord.requestedQuantity} @ VWAP $${sim.averageFillPrice.toFixed(2)}, Net PnL ${cumulativePnl >= 0 ? '+' : '-'}$${Math.abs(cumulativePnl).toFixed(2)})`;

  const updatedOrder = buildOrderRecord({
    status: nextStatus,
    outcome,
    pnl: cumulativePnl,
    requestedPrice: sim.requestedPrice,
    filledQuantity: cumulativeFilledQty,
    remainingQuantity: nextRemainingQty,
    averageFillPrice: cumulativeAvgPrice,
    fee: totalFee,
    slippage: sim.slippage,
    slippagePercent: sim.slippagePercent,
    slippageCostUsdt: totalSlippageCost,
    spreadAtExecution: sim.spread,
    spreadPercentAtExecution: sim.spreadPercent,
    fillLevels: sim.fillLevels,
    executionSequence: fillSeq,
    reason: execReason,
  });

  return {
    ok: true,
    partial: nextStatus === 'PARTIALLY_FILLED',
    reason: execReason,
    status: nextStatus,
    order: updatedOrder,
    wallet: sellTx.wallet,
    filledThisStep: stepQty,
    remainingQuantity: nextRemainingQty,
    averageFillPrice: sim.averageFillPrice,
    feeThisStep: sellTx.fee ?? sim.fee,
    realizedPnlThisStep: realizedStepPnl,
    slippage: sim.slippage,
    slippagePercent: sim.slippagePercent,
    slippageCostUsdt: sim.slippageCostUsdt,
    spread: sim.spread,
    spreadPercent: sim.spreadPercent,
    fillLevels: sim.fillLevels,
  };
}
