import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEaWebhookOrderPayload,
  buildMetaApiClientBaseUrl,
  buildMetaApiTradePayload,
  isValidMetaApiAccountId,
  maskSecretPreview,
  normalizeMt5BrokerSymbol,
  resolveMetaApiRegion,
  validateMt5OrderInput,
} from './mt5BrokerService';

test('resolveMetaApiRegion & buildMetaApiClientBaseUrl enforce strict MetaApi host allowlist', () => {
  assert.equal(resolveMetaApiRegion('london'), 'london');
  assert.equal(resolveMetaApiRegion('singapore'), 'singapore');
  assert.equal(resolveMetaApiRegion('evil.com#@'), 'singapore');

  assert.equal(
    buildMetaApiClientBaseUrl('new-york'),
    'https://mt-client-api-v1.new-york.agiliumtrade.ai'
  );
  assert.equal(
    buildMetaApiClientBaseUrl('agilium'),
    'https://mt-client-api-v1.agiliumtrade.agiliumtrade.ai'
  );
  assert.equal(
    buildMetaApiClientBaseUrl('127.0.0.1'),
    'https://mt-client-api-v1.singapore.agiliumtrade.ai'
  );
});

test('normalizeMt5BrokerSymbol strips slashes/OTC and appends sanitized broker suffix', () => {
  assert.equal(normalizeMt5BrokerSymbol('EUR/USD'), 'EURUSD');
  assert.equal(normalizeMt5BrokerSymbol('XAU/USD', 'm'), 'XAUUSDm');
  assert.equal(normalizeMt5BrokerSymbol('GBP/USD', '.raw'), 'GBPUSD.raw');
  assert.equal(normalizeMt5BrokerSymbol('EUR/USD', 'm;rm -rf'), 'EURUSDmrm-rf');
});

test('isValidMetaApiAccountId & maskSecretPreview validate UUID/slugs and mask tokens', () => {
  assert.equal(isValidMetaApiAccountId('865d3a4d-3803-486d-bdf3-a85679d9fad2'), true);
  assert.equal(isValidMetaApiAccountId('../etc/passwd'), false);
  assert.equal(isValidMetaApiAccountId('short'), false);
  assert.equal(maskSecretPreview('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'), 'eyJh...VCJ9');
  assert.equal(maskSecretPreview('abc'), 'ab***');
});

test('validateMt5OrderInput & buildMetaApiTradePayload reject invalid lots/modes and build valid payloads', () => {
  const badMode = validateMt5OrderInput({
    mode: 'PAPER',
    symbol: 'EUR/USD',
    direction: 'BUY',
    lotSize: 0.1,
  });
  assert.equal(badMode.ok, false);

  const badLots = validateMt5OrderInput({
    mode: 'DEMO',
    symbol: 'EUR/USD',
    direction: 'BUY',
    lotSize: 500,
  });
  assert.equal(badLots.ok, false);

  const okOrder = validateMt5OrderInput({
    mode: 'LIVE',
    symbol: 'XAU/USD',
    direction: 'SELL',
    lotSize: 0.25,
    stopLoss: 2665.5,
    takeProfit: 2610.0,
    symbolSuffix: 'm',
  });
  assert.equal(okOrder.ok, true);
  if (okOrder.ok) {
    const payload = buildMetaApiTradePayload(okOrder);
    assert.deepEqual(payload, {
      actionType: 'ORDER_TYPE_SELL',
      symbol: 'XAUUSDm',
      volume: 0.25,
      comment: 'AUVYQ-MT5-BOT',
      stopLoss: 2665.5,
      takeProfit: 2610,
    });
  }

  const webhookPayload = buildEaWebhookOrderPayload({
    action: 'OPEN',
    mode: 'DEMO',
    symbol: 'EURUSD',
    direction: 'BUY',
    lotSize: 0.1,
    stopLoss: 1.08,
    takeProfit: 1.09,
    serverName: 'Exness-MT5Trial',
    loginId: '1234567',
  });
  assert.equal(webhookPayload.action, 'OPEN');
  assert.equal(webhookPayload.symbol, 'EURUSD');
  assert.equal(webhookPayload.lots, 0.1);
});
