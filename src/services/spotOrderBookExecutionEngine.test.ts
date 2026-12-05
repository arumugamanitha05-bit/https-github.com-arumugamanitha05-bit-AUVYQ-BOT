import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BotModel,
  CryptoTicker,
  OrderBookSnapshot,
} from '../types/trading';
import {
  calculateOrderBookSpread,
  fetchBinanceBookTicker,
  fetchLiveSpotOrderBookResult,
  fetchSupportedBinanceSpotPairs,
  parseBinanceBookTickerResponse,
  parseBinanceDepthResponse,
  validateOrderBookSnapshot,
} from './realMarketFeedService';
import {
  bootstrapWalletAccount,
  executeSpotBuy,
  reconcileWalletAccount,
  reserveBuyOrderCash,
  reserveSellOrderAsset,
  roundDec,
} from './walletAccountingEngine';
import {
  cancelSpotOrder,
  executeSpotOrderAgainstBook,
  simulateOrderBookMatch,
  SpotOrderRequest,
} from './spotOrderBookExecutionEngine';
import { evaluateBotMarketTick } from './botExecutionEngine';

const NOW_MS = Date.UTC(2026, 10, 18, 12, 0, 0);
const NOW_DATE = new Date(NOW_MS);

function makeLiveSpotOrderBook(overrides: Partial<OrderBookSnapshot> = {}): OrderBookSnapshot {
  const bids = overrides.bids ?? [
    { price: 50000, quantity: 0.5, totalUsdt: 25000 },
    { price: 49990, quantity: 1.0, totalUsdt: 49990 },
    { price: 49950, quantity: 2.0, totalUsdt: 99900 },
  ];
  const asks = overrides.asks ?? [
    { price: 50010, quantity: 0.5, totalUsdt: 25005 },
    { price: 50020, quantity: 1.0, totalUsdt: 50020 },
    { price: 50050, quantity: 2.0, totalUsdt: 100100 },
  ];
  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 0;
  const { spread, midPrice, spreadPct } = calculateOrderBookSpread(bestBid, bestAsk);
  return {
    symbol: 'BTCUSDT',
    bids,
    asks,
    bestBid,
    bestAsk,
    spread,
    midPrice,
    spreadPct,
    bidLiquidityUsdt: bids.reduce((s, b) => s + b.totalUsdt, 0),
    askLiquidityUsdt: asks.reduce((s, a) => s + a.totalUsdt, 0),
    imbalancePct: 0,
    biggestBidWall: bids[2] ?? bids[0] ?? null,
    biggestAskWall: asks[2] ?? asks[0] ?? null,
    lastUpdateId: 9001,
    source: 'BINANCE_LIVE',
    timestamp: NOW_MS,
    ...overrides,
  };
}

function makeTicker(symbol: string, price: number): CryptoTicker {
  const baseAsset = symbol.split('/')[0] || 'BTC';
  const quoteAsset = symbol.split('/')[1] || 'USDT';
  return {
    symbol,
    baseAsset,
    quoteAsset,
    name: baseAsset,
    price,
    change24h: 0.5,
    high24h: price * 1.02,
    low24h: price * 0.98,
    volume24h: 25_000_000,
    sparkline: [price * 0.999, price * 0.9995, price, price, price],
    timestamp: NOW_MS,
    updatedAt: new Date(NOW_MS).toISOString(),
    source: 'BINANCE_LIVE',
    isSynthetic: false,
  };
}

function makePaperWallet(usdt: number) {
  return bootstrapWalletAccount({
    mode: 'PAPER',
    currentBalance: usdt,
    initialDeposit: usdt,
    now: NOW_DATE,
  });
}

