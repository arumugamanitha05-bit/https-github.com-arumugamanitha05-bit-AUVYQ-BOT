import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAX_OPEN_POSITIONS,
  acquireBotExecutionLock,
  applySpotBuyFillToHoldings,
  applySpotSellFillToHoldings,
  calculateFeeAwareTrailingThreshold,
  calculateWinRate,
  checkSpotOnlyExecutionEligibility,
  classifyTradeOutcome,
  estimateSpotNetExitPnl,
  evaluateBotMarketTick,
  executeQuickSellForSpotBot,
  generateInitialGridOrders,
  getAvailableAssetQty,
  getReservedAssetQty,
  isSpotBotNeedsProfitOptimization,
  manuallyCancelBotOrder,
  normalizeDailyLossProtection,
  optimizeSpotBotsForProfit,
  reconcileDailyLossCircuitBreaker,
  recordLossOnProtection,
  recordWinOnProtection,
  releaseBotExecutionLock,
  reserveSpotAssetForSell,
  resolveOpenPositionsForBot,
  resumeCircuitBreakerBots,
  summarizeOrderCounts,
  toggleBotManualPause,
  triggerCircuitBreakerOnBots,
  validateSpotSellOrder,
} from './botExecutionEngine';
import {
  createWalletAccount,
  executeSpotBuy,
  reconcileWalletAccount,
  reserveBuyOrderCash,
  reserveSellOrderAsset,
} from './walletAccountingEngine';
import { analyzeRealMarket } from './realMarketAnalysisEngine';
import { BotGridOrder, BotModel, Candle, CryptoTicker, DailyLossProtection, Order, RealMarketAnalysisResult, SpotAssetBalance } from '../types/trading';

const mockBot: BotModel = {
  id: 'test_bot_1',
  name: 'Test Grid Bot',
  pair: 'BTC/USDT',
  strategy: 'GRID',
  mode: 'PAPER',
  status: 'RUNNING',
  createdTime: new Date().toISOString(),
  totalPnL: 0,
  pnlPercent: 0,
  winCount: 0,
  lossCount: 0,
  tradesExecuted: 0,
  activeOrdersCount: 2,
  maxOpenPositions: DEFAULT_MAX_OPEN_POSITIONS,
  openPosition: null,
  config: {
    investmentAmount: 5000,
    gridCount: 4,
    stopLossPercent: 2.0,
    takeProfitPercent: 1.5,
  },
  logs: [],
};

const mockTicker: CryptoTicker = {
  symbol: 'BTC/USDT',
  name: 'Bitcoin',
  baseAsset: 'BTC',
  quoteAsset: 'USDT',
  price: 70000,
  change24h: 1.5,
  high24h: 71000,
  low24h: 69000,
  volume24h: 1500000000,
  sparkline: [69500, 69700, 69800, 69900, 70000, 70000],
};

// =============================================================================
// EXISTING CORE HELPERS & RECONCILIATION TESTS (UPDATED FOR SPOT SAFETY)
// =============================================================================

test('generateInitialGridOrders creates BUY-only grid orders when heldAssetQty is 0 and enforces strategy separation', () => {
  const zeroHoldingsOrders = generateInitialGridOrders(mockBot, 70000, 'BTC', 0);
  assert.ok(zeroHoldingsOrders.length >= 1);
  assert.ok(zeroHoldingsOrders.every((o) => o.side === 'BUY'), 'Must NOT generate unbacked SELL orders with 0 asset');
  assert.ok(zeroHoldingsOrders[0].price < 70000, 'Buy order price should be strictly below market');

  // Non-GRID strategy never receives initial Grid orders
  const nonGridOrders = generateInitialGridOrders({ ...mockBot, strategy: 'RSI_MOMENTUM' }, 70000, 'BTC', 1);
  assert.equal(nonGridOrders.length, 0, 'Non-GRID bots must not generate GRID orders');
});

test('evaluateBotMarketTick fills BUY order, creates 1 open position, and credits holdings', () => {
  const initialOrders = generateInitialGridOrders(mockBot, 70000, 'BTC', 0);
  const botWithOrders: BotModel = { ...mockBot, activeGridOrders: initialOrders };

  const lowestBuyPrice = Math.min(...initialOrders.filter((o) => o.side === 'BUY').map((o) => o.price));
  const droppedTicker: CryptoTicker = { ...mockTicker, price: lowestBuyPrice - 50 };

  const result = evaluateBotMarketTick(botWithOrders, droppedTicker, true, 'PAPER', { holdings: {} });
  assert.equal(result.executedOrders.length, 1, 'Should fill exactly 1 BUY order (maxOpenPositions = 1)');
  assert.equal(result.executedOrders[0].side, 'BUY');
  assert.equal(result.executedOrders[0].status, 'FILLED');
  assert.equal(result.executedOrders[0].outcome, 'ENTRY');
  assert.ok(result.updatedBot.openPosition, 'Open position must be recorded');
  assert.ok(
    getAvailableAssetQty(result.updatedHoldings, 'BTC') + getReservedAssetQty(result.updatedHoldings, 'BTC') > 0,
    'Bought BTC must be reflected in Spot holdings'
  );
});

test('evaluateBotMarketTick cancels order when price drifts outside range (>3.5%)', () => {
  const initialOrders = generateInitialGridOrders(mockBot, 70000, 'BTC', 0);
  const botWithOrders: BotModel = { ...mockBot, activeGridOrders: initialOrders };

  const surgedTicker: CryptoTicker = { ...mockTicker, price: 74500 };
  const result = evaluateBotMarketTick(botWithOrders, surgedTicker, true, 'PAPER', { holdings: {} });
  assert.ok(result.canceledOrders.length > 0, 'Should cancel out-of-range BUY orders');
  assert.equal(result.canceledOrders[0].status, 'CANCELED');
});

test('manuallyCancelBotOrder cancels an open order and updates bot status', () => {
  const initialOrders = generateInitialGridOrders(mockBot, 70000, 'BTC', 0);
  const botWithOrders: BotModel = { ...mockBot, activeGridOrders: initialOrders };

  const targetOrderId = initialOrders[0].id;
  const updatedBot = manuallyCancelBotOrder(botWithOrders, targetOrderId);
  const canceledOrder = updatedBot.activeGridOrders?.find((o) => o.id === targetOrderId);
  assert.equal(canceledOrder?.status, 'CANCELED');
  assert.equal(updatedBot.activeOrdersCount, initialOrders.length - 1);
});

test('generateInitialGridOrders preserves sub-dollar decimal precision', () => {
  const subDollarBot: BotModel = { ...mockBot, id: 'test_doge_bot', pair: 'DOGE/USDT' };
  const orders = generateInitialGridOrders(subDollarBot, 0.085, 'DOGE', 0);
  const buyOrders = orders.filter((o) => o.side === 'BUY');
  assert.equal(buyOrders.length, 2);
  assert.ok(buyOrders[0].price < 0.085);
  assert.notEqual(buyOrders[0].price, buyOrders[1].price);
});

test('evaluateBotMarketTick executes RSI_MOMENTUM BUY entry and profit SELL exit cleanly without Grid orders', () => {
  const rsiBot: BotModel = {
    ...mockBot,
    id: 'test_rsi_bot',
    name: 'Test RSI Bot',
    strategy: 'RSI_MOMENTUM',
    activeGridOrders: [],
  };

  const dipTicker: CryptoTicker = {
    ...mockTicker,
    price: 69940,
    sparkline: [70200, 70150, 70100, 70050, 70000, 69940],
  };

  const buyRes = evaluateBotMarketTick(rsiBot, dipTicker, true, 'PAPER', { holdings: {} });
  assert.equal(buyRes.executedOrders.length, 1);
  assert.equal(buyRes.executedOrders[0].side, 'BUY');
  assert.equal(buyRes.executedOrders[0].outcome, 'ENTRY');
  assert.equal(buyRes.updatedBot.activeGridOrders?.length, 0, 'RSI bot must NOT hold GRID orders');
  assert.ok(buyRes.updatedBot.openPosition, 'Open position created on BUY fill');

  // Price rebounds cleanly enough above entry + fees to close with WIN
  const rallyTicker: CryptoTicker = {
    ...mockTicker,
    price: 70600,
    sparkline: [69940, 70050, 70150, 70250, 70400, 70600],
  };
  const sellRes = evaluateBotMarketTick(buyRes.updatedBot, rallyTicker, true, 'PAPER', {
    holdings: buyRes.updatedHoldings,
  });
  assert.equal(sellRes.executedOrders.length, 1);
  assert.equal(sellRes.executedOrders[0].side, 'SELL');
  assert.equal(sellRes.executedOrders[0].outcome, 'WIN');
  assert.ok((sellRes.executedOrders[0].pnl || 0) > 0);
  assert.equal(sellRes.updatedBot.openPosition, null);
});

test('evaluateBotMarketTick re-anchors stale GRID orders beyond 0.45% of market price', () => {
  const staleOrders = generateInitialGridOrders(mockBot, 70000, 'BTC', 0).map((o) => ({
    ...o,
    price: 68800,
  }));
  const botWithStaleOrders: BotModel = { ...mockBot, activeGridOrders: staleOrders };
  const result = evaluateBotMarketTick(botWithStaleOrders, mockTicker, true, 'PAPER', { holdings: {} });
  const openOrders = (result.updatedBot.activeGridOrders || []).filter((o) => o.status === 'OPEN');
  const minDistPct = Math.min(...openOrders.map((o) => Math.abs(o.price - mockTicker.price) / mockTicker.price));
  assert.ok(minDistPct <= 0.002);
});

test('Trailing Up-Grid shifts grid upper and lower bounds upward on breakout', () => {
  const upGridBot: BotModel = {
    ...mockBot,
    id: 'test_upgrid_bot',
    strategy: 'GRID',
    activeGridOrders: generateInitialGridOrders(mockBot, 70000, 'BTC', 0),
    config: {
      investmentAmount: 5000,
      gridCount: 4,
      lowerPrice: 68000,
      upperPrice: 71000,
      trailingUpGridEnabled: true,
    },
  };

  const res = evaluateBotMarketTick(
    upGridBot,
    { ...mockTicker, price: 72200, sparkline: [70500, 72200] },
    true,
    'PAPER',
    { holdings: {} }
  );
  assert.ok(res.updatedBot.config.upperPrice! > 71000);
  assert.ok(res.updatedBot.config.lowerPrice! > 68000);
});

test('generateInitialGridOrders retains non-zero 6-decimal quantity for small capital on BTC', () => {
  const smallCapBot: BotModel = {
    ...mockBot,
    id: 'test_small_cap_btc',
    config: { investmentAmount: 50, gridCount: 4 },
  };
  const orders = generateInitialGridOrders(smallCapBot, 88000, 'BTC', 0);
  assert.ok(orders.length >= 1);
  for (const ord of orders) {
    assert.ok(ord.amount > 0);
    assert.ok(ord.total > 0);
  }
});

test('classifyTradeOutcome, calculateWinRate & summarizeOrderCounts reconcile cleanly', () => {
  assert.equal(classifyTradeOutcome({ side: 'BUY', type: 'TAKE_PROFIT', status: 'FILLED', outcome: 'WIN', pnl: 50 }), 'ENTRY');
  assert.equal(classifyTradeOutcome({ side: 'SELL', type: 'TAKE_PROFIT', status: 'FILLED', outcome: 'WIN', pnl: 120 }), 'WIN');
  assert.equal(classifyTradeOutcome({ side: 'SELL', type: 'STOP_LOSS', status: 'FILLED', pnl: -35 }), 'LOSS');
  assert.equal(calculateWinRate(0, 0), null);
  assert.equal(calculateWinRate(2, 1), 66.7);

  const sampleOrders: Order[] = [
    { id: '1', symbol: 'BTC/USDT', side: 'BUY', type: 'LIMIT', price: 70000, amount: 0.01, total: 700, fee: 0.7, status: 'FILLED', timestamp: '', isDemo: true, outcome: 'ENTRY' },
    { id: '2', symbol: 'BTC/USDT', side: 'SELL', type: 'TAKE_PROFIT', price: 71000, amount: 0.01, total: 710, fee: 0.71, status: 'FILLED', timestamp: '', isDemo: true, outcome: 'WIN', pnl: 10 },
    { id: '3', symbol: 'ETH/USDT', side: 'SELL', type: 'STOP_LOSS', price: 2000, amount: 0.5, total: 1000, fee: 1.0, status: 'FILLED', timestamp: '', isDemo: true, outcome: 'LOSS', pnl: -25 },
    { id: '4', symbol: 'SOL/USDT', side: 'BUY', type: 'LIMIT', price: 80, amount: 5, total: 400, fee: 0.4, status: 'OPEN', timestamp: '', isDemo: true, outcome: 'OPEN' },
    { id: '5', symbol: 'SOL/USDT', side: 'BUY', type: 'LIMIT', price: 75, amount: 5, total: 375, fee: 0, status: 'CANCELED', timestamp: '', isDemo: true, outcome: 'CANCELED' },
  ];
  const summary = summarizeOrderCounts(sampleOrders);
  assert.equal(summary.totalOrders, 5);
  assert.equal(summary.executedTradesCount, 3);
  assert.equal(summary.netRealizedPnl, -15);
  assert.equal(summary.winRate, 50);
});

// =============================================================================
// PHASE 1 REQUIRED AUTOMATED SAFETY TESTS (TEST A THROUGH TEST L)
// =============================================================================

test('Test A: SELL without holdings is REJECTED with zero trade and no negative balance', () => {
  const emptyHoldings: Record<string, SpotAssetBalance> = {};
  const check = validateSpotSellOrder({ holdings: emptyHoldings, baseAsset: 'BTC', sellQty: 0.1 });
  assert.equal(check.valid, false);
  assert.ok(check.reason?.toLowerCase().includes('short selling'));

  const sellRes = applySpotSellFillToHoldings(emptyHoldings, 'BTC', 0.1, false);
  assert.equal(sellRes.ok, false);
  assert.equal(getAvailableAssetQty(sellRes.holdings, 'BTC'), 0);

  // Also test GRID bot with an injected unbacked OPEN SELL order against empty holdings
  const rogueGridBot: BotModel = {
    ...mockBot,
    id: 'bot_rogue_sell',
    activeGridOrders: [
      { id: 'ord_unbacked_sell', side: 'SELL', type: 'LIMIT', price: 70050, amount: 0.05, total: 3502.5, status: 'OPEN', createdAt: '10:00' },
    ],
  };
  const tickRes = evaluateBotMarketTick(rogueGridBot, { ...mockTicker, price: 70200 }, true, 'PAPER', {
    holdings: {},
  });
  assert.equal(tickRes.executedOrders.length, 0, 'Unbacked SELL must NOT execute');
  assert.equal(tickRes.rejectedOrders.length, 1, 'Unbacked SELL must be explicitly rejected');
  assert.equal(tickRes.pnlChange, 0, 'Zero phantom profit when selling without holdings');
  assert.equal(getAvailableAssetQty(tickRes.updatedHoldings, 'BTC'), 0, 'Asset balance cannot go negative');
});

