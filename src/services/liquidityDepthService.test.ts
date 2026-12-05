import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOP_OF_BOOK_THRESHOLD_PCT,
  buildD3DepthChartModel,
  computeBotPositionNotional,
  evaluateBotLiquidityImpact,
} from './liquidityDepthService';
import { BotModel, OrderBookSnapshot } from '../types/trading';

function makeOrderBook(overrides: Partial<OrderBookSnapshot> = {}): OrderBookSnapshot {
  return {
    symbol: 'BTCUSDT',
    bids: [
      { price: 50000, quantity: 0.2, totalUsdt: 10000 }, // L1 bid = $10,000 -> 10% limit = $1,000
      { price: 49990, quantity: 0.4, totalUsdt: 19996 },
      { price: 49980, quantity: 0.8, totalUsdt: 39984 },
    ],
    asks: [
      { price: 50010, quantity: 0.2, totalUsdt: 10002 }, // L1 ask = $10,002 -> 10% limit = $1,000.20
      { price: 50020, quantity: 0.5, totalUsdt: 25010 },
      { price: 50030, quantity: 1.0, totalUsdt: 50030 },
    ],
    bestBid: 50000,
    bestAsk: 50010,
    spread: 10,
    midPrice: 50005,
    spreadPct: 0.02,
    bidLiquidityUsdt: 69980,
    askLiquidityUsdt: 85042,
    imbalancePct: -9.7,
    source: 'BINANCE_LIVE',
    timestamp: Date.now(),
    ...overrides,
  };
}

function makeBot(overrides: Partial<BotModel> = {}): BotModel {
  return {
    id: 'bot_1',
    name: 'BTC Alpha Spot',
    pair: 'BTC/USDT',
    strategy: 'GRID',
    status: 'RUNNING',
    mode: 'PAPER',
    createdTime: '2026-11-27T00:00:00Z',
    totalPnL: 0,
    pnlPercent: 0,
    winCount: 0,
    lossCount: 0,
    tradesExecuted: 0,
    activeOrdersCount: 0,
    config: {
      investmentAmount: 500,
      takeProfitPercent: 2.5,
      stopLossPercent: 1.2,
    },
    logs: [],
    ...overrides,
  };
}

test('does not trigger warning when bot position size is <= 10% of top-of-book depth', () => {
  const book = makeOrderBook();
  const bot = makeBot({
    config: { investmentAmount: 800 },
    openPosition: {
      id: 'pos_1',
      botId: 'bot_1',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 0.016,
      entryPrice: 50000,
      entryTotal: 800,
      entryFee: 0.8,
      openedAt: '2026-11-27T00:00:00Z',
      entryOrderId: 'ord_1',
      mode: 'PAPER',
    },
  });

  const impact = evaluateBotLiquidityImpact({ bot, orderBook: book, livePrice: 50000 });
  assert.equal(impact.relevantTopDepthUsdt, 10000);
  assert.equal(impact.topOfBookRatioPct, 8);
  assert.equal(impact.exceedsThreshold, false);
  assert.equal(impact.severity, 'NOMINAL');
  assert.equal(impact.levelsSwept, 1);
  assert.equal(impact.estimatedSlippagePct, 0);
});

test('triggers WARNING when open position size exceeds 10% of top-of-book depth', () => {
  const book = makeOrderBook();
  const bot = makeBot({
    openPosition: {
      id: 'pos_2',
      botId: 'bot_1',
      symbol: 'BTC/USDT',
      baseAsset: 'BTC',
      quoteAsset: 'USDT',
      quantity: 0.05,
      entryPrice: 50000,
      entryTotal: 2500,
      entryFee: 2.5,
      openedAt: '2026-11-27T00:00:00Z',
      entryOrderId: 'ord_2',
      mode: 'PAPER',
    },
  });

  const impact = evaluateBotLiquidityImpact({ bot, orderBook: book, livePrice: 50000 });
  assert.equal(TOP_OF_BOOK_THRESHOLD_PCT, 10);
  assert.equal(impact.positionNotionalUsdt, 2500);
  assert.equal(impact.topOfBookRatioPct, 25);
  assert.equal(impact.exceedsThreshold, true);
  assert.equal(impact.severity, 'WARNING');
  assert.equal(impact.levelsSwept, 1);
});

test('triggers CRITICAL and estimates multi-level sweep slippage for leveraged futures bot exceeding 50% of L1', () => {
  const book = makeOrderBook();
  const futuresBot = makeBot({
    id: 'bot_fut_1',
    name: 'BTC 5x Futures',
    strategy: 'FUTURES_GRID',
    config: {
      investmentAmount: 3000,
      leverage: 5,
    },
    futuresPosition: {
      id: 'fpos_1',
      botId: 'bot_fut_1',
      symbol: 'BTC/USDT',
      side: 'SHORT',
      leverage: 5,
      marginType: 'ISOLATED',
      marginUsed: 3000,
      quantity: 0.3,
      entryPrice: 50010,
      entryTotal: 15003,
      entryFee: 6,
      liquidationPrice: 58000,
      takeProfitPrice: 48000,
      stopLossPrice: 51500,
      bestPrice: 50010,
      openedAt: '2026-11-27T00:00:00Z',
    },
  });

  const pos = computeBotPositionNotional(futuresBot, 50010);
  assert.equal(pos.notionalUsdt, 15003);
  assert.equal(pos.side, 'SHORT');

  const impact = evaluateBotLiquidityImpact({ bot: futuresBot, orderBook: book, livePrice: 50010 });
  assert.equal(impact.relevantBookSide, 'ASKS');
  assert.equal(impact.exceedsThreshold, true);
  assert.equal(impact.severity, 'CRITICAL');
  assert.ok(impact.topOfBookRatioPct > 100);
  assert.equal(impact.levelsSwept, 2);
  assert.ok(impact.estimatedSlippagePct > 0);
});

test('buildD3DepthChartModel builds ascending cumulative bids and asks around mid-price', () => {
  const book = makeOrderBook();
  const model = buildD3DepthChartModel(book);
  assert.equal(model.bids.length, 3);
  assert.equal(model.asks.length, 3);
  assert.ok(model.bids[0].price < model.bids[2].price);
  assert.ok(model.asks[0].price < model.asks[2].price);
  assert.equal(model.bids[2].cumulativeUsdt, 10000);
  assert.equal(model.bids[0].cumulativeUsdt, 69980);
  assert.equal(model.asks[0].cumulativeUsdt, 10002);
  assert.equal(model.asks[2].cumulativeUsdt, 85042);
});
