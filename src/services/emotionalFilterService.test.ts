import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessMarketPanicState,
  buildPanicGuardedBotForTick,
  isPanicPausedBot,
  shouldAutoResumePanicPausedBot,
} from './emotionalFilterService';
import { BotModel, CryptoNewsItem, CryptoTicker } from '../types/trading';

function makeTicker(symbol: string, change24h: number, price = 100): CryptoTicker {
  const spread = Math.max(0.02, Math.abs(change24h) / 100 + 0.015);
  return {
    symbol,
    name: symbol.split('/')[0],
    price,
    change24h,
    high24h: price * (1 + spread),
    low24h: price * (1 - spread),
    volume24h: 150_000_000,
    sparkline: [price * 1.04, price * 1.03, price * 1.02, price * 1.01, price],
    baseAsset: symbol.split('/')[0],
    quoteAsset: 'USDT',
    source: 'BINANCE_LIVE',
  };
}

function makeNews(sentiment: CryptoNewsItem['sentiment'], impact: CryptoNewsItem['impact'] = 'HIGH'): CryptoNewsItem {
  return {
    id: `news_${Math.random()}`,
    title: 'Market update',
    summary: 'Crypto flow report',
    source: 'TestDesk',
    timestamp: 'Just now',
    publishedAt: Date.now(),
    sentiment,
    impact,
    category: 'MACRO',
    relatedSymbols: ['BTC/USDT'],
  };
}

test('assessMarketPanicState classifies healthy market as CALM without blocking entries', () => {
  const tickers = [
    makeTicker('BTC/USDT', 2.4, 92000),
    makeTicker('ETH/USDT', 3.1, 3200),
    makeTicker('SOL/USDT', 4.8, 180),
    makeTicker('BNB/USDT', 1.2, 620),
  ];
  const news = [makeNews('BULLISH'), makeNews('BULLISH'), makeNews('NEUTRAL')];

  const assessment = assessMarketPanicState({
    tickers,
    news,
    currentDayLosses: 0,
    maxLossesPerDay: 3,
    config: { enabled: true, sensitivity: 'BALANCED' },
    language: 'en',
  });

  assert.equal(assessment.level, 'CALM');
  assert.ok(assessment.panicScore < 38);
  assert.equal(assessment.isProtectionActive, false);
  assert.equal(assessment.shouldBlockNewEntries, false);
  assert.equal(assessment.shouldTightenStopLoss, false);
});

test('assessMarketPanicState triggers PANIC or EXTREME_PANIC during broad crash + bearish news and enables protections', () => {
  const tickers = [
    makeTicker('BTC/USDT', -7.2, 84000),
    makeTicker('ETH/USDT', -8.5, 2850),
    makeTicker('SOL/USDT', -11.4, 140),
    makeTicker('BNB/USDT', -5.6, 570),
    makeTicker('XRP/USDT', -6.9, 1.9),
  ];
  const news = [
    makeNews('BEARISH', 'HIGH'),
    makeNews('BEARISH', 'HIGH'),
    makeNews('BEARISH', 'MEDIUM'),
  ];

  const assessment = assessMarketPanicState({
    tickers,
    news,
    currentDayLosses: 2,
    maxLossesPerDay: 3,
    config: {
      enabled: true,
      sensitivity: 'BALANCED',
      blockNewEntriesInPanic: true,
      autoTightenStopLossInPanic: true,
      pauseFuturesInExtremePanic: true,
    },
    language: 'ta',
  });

  assert.ok(assessment.level === 'PANIC' || assessment.level === 'EXTREME_PANIC');
  assert.ok(assessment.panicScore >= 60);
  assert.equal(assessment.isProtectionActive, true);
  assert.equal(assessment.shouldBlockNewEntries, true);
  assert.equal(assessment.shouldTightenStopLoss, true);
  assert.equal(assessment.recommendedSpotMaxSlPct !== null, true);
  assert.match(assessment.headline, /PANIC/);
});

test('assessMarketPanicState respects STRICT vs CONSERVATIVE sensitivity thresholds and manual override', () => {
  const moderateSelloff = [
    makeTicker('BTC/USDT', -4.2, 88000),
    makeTicker('ETH/USDT', -4.1, 3050),
    makeTicker('SOL/USDT', -1.5, 165),
    makeTicker('ADA/USDT', 0.4, 0.72),
  ];
  const mixedNews = [makeNews('BEARISH', 'HIGH'), makeNews('NEUTRAL', 'MEDIUM')];

  const strictRes = assessMarketPanicState({
    tickers: moderateSelloff,
    news: mixedNews,
    currentDayLosses: 0,
    maxLossesPerDay: 3,
    config: { enabled: true, sensitivity: 'STRICT' },
  });
  const conservativeRes = assessMarketPanicState({
    tickers: moderateSelloff,
    news: mixedNews,
    currentDayLosses: 0,
    maxLossesPerDay: 3,
    config: { enabled: true, sensitivity: 'CONSERVATIVE' },
  });

  assert.ok(strictRes.panicScore >= 50 && strictRes.panicScore < 70);
  assert.equal(strictRes.isProtectionActive, true);
  assert.equal(conservativeRes.isProtectionActive, false);

  const nowMs = 1_700_000_000_000;
  const overridden = assessMarketPanicState({
    tickers: moderateSelloff,
    news: mixedNews,
    currentDayLosses: 2,
    maxLossesPerDay: 3,
    config: {
      enabled: true,
      sensitivity: 'STRICT',
      manualPanicOverrideUntil: nowMs + 10 * 60_000,
    },
    nowMs,
  });
  assert.equal(overridden.isManualOverrideActive, true);
  assert.equal(overridden.isProtectionActive, false);
  assert.equal(overridden.shouldBlockNewEntries, false);
});