test('Test B: SELL with sufficient holdings reserves pending SELL and executes only up to available quantity', () => {
  let holdings = applySpotBuyFillToHoldings({}, 'BTC', 0.25, 65000);
  assert.equal(getAvailableAssetQty(holdings, 'BTC'), 0.25);

  // Reserve 0.10 BTC for an OPEN SELL order
  const res1 = reserveSpotAssetForSell(holdings, 'BTC', 0.10);
  assert.equal(res1.ok, true);
  holdings = res1.holdings;
  assert.equal(getAvailableAssetQty(holdings, 'BTC'), 0.15);
  assert.equal(getReservedAssetQty(holdings, 'BTC'), 0.10);

  // Attempting to sell 0.20 free BTC when only 0.15 available must be REJECTED
  const excess = validateSpotSellOrder({ holdings, baseAsset: 'BTC', sellQty: 0.20 });
  assert.equal(excess.valid, false);

  // Executing the reserved 0.10 SELL succeeds and leaves 0.15 available, 0 reserved
  const execReserved = applySpotSellFillToHoldings(holdings, 'BTC', 0.10, true);
  assert.equal(execReserved.ok, true);
  assert.equal(getAvailableAssetQty(execReserved.holdings, 'BTC'), 0.15);
  assert.equal(getReservedAssetQty(execReserved.holdings, 'BTC'), 0);

  // Selling remaining 0.15 succeeds cleanly leaving 0 balance
  const execRemaining = applySpotSellFillToHoldings(execReserved.holdings, 'BTC', 0.15, false);
  assert.equal(execRemaining.ok, true);
  assert.equal(getAvailableAssetQty(execRemaining.holdings, 'BTC'), 0);
});

test('Test C: One bot receiving 10 rapid BUY signals accepts at most one open position', () => {
  let bot: BotModel = {
    ...mockBot,
    id: 'bot_rapid_10',
    strategy: 'RSI_MOMENTUM',
    openPosition: null,
    activeGridOrders: [],
    config: { investmentAmount: 5000, stopLossPercent: 5, takeProfitPercent: 10 },
  };
  let holdings: Record<string, SpotAssetBalance> = {};
  const executedBuys: Order[] = [];

  for (let i = 0; i < 10; i++) {
    const p = 70000 - i * 15;
    const rapidTicker: CryptoTicker = {
      ...mockTicker,
      price: p,
      sparkline: [p + 300, p + 250, p + 200, p + 150, p + 100, p],
    };
    const res = evaluateBotMarketTick(bot, rapidTicker, true, 'PAPER', {
      holdings,
      existingOrders: executedBuys,
      openPositions: bot.openPosition ? [bot.openPosition] : [],
    });
    bot = res.updatedBot;
    holdings = res.updatedHoldings;
    executedBuys.push(...res.executedOrders.filter((o) => o.side === 'BUY'));
  }

  assert.equal(executedBuys.length, 1, '10 rapid BUY signals must result in strictly 1 BUY entry');
  assert.equal(resolveOpenPositionsForBot(bot).length, 1, 'Bot must hold maximum 1 open position');
});

test('Test D: Two independent bots receiving BUY signals both execute independently', () => {
  const botA: BotModel = {
    ...mockBot,
    id: 'bot_indep_A',
    pair: 'BTC/USDT',
    strategy: 'RSI_MOMENTUM',
    activeGridOrders: [],
  };
  const botB: BotModel = {
    ...mockBot,
    id: 'bot_indep_B',
    pair: 'ETH/USDT',
    strategy: 'MACD_CROSS',
    activeGridOrders: [],
  };

  const btcDip: CryptoTicker = {
    ...mockTicker,
    symbol: 'BTC/USDT',
    baseAsset: 'BTC',
    price: 69800,
    sparkline: [70300, 70200, 70100, 70000, 69900, 69800],
  };
  const ethRally: CryptoTicker = {
    ...mockTicker,
    symbol: 'ETH/USDT',
    baseAsset: 'ETH',
    price: 2050,
    sparkline: [2000, 2005, 2010, 2015, 2035, 2050],
  };

  const resA = evaluateBotMarketTick(botA, btcDip, true, 'PAPER', { holdings: {} });
  const resB = evaluateBotMarketTick(botB, ethRally, true, 'PAPER', { holdings: {} });

  assert.equal(resA.executedOrders.length, 1);
  assert.equal(resA.executedOrders[0].side, 'BUY');
  assert.ok(resA.updatedBot.openPosition);

  assert.equal(resB.executedOrders.length, 1);
  assert.equal(resB.executedOrders[0].side, 'BUY');
  assert.ok(resB.updatedBot.openPosition);
  assert.notEqual(resA.updatedBot.openPosition!.id, resB.updatedBot.openPosition!.id);
});

test('Test E: GRID strategy creates no unintended extra positions or duplicate orders across crash ticks', () => {
  const initOrders = generateInitialGridOrders(mockBot, 70000, 'BTC', 0);
  const gridBot: BotModel = { ...mockBot, strategy: 'GRID', activeGridOrders: initOrders };

  // Price crashes through lower grid BUY levels at once (69000 < all buy limits)
  const res1 = evaluateBotMarketTick(gridBot, { ...mockTicker, price: 69000 }, true, 'PAPER', { holdings: {} });
  const filledBuys = res1.executedOrders.filter((o) => o.side === 'BUY');
  assert.equal(filledBuys.length, 1, 'Flash crash across multiple grid BUY levels must fill max 1 BUY');
  assert.ok(res1.updatedBot.openPosition, 'Exactly 1 open position opened');
  const remainingOpenBuys = (res1.updatedBot.activeGridOrders || []).filter((o) => o.status === 'OPEN' && o.side === 'BUY');
  assert.ok(remainingOpenBuys.length >= 1, 'Valid lower OPEN BUY levels must be preserved rather than canceled on first fill');

  // Next tick keeps price slightly lower (above SL): maxOpenPositions=1 must NOT open a second position
  const res2 = evaluateBotMarketTick(res1.updatedBot, { ...mockTicker, price: 69100 }, true, 'PAPER', {
    holdings: res1.updatedHoldings,
    openPositions: res1.updatedBot.openPosition ? [res1.updatedBot.openPosition] : [],
  });
  assert.equal(res2.executedOrders.filter((o) => o.side === 'BUY').length, 0, 'No additional BUY while position open');
});

test('Test F: Stop Loss closes existing position cleanly without confusing BUY LIMIT orders for Stop Loss', () => {
  // Part 1: Unfilled BUY LIMIT below current price drops -2.5% -> must NOT create a bogus STOP_LOSS SELL
  const openBuyLimit = generateInitialGridOrders(mockBot, 70000, 'BTC', 0)[0];
  const unfilledBot: BotModel = { ...mockBot, activeGridOrders: [openBuyLimit], openPosition: null };
  const dropRes = evaluateBotMarketTick(unfilledBot, { ...mockTicker, price: openBuyLimit.price * 0.97 }, true, 'PAPER', { holdings: {} });
  assert.equal(dropRes.executedOrders.filter((o) => o.type === 'STOP_LOSS').length, 0, 'Unfilled BUY limit must NOT trigger STOP_LOSS');
  assert.equal(dropRes.executedOrders[0].side, 'BUY', 'BUY limit fills as ENTRY, creating position');
  assert.ok(dropRes.updatedBot.openPosition);

  // Part 2: Now existing open position drops past configured 2% Stop Loss -> closes via STOP_LOSS SELL
  const entryPrice = dropRes.updatedBot.openPosition!.entryPrice;
  const slTick = evaluateBotMarketTick(
    dropRes.updatedBot,
    { ...mockTicker, price: Number((entryPrice * 0.975).toFixed(2)) },
    true,
    'PAPER',
    {
      holdings: dropRes.updatedHoldings,
      openPositions: [dropRes.updatedBot.openPosition!],
    }
  );
  const slOrder = slTick.executedOrders.find((o) => o.type === 'STOP_LOSS');
  assert.ok(slOrder, 'Open position must close via STOP_LOSS when breaching -2%');
  assert.equal(slOrder!.side, 'SELL');
  assert.equal(slOrder!.outcome, 'LOSS');
  assert.ok(slTick.pnlChange < 0);
  assert.equal(slTick.occurredLoss, true);
  assert.equal(slTick.updatedBot.openPosition, null, 'Position cleared after Stop Loss');
});

test('Test G: Take Profit triggers ONLY when an existing open position exists', () => {
  // Without openPosition, TP rally does NOT trigger SELL
  const noPosBot: BotModel = {
    ...mockBot,
    id: 'bot_no_pos_tp',
    strategy: 'DCA',
    openPosition: null,
    activeGridOrders: [],
    config: { investmentAmount: 2000, takeProfitPercent: 2.0 },
  };
  const rallyNoPos = evaluateBotMarketTick(
    noPosBot,
    { ...mockTicker, price: 73000, sparkline: [70000, 70500, 71000, 71500, 72000, 73000] },
    true,
    'PAPER',
    { holdings: {} }
  );
  assert.equal(rallyNoPos.executedOrders.filter((o) => o.side === 'SELL').length, 0, 'Zero SELL/TP when no position');

  // With a valid open position + holdings, crossing +2% triggers TAKE_PROFIT WIN
  const holdings = applySpotBuyFillToHoldings({}, 'BTC', 0.02, 70000);
  const withPosBot: BotModel = {
    ...noPosBot,
    openPosition: {
      id: 'pos_tp_1',
      botId: noPosBot.id,
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 0.02,
      entryPrice: 70000,
      entryTotal: 1400,
      entryFee: 1.4,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_entry_tp_1',
      mode: 'PAPER',
    },
  };
  const tpRes = evaluateBotMarketTick(
    withPosBot,
    { ...mockTicker, price: 71600, sparkline: [70000, 70400, 70800, 71100, 71400, 71600] },
    true,
    'PAPER',
    { holdings, openPositions: [withPosBot.openPosition!] }
  );
  const tpOrder = tpRes.executedOrders.find((o) => o.type === 'TAKE_PROFIT');
  assert.ok(tpOrder, 'Take-Profit must close existing open position');
  assert.equal(tpOrder!.outcome, 'WIN');
  assert.ok(tpOrder!.pnl! > 0);
  assert.equal(tpRes.updatedBot.openPosition, null);
});

test('Test H: Trailing Stop Loss cannot activate without a valid filled BUY position', () => {
  // Bot with trailingStopEnabled: true, ZERO open position -> flat/rally/pullback must NEVER trigger Trailing SL
  const noPosTrailBot: BotModel = {
    ...mockBot,
    id: 'bot_trail_no_pos',
    strategy: 'RSI_MOMENTUM',
    openPosition: null,
    activeGridOrders: [],
    config: { investmentAmount: 5000, trailingStopEnabled: true, trailingStopPercent: 1.0, rsiSellThreshold: 101 },
  };
  const t1 = evaluateBotMarketTick(noPosTrailBot, { ...mockTicker, price: 70000, sparkline: [70000, 70000, 70000, 70000] }, true, 'PAPER', { holdings: {} });
  assert.equal(t1.updatedBot.activeTrailingStopPrice, undefined, 'Must not arm Trailing SL without BUY position');
  const t2 = evaluateBotMarketTick(t1.updatedBot, { ...mockTicker, price: 72000, sparkline: [70000, 70500, 71000, 72000] }, true, 'PAPER', { holdings: {} });
  assert.equal(t2.updatedBot.activeTrailingStopPrice, undefined, 'Rally without open position must NOT arm Trailing SL');
  assert.equal(t2.executedOrders.length, 0);

  // Now with valid filled BUY position + holdings -> arms on rally, never moves down, closes WIN on pullback
  const holdings = applySpotBuyFillToHoldings({}, 'BTC', 0.05, 70000);
  const validPosBot: BotModel = {
    ...noPosTrailBot,
    openPosition: {
      id: 'pos_trail_1',
      botId: noPosTrailBot.id,
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 0.05,
      entryPrice: 70000,
      entryTotal: 3500,
      entryFee: 3.5,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_trail_entry',
      mode: 'PAPER',
    },
  };
  const armed = evaluateBotMarketTick(validPosBot, { ...mockTicker, price: 72000, sparkline: [70000, 71000, 71500, 72000] }, true, 'PAPER', { holdings });
  assert.ok(armed.updatedBot.activeTrailingStopPrice! > 70500);

  const locked = evaluateBotMarketTick(armed.updatedBot, { ...mockTicker, price: 71100, sparkline: [72000, 71600, 71300, 71100] }, true, 'PAPER', { holdings: armed.updatedHoldings });
  const exitOrd = locked.executedOrders.find((o) => o.id.includes('_trail_sl'));
  assert.ok(exitOrd, 'Trailing SL closes valid BUY position on pullback');
  assert.equal(exitOrd!.outcome, 'WIN');
  assert.ok(exitOrd!.pnl! > 0);
  assert.equal(locked.updatedBot.openPosition, null);
});

test('Test I: Daily loss counter resets cleanly on UTC calendar day change while preserving maxLossesPerDay', () => {
  const yesterdayProtection: DailyLossProtection = {
    enabled: true,
    maxLossesPerDay: 2,
    currentDayLosses: 2,
    consecutiveLosses: 2,
    consecutiveLossLimit: 2,
    autoPauseBots: true,
    lastLossDate: '2026-11-14',
    isCircuitBreakerTripped: true,
  };

  const todayDate = new Date('2026-11-15T01:00:00Z');
  const reset = normalizeDailyLossProtection(yesterdayProtection, todayDate);
  assert.equal(reset.currentDayLosses, 0, 'Daily losses must reset on new UTC calendar day');
  assert.equal(reset.consecutiveLosses, 0);
  assert.equal(reset.lastLossDate, '2026-11-15');
  assert.equal(reset.maxLossesPerDay, 2, 'Configured maxLossesPerDay must never silently increase');

  const afterOneLoss = recordLossOnProtection(yesterdayProtection, 1, todayDate);
  assert.equal(afterOneLoss.protection.currentDayLosses, 1);
  assert.equal(afterOneLoss.shouldTrip, false);
  assert.equal(afterOneLoss.protection.maxLossesPerDay, 2);
});

test('Test J: Pause and Resume preserves manual pause decisions and stores pause reasons', () => {
  const pausedBot = toggleBotManualPause(mockBot, 'PAUSED');
  assert.equal(pausedBot.status, 'PAUSED');
  assert.equal(pausedBot.pausedBy, 'USER');
  assert.ok(pausedBot.pauseReason?.includes('Manually'));

  // Circuit breaker resume must NOT resume a manually paused bot
  const afterBreakerResume = resumeCircuitBreakerBots([pausedBot], 'PAPER');
  assert.equal(afterBreakerResume[0].status, 'PAUSED', 'Manually paused bot must stay PAUSED after breaker resume');
  assert.equal(afterBreakerResume[0].pausedBy, 'USER');
});

