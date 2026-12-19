import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildManualCandidateTelegramSignal,
  computeScannerPerformanceSummary,
  computeScannerSignalAccounting,
  createDefaultScannerSingleBotState,
  evaluateScannerSingleBotTick,
  formatScannerPerformanceReportHtml,
  mergeScannerServerPullState,
  preserveGuestTokenOnAuthLoad,
  sanitizeChannelInviteLink,
  scoreLocalTickersForScanner,
} from './scannerSingleBotEngine';
import { CryptoTicker, OrderBookSnapshot } from '../types/trading';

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
  assert.ok(t1.pendingTelegramSignals[0].htmlMessage.includes('https://t.me/+py-3ipqIm4hhOWY1'));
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
  assert.ok(t2.pendingTelegramSignals[0].htmlMessage.includes('https://t.me/+py-3ipqIm4hhOWY1'));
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

test('Manual broadcast/copy signals and custom channel invite links preserve shareable URLs in plain text', () => {
  assert.equal(sanitizeChannelInviteLink(''), 'https://t.me/+py-3ipqIm4hhOWY1');
  assert.equal(sanitizeChannelInviteLink('@AuvyqSignals'), 'https://t.me/AuvyqSignals');
  assert.equal(sanitizeChannelInviteLink('t.me/+customInvite123'), 'https://t.me/+customInvite123');

  const state = createDefaultScannerSingleBotState();
  const candidates = scoreLocalTickersForScanner([makeTicker('BTC/USDT', 95000, 4.2)], state.config);
  const manualSig = buildManualCandidateTelegramSignal({
    candidate: candidates[0],
    config: state.config,
    channelInviteLink: '@AuvyqSignals',
  });

  assert.ok(manualSig.htmlMessage.includes('https://t.me/AuvyqSignals'));
  const plainText = manualSig.htmlMessage.replace(/<[^>]+>/g, '');
  assert.ok(plainText.includes('https://t.me/AuvyqSignals'));
  assert.ok(plainText.includes('Join Signal Channel:'));
});

test('mergeScannerServerPullState & preserveGuestTokenOnAuthLoad never wipe Telegram Bot Token across sync or auth hydration', () => {
  const localState = createDefaultScannerSingleBotState();
  localState.telegramChannel.botToken = '123456789:AAH_SAVED_SCANNER_TOKEN_XYZ';
  localState.telegramChannel.channelId = '-1002345678901';
  localState.separateApiKey.apiKey = 'EXCHANGE_KEY_ABC';
  localState.separateApiKey.apiSecret = 'EXCHANGE_SECRET_XYZ';

  // Server returns scrubbed state with botToken: '' and apiSecret: ''
  const scrubbedServerState = createDefaultScannerSingleBotState();
  scrubbedServerState.signalsSentCount = 7;
  scrubbedServerState.telegramChannel.botToken = '';
  scrubbedServerState.telegramChannel.channelId = '-1002345678901';

  const merged = mergeScannerServerPullState(localState, scrubbedServerState);
  assert.equal(merged.signalsSentCount, 7);
  assert.equal(merged.telegramChannel.botToken, '123456789:AAH_SAVED_SCANNER_TOKEN_XYZ');
  assert.equal(merged.telegramChannel.channelId, '-1002345678901');
  assert.equal(merged.separateApiKey.apiSecret, 'EXCHANGE_SECRET_XYZ');

  // Unsaved valid draft overrides empty local botToken during server pull
  const emptyLocal = createDefaultScannerSingleBotState();
  const mergedWithDraft = mergeScannerServerPullState(
    emptyLocal,
    scrubbedServerState,
    '987654321:AAH_TYPED_DRAFT_TOKEN_ABC'
  );
  assert.equal(mergedWithDraft.telegramChannel.botToken, '987654321:AAH_TYPED_DRAFT_TOKEN_ABC');

  // Guest-to-signed-in transition carries typed token when new uid state had empty botToken
  const freshSignedInState = createDefaultScannerSingleBotState();
  const carried = preserveGuestTokenOnAuthLoad(
    freshSignedInState,
    '123456789:AAH_PRE_AUTH_TYPED_TOKEN'
  );
  assert.equal(carried.telegramChannel.botToken, '123456789:AAH_PRE_AUTH_TYPED_TOKEN');

  // Signed-in saved token is never overwritten by a stale draft
  const preservedSignedIn = preserveGuestTokenOnAuthLoad(localState, '999:OLD_DRAFT');
  assert.equal(preservedSignedIn.telegramChannel.botToken, '123456789:AAH_SAVED_SCANNER_TOKEN_XYZ');
});

