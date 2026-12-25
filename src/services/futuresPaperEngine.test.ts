import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FUTURES_PAPER_BALANCE,
  analyzeFuturesBotsProfitability,
  calculateFuturesLiquidationPrice,
  calculateFuturesPaperAccountSummary,
  checkFuturesPaperEligibility,
  computeFuturesUnrealizedPnl,
  evaluateFuturesPaperBotTick,
  executeQuickExitForFuturesBot,
  optimizeFuturesBotsForProfit,
  reconcileFuturesPaperPortfolio,
  repairBotsRiskRewardList,
} from './futuresPaperEngine';
import { resolveRealExchangeFuturesMargin } from './exchangeExecutionService';
import { BotModel, CryptoTicker, Order, RealMarketAnalysisResult } from '../types/trading';

function makeFuturesBot(overrides: Partial<BotModel> = {}): BotModel {
  return {
    id: 'fut_paper_test_1',
    name: 'ETH 3x Paper Futures',
    pair: 'ETH/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: '2026-11-21T00:00:00Z',
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    config: {
      investmentAmount: 500,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 6,
      stopLossPercent: 5,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      signalCooldownMs: 0,
    },
    logs: [],
    ...overrides,
  };
}

function makeTicker(price: number, sparkline?: number[]): CryptoTicker {
  return {
    symbol: 'ETH/USDT',
    name: 'Ethereum',
    baseAsset: 'ETH',
    quoteAsset: 'USDT',
    price,
    change24h: 2.4,
    high24h: price * 1.03,
    low24h: price * 0.97,
    volume24h: 850_000_000,
    sparkline: sparkline ?? [price * 0.99, price * 0.994, price * 0.997, price],
    timestamp: Date.now(),
    source: 'BINANCE_LIVE',
    isSynthetic: false,
  };
}

function makeChart(score: number, rsi14: number, bull: boolean): RealMarketAnalysisResult {
  return {
    symbol: 'ETH/USDT',
    timeframe: '5m',
    candleCount: 60,
    lastCandleTime: Date.now(),
    overallScore: score,
    verdict: score >= 15 ? 'BUY' : score <= -15 ? 'SELL' : 'NEUTRAL',
    indicators: {
      rsi14,
      ema9: bull ? 3050 : 2950,
      ema21: 3000,
      ema50: bull ? 2980 : 3020,
      macdLine: bull ? 12 : -12,
      macdSignal: bull ? 6 : -6,
      macdHistogram: bull ? 6 : -6,
      macdCrossover: bull ? 'BULLISH_CROSS' : 'BEARISH_CROSS',
      bollingerUpper: 3120,
      bollingerMiddle: 3000,
      bollingerLower: 2880,
      bollingerPercentB: bull ? 0.55 : 0.4,
      atr14: 35,
      score,
    },
    candlestickPatterns: [],
    technicalStructure: {
      support: 2900,
      resistance: 3150,
      priceZone: 'MID_RANGE',
    },
  } as unknown as RealMarketAnalysisResult;
}

test('checkFuturesPaperEligibility blocks DEMO/LIVE and allows PAPER Futures', () => {
  const paperBot = makeFuturesBot({ mode: 'PAPER' });
  assert.equal(checkFuturesPaperEligibility(paperBot).allowed, true);

  const demoBot = makeFuturesBot({ mode: 'DEMO' });
  assert.equal(checkFuturesPaperEligibility(demoBot).allowed, false);

  const liveBot = makeFuturesBot({ mode: 'LIVE' });
  assert.equal(checkFuturesPaperEligibility(liveBot).allowed, false);

  const spotBot = makeFuturesBot({ strategy: 'GRID', mode: 'PAPER' });
  assert.equal(checkFuturesPaperEligibility(spotBot).allowed, false);
});

test('Futures Paper LONG opens with Isolated margin, computes Liquidation Price, and exits with leveraged Take-Profit', () => {
  const bot = makeFuturesBot({
    config: {
      investmentAmount: 500,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 6,
      stopLossPercent: 5,
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
  });

  // Entry tick on bullish 5m candles
  const entryRes = evaluateFuturesPaperBotTick(bot, makeTicker(3000), {
    availableFuturesMargin: DEFAULT_FUTURES_PAPER_BALANCE,
    chartAnalysis: makeChart(24, 52, true),
    now: new Date('2026-11-21T01:00:00Z'),
  });

  assert.equal(entryRes.executedOrders.length, 1);
  assert.equal(entryRes.executedOrders[0].side, 'BUY');
  assert.equal(entryRes.executedOrders[0].executionVenue, 'PAPER_FUTURES_ISOLATED');
  assert.ok(entryRes.updatedBot.futuresPosition);
  assert.equal(entryRes.updatedBot.futuresPosition.marginType, 'ISOLATED');
  assert.equal(entryRes.updatedBot.futuresPosition.marginUsed, 500);
  assert.equal(entryRes.updatedBot.futuresPosition.entryFeeDeductedUpfront, true);
  assert.equal(entryRes.updatedFuturesMargin, 4499.4);

  const expectedLiq = calculateFuturesLiquidationPrice(
    entryRes.updatedBot.futuresPosition.entryPrice,
    3,
    'LONG'
  );
  assert.equal(entryRes.updatedBot.futuresPosition.liquidationPrice, expectedLiq);
  assert.ok(expectedLiq < 2500);

  // Mark-to-market +3% price move with 3x leverage (~+9% ROI >= 6% TP)
  const tpRes = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(3095, [3000, 3030, 3060, 3095]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(28, 63, true),
      now: new Date('2026-11-21T01:05:00Z'),
    }
  );

  assert.equal(tpRes.executedOrders.length, 1);
  assert.equal(tpRes.executedOrders[0].side, 'SELL');
  assert.equal(tpRes.executedOrders[0].outcome, 'WIN');
  assert.ok(tpRes.pnlChange > 35, `Expected ~+9% leveraged profit > $35 on $500 margin, got $${tpRes.pnlChange}`);
  assert.equal(tpRes.updatedBot.futuresPosition, null);
  assert.ok(tpRes.updatedFuturesMargin > DEFAULT_FUTURES_PAPER_BALANCE);
});

test('Futures Paper SHORT profits on falling prices and Liquidation Guard caps downside at -marginUsed', () => {
  const shortBot = makeFuturesBot({
    id: 'fut_short_1',
    config: {
      investmentAmount: 400,
      leverage: 5,
      marginType: 'ISOLATED',
      futuresSide: 'SHORT',
      takeProfitPercent: 8,
      stopLossPercent: 5,
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
  });

  const entryRes = evaluateFuturesPaperBotTick(shortBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(-24, 48, false),
    now: new Date('2026-11-21T02:00:00Z'),
  });

  assert.equal(entryRes.executedOrders.length, 1);
  assert.equal(entryRes.executedOrders[0].side, 'SELL');
  assert.equal(entryRes.updatedBot.futuresPosition?.side, 'SHORT');
  assert.equal(entryRes.updatedFuturesMargin, 1599.2);

  // Price drops -2.5% -> 5x SHORT = +12.5% Margin ROI >= 8% TP
  const tpRes = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(2925, [3000, 2980, 2950, 2925]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(-28, 38, false),
      now: new Date('2026-11-21T02:05:00Z'),
    }
  );

  assert.equal(tpRes.executedOrders.length, 1);
  assert.equal(tpRes.executedOrders[0].side, 'BUY');
  assert.equal(tpRes.executedOrders[0].outcome, 'WIN');
  assert.ok(tpRes.pnlChange > 40);
  assert.ok(tpRes.updatedFuturesMargin > 2040);

  // Test Liquidation Guard on extreme adverse spike
  const spikeEntry = evaluateFuturesPaperBotTick(shortBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(-24, 48, false),
    now: new Date('2026-11-21T03:00:00Z'),
  });
  const pos = spikeEntry.updatedBot.futuresPosition!;
  const unrealizedAtSpike = computeFuturesUnrealizedPnl(pos, pos.liquidationPrice + 20);
  assert.ok(unrealizedAtSpike.unrealizedPnl < 0);

  const liqRes = evaluateFuturesPaperBotTick(
    spikeEntry.updatedBot,
    makeTicker(pos.liquidationPrice + 25, [3000, 3200, 3400, pos.liquidationPrice + 25]),
    {
      availableFuturesMargin: spikeEntry.updatedFuturesMargin,
      now: new Date('2026-11-21T03:02:00Z'),
    }
  );

  assert.equal(liqRes.executedOrders.length, 1);
  assert.equal(liqRes.executedOrders[0].outcome, 'LOSS');
  assert.equal(liqRes.pnlChange, -400.8, 'Isolated liquidation caps loss at locked margin + upfront entry fee');
  assert.equal(liqRes.updatedFuturesMargin, 1599.2, 'Rest of Futures margin wallet stays untouched after upfront entry fee');
  assert.equal(liqRes.occurredLoss, true);
});