test('Test K: Circuit breaker pauses and resumes ONLY eligible bots in the affected trading mode', () => {
  const paperRunning: BotModel = { ...mockBot, id: 'p_run', mode: 'PAPER', status: 'RUNNING' };
  const paperManualPaused: BotModel = toggleBotManualPause({ ...mockBot, id: 'p_man', mode: 'PAPER', status: 'RUNNING' }, 'PAUSED');
  const demoRunning: BotModel = { ...mockBot, id: 'd_run', mode: 'DEMO', status: 'RUNNING' };
  const liveRunning: BotModel = { ...mockBot, id: 'l_run', mode: 'LIVE', status: 'RUNNING' };

  const afterTrip = triggerCircuitBreakerOnBots(
    [paperRunning, paperManualPaused, demoRunning, liveRunning],
    'PAPER',
    'Daily limit reached (3/3 losses)'
  );

  assert.equal(afterTrip.find((b) => b.id === 'p_run')?.status, 'PAUSED');
  assert.equal(afterTrip.find((b) => b.id === 'p_run')?.pausedBy, 'CIRCUIT_BREAKER');
  assert.equal(afterTrip.find((b) => b.id === 'p_man')?.pausedBy, 'USER', 'Manual pause metadata preserved');
  assert.equal(afterTrip.find((b) => b.id === 'd_run')?.status, 'RUNNING', 'DEMO bot unaffected by PAPER circuit breaker');
  assert.equal(afterTrip.find((b) => b.id === 'l_run')?.status, 'RUNNING', 'LIVE bot unaffected by PAPER circuit breaker');

  // If DEMO bot were paused manually, PAPER resume must never touch DEMO or manual PAPER bot
  const demoManuallyPaused = toggleBotManualPause(demoRunning, 'PAUSED');
  const mixedForResume = afterTrip.map((b) => (b.id === 'd_run' ? demoManuallyPaused : b));
  const afterResume = resumeCircuitBreakerBots(mixedForResume, 'PAPER');

  assert.equal(afterResume.find((b) => b.id === 'p_run')?.status, 'RUNNING', 'Circuit-breaker paused PAPER bot resumes');
  assert.equal(afterResume.find((b) => b.id === 'p_man')?.status, 'PAUSED', 'Manual PAPER bot stays PAUSED');
  assert.equal(afterResume.find((b) => b.id === 'd_run')?.status, 'PAUSED', 'DEMO bot stays PAUSED on PAPER resume');
  assert.equal(afterResume.find((b) => b.id === 'l_run')?.status, 'RUNNING');
});

test('Test L: Duplicate market ticks and concurrent execution lock prevent duplicate orders/positions', () => {
  const rsiBot: BotModel = {
    ...mockBot,
    id: 'bot_dup_guard',
    strategy: 'RSI_MOMENTUM',
    activeGridOrders: [],
    logs: [{ id: 'log_armed', timestamp: '10:00', level: 'INFO', message: '🛡️ [TRAILING SL ARMED]' }], // logs[0] is NOT [SIGNAL BUY]
  };
  const dipTicker: CryptoTicker = {
    ...mockTicker,
    price: 69940,
    sparkline: [70200, 70150, 70100, 70050, 70000, 69940],
  };

  // Tick 1 enters 1 BUY position
  const firstTick = evaluateBotMarketTick(rsiBot, dipTicker, true, 'PAPER', { holdings: {} });
  assert.equal(firstTick.executedOrders.length, 1);

  // Even if someone simulates a closed/cleared state replaying the exact duplicate tick signature, persistent key blocks duplicate
  const replayWithClearedPos: BotModel = { ...firstTick.updatedBot, openPosition: null };
  const dupTick = evaluateBotMarketTick(replayWithClearedPos, dipTicker, true, 'PAPER', { holdings: {} });
  assert.equal(dupTick.executedOrders.length, 0, 'Duplicate tick signature must not produce duplicate order');

  // Atomic per-bot lock blocks concurrent re-entry while held
  assert.equal(acquireBotExecutionLock('bot_lock_test'), true);
  try {
    const lockedTick = evaluateBotMarketTick({ ...rsiBot, id: 'bot_lock_test' }, dipTicker, true, 'PAPER', { holdings: {} });
    assert.equal(lockedTick.executedOrders.length, 0, 'Concurrent execution while bot lock held must be skipped');
  } finally {
    releaseBotExecutionLock('bot_lock_test');
  }
});

test('Spot Hold Mode (stopLossPercent = 0) never closes MACD_CROSS / AI_ADAPTIVE at a loss on dips and exits profitably', () => {
  const holdBot: BotModel = {
    ...mockBot,
    id: 'spot_hold_macd',
    strategy: 'MACD_CROSS',
    openPosition: {
      id: 'pos_hold_1',
      botId: 'spot_hold_macd',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 10,
      entryPrice: 100,
      entryTotal: 1000,
      entryFee: 1.0,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_entry_hold_1',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 1000,
      stopLossPercent: 0,
      takeProfitPercent: 5.0,
      trailingStopEnabled: false,
    },
    activeGridOrders: [],
    processedSignalKeys: [],
  };

  const holdings: Record<string, SpotAssetBalance> = {
    BTC: {
      asset: 'BTC',
      freeQuantity: 10,
      lockedQuantity: 0,
      totalQuantity: 10,
      averageCostBasis: 100,
      remainingEntryFee: 1.0,
      available: 10,
      reserved: 0,
      averageCost: 100,
    },
  };

  // Sharp dip (-3%) + bearish EMA crossover should HOLD instead of selling at a loss
  const dipTicker: CryptoTicker = {
    ...mockTicker,
    price: 97,
    sparkline: [100, 100, 100, 99, 98, 97],
  };
  const dipResult = evaluateBotMarketTick(holdBot, dipTicker, true, 'PAPER', { holdings });
  assert.equal(dipResult.executedOrders.length, 0, 'Spot Hold (0% SL) must not sell below entry on dip');
  assert.equal(dipResult.occurredLoss, false);
  assert.ok(dipResult.updatedBot.openPosition !== null, 'Position must remain open waiting for recovery');

  // Recovery above minProfitableExitPrice (100.25) with bearish pullback sells for net profit
  const profitPullbackTicker: CryptoTicker = {
    ...mockTicker,
    price: 102,
    sparkline: [103, 105, 105, 104, 103, 102],
  };
  const exitResult = evaluateBotMarketTick(dipResult.updatedBot, profitPullbackTicker, true, 'PAPER', {
    holdings: dipResult.updatedHoldings,
  });
  assert.equal(exitResult.executedOrders.length, 1);
  assert.equal(exitResult.executedOrders[0].side, 'SELL');
  assert.equal(exitResult.occurredLoss, false);
  assert.ok(exitResult.pnlChange > 0, `Expected positive net PnL after fees, got ${exitResult.pnlChange}`);
});

test('GRID rebalancing Take-Profit guarantees >= 0.25% spread to clear 0.20% round-trip Spot fees', () => {
  const gridBot: BotModel = {
    ...mockBot,
    id: 'grid_fee_clear',
    strategy: 'GRID',
    config: {
      investmentAmount: 1000,
      gridCount: 2,
      stopLossPercent: 0,
      takeProfitPercent: 0.1, // even if tiny TP% is configured, minimum 0.25% floor applies
    },
    activeGridOrders: [
      {
        id: 'grid_buy_1',
        side: 'BUY',
        type: 'LIMIT',
        price: 100,
        amount: 5,
        total: 500,
        status: 'OPEN',
        createdAt: new Date().toISOString(),
      },
    ],
    processedSignalKeys: [],
  };

  const buyFillTicker: CryptoTicker = { ...mockTicker, price: 99.5, sparkline: [101, 100.5, 100, 99.5] };
  const buyRes = evaluateBotMarketTick(gridBot, buyFillTicker, true, 'PAPER', { holdings: {} });
  assert.equal(buyRes.executedOrders.length, 1);
  assert.equal(buyRes.executedOrders[0].side, 'BUY');

  const tpOrder = (buyRes.updatedBot.activeGridOrders || []).find(
    (o) => o.status === 'OPEN' && o.side === 'SELL'
  );
  assert.ok(tpOrder, 'Rebalancing TP SELL order should be placed');
  assert.ok(tpOrder!.price >= 100.25, `Expected TP price >= 100.25 to clear fees, got ${tpOrder!.price}`);

  const sellFillTicker: CryptoTicker = { ...mockTicker, price: tpOrder!.price + 0.05, sparkline: [100, 100.2, tpOrder!.price + 0.05] };
  const sellRes = evaluateBotMarketTick(buyRes.updatedBot, sellFillTicker, true, 'PAPER', {
    holdings: buyRes.updatedHoldings,
  });
  assert.equal(sellRes.executedOrders.length, 1);
  assert.equal(sellRes.executedOrders[0].side, 'SELL');
  assert.equal(sellRes.occurredLoss, false);
  assert.ok(sellRes.pnlChange > 0, `GRID TP exit must produce positive net profit after fees, got ${sellRes.pnlChange}`);
});

test('GRID caps per-step Take-Profit to active scalping step (<= 0.60%) even when takeProfitPercent is 3.5% and protects TP SELL on -5% dip', () => {
  const activeGridBot: BotModel = {
    ...mockBot,
    id: 'grid_scalp_step_cap',
    strategy: 'GRID',
    config: {
      investmentAmount: 5000,
      gridCount: 8,
      takeProfitPercent: 3.5,
      stopLossPercent: 0,
    },
    activeGridOrders: generateInitialGridOrders(
      { ...mockBot, strategy: 'GRID', config: { investmentAmount: 5000, gridCount: 8 } },
      70000,
      'BTC',
      0
    ),
    processedSignalKeys: [],
  };

  // Price dips slightly by -0.15% -> fills first grid BUY limit
  const dipBuyRes = evaluateBotMarketTick(
    activeGridBot,
    { ...mockTicker, price: 69900, sparkline: [70050, 70000, 69950, 69900] },
    true,
    'PAPER',
    { holdings: {} }
  );
  assert.equal(dipBuyRes.executedOrders.length, 1);
  assert.equal(dipBuyRes.executedOrders[0].side, 'BUY');
  const entryPx = dipBuyRes.updatedBot.openPosition!.entryPrice;
  const tpOrder = (dipBuyRes.updatedBot.activeGridOrders || []).find(
    (o) => o.status === 'OPEN' && o.side === 'SELL'
  );
  assert.ok(tpOrder, 'TP SELL order must exist');
  assert.ok(tpOrder!.price <= entryPx * 1.006, `Expected scalping TP <= +0.6%, got ${tpOrder!.price} vs entry ${entryPx}`);
  assert.ok(tpOrder!.price >= entryPx * 1.0025, `Expected TP >= +0.25% to clear fees, got ${tpOrder!.price}`);

  // Now simulate a sharp -5% market dip: Spot-Hold TP SELL must NOT be canceled or moved below entry!
  const crashTick = evaluateBotMarketTick(
    dipBuyRes.updatedBot,
    { ...mockTicker, price: entryPx * 0.95, sparkline: [69900, 68000, 67000, entryPx * 0.95] },
    true,
    'PAPER',
    { holdings: dipBuyRes.updatedHoldings }
  );
  assert.equal(crashTick.executedOrders.length, 0, 'Spot Hold GRID must never sell at a loss on dip');
  assert.equal(crashTick.canceledOrders.length, 0, 'Protected TP SELL must never be auto-canceled as out-of-range');
  const retainedTpSell = (crashTick.updatedBot.activeGridOrders || []).find(
    (o) => o.status === 'OPEN' && o.side === 'SELL'
  );
  assert.ok(retainedTpSell && retainedTpSell.price >= entryPx * 1.0025, 'Original profitable TP SELL must stay intact');
});

test('FUTURES_GRID, leverage > 1, and SHORT execution are blocked in Spot-only accounting while preserving audit data', () => {
  const historicalGridOrder = {
    id: 'ord_hist_fut_1',
    side: 'BUY' as const,
    type: 'LIMIT' as const,
    price: 68500,
    amount: 0.01,
    total: 685,
    status: 'FILLED' as const,
    createdAt: '2026-11-10T10:00:00Z',
    reason: 'Legacy Futures audit record',
  };

  const futuresBot: BotModel = {
    ...mockBot,
    id: 'fut_grid_1',
    strategy: 'FUTURES_GRID',
    config: {
      investmentAmount: 4000,
      gridCount: 6,
      leverage: 10,
      futuresSide: 'SHORT',
      marginType: 'ISOLATED',
      takeProfitPercent: 1.5,
      stopLossPercent: 2.0,
    },
    activeGridOrders: [historicalGridOrder],
    processedSignalKeys: [],
  };

  // Initial grid generator must NOT generate Futures grid orders
  const generated = generateInitialGridOrders(futuresBot, 70000, 'BTC', 0);
  assert.equal(generated.length, 0, 'FUTURES_GRID must not generate orders in Spot-only scope');

  // Engine evaluation must block FUTURES_GRID without touching holdings or historical orders
  const blockedFutures = evaluateBotMarketTick(futuresBot, mockTicker, true, 'PAPER', { holdings: {} });
  assert.equal(blockedFutures.executedOrders.length, 0);
  assert.equal(blockedFutures.rejectedOrders.length, 1);
  assert.equal(blockedFutures.updatedBot.config.leverage, 10, 'Legacy config preserved for audit');
  assert.equal(blockedFutures.updatedBot.activeGridOrders?.[0]?.id, 'ord_hist_fut_1', 'Legacy order history preserved');

  // Also block Spot strategies carrying leverage > 1 or SHORT direction
  const leveragedScalp: BotModel = {
    ...mockBot,
    id: 'lev_scalp_blocked',
    strategy: 'SCALP',
    config: { investmentAmount: 500, leverage: 5, futuresSide: 'SHORT' },
    activeGridOrders: [],
  };
  const eligibility = checkSpotOnlyExecutionEligibility(leveragedScalp);
  assert.equal(eligibility.allowed, false);
  const blockedLevRes = evaluateBotMarketTick(leveragedScalp, mockTicker, true, 'PAPER', { holdings: {} });
  assert.equal(blockedLevRes.executedOrders.length, 0);
  assert.equal(blockedLevRes.rejectedOrders.length, 1);
});

test('REAL_SMART_CONFLUENCE executes active BUY on dip and profitable SELL on rebound', () => {
  const confBot: BotModel = {
    ...mockBot,
    id: 'smart_conf_1',
    strategy: 'REAL_SMART_CONFLUENCE',
    activeGridOrders: [],
    config: {
      investmentAmount: 4000,
      takeProfitPercent: 2.0,
      stopLossPercent: 0,
    },
    processedSignalKeys: [],
  };

  const entryTick = evaluateBotMarketTick(
    confBot,
    { ...mockTicker, price: 69940, sparkline: [70100, 70060, 70020, 69980, 69940] },
    true,
    'PAPER',
    { holdings: {} }
  );
  assert.equal(entryTick.executedOrders.length, 1);
  assert.equal(entryTick.executedOrders[0].side, 'BUY');
  assert.ok(entryTick.updatedBot.openPosition);

  const exitTick = evaluateBotMarketTick(
    entryTick.updatedBot,
    { ...mockTicker, price: 70280, sparkline: [69940, 70040, 70140, 70220, 70280] },
    true,
    'PAPER',
    { holdings: entryTick.updatedHoldings }
  );
  assert.equal(exitTick.executedOrders.length, 1);
  assert.equal(exitTick.executedOrders[0].side, 'SELL');
  assert.equal(exitTick.occurredLoss, false);
  assert.ok(exitTick.pnlChange > 0, `Expected positive profit from REAL_SMART_CONFLUENCE exit, got ${exitTick.pnlChange}`);
});

