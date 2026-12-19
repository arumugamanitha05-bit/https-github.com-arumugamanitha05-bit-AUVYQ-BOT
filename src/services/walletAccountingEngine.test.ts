import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPOT_FEE_RATE,
  addDec,
  adjustWalletCash,
  bootstrapWalletAccount,
  calculateAssetUnrealizedPnl,
  calculateWalletEquitySummary,
  cancelBuyOrderReservation,
  cancelSellOrderReservation,
  compactWalletLedgerForStorage,
  createWalletAccount,
  executeSpotBuy,
  executeSpotSell,
  getWalletNetInvestedUsdt,
  hasAppliedTransactionKey,
  liquidateSpotHoldingsToUsdt,
  mulDec,
  reconcileMissingSpotBuyFillEntries,
  reconcileOrphanedWalletLocks,
  reconcileSpotWalletWithOpenBots,
  reconcileWalletAccount,
  reserveBuyOrderCash,
  reserveSellOrderAsset,
  roundDec,
  subDec,
} from './walletAccountingEngine';
import { DEFAULT_MAX_OPEN_POSITIONS, evaluateBotMarketTick } from './botExecutionEngine';
import { BotModel, CryptoTicker } from '../types/trading';

const baseTickerBtc: CryptoTicker = {
  symbol: 'BTC/USDT',
  name: 'Bitcoin',
  baseAsset: 'BTC',
  quoteAsset: 'USDT',
  price: 50000,
  change24h: 0,
  high24h: 51000,
  low24h: 49000,
  volume24h: 1_000_000_000,
  sparkline: [50000, 50000, 50000, 50000, 50000, 50000],
};

function makeBot(id: string, investmentAmount: number, overrides: Partial<BotModel> = {}): BotModel {
  return {
    id,
    name: `Bot ${id}`,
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
    activeOrdersCount: 0,
    maxOpenPositions: DEFAULT_MAX_OPEN_POSITIONS,
    openPosition: null,
    config: {
      investmentAmount,
      gridCount: 4,
      takeProfitPercent: 2.0,
      stopLossPercent: 2.0,
    },
    logs: [],
    ...overrides,
  };
}

// Test A: BUY $100: principal and entry fee correctly accounted
test('Phase 2 Test A: BUY $100 principal and entry fee correctly accounted', () => {
  const wallet = createWalletAccount('PAPER', 1000);
  // 0.002 BTC @ $50,000 = $100.00 principal; 0.1% entry fee = $0.10 USDT -> total deduction = $100.10
  const res = executeSpotBuy(wallet, {
    orderId: 'ord_buy_100',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.002,
  });

  assert.equal(res.ok, true);
  assert.equal(res.principal, 100);
  assert.equal(res.fee, 0.1);
  assert.equal(res.wallet.availableUsdt, 899.9);
  assert.equal(res.wallet.totalCash, 899.9);
  assert.equal(res.wallet.totalFeesPaid, 0.1);
  assert.equal(res.wallet.holdings.BTC.freeQuantity, 0.002);
  assert.equal(res.wallet.holdings.BTC.totalQuantity, 0.002);
  assert.equal(res.wallet.holdings.BTC.averageCostBasis, 50000);
  assert.equal(res.wallet.holdings.BTC.remainingEntryFee, 0.1);

  const rec = reconcileWalletAccount({ wallet: res.wallet, tickers: [baseTickerBtc] });
  assert.equal(rec.isBalanced, true);
});

// Test B: SELL an existing holding: correct proceeds and exit fee
test('Phase 2 Test B: SELL an existing holding credits proceeds minus exit fee', () => {
  let wallet = createWalletAccount('PAPER', 1000);
  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_b1',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.002,
  }).wallet;

  // Sell 0.002 BTC @ $55,000 -> proceeds = $110.00, exit fee = $0.11, net cash delta = +$109.89
  const sellRes = executeSpotSell(wallet, {
    orderId: 'ord_s1',
    symbol: 'BTC/USDT',
    price: 55000,
    quantity: 0.002,
  });

  assert.equal(sellRes.ok, true);
  assert.equal(sellRes.wallet.availableUsdt, 1009.79); // 899.90 + 110.00 - 0.11 = 1009.79
  assert.equal(sellRes.fee, 0.11);
  assert.equal(sellRes.wallet.holdings.BTC.totalQuantity, 0);
  assert.equal(sellRes.wallet.holdings.BTC.freeQuantity, 0);
  const rec = reconcileWalletAccount({ wallet: sellRes.wallet, tickers: [baseTickerBtc] });
  assert.equal(rec.isBalanced, true);
});

