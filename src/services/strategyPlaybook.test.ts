import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePreLaunchBacktest,
  getStrategyPlaybookEntry,
  listStrategyPlaybookEntries,
} from './strategyPlaybook';
import { BacktestResult, StrategyType } from '../types/trading';

const ALL_STRATEGIES: StrategyType[] = [
  'GRID',
  'DCA',
  'RSI_MOMENTUM',
  'MACD_CROSS',
  'AI_ADAPTIVE',
  'REAL_SMART_CONFLUENCE',
  'FUTURES_GRID',
  'SCALP',
];

function makeBacktestResult(overrides: Partial<BacktestResult> = {}): BacktestResult {
  return {
    pair: 'BTC/USDT',
    strategy: 'REAL_SMART_CONFLUENCE',
    timeframe: '7D',
    interval: '15m',
    dataSource: 'BINANCE_LIVE',
    candleCount: 160,
    initialBalance: 1000,
    finalBalance: 1045,
    netProfit: 45,
    roiPercent: 4.5,
    buyAndHoldRoiPercent: 1.8,
    alphaPercent: 2.7,
    winRate: 66.7,
    winCount: 4,
    lossCount: 2,
    sharpeRatio: 1.9,
    sortinoRatio: 2.4,
    profitFactor: 2.1,
    maxDrawdown: 3.4,
    maxDrawdownUsd: 35,
    totalTrades: 6,
    totalFeesPaid: 1.8,
    avgTradePnl: 7.5,
    bestTradePnl: 18,
    worstTradePnl: -6,
    avgHoldBars: 5,
    equityCurve: [],
    trades: [],
    ...overrides,
  };
}

test('listStrategyPlaybookEntries returns complete bilingual guides for all 8 strategies', () => {
  const enList = listStrategyPlaybookEntries('en');
  const taList = listStrategyPlaybookEntries('ta');
  const siList = listStrategyPlaybookEntries('si');

  assert.equal(enList.length, ALL_STRATEGIES.length);
  assert.equal(taList.length, ALL_STRATEGIES.length);
  assert.equal(siList.length, ALL_STRATEGIES.length);

  for (const st of ALL_STRATEGIES) {
    const en = getStrategyPlaybookEntry(st, 'en');
    const ta = getStrategyPlaybookEntry(st, 'ta');
    assert.ok(en.bestRegime.length > 10);
    assert.ok(en.avoidWhen.length > 10);
    assert.ok(ta.bestRegime.length > 5);
    assert.ok(ta.avoidWhen.length > 5);
    assert.notEqual(en.bestRegime, ta.bestRegime);
    assert.ok(en.recommended.takeProfitPercent >= 0.8);
    if (st === 'FUTURES_GRID') {
      assert.ok(en.recommended.stopLossPercent >= 1.5, 'Futures must keep mandatory >= 1.5% SL');
      assert.ok((en.recommended.leverage || 0) >= 2 && (en.recommended.leverage || 0) <= 10);
    }
  }
});

test('evaluatePreLaunchBacktest accurately classifies STRONG_FIT, LOW_SAMPLE, MODERATE_FIT, and HIGH_RISK', () => {
  const strong = evaluatePreLaunchBacktest(makeBacktestResult(), 'REAL_SMART_CONFLUENCE', 'en');
  assert.equal(strong.tier, 'STRONG_FIT');

  const strongTa = evaluatePreLaunchBacktest(makeBacktestResult(), 'REAL_SMART_CONFLUENCE', 'ta');
  assert.equal(strongTa.tier, 'STRONG_FIT');
  assert.ok(strongTa.label.includes('STRONG FIT'));

  const lowSample = evaluatePreLaunchBacktest(makeBacktestResult({ totalTrades: 1 }), 'GRID', 'en');
  assert.equal(lowSample.tier, 'LOW_SAMPLE');

  const highDd = evaluatePreLaunchBacktest(makeBacktestResult({ maxDrawdown: 18, roiPercent: 3.1 }), 'GRID', 'en');
  assert.equal(highDd.tier, 'MODERATE_FIT');

  const highRisk = evaluatePreLaunchBacktest(
    makeBacktestResult({ roiPercent: -8.2, winRate: 25, maxDrawdown: 16 }),
    'SCALP',
    'ta'
  );
  assert.equal(highRisk.tier, 'HIGH_RISK');
});