test('Step 3 Test 1: Correct Binance Spot Bid/Ask retrieval from depth, bookTicker, and exchangeInfo', async () => {
  const parsedDepth = parseBinanceDepthResponse(
    'BTC/USDT',
    {
      lastUpdateId: 424242,
      bids: [
        ['49980.00', '1.5'],
        ['50000.00', '0.4'],
      ],
      asks: [
        ['50030.00', '2.0'],
        ['50010.00', '0.6'],
      ],
    },
    NOW_MS
  );
  assert.ok(parsedDepth);
  assert.equal(parsedDepth.bestBid, 50000);
  assert.equal(parsedDepth.bestAsk, 50010);
  assert.equal(parsedDepth.lastUpdateId, 424242);
  assert.equal(parsedDepth.source, 'BINANCE_LIVE');

  const parsedQuote = parseBinanceBookTickerResponse(
    'BTCUSDT',
    {
      symbol: 'BTCUSDT',
      bidPrice: '50000.00',
      bidQty: '0.4',
      askPrice: '50010.00',
      askQty: '0.6',
    },
    NOW_MS
  );
  assert.ok(parsedQuote);
  assert.equal(parsedQuote.bidPrice, 50000);
  assert.equal(parsedQuote.askPrice, 50010);

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    const liveTs = Date.now();
    if (url.includes('/api/market/orderbook') || url.includes('/api/v3/depth')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: { ...parsedDepth, timestamp: liveTs },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/api/market/book-ticker') || url.includes('/api/v3/ticker/bookTicker')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: { ...parsedQuote, timestamp: liveTs },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/api/market/spot-pairs') || url.includes('/api/v3/exchangeInfo')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: [
            { exchangeSymbol: 'BTCUSDT', symbol: 'BTC/USDT', baseAsset: 'BTC', quoteAsset: 'USDT', stepSize: 0.00001 },
            { exchangeSymbol: 'SOLUSDT', symbol: 'SOL/USDT', baseAsset: 'SOL', quoteAsset: 'USDT', stepSize: 0.01 },
          ],
          timestamp: NOW_MS,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;

  try {
    const depthRes = await fetchLiveSpotOrderBookResult('BTC/USDT', 20);
    assert.equal(depthRes.status, 'LIVE');
    if (depthRes.status === 'LIVE') {
      assert.equal(depthRes.data.bestBid, 50000);
      assert.equal(depthRes.data.bestAsk, 50010);
    }

    const tickerRes = await fetchBinanceBookTicker('BTC/USDT');
    assert.equal(tickerRes.status, 'LIVE');
    if (tickerRes.status === 'LIVE') {
      assert.equal(tickerRes.data.bidPrice, 50000);
      assert.equal(tickerRes.data.askPrice, 50010);
    }

    const pairsRes = await fetchSupportedBinanceSpotPairs('USDT');
    assert.equal(pairsRes.status, 'LIVE');
    assert.equal(pairsRes.pairs.length, 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Step 3 Test 2: Real spread calculation (Spread = Best Ask - Best Bid; Spread% = (Spread / Mid) * 100)', () => {
  const { spread, midPrice, spreadPct } = calculateOrderBookSpread(49990, 50010);
  assert.equal(spread, 20);
  assert.equal(midPrice, 50000);
  assert.ok(Math.abs(spreadPct - 0.04) < 1e-12);
});

test('Step 3 Test 3: Stale market data rejection prevents execution', () => {
  const staleBook = makeLiveSpotOrderBook({
    timestamp: NOW_MS - 120_000,
  });
  const check = validateOrderBookSnapshot(staleBook, NOW_MS, 60_000);
  assert.equal(check.valid, false);
  assert.match(check.reason || '', /Stale order book rejected/i);

  const wallet = makePaperWallet(100000);
  const res = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_stale_1',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'MARKET',
      requestedQuantity: 0.1,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: staleBook,
    wallet,
    now: NOW_DATE,
    maxAgeMs: 60_000,
  });

  assert.equal(res.ok, false);
  assert.equal(res.rejected, true);
  assert.equal(res.filledThisStep, 0);
  assert.equal(res.wallet.availableUsdt, 100000);
});