test('Coin Scanner keeps rotated open signals in trackedSignals and sends TP2 / TP3 / Breakeven SL alerts automatically', () => {
  const state = createDefaultScannerSingleBotState();
  state.status = 'RUNNING';
  state.config.mode = 'SIGNAL_ONLY';
  state.config.signalCadenceMinutes = 35;
  state.config.minScannerScore = 50;

  const solTicker = makeTicker('SOL/USDT', 150, 5.8);
  const btcTicker = makeTicker('BTC/USDT', 95000, 3.4);
  const candidates = scoreLocalTickersForScanner([solTicker, btcTicker], state.config);

  // 12:00Z -> Signal #1 opens on top coin (SOL/USDT)
  const t1 = evaluateScannerSingleBotTick({
    state,
    tickers: [solTicker, btcTicker],
    candidates,
    now: new Date('2026-12-02T12:00:00Z'),
  });
  const solPos = t1.updatedState.activePosition!;
  assert.equal(solPos.symbol, 'SOL/USDT');

  // 12:20Z -> SOL hits TP1 -> SL moves to Breakeven
  const tTp1 = evaluateScannerSingleBotTick({
    state: t1.updatedState,
    tickers: [makeTicker('SOL/USDT', solPos.tp1Price * 1.001, 6.2), btcTicker],
    candidates,
    now: new Date('2026-12-02T12:20:00Z'),
  });
  assert.equal(tTp1.pendingTelegramSignals[0].stage, 'TP1');
  assert.equal(tTp1.updatedState.activePosition!.tp1Hit, true);

  // 12:36Z -> 35m cadence rotates to BTC/USDT, keeping SOL/USDT in trackedSignals!
  const tRot = evaluateScannerSingleBotTick({
    state: tTp1.updatedState,
    tickers: [makeTicker('SOL/USDT', solPos.tp1Price * 1.001, 6.2), btcTicker],
    candidates,
    now: new Date('2026-12-02T12:36:00Z'),
  });
  assert.equal(tRot.updatedState.activePosition!.symbol, 'BTC/USDT');
  assert.equal(tRot.pendingTelegramSignals[0].stage, 'ENTRY');
  assert.equal(tRot.pendingTelegramSignals[0].symbol, 'BTC/USDT');
  assert.equal(tRot.updatedState.trackedSignals?.length, 1);
  assert.equal(tRot.updatedState.trackedSignals![0].symbol, 'SOL/USDT');
  assert.equal(tRot.updatedState.trackedSignals![0].tp1Hit, true);

  // 12:45Z -> SOL absent from default tickers, present only in candidates at TP2 -> candidate price fallback fires TP2!
  const solAtTp2Candidate = scoreLocalTickersForScanner(
    [makeTicker('SOL/USDT', solPos.tp2Price * 1.002, 7.5), btcTicker],
    state.config
  );
  const tTp2 = evaluateScannerSingleBotTick({
    state: tRot.updatedState,
    tickers: [btcTicker],
    candidates: solAtTp2Candidate,
    now: new Date('2026-12-02T12:45:00Z'),
  });
  assert.ok(tTp2.pendingTelegramSignals.some((s) => s.symbol === 'SOL/USDT' && s.stage === 'TP2'));
  assert.equal(tTp2.updatedState.trackedSignals![0].tp2Hit, true);

  // 12:55Z -> SOL reaches TP3 -> fires TP3 alert and removes SOL from trackedSignals
  const tTp3 = evaluateScannerSingleBotTick({
    state: tTp2.updatedState,
    tickers: [makeTicker('SOL/USDT', solPos.tp3Price * 1.002, 9.0), btcTicker],
    now: new Date('2026-12-02T12:55:00Z'),
  });
  assert.ok(tTp3.pendingTelegramSignals.some((s) => s.symbol === 'SOL/USDT' && s.stage === 'TP3'));
  assert.equal(tTp3.updatedState.trackedSignals?.length, 0);
  assert.equal(tTp3.updatedState.activePosition!.symbol, 'BTC/USDT');

  // Verify Breakeven SL protection also fires on rotated signal after TP1
  const tBe = evaluateScannerSingleBotTick({
    state: tRot.updatedState,
    tickers: [makeTicker('SOL/USDT', solPos.entryPrice * 0.999, 2.0), btcTicker],
    now: new Date('2026-12-02T12:42:00Z'),
  });
  assert.ok(tBe.pendingTelegramSignals.some((s) => s.symbol === 'SOL/USDT' && s.stage === 'BREAKEVEN_SL'));
  assert.equal(tBe.updatedState.trackedSignals?.length, 0);
});