test('executeQuickExitForFuturesBot immediately market-closes open Futures position and credits margin + net PnL', () => {
  const bot = makeFuturesBot({
    id: 'fut_qexit_1',
    config: {
      investmentAmount: 500,
      leverage: 4,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 10,
      stopLossPercent: 5,
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
  });

  // 1. Reject when there is no open Futures position
  const noPosRes = executeQuickExitForFuturesBot(bot, makeTicker(3000), {
    availableFuturesMargin: DEFAULT_FUTURES_PAPER_BALANCE,
  });
  assert.equal(noPosRes.ok, false);

  // 2. Open 4x LONG @ ~3000, then immediately Quick Exit @ 3060 (+2% -> ~+8% leveraged ROI)
  const entryRes = evaluateFuturesPaperBotTick(bot, makeTicker(3000), {
    availableFuturesMargin: DEFAULT_FUTURES_PAPER_BALANCE,
    chartAnalysis: makeChart(25, 53, true),
    now: new Date('2026-11-21T04:00:00Z'),
  });
  assert.ok(entryRes.updatedBot.futuresPosition);
  assert.equal(entryRes.updatedFuturesMargin, 4499.2);

  const exitNow = new Date('2026-11-21T04:01:00Z');
  const quickRes = executeQuickExitForFuturesBot(entryRes.updatedBot, makeTicker(3060), {
    availableFuturesMargin: entryRes.updatedFuturesMargin,
    now: exitNow,
  });

  assert.equal(quickRes.ok, true);
  assert.equal(quickRes.updatedBot.futuresPosition, null);
  assert.equal(quickRes.updatedBot.activeOrdersCount, 0);
  assert.equal(quickRes.updatedBot.lastExecutionTimestamp, exitNow.getTime());
  assert.equal(quickRes.executedOrder?.side, 'SELL');
  assert.equal(quickRes.executedOrder?.type, 'MARKET');
  assert.equal(quickRes.executedOrder?.executionVenue, 'PAPER_FUTURES_ISOLATED');
  assert.ok(quickRes.executedOrder?.reason?.includes('QUICK SELL FUTURES'));
  assert.ok(quickRes.pnlChange > 25, `Expected leveraged profit > $25, got ${quickRes.pnlChange}`);
  assert.ok(quickRes.updatedFuturesMargin > DEFAULT_FUTURES_PAPER_BALANCE);
  assert.equal(quickRes.occurredLoss, false);
});

test('DEMO and LIVE Futures bots evaluate and stamp exchange venue tags when allowRealExchangeMode is enabled', () => {
  const demoBot = makeFuturesBot({ id: 'fut_demo_1', mode: 'DEMO' });
  const liveBot = makeFuturesBot({ id: 'fut_live_1', mode: 'LIVE' });

  assert.equal(checkFuturesPaperEligibility(demoBot, { allowRealExchangeMode: true }).allowed, true);
  assert.equal(checkFuturesPaperEligibility(liveBot, { allowRealExchangeMode: true }).allowed, true);

  const liveEntry = evaluateFuturesPaperBotTick(liveBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(26, 52, true),
    allowRealExchangeMode: true,
    executionVenueTag: 'BINANCE_FUTURES_MAINNET',
    now: new Date('2026-11-22T01:00:00Z'),
  });

  assert.equal(liveEntry.executedOrders.length, 1);
  assert.equal(liveEntry.executedOrders[0].mode, 'LIVE');
  assert.equal(liveEntry.executedOrders[0].isDemo, false);
  assert.equal(liveEntry.executedOrders[0].executionVenue, 'BINANCE_FUTURES_MAINNET');
  assert.ok(liveEntry.executedOrders[0].reason?.includes('[LIVE FUTURES'));

  const liveExit = executeQuickExitForFuturesBot(liveEntry.updatedBot, makeTicker(3060), {
    availableFuturesMargin: liveEntry.updatedFuturesMargin,
    allowRealExchangeMode: true,
    executionVenueTag: 'BINANCE_FUTURES_MAINNET',
    now: new Date('2026-11-22T01:02:00Z'),
  });

  assert.equal(liveExit.ok, true);
  assert.equal(liveExit.executedOrder?.mode, 'LIVE');
  assert.equal(liveExit.executedOrder?.isDemo, false);
  assert.equal(liveExit.executedOrder?.executionVenue, 'BINANCE_FUTURES_MAINNET');
  assert.ok(liveExit.executedOrder?.reason?.includes('[LIVE] QUICK SELL FUTURES'));
});

test('Futures leverage-scaled Trailing Stop locks in net profit on pullback instead of letting winners hit Stop-Loss', () => {
  const trailBot = makeFuturesBot({
    id: 'fut_trail_lock_1',
    config: {
      investmentAmount: 500,
      leverage: 5,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 6,
      stopLossPercent: 3,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      signalCooldownMs: 0,
    },
  });

  // 1. Open 5x LONG @ ~$3000
  const entryRes = evaluateFuturesPaperBotTick(trailBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(25, 52, true),
    now: new Date('2026-11-23T01:00:00Z'),
  });
  assert.ok(entryRes.updatedBot.futuresPosition);
  const entryPx = entryRes.updatedBot.futuresPosition.entryPrice;

  // 2. Price rallies +0.75% (+3.75% Margin ROI >= 2.4% activationRoi, below +6.0% TP)
  const peakPx = Number((entryPx * 1.0075).toFixed(2));
  const peakRes = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(peakPx, [entryPx, entryPx * 1.003, entryPx * 1.006, peakPx]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(22, 58, true),
      now: new Date('2026-11-23T01:02:00Z'),
    }
  );
  assert.equal(peakRes.executedOrders.length, 0, 'Should stay open at new peak while riding winner');
  assert.ok(peakRes.updatedBot.futuresPosition);

  // 3. Price pulls back to +0.25% above entry (+1.25% ROI — previously missed by unscaled 0.8% price callback!)
  // Must trigger Trailing Profit Lock-In ABOVE breakeven+fees for a WIN!
  const pullbackPx = Number((entryPx * 1.0025).toFixed(2));
  const trailExitRes = evaluateFuturesPaperBotTick(
    peakRes.updatedBot,
    makeTicker(pullbackPx, [peakPx, entryPx * 1.005, pullbackPx]),
    {
      availableFuturesMargin: peakRes.updatedFuturesMargin,
      chartAnalysis: makeChart(5, 50, true),
      now: new Date('2026-11-23T01:04:00Z'),
    }
  );
  assert.equal(trailExitRes.executedOrders.length, 1, 'Leverage-scaled trailing floor must close profitable pullback');
  assert.equal(trailExitRes.executedOrders[0].outcome, 'WIN');
  assert.ok(trailExitRes.pnlChange > 0, `Expected positive net PnL after fees, got $${trailExitRes.pnlChange}`);
  assert.equal(trailExitRes.occurredLoss, false);
});

test('repairBotsRiskRewardList upgrades legacy inverted 1.5% TP / 4.0% SL bots to positive 2:1 R:R', () => {
  const invertedFutures = makeFuturesBot({
    id: 'bot_autofut_legacy',
    config: {
      investmentAmount: 300,
      leverage: 5,
      marginType: 'ISOLATED',
      takeProfitPercent: 1.5,
      stopLossPercent: 4.0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
    },
  });
  const invertedSpot: BotModel = {
    ...makeFuturesBot({ id: 'bot_spot_legacy', strategy: 'REAL_SMART_CONFLUENCE' }),
    config: {
      investmentAmount: 500,
      takeProfitPercent: 1.5,
      stopLossPercent: 3.0,
    },
  };
  const healthySpotHold: BotModel = {
    ...makeFuturesBot({ id: 'bot_spot_hold', strategy: 'GRID' }),
    config: {
      investmentAmount: 500,
      takeProfitPercent: 2.5,
      stopLossPercent: 0,
    },
  };

  const { bots: repaired, repairedCount } = repairBotsRiskRewardList([
    invertedFutures,
    invertedSpot,
    healthySpotHold,
  ]);
  assert.equal(repairedCount, 2);
  assert.equal(repaired[0].config.stopLossPercent, 3.0);
  assert.equal(repaired[0].config.takeProfitPercent, 6.0);
  assert.equal(repaired[0].config.trailingStopPercent, 0.4);
  assert.ok((repaired[1].config.takeProfitPercent ?? 0) > (repaired[1].config.stopLossPercent ?? 0));
  assert.equal(repaired[2].config.stopLossPercent, 0);
  assert.equal(repaired[2].config.takeProfitPercent, 2.5);
});

test('Early Breakeven Profit Shield prevents green Futures trade (+1.6% ROI) from dropping into Stop-Loss', () => {
  const shieldBot = makeFuturesBot({
    id: 'fut_be_shield_1',
    config: {
      investmentAmount: 500,
      leverage: 5,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 6,
      stopLossPercent: 3,
      trailingStopEnabled: true,
      trailingStopPercent: 0.4,
      signalCooldownMs: 0,
    },
  });

  // 1. Open 5x LONG @ ~$3000
  const entryRes = evaluateFuturesPaperBotTick(shieldBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(25, 52, true),
    now: new Date('2026-11-23T02:00:00Z'),
  });
  assert.ok(entryRes.updatedBot.futuresPosition);
  const entryPx = entryRes.updatedBot.futuresPosition.entryPrice;

  // 2. Price rises +0.34% (+1.7% Margin ROI — >= 1.32% breakevenArmRoi, still below 2.1% activationRoi)
  const earlyGreenPx = Number((entryPx * 1.0034).toFixed(2));
  const shieldArmedRes = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(earlyGreenPx, [entryPx, entryPx * 1.001, entryPx * 1.0025, earlyGreenPx]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(18, 56, true),
      now: new Date('2026-11-23T02:01:00Z'),
    }
  );
  assert.equal(shieldArmedRes.executedOrders.length, 0);
  assert.ok(
    (shieldArmedRes.updatedBot.activeTrailingStopPrice || 0) > entryPx,
    `Expected Breakeven Shield floor > entryPx (${entryPx}), got ${shieldArmedRes.updatedBot.activeTrailingStopPrice}`
  );

  // 3. Reversal drops back to Breakeven Shield floor (+0.25% above entry, well before -3.0% SL) -> closes as WIN!
  const reversalPx = Number((entryPx * 1.0025).toFixed(2));
  const exitedRes = evaluateFuturesPaperBotTick(
    shieldArmedRes.updatedBot,
    makeTicker(reversalPx, [earlyGreenPx, entryPx * 1.002, reversalPx]),
    {
      availableFuturesMargin: shieldArmedRes.updatedFuturesMargin,
      chartAnalysis: makeChart(-5, 48, false),
      now: new Date('2026-11-23T02:02:00Z'),
    }
  );
  assert.equal(exitedRes.executedOrders.length, 1);
  assert.equal(exitedRes.executedOrders[0].outcome, 'WIN');
  assert.equal(exitedRes.occurredLoss, false);
  assert.ok(exitedRes.pnlChange >= 0, `Expected breakeven shield net PnL >= 0, got ${exitedRes.pnlChange}`);
  assert.equal(exitedRes.updatedBot.activeTrailingStopPrice, undefined);
});

test('Counter-trend LONG is blocked during EMA9 < EMA21 downtrend without bullish reversal confirmation', () => {
  const autoBot = makeFuturesBot({
    id: 'fut_trend_guard_1',
    config: {
      investmentAmount: 400,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 6,
      stopLossPercent: 3,
      trailingStopEnabled: true,
      trailingStopPercent: 0.4,
      signalCooldownMs: 0,
    },
  });

  // Bearish EMA9 < EMA21 + negative MACD + weak oversold RSI 37 without candlestick pattern -> must stay flat
  const blockedRes = evaluateFuturesPaperBotTick(autoBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(-8, 37, false),
    now: new Date('2026-11-23T03:00:00Z'),
  });
  assert.equal(blockedRes.executedOrders.length, 0, 'Must NOT catch falling knife counter-trend LONG');
  assert.equal(blockedRes.updatedBot.futuresPosition, null);
});