test('Step 3 Test 4: Invalid order-book rejection (crossed, empty, NaN, non-live, symbol mismatch)', () => {
  const crossed = makeLiveSpotOrderBook({
    bids: [{ price: 50020, quantity: 1, totalUsdt: 50020 }],
    asks: [{ price: 50010, quantity: 1, totalUsdt: 50010 }],
  });
  assert.equal(validateOrderBookSnapshot(crossed, NOW_MS).valid, false);

  const empty = makeLiveSpotOrderBook({ bids: [], asks: [] });
  assert.equal(validateOrderBookSnapshot(empty, NOW_MS).valid, false);

  const nanQty = makeLiveSpotOrderBook({
    asks: [{ price: 50010, quantity: Number.NaN, totalUsdt: 0 }],
  });
  assert.equal(validateOrderBookSnapshot(nanQty, NOW_MS).valid, false);

  const nonLive = makeLiveSpotOrderBook({ source: 'SYNTHETIC_FALLBACK' as any });
  assert.equal(validateOrderBookSnapshot(nonLive, NOW_MS).valid, false);

  const wallet = makePaperWallet(100000);
  const mismatchRes = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_sym_mismatch',
      symbol: 'ETH/USDT',
      side: 'BUY',
      type: 'MARKET',
      requestedQuantity: 1,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: makeLiveSpotOrderBook({ symbol: 'BTCUSDT' }),
    wallet,
    now: NOW_DATE,
  });
  assert.equal(mismatchRes.ok, false);
  assert.equal(mismatchRes.rejected, true);
});

test('Step 3 Test 5 & 6: Market BUY against ASK and Market SELL against BID execution', () => {
  let wallet = makePaperWallet(100000);
  const book = makeLiveSpotOrderBook(); // bestBid 50000 (0.5), bestAsk 50010 (0.5)

  const buyRes = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_mkt_buy',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'MARKET',
      requestedQuantity: 0.4,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: book,
    wallet,
    now: NOW_DATE,
  });
  assert.equal(buyRes.ok, true);
  assert.equal(buyRes.status, 'FILLED');
  assert.equal(buyRes.averageFillPrice, 50010);
  assert.equal(buyRes.filledThisStep, 0.4);
  assert.equal(buyRes.remainingQuantity, 0);
  assert.equal(buyRes.slippage, 0);
  wallet = buyRes.wallet;
  assert.equal(wallet.holdings.BTC.available, 0.4);

  const sellRes = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_mkt_sell',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'MARKET',
      requestedQuantity: 0.4,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: book,
    wallet,
    now: NOW_DATE,
  });
  assert.equal(sellRes.ok, true);
  assert.equal(sellRes.status, 'FILLED');
  assert.equal(sellRes.averageFillPrice, 50000);
  assert.equal(sellRes.filledThisStep, 0.4);
  wallet = sellRes.wallet;
  assert.equal(wallet.holdings.BTC?.totalQuantity ?? 0, 0);

  // Entry: 0.4 * 50010 = 20004 (fee 20.004). Exit: 0.4 * 50000 = 20000 (fee 20.000). Net PnL = -44.004
  assert.ok(Math.abs((sellRes.realizedPnlThisStep ?? 0) - -44.004) < 1e-6);
});