// Test C: Partial SELL: remaining quantity and average cost basis correct
test('Phase 2 Test C: Partial SELL preserves averageCostBasis & remaining quantity', () => {
  let wallet = createWalletAccount('PAPER', 10000);
  // Buy 0.1 BTC @ $50,000 ($5,000 principal, $5 entry fee)
  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_b_partial',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.1,
  }).wallet;

  // Sell 0.04 BTC (40%) @ $60,000 ($2,400 proceeds, $2.40 exit fee)
  const sellRes = executeSpotSell(wallet, {
    orderId: 'ord_s_partial',
    symbol: 'BTC/USDT',
    price: 60000,
    quantity: 0.04,
  });

  assert.equal(sellRes.ok, true);
  assert.equal(sellRes.wallet.holdings.BTC.freeQuantity, 0.06);
  assert.equal(sellRes.wallet.holdings.BTC.totalQuantity, 0.06);
  assert.equal(sellRes.wallet.holdings.BTC.averageCostBasis, 50000);
  // Allocated entry fee for 40% sold = 40% of $5.00 = $2.00; remaining fee pool = $3.00
  assert.equal(sellRes.allocatedEntryFee, 2);
  assert.equal(sellRes.wallet.holdings.BTC.remainingEntryFee, 3);
  // Gross PnL = (60000 - 50000) * 0.04 = $400; Net = 400 - 2.00 - 2.40 = $395.60
  assert.equal(sellRes.grossRealizedPnl, 400);
  assert.equal(sellRes.realizedPnl, 395.6);
});

// Test D: Cancel BUY LIMIT: reserved USDT released
test('Phase 2 Test D: Cancel BUY LIMIT releases reserved USDT back to available', () => {
  const wallet = createWalletAccount('PAPER', 1000);
  const res = reserveBuyOrderCash(wallet, {
    orderId: 'ord_lim_buy_1',
    botId: 'bot_1',
    symbol: 'BTC/USDT',
    principal: 500,
  });

  assert.equal(res.ok, true);
  // Principal 500 + est fee 0.50 = 500.50 reserved
  assert.equal(res.wallet.reservedUsdt, 500.5);
  assert.equal(res.wallet.availableUsdt, 499.5);
  assert.equal(res.wallet.totalCash, 1000);

  const rel = cancelBuyOrderReservation(res.wallet, {
    orderId: 'ord_lim_buy_1',
    reason: 'User canceled OPEN BUY LIMIT',
  });

  assert.equal(rel.ok, true);
  assert.equal(rel.wallet.reservedUsdt, 0);
  assert.equal(rel.wallet.availableUsdt, 1000);
  assert.equal(rel.wallet.totalCash, 1000);
  assert.equal(Object.keys(rel.wallet.cashReservations).length, 0);

  const rec = reconcileWalletAccount({ wallet: rel.wallet, tickers: [baseTickerBtc] });
  assert.equal(rec.isBalanced, true);
});

// Test E: Cancel SELL LIMIT: reserved asset quantity released
test('Phase 2 Test E: Cancel SELL LIMIT releases reserved asset back to freeQuantity', () => {
  let wallet = createWalletAccount('PAPER', 10000);
  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_b_e',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.1,
  }).wallet;

  const resSell = reserveSellOrderAsset(wallet, {
    orderId: 'ord_sell_lim_1',
    botId: 'bot_1',
    symbol: 'BTC/USDT',
    quantity: 0.04,
  });

  assert.equal(resSell.ok, true);
  assert.equal(resSell.wallet.holdings.BTC.freeQuantity, 0.06);
  assert.equal(resSell.wallet.holdings.BTC.lockedQuantity, 0.04);
  assert.equal(resSell.wallet.holdings.BTC.totalQuantity, 0.1);

  const relSell = cancelSellOrderReservation(resSell.wallet, {
    orderId: 'ord_sell_lim_1',
    botId: 'bot_1',
    symbol: 'BTC/USDT',
    quantity: 0.04,
  });

  assert.equal(relSell.ok, true);
  assert.equal(relSell.wallet.holdings.BTC.freeQuantity, 0.1);
  assert.equal(relSell.wallet.holdings.BTC.lockedQuantity, 0);
  assert.equal(relSell.wallet.holdings.BTC.totalQuantity, 0.1);

  const rec = reconcileWalletAccount({ wallet: relSell.wallet, tickers: [baseTickerBtc] });
  assert.equal(rec.isBalanced, true);
});

