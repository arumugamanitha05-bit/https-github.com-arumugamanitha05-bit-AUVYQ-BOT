import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectSignificantPriceMoves,
  escapeTelegramHtml,
  formatBotStoppedTelegramMessage,
  formatPriceMoveTelegramMessage,
  formatTradeTelegramMessage,
  formatQuotexBinaryTelegramMessage,
  isTelegramConfigured,
  normalizeTelegramBotToken,
  normalizeTelegramChatId,
  shouldDispatchTelegramEvent,
  validateTelegramCredentials,
} from './telegramService';
import { BotModel, CryptoTicker, Order, UserProfile } from '../types/trading';

const baseNotifications: UserProfile['notifications'] = {
  tradeExecuted: true,
  stopLossTriggered: true,
  botErrorAlert: true,
  botStoppedAlert: true,
  dailyPnLSummary: true,
  soundEnabled: true,
  telegramEnabled: true,
  telegramBotToken: '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11',
  telegramChatId: '@auvyq_test',
  priceMoveAlertEnabled: true,
  priceMoveThresholdPct: 3.5,
};

function makeTicker(symbol: string, price: number, change24h: number = 0): CryptoTicker {
  return {
    symbol,
    name: symbol,
    baseAsset: symbol.split('/')[0],
    quoteAsset: 'USDT',
    price,
    change24h,
    high24h: price * 1.02,
    low24h: price * 0.98,
    volume24h: 100_000_000,
    sparkline: [price],
  };
}

test('isTelegramConfigured and shouldDispatchTelegramEvent honor credentials, master toggle, and per-event toggles', () => {
  assert.equal(isTelegramConfigured(baseNotifications), true);
  assert.equal(isTelegramConfigured({ ...baseNotifications, telegramEnabled: false }), false);
  assert.equal(isTelegramConfigured({ ...baseNotifications, telegramBotToken: '' }), false);
  assert.equal(isTelegramConfigured({ ...baseNotifications, telegramChatId: '' }), false);

  assert.equal(shouldDispatchTelegramEvent(baseNotifications, 'TRADE'), true);
  assert.equal(shouldDispatchTelegramEvent(baseNotifications, 'BOT_STOPPED'), true);
  assert.equal(shouldDispatchTelegramEvent(baseNotifications, 'PRICE_MOVE'), true);

  const mutedStops = { ...baseNotifications, botStoppedAlert: false, priceMoveAlertEnabled: false };
  assert.equal(shouldDispatchTelegramEvent(mutedStops, 'BOT_STOPPED'), false);
  assert.equal(shouldDispatchTelegramEvent(mutedStops, 'PRICE_MOVE'), false);
  assert.equal(shouldDispatchTelegramEvent(mutedStops, 'STOP_LOSS'), true);
});

test('Telegram formatters escape HTML safely and render Trade, Bot-Stop, and Price-Move details', () => {
  assert.equal(escapeTelegramHtml('<script>A & B</script>'), '&lt;script&gt;A &amp; B&lt;/script&gt;');

  const bot: BotModel = {
    id: 'bot_1',
    name: 'BTC <Alpha> & Co',
    pair: 'BTC/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: new Date().toISOString(),
    totalPnL: 42.5,
    pnlPercent: 4.25,
    winCount: 2,
    lossCount: 0,
    tradesExecuted: 2,
    activeOrdersCount: 0,
    config: { investmentAmount: 1000 },
    logs: [],
  };
  const order: Order = {
    id: 'ord_1',
    botId: 'bot_1',
    symbol: 'BTC/USDT',
    side: 'SELL',
    type: 'STOP_LOSS',
    price: 68200,
    amount: 0.01,
    total: 682,
    fee: 0.68,
    status: 'FILLED',
    timestamp: new Date().toISOString(),
    isDemo: true,
    mode: 'PAPER',
    outcome: 'LOSS',
    pnl: -14.2,
    reason: '[RISK PROTECTION] SL hit <threshold>',
  };

  const tradeMsg = formatTradeTelegramMessage({ order, bot, mode: 'PAPER' });
  assert.ok(tradeMsg.includes('PRIORITY RISK EXIT'));
  assert.ok(tradeMsg.includes('BTC &lt;Alpha&gt; &amp; Co'));
  assert.ok(tradeMsg.includes('-$14.20 USDT'));
  assert.ok(!tradeMsg.includes('<script>'));

  const stopMsg = formatBotStoppedTelegramMessage({
    trigger: 'CIRCUIT_BREAKER',
    mode: 'PAPER',
    reason: 'Max daily losses reached (3/3)',
    pausedCount: 4,
  });
  assert.ok(stopMsg.includes('CIRCUIT BREAKER TRIPPED'));
  assert.ok(stopMsg.includes('Bots Paused:</b> 4'));

  const priceMsg = formatPriceMoveTelegramMessage({
    symbol: 'SOL/USDT',
    currentPrice: 210,
    baselinePrice: 200,
    movePct: 5.0,
    direction: 'SURGE',
    change24h: 8.4,
  });
  assert.ok(priceMsg.includes('BIG PRICE SURGE ALERT'));
  assert.ok(priceMsg.includes('+5.00%'));
});