test('Futures Multi-TP (TP1 -> TP2 -> TP3) books staged profits and ratchets SL to Breakeven after TP1 and TP1 price after TP2', () => {
  const multiTpBot = makeFuturesBot({
    id: 'fut_multitp_1',
    config: {
      investmentAmount: 600,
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
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
  });

  // 1. Entry @ ~$3000
  const entryRes = evaluateFuturesPaperBotTick(multiTpBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(25, 53, true),
    now: new Date('2026-11-23T04:00:00Z'),
  });
  const pos0 = entryRes.updatedBot.futuresPosition!;
  assert.ok(pos0);
  assert.ok(pos0.tp1Price && pos0.tp2Price && pos0.tp3Price);
  assert.ok(pos0.tp1Price < pos0.tp2Price && pos0.tp2Price < pos0.tp3Price);
  assert.ok(pos0.stopLossPrice < pos0.entryPrice);
  assert.equal(entryRes.updatedFuturesMargin, 1398.8);

  // 2. Price reaches TP1 -> closes ~40%, keeps runner open, moves SL to Breakeven (> entryPrice)
  const tp1TickPx = Number((pos0.tp1Price + 0.5).toFixed(2));
  const tp1Res = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(tp1TickPx, [pos0.entryPrice, pos0.entryPrice * 1.002, tp1TickPx]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(22, 58, true),
      now: new Date('2026-11-23T04:05:00Z'),
    }
  );
  assert.equal(tp1Res.executedOrders.length, 1);
  assert.equal(tp1Res.executedOrders[0].outcome, 'WIN');
  assert.ok(tp1Res.pnlChange > 0);
  const pos1 = tp1Res.updatedBot.futuresPosition!;
  assert.ok(pos1, '60% runner must stay open after TP1');
  assert.equal(pos1.tp1Hit, true);
  assert.equal(pos1.tp2Hit, false);
  assert.ok(pos1.quantity < pos0.quantity * 0.65 && pos1.quantity > pos0.quantity * 0.55);
  assert.ok(pos1.stopLossPrice > pos0.entryPrice, 'SL must move above entry (fee-covered Breakeven) after TP1');

  // 3. Price reaches TP2 -> closes ~35% of initial, keeps ~25% runner, moves SL up to TP1 price!
  const tp2TickPx = Number((pos1.tp2Price! + 0.5).toFixed(2));
  const tp2Res = evaluateFuturesPaperBotTick(
    tp1Res.updatedBot,
    makeTicker(tp2TickPx, [tp1TickPx, pos1.tp2Price!, tp2TickPx]),
    {
      availableFuturesMargin: tp1Res.updatedFuturesMargin,
      chartAnalysis: makeChart(25, 62, true),
      now: new Date('2026-11-23T04:10:00Z'),
    }
  );
  assert.equal(tp2Res.executedOrders.length, 1);
  assert.equal(tp2Res.executedOrders[0].outcome, 'WIN');
  const pos2 = tp2Res.updatedBot.futuresPosition!;
  assert.ok(pos2, '25% final runner must stay open after TP2');
  assert.equal(pos2.tp1Hit, true);
  assert.equal(pos2.tp2Hit, true);
  assert.ok(pos2.stopLossPrice >= pos0.tp1Price, 'SL must ratchet up to TP1 after TP2');

  // 4. Price reaches TP3 -> closes final 25% cleanly
  const tp3TickPx = Number((pos2.tp3Price! + 0.5).toFixed(2));
  const tp3Res = evaluateFuturesPaperBotTick(
    tp2Res.updatedBot,
    makeTicker(tp3TickPx, [tp2TickPx, pos2.tp3Price!, tp3TickPx]),
    {
      availableFuturesMargin: tp2Res.updatedFuturesMargin,
      chartAnalysis: makeChart(28, 66, true),
      now: new Date('2026-11-23T04:15:00Z'),
    }
  );
  assert.equal(tp3Res.executedOrders.length, 1);
  assert.equal(tp3Res.executedOrders[0].outcome, 'WIN');
  assert.equal(tp3Res.updatedBot.futuresPosition, null);
  assert.equal(tp3Res.updatedBot.winCount, 3);
  assert.equal(tp3Res.updatedBot.lossCount, 0);
  assert.ok(tp3Res.updatedFuturesMargin > 2015, 'All margin + TP1/TP2/TP3 net profits credited back');
});

test('Futures Multi-TP protected Breakeven SL exits remaining runner as WIN when price reverses after TP1', () => {
  const shortMultiBot = makeFuturesBot({
    id: 'fut_multitp_short_be',
    config: {
      investmentAmount: 500,
      leverage: 5,
      marginType: 'ISOLATED',
      futuresSide: 'SHORT',
      multiTpEnabled: true,
      tp1Percent: 2.0,
      tp2Percent: 4.0,
      tp3Percent: 6.0,
      tp1ClosePercent: 40,
      tp2ClosePercent: 35,
      moveSlOnTp1: true,
      takeProfitPercent: 6.0,
      stopLossPercent: 3.0,
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
  });

  const entryRes = evaluateFuturesPaperBotTick(shortMultiBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(-24, 48, false),
    now: new Date('2026-11-23T05:00:00Z'),
  });
  const pos0 = entryRes.updatedBot.futuresPosition!;
  assert.equal(pos0.side, 'SHORT');

  // Hit TP1 (SHORT drops below tp1Price)
  const tp1Px = Number((pos0.tp1Price! - 0.5).toFixed(2));
  const tp1Res = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(tp1Px, [pos0.entryPrice, pos0.entryPrice * 0.998, tp1Px]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(-25, 42, false),
      now: new Date('2026-11-23T05:05:00Z'),
    }
  );
  const posAfterTp1 = tp1Res.updatedBot.futuresPosition!;
  assert.equal(posAfterTp1.tp1Hit, true);
  assert.ok(posAfterTp1.stopLossPrice < pos0.entryPrice, 'SHORT SL must move below entry after TP1');

  // Reversal hits moved Breakeven SL (never drops to initial -3% SL!)
  const revPx = Number(posAfterTp1.stopLossPrice.toFixed(2));
  const revRes = evaluateFuturesPaperBotTick(
    tp1Res.updatedBot,
    makeTicker(revPx, [tp1Px, posAfterTp1.stopLossPrice - 1, revPx]),
    {
      availableFuturesMargin: tp1Res.updatedFuturesMargin,
      chartAnalysis: makeChart(0, 50, true),
      now: new Date('2026-11-23T05:10:00Z'),
    }
  );
  assert.equal(revRes.executedOrders.length, 1);
  assert.equal(revRes.updatedBot.futuresPosition, null);
  assert.equal(revRes.occurredLoss, false, 'Breakeven SL exit must NOT trigger a loss');
  assert.ok(revRes.pnlChange >= 0, `Expected non-negative BE exit PnL, got ${revRes.pnlChange}`);
  assert.ok(revRes.updatedFuturesMargin > 2000, 'Overall trade finishes net profitable');
});

test('Futures High-Confluence Gate blocks weak scores, choppy ADX (<15), and ATR-too-tight high-leverage traps', () => {
  const highLevBot = makeFuturesBot({
    id: 'fut_atr_guard_1',
    config: {
      investmentAmount: 400,
      leverage: 10,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 6,
      stopLossPercent: 3, // 0.30% price distance at 10x
      signalCooldownMs: 0,
    },
  });

  // 1. Weak score (+10) must be rejected
  const weakRes = evaluateFuturesPaperBotTick(highLevBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(10, 52, true),
  });
  assert.equal(weakRes.executedOrders.length, 0);

  // 2. Sideways chop (ADX 11 < 15) must be rejected even with score +24
  const chopChart = makeChart(24, 52, true);
  chopChart.indicators.adx14 = 11;
  const chopRes = evaluateFuturesPaperBotTick(highLevBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: chopChart,
  });
  assert.equal(chopRes.executedOrders.length, 0);

  // 3. ATR Noise Guard: 10x + 3% SL = 0.30% SL buffer < 0.85 * 0.90% ATR -> blocked!
  const volChart = makeChart(28, 52, true);
  volChart.indicators.adx14 = 28;
  volChart.indicators.atrPct = 0.9;
  const atrBlocked = evaluateFuturesPaperBotTick(highLevBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: volChart,
  });
  assert.equal(atrBlocked.executedOrders.length, 0);
  assert.ok(atrBlocked.updatedBot.logs[0]?.message.includes('ATR NOISE GUARD'));

  // 4. Safe 3x + 4% SL = 1.33% SL buffer >= 0.85 * 0.90% ATR -> allowed!
  const safeBot = makeFuturesBot({
    id: 'fut_atr_safe_1',
    config: {
      investmentAmount: 400,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 10,
      stopLossPercent: 4,
      signalCooldownMs: 0,
    },
  });
  const allowedRes = evaluateFuturesPaperBotTick(safeBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: volChart,
  });
  assert.equal(allowedRes.executedOrders.length, 1);
  assert.ok(allowedRes.updatedBot.futuresPosition);
});

test('Smart Trend Reversal Cut-Loss Shield exits early on 2 confirmed opposed ticks before full SL hits', () => {
  const bot = makeFuturesBot({
    id: 'fut_rev_shield_1',
    config: {
      investmentAmount: 500,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 10,
      stopLossPercent: 5,
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
  });

  const entryRes = evaluateFuturesPaperBotTick(bot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(25, 52, true),
    now: new Date('2026-11-23T06:00:00Z'),
  });
  const entryPx = entryRes.updatedBot.futuresPosition!.entryPrice;

  // Mild drop (-0.6% price = -1.8% ROI, well above -5% SL) with strong bearish flip (-36)
  const dipPx = Number((entryPx * 0.994).toFixed(2));
  const revTick1 = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(dipPx, [entryPx, entryPx * 0.997, dipPx]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(-36, 42, false),
      now: new Date('2026-11-23T06:01:00Z'),
    }
  );
  assert.ok(revTick1.updatedBot.futuresPosition, '1st reversal tick waits for confirmation');
  assert.equal(revTick1.updatedBot.bearishConfirmationCount, 1);

  const dipPx2 = Number((entryPx * 0.993).toFixed(2));
  const revTick2 = evaluateFuturesPaperBotTick(
    revTick1.updatedBot,
    makeTicker(dipPx2, [entryPx, dipPx, dipPx2]),
    {
      availableFuturesMargin: revTick1.updatedFuturesMargin,
      chartAnalysis: makeChart(-38, 40, false),
      now: new Date('2026-11-23T06:02:00Z'),
    }
  );
  assert.equal(revTick2.executedOrders.length, 1);
  assert.equal(revTick2.updatedBot.futuresPosition, null);
  assert.ok(revTick2.executedOrders[0].reason?.includes('Smart Trend Reversal Cut-Loss Shield'));
  assert.ok(revTick2.pnlChange > -25, `Cut loss early (${revTick2.pnlChange}) instead of full -$25 SL`);
});

