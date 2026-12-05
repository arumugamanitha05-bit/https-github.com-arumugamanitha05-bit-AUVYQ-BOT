import type {
  CryptoNewsItem,
  ForexCalendarEvent,
  ForexCalendarImpact,
  NewsCategory,
  NewsImpact,
  NewsSentiment,
  StrategyType,
} from '../types/trading';

export interface RssFeedConfig {
  id: string;
  name: string;
  url: string;
  defaultCategory?: NewsCategory;
}

export const LIVE_CRYPTO_RSS_FEEDS: RssFeedConfig[] = [
  {
    id: 'coindesk',
    name: 'CoinDesk',
    url: 'https://www.coindesk.com/arc/outboundfeeds/rss/',
  },
  {
    id: 'cointelegraph',
    name: 'Cointelegraph',
    url: 'https://cointelegraph.com/rss',
  },
  {
    id: 'decrypt',
    name: 'Decrypt',
    url: 'https://decrypt.co/feed',
  },
  {
    id: 'cryptoslate',
    name: 'CryptoSlate',
    url: 'https://cryptoslate.com/feed/',
  },
  {
    id: 'reuters-bloomberg-crypto-wire',
    name: 'Reuters/Bloomberg Wire',
    url: 'https://news.google.com/rss/search?q=(bitcoin+OR+ethereum+OR+crypto+OR+fomc+OR+%22federal+reserve%22+OR+%22bank+of+england%22+OR+inflation)+when:6h&hl=en-US&gl=US&ceid=US:en',
  },
];

export const LIVE_FOREX_RSS_FEEDS: RssFeedConfig[] = [
  {
    id: 'investing-forex',
    name: 'Investing.com Forex',
    url: 'https://www.investing.com/rss/news_1.rss',
    defaultCategory: 'FOREX',
  },
  {
    id: 'investing-gold',
    name: 'Investing.com Gold',
    url: 'https://www.investing.com/rss/news_11.rss',
    defaultCategory: 'GOLD',
  },
  {
    id: 'investing-tech-fx',
    name: 'Investing.com Technical',
    url: 'https://www.investing.com/rss/forex_Technical.rss',
    defaultCategory: 'TECHNICAL',
  },
  {
    id: 'investing-tech-gold',
    name: 'Investing.com Gold TA',
    url: 'https://www.investing.com/rss/commodities_Technical.rss',
    defaultCategory: 'TECHNICAL',
  },
  {
    id: 'forexlive',
    name: 'ForexLive',
    url: 'https://www.forexlive.com/feed/news',
    defaultCategory: 'FOREX',
  },
  {
    id: 'actionforex',
    name: 'ActionForex',
    url: 'https://www.actionforex.com/feed/',
    defaultCategory: 'TECHNICAL',
  },
  {
    id: 'reuters-bloomberg-fx-wire',
    name: 'Reuters/Bloomberg FX Wire',
    url: 'https://news.google.com/rss/search?q=(forex+OR+eurusd+OR+gbpusd+OR+%22gold+price%22+OR+xauusd+OR+%22interest+rate%22+OR+%22federal+reserve%22+OR+ecb+OR+boe)+when:6h&hl=en-US&gl=US&ceid=US:en',
    defaultCategory: 'FOREX',
  },
];

export const FOREX_FACTORY_CALENDAR_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '...',
};

export function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&#(\d+);/g, (_match, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (match, name) => NAMED_HTML_ENTITIES[name.toLowerCase()] ?? match);
}

export function cleanRssText(raw: string): string {
  if (!raw) return '';
  let text = raw.trim();
  const cdataMatch = text.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i);
  if (cdataMatch) {
    text = cdataMatch[1];
  } else {
    text = text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1');
  }
  text = text.replace(/<script[\s\S]*?<\/script>/gi, ' ');
  text = text.replace(/<style[\s\S]*?<\/style>/gi, ' ');
  text = text.replace(/<[^>]+>/g, ' ');
  text = decodeHtmlEntities(text);
  text = text.replace(/\s+/g, ' ').trim();
  return text;
}