test('formatTradeTelegramMessage separates Futures Entry vs Take-Profit Exit cleanly without +$0.00 OPEN noise', () => {
  const futBot: BotModel = {
    id: 'bot_sol',
    name: 'Auto SOL 5x Futures',
    pair: 'SOL/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: new Date().toISOString(),
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 1,
    activeOrdersCount: 0,
    config: { investmentAmount: 300, leverage: 5, marginType: 'ISOLATED' },
    futuresPosition: {
      id: 'pos_1',
      botId: 'bot_sol',
      symbol: 'SOL/USDT',
      side: 'LONG',
      leverage: 5,
      marginType: 'ISOLATED',
      entryPrice: 70.82,
      quantity: 21.18,
      entryTotal: 1499.97,
      marginUsed: 300,
      entryFee: 0.75,
      liquidationPrice: 58.78,
      takeProfitPrice: 71.5,
      stopLossPrice: 70.1,
      bestPrice: 70.82,
      openedAt: new Date().toISOString(),
    },
    logs: [],
  };

  const entryOrder: Order = {
    id: 'ord_entry',
    botId: 'bot_sol',
    symbol: 'SOL/USDT',
    side: 'BUY',
    type: 'MARKET',
    price: 70.82,
    amount: 21.18,
    total: 1499.97,
    fee: 0.75,
    status: 'FILLED',
    timestamp: new Date().toISOString(),
    isDemo: true,
    mode: 'PAPER',
    outcome: 'OPEN',
    pnl: 0,
    executionVenue: 'PAPER_FUTURES_ISOLATED',
    reason: '🔥 [PAPER FUTURES 5x ISOLATED LONG] 5m Candles Bullish (RSI 65.7, Score +29) · Margin $300 · Liq $58.78',
  };

  const entryMsg = formatTradeTelegramMessage({ order: entryOrder, bot: futBot, mode: 'PAPER', language: 'en' });
  assert.ok(entryMsg.includes('LONG POSITION OPENED · SOL/USDT'));
  assert.ok(!entryMsg.includes('Realized Net PnL'));
  assert.ok(!entryMsg.includes('+$0.00'));
  assert.ok(entryMsg.includes('Margin Used:</b> $300'));
  assert.ok(entryMsg.includes('Liquidation:</b> $58.78'));
  assert.ok(entryMsg.includes('5m Candles Bullish (RSI 65.7, Score +29)'));
  assert.ok(!entryMsg.includes('[PAPER FUTURES 5x ISOLATED LONG]'));

  const tpOrder: Order = {
    id: 'ord_tp',
    botId: 'bot_sol',
    symbol: 'SOL/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 70.77,
    amount: 21.26,
    total: 1504.57,
    fee: 0.75,
    status: 'FILLED',
    timestamp: new Date().toISOString(),
    isDemo: true,
    mode: 'PAPER',
    outcome: 'WIN',
    pnl: 3.26,
    executionVenue: 'PAPER_FUTURES_ISOLATED',
    reason: '🔥 [PAPER FUTURES 5x LONG] Take-Profit Target (+1.5% Margin ROI) · ROI +1.1% (+$3.26)',
  };

  const tpMsg = formatTradeTelegramMessage({ order: tpOrder, bot: futBot, mode: 'PAPER', language: 'en' });
  assert.ok(tpMsg.includes('PROFIT LOCKED · SOL/USDT'));
  assert.ok(tpMsg.includes('+$3.26 USDT</b> (+1.1% ROI)'));
  assert.ok(tpMsg.includes('Take-Profit Target (+1.5% Margin ROI)'));
  assert.ok(!tpMsg.includes('[PAPER FUTURES 5x LONG]'));

  const taMsg = formatTradeTelegramMessage({ order: tpOrder, bot: futBot, mode: 'PAPER', language: 'ta' });
  assert.ok(taMsg.includes('லாபம் பதிவு (PROFIT LOCKED) · SOL/USDT'));
  assert.ok(taMsg.includes('நிகர லாபம் (Net Profit)'));
});

