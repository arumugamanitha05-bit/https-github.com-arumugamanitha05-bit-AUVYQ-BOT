import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BotModel,
  Order,
  StrategyType,
  WalletAccount,
} from '../types/trading';
import {
  MIN_VALIDATED_COMPLETED_TRADES,
  SUPPORTED_SPOT_STRATEGIES,
  calculateBotPerformanceReport,
  buildStrategyValidationReports,
  findBestValidatedStrategy,
  reconstructBotTradeCycles,
  runDataIntegrityCheck,
} from './performanceValidationEngine';
import {
  addDec,
  bootstrapWalletAccount,
  executeSpotBuy,
  executeSpotSell,
  mulDec,
  reserveBuyOrderCash,
  roundDec,
  subDec,
} from './walletAccountingEngine';

const BASE_NOW = new Date('2026-11-18T12:00:00.000Z');

function makeBot(overrides: Partial<BotModel> = {}): BotModel {
  return {
    id: overrides.id || 'bot_test_1',
    name: overrides.name || 'Test Spot Bot',
    pair: overrides.pair || 'BTC/USDT',
    strategy: overrides.strategy || 'REAL_SMART_CONFLUENCE',
    mode: overrides.mode || 'PAPER',
    status: overrides.status || 'PAUSED',
    createdTime: '2026-11-01T00:00:00.000Z',
    totalPnL: overrides.totalPnL ?? 0,
    pnlPercent: overrides.pnlPercent ?? 0,
    winCount: overrides.winCount ?? 0,
    lossCount: overrides.lossCount ?? 0,
    tradesExecuted: overrides.tradesExecuted ?? 0,
    activeOrdersCount: overrides.activeOrdersCount ?? 0,
    config: {
      investmentAmount: 1000,
      takeProfitPercent: 1.5,
      stopLossPercent: 2.0,
      ...(overrides.config || {}),
    },
    logs: overrides.logs || [],
    openPosition: overrides.openPosition ?? null,
  };
}

function makeOrder(overrides: Partial<Order>): Order {
  const price = overrides.price ?? 50000;
  const amount = overrides.amount ?? 0.01;
  return {
    id: overrides.id || `ord_${Math.random().toString(36).slice(2, 9)}`,
    botId: overrides.botId || 'bot_test_1',
    symbol: overrides.symbol || 'BTC/USDT',
    side: overrides.side || 'BUY',
    type: overrides.type || 'MARKET',
    price,
    amount,
    total: overrides.total ?? roundDec(price * amount, 8),
    fee: overrides.fee ?? 0,
    status: overrides.status || 'FILLED',
    timestamp: overrides.timestamp || '2026-11-15T10:00:00.000Z',
    isDemo: true,
    mode: overrides.mode || 'PAPER',
    requestedQuantity: overrides.requestedQuantity ?? amount,
    filledQuantity: overrides.filledQuantity ?? amount,
    remainingQuantity: overrides.remainingQuantity ?? 0,
    requestedPrice: overrides.requestedPrice ?? price,
    averageFillPrice: overrides.averageFillPrice ?? price,
    slippageCostUsdt: overrides.slippageCostUsdt ?? 0,
    ...overrides,
  };
}

function makeCompletedTradePair(params: {
  seq: number;
  botId: string;
  symbol?: string;
  qty: number;
  entryPrice: number;
  exitPrice: number;
  entryFee: number;
  exitFee: number;
  entryReqPrice?: number;
  exitReqPrice?: number;
  entrySlippageUsdt?: number;
  exitSlippageUsdt?: number;
  openedAt: string;
  closedAt: string;
}): [Order, Order] {
  const buy = makeOrder({
    id: `buy_${params.botId}_${params.seq}`,
    botId: params.botId,
    symbol: params.symbol || 'BTC/USDT',
    side: 'BUY',
    price: params.entryPrice,
    averageFillPrice: params.entryPrice,
    requestedPrice: params.entryReqPrice ?? params.entryPrice,
    amount: params.qty,
    filledQuantity: params.qty,
    requestedQuantity: params.qty,
    fee: params.entryFee,
    slippageCostUsdt: params.entrySlippageUsdt ?? 0,
    timestamp: params.openedAt,
    outcome: 'ENTRY',
  });
  const sell = makeOrder({
    id: `sell_${params.botId}_${params.seq}`,
    botId: params.botId,
    symbol: params.symbol || 'BTC/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: params.exitPrice,
    averageFillPrice: params.exitPrice,
    requestedPrice: params.exitReqPrice ?? params.exitPrice,
    amount: params.qty,
    filledQuantity: params.qty,
    requestedQuantity: params.qty,
    fee: params.exitFee,
    slippageCostUsdt: params.exitSlippageUsdt ?? 0,
    timestamp: params.closedAt,
  });
  return [buy, sell];
}