export function cleanRssParagraphs(raw: string, maxChars: number = 10000): string {
  if (!raw) return '';
  let text = raw.trim();
  const cdataMatch = text.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i);
  if (cdataMatch) {
    text = cdataMatch[1];
  } else {
    text = text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1');
  }
  text = text.replace(/<(script|style|noscript|svg|iframe|form|nav|footer|aside)[\s\S]*?<\/\1>/gi, ' ');
  text = text.replace(/<\s*br\s*\/?>/gi, '\n');
  text = text.replace(/<\/(p|div|li|blockquote|h[1-6]|tr|section|article)>/gi, '\n\n');
  text = text.replace(/<[^>]+>/g, ' ');
  text = decodeHtmlEntities(text);

  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.replace(/[ \t\r\n]+/g, ' ').trim())
    .filter((p) => p.length > 0 && !/^(continue reading|read more|advertisement|sponsored)\.?$/i.test(p));

  const joined = paragraphs.join('\n\n');
  return joined.length > maxChars ? `${joined.slice(0, maxChars - 3).trim()}...` : joined;
}

const NOISE_PARAGRAPH_REGEX =
  /^(cookie|accept all|manage preferences|privacy policy|terms of service|sign up|subscribe|newsletter|follow us|share this|advertisement|all rights reserved|this article|disclaimer|disclosure:|photo by|image:|credit:)/i;

export function extractFullArticleTextFromHtml(html: string, maxChars: number = 12000): string {
  if (!html || typeof html !== 'string') return '';

  let cleaned = html
    .replace(/<(script|style|noscript|svg|iframe|form|nav|footer|aside|header)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const articleMatch = cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = !articleMatch ? cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) : null;
  const scopedHtml = articleMatch?.[1] || mainMatch?.[1] || cleaned;

  const blockMatches =
    scopedHtml.match(/<(p|h2|h3|blockquote)\b[^>]*>[\s\S]*?<\/\1>/gi) || [];

  const paragraphs: string[] = [];
  const seen = new Set<string>();

  for (const block of blockMatches) {
    const isHeading = /^<h[23]\b/i.test(block);
    const text = cleanRssText(block);
    if (!text) continue;
    if (!isHeading && text.length < 35) continue;
    if (isHeading && (text.length < 8 || text.length > 160)) continue;
    if (NOISE_PARAGRAPH_REGEX.test(text)) continue;

    const dedupeKey = text.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    paragraphs.push(text);
  }

  // If <article> yielded very little (e.g. site uses <div> paragraphs), try full document <p> scan
  if (paragraphs.join('\n\n').length < 220 && articleMatch) {
    const fullDocParagraphs = cleaned.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || [];
    for (const block of fullDocParagraphs) {
      const text = cleanRssText(block);
      if (text.length < 45 || NOISE_PARAGRAPH_REGEX.test(text)) continue;
      const dedupeKey = text.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      paragraphs.push(text);
    }
  }

  const joined = paragraphs.join('\n\n').trim();
  if (!joined) return '';
  return joined.length > maxChars ? `${joined.slice(0, maxChars - 3).trim()}...` : joined;
}

function extractTagContent(block: string, tagName: string): string {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`<${escapedTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapedTag}>`, 'i');
  const match = block.match(regex);
  return match ? match[1] : '';
}

function extractAllTagContents(block: string, tagName: string): string[] {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`<${escapedTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapedTag}>`, 'gi');
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(block)) !== null) {
    const cleaned = cleanRssText(match[1]);
    if (cleaned) results.push(cleaned);
  }
  return results;
}

export function formatRelativeTimestamp(publishedAt: number, now: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - publishedAt) / 1000));
  if (diffSec < 90) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

const SYMBOL_RULES: Array<{ symbol: string; patterns: RegExp }> = [
  { symbol: 'BTC/USDT', patterns: /\b(bitcoin|btc|satoshi|lightning network)\b/i },
  { symbol: 'ETH/USDT', patterns: /\b(ethereum|eth|ether|vitalik|erc-20|layer-2|l2|arbitrum|optimism|base)\b/i },
  { symbol: 'SOL/USDT', patterns: /\b(solana|sol|pump\.fun|jupiter|phantom)\b/i },
  { symbol: 'XRP/USDT', patterns: /\b(xrp|ripple|rlusd)\b/i },
  { symbol: 'BNB/USDT', patterns: /\b(bnb|binance|bsc)\b/i },
  { symbol: 'ADA/USDT', patterns: /\b(cardano|ada)\b/i },
  { symbol: 'DOGE/USDT', patterns: /\b(dogecoin|doge)\b/i },
  { symbol: 'AVAX/USDT', patterns: /\b(avalanche|avax)\b/i },
  { symbol: 'LINK/USDT', patterns: /\b(chainlink|link)\b/i },
  { symbol: 'TON/USDT', patterns: /\b(toncoin|ton)\b/i },
  { symbol: 'SUI/USDT', patterns: /\b(sui)\b/i },
];

