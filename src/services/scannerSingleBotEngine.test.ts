import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultScannerSingleBotState,
  evaluateScannerSingleBotTick,
  scoreLocalTickersForScanner,
} from './scannerSingleBotEngine';
import { CryptoTicker } from '../types/trading';

function makeTicker(symbol: string, price: number, change24h = 3.2): CryptoTicker {
  return {
    symbol,
    name: symbol.split('/')[0],
    baseAsset: symbol.split('/')[0],
    quoteAsset: 'USDT',
    price,
    change24h,
    high24h: price * 1.04,
    low24h: price * 0.96,
    volume24h: 85_000_000,
    sparkline: [price * 0.99, price * 0.995, price],
  };
}

test('Coin Scanner Single Bot selects top scored coin and executes staged TP1 -> TP2 -> TP3 with SL protection', () => {
  const state = createDefaultScannerSingleBotState();
  state.status = 'RUNNING';
  state.config.mode = 'PAPER';
  state.config.investmentUsd = 200;
  state.config.leverage = 3;
  state.config.tp1Percent = 3.0; // +1% price
  state.config.tp2Percent = 6.0; // +2% price
  state.config.tp3Percent = 10.0; // +3.33% price
  state.config.stopLossPercent = 4.0;
  state.config.cooldownMs = 0;

  const tickers = [
    makeTicker('BTC/USDT', 50000, 1.8),
    makeTicker('SOL/USDT', 100, 4.5),
  ];
  const candidates = scoreLocalTickersForScanner(tickers, state.config);
  assert.ok(candidates.length === 2);

  // Tick 1: enters single active position on top-ranked coin
  const t1 = evaluateScannerSingleBotTick({
    state,
    tickers,
    candidates,
    now: new Date('2026-12-02T10:00:00Z'),
  });
  assert.equal(t1.changed, true);
  assert.ok(t1.updatedState.activePosition);
  assert.equal(t1.updatedState.activePosition!.symbol, candidates[0].symbol);
  assert.equal(t1.updatedState.paperBalanceUsd, 800);

  const pos = t1.updatedState.activePosition!;
  const entryPx = pos.entryPrice;

  // Tick 2: price rises past TP1 -> partial close + SL moves to Breakeven
  const tp1BumpPx = Number((pos.tp1Price * 1.001).toFixed(4));
  const t2 = evaluateScannerSingleBotTick({
    state: t1.updatedState,
    tickers: [makeTicker(pos.symbol, tp1BumpPx)],
    now: new Date('2026-12-02T10:01:00Z'),
  });
  assert.ok(t2.updatedState.activePosition);
  assert.equal(t2.updatedState.activePosition!.tp1Hit, true);
  assert.ok(t2.updatedState.activePosition!.stopLossPrice > entryPx, 'SL must move above entry (Breakeven)');
  assert.equal(t2.updatedState.winCount, 1);

  // Tick 3: price surges past TP2 -> second partial close + SL locks at TP1
  const tp2BumpPx = Number((pos.tp2Price * 1.001).toFixed(4));
  const t3 = evaluateScannerSingleBotTick({
    state: t2.updatedState,
    tickers: [makeTicker(pos.symbol, tp2BumpPx)],
    now: new Date('2026-12-02T10:02:00Z'),
  });
  assert.ok(t3.updatedState.activePosition);
  assert.equal(t3.updatedState.activePosition!.tp2Hit, true);
  assert.ok(t3.updatedState.activePosition!.stopLossPrice >= pos.tp1Price, 'SL must lock at TP1 after TP2');
  assert.equal(t3.updatedState.winCount, 2);

  // Tick 4: price surges past TP3 -> final close + pauses if autoContinueNextCoin = false
  t3.updatedState.config.autoContinueNextCoin = false;
  const tp3BumpPx = Number((pos.tp3Price * 1.001).toFixed(4));
  const t4 = evaluateScannerSingleBotTick({
    state: t3.updatedState,
    tickers: [makeTicker(pos.symbol, tp3BumpPx)],
    now: new Date('2026-12-02T10:03:00Z'),
  });
  assert.equal(t4.updatedState.activePosition, null);
  assert.equal(t4.updatedState.status, 'PAUSED');
  assert.equal(t4.updatedState.winCount, 3);
  assert.ok(t4.updatedState.realizedPnlUsd > 9, `Expected >$9 total TP1+TP2+TP3 profit, got ${t4.updatedState.realizedPnlUsd}`);
  assert.ok(t4.updatedState.paperBalanceUsd > 1009);
});

