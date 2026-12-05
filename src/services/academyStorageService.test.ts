import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addAcademyStudyItem,
  CHART_PATTERNS_LIBRARY,
  deleteAcademyStudyItem,
  estimateVaultBytes,
  MAX_SINGLE_FILE_BYTES,
  PRE_TRADE_CHECKLIST_ITEMS,
} from './academyStorageService';

test('addAcademyStudyItem appends valid notes and rejects oversized files', () => {
  const res1 = addAcademyStudyItem([], {
    title: 'TP1 Breakeven Rule',
    kind: 'RULE_NOTE',
    category: 'FUTURES',
    sizeBytes: 120,
    textContent: 'Always lock SL to entry after TP1 hits.',
  });

  assert.equal(res1.ok, true);
  assert.equal(res1.items.length, 1);
  assert.equal(res1.items[0].title, 'TP1 Breakeven Rule');

  const oversized = addAcademyStudyItem(res1.items, {
    title: 'Huge PDF',
    kind: 'DOCUMENT',
    category: 'GENERAL',
    sizeBytes: MAX_SINGLE_FILE_BYTES + 1024,
  });

  assert.equal(oversized.ok, false);
  assert.equal(oversized.items.length, 1);
  assert.ok(oversized.error && oversized.error.includes('limit'));
});

test('deleteAcademyStudyItem removes matching item and updates vault byte estimate', () => {
  const first = addAcademyStudyItem([], {
    title: 'Spot Grid Note',
    kind: 'RULE_NOTE',
    category: 'SPOT',
    sizeBytes: 256,
    textContent: 'Use 8-12 grids in sideways ranges.',
  });

  assert.equal(first.ok, true);
  assert.ok(estimateVaultBytes(first.items) > 0);

  const afterDelete = deleteAcademyStudyItem(first.items, first.item!.id);
  assert.equal(afterDelete.length, 0);
  assert.equal(estimateVaultBytes(afterDelete), 0);
});

test('CHART_PATTERNS_LIBRARY and PRE_TRADE_CHECKLIST_ITEMS provide complete localized geometry', () => {
  assert.ok(CHART_PATTERNS_LIBRARY.length >= 6);
  for (const pattern of CHART_PATTERNS_LIBRARY) {
    assert.ok(pattern.candles.length >= 6);
    assert.ok(pattern.name.en && pattern.name.ta && pattern.name.si);
    assert.ok(pattern.takeProfitPlan.en && pattern.takeProfitPlan.ta);
  }
  assert.equal(PRE_TRADE_CHECKLIST_ITEMS.length, 6);
});