const BULLISH_KEYWORDS = [
  'surge', 'surges', 'rally', 'rallies', 'soar', 'soars', 'jump', 'jumps',
  'breakout', 'all-time high', 'record high', 'ath', 'inflow', 'inflows',
  'approve', 'approved', 'approval', 'adoption', 'institutional', 'accumulate',
  'accumulation', 'bullish', 'gains', 'climb', 'climbs', 'rebound', 'rebounds',
  'milestone', 'partnership', 'upgrade', 'expansion',
  'buys', 'bought', 'acquires', 'acquired', 'boost', 'boosts', 'secures',
];

const BEARISH_KEYWORDS = [
  'crash', 'crashes', 'plunge', 'plunges', 'drop', 'drops', 'slump', 'slumps',
  'hack', 'hacked', 'exploit', 'exploited', 'breach', 'stolen', 'theft',
  'lawsuit', 'sued', 'sues', 'charges', 'charged', 'fraud', 'bankrupt',
  'bankruptcy', 'ban', 'banned', 'crackdown', 'outflow', 'outflows',
  'liquidation', 'liquidations', 'bearish', 'sell-off', 'selloff', 'tumble',
  'tumbles', 'fall', 'falls', 'warning', 'warns', 'delist', 'delisted', 'freeze', 'frozen',
  'paying the price', 'delay', 'delayed', 'delays', 'pushes back', 'pushed back',
  'losses', 'loss', 'decline', 'declines', 'pressure', 'struggles', 'fails',
  'investigation', 'probe', 'slashed', 'cuts', 'debt',
];

const HIGH_IMPACT_KEYWORDS = [
  'etf', 'sec', 'fed', 'fomc', 'interest rate', 'cpi', 'inflation',
  'powell', 'blackrock', 'fidelity', 'binance', 'coinbase', 'tether',
  'hack', 'exploit', 'billion', 'all-time high', 'record', 'trump',
  'congress', 'senate', 'mica', 'treasury', 'halving', 'liquidation',
];

const FOREX_SYMBOL_RULES: Array<{ symbol: string; patterns: RegExp }> = [
  { symbol: 'EUR/USD', patterns: /\b(eur\/usd|eurusd|euro|ecb|lagarde)\b/i },
  { symbol: 'GBP/USD', patterns: /\b(gbp\/usd|gbpusd|pound|sterling|boe|uk)\b/i },
  { symbol: 'USD/JPY', patterns: /\b(usd\/jpy|usdjpy|yen|boj|ueda|japan)\b/i },
  { symbol: 'XAU/USD', patterns: /\b(xau\/usd|xauusd|gold|bullion|precious metal|silver|xag)\b/i },
  { symbol: 'AUD/USD', patterns: /\b(aud\/usd|audusd|aussie|rba|australian dollar)\b/i },
  { symbol: 'USD/CAD', patterns: /\b(usd\/cad|usdcad|loonie|boc|canadian dollar)\b/i },
  { symbol: 'USD/CHF', patterns: /\b(usd\/chf|usdchf|swiss franc|snb|swissie)\b/i },
  { symbol: 'NZD/USD', patterns: /\b(nzd\/usd|nzdusd|kiwi|rbnz)\b/i },
  { symbol: 'EUR/GBP', patterns: /\b(eur\/gbp|eurgbp)\b/i },
  { symbol: 'DXY', patterns: /\b(dollar|usd|dxy|greenback|fed|fomc|powell|treasury|yield)\b/i },
];

