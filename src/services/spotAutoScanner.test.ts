import test from 'node:test';
import assert from 'node:assert/strict';
import {
  candidateToCryptoTicker,
  scoreLocalTickersForAutoSpot,
  selectAutoSpotDeploymentBatch,
} from './spotAutoScanner';
import { BotModel, CryptoTicker } from '../types/trading';

const SAMPLE_TICKERS: CryptoTicker[] = [
  {
    symbol: 'BTC/USDT',
    name: 'Bitcoin',
    price: 73500,
    change24h: 1.2,
    high24h: 74900,
    low24h: 72100,
    volume24h: 1_200_000_000,
    sparkline: [73000, 73200, 73400, 73500],
    baseAsset: 'BTC',
    quoteAsset: 'USDT',
  },
  {
    symbol: 'SUI/USDT',
    name: 'Sui',
    price: 3.12,
    change24h: -3.4,
    high24h: 3.40,
    low24h: 3.02,
    volume24h: 350_000_000,
    sparkline: [3.35, 3.28, 3.18, 3.12],
    baseAsset: 'SUI',
    quoteAsset: 'USDT',
  },
  {
    symbol: 'SOL/USDT',
    name: 'Solana',
    price: 185,
    change24h: 0.8,
    high24h: 192,
    low24h: 180,
    volume24h: 510_000_000,
    sparkline: [184, 186, 183, 185],
    baseAsset: 'SOL',
    quoteAsset: 'USDT',
  },
];

test('scoreLocalTickersForAutoSpot ranks liquid oscillating pairs and respects strategy preference', () => {
  const autoScored = scoreLocalTickersForAutoSpot(SAMPLE_TICKERS, 'AUTO');
  assert.equal(autoScored.length, 3);
  assert.ok(autoScored[0].score >= autoScored[1].score);
  assert.ok(autoScored.every((c) => c.lowerPrice < c.price && c.upperPrice > c.price));

  const forcedGrid = scoreLocalTickersForAutoSpot(SAMPLE_TICKERS, 'GRID');
  assert.ok(forcedGrid.every((c) => c.recommendedStrategy === 'GRID'));
});

test('selectAutoSpotDeploymentBatch avoids duplicate running pairs and caps by available balance', () => {
  const candidates = scoreLocalTickersForAutoSpot(SAMPLE_TICKERS, 'AUTO');
  const existingRunningBot: BotModel = {
    id: 'bot_existing_btc',
    name: 'Existing BTC',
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
    config: { investmentAmount: 500, gridCount: 8 },
    logs: [],
  };

  const batch = selectAutoSpotDeploymentBatch({
    candidates,
    existingBots: [existingRunningBot],
    mode: 'PAPER',
    availableUsdt: 1100,
    desiredCount: 3,
    capitalPerBot: 500,
    strategyPreference: 'AUTO',
  });

  // $1100 / $500 => max 2 affordable, and skips candidates[0] which already has a RUNNING bot
  assert.equal(batch.selected.length, 2);
  assert.ok(batch.selected.every((c) => c.symbol !== candidates[0].symbol));
  assert.equal(batch.botDrafts.length, 2);
  assert.ok(batch.botDrafts.every((d) => d.config?.leverage === undefined));
  assert.ok(batch.botDrafts.every((d) => d.config?.stopLossPercent === 2.0));
  assert.ok(batch.botDrafts.every((d) => d.config?.autoPauseOnTradeClose === true));
  assert.equal(batch.tickersToRegister.length, 2);

  const ticker = candidateToCryptoTicker(candidates[0]);
  assert.equal(ticker.sparkline.length, 7);
});