test('detectSignificantPriceMoves detects >= threshold swings once per cooldown window and resets baseline', () => {
  const watched = new Set(['BTC/USDT', 'SOL/USDT']);
  const baselines = new Map<string, number>();
  const lastSent = new Map<string, number>();

  // First tick initializes baselines silently (no alert on startup)
  const initAlerts = detectSignificantPriceMoves({
    tickers: [makeTicker('BTC/USDT', 70000), makeTicker('SOL/USDT', 200), makeTicker('DOGE/USDT', 0.2)],
    watchedSymbols: watched,
    baselines,
    lastAlertedAt: lastSent,
    thresholdPct: 4.0,
    cooldownMs: 900_000,
    nowMs: 1_000_000,
  });
  assert.equal(initAlerts.length, 0);
  assert.equal(baselines.get('BTC/USDT'), 70000);
  assert.equal(baselines.has('DOGE/USDT'), false);

  // +2% move stays quiet (< 4%)
  const smallAlerts = detectSignificantPriceMoves({
    tickers: [makeTicker('BTC/USDT', 71400), makeTicker('SOL/USDT', 197)],
    watchedSymbols: watched,
    baselines,
    lastAlertedAt: lastSent,
    thresholdPct: 4.0,
    cooldownMs: 900_000,
    nowMs: 1_005_000,
  });
  assert.equal(smallAlerts.length, 0);

  // SOL drops -5% (200 -> 190) -> triggers DROP alert & resets SOL baseline to 190
  const dropAlerts = detectSignificantPriceMoves({
    tickers: [makeTicker('BTC/USDT', 71400, 1.2), makeTicker('SOL/USDT', 190, -5.0)],
    watchedSymbols: watched,
    baselines,
    lastAlertedAt: lastSent,
    thresholdPct: 4.0,
    cooldownMs: 900_000,
    nowMs: 1_010_000,
  });
  assert.equal(dropAlerts.length, 1);
  assert.equal(dropAlerts[0].symbol, 'SOL/USDT');
  assert.equal(dropAlerts[0].direction, 'DROP');
  assert.equal(dropAlerts[0].movePct, -5);
  assert.equal(baselines.get('SOL/USDT'), 190);

  // Another big move inside cooldown (1 min later) must NOT spam Telegram
  const cooledAlerts = detectSignificantPriceMoves({
    tickers: [makeTicker('SOL/USDT', 180, -9.5)],
    watchedSymbols: watched,
    baselines,
    lastAlertedAt: lastSent,
    thresholdPct: 4.0,
    cooldownMs: 900_000,
    nowMs: 1_070_000,
  });
  assert.equal(cooledAlerts.length, 0);

  // After cooldown expires, new threshold crossing triggers again
  const postCooldownAlerts = detectSignificantPriceMoves({
    tickers: [makeTicker('SOL/USDT', 180, -9.5)],
    watchedSymbols: watched,
    baselines,
    lastAlertedAt: lastSent,
    thresholdPct: 4.0,
    cooldownMs: 900_000,
    nowMs: 2_000_000,
  });
  assert.equal(postCooldownAlerts.length, 1);
  assert.equal(postCooldownAlerts[0].direction, 'DROP');
});