test('analyzeFuturesBotsProfitability & optimizeFuturesBotsForProfit diagnose traps and upgrade to 3x AUTO 2.5:1 R:R', () => {
  const weakFuturesBot = makeFuturesBot({
    id: 'fut_weak_1',
    config: {
      investmentAmount: 300,
      leverage: 5,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 6,
      stopLossPercent: 3,
      trailingStopEnabled: true,
      trailingStopPercent: 0.4,
      signalCooldownMs: 45_000,
    },
  });

  const auditBefore = analyzeFuturesBotsProfitability([weakFuturesBot], []);
  assert.equal(auditBefore.optimizableBotsCount, 1);
  assert.ok(auditBefore.issues.some((i) => i.code === 'HIGH_LEVERAGE_TRAP'));
  assert.ok(auditBefore.issues.some((i) => i.code === 'SINGLE_SIDE_LOCK'));
  assert.ok(auditBefore.issues.some((i) => i.code === 'CHOKED_TRAILING'));

  const { bots: optimized, upgradedCount } = optimizeFuturesBotsForProfit([weakFuturesBot]);
  assert.equal(upgradedCount, 1);
  assert.equal(optimized[0].config.leverage, 3);
  assert.equal(optimized[0].config.futuresSide, undefined);
  assert.equal(optimized[0].config.tp1Percent, 3.0);
  assert.equal(optimized[0].config.tp2Percent, 6.0);
  assert.equal(optimized[0].config.tp3Percent, 10.0);
  assert.equal(optimized[0].config.stopLossPercent, 4.0);
  assert.equal(optimized[0].config.trailingStopPercent, 0.6);
  assert.equal(optimized[0].config.signalCooldownMs, 90_000);

  const auditAfter = analyzeFuturesBotsProfitability(optimized, []);
  assert.equal(auditAfter.optimizableBotsCount, 0);
  assert.equal(auditAfter.issues.length, 0);
});

test('Futures Profit Pro (10% TP3) does NOT choke runners at +2.2% ROI and rides through TP1 (+3%) & TP2 (+6%)', () => {
  const proBot = makeFuturesBot({
    id: 'fut_pro_runner_1',
    config: {
      investmentAmount: 500,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      multiTpEnabled: true,
      tp1Percent: 3.0,
      tp2Percent: 6.0,
      tp3Percent: 10.0,
      tp1ClosePercent: 35,
      tp2ClosePercent: 35,
      moveSlOnTp1: true,
      stopLossPercent: 4.0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.6,
      signalCooldownMs: 0,
    },
  });

  const entryRes = evaluateFuturesPaperBotTick(proBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(28, 52, true),
    now: new Date('2026-11-23T07:00:00Z'),
  });
  const entryPx = entryRes.updatedBot.futuresPosition!.entryPrice;

  // Move +2.4% Margin ROI (+0.8% price move) -> MUST NOT arm premature breakeven shield (waits until >= +3.2% ROI)
  const mildPumpPx = Number((entryPx * 1.008).toFixed(2));
  const mildRes = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(mildPumpPx, [entryPx, mildPumpPx]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(25, 56, true),
      now: new Date('2026-11-23T07:01:00Z'),
    }
  );
  assert.equal(mildRes.updatedBot.activeTrailingStopPrice, undefined, 'Should not arm trailing floor below +3.2% ROI');
  assert.ok(mildRes.updatedBot.futuresPosition);

  // Pull back slightly to +1.5% Margin ROI (+0.5% price) -> must stay in trade instead of closing for ~$1.50
  const holdPx = Number((entryPx * 1.005).toFixed(2));
  const holdRes = evaluateFuturesPaperBotTick(
    mildRes.updatedBot,
    makeTicker(holdPx, [mildPumpPx, holdPx]),
    {
      availableFuturesMargin: mildRes.updatedFuturesMargin,
      chartAnalysis: makeChart(20, 54, true),
      now: new Date('2026-11-23T07:02:00Z'),
    }
  );
  assert.equal(holdRes.executedOrders.length, 0, 'Must hold runner instead of choking for +$1');
  assert.ok(holdRes.updatedBot.futuresPosition);

  // Surge to TP2 (+6.2% Margin ROI = +2.07% price) -> triggers TP1+TP2 partial fills cleanly!
  const tp2SurgePx = Number((entryPx * 1.0207).toFixed(2));
  const tp2Res = evaluateFuturesPaperBotTick(
    holdRes.updatedBot,
    makeTicker(tp2SurgePx, [holdPx, entryPx * 1.011, tp2SurgePx]),
    {
      availableFuturesMargin: holdRes.updatedFuturesMargin,
      chartAnalysis: makeChart(30, 62, true),
      now: new Date('2026-11-23T07:03:00Z'),
    }
  );
  assert.ok(tp2Res.executedOrders.length >= 1, 'Runner hits TP1/TP2 targets');
  assert.ok(tp2Res.pnlChange > 12, `Expected substantial partial TP profit > $12, got ${tp2Res.pnlChange}`);
});

test('Futures Sparkline Fallback Reversal Shield cuts losing trade early before full -4% SL when chartAnalysis is absent', () => {
  const bot = makeFuturesBot({
    id: 'fut_spark_rev_1',
    config: {
      investmentAmount: 500,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 10,
      stopLossPercent: 4.5,
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
  });

  const entryRes = evaluateFuturesPaperBotTick(bot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(25, 52, true),
    now: new Date('2026-11-23T08:00:00Z'),
  });
  const entryPx = entryRes.updatedBot.futuresPosition!.entryPrice;

  // Drop to -2.7% Margin ROI (-0.9% price) without live chartAnalysis, with consecutive declining sparkline ticks
  const drop1Px = Number((entryPx * 0.991).toFixed(2));
  const rev1 = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(drop1Px, [entryPx, entryPx * 0.996, entryPx * 0.993, drop1Px]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      now: new Date('2026-11-23T08:01:00Z'),
    }
  );
  assert.equal(rev1.updatedBot.bearishConfirmationCount, 1);
  assert.ok(rev1.updatedBot.futuresPosition);

  const drop2Px = Number((entryPx * 0.9905).toFixed(2));
  const rev2 = evaluateFuturesPaperBotTick(
    rev1.updatedBot,
    makeTicker(drop2Px, [entryPx * 0.996, entryPx * 0.993, drop1Px, drop2Px]),
    {
      availableFuturesMargin: rev1.updatedFuturesMargin,
      now: new Date('2026-11-23T08:02:00Z'),
    }
  );
  assert.equal(rev2.executedOrders.length, 1);
  assert.equal(rev2.updatedBot.futuresPosition, null);
  assert.ok(rev2.executedOrders[0].reason?.includes('Smart Trend Reversal Cut-Loss Shield'));
  assert.ok(rev2.pnlChange > -22.5, `Cut loss early (${rev2.pnlChange}) before full -$22.50 SL`);
});

test('Duplicate cached ticks do NOT increment reversal cut counter and EMA50 macro downtrend blocks counter-trend LONG', () => {
  const autoBot = makeFuturesBot({
    id: 'fut_dup_macro_1',
    config: {
      investmentAmount: 500,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: undefined, // AUTO
      takeProfitPercent: 10,
      stopLossPercent: 4,
      trailingStopEnabled: true,
      trailingStopPercent: 0.6,
      signalCooldownMs: 0,
    },
  });

  // Counter-trend dead-cat bounce LONG (ema21 2950 < ema50 3020, price 2980 < ema50) must NOT open LONG
  const bearBounceChart = makeChart(25, 52, true);
  bearBounceChart.indicators.ema9 = 2970;
  bearBounceChart.indicators.ema21 = 2950;
  bearBounceChart.indicators.ema50 = 3020;
  const blockedLong = evaluateFuturesPaperBotTick(autoBot, makeTicker(2980), {
    availableFuturesMargin: 2000,
    chartAnalysis: bearBounceChart,
    now: new Date('2026-11-24T01:00:00Z'),
  });
  assert.equal(blockedLong.executedOrders.length, 0, 'Must block counter-trend LONG below EMA50');

  // Open valid LONG above EMA50, then feed an adverse tick followed by an IDENTICAL duplicate tick
  const entryRes = evaluateFuturesPaperBotTick(autoBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(25, 52, true),
    now: new Date('2026-11-24T01:05:00Z'),
  });
  const entryPx = entryRes.updatedBot.futuresPosition!.entryPrice;
  const dipPx = Number((entryPx * 0.994).toFixed(2));
  const dupSpark = [entryPx, entryPx * 0.997, dipPx];

  const firstDip = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(dipPx, dupSpark),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(-36, 42, false),
      now: new Date('2026-11-24T01:05:04Z'),
    }
  );
  assert.equal(firstDip.updatedBot.bearishConfirmationCount, 1);

  const duplicatePoll = evaluateFuturesPaperBotTick(
    firstDip.updatedBot,
    makeTicker(dipPx, dupSpark),
    {
      availableFuturesMargin: firstDip.updatedFuturesMargin,
      chartAnalysis: makeChart(-36, 42, false),
      now: new Date('2026-11-24T01:05:08Z'),
    }
  );
  assert.equal(duplicatePoll.executedOrders.length, 0, 'Duplicate unchanged 4s poll must NOT trigger reversal close');
  assert.equal(duplicatePoll.updatedBot.bearishConfirmationCount, 1, 'bearishConfirmationCount must not increment on duplicate tick');
  assert.ok(duplicatePoll.updatedBot.futuresPosition);
});

test('Futures autoPauseOnTradeClose keeps bot RUNNING on partial TP1, arms Breakeven Shield at +3.2% ROI, and pauses on final WIN close', () => {
  const bot = makeFuturesBot({
    id: 'fut_autopause_win_1',
    config: {
      investmentAmount: 500,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      multiTpEnabled: true,
      tp1Percent: 2.5,
      tp2Percent: 5.5,
      tp3Percent: 9.0,
      tp1ClosePercent: 40,
      tp2ClosePercent: 35,
      moveSlOnTp1: true,
      stopLossPercent: 4.5,
      trailingStopEnabled: true,
      trailingStopPercent: 0.7,
      autoPauseOnTradeClose: true,
      signalCooldownMs: 0,
    },
  });

  const entryRes = evaluateFuturesPaperBotTick(bot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(28, 52, true),
    now: new Date('2026-11-29T01:00:00Z'),
  });
  assert.ok(entryRes.updatedBot.futuresPosition);
  assert.equal(entryRes.updatedBot.status, 'RUNNING');
  const entryPx = entryRes.updatedBot.futuresPosition!.entryPrice;

  // Hit TP1 (+2.7% Margin ROI = +0.9% price) -> partial close, must STAY RUNNING for TP2/TP3 runner
  const tp1Px = Number((entryPx * 1.009).toFixed(2));
  const tp1Res = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(tp1Px, [entryPx, tp1Px]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(25, 58, true),
      now: new Date('2026-11-29T01:01:00Z'),
    }
  );
  assert.equal(tp1Res.executedOrders.length, 1);
  assert.equal(tp1Res.executedOrders[0].outcome, 'WIN');
  assert.ok(tp1Res.updatedBot.futuresPosition, 'Runner must still hold remaining position after TP1');
  assert.equal(tp1Res.updatedBot.status, 'RUNNING', 'Partial TP1 must NOT auto-pause while runner is open');

  // Hit +3.3% Margin ROI (+1.1% price) -> Breakeven Shield arms faster at >= +3.2% ROI
  const bePx = Number((entryPx * 1.011).toFixed(2));
  const beRes = evaluateFuturesPaperBotTick(
    tp1Res.updatedBot,
    makeTicker(bePx, [tp1Px, bePx]),
    {
      availableFuturesMargin: tp1Res.updatedFuturesMargin,
      chartAnalysis: makeChart(28, 60, true),
      now: new Date('2026-11-29T01:02:00Z'),
    }
  );
  assert.ok(beRes.updatedBot.activeTrailingStopPrice !== undefined, 'Breakeven Shield should arm at +3.3% ROI');
  assert.equal(beRes.updatedBot.status, 'RUNNING');

  // Surge to TP3 (+9.3% Margin ROI = +3.1% price) -> full position closes -> MUST AUTO-PAUSE
  const tp3Px = Number((entryPx * 1.031).toFixed(2));
  const tp3Res = evaluateFuturesPaperBotTick(
    beRes.updatedBot,
    makeTicker(tp3Px, [bePx, tp3Px]),
    {
      availableFuturesMargin: beRes.updatedFuturesMargin,
      chartAnalysis: makeChart(32, 65, true),
      now: new Date('2026-11-29T01:03:00Z'),
    }
  );
  assert.ok(tp3Res.executedOrders.length >= 1);
  assert.equal(tp3Res.updatedBot.futuresPosition, null);
  assert.equal(tp3Res.updatedBot.status, 'PAUSED');
  assert.equal(tp3Res.updatedBot.pausedBy, 'TRADE_COMPLETE');
  assert.ok(tp3Res.updatedBot.pauseReason?.includes('Auto-paused'));
});