test('scoreLocalTickersForAutoSpot prioritizes healthy uptrends and builds rising sparklines', () => {
  const mixedTickers: CryptoTicker[] = [
    {
      symbol: 'FLAT/USDT',
      name: 'FlatCoin',
      price: 10.0,
      change24h: -0.4,
      high24h: 10.2,
      low24h: 9.8,
      volume24h: 80_000_000,
      sparkline: [10.0, 10.0, 10.0, 10.0],
      baseAsset: 'FLAT',
      quoteAsset: 'USDT',
    },
    {
      symbol: 'AVAX/USDT',
      name: 'Avalanche',
      price: 41.2,
      change24h: 5.4,
      high24h: 42.0,
      low24h: 37.5,
      volume24h: 420_000_000,
      sparkline: [38.5, 39.4, 40.3, 41.2],
      baseAsset: 'AVAX',
      quoteAsset: 'USDT',
    },
    {
      symbol: 'NEAR/USDT',
      name: 'NEAR Protocol',
      price: 6.18,
      change24h: 2.1,
      high24h: 6.3,
      low24h: 5.8,
      volume24h: 210_000_000,
      sparkline: [5.9, 6.0, 6.1, 6.18],
      baseAsset: 'NEAR',
      quoteAsset: 'USDT',
    },
  ];

  const ranked = scoreLocalTickersForAutoSpot(mixedTickers, 'AUTO');
  assert.equal(ranked[2].symbol, 'FLAT/USDT');
  assert.equal(ranked[2].isUptrend, false);
  assert.ok(ranked[0].isUptrend && ranked[1].isUptrend);

  const avax = ranked.find((c) => c.symbol === 'AVAX/USDT')!;
  assert.equal(avax.isUptrend, true);
  assert.equal(avax.recommendedStrategy, 'MACD_CROSS');

  const near = ranked.find((c) => c.symbol === 'NEAR/USDT')!;
  assert.equal(near.isUptrend, true);
  assert.equal(near.recommendedStrategy, 'REAL_SMART_CONFLUENCE');

  const avaxTicker = candidateToCryptoTicker(avax);
  assert.ok(avaxTicker.sparkline[avaxTicker.sparkline.length - 1] > avaxTicker.sparkline[0]);

  const batch = selectAutoSpotDeploymentBatch({
    candidates: ranked,
    existingBots: [],
    mode: 'PAPER',
    availableUsdt: 2000,
    desiredCount: 2,
    capitalPerBot: 500,
    strategyPreference: 'AUTO',
  });
  assert.equal(batch.botDrafts.length, 2);
  assert.ok(batch.botDrafts.every((d) => d.name?.includes('Uptrend Spot')));
  assert.ok(batch.botDrafts.every((d) => d.pair === 'AVAX/USDT' || d.pair === 'NEAR/USDT'));
});

test('scoreLocalTickersForAutoSpot rejects extreme volatility (>22%), crash (<-10%), and vertical FOMO pump (>+18%) coins', () => {
  const riskyTickers: CryptoTicker[] = [
    {
      symbol: 'MEMECRASH/USDT',
      name: 'MemeCrash',
      price: 0.42,
      change24h: -16.5,
      high24h: 0.56,
      low24h: 0.40,
      volume24h: 250_000_000,
      sparkline: [0.52, 0.48, 0.44, 0.42],
      baseAsset: 'MEMECRASH',
      quoteAsset: 'USDT',
    },
    {
      symbol: 'FOMOWILD/USDT',
      name: 'FomoWild',
      price: 2.8,
      change24h: 26.0,
      high24h: 2.95,
      low24h: 2.0,
      volume24h: 320_000_000,
      sparkline: [2.1, 2.3, 2.6, 2.8],
      baseAsset: 'FOMOWILD',
      quoteAsset: 'USDT',
    },
    {
      symbol: 'WHIPSAW/USDT',
      name: 'Whipsaw',
      price: 10.0,
      change24h: 2.5,
      high24h: 12.6,
      low24h: 9.0, // 40% intraday swing
      volume24h: 180_000_000,
      sparkline: [9.5, 11.5, 9.2, 10.0],
      baseAsset: 'WHIPSAW',
      quoteAsset: 'USDT',
    },
    {
      symbol: 'SAFE/USDT',
      name: 'SafeCoin',
      price: 10.4,
      change24h: 3.8,
      high24h: 10.7,
      low24h: 9.9, // ~8% healthy swing
      volume24h: 300_000_000,
      sparkline: [10.0, 10.1, 10.25, 10.4],
      baseAsset: 'SAFE',
      quoteAsset: 'USDT',
    },
  ];

  const ranked = scoreLocalTickersForAutoSpot(riskyTickers, 'AUTO');
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].symbol, 'SAFE/USDT');
});
