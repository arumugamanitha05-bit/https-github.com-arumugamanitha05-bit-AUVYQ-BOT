export type TradingViewIndicatorPreset = 'EMA_RSI' | 'TREND_MACD' | 'BOLLINGER_RSI' | 'CLEAN';

export interface TradingViewWidgetOptions {
  symbol: string;
  marketType: 'SPOT' | 'FUTURES';
  interval: string;
  studies?: string[];
  hideSideToolbar?: boolean;
  locale?: string;
  timezone?: string;
}

const FOREX_COMMODITY_OVERRIDES: Record<string, string> = {
  'XAU/USD': 'OANDA:XAUUSD',
  XAUUSD: 'OANDA:XAUUSD',
  'XAG/USD': 'OANDA:XAGUSD',
  XAGUSD: 'OANDA:XAGUSD',
  'EUR/USD': 'FX:EURUSD',
  EURUSD: 'FX:EURUSD',
  'GBP/USD': 'FX:GBPUSD',
  GBPUSD: 'FX:GBPUSD',
  'USD/JPY': 'FX:USDJPY',
  USDJPY: 'FX:USDJPY',
  'AUD/USD': 'FX:AUDUSD',
  AUDUSD: 'FX:AUDUSD',
  'USD/CHF': 'FX:USDCHF',
  USDCHF: 'FX:USDCHF',
};

export function formatTradingViewSymbol(
  pair: string,
  marketType: 'SPOT' | 'FUTURES' = 'SPOT'
): string {
  const raw = String(pair || 'BTC/USDT').trim().toUpperCase();
  if (!raw) return marketType === 'FUTURES' ? 'BINANCE:BTCUSDT.P' : 'BINANCE:BTCUSDT';

  // Preserve explicitly exchange-qualified symbols unless converting Spot<->Futures on Binance
  if (raw.includes(':')) {
    const clean = raw.replace(/[^A-Z0-9:.]/g, '');
    if (clean.startsWith('BINANCE:') && marketType === 'FUTURES' && !clean.endsWith('.P')) {
      return `${clean}.P`;
    }
    return clean || 'BINANCE:BTCUSDT';
  }

  if (FOREX_COMMODITY_OVERRIDES[raw]) {
    return FOREX_COMMODITY_OVERRIDES[raw];
  }

  const compact = raw.replace(/[^A-Z0-9]/g, '');
  if (!compact) return marketType === 'FUTURES' ? 'BINANCE:BTCUSDT.P' : 'BINANCE:BTCUSDT';

  if (FOREX_COMMODITY_OVERRIDES[compact]) {
    return FOREX_COMMODITY_OVERRIDES[compact];
  }

  // Handle single base symbol like "BTC"
  const normalizedSymbol =
    compact.endsWith('USDT') ||
    compact.endsWith('USDC') ||
    compact.endsWith('FDUSD') ||
    compact.endsWith('BTC') ||
    compact.endsWith('ETH') ||
    compact.endsWith('BNB') ||
    compact.endsWith('BUSD')
      ? compact
      : `${compact}USDT`;

  return marketType === 'FUTURES'
    ? `BINANCE:${normalizedSymbol}.P`
    : `BINANCE:${normalizedSymbol}`;
}

export function mapTimeframeToTradingViewInterval(timeframe: string): string {
  const raw = String(timeframe || '5m').trim();
  // Preserve uppercase '1M' / 'M' (1 Month) before lowercasing to prevent colliding with '1m' (1 Minute)
  if (raw === '1M' || raw === 'M') {
    return 'M';
  }
  const tf = raw.toLowerCase();
  switch (tf) {
    case '1m':
      return '1';
    case '2m':
    case '3m':
      return '3';
    case '5m':
      return '5';
    case '15m':
      return '15';
    case '30m':
      return '30';
    case '1h':
      return '60';
    case '2h':
      return '120';
    case '4h':
      return '240';
    case '6h':
      return '360';
    case '8h':
      return '480';
    case '12h':
      return '720';
    case '1d':
    case 'd':
      return 'D';
    case '3d':
      return '3D';
    case '1w':
    case 'w':
      return 'W';
    case '1mo':
    case '1month':
      return 'M';
    case '1y':
    case '1yr':
    case '12m':
      return '12M';
    default:
      return '5';
  }
}

