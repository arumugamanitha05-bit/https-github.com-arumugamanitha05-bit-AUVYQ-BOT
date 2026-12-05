import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FUTURES_ALGO_CATEGORIES,
  FUTURES_PROFIT_ALGORITHMS,
  buildFuturesBotDraftFromAlgorithm,
  recommendFuturesAlgorithmsForCondition,
} from './futuresProfitAlgorithms';

test('FUTURES_PROFIT_ALGORITHMS contains exactly 100 unique algorithms across 10 categories', () => {
  assert.equal(FUTURES_PROFIT_ALGORITHMS.length, 100);
  const ids = new Set(FUTURES_PROFIT_ALGORITHMS.map((a) => a.id));
  assert.equal(ids.size, 100);
  assert.equal(FUTURES_PROFIT_ALGORITHMS[0].id, 'FPA-001');
  assert.equal(FUTURES_PROFIT_ALGORITHMS[99].id, 'FPA-100');

  for (const cat of FUTURES_ALGO_CATEGORIES) {
    const count = FUTURES_PROFIT_ALGORITHMS.filter((a) => a.category === cat.id).length;
    assert.equal(count, 10, `Expected 10 algorithms in ${cat.id}, found ${count}`);
  }
});

test('Every Futures Profit Algorithm enforces isolated margin, safe leverage, and >= 1.8:1 R:R', () => {
  for (const algo of FUTURES_PROFIT_ALGORITHMS) {
    assert.equal(algo.marginType, 'ISOLATED');
    assert.ok(algo.recommendedLeverage >= 1 && algo.recommendedLeverage <= 10);
    assert.ok(algo.tp1Percent > 0 && algo.tp1Percent < algo.tp2Percent);
    assert.ok(algo.tp2Percent < algo.tp3Percent);
    assert.equal(algo.takeProfitPercent, algo.tp3Percent);
    assert.ok(
      algo.takeProfitPercent >= algo.stopLossPercent * 1.8,
      `${algo.id} has insufficient R:R (${algo.takeProfitPercent} vs SL ${algo.stopLossPercent})`
    );
    assert.ok(algo.logicSummary.en.length > 10);
    assert.ok(algo.logicSummary.ta.length > 10);
  }
});

test('buildFuturesBotDraftFromAlgorithm creates a valid FUTURES_GRID AiBotDraft', () => {
  const algo = FUTURES_PROFIT_ALGORITHMS[20]; // FPA-021 Bollinger Squeeze Breakout
  const draft = buildFuturesBotDraftFromAlgorithm({
    algorithm: algo,
    symbol: 'BTC/USDT',
    currentPrice: 70000,
    capitalUsdt: 400,
  });

  assert.equal(draft.strategy, 'FUTURES_GRID');
  assert.equal(draft.symbol, 'BTC/USDT');
  assert.equal(draft.marginType, 'ISOLATED');
  assert.equal(draft.leverage, algo.recommendedLeverage);
  assert.equal(draft.investmentAmount, 400);
  assert.equal(draft.multiTpEnabled, true);
  assert.equal(draft.moveSlOnTp1, true);
  assert.ok((draft.lowerPrice || 0) < 70000 && (draft.upperPrice || 0) > 70000);
  assert.ok(draft.rationale?.includes(algo.id));
});

test('recommendFuturesAlgorithmsForCondition filters and ranks algorithms accurately', () => {
  const shortScalps = recommendFuturesAlgorithmsForCondition({
    categoryFilter: 'SCALPING_MICRO',
    sideFilter: 'SHORT',
  });
  assert.ok(shortScalps.length >= 1);
  assert.ok(shortScalps.every((a) => a.category === 'SCALPING_MICRO' && a.sideBias === 'SHORT'));

  const squeezeMatches = recommendFuturesAlgorithmsForCondition({
    query: 'bollinger squeeze',
  });
  assert.ok(squeezeMatches.some((a) => a.id === 'FPA-021'));
});
