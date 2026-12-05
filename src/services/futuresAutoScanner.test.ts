import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canLaunchAutoFuturesPilot,
  futuresCandidateToCryptoTicker,
  scoreLocalTickersForAutoFutures,
  selectAutoFuturesDeploymentBatch,
} from './futuresAutoScanner';
import { BotModel, CryptoTicker } from '../types/trading';

const FUTURES_SAMPLE_TICKERS: CryptoTicker[] = [
  {
    symbol: '1000PEPE/USDT',
    name: '1000PEPE Perp',
    price: 0.0114,
    change24h: 6.2,
    high24h: 0.0118,
    low24h: 0.0104,
    volume24h: 490_000_000,
    sparkline: [0.0108, 0.0110, 0.0112, 0.0114],
    baseAsset: '1000PEPE',
    quoteAsset: 'USDT',
  },
  {
    symbol: 'ETH/USDT',
    name: 'Ethereum',
    price: 2920,
    change24h: 2.1,
    high24h: 2980,
    low24h: 2820,
    volume24h: 920_000_000,
    sparkline: [2860, 2885, 2905, 2920],
    baseAsset: 'ETH',
    quoteAsset: 'USDT',
  },
  {
    symbol: 'DOGE/USDT',
    name: 'Dogecoin',
    price: 0.195,
    change24h: -0.9,
    high24h: 0.201,
    low24h: 0.192,
    volume24h: 120_000_000,
    sparkline: [0.198, 0.197, 0.196, 0.195],
    baseAsset: 'DOGE',
    quoteAsset: 'USDT',
  },
];

test('scoreLocalTickersForAutoFutures prioritizes real perpetual uptrend momentum and builds contract symbols', () => {
  const ranked = scoreLocalTickersForAutoFutures(FUTURES_SAMPLE_TICKERS, 'AUTO', 5);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[2].symbol, 'DOGE/USDT');
  assert.ok(ranked[0].isUptrend && ranked[1].isUptrend);
  assert.equal(ranked.find((c) => c.symbol === '1000PEPE/USDT')?.contractSymbol, '1000PEPEUSDT');

  const ticker = futuresCandidateToCryptoTicker(ranked[0]);
  assert.equal(ticker.sparkline.length, 7);
  assert.ok(ticker.sparkline[6] > ticker.sparkline[0]);
});

test('selectAutoFuturesDeploymentBatch avoids duplicate RUNNING Futures pairs and enforces leverage & ISOLATED margin', () => {
  const candidates = scoreLocalTickersForAutoFutures(FUTURES_SAMPLE_TICKERS, 'AUTO', 5);
  const existingSpotBot: BotModel = {
    id: 'bot_spot_eth',
    name: 'Spot ETH',
    pair: candidates[0].symbol,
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
    config: { investmentAmount: 500, gridCount: 6 },
    logs: [],
  };

  // Running SPOT bot on same pair should NOT block FUTURES bot on that perp contract
  const batch = selectAutoFuturesDeploymentBatch({
    candidates,
    existingBots: [existingSpotBot],
    mode: 'PAPER',
    availableUsdt: 1000,
    desiredCount: 2,
    capitalPerBot: 300,
    leverage: 8,
    marginType: 'ISOLATED',
    sidePreference: 'LONG',
  });

  assert.equal(batch.botDrafts.length, 2);
  assert.ok(batch.botDrafts.every((d) => d.strategy === 'FUTURES_GRID'));
  assert.ok(batch.botDrafts.every((d) => d.config?.leverage === 8));
  assert.ok(batch.botDrafts.every((d) => d.config?.marginType === 'ISOLATED'));
  assert.ok(batch.botDrafts.every((d) => d.config?.futuresSide === 'LONG'));
  assert.ok(batch.botDrafts.every((d) => d.name?.includes('8x Futures')));
});

test('Step 2 Req 11: Futures pilot cannot launch in Spot-only mode', () => {
  const gate = canLaunchAutoFuturesPilot({
    spotOnlyMode: true,
    autoFuturesPilot: {
      enabled: true,
      maxConcurrentBots: 2,
      capitalPerBot: 300,
      leverage: 5,
      marginType: 'ISOLATED',
      sidePreference: 'AUTO',
    },
  });
  assert.equal(gate.allowed, false);
  assert.ok(gate.reason?.includes('Crypto Spot Paper Trading only'));

  const candidates = scoreLocalTickersForAutoFutures(FUTURES_SAMPLE_TICKERS, 'AUTO', 5);
  const blockedBatch = selectAutoFuturesDeploymentBatch({
    candidates,
    existingBots: [],
    mode: 'PAPER',
    availableUsdt: 1000,
    desiredCount: 2,
    capitalPerBot: 300,
    leverage: 5,
    marginType: 'ISOLATED',
    sidePreference: 'LONG',
    enforceSpotOnlyScope: true,
  });
  assert.equal(blockedBatch.selected.length, 0);
  assert.equal(blockedBatch.botDrafts.length, 0);
  assert.ok(blockedBatch.skippedReason?.includes('Spot-only scope'));
});