function buildSyntheticCandles(closes: number[]): Candle[] {
  const start = Date.now() - closes.length * 300_000;
  return closes.map((close, idx) => {
    const prev = idx > 0 ? closes[idx - 1] : close;
    return {
      timestamp: start + idx * 300_000,
      open: prev,
      high: Math.max(prev, close) * 1.002,
      low: Math.min(prev, close) * 0.998,
      close,
      volume: 120 + (idx % 5) * 20,
    };
  });
}

test('Real 5m OHLCV chartAnalysis drives REAL_SMART_CONFLUENCE BUY & fee-safe SELL with analysisSummary', () => {
  // Construct 50 real-format 5m candles forming a bottom and bullish EMA/MACD reversal
  const downtrend = Array.from({ length: 34 }, (_, i) => 70600 - i * 20);
  const recovery = Array.from({ length: 16 }, (_, i) => 69920 + i * 32);
  const candles = buildSyntheticCandles([...downtrend, ...recovery]);
  const bullishChart: RealMarketAnalysisResult = analyzeRealMarket({
    symbol: 'BTC/USDT',
    timeframe: '5m',
    candles,
  });

  const flatSparklineTicker: CryptoTicker = {
    ...mockTicker,
    price: 70000,
    sparkline: [70000, 70000, 70000, 70000], // Deliberately neutral sparkline so only real OHLCV chartAnalysis triggers entry
  };

  const bot: BotModel = {
    ...mockBot,
    id: 'chart_conf_1',
    strategy: 'REAL_SMART_CONFLUENCE',
    mode: 'DEMO',
    activeGridOrders: [],
    config: { investmentAmount: 4000, takeProfitPercent: 2.0, stopLossPercent: 0 },
    processedSignalKeys: [],
  };

  const entryRes = evaluateBotMarketTick(bot, flatSparklineTicker, true, 'DEMO', {
    holdings: {},
    chartAnalysis: bullishChart,
  });
  assert.equal(entryRes.executedOrders.length, 1);
  assert.equal(entryRes.executedOrders[0].side, 'BUY');
  assert.ok(entryRes.executedOrders[0].analysisSummary?.includes('5m Candles'), 'Order must include 5m Candles analysisSummary');
  assert.ok(entryRes.executedOrders[0].reason?.includes('5m Candle Confluence'), 'Order reason must cite 5m Candle Confluence');
  assert.ok(entryRes.updatedBot.openPosition);

  // Overbought candle snapshot while price hasn't cleared 0.25% fee floor -> MUST hold (no loss sell)
  const overboughtCandles = buildSyntheticCandles(
    Array.from({ length: 50 }, (_, i) => 69500 + i * 25)
  );
  const overboughtChart = analyzeRealMarket({
    symbol: 'BTC/USDT',
    timeframe: '5m',
    candles: overboughtCandles,
  });

  const prematureExit = evaluateBotMarketTick(
    entryRes.updatedBot,
    { ...mockTicker, price: 70050, sparkline: [70000, 70020, 70040, 70050] },
    true,
    'DEMO',
    {
      holdings: entryRes.updatedHoldings,
      chartAnalysis: overboughtChart,
    }
  );
  assert.equal(prematureExit.executedOrders.length, 0, 'Spot fee floor must block premature chart SELL below +0.25%');

  // Price rebounds cleanly above +0.25% fee floor -> executes profitable SELL with analysisSummary
  const profitExit = evaluateBotMarketTick(
    entryRes.updatedBot,
    { ...mockTicker, price: 70250, sparkline: [70050, 70120, 70190, 70250] },
    true,
    'DEMO',
    {
      holdings: entryRes.updatedHoldings,
      chartAnalysis: overboughtChart,
    }
  );
  assert.equal(profitExit.executedOrders.length, 1);
  assert.equal(profitExit.executedOrders[0].side, 'SELL');
  assert.equal(profitExit.occurredLoss, false);
  assert.ok(profitExit.pnlChange > 0);
  assert.ok(profitExit.executedOrders[0].analysisSummary?.includes('RSI(14)'));
});

test('Real 5m OHLCV chartAnalysis drives RSI_MOMENTUM & MACD_CROSS entries on flat sparkline', () => {
  // Oversold RSI(14) candles -> triggers RSI_MOMENTUM BUY
  const oversoldCandles = buildSyntheticCandles(
    Array.from({ length: 50 }, (_, i) => 100 - i * 0.4)
  );
  const oversoldChart = analyzeRealMarket({
    symbol: 'SOL/USDT',
    timeframe: '5m',
    candles: oversoldCandles,
  });
  assert.ok(oversoldChart.indicators.rsi14 <= 40, `Expected oversold RSI14 <= 40, got ${oversoldChart.indicators.rsi14}`);

  const rsiBot: BotModel = {
    ...mockBot,
    id: 'chart_rsi_1',
    pair: 'SOL/USDT',
    strategy: 'RSI_MOMENTUM',
    activeGridOrders: [],
    config: { investmentAmount: 3000, takeProfitPercent: 2.0, stopLossPercent: 0 },
    processedSignalKeys: [],
  };

  const rsiBuy = evaluateBotMarketTick(
    rsiBot,
    { ...mockTicker, symbol: 'SOL/USDT', baseAsset: 'SOL', price: 80.4, sparkline: [80.4, 80.4, 80.4, 80.4] },
    true,
    'PAPER',
    { holdings: {}, chartAnalysis: oversoldChart }
  );
  assert.equal(rsiBuy.executedOrders.length, 1);
  assert.equal(rsiBuy.executedOrders[0].side, 'BUY');
  assert.ok(rsiBuy.executedOrders[0].reason?.includes('5m Chart RSI(14)'));

  // Bullish MACD reversal candles -> triggers MACD_CROSS BUY
  const baseDown = Array.from({ length: 35 }, (_, i) => 100 - i * 0.3);
  const macdReversal = Array.from({ length: 15 }, (_, i) => 89.5 + i * 0.65);
  const macdChart = analyzeRealMarket({
    symbol: 'SOL/USDT',
    timeframe: '5m',
    candles: buildSyntheticCandles([...baseDown, ...macdReversal]),
  });

  const macdBot: BotModel = {
    ...mockBot,
    id: 'chart_macd_1',
    pair: 'SOL/USDT',
    strategy: 'MACD_CROSS',
    activeGridOrders: [],
    config: { investmentAmount: 3000, takeProfitPercent: 2.0, stopLossPercent: 0 },
    processedSignalKeys: [],
  };

  const macdBuy = evaluateBotMarketTick(
    macdBot,
    { ...mockTicker, symbol: 'SOL/USDT', baseAsset: 'SOL', price: 98.6, sparkline: [98.6, 98.6, 98.6, 98.6] },
    true,
    'LIVE',
    { holdings: {}, chartAnalysis: macdChart }
  );
  assert.equal(macdBuy.executedOrders.length, 1);
  assert.equal(macdBuy.executedOrders[0].side, 'BUY');
  assert.ok(macdBuy.executedOrders[0].reason?.includes('5m Chart MACD Cross'));
  assert.ok(macdBuy.executedOrders[0].analysisSummary?.includes('EMA9>EMA21'));
});

test('Trailing SL arms only above fee cushion and locks >= +0.30% gross profit (never -0.10% fee loss)', () => {
  const holdings = applySpotBuyFillToHoldings({}, 'BTC', 0.1, 10000, 1.0);
  const trailBot: BotModel = {
    ...mockBot,
    id: 'bot_fee_safe_trail',
    strategy: 'RSI_MOMENTUM',
    activeGridOrders: [],
    openPosition: {
      id: 'pos_trail_fee_1',
      botId: 'bot_fee_safe_trail',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 0.1,
      entryPrice: 10000,
      entryTotal: 1000,
      entryFee: 1.0,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_t_1',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 1000,
      trailingStopEnabled: true,
      trailingStopPercent: 0.6,
      stopLossPercent: 0,
      rsiSellThreshold: 101,
    },
  };

  // At +0.45%, Trailing SL must NOT arm yet (needs >= +0.60% activation)
  const smallBounce = evaluateBotMarketTick(
    trailBot,
    { ...mockTicker, price: 10045, sparkline: [10000, 10015, 10030, 10045] },
    true,
    'PAPER',
    { holdings }
  );
  assert.equal(smallBounce.updatedBot.activeTrailingStopPrice, undefined);

  // At +0.70% peak, Trailing SL arms with floor >= entry * 1.003 (10030)
  const armed = evaluateBotMarketTick(
    smallBounce.updatedBot,
    { ...mockTicker, price: 10070, sparkline: [10045, 10055, 10065, 10070] },
    true,
    'PAPER',
    { holdings: smallBounce.updatedHoldings }
  );
  assert.ok(
    (armed.updatedBot.activeTrailingStopPrice || 0) >= 10030,
    `Expected fee-safe floor >= 10030, got ${armed.updatedBot.activeTrailingStopPrice}`
  );

  // Pullback to 10030 triggers profit lock and yields POSITIVE net PnL after fees
  const exited = evaluateBotMarketTick(
    armed.updatedBot,
    { ...mockTicker, price: 10030, sparkline: [10070, 10055, 10040, 10030] },
    true,
    'PAPER',
    { holdings: armed.updatedHoldings }
  );
  assert.equal(exited.executedOrders.length, 1);
  assert.equal(exited.executedOrders[0].outcome, 'WIN');
  assert.equal(exited.occurredLoss, false);
  assert.ok(exited.pnlChange > 0, `Expected positive net PnL after 0.20% fees, got ${exited.pnlChange}`);
});

test('SCALP strategy blocks losing indicator exits below minProfitableExitPrice and takes net profit above fees', () => {
  const holdings = applySpotBuyFillToHoldings({}, 'BTC', 1, 100, 0.1);
  const scalpBot: BotModel = {
    ...mockBot,
    id: 'bot_scalp_profit_guard',
    strategy: 'SCALP',
    activeGridOrders: [],
    openPosition: {
      id: 'pos_scalp_1',
      botId: 'bot_scalp_profit_guard',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 1,
      entryPrice: 100,
      entryTotal: 100,
      entryFee: 0.1,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_scalp_1',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 100,
      takeProfitPercent: 1.0,
      stopLossPercent: 0,
      trailingStopEnabled: false,
    },
  };

  // Underwater tick with high RSI / positive short-term bounce still below entryPrice * 1.0028 -> must HOLD
  const underwaterHold = evaluateBotMarketTick(
    scalpBot,
    { ...mockTicker, price: 99.8, sparkline: [98.0, 98.5, 99.0, 99.4, 99.8] },
    true,
    'PAPER',
    { holdings }
  );
  assert.equal(underwaterHold.executedOrders.length, 0, 'SCALP must NOT sell at a loss when below fee floor');
  assert.equal(underwaterHold.occurredLoss, false);
  assert.ok(underwaterHold.updatedBot.openPosition !== null);

  // Rebound above +0.55% triggers profitable SCALP exit
  const winExit = evaluateBotMarketTick(
    underwaterHold.updatedBot,
    { ...mockTicker, price: 100.6, sparkline: [99.8, 100.1, 100.3, 100.5, 100.6] },
    true,
    'PAPER',
    { holdings: underwaterHold.updatedHoldings }
  );
  assert.equal(winExit.executedOrders.length, 1);
  assert.equal(winExit.executedOrders[0].outcome, 'WIN');
  assert.equal(winExit.occurredLoss, false);
  assert.ok(winExit.pnlChange > 0);
});

test('MACD_CROSS with SL > 0 does not exit prematurely before SL on minor dips and resets consecutiveLosses on win', () => {
  const holdings = applySpotBuyFillToHoldings({}, 'BTC', 1, 100, 0.1);
  const macdBot: BotModel = {
    ...mockBot,
    id: 'bot_macd_no_premature_sl',
    strategy: 'MACD_CROSS',
    activeGridOrders: [],
    openPosition: {
      id: 'pos_macd_1',
      botId: 'bot_macd_no_premature_sl',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 1,
      entryPrice: 100,
      entryTotal: 100,
      entryFee: 0.1,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_m_1',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 100,
      stopLossPercent: 3.0,
      takeProfitPercent: 2.0,
      trailingStopEnabled: false,
    },
  };

  // Bearish tick (-1.0%, well above -3.0% SL) must HOLD instead of dumping prematurely at -1%
  const dipHold = evaluateBotMarketTick(
    macdBot,
    { ...mockTicker, price: 99.0, sparkline: [101, 100.5, 100, 99.5, 99.2, 99.0] },
    true,
    'PAPER',
    { holdings }
  );
  assert.equal(dipHold.executedOrders.length, 0, 'Must hold above configured -3.0% SL');

  const protAfterWin = recordWinOnProtection({
    enabled: true,
    maxLossesPerDay: 3,
    currentDayLosses: 1,
    consecutiveLosses: 2,
    consecutiveLossLimit: 3,
    autoPauseBots: true,
    isCircuitBreakerTripped: false,
    lastLossDate: new Date().toISOString().split('T')[0],
  });
  assert.equal(protAfterWin.consecutiveLosses, 0);
  assert.equal(protAfterWin.currentDayLosses, 1);
});

test('Shared wallet higher averageCostBasis blocks blended-loss exits on Trailing SL, Signal exits, and Grid TP', () => {
  // Wallet already bought 1 BTC at $105 earlier; blended holdings avgCostBasis = 102.50 even though bot position entryPrice = 100
  let holdings = applySpotBuyFillToHoldings({}, 'BTC', 1, 105, 0.105);
  holdings = applySpotBuyFillToHoldings(holdings, 'BTC', 1, 100, 0.1);
  // blended averageCostBasis = 102.50

  const botWithHigherWalletBasis: BotModel = {
    ...mockBot,
    id: 'bot_blended_basis_guard',
    strategy: 'SCALP',
    activeGridOrders: [],
    openPosition: {
      id: 'pos_blend_1',
      botId: 'bot_blended_basis_guard',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 1,
      entryPrice: 100,
      entryTotal: 100,
      entryFee: 0.1,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_blend_1',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 100,
      takeProfitPercent: 1.0,
      stopLossPercent: 0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
    },
  };

  // Price hits $101.20 (+1.2% above pos.entryPrice, but STILL below blended avgCostBasis $102.50!) -> MUST HOLD
  const wouldLoseIfSold = evaluateBotMarketTick(
    botWithHigherWalletBasis,
    { ...mockTicker, price: 101.2, sparkline: [100, 100.5, 100.9, 101.2] },
    true,
    'PAPER',
    { holdings }
  );
  assert.equal(wouldLoseIfSold.executedOrders.length, 0, 'Must hold when price < wallet blended averageCostBasis');
  assert.equal(wouldLoseIfSold.occurredLoss, false);

  // Price rises cleanly above blended basis * 1.0055 (~$103.10) -> MUST close with positive WIN
  const cleanProfitExit = evaluateBotMarketTick(
    wouldLoseIfSold.updatedBot,
    { ...mockTicker, price: 103.5, sparkline: [101.2, 102.0, 102.8, 103.5] },
    true,
    'PAPER',
    { holdings: wouldLoseIfSold.updatedHoldings }
  );
  assert.equal(cleanProfitExit.executedOrders.length, 1);
  assert.equal(cleanProfitExit.executedOrders[0].outcome, 'WIN');
  assert.equal(cleanProfitExit.occurredLoss, false);
  assert.ok(cleanProfitExit.pnlChange > 0, `Expected positive net profit above blended basis, got ${cleanProfitExit.pnlChange}`);

  // Grid TP order parked below wallet cost basis must re-anchor upward instead of filling at a loss
  const legacyGridBot: BotModel = {
    ...mockBot,
    id: 'bot_grid_below_cost_guard',
    strategy: 'GRID',
    openPosition: botWithHigherWalletBasis.openPosition,
    config: { investmentAmount: 200, gridCount: 4, stopLossPercent: 0, takeProfitPercent: 1.0 },
    activeGridOrders: [
      {
        id: 'ord_legacy_low_sell',
        side: 'SELL',
        type: 'TAKE_PROFIT',
        price: 101.0,
        amount: 1,
        total: 101.0,
        status: 'OPEN',
        createdAt: new Date().toISOString(),
      },
    ],
  };

  const gridGuardRes = evaluateBotMarketTick(
    legacyGridBot,
    { ...mockTicker, price: 101.5, sparkline: [100, 101, 101.5] },
    true,
    'PAPER',
    { holdings }
  );
  assert.equal(gridGuardRes.executedOrders.length, 0, 'Grid TP SELL below blended cost basis must NOT execute at a loss');
  const adjustedSell = (gridGuardRes.updatedBot.activeGridOrders || []).find((o) => o.id === 'ord_legacy_low_sell');
  assert.ok(adjustedSell && adjustedSell.price > 102.5, 'Grid TP SELL must shift safely above blended cost basis');
});