test('Step 3 Test 7 & 16 & 17: Multi-level VWAP fills, trading fees, and slippage calculation reflected in Net PnL', () => {
  let wallet = makePaperWallet(200000);
  const book = makeLiveSpotOrderBook({
    asks: [
      { price: 50000, quantity: 0.5, totalUsdt: 25000 },
      { price: 50100, quantity: 0.5, totalUsdt: 25050 },
      { price: 50300, quantity: 1.0, totalUsdt: 50300 },
    ],
    bids: [
      { price: 49990, quantity: 0.5, totalUsdt: 24995 },
      { price: 49900, quantity: 1.0, totalUsdt: 49900 },
    ],
  });

  // BUY 1.5 BTC walks 0.5 @ 50000 + 0.5 @ 50100 + 0.5 @ 50300 = 75200 / 1.5 = 50133.33333333
  const buyRes = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_vwap_buy',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'MARKET',
      requestedQuantity: 1.5,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: book,
    wallet,
    now: NOW_DATE,
  });
  assert.equal(buyRes.ok, true);
  assert.equal(buyRes.fillLevels.length, 3);
  const expectedAvgBuy = 75200 / 1.5;
  assert.ok(Math.abs(buyRes.averageFillPrice - expectedAvgBuy) < 1e-6);
  assert.ok(Math.abs(buyRes.slippage - (expectedAvgBuy - 50000)) < 1e-6);
  assert.ok(Math.abs(buyRes.slippageCostUsdt - 200) < 1e-5); // 0.5*0 + 0.5*100 + 0.5*300 = 200
  assert.ok(Math.abs(buyRes.feeThisStep - 75.2) < 1e-6); // 0.1% of 75200
  wallet = buyRes.wallet;

  // SELL 1.5 BTC walks 0.5 @ 49990 + 1.0 @ 49900 = 74895 / 1.5 = 49930
  const sellRes = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_vwap_sell',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'MARKET',
      requestedQuantity: 1.5,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: book,
    wallet,
    now: NOW_DATE,
  });
  assert.equal(sellRes.ok, true);
  assert.equal(sellRes.fillLevels.length, 2);
  assert.equal(sellRes.averageFillPrice, 49930);
  // Sell slippage vs bestBid (49990): (49990 - 49930) = 60/unit, total $90
  assert.equal(sellRes.slippage, 60);
  assert.equal(sellRes.slippageCostUsdt, 90);
  assert.equal(sellRes.feeThisStep, 74.895);

  // Net PnL = 74895 - 75200 - 75.2 - 74.895 = -455.095
  assert.ok(Math.abs((sellRes.realizedPnlThisStep ?? 0) - -455.095) < 1e-4);
  assert.equal(reconcileWalletAccount({ wallet: sellRes.wallet, tickers: [makeTicker('BTC/USDT', 50000)] }).status, 'RECONCILED');
});

