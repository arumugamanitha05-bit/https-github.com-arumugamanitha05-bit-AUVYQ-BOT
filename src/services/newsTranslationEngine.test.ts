import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  hashSourceText,
  hasForeignScriptLeak,
  hasTargetLanguageScript,
  isValidTranslatedText,
  makeTranslationCacheKey,
  PersistentNewsTranslationStore,
} from './newsTranslationEngine';

test('makeTranslationCacheKey isolates same article ID when headline or summary changes', () => {
  const k1 = makeTranslationCacheKey('live-reuters-1', 'ta', 'Bitcoin rallies to $90k', 'ETF inflow surge');
  const k2 = makeTranslationCacheKey('live-reuters-1', 'ta', 'Ethereum drops to $2.9k', 'Macro selloff');
  const k3 = makeTranslationCacheKey('live-reuters-1', 'si', 'Bitcoin rallies to $90k', 'ETF inflow surge');
  assert.notEqual(k1, k2);
  assert.notEqual(k1, k3);
  assert.equal(
    k1,
    makeTranslationCacheKey('live-reuters-1', 'ta', '  Bitcoin rallies to $90k  ', 'ETF inflow surge')
  );
  assert.equal(hashSourceText('CPI m/m'), hashSourceText('CPI m/m'));
});

test('isValidTranslatedText validates Tamil & Sinhala scripts and blocks foreign leaks or warnings', () => {
  assert.equal(
    isValidTranslatedText(
      'Bitcoin surges past $90,000',
      'பிட்காயின் (Bitcoin) $90,000-ஐத் தாண்டியது',
      'ta'
    ),
    true
  );
  assert.equal(
    isValidTranslatedText(
      'Bitcoin surges past $90,000',
      'බිට්කොයින් ඩොලර් 90,000 ඉක්මවා යයි',
      'si'
    ),
    true
  );
  // Reject Bengali script leak inside Tamil output
  assert.equal(
    hasForeignScriptLeak('ETF முதலீட்டுப் প্রবাহங்கள்', 'ta'),
    true
  );
  assert.equal(
    isValidTranslatedText('ETF inflows accelerate', 'ETF முதலீட்டுப் প্রবাহங்கள்', 'ta'),
    false
  );
  // Reject untranslated English copy or MyMemory / HTML error banners
  assert.equal(
    isValidTranslatedText('Bitcoin surges past $90,000', 'Bitcoin surges past $90,000', 'ta'),
    false
  );
  assert.equal(
    isValidTranslatedText('Bitcoin surges', 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS', 'ta'),
    false
  );
  assert.equal(
    isValidTranslatedText('Bitcoin surges', '<!DOCTYPE html><html>429</html>', 'ta'),
    false
  );
  // Reject wrong script (Sinhala inside Tamil slot)
  assert.equal(hasTargetLanguageScript('බිට්කොයින්', 'ta'), false);
  assert.equal(
    isValidTranslatedText('Bitcoin rallies', 'බිට්කොයින් ඉහළට', 'ta'),
    false
  );
});

test('PersistentNewsTranslationStore persists and reloads verified entries without corrupted leaks', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auvyq-news-tr-'));
  const filePath = path.join(tmpDir, 'cache.json');
  try {
    const store1 = new PersistentNewsTranslationStore({ maxEntries: 10, persistPath: filePath });
    const key = makeTranslationCacheKey('btc-1', 'ta', 'Bitcoin ETF inflow', 'Strong demand');
    store1.set(key, 'பிட்காயின் ETF முதலீடு', 'வலுவான தேவை');
    store1.flushSync();

    const store2 = new PersistentNewsTranslationStore({ maxEntries: 10, persistPath: filePath });
    const loaded = store2.get(key);
    assert.ok(loaded);
    assert.equal(loaded?.title, 'பிட்காயின் ETF முதலீடு');
    assert.equal(loaded?.summary, 'வலுவான தேவை');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