// Test F: Multiple BUY fills: weighted average cost basis correct
test('Phase 2 Test F: Multiple BUY fills use quantity-weighted average cost basis', () => {
  let wallet = createWalletAccount('PAPER', 20000);
  // Fill 1: 0.1 BTC @ $40,000 = $4,000
  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_f1',
    symbol: 'BTC/USDT',
    price: 40000,
    quantity: 0.1,
  }).wallet;

  // Fill 2: 0.3 BTC @ $60,000 = $18,000? Wait: keep within 20000 -> 0.1 @ 40000 ($4000) + 0.2 @ 55000 ($11000) = $15,000 / 0.3 = $50,000 weighted avg!
  // Unweighted avg would be (40000 + 55000)/2 = 47500 (WRONG). Weighted = (0.1*40000 + 0.2*55000) / 0.3 = 15000 / 0.3 = 50000.
  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_f2',
    symbol: 'BTC/USDT',
    price: 55000,
    quantity: 0.2,
  }).wallet;

  assert.equal(wallet.holdings.BTC.totalQuantity, 0.3);
  assert.equal(wallet.holdings.BTC.averageCostBasis, 50000);
  assert.notEqual(wallet.holdings.BTC.averageCostBasis, 47500);
  // Entry fees: $4.00 + $11.00 = $15.00
  assert.equal(wallet.holdings.BTC.remainingEntryFee, 15);
});

// Test G: Realized PnL: correct net result after both fees
test('Phase 2 Test G: Realized PnL matches (Exit - AvgCost)*Qty - AllocatedEntryFee - ExitFee', () => {
  let wallet = createWalletAccount('PAPER', 10000);
  // Buy 0.1 BTC @ $50,000 -> principal $5000, entry fee $5.00
  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_g_buy',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.1,
  }).wallet;

  // Sell 0.1 BTC @ $52,000 -> proceeds $5200, exit fee $5.20
  const sellRes = executeSpotSell(wallet, {
    orderId: 'ord_g_sell',
    symbol: 'BTC/USDT',
    price: 52000,
    quantity: 0.1,
  });

  // Gross = (52000 - 50000) * 0.1 = $200.00
  // Net = 200.00 - 5.00 - 5.20 = $189.80
  // Verify ending cash: 10000 - 5000 - 5 + 5200 - 5.20 = 10189.80 -> cash profit == +189.80!
  assert.equal(sellRes.grossRealizedPnl, 200);
  assert.equal(sellRes.allocatedEntryFee, 5);
  assert.equal(sellRes.fee, 5.2);
  assert.equal(sellRes.realizedPnl, 189.8);
  assert.equal(sellRes.wallet.realizedPnl, 189.8);
  assert.equal(sellRes.wallet.availableUsdt, 10189.8);
});

// Test H: Unrealized PnL: correct mark-to-market calculation
test('Phase 2 Test H: Unrealized PnL mark-to-market equals (MarketPrice - AvgCostBasis) * RemainingQty', () => {
  let wallet = createWalletAccount('PAPER', 10000);
  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_h_buy',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.1,
  }).wallet;

  const markTicker: CryptoTicker = { ...baseTickerBtc, price: 54250 };
  const directUpnl = calculateAssetUnrealizedPnl(wallet.holdings.BTC, 54250);
  const summary = calculateWalletEquitySummary(wallet, [markTicker]);

  // (54250 - 50000) * 0.1 = +$425.00
  assert.equal(directUpnl, 425);
  assert.equal(summary.unrealizedPnl, 425);
  assert.equal(summary.spotMarketValue, 5425);
});

// Test I: Total Equity equals Available + Reserved + Holdings Market Value (no double counting)
test('Phase 2 Test I: Total Equity single-counts Available + Reserved + Spot Market Value', () => {
  let wallet = createWalletAccount('PAPER', 10000);
  // Realize a +$189.80 profit first (same as Test G) -> cash becomes $10,189.80
  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_i_b1',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.1,
  }).wallet;
  wallet = executeSpotSell(wallet, {
    orderId: 'ord_i_s1',
    symbol: 'BTC/USDT',
    price: 52000,
    quantity: 0.1,
  }).wallet;

  // Buy 0.05 BTC @ $52,000 -> principal $2,600, fee $2.60 -> cash = $7,587.20
  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_i_b2',
    symbol: 'BTC/USDT',
    price: 52000,
    quantity: 0.05,
  }).wallet;

  // Reserve $1,000 (+ $1.00 est fee = $1,001.00) on an OPEN BUY LIMIT -> Available = $6,586.20, Reserved = $1,001.00
  wallet = reserveBuyOrderCash(wallet, {
    orderId: 'ord_i_res',
    symbol: 'BTC/USDT',
    principal: 1000,
  }).wallet;

  // Current market price rises to $54,000 -> 0.05 BTC value = $2,700.00
  const tickerAt54k: CryptoTicker = { ...baseTickerBtc, price: 54000 };
  const summary = calculateWalletEquitySummary(wallet, [tickerAt54k]);

  assert.equal(summary.availableUsdt, 6586.2);
  assert.equal(summary.reservedUsdt, 1001);
  assert.equal(summary.totalCash, 7587.2);
  assert.equal(summary.spotMarketValue, 2700);
  // Total Equity = 6586.20 + 1001.00 + 2700.00 = 10287.20 (realizedPnL +189.80 NOT added twice!)
  assert.equal(summary.totalEquity, 10287.2);
  assert.equal(
    summary.totalEquity,
    addDec(addDec(summary.availableUsdt, summary.reservedUsdt, 8), summary.spotMarketValue, 8)
  );
});