test('Step 3 Test 8 & 18: Partial BUY fill preserves remaining cash reservation and updates remaining quantity', () => {
  let wallet = makePaperWallet(110000);
  const orderId = 'ord_partial_buy';
  const reserveRes = reserveBuyOrderCash(wallet, {
    orderId,
    symbol: 'BTC/USDT',
    principal: 100000,
    requestedPrice: 50000,
    remainingQuantity: 2.0,
    now: NOW_DATE,
  });
  assert.equal(reserveRes.ok, true);
  wallet = reserveRes.wallet;

  // Total ASK depth <= 50000 is only 0.75 BTC (0.5 @ 49900 + 0.25 @ 50000)
  const thinAskBook = makeLiveSpotOrderBook({
    bids: [{ price: 49850, quantity: 2.0, totalUsdt: 99700 }],
    asks: [
      { price: 49900, quantity: 0.5, totalUsdt: 24950 },
      { price: 50000, quantity: 0.25, totalUsdt: 12500 },
      { price: 50200, quantity: 3.0, totalUsdt: 150600 },
    ],
  });

  const buyRes = executeSpotOrderAgainstBook({
    order: {
      id: orderId,
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'LIMIT',
      requestedQuantity: 2.0,
      requestedPrice: 50000,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: thinAskBook,
    wallet,
    now: NOW_DATE,
  });

  assert.equal(buyRes.ok, true);
  assert.equal(buyRes.partial, true);
  assert.equal(buyRes.status, 'PARTIALLY_FILLED');
  assert.equal(buyRes.filledThisStep, 0.75);
  assert.equal(buyRes.remainingQuantity, 1.25);

  // Remaining cash reservation for 1.25 BTC @ 50000 = 62500 principal + 0.1% estimated fee = 62562.5 USDT
  assert.equal(buyRes.wallet.reservedUsdt, 62562.5);
  assert.equal(Object.keys(buyRes.wallet.cashReservations).length, 1);
  assert.equal(buyRes.wallet.cashReservations[orderId].remainingQuantity, 1.25);
  assert.equal(reconcileWalletAccount({ wallet: buyRes.wallet, tickers: [makeTicker('BTC/USDT', 50000)] }).status, 'RECONCILED');
});

test('Step 3 Test 9 & 18: Partial SELL fill retains locked asset reservation for remaining unfilled quantity', () => {
  let wallet = makePaperWallet(100000);
  const buyFill = executeSpotBuy(wallet, {
    orderId: 'ord_seed_btc',
    symbol: 'BTC/USDT',
    price: 49000,
    quantity: 1.0,
    now: NOW_DATE,
  });
  assert.equal(buyFill.ok, true);
  wallet = buyFill.wallet;

  const sellOrderId = 'ord_partial_sell';
  const resSell = reserveSellOrderAsset(wallet, {
    orderId: sellOrderId,
    symbol: 'BTC/USDT',
    quantity: 1.0,
    now: NOW_DATE,
  });
  assert.equal(resSell.ok, true);
  wallet = resSell.wallet;
  assert.equal(wallet.holdings.BTC.reserved, 1.0);
  assert.equal(wallet.holdings.BTC.available, 0);

  // Bid liquidity >= 50000 is only 0.4 BTC
  const thinBidBook = makeLiveSpotOrderBook({
    bids: [
      { price: 50050, quantity: 0.4, totalUsdt: 20020 },
      { price: 49900, quantity: 2.0, totalUsdt: 99800 },
    ],
    asks: [{ price: 50100, quantity: 2.0, totalUsdt: 100200 }],
  });

  const sellRes = executeSpotOrderAgainstBook({
    order: {
      id: sellOrderId,
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'LIMIT',
      requestedQuantity: 1.0,
      requestedPrice: 50000,
      fromReserved: true,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: thinBidBook,
    wallet,
    now: NOW_DATE,
  });

  assert.equal(sellRes.ok, true);
  assert.equal(sellRes.partial, true);
  assert.equal(sellRes.status, 'PARTIALLY_FILLED');
  assert.equal(sellRes.filledThisStep, 0.4);
  assert.equal(sellRes.remainingQuantity, 0.6);
  assert.equal(sellRes.wallet.holdings.BTC.reserved, 0.6);
  assert.equal(sellRes.wallet.holdings.BTC.available, 0);
  assert.equal(reconcileWalletAccount({ wallet: sellRes.wallet, tickers: [makeTicker('BTC/USDT', 50000)] }).status, 'RECONCILED');
});

test('Step 3 Test 10, 11 & 12: Limit BUY matching, Limit SELL matching, and Unfilled Limit orders', () => {
  let wallet = makePaperWallet(100000);
  const book = makeLiveSpotOrderBook(); // bestBid 50000, bestAsk 50010

  // Test 12: BUY limit at 49950 (< bestAsk 50010) remains OPEN / unfilled
  const unfilledBuy = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_lim_unfilled_buy',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'LIMIT',
      requestedQuantity: 0.2,
      requestedPrice: 49950,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: book,
    wallet,
    now: NOW_DATE,
  });
  assert.equal(unfilledBuy.ok, true);
  assert.equal(unfilledBuy.unfilled, true);
  assert.equal(unfilledBuy.status, 'OPEN');
  assert.equal(unfilledBuy.filledThisStep, 0);

  // Test 10: BUY limit at 50015 (>= bestAsk 50010) fills at bestAsk 50010
  const filledBuy = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_lim_buy',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'LIMIT',
      requestedQuantity: 0.2,
      requestedPrice: 50015,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: book,
    wallet,
    now: NOW_DATE,
  });
  assert.equal(filledBuy.ok, true);
  assert.equal(filledBuy.status, 'FILLED');
  assert.equal(filledBuy.averageFillPrice, 50010);
  wallet = filledBuy.wallet;

  // Test 12b: SELL limit at 50050 (> bestBid 50000) remains OPEN / unfilled
  const unfilledSell = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_lim_unfilled_sell',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'LIMIT',
      requestedQuantity: 0.2,
      requestedPrice: 50050,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: book,
    wallet,
    now: NOW_DATE,
  });
  assert.equal(unfilledSell.ok, true);
  assert.equal(unfilledSell.unfilled, true);
  assert.equal(unfilledSell.status, 'OPEN');

  // Test 11: SELL limit at 49995 (<= bestBid 50000) fills at bestBid 50000
  const filledSell = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_lim_sell',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'LIMIT',
      requestedQuantity: 0.2,
      requestedPrice: 49995,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: book,
    wallet,
    now: NOW_DATE,
  });
  assert.equal(filledSell.ok, true);
  assert.equal(filledSell.status, 'FILLED');
  assert.equal(filledSell.averageFillPrice, 50000);
  assert.equal(reconcileWalletAccount({ wallet: filledSell.wallet, tickers: [makeTicker('BTC/USDT', 50000)] }).status, 'RECONCILED');
});