test('Step 4 Test 1: Completed trade counting (full round-trip close only)', () => {
  const bot = makeBot({ id: 'bot_cnt' });

  // Single BUY entry without SELL is NOT a completed trade
  const buyOnlyOrders: Order[] = [
    makeOrder({
      id: 'b_only',
      botId: bot.id,
      side: 'BUY',
      price: 50000,
      amount: 0.02,
      fee: 1.0,
      timestamp: '2026-11-16T08:00:00.000Z',
    }),
  ];

  const buyOnlyReport = calculateBotPerformanceReport({
    bot,
    orders: buyOnlyOrders,
    now: BASE_NOW,
  });
  assert.equal(buyOnlyReport.totalCompletedTrades, 0);
  assert.equal(buyOnlyReport.buyEntriesCount, 1);

  // Two partial SELL exits that sum to full 0.02 qty complete 1 round-trip trade
  const closedOrders: Order[] = [
    ...buyOnlyOrders,
    makeOrder({
      id: 's_part1',
      botId: bot.id,
      side: 'SELL',
      price: 51000,
      amount: 0.01,
      fee: 0.51,
      timestamp: '2026-11-16T09:00:00.000Z',
    }),
    makeOrder({
      id: 's_part2',
      botId: bot.id,
      side: 'SELL',
      price: 52000,
      amount: 0.01,
      fee: 0.52,
      timestamp: '2026-11-16T10:30:00.000Z',
    }),
  ];

  const completedReport = calculateBotPerformanceReport({
    bot,
    orders: closedOrders,
    now: BASE_NOW,
  });
  assert.equal(completedReport.totalCompletedTrades, 1);
  assert.equal(completedReport.partialOpenPositions.length, 0);
  assert.equal(completedReport.winningTrades, 1);
  assert.equal(completedReport.losingTrades, 0);
  // Total duration from 08:00 to 10:30 = 2.5h = 9_000_000 ms
  assert.equal(completedReport.totalTradingDurationMs, 9_000_000);
});

test('Step 4 Test 2: Partial position accounting reports realized partial PnL separately before final close', () => {
  const bot = makeBot({ id: 'bot_partial' });
  const partialOrders: Order[] = [
    makeOrder({
      id: 'pb_1',
      botId: bot.id,
      side: 'BUY',
      price: 100,
      amount: 10,
      fee: 1, // $1 entry fee ($0.40 on 40% sold, $0.60 remaining)
      timestamp: '2026-11-17T08:00:00.000Z',
    }),
    makeOrder({
      id: 'ps_1',
      botId: bot.id,
      side: 'SELL',
      price: 120,
      amount: 4, // 40% closed at profit
      fee: 0.48,
      timestamp: '2026-11-17T09:00:00.000Z',
    }),
  ];

  const partialReport = calculateBotPerformanceReport({
    bot,
    orders: partialOrders,
    now: BASE_NOW,
  });

  // Still open (6 remaining) -> completedTrades MUST stay 0, partial PnL tracked separately
  assert.equal(partialReport.totalCompletedTrades, 0);
  assert.equal(partialReport.partialOpenPositions.length, 1);
  // Realized partial PnL = (120 - 100)*4 - 0.40 - 0.48 = 80 - 0.88 = 79.12
  assert.equal(partialReport.realizedPartialPnl, 79.12);
  assert.equal(partialReport.partialOpenPositions[0].remainingQuantity, 6);
  assert.equal(partialReport.netRealizedPnl, 0);

  // Now close remaining 6 units at 110
  const finalOrders: Order[] = [
    ...partialOrders,
    makeOrder({
      id: 'ps_2',
      botId: bot.id,
      side: 'SELL',
      price: 110,
      amount: 6,
      fee: 0.66,
      timestamp: '2026-11-17T10:00:00.000Z',
    }),
  ];

  const finalReport = calculateBotPerformanceReport({
    bot,
    orders: finalOrders,
    now: BASE_NOW,
  });
  assert.equal(finalReport.totalCompletedTrades, 1);
  assert.equal(finalReport.partialOpenPositions.length, 0);
  // Total PnL: (4*20 + 6*10) - (1 + 0.48 + 0.66) = 140 - 2.14 = 137.86
  assert.equal(finalReport.netRealizedPnl, 137.86);
  assert.equal(finalReport.tradingFees, 2.14);
});