test('Futures autoPauseOnTradeClose pauses on Stop-Loss LOSS close', () => {
  const bot = makeFuturesBot({
    id: 'fut_autopause_loss_1',
    config: {
      investmentAmount: 500,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 9,
      stopLossPercent: 4.5,
      trailingStopEnabled: true,
      trailingStopPercent: 0.7,
      autoPauseOnTradeClose: true,
      signalCooldownMs: 0,
    },
  });

  const entryRes = evaluateFuturesPaperBotTick(bot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(25, 52, true),
    now: new Date('2026-11-29T02:00:00Z'),
  });
  const slPrice = entryRes.updatedBot.futuresPosition!.stopLossPrice;

  const slRes = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(slPrice - 5, [3000, slPrice - 5]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(-20, 40, false),
      now: new Date('2026-11-29T02:01:00Z'),
    }
  );

  assert.equal(slRes.executedOrders.length, 1);
  assert.equal(slRes.executedOrders[0].outcome, 'LOSS');
  assert.equal(slRes.updatedBot.futuresPosition, null);
  assert.equal(slRes.updatedBot.status, 'PAUSED');
  assert.equal(slRes.updatedBot.pausedBy, 'TRADE_COMPLETE');
  assert.ok(slRes.updatedBot.pauseReason?.includes('Loss'));
});

test('Futures Trailing Profit Ratchet holds pullback from +4.8% ROI above Breakeven (+1.4%) until +6.2% TP2 threshold', () => {
  const proBot = makeFuturesBot({
    id: 'fut_trail_hold_tp2',
    config: {
      investmentAmount: 500,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      multiTpEnabled: true,
      tp1Percent: 3.0,
      tp2Percent: 6.0,
      tp3Percent: 10.0,
      tp1ClosePercent: 35,
      tp2ClosePercent: 35,
      moveSlOnTp1: true,
      stopLossPercent: 4.0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.6,
      signalCooldownMs: 0,
    },
  });

  const entryRes = evaluateFuturesPaperBotTick(proBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(28, 52, true),
    now: new Date('2026-12-01T01:00:00Z'),
  });
  const entryPx = entryRes.updatedBot.futuresPosition!.entryPrice;

  // Pump to +4.8% ROI (+1.6% price): hits TP1 (+3%) + arms Breakeven Shield (+1.4% net floor) but MUST NOT activate Trailing Ratchet yet
  const pumpPx = Number((entryPx * 1.016).toFixed(2));
  const pumpRes = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(pumpPx, [entryPx, pumpPx]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(30, 58, true),
      now: new Date('2026-12-01T01:01:00Z'),
    }
  );
  assert.equal(pumpRes.executedOrders.length, 1, 'Hits TP1 partial');
  assert.ok(pumpRes.updatedBot.futuresPosition);

  // Pull back to +3.6% ROI (+1.2% price): would have hit old +2.4% trailing floor, now stays open to ride TP2
  const pullbackPx = Number((entryPx * 1.012).toFixed(2));
  const pullRes = evaluateFuturesPaperBotTick(
    pumpRes.updatedBot,
    makeTicker(pullbackPx, [pumpPx, pullbackPx]),
    {
      availableFuturesMargin: pumpRes.updatedFuturesMargin,
      chartAnalysis: makeChart(24, 55, true),
      now: new Date('2026-12-01T01:02:00Z'),
    }
  );
  assert.equal(pullRes.executedOrders.length, 0, 'Must hold through +3.6% pullback before TP2 instead of trailing out early');
  assert.ok(pullRes.updatedBot.futuresPosition);
});

test('Futures enforces 4-minute post-loss whipsaw cooldown and blocks choppy low-ADX / sub-22 confluence entries', () => {
  const guardedBot = makeFuturesBot({
    id: 'fut_entry_guards',
    config: {
      investmentAmount: 500,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      multiTpEnabled: true,
      tp1Percent: 3.0,
      tp2Percent: 6.0,
      tp3Percent: 10.0,
      tp1ClosePercent: 35,
      tp2ClosePercent: 35,
      moveSlOnTp1: true,
      stopLossPercent: 4.0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.6,
      signalCooldownMs: 90_000,
    },
  });

  // 1. Choppy ADX (< 18) must be blocked even with +25 score
  const choppyChart = makeChart(25, 52, true);
  choppyChart.indicators.adx14 = 16;
  const choppyAttempt = evaluateFuturesPaperBotTick(guardedBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: choppyChart,
    now: new Date('2026-12-01T02:00:00Z'),
  });
  assert.equal(choppyAttempt.executedOrders.length, 0, 'Choppy ADX 16 market must not enter');

  // 2. Sub-threshold confluence (+18 < +22) must be blocked
  const weakScoreAttempt = evaluateFuturesPaperBotTick(guardedBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(18, 52, true),
    now: new Date('2026-12-01T02:02:00Z'),
  });
  assert.equal(weakScoreAttempt.executedOrders.length, 0, 'Weak +18 confluence score must not enter');

  // 3. Post-loss 4-minute cooldown blocks re-entry at 2m, permits entry at 4m05s
  const postLossBot = makeFuturesBot({
    ...guardedBot,
    lastExecutionTimestamp: Date.parse('2026-12-01T02:10:00.000Z'),
    logs: [
      {
        id: 'l_prev_loss',
        timestamp: '2026-12-01T02:10:00.000Z',
        level: 'WARN',
        message: '[FUTURES LOSS CLOSED] Stop-Loss hit -$20.00',
      },
    ],
  });

  const blockedAt2m = evaluateFuturesPaperBotTick(postLossBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(28, 52, true),
    now: new Date('2026-12-01T02:12:00Z'),
  });
  assert.equal(blockedAt2m.executedOrders.length, 0, '4-minute post-loss cooldown blocks re-entry at 2m');

  const allowedAt4m05s = evaluateFuturesPaperBotTick(postLossBot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(28, 52, true),
    now: new Date('2026-12-01T02:14:05Z'),
  });
  assert.equal(allowedAt4m05s.executedOrders.length, 1, 'High-conviction entry allowed after 4m post-loss cooldown');
});

test('isFuturesBotNeedsProfitOptimization flags legacy 4.5% SL / 2.5% TP1 (40% close) bots', () => {
  const legacyBot = makeFuturesBot({
    id: 'fut_legacy_45',
    config: {
      investmentAmount: 400,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: undefined,
      multiTpEnabled: true,
      tp1Percent: 2.5,
      tp2Percent: 5.5,
      tp3Percent: 9.0,
      tp1ClosePercent: 40,
      tp2ClosePercent: 35,
      stopLossPercent: 4.5,
      trailingStopEnabled: true,
      trailingStopPercent: 0.7,
      signalCooldownMs: 90_000,
    },
  });

  const auditBefore = analyzeFuturesBotsProfitability([legacyBot], []);
  assert.equal(auditBefore.optimizableBotsCount, 1);

  const { bots: upgraded, upgradedCount } = optimizeFuturesBotsForProfit([legacyBot]);
  assert.equal(upgradedCount, 1);
  assert.equal(upgraded[0].config.tp1Percent, 3.0);
  assert.equal(upgraded[0].config.tp2Percent, 6.0);
  assert.equal(upgraded[0].config.tp3Percent, 10.0);
  assert.equal(upgraded[0].config.tp1ClosePercent, 35);
  assert.equal(upgraded[0].config.stopLossPercent, 4.0);
  assert.equal(analyzeFuturesBotsProfitability(upgraded, []).optimizableBotsCount, 0);
});

test('Futures Stop-Loss executes at true gapped market price rather than artificially clamping fills near stopLossPrice', () => {
  const bot = makeFuturesBot({
    id: 'fut_sl_gap_real',
    config: {
      investmentAmount: 300,
      leverage: 2,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 10,
      stopLossPercent: 3.5,
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
  });

  const entryRes = evaluateFuturesPaperBotTick(bot, makeTicker(3000), {
    availableFuturesMargin: 2000,
    chartAnalysis: makeChart(25, 52, true),
    now: new Date('2026-12-03T03:00:00Z'),
  });
  assert.ok(entryRes.updatedBot.futuresPosition);

  // Simulate market gapping sharply down to $2800 (-6.7% spot / -13.3% leveraged ROI)
  const gappedRes = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(2800, [3000, 2930, 2860, 2800]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      chartAnalysis: makeChart(-35, 34, false),
      now: new Date('2026-12-04T06:30:00Z'),
    }
  );
  assert.equal(gappedRes.executedOrders.length, 1);
  assert.equal(gappedRes.executedOrders[0].outcome, 'LOSS');
  assert.ok(
    gappedRes.executedOrders[0].price <= 2800 && gappedRes.executedOrders[0].price >= 2795,
    `SL gap fill must execute at gapped market price $2800 (+slippage), got ${gappedRes.executedOrders[0].price}`
  );
  assert.ok(
    gappedRes.pnlChange < -35 && gappedRes.pnlChange > -45,
    `Expected realistic gapped SL loss around -$41 (not clamped -$11), got ${gappedRes.pnlChange}`
  );
});

