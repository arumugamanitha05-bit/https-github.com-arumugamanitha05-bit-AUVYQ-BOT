import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  IdempotencyReplayCache,
  isSafePublicIp,
  isSafePublicHttpUrlSyntax,
  matchesMediaMagicBytes,
  resolveBybitOrderFillSummary,
  SlidingWindowRateLimiter,
  validateExchangeId,
  validateExchangeOrderNumbers,
  verifyWebhookSecretTimingSafe,
} from './serverSecurityGuards';

test('isSafePublicIp blocks loopback, private RFC1918, metadata, CGNAT, and IPv4-mapped IPv6 bypasses', () => {
  const blocked = [
    '127.0.0.1',
    '127.10.20.30',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '224.0.0.1',
    '::1',
    '::',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
  ];
  for (const ip of blocked) {
    assert.equal(isSafePublicIp(ip), false, `Expected ${ip} to be blocked`);
  }

  const allowed = ['8.8.8.8', '1.1.1.1', '104.18.32.7', '2606:4700:4700::1111'];
  for (const ip of allowed) {
    assert.equal(isSafePublicIp(ip), true, `Expected ${ip} to be allowed`);
  }
});

test('isSafePublicHttpUrlSyntax rejects credentials, localhost, internal TLDs, and obfuscated decimal/hex/octal IPs', () => {
  const blockedUrls = [
    'http://localhost:3000/api/health',
    'http://127.0.0.1/latest/meta-data',
    'http://169.254.169.254/latest/meta-data/',
    'http://2130706433/',
    'http://0x7f000001/',
    'http://0177.0.0.1/',
    'http://[::ffff:127.0.0.1]/',
    'https://user:pass@coindesk.com/news',
    'https://metadata.google.internal/computeMetadata/v1/',
    'javascript:alert(1)',
    'file:///etc/passwd',
  ];
  for (const url of blockedUrls) {
    assert.equal(isSafePublicHttpUrlSyntax(url), false, `Expected URL ${url} to be blocked`);
  }

  assert.equal(isSafePublicHttpUrlSyntax('https://www.coindesk.com/markets/2026/12/01/btc'), true);
  assert.equal(isSafePublicHttpUrlSyntax('https://cointelegraph.com/news/sample'), true);
});

test('verifyWebhookSecretTimingSafe fails closed on empty/short secrets and performs exact match on strong secrets', () => {
  assert.equal(verifyWebhookSecretTimingSafe('', ''), false);
  assert.equal(verifyWebhookSecretTimingSafe(undefined, 'short_secret'), false);
  assert.equal(verifyWebhookSecretTimingSafe('short', 'short'), false);

  const valid = 'auvyq_tv_a1b2c3d4e5f60718293a4b5c6d7e8f90';
  assert.equal(verifyWebhookSecretTimingSafe(valid, 'auvyq_tv_00000000000000000000000000000000'), false);
  assert.equal(verifyWebhookSecretTimingSafe(valid, valid), true);
});

test('matchesMediaMagicBytes validates binary headers against extension and blocks disguised HTML/scripts', () => {
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const htmlSpoof = Buffer.from('<script>alert(1)</script>', 'utf8');
  const pdfHeader = Buffer.from('%PDF-1.7\n1 0 obj\n', 'utf8');

  assert.equal(matchesMediaMagicBytes('png', pngHeader), true);
  assert.equal(matchesMediaMagicBytes('png', htmlSpoof), false);
  assert.equal(matchesMediaMagicBytes('jpg', htmlSpoof), false);
  assert.equal(matchesMediaMagicBytes('pdf', pdfHeader), true);
  assert.equal(matchesMediaMagicBytes('pdf', htmlSpoof), false);
});

test('validateExchangeOrderNumbers rejects malformed symbols, negative/NaN quantities, and excessive futures leverage', () => {
  assert.equal(validateExchangeOrderNumbers({ symbol: '../admin', type: 'MARKET', quantity: 1 }).ok, false);
  assert.equal(validateExchangeOrderNumbers({ symbol: 'BTCUSDT', type: 'MARKET', quantity: -5 }).ok, false);
  assert.equal(validateExchangeOrderNumbers({ symbol: 'BTCUSDT', type: 'MARKET', quantity: Number.NaN }).ok, false);
  assert.equal(validateExchangeOrderNumbers({ symbol: 'BTCUSDT', type: 'LIMIT', quantity: 0.1 }).ok, false);
  assert.equal(
    validateExchangeOrderNumbers({ symbol: 'BTCUSDT', type: 'MARKET', quantity: 0.1, leverage: 125, isFuturesOrder: true }).ok,
    false
  );

  assert.equal(validateExchangeOrderNumbers({ symbol: 'BTCUSDT', type: 'MARKET', quoteOrderQty: 250 }).ok, true);
  assert.equal(
    validateExchangeOrderNumbers({ symbol: 'ETHUSDT', type: 'LIMIT', quantity: 1.5, price: 3200, leverage: 5, isFuturesOrder: true }).ok,
    true
  );
});