test('Step 4 Test 3: Win rate calculation accuracy and null on 0 trades', () => {
  const bot = makeBot({ id: 'bot_wr' });
  const emptyReport = calculateBotPerformanceReport({ bot, orders: [], now: BASE_NOW });
  assert.equal(emptyReport.winRate, null);

  // 3 wins, 2 losses -> 60% win rate
  const orders: Order[] = [
    ...makeCompletedTradePair({ seq: 1, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 110, entryFee: 0.1, exitFee: 0.11, openedAt: '2026-11-10T01:00:00Z', closedAt: '2026-11-10T02:00:00Z' }),
    ...makeCompletedTradePair({ seq: 2, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 95, entryFee: 0.1, exitFee: 0.095, openedAt: '2026-11-11T01:00:00Z', closedAt: '2026-11-11T02:00:00Z' }),
    ...makeCompletedTradePair({ seq: 3, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 108, entryFee: 0.1, exitFee: 0.108, openedAt: '2026-11-12T01:00:00Z', closedAt: '2026-11-12T02:00:00Z' }),
    ...makeCompletedTradePair({ seq: 4, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 97, entryFee: 0.1, exitFee: 0.097, openedAt: '2026-11-13T01:00:00Z', closedAt: '2026-11-13T02:00:00Z' }),
    ...makeCompletedTradePair({ seq: 5, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 115, entryFee: 0.1, exitFee: 0.115, openedAt: '2026-11-14T01:00:00Z', closedAt: '2026-11-14T02:00:00Z' }),
  ];

  const report = calculateBotPerformanceReport({ bot, orders, now: BASE_NOW });
  assert.equal(report.totalCompletedTrades, 5);
  assert.equal(report.winningTrades, 3);
  assert.equal(report.losingTrades, 2);
  assert.equal(report.winRate, 60);
});

test('Step 4 Test 4: Net PnL after trading fees turns tiny gross gain into realized net loss', () => {
  const bot = makeBot({ id: 'bot_fee_loss' });
  // Gross gain: $0.10 ($100.10 - $100.00); Fees: $0.10 + $0.1001 = $0.2001 -> Net PnL = -$0.1001
  const [buy, sell] = makeCompletedTradePair({
    seq: 1,
    botId: bot.id,
    qty: 1,
    entryPrice: 100.0,
    exitPrice: 100.1,
    entryFee: 0.1,
    exitFee: 0.1001,
    openedAt: '2026-11-15T10:00:00Z',
    closedAt: '2026-11-15T11:00:00Z',
  });

  const report = calculateBotPerformanceReport({ bot, orders: [buy, sell], now: BASE_NOW });
  assert.equal(report.grossProfit, 0.1);
  assert.equal(report.tradingFees, 0.2001);
  assert.equal(report.netRealizedPnl, -0.1001);
  assert.equal(report.losingTrades, 1);
  assert.equal(report.winningTrades, 0);
});

