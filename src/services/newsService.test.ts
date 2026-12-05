import test from 'node:test';
import assert from 'node:assert/strict';
import { newsService, INITIAL_CRYPTO_NEWS } from './newsService';
import { CryptoNewsItem } from '../types/trading';

test('newsService.filterNews returns all news when category is ALL', () => {
  const result = newsService.filterNews(INITIAL_CRYPTO_NEWS, 'ALL');
  assert.equal(result.length, INITIAL_CRYPTO_NEWS.length);
});

test('newsService.filterNews filters by Bitcoin category correctly', () => {
  const result = newsService.filterNews(INITIAL_CRYPTO_NEWS, 'BITCOIN');
  assert.ok(result.length > 0);
  result.forEach((item) => {
    assert.equal(item.category, 'BITCOIN');
  });
});

test('newsService.filterNews filters by sentiment correctly', () => {
  const bullish = newsService.filterNews(INITIAL_CRYPTO_NEWS, 'ALL', 'BULLISH');
  assert.ok(bullish.length > 0);
  bullish.forEach((item) => {
    assert.equal(item.sentiment, 'BULLISH');
  });
});

test('newsService.filterNews searches keywords in title and symbols', () => {
  const searchBtc = newsService.filterNews(INITIAL_CRYPTO_NEWS, 'ALL', 'ALL', 'Solana');
  assert.ok(searchBtc.length > 0);
  assert.ok(searchBtc.some((n) => n.title.includes('Solana') || n.relatedSymbols.includes('SOL/USDT')));
});

test('newsService.generateBreakingUpdate creates valid item with required fields', () => {
  const newItem = newsService.generateBreakingUpdate();
  assert.ok(newItem.id.startsWith('news-'));
  assert.ok(newItem.title.length > 10);
  assert.ok(['BULLISH', 'BEARISH', 'NEUTRAL'].includes(newItem.sentiment));
  assert.ok(['HIGH', 'MEDIUM', 'LOW'].includes(newItem.impact));
  assert.ok(newItem.relatedSymbols.length > 0);
});

test('newsService.calculateSentimentStats computes reasonable bullish percentage', () => {
  const mockNews: CryptoNewsItem[] = [
    {
      id: '1',
      title: 'Bullish news 1',
      summary: 'Summary',
      source: 'Source',
      timestamp: 'Just now',
      publishedAt: Date.now(),
      sentiment: 'BULLISH',
      impact: 'HIGH',
      category: 'BITCOIN',
      relatedSymbols: ['BTC/USDT']
    },
    {
      id: '2',
      title: 'Bullish news 2',
      summary: 'Summary',
      source: 'Source',
      timestamp: 'Just now',
      publishedAt: Date.now(),
      sentiment: 'BULLISH',
      impact: 'HIGH',
      category: 'BITCOIN',
      relatedSymbols: ['BTC/USDT']
    },
    {
      id: '3',
      title: 'Bearish news 1',
      summary: 'Summary',
      source: 'Source',
      timestamp: 'Just now',
      publishedAt: Date.now(),
      sentiment: 'BEARISH',
      impact: 'HIGH',
      category: 'BITCOIN',
      relatedSymbols: ['BTC/USDT']
    }
  ];

  const stats = newsService.calculateSentimentStats(mockNews);
  assert.equal(stats.bullishPct, 67);
  assert.equal(stats.bearishPct, 33);
  assert.equal(stats.overall, 'BULLISH');
  assert.ok(stats.score > 50);
});

import {
  cleanRssParagraphs,
  extractFullArticleTextFromHtml,
  parseRssFeedXml,
} from './rssNewsParser';

test('extractFullArticleTextFromHtml extracts multi-paragraph article content and strips nav/cookie boilerplate', () => {
  const sampleHtml = `
    <html>
      <head><title>BTC Rally</title><style>.x{color:red}</style></head>
      <body>
        <header><p>Sign up for our daily newsletter now.</p></header>
        <nav><p>Markets Prices Podcasts</p></nav>
        <article>
          <h2>Institutional ETF Inflows Hit Record High</h2>
          <p>Bitcoin surged past $96,000 today after spot ETFs recorded more than $1.2 billion in net daily inflows across major US custodians.</p>
          <p>Analysts noted that derivatives open interest climbed steadily without excessive leverage overheating, signaling healthy spot-driven demand.</p>
          <p>Cookie policy accept all manage preferences.</p>
        </article>
        <footer><p>All rights reserved 2026.</p></footer>
      </body>
    </html>
  `;
  const extracted = extractFullArticleTextFromHtml(sampleHtml);
  assert.ok(extracted.includes('Institutional ETF Inflows Hit Record High'));
  assert.ok(extracted.includes('Bitcoin surged past $96,000 today'));
  assert.ok(extracted.includes('Analysts noted that derivatives open interest climbed steadily'));
  assert.ok(!extracted.includes('Cookie policy'));
  assert.ok(!extracted.includes('All rights reserved'));
});

test('parseRssFeedXml preserves multi-paragraph fullContent while keeping summary concise', () => {
  const longP1 = 'First major paragraph covering Ethereum scaling upgrades and institutional staking adoption across European asset managers and custodians.';
  const longP2 = 'Second major paragraph detailing Layer 2 fee reductions, validator participation metrics, and developer roadmap milestones ahead of the fork.';
  const longP3 = 'Third paragraph summarizing market reaction across spot exchanges, options open interest, and liquidity depth heading into the weekly close.';
  const xml = `
    <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
      <channel>
        <item>
          <title>Ethereum Scaling Upgrade Drives Staking Inflows</title>
          <link>https://example.com/eth-upgrade</link>
          <description><![CDATA[${longP1}]]></description>
          <content:encoded><![CDATA[<p>${longP1}</p><p>${longP2}</p><p>${longP3}</p>]]></content:encoded>
          <pubDate>Tue, 02 Dec 2026 09:00:00 GMT</pubDate>
        </item>
      </channel>
    </rss>
  `;
  const items = parseRssFeedXml(xml, 'CoinDesk');
  assert.equal(items.length, 1);
  assert.ok(items[0].summary.length <= 280);
  assert.ok(items[0].fullContent && items[0].fullContent.includes(longP2));
  assert.ok(items[0].fullContent && items[0].fullContent.includes(longP3));
  assert.ok(cleanRssParagraphs(`<p>${longP1}</p><p>${longP2}</p>`).includes('\n\n'));
});

