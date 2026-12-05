import assert from 'node:assert/strict';
import test from 'node:test';
import {
  capturePerformanceSnapshot,
  deletePerformanceSnapshot,
  loadPerformanceSnapshots,
} from './snapshotService';

test('capturePerformanceSnapshot creates and prepends snapshot correctly', () => {
  const res = capturePerformanceSnapshot([], {
    mode: 'PAPER',
    symbol: 'BTC/USDT',
    price: 95400,
    change24h: 3.42,
    totalEquity: 12500,
    activeBotsCount: 3,
    totalPnL: 450.25,
    winRate: 75.0,
    tradesCount: 12,
    summaryNote: 'Bullish breakout session',
  });

  assert.equal(res.ok, true);
  assert.equal(res.snapshots.length, 1);
  assert.equal(res.snapshot?.symbol, 'BTC/USDT');
  assert.equal(res.snapshot?.totalPnL, 450.25);

  const afterDelete = deletePerformanceSnapshot(res.snapshots, res.snapshot!.id);
  assert.equal(afterDelete.length, 0);
});