// ---------------------------------------------------------------------------
// AUVYQ STEP 2 AUTOMATED REGRESSION SUITE (Requirements 9.1 - 9.9, 9.13 - 9.14)
// ---------------------------------------------------------------------------

test('Step 2 Req 1 & 2 & 3: Fee-aware trailing floor (>0.25%), round-trip fees, and slippage-aware net PnL', () => {
  const threshold = calculateFeeAwareTrailingThreshold({
    entryPrice: 10000,
    trailingStopPercent: 0.6,
    profitBufferPercent: 0.07,
    estimatedSlippagePercent: 0.03,
    feeRate: 0.001,
  });
  assert.ok(threshold.minGrossExitPct > 0.0025, `Default min gross threshold must exceed 0.25%, got ${threshold.minGrossExitPct}`);
  assert.ok(threshold.minProfitLockFloor >= 10030, `Floor ${threshold.minProfitLockFloor} must sit above round-trip fees + slippage + buffer`);
  assert.ok(threshold.activationPrice > threshold.minProfitLockFloor);

  // Check estimateSpotNetExitPnl with entry + exit fees & slippage
  const marginalEstimate = estimateSpotNetExitPnl({
    entryPrice: 10000,
    exitPrice: 10022, // +0.22% gross: slightly above 0.20% fees, BUT negative after 0.05% slippage!
    quantity: 1,
    entryFee: 10,
    estimatedSlippagePercent: 0.05,
    feeRate: 0.001,
  });
  assert.ok(
    marginalEstimate.estimatedNetPnl < 0,
    `Expected negative estimated net PnL after slippage + 2 fees, got ${marginalEstimate.estimatedNetPnl}`
  );

  // SCALP exit blocked at $100.22 when estimatedSlippagePercent = 0.05% renders net PnL negative
  const holdings = applySpotBuyFillToHoldings({}, 'BTC', 1, 100, 0.1);
  const slippageBot: BotModel = {
    ...mockBot,
    id: 'bot_slippage_guard',
    strategy: 'SCALP',
    activeGridOrders: [],
    openPosition: {
      id: 'pos_slip_1',
      botId: 'bot_slippage_guard',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 1,
      entryPrice: 100,
      entryTotal: 100,
      entryFee: 0.1,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_slip_1',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 100,
      takeProfitPercent: 0.22,
      stopLossPercent: 0,
      trailingStopEnabled: false,
      estimatedSlippagePercent: 0.05,
    },
  };
  const blockedBySlippage = evaluateBotMarketTick(
    slippageBot,
    { ...mockTicker, price: 100.22, sparkline: [100, 100.1, 100.18, 100.22], timestamp: Date.now(), source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings }
  );
  assert.equal(blockedBySlippage.executedOrders.length, 0, 'Must not trigger normal profit exit when slippage pushes net PnL negative');
});

test('Step 2 Req 4 & 5: SCALP blocks losing RSI/score exits while Emergency Stop-Loss & Max Drawdown still execute', () => {
  const holdings = applySpotBuyFillToHoldings({}, 'BTC', 1, 100, 0.1);
  const scalpWithRiskSL: BotModel = {
    ...mockBot,
    id: 'bot_scalp_sl_priority',
    strategy: 'SCALP',
    activeGridOrders: [],
    openPosition: {
      id: 'pos_scalp_sl',
      botId: 'bot_scalp_sl_priority',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 1,
      entryPrice: 100,
      entryTotal: 100,
      entryFee: 0.1,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_sc_sl',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 100,
      takeProfitPercent: 1.0,
      stopLossPercent: 3.0,
      trailingStopEnabled: false,
    },
  };

  // Mild drop (-1.0%, above -3.0% SL) with negative net PnL must NOT exit via SCALP indicator
  const holdRes = evaluateBotMarketTick(
    scalpWithRiskSL,
    { ...mockTicker, price: 99.0, sparkline: [97.5, 98.0, 98.4, 98.8, 99.0], timestamp: Date.now(), source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings }
  );
  assert.equal(holdRes.executedOrders.length, 0, 'SCALP must not sell at -1.0% loss on RSI/deviation signal');

  // Hard drop past configured -3.0% SL ($96.80) MUST trigger Emergency Stop-Loss tagged [RISK PROTECTION]
  const slRes = evaluateBotMarketTick(
    holdRes.updatedBot,
    { ...mockTicker, price: 96.8, sparkline: [99.0, 98.0, 97.2, 96.8], timestamp: Date.now(), source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings: holdRes.updatedHoldings }
  );
  assert.equal(slRes.executedOrders.length, 1);
  assert.equal(slRes.executedOrders[0].type, 'STOP_LOSS');
  assert.equal(slRes.occurredLoss, true);
  assert.ok(slRes.executedOrders[0].reason?.includes('[RISK PROTECTION]'), 'Risk exit must explicitly record [RISK PROTECTION]');

  // Also verify emergency maxDrawdownPercent works when stopLossPercent === 0
  const ddHoldings = applySpotBuyFillToHoldings({}, 'BTC', 1, 100, 0.1);
  const drawdownBot: BotModel = {
    ...scalpWithRiskSL,
    id: 'bot_max_dd_guard',
    config: {
      investmentAmount: 100,
      takeProfitPercent: 1.5,
      stopLossPercent: 0,
      maxDrawdownPercent: 5.0,
      trailingStopEnabled: false,
    },
  };
  const ddExit = evaluateBotMarketTick(
    drawdownBot,
    { ...mockTicker, price: 94.5, sparkline: [100, 98, 96, 94.5], timestamp: Date.now(), source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings: ddHoldings }
  );
  assert.equal(ddExit.executedOrders.length, 1);
  assert.equal(ddExit.executedOrders[0].type, 'STOP_LOSS');
  assert.ok(ddExit.executedOrders[0].reason?.includes('Max Drawdown'));
});

test('Step 2 Req 6: MACD_CROSS, AI_ADAPTIVE, and REAL_SMART_CONFLUENCE require bearish confirmation & tag [STRATEGY SIGNAL]', () => {
  const downtrend = Array.from({ length: 34 }, (_, i) => 104 - i * 0.1);
  const weakBearishTail = Array.from({ length: 16 }, (_, i) => 100.6 - i * 0.25);
  const bearishChart = analyzeRealMarket({
    symbol: 'BTC/USDT',
    timeframe: '5m',
    candles: buildSyntheticCandles([...downtrend, ...weakBearishTail]),
  });
  // Force bearish score below -22 with SELL verdict to isolate confirmation counter
  const confirmedBearChart: RealMarketAnalysisResult = {
    ...bearishChart,
    overallScore: -35,
    verdict: 'SELL',
    indicators: {
      ...bearishChart.indicators,
      macdCrossover: 'BEARISH_CROSS',
      macdHistogram: -0.25,
      ema9: 99.8,
      ema21: 100.2,
      rsi14: 48,
    },
  };

  for (const strat of ['MACD_CROSS', 'AI_ADAPTIVE', 'REAL_SMART_CONFLUENCE'] as const) {
    const holdings = applySpotBuyFillToHoldings({}, 'BTC', 1, 100, 0.1);
    const bot: BotModel = {
      ...mockBot,
      id: `bot_confirm_${strat}`,
      strategy: strat,
      activeGridOrders: [],
      bearishConfirmationCount: 0,
      openPosition: {
        id: `pos_confirm_${strat}`,
        botId: `bot_confirm_${strat}`,
        symbol: 'BTC/USDT',
        baseAsset: 'BTC',
        quoteAsset: 'USDT',
        quantity: 1,
        entryPrice: 100,
        entryTotal: 100,
        entryFee: 0.1,
        openedAt: new Date().toISOString(),
        entryOrderId: `ord_confirm_${strat}`,
        mode: 'PAPER',
      },
      config: {
        investmentAmount: 100,
        takeProfitPercent: 5.0, // Keep high so strategy bearish confirmation handles exit at +0.38%
        stopLossPercent: 0,
        trailingStopEnabled: false,
        bearishConfirmationTicks: 2,
        bearishExitMinScore: -22,
      },
    };

    const nowTs = Date.now();
    // Tick 1: Single bearish signal above fee cushion (+0.38%) must increment confirmation counter and HOLD
    const tick1 = evaluateBotMarketTick(
      bot,
      { ...mockTicker, price: 100.38, sparkline: [100, 100.15, 100.28, 100.38], timestamp: nowTs, source: 'BINANCE_LIVE' },
      true,
      'PAPER',
      { holdings, chartAnalysis: confirmedBearChart, now: new Date(nowTs) }
    );
    assert.equal(tick1.executedOrders.length, 0, `${strat} must NOT close on a single bearish tick`);
    assert.equal(tick1.updatedBot.bearishConfirmationCount, 1);

    // Tick 2: Second consecutive confirmed bearish tick exits cleanly with [STRATEGY SIGNAL] tag
    const tick2 = evaluateBotMarketTick(
      tick1.updatedBot,
      { ...mockTicker, price: 100.38, sparkline: [100.3, 100.34, 100.36, 100.38], timestamp: nowTs + 5000, source: 'BINANCE_LIVE' },
      true,
      'PAPER',
      { holdings: tick1.updatedHoldings, chartAnalysis: confirmedBearChart, now: new Date(nowTs + 5000) }
    );
    assert.equal(tick2.executedOrders.length, 1, `${strat} should close on 2nd confirmed bearish tick`);
    assert.ok(tick2.pnlChange > 0);
    assert.ok(tick2.executedOrders[0].reason?.includes('[STRATEGY SIGNAL]'));
  }
});

test('Step 2 Req 7 & 8: Duplicate signals/cooldown, stale quotes, invalid prices, and synthetic sparklines are rejected', () => {
  const baseBot: BotModel = {
    ...mockBot,
    id: 'bot_dedupe_stale',
    strategy: 'REAL_SMART_CONFLUENCE',
    activeGridOrders: [],
    config: {
      investmentAmount: 1000,
      signalCooldownMs: 30_000,
      maxPriceAgeMs: 15_000,
      stopLossPercent: 0,
    },
    processedSignalKeys: [],
  };

  const nowMs = 1_760_000_000_000;

  // 1. Stale quote (40s old > 15s maxPriceAgeMs) must reject
  const staleRes = evaluateBotMarketTick(
    baseBot,
    { ...mockTicker, price: 69940, sparkline: [70100, 70060, 70020, 69980, 69940], timestamp: nowMs - 40_000, source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings: {}, now: new Date(nowMs) }
  );
  assert.equal(staleRes.executedOrders.length, 0, 'Stale quote must not execute trade');

  // 2. Synthetic/Fallback scanner quote must NOT trigger BUY entry
  const synthRes = evaluateBotMarketTick(
    baseBot,
    { ...mockTicker, price: 69940, sparkline: [70100, 70060, 70020, 69980, 69940], timestamp: nowMs, source: 'SYNTHETIC', isSynthetic: true },
    true,
    'PAPER',
    { holdings: {}, now: new Date(nowMs) }
  );
  assert.equal(synthRes.executedOrders.length, 0, 'Synthetic sparkline quote must not open BUY trade');

  // 3. Duplicate market event timestamp + cooldown check after closing trade
  const buyEventTs = nowMs;
  const freshRes1 = evaluateBotMarketTick(
    baseBot,
    { ...mockTicker, price: 69940, sparkline: [70100, 70060, 70020, 69980, 69940], timestamp: buyEventTs, source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings: {}, now: new Date(nowMs) }
  );
  assert.equal(freshRes1.executedOrders.length, 1);

  // Close position with profit at nowMs + 5000, then immediately try buying again at nowMs + 6000 (within 30s cooldown)
  const closedRes = evaluateBotMarketTick(
    freshRes1.updatedBot,
    { ...mockTicker, price: 70400, sparkline: [69940, 70100, 70250, 70400], timestamp: nowMs + 5000, source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings: freshRes1.updatedHoldings, now: new Date(nowMs + 5000) }
  );
  assert.equal(closedRes.executedOrders.length, 1);
  assert.equal(closedRes.updatedBot.openPosition, null);

  const cooldownBlocked = evaluateBotMarketTick(
    closedRes.updatedBot,
    { ...mockTicker, price: 69900, sparkline: [70400, 70200, 70050, 69900], timestamp: nowMs + 6000, source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings: closedRes.updatedHoldings, now: new Date(nowMs + 6000) }
  );
  assert.equal(cooldownBlocked.executedOrders.length, 0, 'Duplicate signal inside 30s cooldown must be prevented');
});

