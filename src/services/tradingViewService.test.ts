import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTradingViewIframeSrcDoc,
  formatTradingViewIntervalLabel,
  formatTradingViewSymbol,
  getTradingViewExternalUrl,
  getTradingViewStudiesForPreset,
  mapTimeZoneToTradingView,
  mapTimeframeToTradingViewInterval,
} from './tradingViewService.ts';

test('formatTradingViewSymbol maps Spot, Futures, FX/Gold, and bare assets accurately', () => {
  assert.equal(formatTradingViewSymbol('BTC/USDT', 'SPOT'), 'BINANCE:BTCUSDT');
  assert.equal(formatTradingViewSymbol('ZEC/USDT', 'FUTURES'), 'BINANCE:ZECUSDT.P');
  assert.equal(formatTradingViewSymbol('sol', 'SPOT'), 'BINANCE:SOLUSDT');
  assert.equal(formatTradingViewSymbol('XAU/USD', 'SPOT'), 'OANDA:XAUUSD');
  assert.equal(formatTradingViewSymbol('BINANCE:ETHUSDT', 'FUTURES'), 'BINANCE:ETHUSDT.P');
});

test('mapTimeframeToTradingViewInterval converts app timeframes to TradingView intervals including 1M vs 1m', () => {
  assert.equal(mapTimeframeToTradingViewInterval('1m'), '1');
  assert.equal(mapTimeframeToTradingViewInterval('2m'), '3');
  assert.equal(mapTimeframeToTradingViewInterval('5m'), '5');
  assert.equal(mapTimeframeToTradingViewInterval('15m'), '15');
  assert.equal(mapTimeframeToTradingViewInterval('30m'), '30');
  assert.equal(mapTimeframeToTradingViewInterval('1h'), '60');
  assert.equal(mapTimeframeToTradingViewInterval('2h'), '120');
  assert.equal(mapTimeframeToTradingViewInterval('4h'), '240');
  assert.equal(mapTimeframeToTradingViewInterval('6h'), '360');
  assert.equal(mapTimeframeToTradingViewInterval('12h'), '720');
  assert.equal(mapTimeframeToTradingViewInterval('1d'), 'D');
  assert.equal(mapTimeframeToTradingViewInterval('3d'), '3D');
  assert.equal(mapTimeframeToTradingViewInterval('1w'), 'W');
  assert.equal(mapTimeframeToTradingViewInterval('1M'), 'M');
  assert.equal(mapTimeframeToTradingViewInterval('1y'), '12M');
});

test('formatTradingViewIntervalLabel formats hours, days, weeks, months, years, and 2m fallback accurately', () => {
  assert.equal(formatTradingViewIntervalLabel('3', '2m'), '2m (TV 3m)');
  assert.equal(formatTradingViewIntervalLabel('5', '5m'), '5m');
  assert.equal(formatTradingViewIntervalLabel('60', '1h'), '1H');
  assert.equal(formatTradingViewIntervalLabel('120', '2h'), '2H');
  assert.equal(formatTradingViewIntervalLabel('240', '4h'), '4H');
  assert.equal(formatTradingViewIntervalLabel('D', '1d'), '1D');
  assert.equal(formatTradingViewIntervalLabel('W', '1w'), '1W');
  assert.equal(formatTradingViewIntervalLabel('M', '1M'), '1M');
  assert.equal(formatTradingViewIntervalLabel('12M', '1y'), '1Y');
});

test('buildTradingViewIframeSrcDoc embeds Sri Lanka default or custom timezone, dark theme, and escaped JSON config', () => {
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

  assert.equal(mapTimeZoneToTradingView('UTC'), 'Etc/UTC');
  assert.equal(mapTimeZoneToTradingView('UTC+5:30'), 'Asia/Colombo');
  assert.equal(mapTimeZoneToTradingView('UTC+6:00'), 'Asia/Dhaka');
  assert.equal(mapTimeZoneToTradingView('UTC-5:30'), 'America/Bogota');
  const utcHtml = buildTradingViewIframeSrcDoc({
    symbol: 'BTC/USDT',
    marketType: 'SPOT',
    interval: '1M',
    timezone: 'UTC+6:00',
  });
  assert.ok(utcHtml.includes('"interval":"M"'));
  assert.ok(utcHtml.includes('"timezone":"Asia/Dhaka"'));
});

test('getTradingViewExternalUrl generates a valid encoded TradingView chart link', () => {
  const url = getTradingViewExternalUrl('BINANCE:ZECUSDT.P', '5');
  assert.equal(
    url,
    'https://www.tradingview.com/chart/?symbol=BINANCE%3AZECUSDT.P&interval=5'
  );
});