test('formatQuotexBinaryTelegramMessage formats binary CALL and PUT signals correctly with entry price and expiry', () => {
  const callMsg = formatQuotexBinaryTelegramMessage({
    pair: 'EUR/USD (OTC)',
    direction: 'CALL',
    expiryTime: '1 Minute',
    entryPrice: 1.0542,
    confidenceScore: 96,
  });

  assert.ok(callMsg.includes('QUOTEX BINARY SIGNAL'));
  assert.ok(callMsg.includes('EUR/USD (OTC)'));
  assert.ok(callMsg.includes('CALL (HIGHER ⬆️)'));
  assert.ok(callMsg.includes('1 Minute'));
  assert.ok(callMsg.includes('$1.0542'));
  assert.ok(callMsg.includes('96%'));

  const putMsg = formatQuotexBinaryTelegramMessage({
    pair: 'USD/JPY',
    direction: 'PUT',
    expiryTime: '5 Minutes',
    entryPrice: 153.85,
    language: 'ta',
  });

  assert.ok(putMsg.includes('USD/JPY'));
  assert.ok(putMsg.includes('PUT (சரிவு ⬇️)'));
  assert.ok(putMsg.includes('5 Minutes'));
  assert.ok(putMsg.includes('$153.85'));
});

test('normalizeTelegramBotToken and validateTelegramCredentials strip URL/bot prefixes and catch common mistakes', () => {
  const clean = '123456789:AAHxyz_1234567890abcdef';
  assert.equal(normalizeTelegramBotToken(`  bot${clean}  `), clean);
  assert.equal(
    normalizeTelegramBotToken(`https://api.telegram.org/bot${clean}/getUpdates`),
    clean
  );
  assert.equal(normalizeTelegramChatId('  987654321  '), '987654321');
  assert.equal(normalizeTelegramChatId('https://t.me/c/2345678901/15'), '-1002345678901');
  assert.equal(normalizeTelegramChatId('https://t.me/auvyq_signals'), '@auvyq_signals');
  assert.equal(normalizeTelegramChatId('https://t.me/+py-3ipqIm4hhOWY1'), 'https://t.me/+py-3ipqIm4hhOWY1');

  const validRes = validateTelegramCredentials(`bot${clean}`, ' 987654321 ', 'en');
  assert.equal(validRes.valid, true);
  assert.equal(validRes.token, clean);
  assert.equal(validRes.chatId, '987654321');

  const usernameToken = validateTelegramCredentials('@my_crypto_bot', '987654321', 'ta');
  assert.equal(usernameToken.valid, false);
  assert.ok(usernameToken.error?.includes('BotFather'));

  const linkToken = validateTelegramCredentials('https://t.me/my_crypto_bot', '987654321', 'en');
  assert.equal(linkToken.valid, false);
  assert.ok(linkToken.error?.includes('Invalid Bot Token'));

  const publicChannelUrl = validateTelegramCredentials(clean, 'https://t.me/my_channel', 'en');
  assert.equal(publicChannelUrl.valid, true);
  assert.equal(publicChannelUrl.chatId, '@my_channel');

  const urlChat = validateTelegramCredentials(clean, 'https://t.me/+py-3ipqIm4hhOWY1', 'en');
  assert.equal(urlChat.valid, false);
  assert.ok(urlChat.error?.includes('URL'));

  assert.equal(
    isTelegramConfigured({
      ...baseNotifications,
      telegramBotToken: `bot${clean}`,
      telegramChatId: '987654321',
    }),
    true
  );
});