// Test J: Duplicate transaction prevention: second execution rejected
test('Phase 2 Test J: Duplicate transaction with same orderId / idempotencyKey is rejected', () => {
  const wallet = createWalletAccount('PAPER', 5000);
  const first = executeSpotBuy(wallet, {
    orderId: 'ord_dup_test',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.05,
  });
  assert.equal(first.ok, true);

  // Second attempt with identical orderId must be rejected and NOT deduct balance twice
  const second = executeSpotBuy(first.wallet, {
    orderId: 'ord_dup_test',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.05,
  });

  assert.equal(second.ok, false);
  assert.equal(second.duplicate, true);
  assert.equal(second.wallet.availableUsdt, first.wallet.availableUsdt);
  assert.equal(second.wallet.holdings.BTC.totalQuantity, 0.05);
});

// Test K: Negative cash prevention: over-allocation or overspending rejected
test('Phase 2 Test K: Negative cash and overspending rejected without mutating wallet', () => {
  const wallet = createWalletAccount('PAPER', 500);
  // Try buying $600 worth (0.012 BTC @ $50,000) -> exceeds $500 available
  const overBuy = executeSpotBuy(wallet, {
    orderId: 'ord_over_buy',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.012,
  });
  assert.equal(overBuy.ok, false);
  assert.equal(overBuy.rejected, true);
  assert.equal(overBuy.wallet.availableUsdt, 500);

  // Try reserving $500 principal when principal + 0.1% fee ($500.50) > $500
  const overReserve = reserveBuyOrderCash(wallet, {
    orderId: 'ord_over_res',
    symbol: 'BTC/USDT',
    principal: 500,
  });
  assert.equal(overReserve.ok, false);
  assert.equal(overReserve.rejected, true);
  assert.equal(overReserve.wallet.availableUsdt, 500);
  assert.equal(overReserve.wallet.reservedUsdt, 0);
});

// Test L: Multi-bot capital isolation: one bot cannot spend another bot's allocation
test('Phase 2 Test L: Multi-bot capital isolation prevents Bot A from spending Bot B allocation', () => {
  let wallet = createWalletAccount('PAPER', 1000);
  const botA = makeBot('bot_A', 400);
  const botB = makeBot('bot_B', 600);

  // Bot B reserves its full $599 (+ $0.599 est fee = $599.599) from wallet
  const resB = reserveBuyOrderCash(wallet, {
    orderId: 'ord_botB_1',
    botId: botB.id,
    symbol: 'BTC/USDT',
    principal: 599,
    bot: botB,
  });
  assert.equal(resB.ok, true);
  wallet = resB.wallet;

  // Bot A tries to buy $450 (exceeds Bot A's own $400 allocation even if checking or exceeds remaining available)
  const overAllocBotA = executeSpotBuy(wallet, {
    orderId: 'ord_botA_over',
    botId: botA.id,
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.009, // $450 principal + $0.45 fee = $450.45 > $400 cap
    bot: botA,
  });
  assert.equal(overAllocBotA.ok, false);
  assert.equal(overAllocBotA.rejected, true);

  // Even when wallet has plenty of cash ($10,000), Bot A with $400 allocation cannot spend $450
  const largeWallet = createWalletAccount('PAPER', 10000);
  const capCheck = executeSpotBuy(largeWallet, {
    orderId: 'ord_botA_cap',
    botId: botA.id,
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.009,
    bot: botA,
  });
  assert.equal(capCheck.ok, false);
  assert.equal(capCheck.rejected, true);

  // Meanwhile Bot A cannot spend Bot B's reserved cash either
  const crossSpend = executeSpotBuy(wallet, {
    orderId: 'ord_botA_cross',
    botId: botA.id,
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.0085, // $425 > $400.40 remaining available USDT
  });
  assert.equal(crossSpend.ok, false);
  assert.equal(crossSpend.rejected, true);
});

