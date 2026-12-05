import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateMissedTickCycles } from './backgroundTradeService';

test('calculateMissedTickCycles computes correct missed ticks and respects maximum cap', () => {
  const now = Date.now();
  const recent = now - 2000;
  assert.equal(calculateMissedTickCycles(recent, 5000), 0);

  const tenSecondsAgo = now - 12000;
  assert.equal(calculateMissedTickCycles(tenSecondsAgo, 5000), 2);

  const longAgo = now - 300000; // 5 minutes ago
  assert.equal(calculateMissedTickCycles(longAgo, 5000), 15); // Capped at 15
});