test('Step 4 Test 5: Slippage accounting avoids double-counting and matches actual wallet cash delta', () => {
  const bot = makeBot({ id: 'bot_slip' });

  // Case A: Actual VWAP fill prices differ from requested quoted prices (slippage baked into fill prices)
  // Execute against actual WalletAccount to verify cash delta parity
  let wallet = bootstrapWalletAccount({ mode: 'PAPER', currentBalance: 1000, initialDeposit: 1000, now: BASE_NOW });
  const buyRes = executeSpotBuy(wallet, {
    orderId: 'slip_b1',
    botId: bot.id,
    symbol: 'ETH/USDT',
    quantity: 1,
    price: 202, // requested $200, filled at $202 -> $2 entry slippage
    feeRate: 0.001,
    now: BASE_NOW,
  });
  assert.equal(buyRes.ok, true);
  wallet = buyRes.wallet;

  const sellRes = executeSpotSell(wallet, {
    orderId: 'slip_s1',
    botId: bot.id,
    symbol: 'ETH/USDT',
    quantity: 1,
    price: 208, // requested $210, filled at $208 -> $2 exit slippage
    feeRate: 0.001,
    now: new Date(BASE_NOW.getTime() + 60_000),
  });
  assert.equal(sellRes.ok, true);
  wallet = sellRes.wallet;

  const actualCashDelta = roundDec(wallet.totalCash - 1000, 4);
  // Actual cash change: -202 - 0.202 + 208 - 0.208 = +5.59
  assert.equal(actualCashDelta, 5.59);

  const ordersCaseA: Order[] = [
    makeOrder({
      id: 'slip_b1',
      botId: bot.id,
      symbol: 'ETH/USDT',
      side: 'BUY',
      price: 202,
      requestedPrice: 200,
      averageFillPrice: 202,
      amount: 1,
      fee: 0.202,
      slippageCostUsdt: 2,
      timestamp: '2026-11-18T11:00:00Z',
    }),
    makeOrder({
      id: 'slip_s1',
      botId: bot.id,
      symbol: 'ETH/USDT',
      side: 'SELL',
      price: 208,
      requestedPrice: 210,
      averageFillPrice: 208,
      amount: 1,
      fee: 0.208,
      slippageCostUsdt: 2,
      timestamp: '2026-11-18T11:05:00Z',
    }),
  ];

  const reportA = calculateBotPerformanceReport({ bot, orders: ordersCaseA, now: BASE_NOW });
  assert.equal(reportA.grossProfit, 10); // Quoted 210 - 200 = 10
  assert.equal(reportA.slippageCost, 4); // $2 buy + $2 sell = $4
  assert.equal(reportA.tradingFees, 0.41); // 0.202 + 0.208 = 0.41
  assert.equal(reportA.netRealizedPnl, 5.59); // Matches exact cash delta (NOT double-subtracted!)
  assert.equal(
    roundDec(reportA.grossProfit - reportA.grossLoss - reportA.tradingFees - reportA.slippageCost, 4),
    reportA.netRealizedPnl
  );
  assert.equal(reportA.netRealizedPnl, actualCashDelta);

  // Case B: Order has requestedPrice === averageFillPrice while explicit slippageCostUsdt > 0
  const ordersCaseB: Order[] = [
    makeOrder({
      id: 'slip_b2',
      botId: bot.id,
      symbol: 'ETH/USDT',
      side: 'BUY',
      price: 202,
      requestedPrice: 202,
      averageFillPrice: 202,
      amount: 1,
      fee: 0.202,
      slippageCostUsdt: 2,
      timestamp: '2026-11-18T11:10:00Z',
    }),
    makeOrder({
      id: 'slip_s2',
      botId: bot.id,
      symbol: 'ETH/USDT',
      side: 'SELL',
      price: 208,
      requestedPrice: 208,
      averageFillPrice: 208,
      amount: 1,
      fee: 0.208,
      slippageCostUsdt: 2,
      timestamp: '2026-11-18T11:15:00Z',
    }),
  ];
  const reportB = calculateBotPerformanceReport({ bot, orders: ordersCaseB, now: BASE_NOW });
  assert.equal(reportB.netRealizedPnl, 5.59);
  assert.equal(reportB.slippageCost, 4);
  assert.equal(reportB.grossProfit, 10);
});

test('Step 4 Test 6: Profit factor calculations (null, Infinity, ratio, 0)', () => {
  const bot = makeBot({ id: 'bot_pf' });

  // No trades -> null
  assert.equal(calculateBotPerformanceReport({ bot, orders: [], now: BASE_NOW }).profitFactor, null);

  // Wins only -> Infinity
  const winOnly = makeCompletedTradePair({
    seq: 1, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 110, entryFee: 0, exitFee: 0,
    openedAt: '2026-11-17T01:00:00Z', closedAt: '2026-11-17T02:00:00Z',
  });
  assert.equal(calculateBotPerformanceReport({ bot, orders: winOnly, now: BASE_NOW }).profitFactor, Infinity);

  // Losses only -> 0
  const lossOnly = makeCompletedTradePair({
    seq: 2, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 90, entryFee: 0, exitFee: 0,
    openedAt: '2026-11-17T03:00:00Z', closedAt: '2026-11-17T04:00:00Z',
  });
  assert.equal(calculateBotPerformanceReport({ bot, orders: lossOnly, now: BASE_NOW }).profitFactor, 0);

  // Mixed: +30 win, -10 loss -> PF = 3.0
  const mixed = [
    ...makeCompletedTradePair({
      seq: 3, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 130, entryFee: 0, exitFee: 0,
      openedAt: '2026-11-17T05:00:00Z', closedAt: '2026-11-17T06:00:00Z',
    }),
    ...makeCompletedTradePair({
      seq: 4, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 90, entryFee: 0, exitFee: 0,
      openedAt: '2026-11-17T07:00:00Z', closedAt: '2026-11-17T08:00:00Z',
    }),
  ];
  assert.equal(calculateBotPerformanceReport({ bot, orders: mixed, now: BASE_NOW }).profitFactor, 3);
});