test('Coin Scanner retains >6 concurrent rotated signals without silent drops and emits EXPIRED records at 72h', () => {
  let state = createDefaultScannerSingleBotState();
  state.status = 'RUNNING';
  state.config.mode = 'SIGNAL_ONLY';
  state.config.signalCadenceMinutes = 35;
  state.config.minScannerScore = 50;

  const symbols = [
    'BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT',
    'ADA/USDT', 'AVAX/USDT', 'DOGE/USDT', 'DOT/USDT', 'LINK/USDT',
  ];
  const tickers = symbols.map((sym, i) => makeTicker(sym, 100 + i * 10, 4.0 + (10 - i) * 0.2));
  const candidates = scoreLocalTickersForScanner(tickers, state.config);

  const baseMs = Date.parse('2026-12-01T00:00:00Z');
  for (let idx = 0; idx < 10; idx += 1) {
    const tickRes = evaluateScannerSingleBotTick({
      state,
      tickers,
      candidates,
      now: new Date(baseMs + idx * 36 * 60_000),
    });
    state = tickRes.updatedState;
  }

  // All 10 rotated entries must still be tracked (1 active + 9 in trackedSignals, NOT truncated to 6!)
  const accountingOpen = computeScannerSignalAccounting(state);
  assert.equal(accountingOpen.entryCount, 10);
  assert.equal(accountingOpen.openWatchCount, 10);
  assert.equal(accountingOpen.unaccountedLegacyCount, 0);

  // Advance 73 hours from first signal -> oldest signals expire cleanly with EXPIRED trade + Telegram notice
  const expRes = evaluateScannerSingleBotTick({
    state,
    tickers,
    candidates,
    now: new Date(baseMs + 73 * 60 * 60_000),
  });
  const expiredTrades = expRes.updatedState.trades.filter((t) => t.stage === 'EXPIRED');
  assert.ok(expiredTrades.length >= 1, 'Expected expired trades instead of silent signal drop');
  assert.ok(expRes.pendingTelegramSignals.some((s) => s.stage === 'EXPIRED'));

  const accountingAfterExp = computeScannerSignalAccounting(expRes.updatedState);
  assert.equal(
    accountingAfterExp.closedSignalCount + accountingAfterExp.openWatchCount,
    accountingAfterExp.entryCount
  );
});