test('Coin Scanner Single Bot exits on Stop-Loss when price breaches SL and creates real order dispatches in LIVE mode', () => {
  const state = createDefaultScannerSingleBotState();
  state.status = 'RUNNING';
  state.config.mode = 'LIVE';
  state.config.autoPickTopCoin = false;
  state.config.selectedSymbol = 'ETH/USDT';
  state.config.investmentUsd = 300;
  state.config.leverage = 3;
  state.config.stopLossPercent = 4.0;
  state.config.autoContinueNextCoin = false;
  state.separateApiKey.isConnected = true;

  const t1 = evaluateScannerSingleBotTick({
    state,
    tickers: [makeTicker('ETH/USDT', 3000)],
    now: new Date('2026-12-02T11:00:00Z'),
  });
  assert.ok(t1.updatedState.activePosition);
  assert.equal(t1.pendingRealOrders.length, 1);
  assert.equal(t1.pendingRealOrders[0].stage, 'ENTRY');
  assert.equal(t1.pendingRealOrders[0].symbol, 'ETH/USDT');

  const slPx = t1.updatedState.activePosition!.stopLossPrice;
  const t2 = evaluateScannerSingleBotTick({
    state: t1.updatedState,
    tickers: [makeTicker('ETH/USDT', slPx - 5)],
    now: new Date('2026-12-02T11:01:00Z'),
  });
  assert.equal(t2.updatedState.activePosition, null);
  assert.equal(t2.updatedState.lossCount, 1);
  assert.ok(t2.updatedState.realizedPnlUsd < 0);
  assert.equal(t2.pendingRealOrders.length, 1);
  assert.equal(t2.pendingRealOrders[0].stage, 'STOP_LOSS');
  assert.equal(t2.pendingRealOrders[0].reduceOnly, true);
});

test('Coin Scanner default SIGNAL_ONLY mode broadcasts Telegram signals without trading or modifying balances', () => {
  const state = createDefaultScannerSingleBotState();
  assert.equal(state.config.mode, 'SIGNAL_ONLY');
  assert.equal(state.telegramChannel.channelInviteLink, 'https://t.me/+py-3ipqIm4hhOWY1');

  state.status = 'RUNNING';
  const tickers = [makeTicker('SOL/USDT', 150, 5.2)];
  const t1 = evaluateScannerSingleBotTick({
    state,
    tickers,
    now: new Date('2026-12-02T12:00:00Z'),
  });

  assert.equal(t1.pendingRealOrders.length, 0, 'SIGNAL_ONLY must never emit exchange orders');
  assert.equal(t1.updatedState.paperBalanceUsd, 1000, 'SIGNAL_ONLY must not alter paper balance');
  assert.equal(t1.updatedState.realizedPnlUsd, 0);
  assert.equal(t1.pendingTelegramSignals.length, 1);
  assert.equal(t1.pendingTelegramSignals[0].stage, 'ENTRY');
  assert.equal(t1.pendingTelegramSignals[0].symbol, 'SOL/USDT');
  assert.ok(t1.pendingTelegramSignals[0].htmlMessage.includes('Signal Only (No Auto-Trade Executed)'));
  assert.equal(t1.updatedState.signalsSentCount, 1);

  const tp1Px = Number((t1.updatedState.activePosition!.tp1Price * 1.001).toFixed(4));
  const t2 = evaluateScannerSingleBotTick({
    state: t1.updatedState,
    tickers: [makeTicker('SOL/USDT', tp1Px, 6.0)],
    now: new Date('2026-12-02T12:01:00Z'),
  });
  assert.equal(t2.pendingRealOrders.length, 0);
  assert.equal(t2.pendingTelegramSignals.length, 1);
  assert.equal(t2.pendingTelegramSignals[0].stage, 'TP1');
  assert.equal(t2.updatedState.signalsSentCount, 2);
});