test('buildPanicGuardedBotForTick tightens Spot and Futures Stop-Loss only ephemerally when panic tightening is active', () => {
  const baseSpotBot: BotModel = {
    id: 'b_spot',
    name: 'Spot Runner',
    pair: 'SOL/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    mode: 'PAPER',
    status: 'RUNNING',
    createdTime: new Date().toISOString(),
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    config: { investmentAmount: 400, stopLossPercent: 3.5, takeProfitPercent: 2.5 },
    logs: [],
  };

  const panicAssessment = assessMarketPanicState({
    tickers: [
      makeTicker('BTC/USDT', -7.5, 83000),
      makeTicker('SOL/USDT', -9.2, 138),
    ],
    news: [makeNews('BEARISH', 'HIGH')],
    currentDayLosses: 2,
    maxLossesPerDay: 3,
    config: { enabled: true, sensitivity: 'BALANCED', autoTightenStopLossInPanic: true },
  });

  const { tickBot, originalStopLoss } = buildPanicGuardedBotForTick(baseSpotBot, panicAssessment);
  assert.equal(originalStopLoss, 3.5);
  assert.ok((tickBot.config.stopLossPercent ?? 99) <= 1.5);
  assert.equal(baseSpotBot.config.stopLossPercent, 3.5);
});

test('assessMarketPanicState keeps strong green bull rally CALM despite wide intraday range', () => {
  const bullTickers = [
    makeTicker('BTC/USDT', 10.4, 98500),
    makeTicker('ETH/USDT', 8.2, 3650),
    makeTicker('SOL/USDT', 14.5, 220),
    makeTicker('BNB/USDT', 6.1, 690),
  ];
  const assessment = assessMarketPanicState({
    tickers: bullTickers,
    news: [makeNews('BULLISH', 'HIGH'), makeNews('NEUTRAL', 'MEDIUM')],
    currentDayLosses: 0,
    maxLossesPerDay: 3,
    config: { enabled: true, sensitivity: 'BALANCED' },
  });

  assert.equal(assessment.level, 'CALM');
  assert.equal(assessment.isProtectionActive, false);
  assert.equal(assessment.shouldBlockNewEntries, false);
  const volDriver = assessment.drivers.find((d) => d.id === 'VOLATILITY_SPIKE');
  assert.ok(volDriver && volDriver.points <= 5, `Green rally volatility points should stay <=5, got ${volDriver?.points}`);
});

test('shouldAutoResumePanicPausedBot only resumes CIRCUIT_BREAKER panic-paused bots in CALM and preserves manual or SL pauses', () => {
  const calmAssessment = assessMarketPanicState({
    tickers: [makeTicker('BTC/USDT', 2.5, 92000), makeTicker('ETH/USDT', 3.0, 3200)],
    news: [],
    currentDayLosses: 0,
    maxLossesPerDay: 3,
    config: { enabled: true, sensitivity: 'BALANCED' },
  });
  const panicAssessment = assessMarketPanicState({
    tickers: [makeTicker('BTC/USDT', -8.0, 82000), makeTicker('ETH/USDT', -9.5, 2700)],
    news: [makeNews('BEARISH', 'HIGH'), makeNews('BEARISH', 'HIGH')],
    currentDayLosses: 2,
    maxLossesPerDay: 3,
    config: { enabled: true, sensitivity: 'BALANCED', pauseFuturesInExtremePanic: true },
  });

  const makeBot = (overrides: Partial<BotModel>): BotModel => ({
    id: 'fut_b',
    name: 'Auto ETH 2x',
    pair: 'ETH/USDT',
    strategy: 'FUTURES_GRID',
    mode: 'PAPER',
    status: 'PAUSED',
    createdTime: new Date().toISOString(),
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    config: { investmentAmount: 400, leverage: 2, stopLossPercent: 4 },
    logs: [],
    ...overrides,
  });

  const panicPausedBot = makeBot({
    pausedBy: 'CIRCUIT_BREAKER',
    pauseReason: 'Emotional Filter: EXTREME PANIC (78/100)',
  });
  const manualPausedBot = makeBot({
    pausedBy: 'USER',
    pauseReason: 'Manually paused by trader',
  });
  const slPausedBot = makeBot({
    pausedBy: 'CIRCUIT_BREAKER',
    pauseReason: 'Auto-paused after Loss close ($-12.50)',
  });

  assert.equal(isPanicPausedBot(panicPausedBot), true);
  assert.equal(isPanicPausedBot(manualPausedBot), false);
  assert.equal(isPanicPausedBot(slPausedBot), false);

  assert.equal(shouldAutoResumePanicPausedBot(panicPausedBot, calmAssessment, false), true);
  assert.equal(shouldAutoResumePanicPausedBot(panicPausedBot, calmAssessment, true), false);
  assert.equal(shouldAutoResumePanicPausedBot(panicPausedBot, panicAssessment, false), false);
  assert.equal(shouldAutoResumePanicPausedBot(manualPausedBot, calmAssessment, false), false);
  assert.equal(shouldAutoResumePanicPausedBot(slPausedBot, calmAssessment, false), false);
});

