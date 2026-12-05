import test from 'node:test';
import assert from 'node:assert/strict';
import {
  simulateFuturesLiquidation,
  simulateGridRegime,
  calculatePositionSizing,
  EDUCATION_LESSONS,
  EDUCATION_QUIZ,
  EDUCATION_GLOSSARY,
} from './educationService.ts';

test('simulateFuturesLiquidation accurately flags 10x LONG liquidation on -12% crash while 2x LONG survives', () => {
  const highLev = simulateFuturesLiquidation({
    entryPrice: 100,
    marginUsdt: 300,
    leverage: 10,
    side: 'LONG',
    priceChangePercent: -12,
  });

  assert.equal(highLev.notionalUsdt, 3000);
  assert.equal(highLev.isLiquidated, true);
  assert.equal(highLev.riskStatus, 'LIQUIDATED');
  assert.equal(highLev.remainingMargin, 0);
  assert.equal(highLev.netPnl, -300);

  const lowLev = simulateFuturesLiquidation({
    entryPrice: 100,
    marginUsdt: 300,
    leverage: 2,
    side: 'LONG',
    priceChangePercent: -12,
  });

  assert.equal(lowLev.notionalUsdt, 600);
  assert.equal(lowLev.isLiquidated, false);
  assert.ok(lowLev.liquidationPrice < 55);
  assert.ok(lowLev.remainingMargin > 200);
});

test('simulateFuturesLiquidation handles SHORT direction profits when price drops and liquidation when price surges', () => {
  const shortWin = simulateFuturesLiquidation({
    entryPrice: 2000,
    marginUsdt: 500,
    leverage: 5,
    side: 'SHORT',
    priceChangePercent: -8,
  });

  assert.equal(shortWin.isLiquidated, false);
  assert.equal(shortWin.riskStatus, 'NOMINAL');
  assert.ok(shortWin.netPnl > 150);
  assert.ok(shortWin.liquidationPrice > 2350);

  const shortLiq = simulateFuturesLiquidation({
    entryPrice: 2000,
    marginUsdt: 500,
    leverage: 5,
    side: 'SHORT',
    priceChangePercent: 22,
  });

  assert.equal(shortLiq.isLiquidated, true);
  assert.equal(shortLiq.riskStatus, 'LIQUIDATED');
});

test('simulateGridRegime recommends regime-aligned strategies and executes buy/sell fills across sideways swings', () => {
  const sideways = simulateGridRegime({
    basePrice: 100,
    investmentUsdt: 1000,
    gridCount: 8,
    rangeWidthPercent: 12,
    regime: 'SIDEWAYS',
  });

  assert.equal(sideways.recommendedStrategy, 'GRID');
  assert.equal(sideways.points.length, 16);
  assert.equal(sideways.gridLevels.length, 8);
  assert.ok(sideways.buyFills >= 1);
  assert.ok(sideways.sellFills >= 1);
  assert.ok(sideways.realizedGridProfitUsdt > 0);

  const downtrend = simulateGridRegime({
    basePrice: 100,
    investmentUsdt: 1000,
    gridCount: 8,
    rangeWidthPercent: 12,
    regime: 'DOWNTREND',
  });

  assert.equal(downtrend.recommendedStrategy, 'DCA');
  assert.ok(downtrend.totalNetPnlUsdt < sideways.totalNetPnlUsdt);
});

test('calculatePositionSizing strictly computes position notional from risk dollar cap and stop distance', () => {
  const res = calculatePositionSizing({
    accountCapitalUsdt: 2000,
    riskPerTradePercent: 1,
    stopLossPercent: 4,
    leverage: 2,
    dailyLossLimitCount: 3,
  });

  assert.equal(res.maxRiskPerTradeUsdt, 20);
  assert.equal(res.recommendedNotionalUsdt, 500);
  assert.equal(res.requiredMarginUsdt, 250);
  assert.equal(res.maxDailyDrawdownUsdt, 60);
  assert.equal(res.safetyGrade, 'CONSERVATIVE');
});

test('all Education lessons, quiz questions, and glossary items provide complete trilingual EN/TA/SI coverage', () => {
  assert.ok(EDUCATION_LESSONS.length >= 6);
  for (const lesson of EDUCATION_LESSONS) {
    assert.ok(lesson.title.en && lesson.title.ta && lesson.title.si);
    assert.ok(lesson.summary.en && lesson.summary.ta && lesson.summary.si);
    assert.ok(lesson.keyTakeaways.en.length >= 3);
    assert.ok(lesson.keyTakeaways.ta.length >= 3);
    assert.ok(lesson.keyTakeaways.si.length >= 3);
  }

  assert.ok(EDUCATION_QUIZ.length >= 8);
  for (const q of EDUCATION_QUIZ) {
    assert.ok(q.question.en && q.question.ta && q.question.si);
    assert.equal(q.options.en.length, 4);
    assert.equal(q.options.ta.length, 4);
    assert.equal(q.options.si.length, 4);
    assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
  }

  assert.ok(EDUCATION_GLOSSARY.length >= 8);
  for (const entry of EDUCATION_GLOSSARY) {
    assert.ok(entry.term.length > 0);
    assert.ok(entry.definition.en && entry.definition.ta && entry.definition.si);
  }
});