// Test M: Ledger reconciliation: Initial Deposit + Net Cash Movements = Current Cash
test('Phase 2 Test M: Full ledger reconciliation verifies cash, reservations, holdings, PnL, equity', () => {
  let wallet = createWalletAccount('PAPER', 5000);
  wallet = reserveBuyOrderCash(wallet, {
    orderId: 'ord_m_1',
    botId: 'bot_m',
    symbol: 'BTC/USDT',
    principal: 2000,
  }).wallet;

  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_m_1',
    botId: 'bot_m',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.04,
  }).wallet;

  wallet = reserveSellOrderAsset(wallet, {
    orderId: 'ord_m_2',
    botId: 'bot_m',
    symbol: 'BTC/USDT',
    quantity: 0.02,
  }).wallet;

  wallet = executeSpotSell(wallet, {
    orderId: 'ord_m_2',
    botId: 'bot_m',
    symbol: 'BTC/USDT',
    price: 55000,
    quantity: 0.02,
    fromReserved: true,
  }).wallet;

  const report = reconcileWalletAccount({
    wallet,
    tickers: [{ ...baseTickerBtc, price: 54000 }],
    bots: [makeBot('bot_m', 5000)],
  });

  const expectedCash = roundDec(addDec(report.initialDeposit, report.netCashMovements, 8), 8);
  assert.equal(report.status, 'RECONCILED');
  assert.equal(report.isBalanced, true);
  assert.equal(report.discrepancies.length, 0);
  assert.equal(report.actualTotalCash, expectedCash);
  assert.equal(report.expectedTotalEquity, report.actualTotalEquity);
});

// Test N: Reload / persistence & pre-ledger existing data preservation
test('Phase 2 Test N: Reload/persistence & non-destructive legacy profile bootstrap', () => {
  let wallet = createWalletAccount('PAPER', 2500);
  wallet = executeSpotBuy(wallet, {
    orderId: 'ord_n_1',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.02,
  }).wallet;
  wallet = reserveBuyOrderCash(wallet, {
    orderId: 'ord_n_res',
    symbol: 'BTC/USDT',
    principal: 500,
  }).wallet;

  // Simulate JSON serialize/deserialize across page reload
  const serialized = JSON.stringify(wallet);
  const reloaded = bootstrapWalletAccount({
    existingWallet: JSON.parse(serialized),
    mode: 'PAPER',
    currentBalance: wallet.availableUsdt,
    initialDeposit: wallet.initialDeposit,
  });

  assert.equal(reloaded.availableUsdt, wallet.availableUsdt);
  assert.equal(reloaded.reservedUsdt, wallet.reservedUsdt);
  assert.equal(reloaded.holdings.BTC.totalQuantity, 0.02);
  assert.equal(reloaded.ledger.length, wallet.ledger.length);
  const rec = reconcileWalletAccount({ wallet: reloaded, tickers: [baseTickerBtc] });
  assert.equal(rec.isBalanced, true);

  // Legacy existing user data without WalletAccount yet (paperBalance = $48,520.45, initial = $50,000)
  // Must preserve exact cash balance and report informational discrepancy rather than overwriting or faking tx
  const legacyWallet = bootstrapWalletAccount({
    mode: 'PAPER',
    currentBalance: 48520.45,
    initialDeposit: 50000,
  });
  assert.equal(legacyWallet.availableUsdt, 48520.45);
  assert.equal(legacyWallet.ledger.length, 0, 'Must NOT invent fake historical transactions');
  const legacyReport = reconcileWalletAccount({ wallet: legacyWallet, tickers: [baseTickerBtc] });
  assert.equal(legacyReport.isBalanced, true, 'Informational pre-ledger delta must preserve data without hard error');
  assert.equal(legacyReport.discrepancies.some((d) => d.code === 'PRE_LEDGER_HISTORICAL_DELTA' && d.severity === 'INFO'), true);
});