test('Step 4 Test 7: Maximum drawdown calculation from equity curve peak-to-trough', () => {
  const bot = makeBot({ id: 'bot_dd', config: { investmentAmount: 100 } });
  // Start 100 -> Win +20 (peak 120) -> Loss -18 (102) -> Loss -12 (trough 90, dd = $30 / 120 = 25%) -> Win +15 (105)
  const orders: Order[] = [
    ...makeCompletedTradePair({ seq: 1, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 120, entryFee: 0, exitFee: 0, openedAt: '2026-11-10T01:00:00Z', closedAt: '2026-11-10T02:00:00Z' }),
    ...makeCompletedTradePair({ seq: 2, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 82, entryFee: 0, exitFee: 0, openedAt: '2026-11-11T01:00:00Z', closedAt: '2026-11-11T02:00:00Z' }),
    ...makeCompletedTradePair({ seq: 3, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 88, entryFee: 0, exitFee: 0, openedAt: '2026-11-12T01:00:00Z', closedAt: '2026-11-12T02:00:00Z' }),
    ...makeCompletedTradePair({ seq: 4, botId: bot.id, qty: 1, entryPrice: 100, exitPrice: 115, entryFee: 0, exitFee: 0, openedAt: '2026-11-13T01:00:00Z', closedAt: '2026-11-13T02:00:00Z' }),
  ];

  const report = calculateBotPerformanceReport({ bot, orders, now: BASE_NOW });
  assert.equal(report.maxDrawdownUsd, 30);
  assert.equal(report.maxDrawdownPct, 25);
  assert.equal(report.equityCurve.length, 4);
  assert.equal(report.equityCurve[2].equity, 90);
  assert.equal(report.equityCurve[2].drawdownPct, 25);
});

test('Step 4 Test 8: Consecutive wins and consecutive losses tracking', () => {
  const bot = makeBot({ id: 'bot_streak' });
  // Sequence: W, W, L, L, L, W -> maxConsecWins = 2, maxConsecLosses = 3, curW = 1, curL = 0
  const outcomes = [105, 108, 95, 96, 94, 110];
  const orders: Order[] = outcomes.flatMap((exitP, idx) =>
    makeCompletedTradePair({
      seq: idx + 1,
      botId: bot.id,
      qty: 1,
      entryPrice: 100,
      exitPrice: exitP,
      entryFee: 0,
      exitFee: 0,
      openedAt: `2026-11-1${idx + 1}T01:00:00Z`,
      closedAt: `2026-11-1${idx + 1}T02:00:00Z`,
    })
  );

  const report = calculateBotPerformanceReport({ bot, orders, now: BASE_NOW });
  assert.equal(report.consecutiveWins, 2);
  assert.equal(report.consecutiveLosses, 3);
  assert.equal(report.currentConsecutiveWins, 1);
  assert.equal(report.currentConsecutiveLosses, 0);
});