test('Telegram alerts in SIGNAL_ONLY include Risk:Reward on Entry and full PnL Report, Hold Time & Scorecard on TP/SL/BE hits', () => {
  const state = createDefaultScannerSingleBotState();
  state.status = 'RUNNING';
  state.config.mode = 'SIGNAL_ONLY';
  state.config.investmentUsd = 200;
  state.config.leverage = 3;
  state.config.tp1Percent = 3.0;
  state.config.tp2Percent = 6.0;
  state.config.tp3Percent = 10.0;
  state.config.stopLossPercent = 4.0;
  state.config.signalCadenceMinutes = 0;
  state.config.cooldownMs = 0;

  const tickers = [makeTicker('SOL/USDT', 150, 5.5), makeTicker('ETH/USDT', 3200, 4.1)];
  const candidates = scoreLocalTickersForScanner(tickers, state.config);

  // 1. Entry signal includes Risk : Reward (1 : 2.50) and Ref Alloc ($200 Ref)
  const tEntry = evaluateScannerSingleBotTick({
    state,
    tickers,
    candidates,
    now: new Date('2026-12-03T10:00:00Z'),
  });
  const entrySig = tEntry.pendingTelegramSignals[0];
  assert.equal(entrySig.stage, 'ENTRY');
  assert.ok(entrySig.htmlMessage.includes('Risk : Reward:</b> 1 : 2.50'));
  assert.ok(entrySig.htmlMessage.includes('$200 Ref'));

  const pos1 = tEntry.updatedState.activePosition!;

  // 2. TP1 hit after 18m -> includes PnL Report (Spot %, ROI %, Est. PnL $200 Ref · 35% Booked, Hold Time, Scorecard)
  const tTp1 = evaluateScannerSingleBotTick({
    state: tEntry.updatedState,
    tickers: [makeTicker(pos1.symbol, pos1.tp1Price * 1.002, 6.4), makeTicker('ETH/USDT', 3200, 4.1)],
    now: new Date('2026-12-03T10:18:00Z'),
  });
  const tp1Sig = tTp1.pendingTelegramSignals.find((s) => s.stage === 'TP1')!;
  assert.ok(tp1Sig, 'Expected TP1 Telegram signal');
  assert.ok(tp1Sig.htmlMessage.includes('PnL Report:'));
  assert.ok(tp1Sig.htmlMessage.includes('ROI'));
  assert.ok(tp1Sig.htmlMessage.includes('Est. PnL ($200 Ref · 35% Booked)'));
  assert.ok(tp1Sig.htmlMessage.includes('Hold Time:</b> 18m'));
  assert.ok(tp1Sig.htmlMessage.includes('Channel Scorecard:</b> 1 Signals · 1 TP · 0 SL (100.0% Win'));

  // 3. TP3 hit at 11:05 -> includes +2.50R range and full scorecard
  const tTp3 = evaluateScannerSingleBotTick({
    state: tTp1.updatedState,
    tickers: [makeTicker(pos1.symbol, pos1.tp3Price * 1.003, 9.8), makeTicker('ETH/USDT', 3200, 4.1)],
    now: new Date('2026-12-03T11:05:00Z'),
  });
  const tp3Sig = tTp3.pendingTelegramSignals.find((s) => s.stage === 'TP3')!;
  assert.ok(tp3Sig, 'Expected TP3 Telegram signal');
  assert.ok(tp3Sig.htmlMessage.includes('Est. PnL ($200 Ref)'));
  assert.ok(tp3Sig.htmlMessage.includes('Hold Time:</b> 1h 5m'));
  assert.ok(tp3Sig.htmlMessage.includes('2 TP · 0 SL'));

  // 4. Next coin already entered at 11:05Z on TP3 rotation -> hits Stop-Loss at 11:32Z (27m hold)
  const pos2 = tTp3.updatedState.activePosition!;
  assert.ok(pos2);
  const slBreach = pos2.side === 'LONG' ? pos2.stopLossPrice * 0.995 : pos2.stopLossPrice * 1.005;
  const tSl = evaluateScannerSingleBotTick({
    state: tTp3.updatedState,
    tickers: [makeTicker(pos2.symbol, slBreach, -3.0)],
    now: new Date('2026-12-03T11:32:00Z'),
  });
  const slSig = tSl.pendingTelegramSignals.find((s) => s.stage === 'STOP_LOSS')!;
  assert.ok(slSig, 'Expected STOP_LOSS Telegram signal');
  assert.ok(slSig.htmlMessage.includes('PnL Report:'));
  assert.ok(slSig.htmlMessage.includes('-$'));
  assert.ok(slSig.htmlMessage.includes('Hold Time:</b> 27m'));
  assert.ok(slSig.htmlMessage.includes('2 Signals · 2 TP · 1 SL (66.7% Win'));

  // 5. On-demand Channel Performance Report calculates accurate benchmark summary
  const summary = computeScannerPerformanceSummary(tSl.updatedState);
  assert.equal(summary.totalSignals, 3);
  assert.equal(summary.tpHits, 2);
  assert.equal(summary.slHits, 1);
  assert.equal(summary.winRatePct, 66.7);

  const report = formatScannerPerformanceReportHtml({ state: tSl.updatedState });
  assert.ok(report.htmlMessage.includes('AUVYQ SIGNAL CHANNEL · PNL REPORT'));
  assert.ok(report.htmlMessage.includes('66.7%'));
  assert.ok(report.htmlMessage.includes('Benchmark Net PnL ($200/Signal)'));
});

