import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTradingViewIframeSrcDoc,
  formatTradingViewSymbol,
  getTradingViewExternalUrl,
  getTradingViewStudiesForPreset,
  mapTimeframeToTradingViewInterval,
} from './tradingViewService.ts';

test('formatTradingViewSymbol maps Spot, Futures, FX/Gold, and bare assets accurately', () => {
  assert.equal(formatTradingViewSymbol('BTC/USDT', 'SPOT'), 'BINANCE:BTCUSDT');
  assert.equal(formatTradingViewSymbol('ZEC/USDT', 'FUTURES'), 'BINANCE:ZECUSDT.P');
  assert.equal(formatTradingViewSymbol('sol', 'SPOT'), 'BINANCE:SOLUSDT');
  assert.equal(formatTradingViewSymbol('XAU/USD', 'SPOT'), 'OANDA:XAUUSD');
  assert.equal(formatTradingViewSymbol('BINANCE:ETHUSDT', 'FUTURES'), 'BINANCE:ETHUSDT.P');
});

test('mapTimeframeToTradingViewInterval converts app timeframes to TradingView intervals', () => {
  assert.equal(mapTimeframeToTradingViewInterval('1m'), '1');
  assert.equal(mapTimeframeToTradingViewInterval('2m'), '3');
  assert.equal(mapTimeframeToTradingViewInterval('5m'), '5');
  assert.equal(mapTimeframeToTradingViewInterval('15m'), '15');
  assert.equal(mapTimeframeToTradingViewInterval('1h'), '60');
  assert.equal(mapTimeframeToTradingViewInterval('1d'), 'D');
});

test('buildTradingViewIframeSrcDoc embeds Sri Lanka timezone, dark theme, and escaped JSON config', () => {
  const html = buildTradingViewIframeSrcDoc({
    symbol: 'ETH/USDT',
    marketType: 'FUTURES',
    interval: '15m',
    studies: getTradingViewStudiesForPreset('TREND_MACD'),
    hideSideToolbar: false,
  });

  assert.ok(html.includes('BINANCE:ETHUSDT.P'));
  assert.ok(html.includes('"interval":"15"'));
  assert.ok(html.includes('"timezone":"Asia/Colombo"'));
  assert.ok(html.includes('STD;MACD'));
  assert.ok(html.includes('embed-widget-advanced-chart.js'));
  assert.equal(html.includes('</script><script>alert(1)'), false);
});

test('getTradingViewExternalUrl generates a valid encoded TradingView chart link', () => {
  const url = getTradingViewExternalUrl('BINANCE:ZECUSDT.P', '5');
  assert.equal(
    url,
    'https://www.tradingview.com/chart/?symbol=BINANCE%3AZECUSDT.P&interval=5'
  );
});