test('Step 2 Req 9: Grid preserves lower BUY levels, avoids pump chasing, and keeps >15 inactive order history intact', () => {
  const historicalOrders = Array.from({ length: 18 }, (_, i) => ({
    id: `ord_old_${i}`,
    side: (i % 2 === 0 ? 'BUY' : 'SELL') as 'BUY' | 'SELL',
    type: 'LIMIT' as const,
    price: 68000 + i * 50,
    amount: 0.01,
    total: 680,
    status: 'FILLED' as const,
    createdAt: `09:${String(i).padStart(2, '0')}:00`,
  }));
  const lowerBuyOrder = {
    id: 'ord_lower_keep_1',
    side: 'BUY' as const,
    type: 'LIMIT' as const,
    price: 68500,
    amount: 0.01,
    total: 685,
    status: 'OPEN' as const,
    createdAt: '10:00:00',
  };
  const gridBot: BotModel = {
    ...mockBot,
    id: 'bot_grid_history_preserve',
    strategy: 'GRID',
    config: { investmentAmount: 4000, lowerPrice: 68000, upperPrice: 72000, gridCount: 6, stopLossPercent: 0 },
    activeGridOrders: [...historicalOrders, lowerBuyOrder],
  };

  // Price pumps to 71000 while valid lower BUY 68500 sits inside configured [68000, 72000] band
  const tickRes = evaluateBotMarketTick(
    gridBot,
    { ...mockTicker, price: 71000, sparkline: [70000, 70500, 71000], timestamp: Date.now(), source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings: {} }
  );
  const keptBuy = (tickRes.updatedBot.activeGridOrders || []).find((o) => o.id === 'ord_lower_keep_1');
  assert.ok(keptBuy && keptBuy.status === 'OPEN', 'Valid lower BUY level inside grid band must NOT be canceled to chase pump');
  const retainedHistorical = (tickRes.updatedBot.activeGridOrders || []).filter((o) => o.status === 'FILLED');
  assert.equal(retainedHistorical.length, 18, 'Inactive historical Grid orders must NOT be truncated beyond 15');
});

test('Step 2 Req 13 & 14: Consecutive losses trigger safety pause at 3, keep daily losses separate, and reset streak on win', () => {
  let prot: DailyLossProtection = normalizeDailyLossProtection({
    enabled: true,
    maxLossesPerDay: 5,
    currentDayLosses: 0,
    consecutiveLosses: 0,
    consecutiveLossLimit: 3,
    autoPauseBots: true,
    lastLossDate: new Date().toISOString().split('T')[0],
    isCircuitBreakerTripped: false,
  });

  // 2 consecutive losses -> streak = 2, dayLosses = 2, not tripped yet
  let res = recordLossOnProtection(prot, 1);
  assert.equal(res.shouldTrip, false);
  res = recordLossOnProtection(res.protection, 1);
  assert.equal(res.protection.consecutiveLosses, 2);
  assert.equal(res.protection.currentDayLosses, 2);
  assert.equal(res.shouldTrip, false);

  // Profitable trade resets consecutiveLosses to 0 while keeping currentDayLosses = 2
  prot = recordWinOnProtection(res.protection);
  assert.equal(prot.consecutiveLosses, 0);
  assert.equal(prot.currentDayLosses, 2);

  // Now 3 consecutive losses -> triggers pause even when maxLossesPerDay > currentDayLosses (or at limit 5)
  prot = { ...prot, maxLossesPerDay: 10 };
  res = recordLossOnProtection(prot, 1);
  assert.equal(res.shouldTrip, false);
  res = recordLossOnProtection(res.protection, 1);
  assert.equal(res.shouldTrip, false);
  res = recordLossOnProtection(res.protection, 1);
  assert.equal(res.protection.consecutiveLosses, 3);
  assert.equal(res.protection.currentDayLosses, 5);
  assert.equal(res.shouldTrip, true, '3 consecutive losing trades must trigger safety pause');
  assert.ok(res.tripReason?.includes('consecutive'));
});

test('Spot Confluence & MACD bots block falling-knife BUY entries on confirmed bearish breakdown and let trailing winners run', () => {
  const downtrend = Array.from({ length: 50 }, (_, i) => 120 - i * 0.45);
  const baseChart = analyzeRealMarket({
    symbol: 'SOL/USDT',
    timeframe: '5m',
    candles: buildSyntheticCandles(downtrend),
  });
  const fallingKnifeChart: RealMarketAnalysisResult = {
    ...baseChart,
    overallScore: -32,
    verdict: 'SELL',
    candlestickPatterns: [],
    indicators: {
      ...baseChart.indicators,
      rsi14: 38,
      ema9: 98.2,
      ema21: 100.5,
      macdHistogram: -0.35,
      macdCrossover: 'NONE',
      bollingerPercentB: 0.15,
      score: -28,
    },
  };

  for (const strat of ['REAL_SMART_CONFLUENCE', 'MACD_CROSS'] as const) {
    const bot: BotModel = {
      ...mockBot,
      id: `bot_no_knife_${strat}`,
      pair: 'SOL/USDT',
      strategy: strat,
      activeGridOrders: [],
      config: { investmentAmount: 1000, takeProfitPercent: 2.0, stopLossPercent: 0, trailingStopEnabled: true },
      processedSignalKeys: [],
    };
    const res = evaluateBotMarketTick(
      bot,
      { ...mockTicker, symbol: 'SOL/USDT', baseAsset: 'SOL', price: 98.0, sparkline: [98.0, 98.0, 98.0, 98.0], timestamp: Date.now(), source: 'BINANCE_LIVE' },
      true,
      'PAPER',
      { holdings: {}, chartAnalysis: fallingKnifeChart }
    );
    assert.equal(res.executedOrders.length, 0, `${strat} must NOT buy into confirmed bearish breakdown`);
  }

  // Verify trailing-enabled Confluence bot holds past +0.60% instead of dumping early at +0.55%, then exits near +2.0% TP
  const holdings = applySpotBuyFillToHoldings({}, 'SOL', 10, 100, 1.0);
  const trailingRunnerBot: BotModel = {
    ...mockBot,
    id: 'bot_let_winners_run',
    pair: 'SOL/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    activeGridOrders: [],
    openPosition: {
      id: 'pos_runner_1',
      botId: 'bot_let_winners_run',
      symbol: 'SOL/USDT',
      baseAsset: 'SOL',
      quoteAsset: 'USDT',
      quantity: 10,
      entryPrice: 100,
      entryTotal: 1000,
      entryFee: 1.0,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_runner_1',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 1000,
      takeProfitPercent: 2.0,
      stopLossPercent: 0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
    },
    processedSignalKeys: [],
  };

  const healthyBullChart: RealMarketAnalysisResult = {
    ...baseChart,
    overallScore: 28,
    verdict: 'BUY',
    candlestickPatterns: [],
    indicators: {
      ...baseChart.indicators,
      rsi14: 63, // Previously triggered early quick-exit at >= 62; now holds for larger TP/trailing run
      ema9: 101.2,
      ema21: 100.1,
      macdHistogram: 0.25,
      macdCrossover: 'NONE',
      bollingerPercentB: 0.72,
      score: 25,
    },
  };

  const earlyHold = evaluateBotMarketTick(
    trailingRunnerBot,
    { ...mockTicker, symbol: 'SOL/USDT', baseAsset: 'SOL', price: 100.7, sparkline: [100, 100.3, 100.5, 100.7], timestamp: Date.now(), source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings, chartAnalysis: healthyBullChart }
  );
  assert.equal(earlyHold.executedOrders.length, 0, 'Trailing-enabled 2.0% TP Spot bot should hold past +0.70% while bullish');

  const fullTpExit = evaluateBotMarketTick(
    earlyHold.updatedBot,
    { ...mockTicker, symbol: 'SOL/USDT', baseAsset: 'SOL', price: 102.1, sparkline: [100.7, 101.2, 101.7, 102.1], timestamp: Date.now() + 5000, source: 'BINANCE_LIVE' },
    true,
    'PAPER',
    { holdings: earlyHold.updatedHoldings, chartAnalysis: healthyBullChart }
  );
  assert.equal(fullTpExit.executedOrders.length, 1);
  assert.equal(fullTpExit.executedOrders[0].side, 'SELL');
  assert.ok(fullTpExit.pnlChange > 15, `Expected larger net profit (> $15 on $1000 trade), got ${fullTpExit.pnlChange}`);
});

test('executeQuickSellForSpotBot cancels pending grid reservations, market-sells OPEN_POSITION, and reconciles Spot ledger', () => {
  let wallet = createWalletAccount('PAPER', 10000);
  const buyRes = executeSpotBuy(wallet, {
    orderId: 'ord_qs_entry_1',
    botId: 'bot_qs_spot_1',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.04,
    now: new Date('2026-11-21T05:00:00Z'),
  });
  assert.equal(buyRes.ok, true);
  wallet = buyRes.wallet;

  // Reserve a pending SELL TP grid order + a pending BUY dip grid order on the same bot
  const resSell = reserveSellOrderAsset(wallet, {
    orderId: 'ord_qs_grid_sell_1',
    botId: 'bot_qs_spot_1',
    symbol: 'BTC/USDT',
    quantity: 0.04,
    now: new Date('2026-11-21T05:00:05Z'),
  });
  assert.equal(resSell.ok, true);
  wallet = resSell.wallet;

  const resBuy = reserveBuyOrderCash(wallet, {
    orderId: 'ord_qs_grid_buy_1',
    botId: 'bot_qs_spot_1',
    symbol: 'BTC/USDT',
    principal: 980,
    requestedPrice: 49000,
    remainingQuantity: 0.02,
    now: new Date('2026-11-21T05:00:05Z'),
  });
  assert.equal(resBuy.ok, true);
  wallet = resBuy.wallet;

  const botWithOpenPos: BotModel = {
    ...mockBot,
    id: 'bot_qs_spot_1',
    strategy: 'GRID',
    mode: 'PAPER',
    activeOrdersCount: 2,
    openPosition: {
      id: 'pos_qs_1',
      botId: 'bot_qs_spot_1',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 0.04,
      entryPrice: 50000,
      entryTotal: 2000,
      entryFee: buyRes.fee ?? 0,
      openedAt: '2026-11-21T05:00:00Z',
      entryOrderId: 'ord_qs_entry_1',
      mode: 'PAPER',
    },
    activeGridOrders: [
      {
        id: 'ord_qs_grid_sell_1',
        side: 'SELL',
        type: 'TAKE_PROFIT',
        price: 51500,
        amount: 0.04,
        total: 2060,
        status: 'OPEN',
        createdAt: '2026-11-21T05:00:05Z',
      },
      {
        id: 'ord_qs_grid_buy_1',
        side: 'BUY',
        type: 'LIMIT',
        price: 49000,
        amount: 0.02,
        total: 980,
        status: 'OPEN',
        createdAt: '2026-11-21T05:00:05Z',
      },
    ],
  };

  // Reject cleanly if no openPosition exists
  const emptyRes = executeQuickSellForSpotBot(
    { ...botWithOpenPos, openPosition: null },
    { ...mockTicker, price: 51000 },
    { wallet }
  );
  assert.equal(emptyRes.ok, false);

  // Immediate Quick Sell @ $51,000 (+2%)
  const exitNow = new Date('2026-11-21T05:02:00Z');
  const quickRes = executeQuickSellForSpotBot(
    botWithOpenPos,
    { ...mockTicker, price: 51000 },
    { wallet, now: exitNow }
  );

  assert.equal(quickRes.ok, true);
  assert.equal(quickRes.updatedBot.openPosition, null);
  assert.equal(quickRes.updatedBot.activeOrdersCount, 0);
  assert.equal(quickRes.updatedBot.lastExecutionTimestamp, exitNow.getTime());
  assert.equal(quickRes.canceledOrders.length, 2);
  assert.ok(quickRes.canceledOrders.every((o) => o.status === 'CANCELED'));
  assert.equal(quickRes.executedOrder?.side, 'SELL');
  assert.equal(quickRes.executedOrder?.type, 'MARKET');
  assert.equal(quickRes.executedOrder?.executionVenue, 'PAPER_QUICK_SELL');
  assert.ok(quickRes.executedOrder?.reason?.includes('[QUICK SELL]'));
  assert.ok(quickRes.realizedPnl > 25, `Expected positive net realized PnL > $25, got ${quickRes.realizedPnl}`);
  assert.equal(quickRes.occurredLoss, false);
  assert.equal(quickRes.updatedWallet.reservedUsdt, 0, 'All cash reservations must be released');
  assert.equal(getAvailableAssetQty(quickRes.updatedHoldings, 'BTC'), 0);
  assert.equal(getReservedAssetQty(quickRes.updatedHoldings, 'BTC'), 0);

  const recon = reconcileWalletAccount({
    wallet: quickRes.updatedWallet,
    tickers: [{ symbol: 'BTC/USDT', baseAsset: 'BTC', price: 51000 }],
    bots: [quickRes.updatedBot],
  });
  assert.equal(recon.isBalanced, true, `Wallet reconciliation failed: ${JSON.stringify(recon.discrepancies)}`);
});

test('Spot Early Breakeven Shield arms at +0.58% when SL > 0 and prevents green trade from hitting -2.0% SL', () => {
  const holdings = applySpotBuyFillToHoldings({}, 'BTC', 0.1, 10000, 1.0);
  const botWithSl: BotModel = {
    ...mockBot,
    id: 'bot_spot_be_shield',
    strategy: 'REAL_SMART_CONFLUENCE',
    activeGridOrders: [],
    openPosition: {
      id: 'pos_spot_be_1',
      botId: 'bot_spot_be_shield',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 0.1,
      entryPrice: 10000,
      entryTotal: 1000,
      entryFee: 1.0,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_be_1',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 1000,
      takeProfitPercent: 2.5,
      stopLossPercent: 2.0,
      trailingStopEnabled: true,
      trailingStopPercent: 1.2,
    },
  };

  // 1. Price moves +0.60% into green profit ($10060) -> below 0.72% Stage-2 Trailing activation,
  //    but >= 0.55% Early Breakeven Shield threshold -> MUST arm breakeven floor above 10030!
  const armed = evaluateBotMarketTick(
    botWithSl,
    { ...mockTicker, price: 10060, sparkline: [10000, 10020, 10040, 10060] },
    true,
    'PAPER',
    { holdings }
  );
  assert.equal(armed.executedOrders.length, 0);
  assert.ok(
    (armed.updatedBot.activeTrailingStopPrice || 0) >= 10030,
    `Expected Spot Breakeven Shield floor >= 10030, got ${armed.updatedBot.activeTrailingStopPrice}`
  );

  // 2. Price reverses sharply to $10015 (below feeBreakEvenPrice 10023, well above -2.0% SL $9800) ->
  //    MUST trigger Breakeven Shield exit instead of ignoring floor and riding down to -2.0% SL!
  const shieldExit = evaluateBotMarketTick(
    armed.updatedBot,
    { ...mockTicker, price: 10015, sparkline: [10060, 10040, 10025, 10015] },
    true,
    'PAPER',
    { holdings: armed.updatedHoldings }
  );
  assert.equal(shieldExit.executedOrders.length, 1, 'Armed Breakeven Shield must exit before dropping to -2.0% SL');
  assert.ok(Math.abs(shieldExit.pnlChange) < 2.0, `Expected near-breakeven exit instead of -$20 SL, got ${shieldExit.pnlChange}`);
  assert.equal(shieldExit.updatedBot.openPosition, null);
});

