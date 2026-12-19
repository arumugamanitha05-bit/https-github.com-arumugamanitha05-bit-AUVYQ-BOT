import assert from 'node:assert/strict';
import test from 'node:test';
import { isDynamicImportError } from './lazyWithRetry';

test('isDynamicImportError detects dynamic ESM and Vite chunk load failures', () => {
  assert.equal(
    isDynamicImportError(
      new TypeError(
        'Failed to fetch dynamically imported module: https://example.com/src/components/ScannerBot/CoinScannerSingleBotWorkspace.tsx'
      )
    ),
    true
  );
  assert.equal(isDynamicImportError(new Error('Loading chunk 42 failed.')), true);
  assert.equal(isDynamicImportError(new Error('Importing a module script failed.')), true);
  assert.equal(isDynamicImportError(new Error('Cannot read properties of undefined')), false);
});