test('Step 3 Test 13 & 14: Order cancellation and Order expiry release remaining BUY cash & SELL asset reservations', () => {
  let wallet = makePaperWallet(100000);

  // Reserve & partially fill BUY limit
  const buyId = 'ord_cancel_after_partial_buy';
  wallet = reserveBuyOrderCash(wallet, {
    orderId: buyId,
    symbol: 'BTC/USDT',
    principal: 50000,
    requestedPrice: 50000,
    remainingQuantity: 1.0,
    now: NOW_DATE,
  }).wallet;

  const partialBook = makeLiveSpotOrderBook({
    bids: [{ price: 49900, quantity: 1.0, totalUsdt: 49900 }],
    asks: [{ price: 50000, quantity: 0.3, totalUsdt: 15000 }],
  });

  const buyExec = executeSpotOrderAgainstBook({
    order: {
      id: buyId,
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'LIMIT',
      requestedQuantity: 1.0,
      requestedPrice: 50000,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: partialBook,
    wallet,
    now: NOW_DATE,
  });
  assert.equal(buyExec.status, 'PARTIALLY_FILLED');
  wallet = buyExec.wallet;
  assert.equal(wallet.reservedUsdt, 35035);

  // Cancel remaining 0.7 BTC BUY -> releases 35000 reservedUsdt back to availableUsdt
  const cancelRes = cancelSpotOrder({
    order: {
      id: buyId,
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'LIMIT',
      requestedQuantity: 1.0,
      filledQuantity: 0.3,
      remainingQuantity: 0.7,
      requestedPrice: 50000,
      averageFillPrice: 50000,
      fee: buyExec.feeThisStep,
      status: 'PARTIALLY_FILLED',
      timestamp: NOW_DATE.toISOString(),
    },
    wallet,
    reason: 'User canceled remaining BUY quantity',
    now: NOW_DATE,
  });
  assert.equal(cancelRes.ok, true);
  assert.equal(cancelRes.order.status, 'CANCELED');
  assert.equal(cancelRes.wallet.reservedUsdt, 0);
  wallet = cancelRes.wallet;

  // Test 14: Reserve SELL 0.3 BTC with expired expiresAt timestamp -> auto EXPIRED releases lock
  const sellExpId = 'ord_expire_sell';
  wallet = reserveSellOrderAsset(wallet, {
    orderId: sellExpId,
    symbol: 'BTC/USDT',
    quantity: 0.3,
    now: NOW_DATE,
  }).wallet;
  assert.equal(wallet.holdings.BTC.reserved, 0.3);

  const expResult = executeSpotOrderAgainstBook({
    order: {
      id: sellExpId,
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'LIMIT',
      requestedQuantity: 0.3,
      requestedPrice: 51000,
      fromReserved: true,
      status: 'OPEN',
      timestamp: new Date(NOW_MS - 120_000).toISOString(),
      expiresAt: new Date(NOW_MS - 1_000).toISOString(),
    },
    orderBook: makeLiveSpotOrderBook(),
    wallet,
    now: NOW_DATE,
  });
  assert.equal(expResult.ok, false);
  assert.equal(expResult.expired, true);
  assert.equal(expResult.status, 'EXPIRED');
  assert.equal(expResult.wallet.holdings.BTC.reserved, 0);
  assert.equal(expResult.wallet.holdings.BTC.available, 0.3);
  assert.equal(reconcileWalletAccount({ wallet: expResult.wallet, tickers: [makeTicker('BTC/USDT', 50000)] }).status, 'RECONCILED');
});

test('Step 3 Test 15: Insufficient liquidity never invents synthetic liquidity', () => {
  const wallet = makePaperWallet(100000);
  // Only 0.15 BTC total across entire ask book
  const tinyBook = makeLiveSpotOrderBook({
    bids: [{ price: 49900, quantity: 0.1, totalUsdt: 4990 }],
    asks: [
      { price: 50000, quantity: 0.1, totalUsdt: 5000 },
      { price: 50050, quantity: 0.05, totalUsdt: 2502.5 },
    ],
  });

  const buyRes = executeSpotOrderAgainstBook({
    order: {
      id: 'ord_insufficient_liq',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'MARKET',
      requestedQuantity: 1.0,
      status: 'OPEN',
      timestamp: NOW_DATE.toISOString(),
    },
    orderBook: tinyBook,
    wallet,
    now: NOW_DATE,
  });

  // Matches only the genuine 0.15 BTC depth and leaves 0.85 BTC unfilled (never invents 0.85 BTC)
  assert.equal(buyRes.ok, true);
  assert.equal(buyRes.partial, true);
  assert.equal(buyRes.filledThisStep, 0.15);
  assert.equal(buyRes.remainingQuantity, 0.85);
  const directSim = simulateOrderBookMatch({
    side: 'BUY',
    type: 'MARKET',
    symbol: 'BTC/USDT',
    quantityToFill: 1.0,
    orderBook: tinyBook,
    nowMs: NOW_MS,
  });
  assert.equal(directSim.matched, true);
  assert.equal(directSim.filledQuantity, 0.15);
  assert.equal(directSim.remainingQuantity, 0.85);
});

test('Step 3 Test 19: Duplicate fill prevention blocks re-execution of filled/canceled/expired orders', () => {
  let wallet = makePaperWallet(100000);
  const req: SpotOrderRequest = {
    id: 'ord_dup_guard',
    symbol: 'BTC/USDT',
    side: 'BUY',
    type: 'MARKET',
    requestedQuantity: 0.1,
    status: 'OPEN',
    timestamp: NOW_DATE.toISOString(),
  };

  const first = executeSpotOrderAgainstBook({
    order: req,
    orderBook: makeLiveSpotOrderBook(),
    wallet,
    now: NOW_DATE,
  });
  assert.equal(first.ok, true);
  assert.equal(first.status, 'FILLED');
  wallet = first.wallet;
  const availAfterFirst = wallet.availableUsdt;

  // Attempt re-executing the resulting FILLED order
  const second = executeSpotOrderAgainstBook({
    order: {
      ...req,
      status: first.order.status,
      filledQuantity: first.order.filledQuantity,
      remainingQuantity: first.order.remainingQuantity,
    },
    orderBook: makeLiveSpotOrderBook(),
    wallet,
    now: NOW_DATE,
  });
  assert.equal(second.ok, false);
  assert.equal(second.duplicate, true);
  assert.equal(second.wallet.availableUsdt, availAfterFirst);
});

test('Step 3 Test 20: Bot evaluation engine integration enforces live Spot order book, partial grid fills, expiry, and full ledger reconciliation', () => {
  const ticker = makeTicker('BTC/USDT', 50000);
  const book = makeLiveSpotOrderBook({
    bids: [
      { price: 49990, quantity: 0.05, totalUsdt: 2499.5 },
      { price: 49980, quantity: 0.2, totalUsdt: 9996 },
    ],
    asks: [
      { price: 49995, quantity: 0.02, totalUsdt: 999.9 },
      { price: 50000, quantity: 0.02, totalUsdt: 1000 },
      { price: 50300, quantity: 0.5, totalUsdt: 25150 },
    ],
  });

  // 1) Require orderBook: unavailable orderBook must reject evaluation without fake fill
  let wallet = makePaperWallet(20000);
  const buyOrderId = 'ord_grid_buy_1';
  const expiredBuyId = 'ord_grid_buy_exp';
  wallet = reserveBuyOrderCash(wallet, {
    orderId: buyOrderId,
    botId: 'bot_step3_grid',
    symbol: 'BTC/USDT',
    principal: 5000,
    requestedPrice: 50000,
    remainingQuantity: 0.1,
    now: NOW_DATE,
  }).wallet;
  wallet = reserveBuyOrderCash(wallet, {
    orderId: expiredBuyId,
    botId: 'bot_step3_grid',
    symbol: 'BTC/USDT',
    principal: 2400,
    requestedPrice: 48000,
    remainingQuantity: 0.05,
    now: NOW_DATE,
  }).wallet;

  const bot: BotModel = {
    id: 'bot_step3_grid',
    name: 'Step3 BTC Grid',
    pair: 'BTC/USDT',
    strategy: 'GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: NOW_DATE.toISOString(),
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 2,
    maxOpenPositions: 1,
    openPosition: null,
    config: {
      investmentAmount: 10000,
      gridCount: 4,
      lowerPrice: 47000,
      upperPrice: 53000,
      takeProfitPercent: 1.0,
      stopLossPercent: 3.0,
    },
    activeGridOrders: [
      {
        id: buyOrderId,
        side: 'BUY',
        type: 'LIMIT',
        price: 50000,
        amount: 0.1,
        total: 5000,
        status: 'OPEN',
        createdAt: '12:00:00',
        requestedQuantity: 0.1,
        filledQuantity: 0,
        remainingQuantity: 0.1,
        requestedPrice: 50000,
      },
      {
        id: expiredBuyId,
        side: 'BUY',
        type: 'LIMIT',
        price: 48000,
        amount: 0.05,
        total: 2400,
        status: 'OPEN',
        createdAt: '11:00:00',
        requestedQuantity: 0.05,
        filledQuantity: 0,
        remainingQuantity: 0.05,
        requestedPrice: 48000,
        expiresAt: new Date(NOW_MS - 5000).toISOString(),
      },
    ],
    logs: [],
  };

  // No orderBook passed + requireOrderBook: true => no execution
  const blockedRes = evaluateBotMarketTick(bot, ticker, true, 'PAPER', {
    wallet,
    orderBook: null,
    requireOrderBook: true,
    now: NOW_DATE,
  });
  assert.equal(blockedRes.executedOrders.length, 0);

  // Live orderBook passed: expiredBuyId expires (releasing 2400 USDT), buyOrderId partially fills 0.04 BTC @ VWAP 49997.5 (0.02 @ 49995 + 0.02 @ 50000), retaining 3000 USDT reservation for remaining 0.06 BTC!
  const stepRes = evaluateBotMarketTick(bot, ticker, true, 'PAPER', {
    wallet,
    orderBook: book,
    requireOrderBook: true,
    now: NOW_DATE,
  });

  assert.equal(stepRes.executedOrders.length, 1);
  assert.equal(stepRes.executedOrders[0].status, 'PARTIALLY_FILLED');
  assert.equal(stepRes.executedOrders[0].filledQuantity, 0.04);
  assert.equal(stepRes.executedOrders[0].remainingQuantity, 0.06);
  assert.ok(Math.abs((stepRes.executedOrders[0].averageFillPrice ?? 0) - 49997.5) < 1e-6);

  assert.equal(stepRes.canceledOrders.length, 1);
  assert.equal(stepRes.canceledOrders[0].status, 'EXPIRED');

  assert.ok(stepRes.updatedWallet);
  assert.equal(roundDec(stepRes.updatedWallet.reservedUsdt, 2), 3003);
  assert.equal(reconcileWalletAccount({ wallet: stepRes.updatedWallet, tickers: [ticker] }).status, 'RECONCILED');
});