test('GRID with Stop-Loss > 0 preserves full >= 1.5x SL Take-Profit instead of capping to 0.55% tiny wins', () => {
  const slGridBot: BotModel = {
    ...mockBot,
    id: 'grid_with_sl_rr',
    strategy: 'GRID',
    config: {
      investmentAmount: 5000,
      gridCount: 8,
      takeProfitPercent: 4.0,
      stopLossPercent: 2.0,
    },
    activeGridOrders: generateInitialGridOrders(
      { ...mockBot, strategy: 'GRID', config: { investmentAmount: 5000, gridCount: 8 } },
      70000,
      'BTC',
      0
    ),
    processedSignalKeys: [],
  };

  const dipBuyRes = evaluateBotMarketTick(
    slGridBot,
    { ...mockTicker, price: 69900, sparkline: [70050, 70000, 69950, 69900] },
    true,
    'PAPER',
    { holdings: {} }
  );
  assert.equal(dipBuyRes.executedOrders.length, 1);
  assert.equal(dipBuyRes.executedOrders[0].side, 'BUY');
  const entryPx = dipBuyRes.updatedBot.openPosition!.entryPrice;
  const tpOrder = (dipBuyRes.updatedBot.activeGridOrders || []).find(
    (o) => o.status === 'OPEN' && o.side === 'SELL'
  );
  assert.ok(tpOrder, 'TP SELL order must exist');
  assert.ok(
    tpOrder!.price >= entryPx * 1.035,
    `Expected GRID with 2% SL & 4% TP to keep full ~4% TP (>= ${entryPx * 1.035}), got ${tpOrder!.price}`
  );

  // Subsequent tick must NOT shrink the open TP SELL down to +0.55%
  const nextTick = evaluateBotMarketTick(
    dipBuyRes.updatedBot,
    { ...mockTicker, price: entryPx * 1.004, sparkline: [69900, entryPx * 1.002, entryPx * 1.004] },
    true,
    'PAPER',
    { holdings: dipBuyRes.updatedHoldings }
  );
  const retainedTp = (nextTick.updatedBot.activeGridOrders || []).find(
    (o) => o.status === 'OPEN' && o.side === 'SELL'
  );
  assert.ok(
    retainedTp && retainedTp.price >= entryPx * 1.035,
    `Open Grid TP SELL must NOT shrink to +0.55% when SL > 0, got ${retainedTp?.price}`
  );
});

test('Spot 3% TP / 2% SL bot avoids micro bearish dumps at +0.4% and rides to full +3% TP', () => {
  const holdings = applySpotBuyFillToHoldings({}, 'BTC', 0.1, 10000, 1.0);
  const spotRunnerBot: BotModel = {
    ...mockBot,
    id: 'bot_spot_avoid_tiny_dump',
    strategy: 'REAL_SMART_CONFLUENCE',
    activeGridOrders: [],
    bearishConfirmationCount: 1,
    openPosition: {
      id: 'pos_avoid_dump_1',
      botId: 'bot_spot_avoid_tiny_dump',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 0.1,
      entryPrice: 10000,
      entryTotal: 1000,
      entryFee: 1.0,
      openedAt: new Date().toISOString(),
      entryOrderId: 'ord_dump_1',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 1000,
      takeProfitPercent: 3.0,
      stopLossPercent: 2.0,
      trailingStopEnabled: true,
      trailingStopPercent: 1.2,
      bearishConfirmationTicks: 2,
    },
  };

  // Bearish sparkline tick at +0.40% ($10040): previously dumped for ~$1.80! Now must hold because SL is 2.0%.
  const mildBearHold = evaluateBotMarketTick(
    spotRunnerBot,
    { ...mockTicker, price: 10040, sparkline: [10060, 10055, 10048, 10040] },
    true,
    'PAPER',
    { holdings }
  );
  assert.equal(mildBearHold.executedOrders.length, 0, 'Must NOT dump 2% SL bot on bearish micro-dip at +0.40%');

  // Reaches +3.05% TP ($10305) -> exits cleanly for full ~+$28 net profit
  const fullTpRes = evaluateBotMarketTick(
    mildBearHold.updatedBot,
    { ...mockTicker, price: 10305, sparkline: [10040, 10150, 10240, 10305] },
    true,
    'PAPER',
    { holdings: mildBearHold.updatedHoldings }
  );
  assert.equal(fullTpRes.executedOrders.length, 1);
  assert.ok(fullTpRes.pnlChange > 24, `Expected full TP net profit > $24 on $1000 trade, got ${fullTpRes.pnlChange}`);
});

test('isSpotBotNeedsProfitOptimization & optimizeSpotBotsForProfit upgrade tiny-win / inverted-R:R Spot bots', () => {
  const weakSpotBot: BotModel = {
    ...mockBot,
    id: 'spot_weak_1',
    strategy: 'GRID',
    config: {
      investmentAmount: 1000,
      takeProfitPercent: 1.0,
      stopLossPercent: 3.0, // Inverted R:R + tiny TP
      trailingStopEnabled: true,
      trailingStopPercent: 0.6,
      signalCooldownMs: 30_000,
    },
  };

  assert.equal(isSpotBotNeedsProfitOptimization(weakSpotBot), true);
  const { bots: upgraded, upgradedCount } = optimizeSpotBotsForProfit([weakSpotBot]);
  assert.equal(upgradedCount, 1);
  assert.equal(upgraded[0].config.stopLossPercent, 3.0);
  assert.equal(upgraded[0].config.takeProfitPercent, 6.0); // 2:1 R:R
  assert.equal(upgraded[0].config.trailingStopPercent, 1.2);
  assert.equal(upgraded[0].config.signalCooldownMs, 60_000);
  assert.equal(isSpotBotNeedsProfitOptimization(upgraded[0]), false);
});

test('Spot bot with Stop-Loss > 0 blocks falling-knife BUY during EMA21 < EMA50 macro downtrend', () => {
  const spotSlBot: BotModel = {
    ...mockBot,
    id: 'spot_macro_guard_1',
    strategy: 'REAL_SMART_CONFLUENCE',
    activeGridOrders: [],
    openPosition: null,
    config: {
      investmentAmount: 1000,
      takeProfitPercent: 4.0,
      stopLossPercent: 2.0,
      trailingStopEnabled: true,
      trailingStopPercent: 1.0,
      signalCooldownMs: 0,
    },
  };

  const bearChart = {
    symbol: 'BTC/USDT',
    timeframe: '15m',
    candleCount: 60,
    lastCandleTime: Date.now(),
    overallScore: 20,
    verdict: 'BUY',
    indicators: {
      rsi14: 48, // Not extreme oversold
      ema9: 60500,
      ema21: 60200,
      ema50: 61500, // Macro downtrend: EMA21 < EMA50 * 0.996
      macdLine: 15,
      macdSignal: 8,
      macdHistogram: 7,
      macdCrossover: 'NONE',
      bollingerUpper: 62000,
      bollingerMiddle: 60500,
      bollingerLower: 59000,
      bollingerPercentB: 0.45,
      atr14: 250,
      score: 20,
    },
    candlestickPatterns: [],
    technicalStructure: {
      support: 59500,
      resistance: 62000,
      priceZone: 'MID_RANGE',
    },
  } as any;

  const res = evaluateBotMarketTick(
    spotSlBot,
    { ...mockTicker, price: 60600, sparkline: [60300, 60400, 60500, 60600] },
    true,
    'PAPER',
    { holdings: {}, chartAnalysis: bearChart }
  );

  assert.equal(res.executedOrders.length, 0, 'Spot SL bot must stay flat during macro downtrend bounce');
  assert.equal(res.updatedBot.openPosition, null);
});

test('Spot bot with autoPauseOnTradeClose pauses on WIN and cleanly cancels leftover OPEN Grid BUY orders with balanced wallet', () => {
  let wallet = createWalletAccount('PAPER', 10_000);
  const bot: BotModel = {
    ...mockBot,
    id: 'spot_autopause_win_1',
    strategy: 'GRID',
    status: 'RUNNING',
    openPosition: null,
    config: {
      investmentAmount: 2000,
      gridCount: 4,
      takeProfitPercent: 2.5,
      stopLossPercent: 2.0,
      trailingStopEnabled: true,
      trailingStopPercent: 1.0,
      trailingUpGridEnabled: false,
      autoPauseOnTradeClose: true,
    },
  };

  const initialOrders = generateInitialGridOrders(bot, 70000, 'BTC', 0);
  assert.equal(initialOrders.filter((o) => o.side === 'BUY').length, 2);

  // Reserve cash for both initial BUY orders using real wallet accounting contract
  for (const order of initialOrders) {
    const r = reserveBuyOrderCash(wallet, {
      orderId: order.id,
      botId: bot.id,
      symbol: bot.pair,
      principal: order.total,
      requestedPrice: order.price,
      remainingQuantity: order.amount,
    });
    assert.equal(r.ok, true, `Failed to reserve cash for ${order.id}`);
    wallet = r.wallet;
  }

  // Drop price just enough to fill the higher BUY order while keeping the lower BUY order OPEN
  const sortedBuys = [...initialOrders].sort((a, b) => b.price - a.price);
  const higherBuy = sortedBuys[0];
  const lowerBuy = sortedBuys[1];

  const entryRes = evaluateBotMarketTick(
    { ...bot, activeGridOrders: initialOrders },
    { ...mockTicker, price: higherBuy.price - 10 }, // Still well above lowerBuy.price
    true,
    'PAPER',
    { wallet }
  );

  assert.equal(entryRes.executedOrders.length, 1);
  assert.equal(entryRes.executedOrders[0].side, 'BUY');
  assert.equal(entryRes.updatedBot.status, 'RUNNING', 'Entry fill must NOT pause bot');
  assert.ok(entryRes.updatedBot.openPosition);
  assert.ok(
    entryRes.updatedBot.activeGridOrders?.some((o) => o.id === lowerBuy.id && o.status === 'OPEN'),
    'Lower BUY order should still be OPEN'
  );
  assert.ok((entryRes.updatedWallet?.reservedUsdt || 0) > 0, 'Lower BUY order should still hold reserved cash');

  // Surge price to trigger Take-Profit WIN close
  const tpTargetPrice = Number((higherBuy.price * 1.032).toFixed(2));
  const exitRes = evaluateBotMarketTick(
    entryRes.updatedBot,
    { ...mockTicker, price: tpTargetPrice, sparkline: [higherBuy.price, higherBuy.price * 1.015, tpTargetPrice] },
    true,
    'PAPER',
    { wallet: entryRes.updatedWallet }
  );

  assert.equal(exitRes.executedOrders.length, 1);
  assert.equal(exitRes.executedOrders[0].side, 'SELL');
  assert.equal(exitRes.executedOrders[0].outcome, 'WIN');
  assert.equal(exitRes.updatedBot.openPosition, null);
  assert.equal(exitRes.updatedBot.status, 'PAUSED');
  assert.equal(exitRes.updatedBot.pausedBy, 'TRADE_COMPLETE');
  assert.ok(exitRes.updatedBot.pauseReason?.includes('Auto-paused'));
  assert.equal(exitRes.updatedBot.activeOrdersCount, 0);
  assert.ok(
    exitRes.canceledOrders.some((o) => o.id === lowerBuy.id && o.status === 'CANCELED'),
    'Remaining OPEN Grid BUY order must be canceled when auto-pausing'
  );

  const recon = reconcileWalletAccount({
    wallet: exitRes.updatedWallet!,
    tickers: [{ symbol: 'BTC/USDT', baseAsset: 'BTC', price: tpTargetPrice }],
    bots: [exitRes.updatedBot],
  });
  assert.equal(recon.isBalanced, true, `Wallet must remain balanced after auto-pause cleanup: ${JSON.stringify(recon.discrepancies)}`);
  assert.equal(exitRes.updatedWallet!.reservedUsdt, 0, 'All BUY order cash reservations must be released');
});

test('Spot bot with autoPauseOnTradeClose pauses on LOSS (Stop-Loss close)', () => {
  const walletStart = createWalletAccount('PAPER', 10_000);
  const entryPrice = 70_000;
  const qty = 0.01;
  const buyFill = executeSpotBuy(walletStart, {
    orderId: 'spot_loss_buy_1',
    botId: 'spot_autopause_loss_1',
    symbol: 'BTC/USDT',
    price: entryPrice,
    quantity: qty,
    now: new Date('2026-11-29T00:00:00Z'),
  });
  assert.equal(buyFill.ok, true);

  const botWithPos: BotModel = {
    ...mockBot,
    id: 'spot_autopause_loss_1',
    strategy: 'RSI_MOMENTUM',
    status: 'RUNNING',
    activeGridOrders: [],
    openPosition: {
      id: 'pos_loss_1',
      botId: 'spot_autopause_loss_1',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: qty,
      entryPrice,
      entryTotal: entryPrice * qty,
      entryFee: buyFill.fee ?? 0,
      openedAt: '2026-11-29T00:00:00Z',
      entryOrderId: 'spot_loss_buy_1',
      mode: 'PAPER',
    },
    config: {
      investmentAmount: 1000,
      takeProfitPercent: 3.5,
      stopLossPercent: 2.0,
      trailingStopEnabled: true,
      trailingStopPercent: 1.0,
      autoPauseOnTradeClose: true,
      signalCooldownMs: 0,
    },
  };

  // Price drops below -2.0% SL -> triggers LOSS close & auto-pause
  const slPrice = 68_000;
  const exitRes = evaluateBotMarketTick(
    botWithPos,
    { ...mockTicker, price: slPrice, sparkline: [70000, 69200, 68500, slPrice] },
    true,
    'PAPER',
    { wallet: buyFill.wallet }
  );

  assert.equal(exitRes.executedOrders.length, 1);
  assert.equal(exitRes.executedOrders[0].side, 'SELL');
  assert.equal(exitRes.executedOrders[0].outcome, 'LOSS');
  assert.equal(exitRes.updatedBot.openPosition, null);
  assert.equal(exitRes.updatedBot.status, 'PAUSED');
  assert.equal(exitRes.updatedBot.pausedBy, 'TRADE_COMPLETE');
  assert.ok(exitRes.updatedBot.pauseReason?.includes('Loss'));
  const recon = reconcileWalletAccount({
    wallet: exitRes.updatedWallet!,
    tickers: [{ symbol: 'BTC/USDT', baseAsset: 'BTC', price: slPrice }],
    bots: [exitRes.updatedBot],
  });
  assert.equal(recon.isBalanced, true, `Wallet must remain balanced after SL auto-pause: ${JSON.stringify(recon.discrepancies)}`);
});