// Test O: Bot execution engine integration with WalletAccount (GRID reservation -> BUY fill -> TP SELL fill -> Reconciliation)
test('Phase 2 Integration: GRID bot tick execution updates WalletAccount with balanced reconciliation', () => {
  let wallet = createWalletAccount('PAPER', 5000);
  const bot = makeBot('bot_int_1', 2000, {
    activeGridOrders: [
      {
        id: 'ord_grid_buy_1',
        side: 'BUY',
        type: 'LIMIT',
        price: 50000,
        amount: 0.02, // $1,000 principal
        total: 1000,
        status: 'OPEN',
        createdAt: '10:00:00',
      },
      {
        id: 'ord_grid_buy_2',
        side: 'BUY',
        type: 'LIMIT',
        price: 49000,
        amount: 0.02, // $980 principal
        total: 980,
        status: 'OPEN',
        createdAt: '10:00:00',
      },
    ],
    activeOrdersCount: 2,
  });

  // Reserve cash for both OPEN BUY LIMIT orders upfront
  wallet = reserveBuyOrderCash(wallet, {
    orderId: 'ord_grid_buy_1',
    botId: bot.id,
    symbol: 'BTC/USDT',
    principal: 1000,
    bot,
  }).wallet;
  wallet = reserveBuyOrderCash(wallet, {
    orderId: 'ord_grid_buy_2',
    botId: bot.id,
    symbol: 'BTC/USDT',
    principal: 980,
    bot,
  }).wallet;

  assert.equal(wallet.reservedUsdt, roundDec(1001 + 980.98, 8)); // 1981.98

  // Tick 1: Price drops to 50,000 -> fills ord_grid_buy_1 ($1000 + $1 fee) & PRESERVES ord_grid_buy_2 ($980.98 reservation)
  // and places 1 Take-Profit SELL LIMIT at 50000 * 1.02 = 51000 reserving 0.02 BTC
  const tick1 = evaluateBotMarketTick(bot, { ...baseTickerBtc, price: 50000 }, true, 'PAPER', { wallet });
  assert.ok(tick1.updatedWallet);
  assert.equal(tick1.executedOrders.length, 1);
  assert.equal(tick1.updatedWallet!.reservedUsdt, 980.98);
  assert.equal(tick1.updatedWallet!.availableUsdt, 3018.02); // 5000 - 1001 filled - 980.98 preserved reserve
  assert.equal(tick1.updatedWallet!.holdings.BTC.lockedQuantity, 0.02);
  assert.equal(tick1.updatedWallet!.holdings.BTC.freeQuantity, 0);

  // Tick 2: Price rises to 51,000 -> fills Take-Profit SELL LIMIT (0.02 BTC @ 51000 = $1020 proceeds - $1.02 exit fee)
  // Preserved ord_grid_buy_2 (49000, within 4%) remains OPEN so Grid does NOT chase the pump upward with a redundant BUY
  const tick2 = evaluateBotMarketTick(tick1.updatedBot, { ...baseTickerBtc, price: 51000 }, true, 'PAPER', {
    wallet: tick1.updatedWallet,
  });
  assert.ok(tick2.updatedWallet);
  assert.equal(tick2.executedOrders.length, 1);
  // Gross PnL = (51000 - 50000) * 0.02 = $20.00; Allocated entry fee = $1.00; Exit fee = $1.02 -> Net PnL = $17.98
  assert.equal(tick2.updatedWallet!.realizedPnl, 17.98);
  assert.equal(tick2.updatedWallet!.totalCash, 5017.98);
  assert.equal(tick2.updatedWallet!.reservedUsdt, 980.98);
  assert.equal(tick2.updatedWallet!.availableUsdt, 4037);
  assert.equal(tick2.updatedWallet!.holdings.BTC.totalQuantity, 0);

  const report = reconcileWalletAccount({
    wallet: tick2.updatedWallet!,
    tickers: [{ ...baseTickerBtc, price: 51000 }],
    bots: [tick2.updatedBot],
    orders: [...tick1.executedOrders, ...tick1.canceledOrders, ...tick2.executedOrders],
  });
  assert.equal(report.status, 'RECONCILED');
  assert.equal(report.isBalanced, true);
  assert.equal(report.discrepancies.length, 0);
});

test('Step 2 Req 10 & 16 & 17: Grid capital reservation limits, historical balance preservation, and ledger reconciliation', () => {
  const legacyWallet = bootstrapWalletAccount({
    mode: 'PAPER',
    currentBalance: 2450.5,
    initialDeposit: 2500,
    existingHoldings: {},
  });
  assert.equal(legacyWallet.availableUsdt, 2450.5, 'Legacy wallet balance must remain unchanged on bootstrap');
  assert.equal(legacyWallet.totalCash, 2450.5);

  const limitedBot = makeBot('bot_cap_limit', 1000);
  const reserveOne = reserveBuyOrderCash(legacyWallet, {
    orderId: 'ord_res_cap_1',
    botId: limitedBot.id,
    symbol: 'BTC/USDT',
    principal: 950,
    bot: limitedBot,
  });
  assert.equal(reserveOne.ok, true);

  // Attempting to reserve another $200 exceeds bot allocation ($1000) -> rejected cleanly
  const reserveOverflow = reserveBuyOrderCash(reserveOne.wallet, {
    orderId: 'ord_res_cap_2',
    botId: limitedBot.id,
    symbol: 'BTC/USDT',
    principal: 200,
    bot: limitedBot,
  });
  assert.equal(reserveOverflow.ok, false, 'Grid capital reservation must respect bot investmentAmount');

  const rec = reconcileWalletAccount({
    wallet: reserveOne.wallet,
    tickers: [baseTickerBtc],
    bots: [{ ...limitedBot, activeGridOrders: [{ id: 'ord_res_cap_1', side: 'BUY', type: 'LIMIT', price: 50000, amount: 0.019, total: 950, status: 'OPEN', createdAt: '10:00:00' }] }],
    orders: [],
  });
  assert.equal(rec.status, 'RECONCILED');
  assert.equal(rec.isBalanced, true);
});