export function formatTradingViewIntervalLabel(
  tvInterval: string,
  requestedTimeframe?: string
): string {
  const req = String(requestedTimeframe || '').trim();
  if (req.toLowerCase() === '2m' && tvInterval === '3') {
    return '2m (TV 3m)';
  }
  switch (tvInterval) {
    case '60':
      return '1H';
    case '120':
      return '2H';
    case '240':
      return '4H';
    case '360':
      return '6H';
    case '480':
      return '8H';
    case '720':
      return '12H';
    case 'D':
      return '1D';
    case '3D':
      return '3D';
    case 'W':
      return '1W';
    case 'M':
      return '1M';
    case '12M':
      return '1Y';
    default:
      return `${tvInterval}m`;
  }
}

export function mapTimeZoneToTradingView(tz?: string): string {
  const trimmed = String(tz || '').trim();
  if (!trimmed) return 'Asia/Colombo';
  const upper = trimmed.toUpperCase();
  if (upper === 'UTC' || upper === 'UTC+0:00' || upper === 'UTC-0:00') {
    return 'Etc/UTC';
  }
  const offsetMatch = trimmed.match(/^(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i);
  if (offsetMatch) {
    const sign = offsetMatch[1] === '-' ? -1 : 1;
    const hours = Number(offsetMatch[2]);
    const mins = offsetMatch[3] ? Number(offsetMatch[3]) : 0;
    const totalMins = sign * (hours * 60 + mins);
    switch (totalMins) {
      case 0:
        return 'Etc/UTC';
      case 330: // UTC+5:30
        return 'Asia/Colombo';
      case 360: // UTC+6:00
        return 'Asia/Dhaka';
      case -330: // UTC-5:30 (nearest fixed TradingView offset zone)
        return 'America/Bogota';
      case 240: // UTC+4:00
        return 'Asia/Dubai';
      case 480: // UTC+8:00
        return 'Asia/Singapore';
      case 540: // UTC+9:00
        return 'Asia/Tokyo';
      default:
        if (totalMins % 60 === 0) {
          const h = totalMins / 60;
          // POSIX Etc/GMT signs are inverted: Etc/GMT-6 == UTC+6
          return h > 0 ? `Etc/GMT-${h}` : `Etc/GMT+${Math.abs(h)}`;
        }
        return 'Asia/Colombo';
    }
  }
  return trimmed;
}

export function getTradingViewStudiesForPreset(preset: TradingViewIndicatorPreset): string[] {
  switch (preset) {
    case 'EMA_RSI':
      return ['STD;EMA', 'STD;RSI'];
    case 'TREND_MACD':
      return ['STD;EMA', 'STD;MACD', 'STD;RSI'];
    case 'BOLLINGER_RSI':
      return ['STD;Bollinger_Bands', 'STD;RSI'];
    case 'CLEAN':
    default:
      return [];
  }
}

export function getTradingViewExternalUrl(tvSymbol: string, interval: string): string {
  const safeSymbol = encodeURIComponent(tvSymbol);
  const safeInterval = encodeURIComponent(interval);
  return `https://www.tradingview.com/chart/?symbol=${safeSymbol}&interval=${safeInterval}`;
}

export function buildTradingViewIframeSrcDoc(options: TradingViewWidgetOptions): string {
  const tvSymbol = formatTradingViewSymbol(options.symbol, options.marketType);
  const tvInterval = mapTimeframeToTradingViewInterval(options.interval);
  const tvTimezone = mapTimeZoneToTradingView(options.timezone);
  const studies = Array.isArray(options.studies) ? options.studies : ['STD;EMA', 'STD;RSI'];

  const widgetConfig = {
    autosize: true,
    symbol: tvSymbol,
    interval: tvInterval,
    timezone: tvTimezone,
    theme: 'dark',
    style: '1',
    locale: options.locale || 'en',
    backgroundColor: '#020617',
    gridColor: 'rgba(30, 41, 59, 0.55)',
    allow_symbol_change: true,
    hide_top_toolbar: false,
    hide_legend: false,
    hide_side_toolbar: Boolean(options.hideSideToolbar),
    save_image: true,
    calendar: false,
    details: false,
    withdateranges: true,
    studies,
    support_host: 'https://www.tradingview.com',
  };

  // Prevent closing-script injection inside srcDoc
  const serializedConfig = JSON.stringify(widgetConfig).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #020617;
      }
      .tradingview-widget-container,
      .tradingview-widget-container__widget {
        width: 100%;
        height: 100%;
      }
    </style>
  </head>
  <body>
    <div class="tradingview-widget-container">
      <div class="tradingview-widget-container__widget"></div>
      <script type="text/javascript" src="https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js" async>
${serializedConfig}
      </script>
    </div>
  </body>
</html>`;
}