test('Step 4 Test 9: Strategy-wise comparison across all 7 Spot strategies independently', () => {
  const bots: BotModel[] = SUPPORTED_SPOT_STRATEGIES.map((strategy, idx) =>
    makeBot({ id: `strat_bot_${idx}`, name: `${strategy} Bot`, strategy })
  );

  // Populate 6 winning trades for REAL_SMART_CONFLUENCE and 5 losing trades for SCALP; leave others with 0 or <5
  const orders: Order[] = [];
  for (let i = 0; i < 6; i++) {
    orders.push(
      ...makeCompletedTradePair({
        seq: i + 1,
        botId: 'strat_bot_0', // REAL_SMART_CONFLUENCE
        qty: 1,
        entryPrice: 100,
        exitPrice: 112,
        entryFee: 0.1,
        exitFee: 0.112,
        openedAt: `2026-11-1${i + 1}T01:00:00Z`,
        closedAt: `2026-11-1${i + 1}T02:00:00Z`,
      })
    );
  }
  for (let i = 0; i < 5; i++) {
    orders.push(
      ...makeCompletedTradePair({
        seq: 100 + i,
        botId: 'strat_bot_6', // SCALP
        qty: 1,
        entryPrice: 100,
        exitPrice: 97,
        entryFee: 0.1,
        exitFee: 0.097,
        openedAt: `2026-11-1${i + 1}T03:00:00Z`,
        closedAt: `2026-11-1${i + 1}T04:00:00Z`,
      })
    );
  }
  // Give GRID 2 trades (<5 -> UNDER OBSERVATION)
  for (let i = 0; i < 2; i++) {
    orders.push(
      ...makeCompletedTradePair({
        seq: 200 + i,
        botId: 'strat_bot_1', // GRID
        qty: 1,
        entryPrice: 100,
        exitPrice: 106,
        entryFee: 0.1,
        exitFee: 0.106,
        openedAt: `2026-11-1${i + 1}T05:00:00Z`,
        closedAt: `2026-11-1${i + 1}T06:00:00Z`,
      })
    );
  }

  const reports = buildStrategyValidationReports({ bots, orders, now: BASE_NOW });
  assert.equal(reports.length, 7);
  for (const s of SUPPORTED_SPOT_STRATEGIES) {
    assert.ok(reports.some((r) => r.strategy === s), `Missing report for ${s}`);
  }

  const confluence = reports.find((r) => r.strategy === 'REAL_SMART_CONFLUENCE')!;
  const scalp = reports.find((r) => r.strategy === 'SCALP')!;
  const grid = reports.find((r) => r.strategy === 'GRID')!;
  const dca = reports.find((r) => r.strategy === 'DCA')!;

  assert.equal(confluence.validationStatus, 'POSITIVE PERFORMANCE');
  assert.equal(confluence.classification, 'POSITIVE_NET_PNL');
  assert.equal(scalp.validationStatus, 'HIGH RISK'); // 5 consecutive losses >= 4 & negative PnL
  assert.equal(scalp.classification, 'NEGATIVE_NET_PNL');
  assert.equal(grid.validationStatus, 'UNDER OBSERVATION');
  assert.equal(dca.validationStatus, 'INSUFFICIENT DATA');

  const best = findBestValidatedStrategy(reports);
  assert.ok(best);
  assert.equal(best!.strategy, 'REAL_SMART_CONFLUENCE');
});

test('Step 4 Test 10: Insufficient data handling across 7D/30D/60D/90D and blocking premature best-strategy claim', () => {
  const bots = [
    makeBot({ id: 'b_insuff_grid', strategy: 'GRID' }),
    makeBot({ id: 'b_insuff_dca', strategy: 'DCA' }),
  ];

  // Only 3 trades (< 5 minimum), two within 7D, one 45 days ago (outside 30D, inside 60D)
  const orders: Order[] = [
    ...makeCompletedTradePair({ seq: 1, botId: 'b_insuff_grid', qty: 1, entryPrice: 100, exitPrice: 115, entryFee: 0.1, exitFee: 0.1, openedAt: '2026-11-16T01:00:00Z', closedAt: '2026-11-16T02:00:00Z' }),
    ...makeCompletedTradePair({ seq: 2, botId: 'b_insuff_grid', qty: 1, entryPrice: 100, exitPrice: 115, entryFee: 0.1, exitFee: 0.1, openedAt: '2026-11-17T01:00:00Z', closedAt: '2026-11-17T02:00:00Z' }),
    ...makeCompletedTradePair({ seq: 3, botId: 'b_insuff_grid', qty: 1, entryPrice: 100, exitPrice: 120, entryFee: 0.1, exitFee: 0.1, openedAt: '2026-10-03T01:00:00Z', closedAt: '2026-10-03T02:00:00Z' }),
  ];

  const reports90d = buildStrategyValidationReports({ bots, orders, dateRange: '90D', now: BASE_NOW });
  const grid90 = reports90d.find((r) => r.strategy === 'GRID')!;
  assert.equal(grid90.totalCompletedTrades, 3);
  assert.ok(grid90.totalCompletedTrades < MIN_VALIDATED_COMPLETED_TRADES);
  assert.equal(grid90.validationStatus, 'UNDER OBSERVATION');
  assert.equal(grid90.periodConsistency.trades7d, 2);
  assert.equal(grid90.periodConsistency.trades30d, 2);
  assert.equal(grid90.periodConsistency.trades60d, 3);
  assert.equal(grid90.periodConsistency.trades90d, 3);

  // Even though net PnL is positive, findBestValidatedStrategy MUST return null when < 5 trades
  assert.equal(findBestValidatedStrategy(reports90d), null);

  // Non-Spot strategy FUTURES_GRID is flagged as outside Crypto Spot scope
  const futuresBot = makeBot({ id: 'b_fut', strategy: 'FUTURES_GRID' as StrategyType });
  const futReports = buildStrategyValidationReports({ bots: [futuresBot], orders: [], now: BASE_NOW });
  const futRep = futReports.find((r) => r.strategy === 'FUTURES_GRID')!;
  assert.equal(futRep.isSpotSupported, false);
  assert.equal(futRep.validationStatus, 'INSUFFICIENT DATA');
});