test('AUTO Futures blocks chasing 24h peak LONG (>=85% range) or 24h bottom SHORT (<=15% range), and enters SHORT on pullback', () => {
  const autoBot = makeFuturesBot({
    id: 'fut_short_and_top_guard',
    config: {
      investmentAmount: 300,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: undefined, // AUTO
      takeProfitPercent: 10,
      stopLossPercent: 4,
      trailingStopEnabled: true,
      trailingStopPercent: 0.6,
      signalCooldownMs: 0,
    },
  });

  // 1. Overextended 24h top (price 1662 within 98% of low=1530 / high=1664) must block LONG chase
  const topTicker: CryptoTicker = {
    ...makeTicker(1662),
    high24h: 1664,
    low24h: 1530,
  };
  const topChart = makeChart(25, 55, true);
  topChart.indicators.ema9 = 1655;
  topChart.indicators.ema21 = 1645;
  topChart.indicators.ema50 = 1630;
  const blockedTop = evaluateFuturesPaperBotTick(autoBot, topTicker, {
    availableFuturesMargin: 2000,
    chartAnalysis: topChart,
    now: new Date('2026-12-04T07:00:00Z'),
  });
  assert.equal(blockedTop.executedOrders.length, 0, 'Must not chase LONG near 24h high (>=85% band)');

  // 2. Extreme 24h bottom (price 4.142 vs low 4.141 / high 4.695 = 0.2% band) must block SHORT even with score -35
  const bottomChart = makeChart(-35, 34, false);
  bottomChart.indicators.ema9 = 4.20;
  bottomChart.indicators.ema21 = 4.24;
  bottomChart.indicators.ema50 = 4.30;
  const bottomTicker: CryptoTicker = {
    ...makeTicker(4.142),
    high24h: 4.695,
    low24h: 4.141,
  };
  const blockedBottom = evaluateFuturesPaperBotTick(autoBot, bottomTicker, {
    availableFuturesMargin: 2000,
    chartAnalysis: bottomChart,
    now: new Date('2026-12-04T07:02:00Z'),
  });
  assert.equal(blockedBottom.executedOrders.length, 0, 'Must not chase SHORT at extreme 24h bottom (<=15% band)');

  // 3. Confirmed bearish trend stack on pullback bounce (25% band, RSI 34, score -21) opens SHORT in AUTO mode
  const bearChart = makeChart(-21, 34, false);
  bearChart.indicators.ema9 = 4.22;
  bearChart.indicators.ema21 = 4.25;
  bearChart.indicators.ema50 = 4.30;
  const bearTicker: CryptoTicker = {
    ...makeTicker(4.20),
    high24h: 4.65,
    low24h: 4.05,
  };
  const shortEntry = evaluateFuturesPaperBotTick(autoBot, bearTicker, {
    availableFuturesMargin: 2000,
    chartAnalysis: bearChart,
    now: new Date('2026-12-04T07:05:00Z'),
  });
  assert.equal(shortEntry.executedOrders.length, 1);
  assert.equal(shortEntry.updatedBot.futuresPosition?.side, 'SHORT');

  // 4. Falling-knife trap (RSI 27.3, ADX 84, Score +17, bullPattern, fullBearStack) must NOT catch LONG knife
  const knifeChart = makeChart(17, 27.3, true);
  knifeChart.indicators.adx14 = 84;
  knifeChart.indicators.ema9 = 0.264;
  knifeChart.indicators.ema21 = 0.266;
  knifeChart.indicators.ema50 = 0.270;
  knifeChart.indicators.atrPct = 0.45;
  knifeChart.candlestickPatterns = [{ name: 'Hammer', bias: 'BULLISH', strength: 2, candleIndex: 79, price: 0.2653, description: 'Bounce' }];
  const knifeTicker: CryptoTicker = {
    ...makeTicker(0.2653),
    high24h: 0.280,
    low24h: 0.258,
  };
  const blockedKnife = evaluateFuturesPaperBotTick(autoBot, knifeTicker, {
    availableFuturesMargin: 2000,
    chartAnalysis: knifeChart,
    now: new Date('2026-12-05T02:12:45Z'),
  });
  assert.equal(blockedKnife.executedOrders.length, 0, 'Must block counter-trend falling-knife LONG during ADX 84 crash');
});

test('3x + 4% SL Profit Pro bot allows normal 1.95% 15m ATR, strong ADX 40 RSI 68.5 uptrend, ADX 17.4 early breakout, and emits [SCANNING] Guard cleared after emotional filter', () => {
  const safe3xBot = makeFuturesBot({
    id: 'fut_3x_safe_unblock',
    config: {
      investmentAmount: 400,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: undefined, // AUTO
      takeProfitPercent: 10,
      stopLossPercent: 4, // 1.333% price SL distance
      trailingStopEnabled: true,
      trailingStopPercent: 0.6,
      signalCooldownMs: 0,
    },
    logs: [
      {
        id: 'old_ef_log',
        timestamp: '2026-12-05T10:00:00Z',
        level: 'WARN',
        message: '🧠 [EMOTIONAL FILTER] EXTREME PANIC (78/100) — skipped new entry.',
      },
    ],
  });

  // 1. 1.95% ATR with 3x+4% SL (slPriceDist 1.33% >= 0.45 * 1.95% = 0.88%) + ADX 40 + RSI 68.5 + Score +31 enters LONG (like INJ/USDT / BCH/USDT)
  const trendChart = makeChart(31, 68.5, true);
  trendChart.indicators.adx14 = 40;
  trendChart.indicators.atrPct = 1.95;
  trendChart.indicators.ema9 = 3030;
  trendChart.indicators.ema21 = 3010;
  trendChart.indicators.ema50 = 2970;
  const trendTicker: CryptoTicker = {
    ...makeTicker(3035),
    high24h: 3120,
    low24h: 2800,
  };
  const enteredTrend = evaluateFuturesPaperBotTick(safe3xBot, trendTicker, {
    availableFuturesMargin: 2000,
    chartAnalysis: trendChart,
    now: new Date('2026-12-06T08:00:00Z'),
  });
  assert.equal(enteredTrend.executedOrders.length, 1, '3x+4% SL bot must enter strong RSI 68.5 uptrend at 1.95% ATR');
  assert.equal(enteredTrend.updatedBot.futuresPosition?.side, 'LONG');

  // 2. Early breakout with ADX 17.4 + Score +34 + RSI 58 (like ZEC/USDT) enters LONG instead of stalling on ADX < 18 chop
  const breakoutChart = makeChart(34, 58, true);
  breakoutChart.indicators.adx14 = 17.4;
  breakoutChart.indicators.atrPct = 1.8;
  breakoutChart.indicators.ema9 = 3025;
  breakoutChart.indicators.ema21 = 3010;
  breakoutChart.indicators.ema50 = 2990;
  const enteredBreakout = evaluateFuturesPaperBotTick(safe3xBot, trendTicker, {
    availableFuturesMargin: 2000,
    chartAnalysis: breakoutChart,
    now: new Date('2026-12-06T08:01:00Z'),
  });
  assert.equal(enteredBreakout.executedOrders.length, 1, 'Strong score +34 at ADX 17.4 must pass early breakout guard');

  // 3. Neutral waiting tick right after stale [EMOTIONAL FILTER] log emits [SCANNING] Guard cleared once
  const neutralChart = makeChart(5, 50, true);
  neutralChart.indicators.adx14 = 12; // choppy -> wait, do not trade
  const clearedScan = evaluateFuturesPaperBotTick(safe3xBot, trendTicker, {
    availableFuturesMargin: 2000,
    chartAnalysis: neutralChart,
    now: new Date('2026-12-06T08:02:00Z'),
  });
  assert.equal(clearedScan.executedOrders.length, 0);
  assert.match(clearedScan.updatedBot.logs?.[0]?.message || '', /\[SCANNING\] Guard cleared/);
});

test('calculateFuturesPaperAccountSummary accurately tracks deducted margin in position, unrealized PnL, and total Futures equity', () => {
  const openBot = makeFuturesBot({
    id: 'fut_sum_open',
    pair: 'ETH/USDT',
    totalPnL: 120,
    futuresPosition: {
      id: 'fpos_sum_1',
      botId: 'fut_sum_open',
      symbol: 'ETH/USDT',
      side: 'LONG',
      leverage: 3,
      marginType: 'ISOLATED',
      marginUsed: 300,
      quantity: 0.3,
      entryPrice: 3000,
      entryTotal: 900,
      entryFee: 0.36,
      liquidationPrice: 2050,
      takeProfitPrice: 3100,
      stopLossPrice: 2900,
      bestPrice: 3050,
      openedAt: '2026-12-06T10:00:00Z',
    },
  });

  const tickerEth: CryptoTicker = {
    symbol: 'ETH/USDT',
    name: 'Ethereum',
    baseAsset: 'ETH',
    quoteAsset: 'USDT',
    price: 3100,
    change24h: 3.3,
    high24h: 3120,
    low24h: 2980,
    volume24h: 500_000_000,
    sparkline: [3000, 3050, 3100],
  };

  // Starting available was 5000 - 300 locked + 120 realized = 4820
  const summary = calculateFuturesPaperAccountSummary([openBot], 4820, [tickerEth], 'PAPER');
  assert.equal(summary.availableMargin, 4820);
  assert.equal(summary.lockedMargin, 300);
  assert.equal(summary.openPositionsCount, 1);
  assert.equal(summary.realizedPnl, 120);
  assert.equal(summary.unrealizedPnl, 29.27); // (3100 - 3000) * 0.3 - entryFee(0.36) - estExitFee(0.372)
  assert.equal(summary.totalFuturesEquity, 5149.27); // 4820 + 300 + 29.27
});