test('reconcileSpotWalletWithOpenBots restores missing Spot holdings & locked SELL qty from openPosition without changing cash', () => {
  const wipedWallet = createWalletAccount('PAPER', 1000);
  assert.equal(Object.keys(wipedWallet.holdings).length, 0);

  const openSpotBot = makeBot('bot_grid_btc_01', 1000, {
    openPosition: {
      id: 'pos_btc_1',
      botId: 'bot_grid_btc_01',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      entryOrderId: 'ord_btc_1',
      mode: 'PAPER',
      quantity: 0.011353,
      entryPrice: 43984,
      entryTotal: 499.35,
      entryFee: 0.5,
      openedAt: '2026-12-06T06:26:09.146Z',
    },
    activeGridOrders: [
      {
        id: 'grid_sell_tp_1',
        side: 'SELL',
        type: 'LIMIT',
        price: 45500,
        amount: 0.011353,
        total: 516.56,
        status: 'OPEN',
        createdAt: '2026-12-06T06:26:09.146Z',
      },
    ],
  });

  const reconciled = reconcileSpotWalletWithOpenBots(wipedWallet, [openSpotBot]);
  assert.equal(reconciled.availableUsdt, 1000);
  assert.equal(reconciled.holdings.BTC.totalQuantity, 0.011353);
  assert.equal(reconciled.holdings.BTC.lockedQuantity, 0.011353);
  assert.equal(reconciled.holdings.BTC.freeQuantity, 0);
  assert.equal(reconciled.holdings.BTC.averageCostBasis, roundDec(499.35 / 0.011353, 8));

  const summary = calculateWalletEquitySummary(reconciled, [{ ...baseTickerBtc, price: 45000 }]);
  assert.equal(summary.spotMarketValue, roundDec(0.011353 * 45000, 8));
  assert.equal(summary.totalEquity, roundDec(1000 + summary.spotMarketValue, 8));
});

test('getWalletNetInvestedUsdt & reconcileMissingSpotBuyFillEntries heal missing post-adjustment BUY cash deduction idempotently', () => {
  const initialWallet = createWalletAccount('PAPER', 50000);
  initialWallet.createdAt = '2026-12-01T00:00:00Z';
  initialWallet.ledger[0].timestamp = '2026-12-01T00:00:00Z';
  const adjusted = adjustWalletCash(initialWallet, {
    amountDelta: -49000,
    type: 'BALANCE_ADJUSTMENT',
    note: 'Set Paper balance to $1,000',
    now: new Date('2026-12-05T10:00:00Z'),
  });
  assert.equal(adjusted.ok, true);
  assert.equal(getWalletNetInvestedUsdt(adjusted.wallet), 1000);

  const openSpotBot = makeBot('bot_grid_btc_01', 500, {
    openPosition: {
      id: 'pos_btc_missing_1',
      botId: 'bot_grid_btc_01',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      entryOrderId: 'ord_btc_missing_1',
      mode: 'PAPER',
      quantity: 0.011353,
      entryPrice: 43984.01,
      entryTotal: 499.35,
      entryFee: 0.5,
      openedAt: '2026-12-06T06:26:09.146Z',
    },
  });

  // 1. Missing BUY fill deducts 499.35 + 0.50 = 499.85 -> leaves 500.15 USDT & stays ledger balanced
  const healed = reconcileMissingSpotBuyFillEntries(adjusted.wallet, [openSpotBot], []);
  assert.equal(healed.availableUsdt, 500.15);
  assert.equal(healed.totalCash, 500.15);
  assert.equal(getWalletNetInvestedUsdt(healed), 1000);

  const restored = reconcileSpotWalletWithOpenBots(healed, [openSpotBot]);
  const check = reconcileWalletAccount({
    wallet: restored,
    tickers: [{ ...baseTickerBtc, price: 43984.01 }],
    bots: [openSpotBot],
    orders: [],
  });
  assert.equal(check.isBalanced, true);

  // 2. Re-running is strictly idempotent
  const healedAgain = reconcileMissingSpotBuyFillEntries(restored, [openSpotBot], []);
  assert.equal(healedAgain.availableUsdt, 500.15);
  assert.equal(healedAgain.ledger.length, restored.ledger.length);
});