test('Step 4 Test 11: Empty trading history handling returns zeroed safe metrics with INSUFFICIENT DATA', () => {
  const bot = makeBot({ id: 'bot_empty', config: { investmentAmount: 500 } });
  const report = calculateBotPerformanceReport({ bot, orders: [], now: BASE_NOW });

  assert.equal(report.totalCompletedTrades, 0);
  assert.equal(report.winningTrades, 0);
  assert.equal(report.losingTrades, 0);
  assert.equal(report.winRate, null);
  assert.equal(report.profitFactor, null);
  assert.equal(report.grossProfit, 0);
  assert.equal(report.grossLoss, 0);
  assert.equal(report.tradingFees, 0);
  assert.equal(report.slippageCost, 0);
  assert.equal(report.netRealizedPnl, 0);
  assert.equal(report.maxDrawdownPct, 0);
  assert.equal(report.equityCurve.length, 0);
  assert.equal(report.validationStatus, 'INSUFFICIENT DATA');
});

test('Step 4 Test 12: OPEN and PENDING orders are excluded from completed trades', () => {
  const bot = makeBot({ id: 'bot_open_pending' });
  const orders: Order[] = [
    makeOrder({ id: 'open_1', botId: bot.id, side: 'BUY', status: 'OPEN', price: 50000, amount: 0.01, filledQuantity: 0 }),
    makeOrder({ id: 'pend_1', botId: bot.id, side: 'SELL', status: 'PENDING' as Order['status'], price: 52000, amount: 0.01, filledQuantity: 0 }),
  ];

  const report = calculateBotPerformanceReport({ bot, orders, now: BASE_NOW });
  assert.equal(report.totalCompletedTrades, 0);
  assert.equal(report.excludedOpenOrdersCount, 2);
  assert.equal(report.netRealizedPnl, 0);
});

test('Step 4 Test 13: CANCELED and EXPIRED orders are excluded from completed trades', () => {
  const bot = makeBot({ id: 'bot_canc_exp' });
  const orders: Order[] = [
    makeOrder({ id: 'can_1', botId: bot.id, side: 'BUY', status: 'CANCELED', price: 50000, amount: 0.01, filledQuantity: 0 }),
    makeOrder({ id: 'exp_1', botId: bot.id, side: 'SELL', status: 'EXPIRED', price: 51000, amount: 0.01, filledQuantity: 0 }),
  ];

  const report = calculateBotPerformanceReport({ bot, orders, now: BASE_NOW });
  assert.equal(report.totalCompletedTrades, 0);
  assert.equal(report.excludedCanceledExpiredCount, 2);
  assert.equal(report.netRealizedPnl, 0);
});

