import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRssFeedXml,
  parseForexFactoryCalendar,
  mergeAndDeduplicateNews,
  classifyCryptoArticle,
  formatRelativeTimestamp,
} from './rssNewsParser';

test('parseRssFeedXml parses CDATA, HTML entities, authors, and dates cleanly', () => {
  const now = Date.UTC(2026, 10, 27, 12, 0, 0);
  const pubDate = new Date(now - 10 * 60 * 1000).toUTCString();
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
    <channel>
      <title>CoinDesk</title>
      <item>
        <title><![CDATA[Bitcoin ETF Inflows Surge $1.2B as Institutional Demand Jumps &amp; Breaks Records]]></title>
        <link>https://www.coindesk.com/markets/2026/11/27/btc-etf-inflows/</link>
        <description><![CDATA[<p>Spot <strong>Bitcoin</strong> ETFs recorded &#x24;1.2B in net inflows today.</p>]]></description>
        <pubDate>${pubDate}</pubDate>
        <dc:creator><![CDATA[Jane Doe]]></dc:creator>
        <category>Bitcoin</category>
      </item>
    </channel>
  </rss>`;

  const items = parseRssFeedXml(sampleXml, 'CoinDesk', now);
  assert.equal(items.length, 1);
  assert.equal(items[0].source, 'CoinDesk');
  assert.equal(items[0].isLive, true);
  assert.equal(items[0].url, 'https://www.coindesk.com/markets/2026/11/27/btc-etf-inflows/');
  assert.equal(items[0].author, 'Jane Doe');
  assert.equal(items[0].timestamp, '10m ago');
  assert.equal(items[0].sentiment, 'BULLISH');
  assert.equal(items[0].impact, 'HIGH');
  assert.equal(items[0].category, 'BITCOIN');
  assert.ok(items[0].relatedSymbols.includes('BTC/USDT'));
  assert.ok(!items[0].summary.includes('<p>'));
  assert.ok(items[0].title.includes('& Breaks Records'));
});

test('classifyCryptoArticle detects BEARISH regulation and exchange exploit headlines', () => {
  const result = classifyCryptoArticle({
    title: 'SEC Sues Major Exchange Following $90M Exploit and Hack Investigation',
    summary: 'Ethereum and Solana tokens plunge amid regulatory crackdown and heavy liquidations.',
    now: 1000000,
    publishedAt: 990000,
  });

  assert.equal(result.sentiment, 'BEARISH');
  assert.equal(result.impact, 'HIGH');
  assert.equal(result.category, 'REGULATION');
  assert.ok(result.relatedSymbols.includes('ETH/USDT'));
  assert.ok(result.relatedSymbols.includes('SOL/USDT'));
});

test('mergeAndDeduplicateNews sorts newest-first and removes duplicate headlines', () => {
  const feedA = parseRssFeedXml(
    `<rss><channel>
      <item><title>Bitcoin rallies past resistance</title><link>https://a.com/1</link><pubDate>Fri, 27 Nov 2026 11:00:00 GMT</pubDate></item>
      <item><title>Solana ecosystem expands</title><link>https://a.com/2</link><pubDate>Fri, 27 Nov 2026 09:00:00 GMT</pubDate></item>
    </channel></rss>`,
    'CoinDesk'
  );
  const feedB = parseRssFeedXml(
    `<rss><channel>
      <item><title>Bitcoin rallies past resistance!</title><link>https://b.com/1</link><pubDate>Fri, 27 Nov 2026 11:05:00 GMT</pubDate></item>
      <item><title>Ethereum Layer-2 hits new TVL high</title><link>https://b.com/3</link><pubDate>Fri, 27 Nov 2026 11:30:00 GMT</pubDate></item>
    </channel></rss>`,
    'Cointelegraph'
  );

  const merged = mergeAndDeduplicateNews([feedA, feedB], 10);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].source, 'Cointelegraph');
  assert.ok(merged[0].publishedAt >= merged[1].publishedAt);
  assert.ok(merged[1].publishedAt >= merged[2].publishedAt);
});

test('formatRelativeTimestamp formats minutes, hours, and days cleanly', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatRelativeTimestamp(now - 30_000, now), 'Just now');
  assert.equal(formatRelativeTimestamp(now - 15 * 60_000, now), '15m ago');
  assert.equal(formatRelativeTimestamp(now - 3 * 3600_000, now), '3h ago');
  assert.equal(formatRelativeTimestamp(now - 48 * 3600_000, now), '2d ago');
});

test('parseRssFeedXml handles Investing.com Forex/Gold format and UTC pubDate', () => {
  const now = Date.UTC(2026, 10, 27, 14, 0, 0);
  const xml = `<rss><channel>
    <item>
      <title>Gold rallies toward $2,750 as EUR/USD edges higher before Fed minutes</title>
      <link>https://www.investing.com/news/commodities-news/gold-rallies-123</link>
      <pubDate>2026-11-27 13:30:00</pubDate>
    </item>
  </channel></rss>`;

  const items = parseRssFeedXml(xml, 'Investing.com Gold', now, {
    marketScope: 'FOREX',
    defaultCategory: 'GOLD',
  });
  assert.equal(items.length, 1);
  assert.equal(items[0].timestamp, '30m ago');
  assert.equal(items[0].sentiment, 'BULLISH');
  assert.ok(items[0].relatedSymbols.includes('XAU/USD'));
  assert.ok(items[0].relatedSymbols.includes('EUR/USD'));
});

test('parseForexFactoryCalendar flags Red Folder High-Impact events and sorts chronologically', () => {
  const now = Date.parse('2026-11-27T13:00:00-05:00');
  const raw = [
    {
      title: 'Core PCE Price Index m/m',
      country: 'USD',
      date: '2026-11-27T13:30:00-05:00',
      impact: 'High',
      forecast: '0.3%',
      previous: '0.2%',
    },
    {
      title: 'Retail Sales m/m',
      country: 'AUD',
      date: '2026-11-27T12:00:00-05:00',
      impact: 'Medium',
      forecast: '0.4%',
      previous: '0.1%',
    },
  ];

  const events = parseForexFactoryCalendar(raw, now);
  assert.equal(events.length, 2);
  assert.equal(events[0].country, 'AUD');
  assert.equal(events[0].isRedFolder, false);
  assert.equal(events[1].country, 'USD');
  assert.equal(events[1].isRedFolder, true);
  assert.equal(events[1].impact, 'HIGH');
  assert.equal(events[1].minutesUntil, 30);
});

test('parseRssFeedXml extracts <source> outlet on wire feeds and mergeAndDeduplicateNews drops stale articles beyond maxAgeMs', () => {
  const now = Date.UTC(2026, 10, 27, 15, 0, 0);
  const freshPub = new Date(now - 30 * 60_000).toUTCString();
  const stalePub = new Date(now - 30 * 3600_000).toUTCString();
  const xml = `<rss><channel>
    <item>
      <title>Bank of England to test UK finance resilience to AI shock - Reuters</title>
      <link>https://news.google.com/rss/articles/abc</link>
      <pubDate>${freshPub}</pubDate>
      <source url="https://www.reuters.com">Reuters</source>
      <description><![CDATA[<ol><li><a href="https://news.google.com">list</a></li></ol>]]></description>
    </item>
    <item>
      <title>Old macro recap from yesterday</title>
      <link>https://example.com/old</link>
      <pubDate>${stalePub}</pubDate>
    </item>
  </channel></rss>`;

  const parsed = parseRssFeedXml(xml, 'Reuters/Bloomberg Wire', now);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].source, 'Reuters');
  assert.equal(parsed[0].title, 'Bank of England to test UK finance resilience to AI shock');
  assert.ok(!parsed[0].summary.includes('list'));

  const freshOnly = mergeAndDeduplicateNews([parsed], 10, { maxAgeMs: 24 * 3600_000, now });
  assert.equal(freshOnly.length, 1);
  assert.equal(freshOnly[0].source, 'Reuters');
});