test('Audit #2: Coin Scanner SPOT mode requires L2 Order Book when requireSpotOrderBook is enabled and records spread/slippage', () => {
  const state = createDefaultScannerSingleBotState();
  state.status = 'RUNNING';
  state.config.mode = 'PAPER';
  state.config.marketType = 'SPOT';
  state.config.autoPickTopCoin = false;
  state.config.selectedSymbol = 'SOL/USDT';
  state.config.investmentUsd = 500;
  state.config.leverage = 1;
  state.config.cooldownMs = 0;

  const tickers = [makeTicker('SOL/USDT', 100, 4.5)];

  // 1. Missing Spot Order Book with requireSpotOrderBook: true -> blocks Spot bypass
  const blockedRes = evaluateScannerSingleBotTick({
    state,
    tickers,
    orderBooksBySymbol: new Map(),
    requireSpotOrderBook: true,
    now: new Date('2026-12-09T10:00:00Z'),
  });
  assert.equal(blockedRes.updatedState.activePosition, null);

  // 2. With live L2 Spot Order Book -> fills against real ask ladder & records spread/slippage
  const book: OrderBookSnapshot = {
    symbol: 'SOL/USDT',
    bestBid: 99.8,
    bestAsk: 100.2,
    bids: [
      { price: 99.8, quantity: 10, totalUsdt: 998 },
      { price: 99.6, quantity: 20, totalUsdt: 1992 },
    ],
    asks: [
      { price: 100.2, quantity: 2, totalUsdt: 200.4 },
      { price: 100.5, quantity: 10, totalUsdt: 1005 },
    ],
    spread: 0.4,
    spreadPct: 0.4,
    bidLiquidityUsdt: 2990,
    askLiquidityUsdt: 1205.4,
    imbalancePct: 20,
    timestamp: Date.parse('2026-12-09T10:00:05Z'),
    source: 'BINANCE_LIVE',
  };
  const liveBookRes = evaluateScannerSingleBotTick({
    state: blockedRes.updatedState,
    tickers,
    orderBooksBySymbol: new Map([['SOL/USDT', book]]),
    requireSpotOrderBook: true,
    now: new Date('2026-12-09T10:00:05Z'),
  });
  assert.ok(liveBookRes.updatedState.activePosition);
  assert.ok(liveBookRes.updatedState.activePosition!.entryPrice > 100.2, 'Fill must walk ask levels cleanly');
  const entryTrade = liveBookRes.updatedState.trades[0];
  assert.equal(entryTrade.stage, 'ENTRY');
  assert.ok(typeof entryTrade.spreadPercent === 'number' && entryTrade.spreadPercent > 0);
  assert.ok(typeof entryTrade.slippagePercent === 'number' && entryTrade.slippagePercent >= 0);
});

test('Isolated Scanner Paper liquidation gap-loss caps realizedPnlUsd and trade pnlUsd at released margin', () => {
  const state = createDefaultScannerSingleBotState();
  state.status = 'RUNNING';
  state.paperBalanceUsd = 800;
  state.initialPaperBalanceUsd = 1000;
  state.realizedPnlUsd = -0.5;
  state.config.mode = 'PAPER';
  state.config.marketType = 'FUTURES';
  state.config.leverage = 5;
  state.config.autoContinueNextCoin = false;
  state.activePosition = {
    id: 'pos_gap_1',
    symbol: 'BTC/USDT',
    marketType: 'FUTURES',
    side: 'LONG',
    leverage: 5,
    entryPrice: 100,
    quantity: 10,
    initialQuantity: 10,
    marginUsed: 200,
    initialMarginUsed: 200,
    entryFee: 0.5,
    tp1Price: 105,
    tp2Price: 110,
    tp3Price: 115,
    stopLossPrice: 95,
    tp1Hit: false,
    tp2Hit: false,
    bestPrice: 100,
    openedAt: '2026-12-16T09:00:00Z',
    scanScore: 80,
    scanReason: 'Test position',
  };

  // Extreme gap-down to $50 would normally exceed -$200 isolated margin (-$500 raw loss)
  const gapTick = evaluateScannerSingleBotTick({
    state,
    tickers: [makeTicker('BTC/USDT', 50, -50)],
    now: new Date('2026-12-16T09:05:00Z'),
  });

  assert.equal(gapTick.updatedState.activePosition, null);
  assert.equal(gapTick.updatedState.paperBalanceUsd, 800, 'Isolated margin cannot go negative');
  assert.equal(
    gapTick.updatedState.realizedPnlUsd,
    -200.5,
    'realizedPnlUsd must cap at -marginUsed matching isolated paperBalanceUsd change'
  );
  const closeTrade = gapTick.updatedState.trades[0];
  assert.equal(closeTrade.pnlUsd, -200, 'Trade log pnlUsd must match capped isolated loss');
});