test('Step 4 Test 18: Wallet ledger reconciliation & read-only Data Integrity diagnostics without mutating history', () => {
  const bot = makeBot({
    id: 'bot_integ',
    winCount: 5, // Inflated legacy counter diverging from real completed trades (0)
    lossCount: 0,
    totalPnL: 99.99,
  });

  const wallet: WalletAccount = bootstrapWalletAccount({
    mode: 'PAPER',
    currentBalance: 1000,
    initialDeposit: 1000,
    now: BASE_NOW,
  });
  // Inject a duplicate idempotencyKey and mismatched cash reservation to test detection
  const corruptedWallet: WalletAccount = {
    ...wallet,
    availableUsdt: 850, // Deliberately diverges from totalCash (1000) - reservedUsdt (0)
    ledger: [
      ...wallet.ledger,
      {
        txId: 'dup_tx_1',
        idempotencyKey: 'same_key',
        timestamp: BASE_NOW.toISOString(),
        mode: 'PAPER',
        type: 'BUY_FEE',
        asset: 'USDT',
        cashDelta: -2.5,
        availableCashDelta: -2.5,
        reservedCashDelta: 0,
        assetDelta: 0,
        freeAssetDelta: 0,
        lockedAssetDelta: 0,
        fee: 2.5,
        balanceAfter: 997.5,
        availableAfter: 997.5,
        reservedAfter: 0,
        orderId: 'ord_fee_mismatch',
        botId: bot.id,
        note: 'Fee mismatch test',
      },
      {
        txId: 'dup_tx_2',
        idempotencyKey: 'same_key',
        timestamp: BASE_NOW.toISOString(),
        mode: 'PAPER',
        type: 'BALANCE_ADJUSTMENT',
        asset: 'USDT',
        cashDelta: 0,
        availableCashDelta: 0,
        reservedCashDelta: 0,
        assetDelta: 0,
        freeAssetDelta: 0,
        lockedAssetDelta: 0,
        balanceAfter: 997.5,
        availableAfter: 997.5,
        reservedAfter: 0,
        note: 'Duplicate fill key',
      },
    ],
  };

  const dirtyOrders: Order[] = [
    makeOrder({ id: 'dup_ord', botId: bot.id, side: 'BUY', price: 100, amount: 1, fee: 0.1, timestamp: '2026-11-18T01:00:00Z' }),
    makeOrder({ id: 'dup_ord', botId: bot.id, side: 'BUY', price: 100, amount: 1, fee: 0.1, timestamp: '2026-11-18T01:00:00Z' }),
    makeOrder({ id: 'orphan_sell', botId: bot.id, side: 'SELL', symbol: 'SOL/USDT', price: 150, amount: 2, fee: 0.3, timestamp: '2026-11-18T02:00:00Z' }),
    makeOrder({ id: 'ord_fee_mismatch', botId: bot.id, side: 'BUY', symbol: 'ETH/USDT', price: 2000, amount: 0.1, fee: 0.2, timestamp: '2026-11-18T03:00:00Z' }),
  ];

  const ordersCopyBefore = JSON.stringify(dirtyOrders);
  const botCopyBefore = JSON.stringify(bot);

  const report = runDataIntegrityCheck({
    bots: [bot],
    orders: dirtyOrders,
    wallet: corruptedWallet,
    now: BASE_NOW,
  });

  assert.equal(report.status, 'ISSUES_DETECTED');
  const codes = new Set(report.issues.map((i) => i.code));
  assert.ok(codes.has('DUPLICATE_ORDER_ID'));
  assert.ok(codes.has('MISSING_ENTRY_RECORD'));
  assert.ok(codes.has('DUPLICATE_FILL_KEY'));
  assert.ok(codes.has('UNMATCHED_FEE'));
  assert.ok(codes.has('UNEXPLAINED_WALLET_DELTA'));
  assert.ok(codes.has('BOT_COUNTER_DIVERGENCE'));

  // Strictly read-only: NEVER rewrite orders or bot counters
  assert.equal(JSON.stringify(dirtyOrders), ordersCopyBefore);
  assert.equal(JSON.stringify(bot), botCopyBefore);

  // Verify clean wallet + clean orders passes CLEAN
  let cleanWallet = bootstrapWalletAccount({ mode: 'PAPER', currentBalance: 1000, initialDeposit: 1000, now: BASE_NOW });
  const res = reserveBuyOrderCash(cleanWallet, {
    orderId: 'clean_b1',
    botId: 'clean_bot',
    symbol: 'BTC/USDT',
    principal: 100,
    feeRate: 0.001,
    now: BASE_NOW,
  });
  assert.equal(res.ok, true);
  cleanWallet = res.wallet;
  const cleanOrders: Order[] = [
    makeOrder({ id: 'clean_b1', botId: 'clean_bot', side: 'BUY', status: 'OPEN', price: 50000, amount: 0.002, fee: 0.1, filledQuantity: 0 }),
  ];
  const cleanReport = runDataIntegrityCheck({
    bots: [makeBot({ id: 'clean_bot' })],
    orders: cleanOrders,
    wallet: cleanWallet,
    now: BASE_NOW,
  });
  assert.equal(cleanReport.status, 'CLEAN');
  assert.equal(cleanReport.issues.length, 0);
});