export function classifyCryptoArticle(input: {
  title: string;
  summary: string;
  categories?: string[];
  now?: number;
  publishedAt?: number;
  marketScope?: 'CRYPTO' | 'FOREX';
  defaultCategory?: NewsCategory;
}): {
  sentiment: NewsSentiment;
  impact: NewsImpact;
  category: NewsCategory;
  relatedSymbols: string[];
  suggestedStrategy: StrategyType;
} {
  const combined = `${input.title} ${input.summary} ${(input.categories || []).join(' ')}`.toLowerCase();
  const titleLower = input.title.toLowerCase();

  let bullScore = 0;
  let bearScore = 0;

  for (const kw of BULLISH_KEYWORDS) {
    if (titleLower.includes(kw)) bullScore += 2;
    else if (combined.includes(kw)) bullScore += 1;
  }
  for (const kw of BEARISH_KEYWORDS) {
    if (titleLower.includes(kw)) bearScore += 2;
    else if (combined.includes(kw)) bearScore += 1;
  }

  let sentiment: NewsSentiment = 'NEUTRAL';
  if (bullScore > bearScore && bullScore >= 2) {
    sentiment = 'BULLISH';
  } else if (bearScore > bullScore && bearScore >= 2) {
    sentiment = 'BEARISH';
  } else if (bullScore > bearScore && bullScore === 1) {
    sentiment = 'BULLISH';
  } else if (bearScore > bullScore && bearScore === 1) {
    sentiment = 'BEARISH';
  }

  const hasHighImpact = HIGH_IMPACT_KEYWORDS.some((kw) => combined.includes(kw));
  const isVeryRecent =
    typeof input.publishedAt === 'number' &&
    typeof input.now === 'number' &&
    input.now - input.publishedAt <= 1000 * 60 * 90;

  const impact: NewsImpact = hasHighImpact ? 'HIGH' : isVeryRecent ? 'MEDIUM' : 'LOW';

  if (input.marketScope === 'FOREX') {
    const fxSymbols = FOREX_SYMBOL_RULES.filter((rule) => rule.patterns.test(combined)).map(
      (r) => r.symbol
    );
    if (fxSymbols.length === 0) {
      fxSymbols.push('EUR/USD');
    }

    let fxCategory: NewsCategory = input.defaultCategory || 'FOREX';
    if (/\b(technical|chart|resistance|support|rsi|macd|ema|fibonacci|outlook|forecast|levels)\b/i.test(combined)) {
      fxCategory = 'TECHNICAL';
    } else if (/\b(gold|xau|silver|bullion|oil|wti|brent|commodity)\b/i.test(combined)) {
      fxCategory = 'GOLD';
    } else if (/\b(fed|fomc|ecb|boe|boj|cpi|pce|nfp|payroll|gdp|inflation|interest rate|yield)\b/i.test(combined)) {
      fxCategory = 'MACRO';
    }

    return {
      sentiment,
      impact,
      category: fxCategory,
      relatedSymbols: fxSymbols.slice(0, 4),
      suggestedStrategy:
        sentiment === 'BULLISH' && impact === 'HIGH'
          ? 'RSI_MOMENTUM'
          : sentiment === 'BEARISH'
          ? 'DCA'
          : 'GRID',
    };
  }

  const relatedSymbols = SYMBOL_RULES.filter((rule) => rule.patterns.test(combined)).map((r) => r.symbol);
  if (relatedSymbols.length === 0) {
    relatedSymbols.push('BTC/USDT');
  }

  let category: NewsCategory = 'ALTCOINS';
  if (/\b(sec|cftc|regulation|regulator|regulatory|lawsuit|legislation|congress|senate|tax|compliance|mica|treasury bill|court)\b/i.test(combined)) {
    category = 'REGULATION';
  } else if (/\b(fed|fomc|interest rate|inflation|cpi|gdp|central bank|macro|dollar|bond|recession|tariff|wall street)\b/i.test(combined)) {
    category = 'MACRO';
  } else if (relatedSymbols[0] === 'BTC/USDT' && /\b(bitcoin|btc)\b/i.test(titleLower)) {
    category = 'BITCOIN';
  } else if (relatedSymbols.includes('ETH/USDT') && /\b(ethereum|eth)\b/i.test(titleLower)) {
    category = 'ETHEREUM';
  } else if (impact === 'HIGH' && isVeryRecent) {
    category = 'BREAKING';
  } else if (relatedSymbols[0] === 'BTC/USDT') {
    category = 'BITCOIN';
  } else if (relatedSymbols[0] === 'ETH/USDT') {
    category = 'ETHEREUM';
  }

  const suggestedStrategy: StrategyType =
    sentiment === 'BULLISH' && impact === 'HIGH'
      ? 'RSI_MOMENTUM'
      : sentiment === 'BEARISH'
      ? 'DCA'
      : sentiment === 'NEUTRAL'
      ? 'GRID'
      : 'AI_ADAPTIVE';

  return {
    sentiment,
    impact,
    category,
    relatedSymbols: relatedSymbols.slice(0, 4),
    suggestedStrategy,
  };
}

function stableHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function parseFlexiblePubDate(raw: string, fallbackNow: number): number {
  if (!raw) return fallbackNow;
  const trimmed = raw.trim();
  // Investing.com uses "YYYY-MM-DD HH:mm:ss" in UTC
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    const parsedUtc = Date.parse(`${trimmed.replace(/\s+/, 'T')}Z`);
    if (Number.isFinite(parsedUtc)) return parsedUtc;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : fallbackNow;
}

export function parseRssFeedXml(
  xml: string,
  sourceName: string,
  now: number = Date.now(),
  options?: { marketScope?: 'CRYPTO' | 'FOREX'; defaultCategory?: NewsCategory }
): CryptoNewsItem[] {
  if (!xml || typeof xml !== 'string') return [];

  const itemMatches = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];
  const items: CryptoNewsItem[] = [];

  for (const rawItem of itemMatches) {
    let title = cleanRssText(extractTagContent(rawItem, 'title'));
    const rawLink = cleanRssText(extractTagContent(rawItem, 'link'));
    const rawGuid = cleanRssText(extractTagContent(rawItem, 'guid'));
    const url = /^https?:\/\//i.test(rawLink) ? rawLink : /^https?:\/\//i.test(rawGuid) ? rawGuid : '';

    if (!title || !url) continue;

    const itemOutlet = cleanRssText(extractTagContent(rawItem, 'source'));
    const effectiveSource =
      itemOutlet && (sourceName.includes('Wire') || url.includes('news.google.com'))
        ? itemOutlet
        : sourceName;

    if (itemOutlet && title.endsWith(` - ${itemOutlet}`)) {
      title = title.slice(0, -(` - ${itemOutlet}`.length)).trim();
    }

    const rawDescTag = extractTagContent(rawItem, 'description');
    const rawEncodedTag =
      extractTagContent(rawItem, 'content:encoded') ||
      extractTagContent(rawItem, 'content') ||
      extractTagContent(rawItem, 'summary');
    const rawDesc = rawDescTag || rawEncodedTag;
    const isGoogleAggregatorHtml =
      url.includes('news.google.com') || /<ol\b/i.test(rawDesc);

    const parsedDescParagraphs = isGoogleAggregatorHtml ? '' : cleanRssParagraphs(rawDescTag, 10000);
    const parsedEncodedParagraphs = isGoogleAggregatorHtml ? '' : cleanRssParagraphs(rawEncodedTag, 10000);
    const richestFullContent =
      parsedEncodedParagraphs.length >= parsedDescParagraphs.length
        ? parsedEncodedParagraphs
        : parsedDescParagraphs;

    let summary = cleanRssText(rawDesc);
    if (!summary || isGoogleAggregatorHtml) {
      summary = `${title} — Breaking wire via ${effectiveSource}.`;
    } else if (summary.length > 280) {
      summary = `${summary.slice(0, 277).trim()}...`;
    }

    const fullContent =
      richestFullContent && richestFullContent.length > Math.min(280, summary.length + 20)
        ? richestFullContent
        : undefined;

    const pubDateStr =
      cleanRssText(extractTagContent(rawItem, 'pubDate')) ||
      cleanRssText(extractTagContent(rawItem, 'dc:date')) ||
      cleanRssText(extractTagContent(rawItem, 'updated'));
    const rawPublishedAt = parseFlexiblePubDate(pubDateStr, now);
    const publishedAt = rawPublishedAt > now + 5 * 60_000 ? now : rawPublishedAt;

    const author =
      cleanRssText(extractTagContent(rawItem, 'dc:creator')) ||
      cleanRssText(extractTagContent(rawItem, 'author')) ||
      `${effectiveSource} Desk`;

    const categories = extractAllTagContents(rawItem, 'category');
    const classification = classifyCryptoArticle({
      title,
      summary: fullContent ? `${title} ${fullContent.slice(0, 800)}` : summary,
      categories,
      now,
      publishedAt,
      marketScope: options?.marketScope,
      defaultCategory: options?.defaultCategory,
    });

    const basisLength = (fullContent || summary).split(/\s+/).length;
    const wordCount = Math.max(120, fullContent ? basisLength : basisLength * 4);
    const readMinutes = Math.max(1, Math.min(8, Math.round(wordCount / 180)));

    items.push({
      id: `live-${effectiveSource.toLowerCase().replace(/[^a-z0-9]/g, '')}-${stableHash(url || title)}`,
      title,
      summary,
      ...(fullContent ? { fullContent } : {}),
      source: effectiveSource,
      url,
      timestamp: formatRelativeTimestamp(publishedAt, now),
      publishedAt,
      sentiment: classification.sentiment,
      impact: classification.impact,
      category: classification.category,
      relatedSymbols: classification.relatedSymbols,
      suggestedStrategy: classification.suggestedStrategy,
      readTime: `${readMinutes} min read`,
      author,
      isLive: true,
      feedProvider: `${sourceName} RSS`,
    });
  }

  return items;
}