test('reconcileDailyLossCircuitBreaker pauses all 4 running bots when 3 daily losses occurred (counter or orders) and honors lastResetAtMs', () => {
  const now = new Date('2026-12-02T14:00:00.000Z');
  const todayStr = '2026-12-02';
  const runningBots: BotModel[] = [
    { ...mockBot, id: 'b1', mode: 'PAPER', status: 'RUNNING' },
    { ...mockBot, id: 'b2', mode: 'PAPER', status: 'RUNNING' },
    { ...mockBot, id: 'b3', mode: 'DEMO', status: 'RUNNING' },
    { ...mockBot, id: 'b4', mode: 'LIVE', status: 'RUNNING' },
    toggleBotManualPause({ ...mockBot, id: 'b_manual', mode: 'PAPER', status: 'RUNNING' }, 'PAUSED'),
  ];

  // Case 1: currentDayLosses === 3 vs maxLossesPerDay === 3 even when isCircuitBreakerTripped was stale false
  const staleProt: DailyLossProtection = {
    enabled: true,
    maxLossesPerDay: 3,
    currentDayLosses: 3,
    consecutiveLosses: 1,
    consecutiveLossLimit: 3,
    autoPauseBots: true,
    lastLossDate: todayStr,
    isCircuitBreakerTripped: false,
  };
  const rec1 = reconcileDailyLossCircuitBreaker({
    bots: runningBots,
    protection: staleProt,
    now,
  });
  assert.equal(rec1.trippedNow, true);
  assert.equal(rec1.pausedCount, 4, 'All 4 RUNNING bots must pause on 3/3 losses');
  assert.equal(rec1.protection.isCircuitBreakerTripped, true);
  assert.equal(rec1.protection.trippedMode, undefined, 'Multi-mode daily trip leaves trippedMode undefined for ALL resume');
  assert.equal(rec1.bots.filter((b) => b.status === 'RUNNING').length, 0);
  assert.equal(rec1.bots.find((b) => b.id === 'b_manual')?.pausedBy, 'USER');

  // Resuming ALL clears CIRCUIT_BREAKER pauses across PAPER/DEMO/LIVE while preserving manual pause
  const resumedAll = resumeCircuitBreakerBots(rec1.bots, 'ALL');
  assert.equal(resumedAll.filter((b) => b.status === 'RUNNING').length, 4);
  assert.equal(resumedAll.find((b) => b.id === 'b_manual')?.status, 'PAUSED');
  assert.equal(resumedAll.find((b) => b.id === 'b_manual')?.pausedBy, 'USER');

  // Case 2: currentDayLosses counter lagged behind at 1, but 3 today losing bot orders exist in history
  const losingOrders: Order[] = [1, 2, 3].map((idx) => ({
    id: `ord_today_loss_${idx}`,
    botId: 'b1',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'STOP_LOSS',
    price: 68000,
    amount: 0.01,
    total: 680,
    fee: 0.68,
    status: 'FILLED',
    timestamp: `2026-12-02T10:0${idx}:00.000Z`,
    isDemo: true,
    mode: 'PAPER',
    outcome: 'LOSS',
    pnl: -25,
  }));
  const laggedProt: DailyLossProtection = {
    ...staleProt,
    currentDayLosses: 1,
  };
  const rec2 = reconcileDailyLossCircuitBreaker({
    bots: runningBots,
    protection: laggedProt,
    orders: losingOrders,
    now,
  });
  assert.equal(rec2.protection.currentDayLosses, 3, 'Order reconciliation updates day losses to 3');
  assert.equal(rec2.pausedCount, 4, 'All 4 running bots pause when 3 losing orders occurred today');
  assert.equal(rec2.protection.isCircuitBreakerTripped, true);

  // Case 3: Manual reset sets lastResetAtMs -> historical pre-reset losses do NOT re-trip resumed bots
  const afterManualResetProt: DailyLossProtection = {
    enabled: true,
    maxLossesPerDay: 3,
    currentDayLosses: 0,
    consecutiveLosses: 0,
    consecutiveLossLimit: 3,
    autoPauseBots: true,
    lastLossDate: todayStr,
    isCircuitBreakerTripped: false,
    lastResetAtMs: Date.parse('2026-12-02T12:00:00.000Z'),
  };
  const rec3 = reconcileDailyLossCircuitBreaker({
    bots: runningBots,
    protection: afterManualResetProt,
    orders: losingOrders,
    now,
  });
  assert.equal(rec3.trippedNow, false);
  assert.equal(rec3.pausedCount, 0);
  assert.equal(rec3.bots.filter((b) => b.status === 'RUNNING').length, 4);
});

test('reconcileDailyLossCircuitBreaker resets yesterday 3-loss circuit breaker on new trading day and auto-resumes yesterday loss-paused bots while preserving manual/max-drawdown pauses', () => {
  const todayNow = new Date('2026-12-12T08:00:00.000Z');
  const yesterdayPausedTs = '2026-12-11T16:30:00.000Z';

  const yesterdayCbBot: BotModel = {
    ...mockBot,
    id: 'b_yesterday_cb',
    mode: 'PAPER',
    status: 'PAUSED',
    pausedBy: 'CIRCUIT_BREAKER',
    lastLossDate: '2026-12-11',
    lastActivityAt: yesterdayPausedTs,
    logs: [
      {
        id: 'log_cb_1',
        timestamp: yesterdayPausedTs,
        level: 'WARN',
        message: '🛑 [CIRCUIT BREAKER] Daily Loss Limit (3/3 losses). Bot paused.',
      },
    ],
  };

  const yesterdayBotLossLimitBot: BotModel = {
    ...mockBot,
    id: 'b_yesterday_bot_loss',
    mode: 'PAPER',
    status: 'PAUSED',
    pausedBy: 'BOT_LOSS_LIMIT',
    lastLossDate: '2026-12-11',
    lastActivityAt: yesterdayPausedTs,
    logs: [
      {
        id: 'log_bl_1',
        timestamp: yesterdayPausedTs,
        level: 'WARN',
        message: '🛑 [BOT PAUSED] Reached 3/3 losses today.',
      },
    ],
  };

  const manualPausedBot: BotModel = {
    ...mockBot,
    id: 'b_user_manual',
    mode: 'PAPER',
    status: 'PAUSED',
    pausedBy: 'USER',
    lastActivityAt: yesterdayPausedTs,
    logs: [
      {
        id: 'log_usr_1',
        timestamp: yesterdayPausedTs,
        level: 'INFO',
        message: '⏸️ Bot manually paused by user.',
      },
    ],
  };

  const maxDrawdownBot: BotModel = {
    ...mockBot,
    id: 'b_fut_dd',
    mode: 'PAPER',
    strategy: 'FUTURES_GRID',
    status: 'PAUSED',
    pausedBy: 'CIRCUIT_BREAKER',
    lastActivityAt: yesterdayPausedTs,
    logs: [
      {
        id: 'log_dd_1',
        timestamp: yesterdayPausedTs,
        level: 'WARN',
        message: '🛑 [BOT PAUSED] Max Drawdown 20% breached.',
      },
    ],
  };

  // Case A: Previous day protection still has lastLossDate='2026-12-11' & isCircuitBreakerTripped=true
  const yesterdayTrippedProt: DailyLossProtection = {
    enabled: true,
    maxLossesPerDay: 3,
    currentDayLosses: 3,
    consecutiveLosses: 3,
    consecutiveLossLimit: 3,
    autoPauseBots: true,
    lastLossDate: '2026-12-11',
    isCircuitBreakerTripped: true,
    trippedAt: '22:00:00',
    trippedReason: 'Daily limit reached (3/3 losses)',
    trippedMode: 'PAPER',
  };

  const recNewDay = reconcileDailyLossCircuitBreaker({
    bots: [yesterdayCbBot, yesterdayBotLossLimitBot, manualPausedBot, maxDrawdownBot],
    protection: yesterdayTrippedProt,
    orders: [],
    now: todayNow,
    timeZone: 'Asia/Colombo',
  });

  assert.equal(recNewDay.protection.isCircuitBreakerTripped, false, 'New day must clear yesterday circuit breaker lock');
  assert.equal(recNewDay.protection.currentDayLosses, 0);
  assert.equal(recNewDay.protection.consecutiveLosses, 0);
  assert.equal(recNewDay.resumedCount, 2, 'Both yesterday loss-paused bots must auto-resume');
  assert.equal(recNewDay.bots.find((b) => b.id === 'b_yesterday_cb')?.status, 'RUNNING');
  assert.equal(recNewDay.bots.find((b) => b.id === 'b_yesterday_bot_loss')?.status, 'RUNNING');
  assert.equal(recNewDay.bots.find((b) => b.id === 'b_user_manual')?.status, 'PAUSED', 'Manual pause stays PAUSED');
  assert.equal(recNewDay.bots.find((b) => b.id === 'b_fut_dd')?.status, 'PAUSED', 'Max drawdown pause stays PAUSED');

  // Case B: Orphaned lock where lastLossDate was already rolled over to today ('2026-12-12') with 0 losses today,
  // yet isCircuitBreakerTripped remained stuck true and yesterday's paused bot still stayed PAUSED
  const orphanedProt: DailyLossProtection = {
    enabled: true,
    maxLossesPerDay: 3,
    currentDayLosses: 0,
    consecutiveLosses: 0,
    consecutiveLossLimit: 3,
    autoPauseBots: true,
    lastLossDate: '2026-12-12',
    isCircuitBreakerTripped: true,
    trippedAt: '22:00:00',
    trippedReason: 'Daily limit reached (3/3 losses)',
  };

  // Even if bot.lastActivityAt got bumped today (e.g. by sync), explicit pause log proves it was paused yesterday
  const syncedYesterdayCbBot: BotModel = {
    ...yesterdayCbBot,
    lastActivityAt: '2026-12-12T04:00:00.000Z',
  };

  const recOrphaned = reconcileDailyLossCircuitBreaker({
    bots: [syncedYesterdayCbBot, manualPausedBot],
    protection: orphanedProt,
    orders: [],
    now: todayNow,
    timeZone: 'Asia/Colombo',
  });

  assert.equal(recOrphaned.protection.isCircuitBreakerTripped, false, 'Orphaned lock with 0 losses today must heal');
  assert.equal(recOrphaned.resumedCount, 1);
  assert.equal(recOrphaned.bots.find((b) => b.id === 'b_yesterday_cb')?.status, 'RUNNING');
  assert.equal(recOrphaned.bots.find((b) => b.id === 'b_user_manual')?.status, 'PAUSED');
});

test('reconcileDailyLossCircuitBreaker enforces Portfolio % Daily Loss Limit in real time and auto-renews next day', () => {
  const sameDayNow = new Date('2026-12-14T10:00:00.000Z');
  const nextDayNow = new Date('2026-12-14T18:35:00.000Z'); // 2026-12-15 00:05 in Asia/Colombo (UTC+5:30)

  const runningBot: BotModel = {
    id: 'b_pct_guard',
    name: 'ETH Momentum',
    pair: 'ETH/USDT',
    strategy: 'GRID',
    status: 'RUNNING',
    mode: 'PAPER',
    config: {
      investmentAmount: 200,
      takeProfitPercent: 4,
      stopLossPercent: 2,
      gridCount: 5,
    },
    activeOrdersCount: 0,
    activeGridOrders: [],
    totalPnL: -60,
    pnlPercent: -30,
    tradesExecuted: 1,
    winCount: 0,
    lossCount: 1,
    createdTime: '2026-12-14T02:00:00.000Z',
    lastActivityAt: '2026-12-14T09:50:00.000Z',
    logs: [],
  };

  // Start-of-day equity = $940 current + $60 loss = $1,000 -> -6.00% daily loss >= 5% maxDailyLossLimit
  const orders: Order[] = [
    {
      id: 'ord_big_pct_loss_1',
      botId: 'b_pct_guard',
      symbol: 'ETH/USDT',
      side: 'SELL',
      type: 'STOP_LOSS',
      price: 2900,
      amount: 1,
      total: 2900,
      fee: 2.9,
      status: 'FILLED',
      timestamp: '2026-12-14T09:50:00.000Z',
      exitTimestamp: '2026-12-14T09:50:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'LOSS',
      pnl: -60,
    },
  ];

  const baseProt: DailyLossProtection = {
    enabled: true,
    maxLossesPerDay: 3, // Only 1 loss today, so count limit NOT hit
    currentDayLosses: 1,
    consecutiveLosses: 1,
    consecutiveLossLimit: 3,
    autoPauseBots: true,
    lastLossDate: '2026-12-14',
    isCircuitBreakerTripped: false,
  };

  const tripRec = reconcileDailyLossCircuitBreaker({
    bots: [runningBot],
    protection: baseProt,
    orders,
    fallbackMode: 'PAPER',
    now: sameDayNow,
    timeZone: 'Asia/Colombo',
    profile: {
      paperBalance: 940,
      futuresPaperBalance: 0,
      demoBalance: 0,
      liveBalance: 0,
      maxDailyLossLimit: 5,
    },
  });

  assert.equal(tripRec.trippedNow, true, 'Single -6% realized loss must trip 5% portfolio loss limit');
  assert.equal(tripRec.protection.isCircuitBreakerTripped, true);
  assert.match(tripRec.protection.trippedReason || '', /Daily portfolio loss limit reached.*-6\.00% \/ 5% max/);
  assert.equal(tripRec.bots[0].status, 'PAUSED');
  assert.equal(tripRec.bots[0].pausedBy, 'CIRCUIT_BREAKER');

  // Next trading day (2026-12-15 00:05 Asia/Colombo) auto-resets lock and resumes paused bot
  const renewRec = reconcileDailyLossCircuitBreaker({
    bots: tripRec.bots,
    protection: tripRec.protection,
    orders,
    fallbackMode: 'PAPER',
    now: nextDayNow,
    timeZone: 'Asia/Colombo',
    profile: {
      paperBalance: 940,
      futuresPaperBalance: 0,
      demoBalance: 0,
      liveBalance: 0,
      maxDailyLossLimit: 5,
    },
  });

  assert.equal(renewRec.protection.isCircuitBreakerTripped, false, 'New day must clear portfolio % loss lock');
  assert.equal(renewRec.protection.currentDayLosses, 0);
  assert.equal(renewRec.protection.lastLossDate, '2026-12-15');
  assert.equal(renewRec.resumedCount, 1);
  assert.equal(renewRec.bots[0].status, 'RUNNING');
});

test('manuallyCancelBotOrder handles PARTIALLY_FILLED orders and refuses to revert terminal FILLED orders', () => {
  const partialOrder: BotGridOrder = {
    id: 'ord_partial_1',
    side: 'BUY',
    type: 'LIMIT',
    price: 70000,
    amount: 0.01,
    total: 700,
    status: 'PARTIALLY_FILLED',
    filledQuantity: 0.004,
    remainingQuantity: 0.006,
    createdAt: '2026-12-16T10:00:00.000Z',
  };
  const filledOrder: BotGridOrder = {
    id: 'ord_filled_1',
    side: 'BUY',
    type: 'LIMIT',
    price: 69000,
    amount: 0.01,
    total: 690,
    status: 'FILLED',
    filledQuantity: 0.01,
    remainingQuantity: 0,
    createdAt: '2026-12-16T09:00:00.000Z',
  };
  const openOrder: BotGridOrder = {
    id: 'ord_open_1',
    side: 'SELL',
    type: 'LIMIT',
    price: 72000,
    amount: 0.01,
    total: 720,
    status: 'OPEN',
    remainingQuantity: 0.01,
    createdAt: '2026-12-16T10:01:00.000Z',
  };

  const bot: BotModel = {
    ...mockBot,
    id: 'b_cancel_guard',
    activeOrdersCount: 2,
    activeGridOrders: [partialOrder, filledOrder, openOrder],
    logs: [],
  };

  const afterIgnore = manuallyCancelBotOrder(bot, 'ord_filled_1');
  assert.equal(afterIgnore, bot, 'Terminal FILLED order must not be canceled or altered');

  const afterCancelPartial = manuallyCancelBotOrder(bot, 'ord_partial_1');
  assert.equal(afterCancelPartial.activeOrdersCount, 1);
  const canceledPartial = (afterCancelPartial.activeGridOrders || []).find((o) => o.id === 'ord_partial_1');
  assert.equal(canceledPartial?.status, 'CANCELED');
  assert.equal(canceledPartial?.remainingQuantity, 0);
});