test('SlidingWindowRateLimiter enforces per-key request budgets cleanly', () => {
  const limiter = new SlidingWindowRateLimiter(100);
  const t0 = 1_700_000_000_000;
  assert.equal(limiter.check('user_1', 2, 10_000, t0).allowed, true);
  assert.equal(limiter.check('user_1', 2, 10_000, t0 + 1000).allowed, true);
  const blocked = limiter.check('user_1', 2, 10_000, t0 + 2000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  assert.equal(limiter.check('user_1', 2, 10_000, t0 + 11_000).allowed, true);
});

test('encryptVaultPayload & decryptVaultPayload protect runner secrets with authenticated AES-256-GCM', () => {
  const key = crypto.randomBytes(32);
  const wrongKey = crypto.randomBytes(32);
  const secretPayload = JSON.stringify({
    telegramBotToken: '123456:BOT_SECRET',
    exchangeKeys: [{ apiKey: 'pub', apiSecret: 'priv_secret' }],
  });

  const encrypted = encryptVaultPayload(secretPayload, key);
  assert.equal(encrypted.includes('BOT_SECRET'), false);
  assert.equal(encrypted.includes('priv_secret'), false);

  assert.equal(decryptVaultPayload(encrypted, key), secretPayload);
  assert.equal(decryptVaultPayload(encrypted, wrongKey), null);

  const tampered = JSON.parse(encrypted);
  tampered.data = Buffer.from('corrupted').toString('base64');
  assert.equal(decryptVaultPayload(JSON.stringify(tampered), key), null);
});

test('validateExchangeId rejects unsupported venues and normalizes Binance/Bybit', () => {
  assert.equal(validateExchangeId(undefined), 'binance');
  assert.equal(validateExchangeId('Binance'), 'binance');
  assert.equal(validateExchangeId('bybit'), 'bybit');
  assert.equal(validateExchangeId('ftx'), null);
  assert.equal(validateExchangeId('../internal'), null);
});

test('resolveBybitOrderFillSummary resolves MARKET quote buys and realtime fills without zeroing price/qty', () => {
  const spotQuoteMarket = resolveBybitOrderFillSummary({
    orderType: 'MARKET',
    side: 'BUY',
    isFuturesOrder: false,
    requestedQuoteQty: 500,
    realtimeRow: {
      avgPrice: '50000',
      cumExecQty: '0.01',
      cumExecValue: '500',
      cumExecFee: '0.5',
      orderStatus: 'Filled',
    },
  });
  assert.equal(spotQuoteMarket.status, 'FILLED');
  assert.equal(spotQuoteMarket.executedPrice, 50000);
  assert.equal(spotQuoteMarket.executedQty, 0.01);
  assert.equal(spotQuoteMarket.cummulativeQuoteQty, 500);
  assert.equal(spotQuoteMarket.fee, 0.5);

  const fallbackTickerFill = resolveBybitOrderFillSummary({
    orderType: 'MARKET',
    side: 'BUY',
    isFuturesOrder: false,
    requestedQuoteQty: 250,
    realtimeRow: null,
    fallbackTickerPrice: 2500,
  });
  assert.equal(fallbackTickerFill.status, 'FILLED');
  assert.equal(fallbackTickerFill.executedPrice, 2500);
  assert.equal(fallbackTickerFill.executedQty, 0.1);
  assert.equal(fallbackTickerFill.cummulativeQuoteQty, 250);
  assert.equal(fallbackTickerFill.fee, 0.25);
});

test('IdempotencyReplayCache blocks duplicate keys within TTL and permits expiry', () => {
  const cache = new IdempotencyReplayCache(50);
  const t0 = 1_700_000_000_000;
  assert.equal(cache.hasOrRecord('u1:evt_1', 60_000, t0), false);
  assert.equal(cache.hasOrRecord('u1:evt_1', 60_000, t0 + 1000), true);
  assert.equal(cache.hasOrRecord('u2:evt_1', 60_000, t0 + 1000), false);
  assert.equal(cache.hasOrRecord('u1:evt_1', 60_000, t0 + 61_000), false);
});