export function parseForexFactoryCalendar(
  rawEvents: any[],
  now: number = Date.now()
): ForexCalendarEvent[] {
  if (!Array.isArray(rawEvents)) return [];
  const parsed: ForexCalendarEvent[] = [];

  for (const row of rawEvents) {
    if (!row || typeof row.title !== 'string' || typeof row.date !== 'string') continue;
    const timestamp = Date.parse(row.date);
    if (!Number.isFinite(timestamp)) continue;

    const rawImpact = String(row.impact || '').trim().toLowerCase();
    const impact: ForexCalendarImpact =
      rawImpact === 'high'
        ? 'HIGH'
        : rawImpact === 'medium'
        ? 'MEDIUM'
        : rawImpact === 'holiday'
        ? 'HOLIDAY'
        : 'LOW';

    const country = String(row.country || 'USD').trim().toUpperCase();
    const title = row.title.trim();

    parsed.push({
      id: `ff-${country.toLowerCase()}-${stableHash(`${country}|${title}|${row.date}`)}`,
      title,
      country,
      dateIso: row.date,
      timestamp,
      impact,
      isRedFolder: impact === 'HIGH',
      forecast: typeof row.forecast === 'string' && row.forecast.trim() ? row.forecast.trim() : '—',
      previous: typeof row.previous === 'string' && row.previous.trim() ? row.previous.trim() : '—',
      actual: typeof row.actual === 'string' && row.actual.trim() ? row.actual.trim() : undefined,
      minutesUntil: Math.round((timestamp - now) / 60000),
    });
  }

  parsed.sort((a, b) => a.timestamp - b.timestamp);
  return parsed;
}

export function mergeAndDeduplicateNews(
  feeds: CryptoNewsItem[][],
  limit: number = 40,
  options?: { maxAgeMs?: number; now?: number }
): CryptoNewsItem[] {
  const seenKeys = new Set<string>();
  const combined: CryptoNewsItem[] = [];
  const now = options?.now ?? Date.now();
  const maxAgeMs = options?.maxAgeMs;

  for (const list of feeds) {
    for (const item of list) {
      if (typeof maxAgeMs === 'number' && maxAgeMs > 0 && now - item.publishedAt > maxAgeMs) {
        continue;
      }
      const normalizedTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 72);
      const dedupeKey = item.url ? `${normalizedTitle}|${item.url.split('?')[0]}` : normalizedTitle;
      if (!normalizedTitle || seenKeys.has(normalizedTitle) || seenKeys.has(dedupeKey)) {
        continue;
      }
      seenKeys.add(normalizedTitle);
      seenKeys.add(dedupeKey);
      combined.push(item);
    }
  }

  combined.sort((a, b) => b.publishedAt - a.publishedAt);
  return combined.slice(0, limit);
}