test('Coin Scanner SIGNAL_ONLY enforces 35m hourly signal cadence (1–2 signals/hr) with anti-spam guard and sideways rotation', () => {
  const state = createDefaultScannerSingleBotState();
  assert.equal(state.config.signalCadenceMinutes, 35);
  state.status = 'RUNNING';
  state.config.minScannerScore = 50;

  const tickers = [
    makeTicker('SOL/USDT', 150, 5.5),
    makeTicker('BTC/USDT', 95000, 3.8),
  ];
  const candidates = scoreLocalTickersForScanner(tickers, state.config);
  assert.ok(candidates.length === 2);

  // 12:00Z -> Signal #1 on top scored coin (SOL/USDT)
  const t1 = evaluateScannerSingleBotTick({
    state,
    tickers,
    candidates,
    now: new Date('2026-12-02T12:00:00Z'),
  });
  assert.equal(t1.pendingTelegramSignals.length, 1);
  assert.equal(t1.pendingTelegramSignals[0].stage, 'ENTRY');
  const firstSymbol = t1.pendingTelegramSignals[0].symbol;

  // 12:15Z -> If position hits SL quickly, anti-spam guard blocks a new ENTRY before 35m
  const slPx = t1.updatedState.activePosition!.stopLossPrice;
  const isLong = t1.updatedState.activePosition!.side === 'LONG';
  const slBreachPx = isLong ? slPx * 0.99 : slPx * 1.01;
  const tickersAt1215 = tickers.map((t) =>
    t.symbol === firstSymbol ? makeTicker(t.symbol, slBreachPx, t.change24h) : t,
  );
  const t2 = evaluateScannerSingleBotTick({
    state: t1.updatedState,
    tickers: tickersAt1215,
    candidates,
    now: new Date('2026-12-02T12:15:00Z'),
  });
  assert.equal(t2.updatedState.activePosition, null);
  assert.equal(t2.pendingTelegramSignals[0].stage, 'STOP_LOSS');
  assert.equal(t2.pendingTelegramSignals.some((s) => s.stage === 'ENTRY'), false);

  // 12:36Z -> After 36m elapsed, cadence permits Signal #2 on the second coin without repeating firstSymbol
  const t3 = evaluateScannerSingleBotTick({
    state: t2.updatedState,
    tickers,
    candidates,
    now: new Date('2026-12-02T12:36:00Z'),
  });
  assert.equal(t3.pendingRealOrders.length, 0);
  assert.equal(t3.updatedState.paperBalanceUsd, 1000);
  assert.equal(t3.pendingTelegramSignals.length, 1);
  assert.equal(t3.pendingTelegramSignals[0].stage, 'ENTRY');
  assert.notEqual(t3.pendingTelegramSignals[0].symbol, firstSymbol);

  // Also test sideways active-position rotation at +36m when position hasn't hit TP/SL
  const tSidewaysRot = evaluateScannerSingleBotTick({
    state: t1.updatedState,
    tickers,
    candidates,
    now: new Date('2026-12-02T12:36:00Z'),
  });
  assert.equal(tSidewaysRot.pendingRealOrders.length, 0);
  assert.equal(tSidewaysRot.updatedState.paperBalanceUsd, 1000);
  assert.equal(tSidewaysRot.pendingTelegramSignals.length, 1);
  assert.equal(tSidewaysRot.pendingTelegramSignals[0].stage, 'ENTRY');
  assert.notEqual(tSidewaysRot.pendingTelegramSignals[0].symbol, firstSymbol);
});