test('DEMO and LIVE Auto-Futures pilot allows batch deployment when allowRealExchangeModes is true', () => {
  const demoGate = canLaunchAutoFuturesPilot({
    spotOnlyMode: false,
    mode: 'DEMO',
    allowRealExchangeModes: true,
    autoFuturesPilot: {
      enabled: true,
      maxConcurrentBots: 2,
      capitalPerBot: 300,
      leverage: 3,
      marginType: 'ISOLATED',
      sidePreference: 'AUTO',
    },
  });
  assert.equal(demoGate.allowed, true);

  const liveGate = canLaunchAutoFuturesPilot({
    spotOnlyMode: false,
    mode: 'LIVE',
    allowRealExchangeModes: true,
    autoFuturesPilot: {
      enabled: true,
      maxConcurrentBots: 2,
      capitalPerBot: 300,
      leverage: 3,
      marginType: 'ISOLATED',
      sidePreference: 'LONG',
    },
  });
  assert.equal(liveGate.allowed, true);

  const candidates = scoreLocalTickersForAutoFutures(FUTURES_SAMPLE_TICKERS, 'AUTO', 5);
  const liveBatch = selectAutoFuturesDeploymentBatch({
    candidates,
    existingBots: [],
    mode: 'LIVE',
    availableUsdt: 1000,
    desiredCount: 2,
    capitalPerBot: 300,
    leverage: 3,
    marginType: 'ISOLATED',
    sidePreference: 'LONG',
    enforceSpotOnlyScope: false,
  });

  assert.equal(liveBatch.botDrafts.length, 2);
  assert.ok(liveBatch.botDrafts.every((d) => d.mode === 'LIVE'));
});

test('Auto-Futures candidates and deployment drafts enforce Profit Pro 2.5:1 positive Risk:Reward (TP >= 10%, SL <= 4.0%)', () => {
  const ranked = scoreLocalTickersForAutoFutures(FUTURES_SAMPLE_TICKERS, 'AUTO', 5);
  assert.ok(
    ranked.every(
      (c) =>
        c.takeProfitPercent >= 10.0 &&
        c.stopLossPercent >= 3.5 &&
        c.stopLossPercent <= 4.0 &&
        (c.tp1Percent ?? 0) >= 3.0 &&
        (c.tp2Percent ?? 0) >= 6.0 &&
        c.takeProfitPercent >= c.stopLossPercent * 2.5
    ),
    'Local futures candidates must enforce Profit Pro 2.5:1 Risk:Reward'
  );

  // Even if an upstream scanner payload supplies inverted TP 1.5% / SL 6.0%, batch selector repairs it to Profit Pro 2.5:1
  const invertedCandidates = ranked.map((c) => ({
    ...c,
    takeProfitPercent: 1.5,
    stopLossPercent: 6.0,
  }));
  const batch = selectAutoFuturesDeploymentBatch({
    candidates: invertedCandidates,
    existingBots: [],
    mode: 'PAPER',
    availableUsdt: 1000,
    desiredCount: 2,
    capitalPerBot: 300,
    leverage: 5,
    marginType: 'ISOLATED',
    sidePreference: 'LONG',
    enforceSpotOnlyScope: false,
  });

  assert.equal(batch.botDrafts.length, 2);
  assert.ok(
    batch.botDrafts.every(
      (d) =>
        (d.config?.takeProfitPercent ?? 0) >= 10.0 &&
        (d.config?.stopLossPercent ?? 99) >= 3.5 &&
        (d.config?.stopLossPercent ?? 99) <= 4.0 &&
        (d.config?.tp1Percent ?? 0) >= 3.0 &&
        (d.config?.tp2Percent ?? 0) >= 6.0
    ),
    'Deployment drafts must clamp SL 3.5%-4.0% and enforce Profit Pro TP3 >= 10.0%'
  );
  assert.ok(
    batch.botDrafts.every((d) => (d.config?.takeProfitPercent ?? 0) >= (d.config?.stopLossPercent ?? 0) * 2.5),
    'Deployment drafts must guarantee >= 2.5:1 Risk:Reward'
  );
});

test('Futures auto-scanner rejects extreme volatility (>18%), panic dumps (<-12%), vertical pumps (>+15%), and extreme funding', () => {
  const volatilePerps: CryptoTicker[] = [
    {
      symbol: 'CRASHPERP/USDT',
      name: 'Crash Perp',
      price: 1.2,
      change24h: -15.2,
      high24h: 1.5,
      low24h: 1.15,
      volume24h: 400_000_000,
      sparkline: [1.45, 1.35, 1.25, 1.2],
      baseAsset: 'CRASHPERP',
      quoteAsset: 'USDT',
    },
    {
      symbol: 'SQUEEZE/USDT',
      name: 'Squeeze Perp',
      price: 5.5,
      change24h: 19.5,
      high24h: 5.8,
      low24h: 4.4,
      volume24h: 500_000_000,
      sparkline: [4.5, 4.9, 5.2, 5.5],
      baseAsset: 'SQUEEZE',
      quoteAsset: 'USDT',
    },
    {
      symbol: 'BTC/USDT',
      name: 'Bitcoin Perp',
      price: 92400,
      change24h: 2.6,
      high24h: 93800,
      low24h: 89900,
      volume24h: 4_500_000_000,
      sparkline: [90500, 91200, 91900, 92400],
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
    },
  ];

  const ranked = scoreLocalTickersForAutoFutures(volatilePerps, 'AUTO', 3);
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].symbol, 'BTC/USDT');
});

test('Auto-Futures defaults to 3x (never forces 5x) and preserves explicit 1x-10x leverage', () => {
  const defaultRanked = scoreLocalTickersForAutoFutures(FUTURES_SAMPLE_TICKERS, 'AUTO');
  assert.ok(defaultRanked.every((c) => c.recommendedLeverage === 3));

  const batch1x = selectAutoFuturesDeploymentBatch({
    candidates: defaultRanked,
    existingBots: [],
    mode: 'PAPER',
    availableUsdt: 1000,
    desiredCount: 1,
    capitalPerBot: 300,
    leverage: 1,
    marginType: 'ISOLATED',
  });
  assert.equal(batch1x.botDrafts[0]?.config?.leverage, 1);
  assert.ok(batch1x.botDrafts[0]?.name?.includes('1x Futures'));
});