test('sendTelegramAlert and detectTelegramChatIds forward useServerScannerToken safely without client secret', async () => {
  const { sendTelegramAlert, detectTelegramChatIds } = await import('./telegramService');
  const originalFetch = globalThis.fetch;
  const capturedBodies: Array<{ url: string; body: any }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    capturedBodies.push({ url, body });
    return new Response(
      JSON.stringify({
        ok: true,
        success: true,
        chats: [{ chatId: '-1001234567890', label: 'AUVYQ Signals', type: 'channel' }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const detectRes = await detectTelegramChatIds('', { useServerScannerToken: true });
    assert.equal(detectRes.success, true);
    assert.equal(detectRes.chats?.[0]?.chatId, '-1001234567890');
    assert.equal(capturedBodies[0].url, '/api/telegram/detect-chat');
    assert.equal(capturedBodies[0].body.useServerScannerToken, true);
    assert.equal(capturedBodies[0].body.botToken, '');

    const sendRes = await sendTelegramAlert({
      botToken: '',
      useServerScannerToken: true,
      chatId: '-1001234567890',
      message: '<b>SOL/USDT TP1</b>',
    });
    assert.equal(sendRes.success, true);
    assert.equal(capturedBodies[1].url, '/api/telegram/send');
    assert.equal(capturedBodies[1].body.useServerScannerToken, true);
    assert.equal(capturedBodies[1].body.chatId, '-1001234567890');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('formatTradeTelegramMessage renders explicit TP1/TP2/TP3 stage headers and accurate next-level targets', () => {
  const futBot: BotModel = {
    id: 'bot_uni',
    name: 'Auto UNI 2x Futures',
    pair: 'UNI/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: new Date().toISOString(),
    totalPnL: 18.5,
    pnlPercent: 6.1,
    winCount: 2,
    lossCount: 0,
    tradesExecuted: 3,
    activeOrdersCount: 1,
    config: { investmentAmount: 300, leverage: 2, marginType: 'ISOLATED' },
    futuresPosition: {
      id: 'pos_uni',
      botId: 'bot_uni',
      symbol: 'UNI/USDT',
      side: 'LONG',
      leverage: 2,
      marginType: 'ISOLATED',
      entryPrice: 3.12,
      quantity: 57.6,
      entryTotal: 179.71,
      marginUsed: 90,
      entryFee: 0.14,
      liquidationPrice: 1.62,
      takeProfitPrice: 3.276,
      tp1Price: 3.1668,
      tp2Price: 3.2136,
      tp3Price: 3.276,
      tp1Hit: true,
      tp2Hit: true,
      stopLossPrice: 3.1668,
      bestPrice: 3.22,
      openedAt: new Date().toISOString(),
    },
    logs: [],
  };

  const tp1Order: Order = {
    id: 'ord_tp1',
    botId: 'bot_uni',
    symbol: 'UNI/USDT',
    side: 'SELL',
    type: 'TAKE_PROFIT',
    price: 3.167,
    amount: 67.3,
    total: 213.14,
    fee: 0.1,
    status: 'FILLED',
    timestamp: new Date().toISOString(),
    isDemo: true,
    mode: 'PAPER',
    outcome: 'WIN',
    pnl: 3.1,
    executionVenue: 'PAPER_FUTURES_ISOLATED',
    reason: '🔥 [PAPER FUTURES 2x LONG] TP1 Hit (+3% Margin ROI · Closed 35%)',
  };

  // Even when final position has tp2Hit=true on the same tick, TP1 alert still announces TP1 HIT + Next TP2!
  const tp1En = formatTradeTelegramMessage({ order: tp1Order, bot: futBot, mode: 'PAPER', language: 'en' });
  assert.ok(tp1En.includes('TP1 TARGET HIT · UNI/USDT'));
  assert.ok(tp1En.includes('Next TP2:</b> $3.2136'));
  assert.ok(tp1En.includes('SL Moved to BE'));

  const tp2Order: Order = {
    ...tp1Order,
    id: 'ord_tp2',
    price: 3.214,
    reason: '🔥 [PAPER FUTURES 2x LONG] TP2 Hit (+6% Margin ROI · Closed 35%)',
  };
  const tp2Ta = formatTradeTelegramMessage({ order: tp2Order, bot: futBot, mode: 'PAPER', language: 'ta' });
  assert.ok(tp2Ta.includes('TP2 இலக்கு எட்டப்பட்டது (TP2 HIT) · UNI/USDT'));
  assert.ok(tp2Ta.includes('அடுத்த இலக்கு TP3:</b> $3.276'));
  assert.ok(tp2Ta.includes('SL → TP1 பாதுகாப்பு'));

  const tp3Order: Order = {
    ...tp1Order,
    id: 'ord_tp3',
    price: 3.277,
    reason: '🔥 [PAPER FUTURES 2x LONG] TP3 Final Target (+10% Margin ROI)',
  };
  const tp3En = formatTradeTelegramMessage({ order: tp3Order, bot: futBot, mode: 'PAPER', language: 'en' });
  assert.ok(tp3En.includes('TP3 FINAL TARGET HIT · UNI/USDT'));
  assert.ok(!tp3En.includes('Next TP2'));
});

test('Morning greeting formatter and schedule helpers trigger cleanly once per morning window', async () => {
  const {
    formatMorningGreetingTelegramMessage,
    getMorningScheduleState,
    shouldSendMorningGreetingNow,
    shouldSendPreSignalMorningGreeting,
  } = await import('./telegramService');

  const enMsg = formatMorningGreetingTelegramMessage('en');
  const taMsg = formatMorningGreetingTelegramMessage('ta');
  const siMsg = formatMorningGreetingTelegramMessage('si');
  assert.ok(enMsg.includes('Good morning AUVYQ trader'));
  assert.ok(taMsg.includes('Good morning AUVYQ trader'));
  assert.ok(siMsg.includes('Good morning AUVYQ trader'));
  assert.ok(!/[\u4e00-\u9fff]/.test(taMsg));

  // 06:15 UTC+5:30 -> inside morning window
  const morningUtcMs = Date.UTC(2026, 11, 10, 0, 45, 0);
  const state = getMorningScheduleState(morningUtcMs, 330);
  assert.equal(state.dateKey, '2026-12-10');
  assert.equal(state.hour, 6);
  assert.equal(state.isMorningWindow, true);
  assert.equal(state.isPreNoon, true);

  assert.equal(
    shouldSendMorningGreetingNow(
      { ...baseNotifications, morningGreetingEnabled: true, lastMorningGreetingDate: '' },
      state.dateKey,
      state.isMorningWindow
    ),
    true
  );
  // Already sent today -> false
  assert.equal(
    shouldSendMorningGreetingNow(
      { ...baseNotifications, morningGreetingEnabled: true, lastMorningGreetingDate: '2026-12-10' },
      state.dateKey,
      state.isMorningWindow
    ),
    false
  );
  // Toggle disabled -> false
  assert.equal(
    shouldSendMorningGreetingNow(
      { ...baseNotifications, morningGreetingEnabled: false, lastMorningGreetingDate: '' },
      state.dateKey,
      state.isMorningWindow
    ),
    false
  );
  // Nighttime -> false
  assert.equal(
    shouldSendMorningGreetingNow(
      { ...baseNotifications, morningGreetingEnabled: true, lastMorningGreetingDate: '' },
      state.dateKey,
      false
    ),
    false
  );

  // 04:15 UTC+5:30 -> outside 05:00 timer window, yet still pre-noon when first signal fires!
  const earlySignalUtcMs = Date.UTC(2026, 11, 9, 22, 45, 0);
  const earlyState = getMorningScheduleState(earlySignalUtcMs, 330);
  assert.equal(earlyState.dateKey, '2026-12-10');
  assert.equal(earlyState.hour, 4);
  assert.equal(earlyState.isMorningWindow, false);
  assert.equal(earlyState.isPreNoon, true);
  assert.equal(
    shouldSendPreSignalMorningGreeting(true, '', earlyState.dateKey, earlyState.isPreNoon),
    true
  );
  assert.equal(
    shouldSendPreSignalMorningGreeting(true, '2026-12-10', earlyState.dateKey, earlyState.isPreNoon),
    false
  );
  assert.equal(
    shouldSendPreSignalMorningGreeting(false, '', earlyState.dateKey, earlyState.isPreNoon),
    false
  );

  // 14:30 UTC+5:30 -> afternoon -> pre-signal morning barrier stays off
  const afternoonUtcMs = Date.UTC(2026, 11, 10, 9, 0, 0);
  const afternoonState = getMorningScheduleState(afternoonUtcMs, 330);
  assert.equal(afternoonState.isPreNoon, false);
  assert.equal(
    shouldSendPreSignalMorningGreeting(true, '', afternoonState.dateKey, afternoonState.isPreNoon),
    false
  );
});