test('Audit #8: Duplicate transaction protection persists via hash archive after appliedTransactionKeys compaction', () => {
  let wallet = createWalletAccount('PAPER', 10000);
  const firstBuy = executeSpotBuy(wallet, {
    orderId: 'ord_ancient_1',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.01,
    idempotencyKey: 'buy_fill:ord_ancient_1',
    now: new Date('2026-12-01T00:00:00Z'),
  });
  assert.equal(firstBuy.ok, true);
  wallet = firstBuy.wallet;

  // Simulate 60 additional wallet adjustments so old key falls outside small maxIdempotencyKeys window
  for (let i = 0; i < 60; i += 1) {
    const dep = adjustWalletCash(wallet, {
      amountDelta: 1,
      idempotencyKey: `adj_spam_${i}`,
      now: new Date(Date.parse('2026-12-01T00:01:00Z') + i * 1000),
    });
    assert.equal(dep.ok, true);
    wallet = dep.wallet;
  }

  const compacted = compactWalletLedgerForStorage(wallet, 20, 15, 2500);
  assert.equal(compacted.appliedTransactionKeys.includes('buy_fill:ord_ancient_1'), false);
  assert.equal(hasAppliedTransactionKey(compacted, 'buy_fill:ord_ancient_1'), true);

  // Attempting to replay ancient BUY fill must be blocked cleanly as duplicate!
  const replayRes = executeSpotBuy(compacted, {
    orderId: 'ord_ancient_1',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.01,
    idempotencyKey: 'buy_fill:ord_ancient_1',
    now: new Date('2026-12-02T00:00:00Z'),
  });
  assert.equal(replayRes.ok, false);
  assert.equal(replayRes.duplicate, true);
  assert.equal(replayRes.wallet.availableUsdt, compacted.availableUsdt);
});

test('reconcileOrphanedWalletLocks releases deleted-bot BUY reservations & unlocks unbacked SELL holdings, and liquidateSpotHoldingsToUsdt converts idle Spot holdings to USDT', () => {
  let wallet = createWalletAccount('PAPER', 3000);

  // 1. Buy 0.02 BTC @ $50,000 ($1,000 + fee) & lock 0.02 BTC on a SELL grid order
  const buyFill = executeSpotBuy(wallet, {
    orderId: 'ord_btc_idle_1',
    botId: 'bot_deleted_1',
    symbol: 'BTC/USDT',
    price: 50000,
    quantity: 0.02,
  });
  assert.equal(buyFill.ok, true);
  wallet = buyFill.wallet;

  const sellLock = reserveSellOrderAsset(wallet, {
    orderId: 'ord_sell_orphan_1',
    botId: 'bot_deleted_1',
    symbol: 'BTC/USDT',
    quantity: 0.02,
  });
  assert.equal(sellLock.ok, true);
  wallet = sellLock.wallet;

  // 2. Also reserve $500 USDT for a BUY grid order belonging to a deleted bot
  const buyRes = reserveBuyOrderCash(wallet, {
    orderId: 'ord_buy_orphan_1',
    botId: 'bot_deleted_1',
    symbol: 'ETH/USDT',
    principal: 500,
    requestedPrice: 2500,
    remainingQuantity: 0.2,
  });
  assert.equal(buyRes.ok, true);
  wallet = buyRes.wallet;
  assert.ok(wallet.reservedUsdt > 500);
  assert.equal(wallet.holdings.BTC.lockedQuantity, 0.02);

  // 3. No bots remain running/present -> reconcileOrphanedWalletLocks frees reserved USDT & unlocks BTC
  const orphanCleanup = reconcileOrphanedWalletLocks(wallet, [], {
    releaseAllUnbackedReservations: true,
  });
  assert.equal(orphanCleanup.changed, true);
  assert.ok(orphanCleanup.releasedReserveUsdt > 500);
  assert.equal(orphanCleanup.unlockedAssetsCount, 1);
  assert.equal(orphanCleanup.wallet.reservedUsdt, 0);
  assert.equal(Object.keys(orphanCleanup.wallet.cashReservations).length, 0);
  assert.equal(orphanCleanup.wallet.holdings.BTC.lockedQuantity, 0);
  assert.equal(orphanCleanup.wallet.holdings.BTC.freeQuantity, 0.02);

  // 4. Liquidate idle Spot BTC holding back to available USDT
  const liq = liquidateSpotHoldingsToUsdt(orphanCleanup.wallet, {
    tickers: [{ ...baseTickerBtc, price: 50000 }],
  });
  assert.equal(liq.changed, true);
  assert.equal(liq.soldAssets.length, 1);
  assert.equal(liq.soldAssets[0].asset, 'BTC');
  assert.equal(liq.wallet.holdings.BTC?.totalQuantity ?? 0, 0);
  assert.equal(liq.wallet.holdings.BTC?.freeQuantity ?? 0, 0);
  assert.equal(liq.wallet.holdings.BTC?.lockedQuantity ?? 0, 0);
  assert.ok(liq.wallet.availableUsdt > 2995);

  const summaryAfterLiq = calculateWalletEquitySummary(liq.wallet, [{ ...baseTickerBtc, price: 50000 }]);
  assert.equal(summaryAfterLiq.spotMarketValue, 0);
  assert.equal(summaryAfterLiq.reservedUsdt, 0);

  const recCheck = reconcileWalletAccount({
    wallet: liq.wallet,
    tickers: [{ ...baseTickerBtc, price: 50000 }],
    bots: [],
    orders: [],
  });
  assert.equal(recCheck.isBalanced, true);
});