test('evaluateFuturesPaperBotTick blocks duplicate TP1 or CLOSE replay when existingOrders already recorded that stage', () => {
  const bot = makeFuturesBot({
    id: 'fut_dup_guard',
    config: {
      investmentAmount: 300,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      multiTpEnabled: true,
      tp1Percent: 3.0,
      tp2Percent: 6.0,
      tp3Percent: 10.0,
      tp1ClosePercent: 35,
      tp2ClosePercent: 35,
      moveSlOnTp1: true,
      takeProfitPercent: 10.0,
      stopLossPercent: 4.0,
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
    futuresPosition: {
      id: 'fpos_dup_1',
      botId: 'fut_dup_guard',
      symbol: 'ETH/USDT',
      side: 'LONG',
      leverage: 3,
      marginType: 'ISOLATED',
      marginUsed: 300,
      quantity: 0.3,
      entryPrice: 3000,
      entryTotal: 900,
      entryFee: 0.36,
      liquidationPrice: 2050,
      takeProfitPrice: 3100,
      tp1Price: 3030,
      tp2Price: 3060,
      tp3Price: 3100,
      tp1Hit: false, // stale flag, e.g. from older client snapshot
      stopLossPrice: 2960,
      bestPrice: 3032,
      openedAt: '2026-12-06T01:00:00.000Z',
    },
  });

  const alreadyRecordedClose: Order = {
    id: 'ord_fut_cls_existing',
    botId: 'fut_dup_guard',
    symbol: 'ETH/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 3102,
    amount: 0.3,
    total: 930.6,
    fee: 0.37,
    status: 'FILLED',
    timestamp: '2026-12-06T02:00:00.000Z',
    entryTimestamp: '2026-12-06T01:00:00.000Z',
    isDemo: true,
    mode: 'PAPER',
    outcome: 'WIN',
    pnl: 29.87,
  };

  const blockedClose = evaluateFuturesPaperBotTick(bot, makeTicker(3105, [3000, 3105]), {
    availableFuturesMargin: 5000,
    existingOrders: [alreadyRecordedClose],
    now: new Date('2026-12-06T02:01:00.000Z'),
  });
  assert.equal(blockedClose.executedOrders.length, 0);
  assert.equal(blockedClose.updatedFuturesMargin, 5000);
});

test('reconcileFuturesPaperPortfolio deduplicates replay close orders, preserves multi-TP sequence, and sets Avail = Init + PnL - Locked', () => {
  const botMulti = makeFuturesBot({
    id: 'bot_multi',
    pair: 'BTC/USDT',
    totalPnL: 500, // corrupted
    winCount: 9,
    tradesExecuted: 9,
    futuresPosition: null,
  });
  const botDupClose = makeFuturesBot({
    id: 'bot_dup_close',
    pair: 'SOL/USDT',
    status: 'RUNNING',
    totalPnL: 90, // 3x duplicate +30
    winCount: 3,
    tradesExecuted: 3,
    futuresPosition: {
      // Zombie position whose openedAt already has a CLOSE order
      id: 'fpos_zombie',
      botId: 'bot_dup_close',
      symbol: 'SOL/USDT',
      side: 'LONG',
      leverage: 3,
      marginType: 'ISOLATED',
      marginUsed: 300,
      quantity: 2,
      entryPrice: 150,
      entryTotal: 300,
      entryFee: 0.12,
      liquidationPrice: 102,
      takeProfitPrice: 155,
      stopLossPrice: 148,
      bestPrice: 155,
      openedAt: '2026-12-06T03:00:00.000Z',
    },
  });
  const botOpen = makeFuturesBot({
    id: 'bot_open_ok',
    pair: 'ETH/USDT',
    futuresPosition: {
      id: 'fpos_live',
      botId: 'bot_open_ok',
      symbol: 'ETH/USDT',
      side: 'LONG',
      leverage: 3,
      marginType: 'ISOLATED',
      marginUsed: 390.14,
      quantity: 0.3,
      entryPrice: 3000,
      entryTotal: 900,
      entryFee: 0.36,
      liquidationPrice: 2050,
      takeProfitPrice: 3100,
      stopLossPrice: 2960,
      bestPrice: 3005,
      openedAt: '2026-12-06T05:00:00.000Z',
    },
  });

  const orders: Order[] = [
    // Legit multi-TP sequence: OPEN -> TP1 -> TP2 -> CLOSE
    {
      id: 'ord_fut_open_m1',
      botId: 'bot_multi',
      symbol: 'BTC/USDT',
      side: 'BUY',
      type: 'MARKET',
      price: 90000,
      amount: 0.01,
      total: 900,
      fee: 0.36,
      status: 'FILLED',
      timestamp: '2026-12-06T01:00:00.000Z',
      entryTimestamp: '2026-12-06T01:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'OPEN',
    },
    {
      id: 'ord_fut_tp1_m1',
      botId: 'bot_multi',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 90900,
      amount: 0.0035,
      total: 318.15,
      fee: 0.12,
      status: 'FILLED',
      timestamp: '2026-12-06T01:10:00.000Z',
      entryTimestamp: '2026-12-06T01:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 3.15,
    },
    {
      id: 'ord_fut_tp2_m1',
      botId: 'bot_multi',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 91800,
      amount: 0.0035,
      total: 321.3,
      fee: 0.12,
      status: 'FILLED',
      timestamp: '2026-12-06T01:20:00.000Z',
      entryTimestamp: '2026-12-06T01:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 6.3,
    },
    {
      id: 'ord_fut_cls_m1',
      botId: 'bot_multi',
      symbol: 'BTC/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 93000,
      amount: 0.003,
      total: 279,
      fee: 0.11,
      status: 'FILLED',
      timestamp: '2026-12-06T01:30:00.000Z',
      entryTimestamp: '2026-12-06T01:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 9.0,
    },
    // Duplicate close replays on bot_dup_close (keep first +30, drop +30 replay #2 & #3)
    {
      id: 'ord_fut_open_d1',
      botId: 'bot_dup_close',
      symbol: 'SOL/USDT',
      side: 'BUY',
      type: 'MARKET',
      price: 150,
      amount: 2,
      total: 300,
      fee: 0.12,
      status: 'FILLED',
      timestamp: '2026-12-06T03:00:00.000Z',
      entryTimestamp: '2026-12-06T03:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'OPEN',
    },
    {
      id: 'ord_fut_cls_d1_a',
      botId: 'bot_dup_close',
      symbol: 'SOL/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 165,
      amount: 2,
      total: 330,
      fee: 0.13,
      status: 'FILLED',
      timestamp: '2026-12-06T03:30:00.000Z',
      entryTimestamp: '2026-12-06T03:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 30.0,
    },
    {
      id: 'ord_fut_cls_d1_b',
      botId: 'bot_dup_close',
      symbol: 'SOL/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 165,
      amount: 2,
      total: 330,
      fee: 0.13,
      status: 'FILLED',
      timestamp: '2026-12-06T03:31:00.000Z',
      entryTimestamp: '2026-12-06T03:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 30.0,
    },
    {
      id: 'ord_fut_cls_d1_c',
      botId: 'bot_dup_close',
      symbol: 'SOL/USDT',
      side: 'SELL',
      type: 'TAKE_PROFIT',
      price: 165,
      amount: 2,
      total: 330,
      fee: 0.13,
      status: 'FILLED',
      timestamp: '2026-12-06T03:32:00.000Z',
      entryTimestamp: '2026-12-06T03:00:00.000Z',
      isDemo: true,
      mode: 'PAPER',
      outcome: 'WIN',
      pnl: 30.0,
    },
  ];

  const rec = reconcileFuturesPaperPortfolio({
    bots: [botMulti, botDupClose, botOpen],
    orders,
    profile: {
      futuresPaperInitialBalance: 5000,
      futuresPaperBalance: 9999, // inflated
    },
  });

  assert.equal(rec.removedDuplicateOrderIds.length, 2);
  assert.equal(rec.totalRealizedPnl, 48.45); // 3.15 + 6.30 + 9.0 + 30.0
  assert.equal(rec.lockedMargin, 390.14);
  assert.equal(rec.futuresPaperBalance, 4658.31); // 5000 + 48.45 - 390.14
  const healedDupBot = rec.bots.find((b) => b.id === 'bot_dup_close')!;
  assert.equal(healedDupBot.futuresPosition, null, 'Zombie position already closed in orders must be cleared');
  assert.equal(healedDupBot.totalPnL, 30);
  assert.equal(healedDupBot.winCount, 1);
  const healedMultiBot = rec.bots.find((b) => b.id === 'bot_multi')!;
  assert.equal(healedMultiBot.totalPnL, 18.45);
  assert.equal(healedMultiBot.winCount, 3);
});

test('evaluateFuturesPaperBotTick settles 8-hour UTC funding fees for LONG (pays) and SHORT (receives) and reflects in unrealized/realized PnL', () => {
  const openedIso = '2026-12-06T07:30:00.000Z';
  const settleNow = new Date('2026-12-06T08:05:00.000Z'); // Crosses 08:00 UTC boundary once
  const longBot = makeFuturesBot({
    id: 'fut_fund_long',
    config: {
      investmentAmount: 300,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 12,
      stopLossPercent: 8,
      trailingStopEnabled: false,
    },
    futuresPosition: {
      id: 'fpos_fund_long',
      botId: 'fut_fund_long',
      symbol: 'ETH/USDT',
      side: 'LONG',
      leverage: 3,
      marginType: 'ISOLATED',
      marginUsed: 300,
      quantity: 1, // $3000 notional at $3000
      entryPrice: 3000,
      entryTotal: 3000,
      entryFee: 1.2,
      liquidationPrice: 2150,
      takeProfitPrice: 3120,
      stopLossPrice: 2920,
      bestPrice: 3000,
      openedAt: openedIso,
    },
  });

  // Positive +0.05% funding: LONG notional $3000 pays -$1.50
  const longRes = evaluateFuturesPaperBotTick(longBot, makeTicker(3000, [3000, 3000]), {
    availableFuturesMargin: 4700,
    fundingRatePct: 0.05,
    now: settleNow,
  });
  assert.equal(longRes.updatedBot.futuresPosition?.accumulatedFundingPnl, -1.5);
  assert.equal(longRes.updatedBot.futuresPosition?.lastFundingSettledAt, '2026-12-06T08:00:00.000Z');
  assert.match(longRes.updatedBot.logs[0]?.message || '', /\[FUNDING SETTLED/);

  // Same 08:00 boundary must NOT double-settle on the next tick at 08:10 UTC
  const noDouble = evaluateFuturesPaperBotTick(longRes.updatedBot, makeTicker(3000, [3000, 3000]), {
    availableFuturesMargin: 4700,
    fundingRatePct: 0.05,
    now: new Date('2026-12-06T08:10:00.000Z'),
  });
  assert.equal(noDouble.updatedBot.futuresPosition?.accumulatedFundingPnl, -1.5);

  // SHORT notional $3000 receives +$1.50 on positive +0.05% funding
  const shortBot = makeFuturesBot({
    id: 'fut_fund_short',
    config: {
      investmentAmount: 300,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'SHORT',
      takeProfitPercent: 12,
      stopLossPercent: 8,
      trailingStopEnabled: false,
    },
    futuresPosition: {
      id: 'fpos_fund_short',
      botId: 'fut_fund_short',
      symbol: 'ETH/USDT',
      side: 'SHORT',
      leverage: 3,
      marginType: 'ISOLATED',
      marginUsed: 300,
      quantity: 1,
      entryPrice: 3000,
      entryTotal: 3000,
      entryFee: 1.2,
      liquidationPrice: 3850,
      takeProfitPrice: 2880,
      stopLossPrice: 3080,
      bestPrice: 3000,
      openedAt: openedIso,
    },
  });
  const shortRes = evaluateFuturesPaperBotTick(shortBot, makeTicker(3000, [3000, 3000]), {
    availableFuturesMargin: 4700,
    fundingRatePct: 0.05,
    now: settleNow,
  });
  assert.equal(shortRes.updatedBot.futuresPosition?.accumulatedFundingPnl, 1.5);
});

test('evaluateFuturesPaperBotTick triggers Emergency Max Drawdown close and pauses bot when unrealized ROI loss exceeds maxDrawdownPercent', () => {
  const now = new Date('2026-12-06T10:15:00.000Z');
  const bot = makeFuturesBot({
    id: 'fut_dd_guard',
    config: {
      investmentAmount: 300,
      leverage: 3,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 12,
      stopLossPercent: 10, // wider SL -10% ROI, tighter maxDrawdownPercent 5%
      maxDrawdownPercent: 5,
      trailingStopEnabled: false,
    },
    futuresPosition: {
      id: 'fpos_dd_1',
      botId: 'fut_dd_guard',
      symbol: 'ETH/USDT',
      side: 'LONG',
      leverage: 3,
      marginType: 'ISOLATED',
      marginUsed: 300,
      quantity: 0.3,
      entryPrice: 3000,
      entryTotal: 900,
      entryFee: 0.36,
      liquidationPrice: 2150,
      takeProfitPrice: 3120,
      stopLossPrice: 2900, // -10% margin ROI
      bestPrice: 3000,
      openedAt: '2026-12-06T10:00:00.000Z',
    },
  });

  // Price drops -2% (at 3x leverage => -6% unrealized ROI, breaching 5% maxDrawdownPercent before -10% SL)
  const ddRes = evaluateFuturesPaperBotTick(bot, makeTicker(2940, [3000, 2940]), {
    availableFuturesMargin: 4700,
    now,
  });

  assert.equal(ddRes.executedOrders.length, 1);
  assert.equal(ddRes.executedOrders[0].type, 'STOP_LOSS');
  assert.equal(ddRes.executedOrders[0].outcome, 'LOSS');
  assert.equal(ddRes.updatedBot.futuresPosition, null);
  assert.equal(ddRes.updatedBot.status, 'PAUSED');
  assert.equal(ddRes.updatedBot.pausedBy, 'BOT_LOSS_LIMIT');
  assert.match(ddRes.updatedBot.pauseReason || '', /Emergency Max Drawdown/);
});

test('Audit #5: executeQuickExitForFuturesBot settles overdue 8h UTC funding interval before closing', () => {
  const bot = makeFuturesBot({
    id: 'fut_qexit_funding',
    futuresPosition: {
      id: 'fpos_q_fund',
      botId: 'fut_qexit_funding',
      symbol: 'ETH/USDT',
      side: 'LONG',
      leverage: 3,
      marginType: 'ISOLATED',
      marginUsed: 300,
      quantity: 0.3,
      entryPrice: 3000,
      entryTotal: 900,
      entryFee: 0.36,
      entryFeeDeductedUpfront: true,
      liquidationPrice: 2050,
      takeProfitPrice: 3100,
      stopLossPrice: 2900,
      bestPrice: 3000,
      openedAt: '2026-12-05T23:55:00.000Z',
      accumulatedFundingPnl: 0,
      lastFundingSettledAt: '2026-12-05T23:55:00.000Z',
    },
  });

  // Quick exit crosses 00:00Z (and 08:00Z = 2 funding intervals) at flat entry price $3000 with +0.05% funding rate
  const exitRes = executeQuickExitForFuturesBot(bot, makeTicker(3000, [3000, 3000]), {
    availableFuturesMargin: 4699.64,
    fundingRatePct: 0.05,
    now: new Date('2026-12-06T08:05:00.000Z'),
  });

  assert.equal(exitRes.ok, true);
  // 0.04% exit slippage (-0.36) - Fees(0.36+0.36=0.72) + Funding(2 * -(900 * 0.0005) = -0.90) => -1.98 net PnL
  assert.equal(exitRes.pnlChange, -1.98);
  assert.equal(exitRes.updatedFuturesMargin, 4998.02);
});

test('Audit #6: Upfront Futures entry fee deducts from workingMargin cleanly even when allocation approaches total wallet', () => {
  const tightBot = makeFuturesBot({
    id: 'fut_upfront_cap',
    config: {
      investmentAmount: 500,
      leverage: 5,
      marginType: 'ISOLATED',
      futuresSide: 'LONG',
      takeProfitPercent: 10,
      stopLossPercent: 4,
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
  });

  const entryRes = evaluateFuturesPaperBotTick(tightBot, makeTicker(3000), {
    availableFuturesMargin: 500,
    chartAnalysis: makeChart(25, 53, true),
    now: new Date('2026-12-07T01:00:00Z'),
  });

  const pos = entryRes.updatedBot.futuresPosition!;
  assert.ok(pos);
  assert.equal(pos.entryFeeDeductedUpfront, true);
  assert.ok(entryRes.updatedFuturesMargin >= 0 && entryRes.updatedFuturesMargin < 0.02);
  assert.ok(Math.abs(pos.marginUsed + pos.entryFee + entryRes.updatedFuturesMargin - 500) <= 0.02);

  // Equity & reconciliation must account for upfront entryFee once (no double subtraction)
  const markMetrics = computeFuturesUnrealizedPnl(pos, 3000);
  const summary = calculateFuturesPaperAccountSummary(
    [entryRes.updatedBot],
    entryRes.updatedFuturesMargin,
    [makeTicker(3000)],
    'PAPER'
  );
  const expectedEquity = Number(
    (entryRes.updatedFuturesMargin + pos.marginUsed + pos.entryFee + markMetrics.unrealizedPnl).toFixed(2)
  );
  assert.ok(Math.abs(summary.totalFuturesEquity - expectedEquity) <= 0.02);

  const reconciled = reconcileFuturesPaperPortfolio({
    bots: [entryRes.updatedBot],
    orders: entryRes.executedOrders,
    profile: {
      futuresPaperBalance: entryRes.updatedFuturesMargin,
      futuresPaperInitialBalance: 500,
    },
  });
  assert.ok(Math.abs(reconciled.futuresPaperBalance - entryRes.updatedFuturesMargin) <= 0.02);
});

test('Audit #7: Cross Margin widens liquidation threshold with shared wallet collateral and debits excess loss on liquidation', () => {
  const crossBot = makeFuturesBot({
    id: 'fut_cross_1',
    config: {
      investmentAmount: 300,
      leverage: 5,
      marginType: 'CROSS',
      futuresSide: 'LONG',
      takeProfitPercent: 15,
      stopLossPercent: 4,
      trailingStopEnabled: false,
      signalCooldownMs: 0,
    },
  });

  const isolatedLiq = calculateFuturesLiquidationPrice(3000, 5, 'LONG', 'ISOLATED', 300, 5000);
  const crossLiq = calculateFuturesLiquidationPrice(3000, 5, 'LONG', 'CROSS', 300, 5000);
  assert.ok(crossLiq < isolatedLiq, `Cross liq (${crossLiq}) must be significantly lower than Isolated (${isolatedLiq}) with $5000 shared collateral`);

  const entryRes = evaluateFuturesPaperBotTick(crossBot, makeTicker(3000), {
    availableFuturesMargin: 1500,
    chartAnalysis: makeChart(25, 53, true),
    now: new Date('2026-12-08T01:00:00Z'),
  });
  const crossPos = entryRes.updatedBot.futuresPosition!;
  assert.equal(crossPos.marginType, 'CROSS');
  assert.equal(entryRes.executedOrders[0].executionVenue, 'PAPER_FUTURES_CROSS');
  assert.ok(crossPos.liquidationPrice < isolatedLiq);

  // Catastrophic gap past Cross liquidation price must settle excess loss from shared collateral
  const crashRes = evaluateFuturesPaperBotTick(
    entryRes.updatedBot,
    makeTicker(1500, [3000, 2400, 1900, 1500]),
    {
      availableFuturesMargin: entryRes.updatedFuturesMargin,
      now: new Date('2026-12-08T02:00:00Z'),
    }
  );
  assert.equal(crashRes.executedOrders.length, 1);
  assert.equal(crashRes.executedOrders[0].outcome, 'LOSS');
  assert.ok(crashRes.pnlChange < -300, `Cross loss (${crashRes.pnlChange}) exceeds initial $300 position margin`);
  assert.ok(crashRes.updatedFuturesMargin < 1200, `Shared wallet must absorb excess Cross loss, remaining ${crashRes.updatedFuturesMargin}`);
});

test('resolveRealExchangeFuturesMargin prefers positive wallet balance and falls back to synced Futures USDT', () => {
  const key = {
    exchangeId: 'binance' as const,
    name: 'Demo Key',
    apiKey: 'a'.repeat(32),
    apiSecret: 'b'.repeat(32),
    isConnected: true,
    isTestnet: true,
    marketType: 'BOTH' as const,
    ipWhitelist: [],
    lastValidated: 'Synced',
    lastSyncedFuturesUsdt: 4200,
    lastSyncedSpotUsdt: 1000,
  };
  assert.equal(resolveRealExchangeFuturesMargin(key, 1850), 1850);
  assert.equal(resolveRealExchangeFuturesMargin(key, 0), 4200);
  assert.equal(resolveRealExchangeFuturesMargin(key, undefined), 4200);
  assert.equal(resolveRealExchangeFuturesMargin({ ...key, lastSyncedFuturesUsdt: 0 }, 0), 0);
});

test('DEMO Futures bot emits throttled diagnostic log for insufficient margin and waiting setup', () => {
  const demoBot = makeFuturesBot({
    id: 'fut_demo_diag_1',
    mode: 'DEMO',
    logs: [],
  });
  const weakChart = makeChart(5, 50, true);
  weakChart.indicators.adx14 = 12;

  const noMarginRes = evaluateFuturesPaperBotTick(demoBot, makeTicker(3000), {
    availableFuturesMargin: 0,
    chartAnalysis: weakChart,
    allowRealExchangeMode: true,
    now: new Date('2026-12-21T05:00:00Z'),
  });
  assert.equal(noMarginRes.executedOrders.length, 0);
  assert.equal(noMarginRes.updatedBot.logs.length, 1);
  assert.match(noMarginRes.updatedBot.logs[0].message, /INSUFFICIENT FUTURES MARGIN/);
  assert.match(noMarginRes.updatedBot.logs[0].message, /DEMO Futures USDT/);

  // Same minute should be throttled
  const throttledRes = evaluateFuturesPaperBotTick(noMarginRes.updatedBot, makeTicker(3001), {
    availableFuturesMargin: 0,
    chartAnalysis: weakChart,
    allowRealExchangeMode: true,
    now: new Date('2026-12-21T05:02:00Z'),
  });
  assert.equal(throttledRes.updatedBot.logs.length, 1);

  // With valid margin but choppy market, logs WAITING FOR SETUP after interval
  const waitRes = evaluateFuturesPaperBotTick(noMarginRes.updatedBot, makeTicker(3002), {
    availableFuturesMargin: 2000,
    chartAnalysis: weakChart,
    allowRealExchangeMode: true,
    now: new Date('2026-12-21T05:20:00Z'),
  });
  assert.equal(waitRes.executedOrders.length, 0);
  assert.match(waitRes.updatedBot.logs[0].message, /WAITING FOR SETUP/);
  assert.match(waitRes.updatedBot.logs[0].message, /ADX 12/);
});






