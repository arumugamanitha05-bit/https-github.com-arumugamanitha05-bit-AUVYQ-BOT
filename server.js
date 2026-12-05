// server.ts
import express from "express";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import crypto from "crypto";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// src/services/rssNewsParser.ts
var LIVE_CRYPTO_RSS_FEEDS = [
  {
    id: "coindesk",
    name: "CoinDesk",
    url: "https://www.coindesk.com/arc/outboundfeeds/rss/"
  },
  {
    id: "cointelegraph",
    name: "Cointelegraph",
    url: "https://cointelegraph.com/rss"
  },
  {
    id: "decrypt",
    name: "Decrypt",
    url: "https://decrypt.co/feed"
  },
  {
    id: "cryptoslate",
    name: "CryptoSlate",
    url: "https://cryptoslate.com/feed/"
  },
  {
    id: "reuters-bloomberg-crypto-wire",
    name: "Reuters/Bloomberg Wire",
    url: "https://news.google.com/rss/search?q=(bitcoin+OR+ethereum+OR+crypto+OR+fomc+OR+%22federal+reserve%22+OR+%22bank+of+england%22+OR+inflation)+when:6h&hl=en-US&gl=US&ceid=US:en"
  }
];
var LIVE_FOREX_RSS_FEEDS = [
  {
    id: "investing-forex",
    name: "Investing.com Forex",
    url: "https://www.investing.com/rss/news_1.rss",
    defaultCategory: "FOREX"
  },
  {
    id: "investing-gold",
    name: "Investing.com Gold",
    url: "https://www.investing.com/rss/news_11.rss",
    defaultCategory: "GOLD"
  },
  {
    id: "investing-tech-fx",
    name: "Investing.com Technical",
    url: "https://www.investing.com/rss/forex_Technical.rss",
    defaultCategory: "TECHNICAL"
  },
  {
    id: "investing-tech-gold",
    name: "Investing.com Gold TA",
    url: "https://www.investing.com/rss/commodities_Technical.rss",
    defaultCategory: "TECHNICAL"
  },
  {
    id: "forexlive",
    name: "ForexLive",
    url: "https://www.forexlive.com/feed/news",
    defaultCategory: "FOREX"
  },
  {
    id: "actionforex",
    name: "ActionForex",
    url: "https://www.actionforex.com/feed/",
    defaultCategory: "TECHNICAL"
  },
  {
    id: "reuters-bloomberg-fx-wire",
    name: "Reuters/Bloomberg FX Wire",
    url: "https://news.google.com/rss/search?q=(forex+OR+eurusd+OR+gbpusd+OR+%22gold+price%22+OR+xauusd+OR+%22interest+rate%22+OR+%22federal+reserve%22+OR+ecb+OR+boe)+when:6h&hl=en-US&gl=US&ceid=US:en",
    defaultCategory: "FOREX"
  }
];
var FOREX_FACTORY_CALENDAR_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
var NAMED_HTML_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "\u2019",
  lsquo: "\u2018",
  rdquo: "\u201D",
  ldquo: "\u201C",
  ndash: "\u2013",
  mdash: "\u2014",
  hellip: "..."
};
function decodeHtmlEntities(input) {
  if (!input) return "";
  return input.replace(/&#(\d+);/g, (_match, dec) => {
    const code = Number(dec);
    return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
  }).replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : "";
  }).replace(/&([a-zA-Z]+);/g, (match, name) => NAMED_HTML_ENTITIES[name.toLowerCase()] ?? match);
}
function cleanRssText(raw) {
  if (!raw) return "";
  let text = raw.trim();
  const cdataMatch = text.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i);
  if (cdataMatch) {
    text = cdataMatch[1];
  } else {
    text = text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1");
  }
  text = text.replace(/<script[\s\S]*?<\/script>/gi, " ");
  text = text.replace(/<style[\s\S]*?<\/style>/gi, " ");
  text = text.replace(/<[^>]+>/g, " ");
  text = decodeHtmlEntities(text);
  text = text.replace(/\s+/g, " ").trim();
  return text;
}
function cleanRssParagraphs(raw, maxChars = 1e4) {
  if (!raw) return "";
  let text = raw.trim();
  const cdataMatch = text.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i);
  if (cdataMatch) {
    text = cdataMatch[1];
  } else {
    text = text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1");
  }
  text = text.replace(/<(script|style|noscript|svg|iframe|form|nav|footer|aside)[\s\S]*?<\/\1>/gi, " ");
  text = text.replace(/<\s*br\s*\/?>/gi, "\n");
  text = text.replace(/<\/(p|div|li|blockquote|h[1-6]|tr|section|article)>/gi, "\n\n");
  text = text.replace(/<[^>]+>/g, " ");
  text = decodeHtmlEntities(text);
  const paragraphs = text.split(/\n{2,}/).map((p) => p.replace(/[ \t\r\n]+/g, " ").trim()).filter((p) => p.length > 0 && !/^(continue reading|read more|advertisement|sponsored)\.?$/i.test(p));
  const joined = paragraphs.join("\n\n");
  return joined.length > maxChars ? `${joined.slice(0, maxChars - 3).trim()}...` : joined;
}
var NOISE_PARAGRAPH_REGEX = /^(cookie|accept all|manage preferences|privacy policy|terms of service|sign up|subscribe|newsletter|follow us|share this|advertisement|all rights reserved|this article|disclaimer|disclosure:|photo by|image:|credit:)/i;
function extractFullArticleTextFromHtml(html, maxChars = 12e3) {
  if (!html || typeof html !== "string") return "";
  let cleaned = html.replace(/<(script|style|noscript|svg|iframe|form|nav|footer|aside|header)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const articleMatch = cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = !articleMatch ? cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i) : null;
  const scopedHtml = articleMatch?.[1] || mainMatch?.[1] || cleaned;
  const blockMatches = scopedHtml.match(/<(p|h2|h3|blockquote)\b[^>]*>[\s\S]*?<\/\1>/gi) || [];
  const paragraphs = [];
  const seen = /* @__PURE__ */ new Set();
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
  if (paragraphs.join("\n\n").length < 220 && articleMatch) {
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
  const joined = paragraphs.join("\n\n").trim();
  if (!joined) return "";
  return joined.length > maxChars ? `${joined.slice(0, maxChars - 3).trim()}...` : joined;
}
function extractTagContent(block, tagName) {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`<${escapedTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapedTag}>`, "i");
  const match = block.match(regex);
  return match ? match[1] : "";
}
function extractAllTagContents(block, tagName) {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`<${escapedTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapedTag}>`, "gi");
  const results = [];
  let match;
  while ((match = regex.exec(block)) !== null) {
    const cleaned = cleanRssText(match[1]);
    if (cleaned) results.push(cleaned);
  }
  return results;
}
function formatRelativeTimestamp(publishedAt, now = Date.now()) {
  const diffSec = Math.max(0, Math.floor((now - publishedAt) / 1e3));
  if (diffSec < 90) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}
var SYMBOL_RULES = [
  { symbol: "BTC/USDT", patterns: /\b(bitcoin|btc|satoshi|lightning network)\b/i },
  { symbol: "ETH/USDT", patterns: /\b(ethereum|eth|ether|vitalik|erc-20|layer-2|l2|arbitrum|optimism|base)\b/i },
  { symbol: "SOL/USDT", patterns: /\b(solana|sol|pump\.fun|jupiter|phantom)\b/i },
  { symbol: "XRP/USDT", patterns: /\b(xrp|ripple|rlusd)\b/i },
  { symbol: "BNB/USDT", patterns: /\b(bnb|binance|bsc)\b/i },
  { symbol: "ADA/USDT", patterns: /\b(cardano|ada)\b/i },
  { symbol: "DOGE/USDT", patterns: /\b(dogecoin|doge)\b/i },
  { symbol: "AVAX/USDT", patterns: /\b(avalanche|avax)\b/i },
  { symbol: "LINK/USDT", patterns: /\b(chainlink|link)\b/i },
  { symbol: "TON/USDT", patterns: /\b(toncoin|ton)\b/i },
  { symbol: "SUI/USDT", patterns: /\b(sui)\b/i }
];
var BULLISH_KEYWORDS = [
  "surge",
  "surges",
  "rally",
  "rallies",
  "soar",
  "soars",
  "jump",
  "jumps",
  "breakout",
  "all-time high",
  "record high",
  "ath",
  "inflow",
  "inflows",
  "approve",
  "approved",
  "approval",
  "adoption",
  "institutional",
  "accumulate",
  "accumulation",
  "bullish",
  "gains",
  "climb",
  "climbs",
  "rebound",
  "rebounds",
  "milestone",
  "partnership",
  "upgrade",
  "expansion",
  "buys",
  "bought",
  "acquires",
  "acquired",
  "boost",
  "boosts",
  "secures"
];
var BEARISH_KEYWORDS = [
  "crash",
  "crashes",
  "plunge",
  "plunges",
  "drop",
  "drops",
  "slump",
  "slumps",
  "hack",
  "hacked",
  "exploit",
  "exploited",
  "breach",
  "stolen",
  "theft",
  "lawsuit",
  "sued",
  "sues",
  "charges",
  "charged",
  "fraud",
  "bankrupt",
  "bankruptcy",
  "ban",
  "banned",
  "crackdown",
  "outflow",
  "outflows",
  "liquidation",
  "liquidations",
  "bearish",
  "sell-off",
  "selloff",
  "tumble",
  "tumbles",
  "fall",
  "falls",
  "warning",
  "warns",
  "delist",
  "delisted",
  "freeze",
  "frozen",
  "paying the price",
  "delay",
  "delayed",
  "delays",
  "pushes back",
  "pushed back",
  "losses",
  "loss",
  "decline",
  "declines",
  "pressure",
  "struggles",
  "fails",
  "investigation",
  "probe",
  "slashed",
  "cuts",
  "debt"
];
var HIGH_IMPACT_KEYWORDS = [
  "etf",
  "sec",
  "fed",
  "fomc",
  "interest rate",
  "cpi",
  "inflation",
  "powell",
  "blackrock",
  "fidelity",
  "binance",
  "coinbase",
  "tether",
  "hack",
  "exploit",
  "billion",
  "all-time high",
  "record",
  "trump",
  "congress",
  "senate",
  "mica",
  "treasury",
  "halving",
  "liquidation"
];
var FOREX_SYMBOL_RULES = [
  { symbol: "EUR/USD", patterns: /\b(eur\/usd|eurusd|euro|ecb|lagarde)\b/i },
  { symbol: "GBP/USD", patterns: /\b(gbp\/usd|gbpusd|pound|sterling|boe|uk)\b/i },
  { symbol: "USD/JPY", patterns: /\b(usd\/jpy|usdjpy|yen|boj|ueda|japan)\b/i },
  { symbol: "XAU/USD", patterns: /\b(xau\/usd|xauusd|gold|bullion|precious metal|silver|xag)\b/i },
  { symbol: "AUD/USD", patterns: /\b(aud\/usd|audusd|aussie|rba|australian dollar)\b/i },
  { symbol: "USD/CAD", patterns: /\b(usd\/cad|usdcad|loonie|boc|canadian dollar)\b/i },
  { symbol: "USD/CHF", patterns: /\b(usd\/chf|usdchf|swiss franc|snb|swissie)\b/i },
  { symbol: "NZD/USD", patterns: /\b(nzd\/usd|nzdusd|kiwi|rbnz)\b/i },
  { symbol: "EUR/GBP", patterns: /\b(eur\/gbp|eurgbp)\b/i },
  { symbol: "DXY", patterns: /\b(dollar|usd|dxy|greenback|fed|fomc|powell|treasury|yield)\b/i }
];
function classifyCryptoArticle(input) {
  const combined = `${input.title} ${input.summary} ${(input.categories || []).join(" ")}`.toLowerCase();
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
  let sentiment = "NEUTRAL";
  if (bullScore > bearScore && bullScore >= 2) {
    sentiment = "BULLISH";
  } else if (bearScore > bullScore && bearScore >= 2) {
    sentiment = "BEARISH";
  } else if (bullScore > bearScore && bullScore === 1) {
    sentiment = "BULLISH";
  } else if (bearScore > bullScore && bearScore === 1) {
    sentiment = "BEARISH";
  }
  const hasHighImpact = HIGH_IMPACT_KEYWORDS.some((kw) => combined.includes(kw));
  const isVeryRecent = typeof input.publishedAt === "number" && typeof input.now === "number" && input.now - input.publishedAt <= 1e3 * 60 * 90;
  const impact = hasHighImpact ? "HIGH" : isVeryRecent ? "MEDIUM" : "LOW";
  if (input.marketScope === "FOREX") {
    const fxSymbols = FOREX_SYMBOL_RULES.filter((rule) => rule.patterns.test(combined)).map(
      (r) => r.symbol
    );
    if (fxSymbols.length === 0) {
      fxSymbols.push("EUR/USD");
    }
    let fxCategory = input.defaultCategory || "FOREX";
    if (/\b(technical|chart|resistance|support|rsi|macd|ema|fibonacci|outlook|forecast|levels)\b/i.test(combined)) {
      fxCategory = "TECHNICAL";
    } else if (/\b(gold|xau|silver|bullion|oil|wti|brent|commodity)\b/i.test(combined)) {
      fxCategory = "GOLD";
    } else if (/\b(fed|fomc|ecb|boe|boj|cpi|pce|nfp|payroll|gdp|inflation|interest rate|yield)\b/i.test(combined)) {
      fxCategory = "MACRO";
    }
    return {
      sentiment,
      impact,
      category: fxCategory,
      relatedSymbols: fxSymbols.slice(0, 4),
      suggestedStrategy: sentiment === "BULLISH" && impact === "HIGH" ? "RSI_MOMENTUM" : sentiment === "BEARISH" ? "DCA" : "GRID"
    };
  }
  const relatedSymbols = SYMBOL_RULES.filter((rule) => rule.patterns.test(combined)).map((r) => r.symbol);
  if (relatedSymbols.length === 0) {
    relatedSymbols.push("BTC/USDT");
  }
  let category = "ALTCOINS";
  if (/\b(sec|cftc|regulation|regulator|regulatory|lawsuit|legislation|congress|senate|tax|compliance|mica|treasury bill|court)\b/i.test(combined)) {
    category = "REGULATION";
  } else if (/\b(fed|fomc|interest rate|inflation|cpi|gdp|central bank|macro|dollar|bond|recession|tariff|wall street)\b/i.test(combined)) {
    category = "MACRO";
  } else if (relatedSymbols[0] === "BTC/USDT" && /\b(bitcoin|btc)\b/i.test(titleLower)) {
    category = "BITCOIN";
  } else if (relatedSymbols.includes("ETH/USDT") && /\b(ethereum|eth)\b/i.test(titleLower)) {
    category = "ETHEREUM";
  } else if (impact === "HIGH" && isVeryRecent) {
    category = "BREAKING";
  } else if (relatedSymbols[0] === "BTC/USDT") {
    category = "BITCOIN";
  } else if (relatedSymbols[0] === "ETH/USDT") {
    category = "ETHEREUM";
  }
  const suggestedStrategy = sentiment === "BULLISH" && impact === "HIGH" ? "RSI_MOMENTUM" : sentiment === "BEARISH" ? "DCA" : sentiment === "NEUTRAL" ? "GRID" : "AI_ADAPTIVE";
  return {
    sentiment,
    impact,
    category,
    relatedSymbols: relatedSymbols.slice(0, 4),
    suggestedStrategy
  };
}
function stableHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
function parseFlexiblePubDate(raw, fallbackNow) {
  if (!raw) return fallbackNow;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    const parsedUtc = Date.parse(`${trimmed.replace(/\s+/, "T")}Z`);
    if (Number.isFinite(parsedUtc)) return parsedUtc;
  }
  const parsed = Date.parse(trimmed);
  return Number.isFinite(parsed) ? parsed : fallbackNow;
}
function parseRssFeedXml(xml, sourceName, now = Date.now(), options) {
  if (!xml || typeof xml !== "string") return [];
  const itemMatches = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];
  const items = [];
  for (const rawItem of itemMatches) {
    let title = cleanRssText(extractTagContent(rawItem, "title"));
    const rawLink = cleanRssText(extractTagContent(rawItem, "link"));
    const rawGuid = cleanRssText(extractTagContent(rawItem, "guid"));
    const url = /^https?:\/\//i.test(rawLink) ? rawLink : /^https?:\/\//i.test(rawGuid) ? rawGuid : "";
    if (!title || !url) continue;
    const itemOutlet = cleanRssText(extractTagContent(rawItem, "source"));
    const effectiveSource = itemOutlet && (sourceName.includes("Wire") || url.includes("news.google.com")) ? itemOutlet : sourceName;
    if (itemOutlet && title.endsWith(` - ${itemOutlet}`)) {
      title = title.slice(0, -` - ${itemOutlet}`.length).trim();
    }
    const rawDescTag = extractTagContent(rawItem, "description");
    const rawEncodedTag = extractTagContent(rawItem, "content:encoded") || extractTagContent(rawItem, "content") || extractTagContent(rawItem, "summary");
    const rawDesc = rawDescTag || rawEncodedTag;
    const isGoogleAggregatorHtml = url.includes("news.google.com") || /<ol\b/i.test(rawDesc);
    const parsedDescParagraphs = isGoogleAggregatorHtml ? "" : cleanRssParagraphs(rawDescTag, 1e4);
    const parsedEncodedParagraphs = isGoogleAggregatorHtml ? "" : cleanRssParagraphs(rawEncodedTag, 1e4);
    const richestFullContent = parsedEncodedParagraphs.length >= parsedDescParagraphs.length ? parsedEncodedParagraphs : parsedDescParagraphs;
    let summary = cleanRssText(rawDesc);
    if (!summary || isGoogleAggregatorHtml) {
      summary = `${title} \u2014 Breaking wire via ${effectiveSource}.`;
    } else if (summary.length > 280) {
      summary = `${summary.slice(0, 277).trim()}...`;
    }
    const fullContent = richestFullContent && richestFullContent.length > Math.min(280, summary.length + 20) ? richestFullContent : void 0;
    const pubDateStr = cleanRssText(extractTagContent(rawItem, "pubDate")) || cleanRssText(extractTagContent(rawItem, "dc:date")) || cleanRssText(extractTagContent(rawItem, "updated"));
    const rawPublishedAt = parseFlexiblePubDate(pubDateStr, now);
    const publishedAt = rawPublishedAt > now + 5 * 6e4 ? now : rawPublishedAt;
    const author = cleanRssText(extractTagContent(rawItem, "dc:creator")) || cleanRssText(extractTagContent(rawItem, "author")) || `${effectiveSource} Desk`;
    const categories = extractAllTagContents(rawItem, "category");
    const classification = classifyCryptoArticle({
      title,
      summary: fullContent ? `${title} ${fullContent.slice(0, 800)}` : summary,
      categories,
      now,
      publishedAt,
      marketScope: options?.marketScope,
      defaultCategory: options?.defaultCategory
    });
    const basisLength = (fullContent || summary).split(/\s+/).length;
    const wordCount = Math.max(120, fullContent ? basisLength : basisLength * 4);
    const readMinutes = Math.max(1, Math.min(8, Math.round(wordCount / 180)));
    items.push({
      id: `live-${effectiveSource.toLowerCase().replace(/[^a-z0-9]/g, "")}-${stableHash(url || title)}`,
      title,
      summary,
      ...fullContent ? { fullContent } : {},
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
      feedProvider: `${sourceName} RSS`
    });
  }
  return items;
}
function parseForexFactoryCalendar(rawEvents, now = Date.now()) {
  if (!Array.isArray(rawEvents)) return [];
  const parsed = [];
  for (const row of rawEvents) {
    if (!row || typeof row.title !== "string" || typeof row.date !== "string") continue;
    const timestamp = Date.parse(row.date);
    if (!Number.isFinite(timestamp)) continue;
    const rawImpact = String(row.impact || "").trim().toLowerCase();
    const impact = rawImpact === "high" ? "HIGH" : rawImpact === "medium" ? "MEDIUM" : rawImpact === "holiday" ? "HOLIDAY" : "LOW";
    const country = String(row.country || "USD").trim().toUpperCase();
    const title = row.title.trim();
    parsed.push({
      id: `ff-${country.toLowerCase()}-${stableHash(`${country}|${title}|${row.date}`)}`,
      title,
      country,
      dateIso: row.date,
      timestamp,
      impact,
      isRedFolder: impact === "HIGH",
      forecast: typeof row.forecast === "string" && row.forecast.trim() ? row.forecast.trim() : "\u2014",
      previous: typeof row.previous === "string" && row.previous.trim() ? row.previous.trim() : "\u2014",
      actual: typeof row.actual === "string" && row.actual.trim() ? row.actual.trim() : void 0,
      minutesUntil: Math.round((timestamp - now) / 6e4)
    });
  }
  parsed.sort((a, b) => a.timestamp - b.timestamp);
  return parsed;
}
function mergeAndDeduplicateNews(feeds, limit = 40, options) {
  const seenKeys = /* @__PURE__ */ new Set();
  const combined = [];
  const now = options?.now ?? Date.now();
  const maxAgeMs = options?.maxAgeMs;
  for (const list of feeds) {
    for (const item of list) {
      if (typeof maxAgeMs === "number" && maxAgeMs > 0 && now - item.publishedAt > maxAgeMs) {
        continue;
      }
      const normalizedTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 72);
      const dedupeKey = item.url ? `${normalizedTitle}|${item.url.split("?")[0]}` : normalizedTitle;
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

// src/services/realMarketAnalysisEngine.ts
function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}
function round(val, decimals = 2) {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}
function computeEMA(values, period) {
  if (values.length === 0) return [];
  const k = 2 / (period + 1);
  const ema = [values[0]];
  for (let i = 1; i < values.length; i++) {
    ema.push(values[i] * k + ema[i - 1] * (1 - k));
  }
  return ema;
}
function computeRSI(closes, period = 14) {
  if (closes.length < 2) return 50;
  const effectivePeriod = Math.min(period, closes.length - 1);
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= effectivePeriod; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  let avgGain = gains / effectivePeriod;
  let avgLoss = losses / effectivePeriod;
  for (let i = effectivePeriod + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (effectivePeriod - 1) + g) / effectivePeriod;
    avgLoss = (avgLoss * (effectivePeriod - 1) + l) / effectivePeriod;
  }
  if (avgLoss === 0) return avgGain === 0 ? 50 : 95;
  const rs = avgGain / avgLoss;
  return round(100 - 100 / (1 + rs), 2);
}
function computeMACD(closes) {
  if (closes.length < 2) {
    return { macdLine: 0, signalLine: 0, histogram: 0, crossover: "NONE" };
  }
  const ema12 = computeEMA(closes, 12);
  const ema26 = computeEMA(closes, 26);
  const macdSeries = closes.map((_, i) => ema12[i] - ema26[i]);
  const signalSeries = computeEMA(macdSeries, 9);
  const lastIdx = macdSeries.length - 1;
  const prevIdx = Math.max(0, lastIdx - 1);
  const macdLine = macdSeries[lastIdx];
  const signalLine = signalSeries[lastIdx];
  const histogram = macdLine - signalLine;
  const prevHist = macdSeries[prevIdx] - signalSeries[prevIdx];
  let crossover = "NONE";
  if (prevHist <= 0 && histogram > 0) crossover = "BULLISH_CROSS";
  else if (prevHist >= 0 && histogram < 0) crossover = "BEARISH_CROSS";
  return {
    macdLine: round(macdLine, 6),
    signalLine: round(signalLine, 6),
    histogram: round(histogram, 6),
    crossover
  };
}
function computeBollingerBands(closes, period = 20, stdMult = 2) {
  const slice = closes.slice(-Math.min(period, closes.length));
  if (slice.length === 0) {
    return { upper: 0, middle: 0, lower: 0, bandwidthPct: 0, percentB: 0.5 };
  }
  const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
  const variance = slice.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / slice.length;
  const sd = Math.sqrt(variance);
  const upper = mean + stdMult * sd;
  const lower = Math.max(0, mean - stdMult * sd);
  const lastPrice = slice[slice.length - 1];
  const bandwidthPct = mean > 0 ? (upper - lower) / mean * 100 : 0;
  const percentB = upper > lower ? (lastPrice - lower) / (upper - lower) : 0.5;
  return {
    upper: round(upper, 6),
    middle: round(mean, 6),
    lower: round(lower, 6),
    bandwidthPct: round(bandwidthPct, 2),
    percentB: round(percentB, 3)
  };
}
function computeVWAP(candles) {
  if (candles.length === 0) return 0;
  let pvSum = 0;
  let volSum = 0;
  for (const c of candles) {
    const typical = (c.high + c.low + c.close) / 3;
    const v = Math.max(0, c.volume);
    pvSum += typical * v;
    volSum += v;
  }
  return volSum > 0 ? round(pvSum / volSum, 6) : candles[candles.length - 1].close;
}
function computeATR(candles, period = 14) {
  if (candles.length < 2) return { atr: 0, atrPct: 0 };
  const trs = [];
  for (let i = 1; i < candles.length; i++) {
    const cur = candles[i];
    const prevClose = candles[i - 1].close;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prevClose),
      Math.abs(cur.low - prevClose)
    );
    trs.push(tr);
  }
  const slice = trs.slice(-Math.min(period, trs.length));
  const atr = slice.reduce((a, b) => a + b, 0) / slice.length;
  const lastClose = candles[candles.length - 1].close || 1;
  return {
    atr: round(atr, 6),
    atrPct: round(atr / lastClose * 100, 3)
  };
}
function computeStochastic(candles, kPeriod = 14, dPeriod = 3) {
  if (candles.length < 3) return { k: 50, d: 50 };
  const kValues = [];
  for (let i = Math.max(0, candles.length - dPeriod - 2); i < candles.length; i++) {
    const start = Math.max(0, i - kPeriod + 1);
    const win = candles.slice(start, i + 1);
    const hh = Math.max(...win.map((c) => c.high));
    const ll = Math.min(...win.map((c) => c.low));
    const denom = hh - ll;
    const rawK = denom > 0 ? (candles[i].close - ll) / denom * 100 : 50;
    kValues.push(rawK);
  }
  const k = kValues[kValues.length - 1] ?? 50;
  const dSlice = kValues.slice(-dPeriod);
  const d = dSlice.reduce((a, b) => a + b, 0) / dSlice.length;
  return { k: round(k, 2), d: round(d, 2) };
}
function computeADX(candles, period = 14) {
  if (candles.length < period + 2) return { adx: 20, plusDI: 25, minusDI: 25 };
  let plusDMSum = 0;
  let minusDMSum = 0;
  let trSum = 0;
  const startIdx = Math.max(1, candles.length - period);
  for (let i = startIdx; i < candles.length; i++) {
    const cur = candles[i];
    const prev = candles[i - 1];
    const upMove = cur.high - prev.high;
    const downMove = prev.low - cur.low;
    const plusDM = upMove > downMove && upMove > 0 ? upMove : 0;
    const minusDM = downMove > upMove && downMove > 0 ? downMove : 0;
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );
    plusDMSum += plusDM;
    minusDMSum += minusDM;
    trSum += tr;
  }
  if (trSum <= 0) return { adx: 20, plusDI: 25, minusDI: 25 };
  const plusDI = plusDMSum / trSum * 100;
  const minusDI = minusDMSum / trSum * 100;
  const diSum = plusDI + minusDI;
  const dx = diSum > 0 ? Math.abs(plusDI - minusDI) / diSum * 100 : 20;
  return {
    adx: round(dx, 2),
    plusDI: round(plusDI, 2),
    minusDI: round(minusDI, 2)
  };
}
function computeTechnicalIndicators(candles) {
  if (candles.length === 0) {
    return {
      rsi14: 50,
      macdLine: 0,
      macdSignal: 0,
      macdHistogram: 0,
      macdCrossover: "NONE",
      ema9: 0,
      ema21: 0,
      ema50: 0,
      ema200: 0,
      bollingerUpper: 0,
      bollingerMiddle: 0,
      bollingerLower: 0,
      bollingerBandwidthPct: 0,
      bollingerPercentB: 0.5,
      vwap: 0,
      atr14: 0,
      atrPct: 0,
      stochK: 50,
      stochD: 50,
      adx14: 20,
      volumeRatio: 1,
      score: 0,
      bias: "NEUTRAL",
      signals: ["Waiting for real Binance candles"]
    };
  }
  const closes = candles.map((c) => c.close);
  const price = closes[closes.length - 1];
  const rsi14 = computeRSI(closes, 14);
  const macd = computeMACD(closes);
  const ema9Arr = computeEMA(closes, 9);
  const ema21Arr = computeEMA(closes, 21);
  const ema50Arr = computeEMA(closes, 50);
  const ema200Arr = computeEMA(closes, Math.min(200, closes.length));
  const ema9 = round(ema9Arr[ema9Arr.length - 1], 6);
  const ema21 = round(ema21Arr[ema21Arr.length - 1], 6);
  const ema50 = round(ema50Arr[ema50Arr.length - 1], 6);
  const ema200 = round(ema200Arr[ema200Arr.length - 1], 6);
  const bb = computeBollingerBands(closes, 20, 2);
  const vwap = computeVWAP(candles.slice(-24));
  const atr = computeATR(candles, 14);
  const stoch = computeStochastic(candles, 14, 3);
  const adxInfo = computeADX(candles, 14);
  const volSlice = candles.slice(-21, -1);
  const avgVol = volSlice.length > 0 ? volSlice.reduce((a, c) => a + c.volume, 0) / volSlice.length : candles[candles.length - 1].volume;
  const volumeRatio = avgVol > 0 ? round(candles[candles.length - 1].volume / avgVol, 2) : 1;
  let score = 0;
  const signals = [];
  if (rsi14 <= 30) {
    score += 26;
    signals.push(`RSI(14) at ${rsi14} \u2014 Oversold accumulation zone`);
  } else if (rsi14 <= 42) {
    score += 12;
    signals.push(`RSI(14) at ${rsi14} \u2014 Bullish recovery momentum`);
  } else if (rsi14 >= 72) {
    score -= 26;
    signals.push(`RSI(14) at ${rsi14} \u2014 Overbought profit-taking risk`);
  } else if (rsi14 >= 62) {
    score -= 10;
    signals.push(`RSI(14) at ${rsi14} \u2014 Approaching overbought zone`);
  }
  if (macd.crossover === "BULLISH_CROSS") {
    score += 24;
    signals.push("MACD (12,26,9) Bullish Signal Cross");
  } else if (macd.crossover === "BEARISH_CROSS") {
    score -= 24;
    signals.push("MACD (12,26,9) Bearish Signal Cross");
  } else if (macd.histogram > 0) {
    score += 10;
    signals.push("MACD Histogram positive momentum");
  } else if (macd.histogram < 0) {
    score -= 10;
    signals.push("MACD Histogram negative pressure");
  }
  if (ema9 > ema21 && ema21 > ema50) {
    score += 22;
    signals.push("EMA 9 > 21 > 50 Bullish Golden Stack");
  } else if (ema9 < ema21 && ema21 < ema50) {
    score -= 22;
    signals.push("EMA 9 < 21 < 50 Bearish Trend Stack");
  } else if (ema9 > ema21) {
    score += 10;
    signals.push("Short-term EMA(9) crossed above EMA(21)");
  } else if (ema9 < ema21) {
    score -= 10;
  }
  if (bb.percentB <= 0.08) {
    score += 16;
    signals.push("Price touching Lower Bollinger Band (Bounce zone)");
  } else if (bb.percentB >= 0.95) {
    score -= 16;
    signals.push("Price extended above Upper Bollinger Band");
  }
  if (vwap > 0) {
    if (price > vwap * 1.001) {
      score += 8;
      signals.push("Trading above session VWAP (Buyers in control)");
    } else if (price < vwap * 0.999) {
      score -= 8;
      signals.push("Trading below session VWAP");
    }
  }
  if (stoch.k < 25 && stoch.k > stoch.d) {
    score += 10;
    signals.push(`Stochastic bullish cross in oversold (${stoch.k})`);
  } else if (stoch.k > 80 && stoch.k < stoch.d) {
    score -= 10;
  }
  if (volumeRatio >= 1.5 && candles[candles.length - 1].close >= candles[candles.length - 1].open) {
    score += 8;
    signals.push(`High buying volume surge (${volumeRatio}x average)`);
  } else if (volumeRatio >= 1.5 && candles[candles.length - 1].close < candles[candles.length - 1].open) {
    score -= 8;
    signals.push(`Heavy sell volume (${volumeRatio}x average)`);
  }
  const finalScore = clamp(Math.round(score), -100, 100);
  const bias = finalScore >= 18 ? "BULLISH" : finalScore <= -18 ? "BEARISH" : "NEUTRAL";
  return {
    rsi14,
    macdLine: macd.macdLine,
    macdSignal: macd.signalLine,
    macdHistogram: macd.histogram,
    macdCrossover: macd.crossover,
    ema9,
    ema21,
    ema50,
    ema200,
    bollingerUpper: bb.upper,
    bollingerMiddle: bb.middle,
    bollingerLower: bb.lower,
    bollingerBandwidthPct: bb.bandwidthPct,
    bollingerPercentB: bb.percentB,
    vwap,
    atr14: atr.atr,
    atrPct: atr.atrPct,
    stochK: stoch.k,
    stochD: stoch.d,
    adx14: adxInfo.adx,
    volumeRatio,
    score: finalScore,
    bias,
    signals: signals.slice(0, 5)
  };
}
function detectCandlestickPatterns(candles) {
  if (candles.length < 3) return [];
  const patterns = [];
  const len = candles.length;
  const c2 = candles[len - 3];
  const c1 = candles[len - 2];
  const c0 = candles[len - 1];
  const body = (c) => Math.abs(c.close - c.open);
  const range = (c) => Math.max(1e-9, c.high - c.low);
  const upperWick = (c) => c.high - Math.max(c.open, c.close);
  const lowerWick = (c) => Math.min(c.open, c.close) - c.low;
  const isGreen = (c) => c.close >= c.open;
  const isRed = (c) => c.close < c.open;
  if (isRed(c1) && isGreen(c0) && c0.open <= c1.close && c0.close >= c1.open && body(c0) > body(c1) * 1.05) {
    patterns.push({
      name: "Bullish Engulfing",
      bias: "BULLISH",
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: "Strong green candle completely engulfed prior red candle body \u2014 buyer reversal"
    });
  }
  if (isGreen(c1) && isRed(c0) && c0.open >= c1.close && c0.close <= c1.open && body(c0) > body(c1) * 1.05) {
    patterns.push({
      name: "Bearish Engulfing",
      bias: "BEARISH",
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: "Red candle engulfed prior green candle \u2014 seller dominance at resistance"
    });
  }
  const recentDip = candles.slice(-6, -1).some((c) => c.close < c.open);
  const checkHammer = (candle, idx) => {
    const b = Math.max(range(candle) * 0.05, body(candle));
    if (lowerWick(candle) >= b * 2 && upperWick(candle) <= b * 0.6 && body(candle) / range(candle) < 0.38) {
      if (recentDip) {
        patterns.push({
          name: "Bullish Hammer",
          bias: "BULLISH",
          strength: 2,
          candleIndex: idx,
          price: candle.close,
          description: "Long lower rejection wick absorbed selling pressure near support"
        });
      }
    }
  };
  checkHammer(c0, len - 1);
  checkHammer(c1, len - 2);
  const recentRally = candles.slice(-6, -1).some((c) => c.close > c.open);
  if (recentRally && upperWick(c0) >= Math.max(range(c0) * 0.05, body(c0)) * 2 && lowerWick(c0) <= Math.max(range(c0) * 0.05, body(c0)) * 0.6 && body(c0) / range(c0) < 0.38) {
    patterns.push({
      name: "Shooting Star",
      bias: "BEARISH",
      strength: 2,
      candleIndex: len - 1,
      price: c0.close,
      description: "Long upper wick rejection indicates supply wall overhead"
    });
  }
  if (isRed(c2) && body(c2) / range(c2) > 0.45 && body(c1) / range(c1) < 0.3 && isGreen(c0) && c0.close > (c2.open + c2.close) / 2) {
    patterns.push({
      name: "Morning Star",
      bias: "BULLISH",
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: "Classic 3-candle bottom reversal pattern confirmed"
    });
  }
  if (isGreen(c2) && body(c2) / range(c2) > 0.45 && body(c1) / range(c1) < 0.3 && isRed(c0) && c0.close < (c2.open + c2.close) / 2) {
    patterns.push({
      name: "Evening Star",
      bias: "BEARISH",
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: "3-candle exhaustion top reversal warning"
    });
  }
  if (isGreen(c2) && isGreen(c1) && isGreen(c0) && c1.close > c2.close && c0.close > c1.close && body(c0) / range(c0) > 0.5 && body(c1) / range(c1) > 0.5) {
    patterns.push({
      name: "Three White Soldiers",
      bias: "BULLISH",
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: "Three consecutive strong bullish candles showing institutional buying"
    });
  } else if (isRed(c2) && isRed(c1) && isRed(c0) && c1.close < c2.close && c0.close < c1.close && body(c0) / range(c0) > 0.5 && body(c1) / range(c1) > 0.5) {
    patterns.push({
      name: "Three Black Crows",
      bias: "BEARISH",
      strength: 3,
      candleIndex: len - 1,
      price: c0.close,
      description: "Three consecutive strong bearish candles indicating distribution"
    });
  }
  if (body(c0) / range(c0) <= 0.12) {
    if (lowerWick(c0) > upperWick(c0) * 2.2) {
      patterns.push({
        name: "Dragonfly Doji",
        bias: "BULLISH",
        strength: 2,
        candleIndex: len - 1,
        price: c0.close,
        description: "Open/Close near high after rejecting intraday lows"
      });
    } else if (upperWick(c0) > lowerWick(c0) * 2.2) {
      patterns.push({
        name: "Gravestone Doji",
        bias: "BEARISH",
        strength: 2,
        candleIndex: len - 1,
        price: c0.close,
        description: "Open/Close near low after rejecting higher prices"
      });
    } else {
      patterns.push({
        name: "Doji Indecision",
        bias: "NEUTRAL",
        strength: 1,
        candleIndex: len - 1,
        price: c0.close,
        description: "Market equilibrium between buyers and sellers"
      });
    }
  }
  if (body(c0) / range(c0) >= 0.82 && patterns.length === 0) {
    patterns.push({
      name: isGreen(c0) ? "Bullish Marubozu" : "Bearish Marubozu",
      bias: isGreen(c0) ? "BULLISH" : "BEARISH",
      strength: 2,
      candleIndex: len - 1,
      price: c0.close,
      description: isGreen(c0) ? "Full-body green candle with minimal wicks \u2014 strong buyer conviction" : "Full-body red candle with minimal wicks \u2014 aggressive selling pressure"
    });
  }
  const unique = [];
  const seen = /* @__PURE__ */ new Set();
  for (const p of patterns) {
    if (!seen.has(p.name)) {
      seen.add(p.name);
      unique.push(p);
    }
  }
  return unique;
}
function scoreCandlestickPatterns(patterns) {
  if (patterns.length === 0) return 0;
  let score = 0;
  for (const p of patterns) {
    const weight = p.strength * 20;
    if (p.bias === "BULLISH") score += weight;
    else if (p.bias === "BEARISH") score -= weight;
  }
  return clamp(Math.round(score), -100, 100);
}
function analyzeMarketStructure(candles, orderbook) {
  if (candles.length < 5) {
    return {
      trend: "CONSOLIDATION",
      nearestSupport: candles[candles.length - 1]?.low || 0,
      nearestResistance: candles[candles.length - 1]?.high || 0,
      fib382: 0,
      fib500: 0,
      fib618: 0,
      distanceToSupportPct: 0,
      distanceToResistancePct: 0,
      priceZone: "MID_RANGE",
      orderbookImbalancePct: orderbook?.imbalancePct ?? 0,
      score: 0,
      signals: ["Insufficient candles for swing structure"]
    };
  }
  const window = candles.slice(-50);
  const price = window[window.length - 1].close;
  const swingHigh = Math.max(...window.map((c) => c.high));
  const swingLow = Math.min(...window.map((c) => c.low));
  const diff = Math.max(1e-9, swingHigh - swingLow);
  const half = Math.floor(window.length / 2);
  const firstHalf = window.slice(0, half);
  const secondHalf = window.slice(half);
  const firstHigh = Math.max(...firstHalf.map((c) => c.high));
  const firstLow = Math.min(...firstHalf.map((c) => c.low));
  const secondHigh = Math.max(...secondHalf.map((c) => c.high));
  const secondLow = Math.min(...secondHalf.map((c) => c.low));
  let trend = "CONSOLIDATION";
  if (secondHigh > firstHigh && secondLow >= firstLow * 0.998) {
    trend = "UPTREND";
  } else if (secondLow < firstLow && secondHigh <= firstHigh * 1.002) {
    trend = "DOWNTREND";
  }
  const recentSlice = window.slice(-24);
  const supportCandidates = recentSlice.map((c) => c.low).filter((l) => l < price);
  const resistanceCandidates = recentSlice.map((c) => c.high).filter((h) => h > price);
  const nearestSupport = supportCandidates.length > 0 ? round(Math.max(...supportCandidates.slice(-8)), 6) : round(swingLow, 6);
  const nearestResistance = resistanceCandidates.length > 0 ? round(Math.min(...resistanceCandidates.slice(-8)), 6) : round(swingHigh, 6);
  const fib382 = round(swingHigh - diff * 0.382, 6);
  const fib500 = round(swingHigh - diff * 0.5, 6);
  const fib618 = round(swingHigh - diff * 0.618, 6);
  const distSupportPct = round((price - nearestSupport) / Math.max(1e-9, price) * 100, 2);
  const distResistancePct = round((nearestResistance - price) / Math.max(1e-9, price) * 100, 2);
  let priceZone = "MID_RANGE";
  if (Math.abs(price - fib618) / price <= 0.012) {
    priceZone = "GOLDEN_POCKET_618";
  } else if (distSupportPct <= 1.2) {
    priceZone = "NEAR_SUPPORT";
  } else if (distResistancePct <= 1.2) {
    priceZone = "NEAR_RESISTANCE";
  }
  const obImbalance = orderbook?.imbalancePct ?? 0;
  let score = 0;
  const signals = [];
  if (trend === "UPTREND") {
    score += 25;
    signals.push("Higher Highs & Higher Lows structure (UPTREND)");
  } else if (trend === "DOWNTREND") {
    score -= 25;
    signals.push("Lower Highs & Lower Lows structure (DOWNTREND)");
  } else {
    signals.push("Range-bound consolidation structure");
  }
  if (priceZone === "GOLDEN_POCKET_618") {
    score += 25;
    signals.push("Price holding 61.8% Fibonacci Golden Pocket support");
  } else if (priceZone === "NEAR_SUPPORT") {
    score += 22;
    signals.push(`Near swing support (${distSupportPct}% cushion)`);
  } else if (priceZone === "NEAR_RESISTANCE") {
    score -= 18;
    signals.push(`Testing overhead resistance (${distResistancePct}% away)`);
  }
  if (obImbalance >= 12) {
    score += 22;
    signals.push(`Strong L2 Orderbook Bid Wall (+${round(obImbalance, 1)}% buyer depth)`);
  } else if (obImbalance <= -12) {
    score -= 22;
    signals.push(`Heavy L2 Orderbook Ask Wall (${round(obImbalance, 1)}% sell pressure)`);
  }
  return {
    trend,
    nearestSupport,
    nearestResistance,
    fib382,
    fib500,
    fib618,
    distanceToSupportPct: distSupportPct,
    distanceToResistancePct: distResistancePct,
    priceZone,
    orderbookImbalancePct: round(obImbalance, 2),
    score: clamp(Math.round(score), -100, 100),
    signals: signals.slice(0, 4)
  };
}
function scoreFundamentals(fundamentals) {
  if (!fundamentals || fundamentals.source === "UNAVAILABLE" || fundamentals.marketCapUsd <= 0) {
    return { score: 0, signals: ["Fundamental metrics syncing from CoinGecko"] };
  }
  let score = 0;
  const signals = [];
  if (fundamentals.volumeToMcapRatioPct >= 4) {
    score += 22;
    signals.push(`High organic liquidity (${round(fundamentals.volumeToMcapRatioPct, 1)}% Vol/MCap)`);
  } else if (fundamentals.volumeToMcapRatioPct >= 1.5) {
    score += 10;
    signals.push(`Healthy Vol/MCap turnover (${round(fundamentals.volumeToMcapRatioPct, 1)}%)`);
  } else {
    score -= 10;
    signals.push(`Thin 24h turnover (${round(fundamentals.volumeToMcapRatioPct, 1)}% Vol/MCap)`);
  }
  if (fundamentals.fullyDilutedValuationUsd > 0) {
    const floatRatio = fundamentals.marketCapUsd / fundamentals.fullyDilutedValuationUsd;
    if (floatRatio >= 0.75) {
      score += 18;
      signals.push(`Low unlock dilution risk (${round(floatRatio * 100, 0)}% circulating)`);
    } else if (floatRatio < 0.35) {
      score -= 15;
      signals.push(`High FDV overhang (${round(floatRatio * 100, 0)}% unlocked)`);
    }
  }
  if (fundamentals.marketCapRank && fundamentals.marketCapRank <= 15) {
    score += 15;
    signals.push(`Top #${fundamentals.marketCapRank} institutional-grade asset`);
  }
  if (fundamentals.athChangePct <= -20 && fundamentals.athChangePct >= -75) {
    score += 12;
    signals.push(`Trading ${round(Math.abs(fundamentals.athChangePct), 1)}% below ATH (value zone)`);
  } else if (fundamentals.athChangePct > -2) {
    score -= 5;
    signals.push("Near All-Time High price discovery resistance");
  }
  if (fundamentals.priceChange7dPct > 3 && fundamentals.priceChange30dPct > 0) {
    score += 12;
    signals.push(`Positive 7d (+${round(fundamentals.priceChange7dPct, 1)}%) & 30d momentum`);
  } else if (fundamentals.priceChange7dPct < -12) {
    score -= 10;
    signals.push(`Weekly drawdown (${round(fundamentals.priceChange7dPct, 1)}%)`);
  }
  return {
    score: clamp(Math.round(score), -100, 100),
    signals: signals.slice(0, 4)
  };
}
function scoreInstitutionalSentiment(institutional) {
  if (!institutional || institutional.source === "UNAVAILABLE") {
    return { score: 0, signals: ["Institutional derivatives sentiment loading"] };
  }
  let score = 0;
  const signals = [];
  if (institutional.topTraderPositionRatio >= 1.25) {
    score += 28;
    signals.push(
      `Whale Positions ${round(institutional.topTraderPositionLongPct, 1)}% Long (Ratio ${round(institutional.topTraderPositionRatio, 2)})`
    );
  } else if (institutional.topTraderPositionRatio <= 0.85) {
    score -= 28;
    signals.push(
      `Whale Positions ${round(institutional.topTraderPositionShortPct, 1)}% Short (Ratio ${round(institutional.topTraderPositionRatio, 2)})`
    );
  } else {
    signals.push(`Whale Position Ratio balanced (${round(institutional.topTraderPositionRatio, 2)})`);
  }
  if (institutional.smartMoneyDivergence >= 0.18) {
    score += 22;
    signals.push(`Smart-Money Bullish Divergence (+${round(institutional.smartMoneyDivergence, 2)} vs retail)`);
  } else if (institutional.smartMoneyDivergence <= -0.18) {
    score -= 20;
    signals.push(`Retail FOMO overcrowding (${round(institutional.smartMoneyDivergence, 2)} divergence)`);
  }
  if (institutional.takerBuySellRatio >= 1.08) {
    score += 18;
    signals.push(`Aggressive Taker Buying (${round(institutional.takerBuySellRatio, 2)}x buy/sell)`);
  } else if (institutional.takerBuySellRatio <= 0.92) {
    score -= 18;
    signals.push(`Aggressive Taker Selling (${round(institutional.takerBuySellRatio, 2)}x buy/sell)`);
  }
  if (institutional.fundingRatePct < -0.01) {
    score += 12;
    signals.push(`Negative funding (${round(institutional.fundingRatePct, 4)}%) \u2014 short-squeeze potential`);
  } else if (institutional.fundingRatePct > 0.05) {
    score -= 14;
    signals.push(`Overheated funding rate (+${round(institutional.fundingRatePct, 4)}%)`);
  }
  if (institutional.fearGreedValue <= 25) {
    score += 14;
    signals.push(`Fear & Greed ${institutional.fearGreedValue} (${institutional.fearGreedClassification}) \u2014 institutional accumulation zone`);
  } else if (institutional.fearGreedValue >= 78) {
    score -= 14;
    signals.push(`Fear & Greed ${institutional.fearGreedValue} (${institutional.fearGreedClassification}) \u2014 elevated greed caution`);
  }
  return {
    score: clamp(Math.round(score), -100, 100),
    signals: signals.slice(0, 5)
  };
}
function analyzeRealMarket(params) {
  const {
    symbol,
    timeframe = "1h",
    candles,
    orderbook = null,
    fundamentals = null,
    institutional = null
  } = params;
  const indicators = computeTechnicalIndicators(candles);
  const candlestickPatterns = detectCandlestickPatterns(candles);
  const candlestickScore = scoreCandlestickPatterns(candlestickPatterns);
  const technicalStructure = analyzeMarketStructure(candles, orderbook);
  const fundamentalEval = scoreFundamentals(fundamentals);
  const institutionalEval = scoreInstitutionalSentiment(institutional);
  const weightedScore = indicators.score * 0.3 + candlestickScore * 0.15 + technicalStructure.score * 0.25 + fundamentalEval.score * 0.1 + institutionalEval.score * 0.2;
  const overallScore = clamp(Math.round(weightedScore), -100, 100);
  const activeFeeds = (candles.length >= 20 ? 1 : 0) + (orderbook?.source === "BINANCE_LIVE" ? 1 : 0) + (fundamentals?.source === "COINGECKO_LIVE" ? 1 : 0) + (institutional?.source === "BINANCE_FUTURES_LIVE" ? 1 : 0);
  const dataCompletenessBonus = activeFeeds * 8;
  const confidence = clamp(Math.round(Math.abs(overallScore) * 0.72 + dataCompletenessBonus), 10, 99);
  let verdict = "NEUTRAL";
  if (overallScore >= 42) verdict = "STRONG_BUY";
  else if (overallScore >= 18) verdict = "BUY";
  else if (overallScore <= -42) verdict = "STRONG_SELL";
  else if (overallScore <= -18) verdict = "SELL";
  const reasons = [
    ...indicators.signals.slice(0, 2),
    ...candlestickPatterns.length > 0 ? [`Candlestick: ${candlestickPatterns[0].name} (${candlestickPatterns[0].bias})`] : [],
    ...technicalStructure.signals.slice(0, 1),
    ...fundamentalEval.signals.slice(0, 1),
    ...institutionalEval.signals.slice(0, 2)
  ];
  const currentPrice = candles.length > 0 ? candles[candles.length - 1].close : 0;
  return {
    symbol,
    timeframe,
    currentPrice,
    analyzedAt: Date.now(),
    candleCount: candles.length,
    indicators,
    candlestickPatterns,
    candlestickScore,
    technicalStructure,
    fundamentals,
    fundamentalScore: fundamentalEval.score,
    fundamentalSignals: fundamentalEval.signals,
    institutional,
    institutionalScore: institutionalEval.score,
    institutionalSignals: institutionalEval.signals,
    overallScore,
    confidence,
    verdict,
    reasons: reasons.slice(0, 6)
  };
}

// src/services/realMarketFeedService.ts
var DEFAULT_ORDER_BOOK_MAX_AGE_MS = 6e4;
var MAX_FUTURE_CLOCK_SKEW_MS = 3e4;
function calculateOrderBookSpread(bestBid, bestAsk) {
  if (!Number.isFinite(bestBid) || !Number.isFinite(bestAsk) || bestBid <= 0 || bestAsk <= 0 || bestAsk <= bestBid) {
    return { spread: 0, midPrice: 0, spreadPct: 0 };
  }
  const spread = bestAsk - bestBid;
  const midPrice = (bestAsk + bestBid) / 2;
  const spreadPct = midPrice > 0 ? spread / midPrice * 100 : 0;
  return { spread, midPrice, spreadPct };
}
function validateOrderBookSnapshot(orderBook, nowMs = Date.now(), maxAgeMs = DEFAULT_ORDER_BOOK_MAX_AGE_MS) {
  if (!orderBook) {
    return { valid: false, reason: "Live Binance Spot order book is unavailable." };
  }
  if (orderBook.source !== "BINANCE_LIVE") {
    return { valid: false, reason: `Order book source "${orderBook.source}" is not live Binance Spot data.` };
  }
  if (!Number.isFinite(orderBook.timestamp) || orderBook.timestamp <= 0) {
    return { valid: false, reason: "Order book timestamp is invalid or missing." };
  }
  const ageMs = nowMs - orderBook.timestamp;
  if (ageMs > maxAgeMs) {
    return {
      valid: false,
      reason: `Stale order book rejected (${Math.round(ageMs / 1e3)}s old > ${Math.round(maxAgeMs / 1e3)}s max age).`
    };
  }
  if (orderBook.timestamp - nowMs > MAX_FUTURE_CLOCK_SKEW_MS) {
    return { valid: false, reason: "Order book timestamp is abnormally far in the future." };
  }
  if (!Array.isArray(orderBook.bids) || orderBook.bids.length === 0 || !Array.isArray(orderBook.asks) || orderBook.asks.length === 0) {
    return { valid: false, reason: "Invalid order book: bids or asks depth is empty." };
  }
  for (let i = 0; i < orderBook.bids.length; i++) {
    const lvl = orderBook.bids[i];
    if (!lvl || !Number.isFinite(lvl.price) || lvl.price <= 0 || !Number.isFinite(lvl.quantity) || lvl.quantity <= 0) {
      return { valid: false, reason: "Invalid order book: non-positive or NaN bid level." };
    }
    if (i > 0 && lvl.price > orderBook.bids[i - 1].price + 1e-12) {
      return { valid: false, reason: "Invalid order book: bids are not ordered from highest to lowest." };
    }
  }
  for (let i = 0; i < orderBook.asks.length; i++) {
    const lvl = orderBook.asks[i];
    if (!lvl || !Number.isFinite(lvl.price) || lvl.price <= 0 || !Number.isFinite(lvl.quantity) || lvl.quantity <= 0) {
      return { valid: false, reason: "Invalid order book: non-positive or NaN ask level." };
    }
    if (i > 0 && lvl.price < orderBook.asks[i - 1].price - 1e-12) {
      return { valid: false, reason: "Invalid order book: asks are not ordered from lowest to highest." };
    }
  }
  const topBid = orderBook.bids[0].price;
  const topAsk = orderBook.asks[0].price;
  if (!(topAsk > topBid)) {
    return {
      valid: false,
      reason: `Invalid crossed order book rejected (bestBid ${topBid} >= bestAsk ${topAsk}).`
    };
  }
  const { spread, midPrice, spreadPct } = calculateOrderBookSpread(topBid, topAsk);
  return { valid: true, spread, midPrice, spreadPct };
}
function validateBookTickerQuote(quote, nowMs = Date.now(), maxAgeMs = DEFAULT_ORDER_BOOK_MAX_AGE_MS) {
  if (!quote) {
    return { valid: false, reason: "Binance Spot bookTicker quote is unavailable." };
  }
  if (quote.source !== "BINANCE_LIVE") {
    return { valid: false, reason: "BookTicker quote is not from live Binance Spot feed." };
  }
  if (!Number.isFinite(quote.timestamp) || quote.timestamp <= 0) {
    return { valid: false, reason: "BookTicker timestamp is invalid." };
  }
  if (nowMs - quote.timestamp > maxAgeMs) {
    return { valid: false, reason: "BookTicker quote is stale." };
  }
  if (!Number.isFinite(quote.bidPrice) || quote.bidPrice <= 0 || !Number.isFinite(quote.askPrice) || quote.askPrice <= 0 || !Number.isFinite(quote.bidQty) || quote.bidQty <= 0 || !Number.isFinite(quote.askQty) || quote.askQty <= 0 || quote.askPrice <= quote.bidPrice) {
    return { valid: false, reason: "Invalid or crossed Binance Spot bookTicker prices/quantities." };
  }
  const { spread, midPrice, spreadPct } = calculateOrderBookSpread(quote.bidPrice, quote.askPrice);
  return { valid: true, spread, midPrice, spreadPct };
}

// src/services/walletAccountingEngine.ts
var SPOT_FEE_RATE = 1e-3;
var INTERNAL_SCALE_DECIMALS = 8;
var SCALE = 100000000n;
var ZERO_TOLERANCE = 1e-8;
var txSeq = 0;
function createTxId(prefix = "tx") {
  txSeq += 1;
  return `${prefix}_${Date.now()}_${txSeq.toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
}
function toScaled(value) {
  if (!Number.isFinite(value) || value === 0) return 0n;
  const fixedStr = value.toFixed(INTERNAL_SCALE_DECIMALS);
  const negative = fixedStr.startsWith("-");
  const unsigned = negative ? fixedStr.slice(1) : fixedStr;
  const [wholePart = "0", fracPart = ""] = unsigned.split(".");
  const paddedFrac = fracPart.padEnd(INTERNAL_SCALE_DECIMALS, "0").slice(0, INTERNAL_SCALE_DECIMALS);
  const raw = BigInt(wholePart || "0") * SCALE + BigInt(paddedFrac || "0");
  return negative ? -raw : raw;
}
function fromScaled(scaled, decimals = INTERNAL_SCALE_DECIMALS) {
  if (scaled === 0n) return 0;
  const clampedDecimals = Math.max(0, Math.min(INTERNAL_SCALE_DECIMALS, decimals));
  let working = scaled;
  if (clampedDecimals < INTERNAL_SCALE_DECIMALS) {
    const factor = 10n ** BigInt(INTERNAL_SCALE_DECIMALS - clampedDecimals);
    const half = factor / 2n;
    working = working >= 0n ? (working + half) / factor * factor : (working - half) / factor * factor;
  }
  const negative = working < 0n;
  const abs = negative ? -working : working;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(INTERNAL_SCALE_DECIMALS, "0");
  const str = `${negative ? "-" : ""}${whole.toString()}.${frac}`;
  const num = Number(str);
  return Object.is(num, -0) ? 0 : num;
}
function roundDec(value, decimals = INTERNAL_SCALE_DECIMALS) {
  return fromScaled(toScaled(value), decimals);
}
function addDec(a, b, decimals = INTERNAL_SCALE_DECIMALS) {
  return fromScaled(toScaled(a) + toScaled(b), decimals);
}
function subDec(a, b, decimals = INTERNAL_SCALE_DECIMALS) {
  return fromScaled(toScaled(a) - toScaled(b), decimals);
}
function mulDec(a, b, decimals = INTERNAL_SCALE_DECIMALS) {
  const aS = toScaled(a);
  const bS = toScaled(b);
  if (aS === 0n || bS === 0n) return 0;
  const prod = aS * bS;
  const half = SCALE / 2n;
  const rounded = prod >= 0n ? (prod + half) / SCALE : (prod - half) / SCALE;
  return fromScaled(rounded, decimals);
}
function divDec(a, b, decimals = INTERNAL_SCALE_DECIMALS) {
  const aS = toScaled(a);
  const bS = toScaled(b);
  if (bS === 0n || aS === 0n) return 0;
  const neg = aS < 0n !== bS < 0n;
  const num = (aS < 0n ? -aS : aS) * SCALE;
  const den = bS < 0n ? -bS : bS;
  const half = den / 2n;
  const q = (num + half) / den;
  return fromScaled(neg ? -q : q, decimals);
}
function formatCurrency(value, decimals = 2) {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}
var KNOWN_PAIR_SPECS = {
  "BTC/USDT": { priceDecimals: 2, qtyDecimals: 6, stepSize: 1e-6, minQty: 1e-5, minNotional: 5 },
  "ETH/USDT": { priceDecimals: 2, qtyDecimals: 5, stepSize: 1e-5, minQty: 1e-4, minNotional: 5 },
  "SOL/USDT": { priceDecimals: 2, qtyDecimals: 3, stepSize: 1e-3, minQty: 0.01, minNotional: 5 },
  "BNB/USDT": { priceDecimals: 2, qtyDecimals: 3, stepSize: 1e-3, minQty: 5e-3, minNotional: 5 },
  "XRP/USDT": { priceDecimals: 4, qtyDecimals: 2, stepSize: 0.01, minQty: 1, minNotional: 5 },
  "ADA/USDT": { priceDecimals: 4, qtyDecimals: 2, stepSize: 0.01, minQty: 1, minNotional: 5 },
  "DOGE/USDT": { priceDecimals: 6, qtyDecimals: 2, stepSize: 0.01, minQty: 1, minNotional: 5 }
};
function getPairPrecisionSpec(symbol, referencePrice = 100) {
  const upper = (symbol || "BTC/USDT").toUpperCase();
  const [baseAsset = "BTC", quoteAsset = "USDT"] = upper.split("/");
  const known = KNOWN_PAIR_SPECS[upper];
  if (known) {
    return { symbol: upper, baseAsset, quoteAsset, ...known };
  }
  const priceDecimals = referencePrice < 0.1 ? 6 : referencePrice < 10 ? 4 : 2;
  const qtyDecimals = referencePrice >= 1e3 ? 6 : referencePrice >= 10 ? 4 : 2;
  const stepSize = Number((10 ** -qtyDecimals).toFixed(qtyDecimals));
  return {
    symbol: upper,
    baseAsset,
    quoteAsset,
    priceDecimals,
    qtyDecimals,
    stepSize,
    minQty: stepSize,
    minNotional: 5
  };
}
function normalizeSpotAssetBalance(asset, bal, updatedAt = (/* @__PURE__ */ new Date()).toISOString()) {
  const sym = (bal?.asset || asset || "BTC").toUpperCase();
  const freeQuantity = roundDec(Math.max(0, bal?.freeQuantity ?? bal?.available ?? 0), 8);
  const lockedQuantity = roundDec(Math.max(0, bal?.lockedQuantity ?? bal?.reserved ?? 0), 8);
  const totalQuantity = addDec(freeQuantity, lockedQuantity, 8);
  const averageCostBasis = totalQuantity > ZERO_TOLERANCE ? roundDec(Math.max(0, bal?.averageCostBasis ?? bal?.averageCost ?? 0), 8) : 0;
  const remainingEntryFee = totalQuantity > ZERO_TOLERANCE ? roundDec(Math.max(0, bal?.remainingEntryFee ?? 0), 8) : 0;
  return {
    asset: sym,
    freeQuantity,
    lockedQuantity,
    totalQuantity,
    averageCostBasis,
    remainingEntryFee,
    updatedAt: bal?.updatedAt || updatedAt,
    // Keep Phase 1 fields mirrored in sync
    available: freeQuantity,
    reserved: lockedQuantity,
    averageCost: averageCostBasis > ZERO_TOLERANCE ? averageCostBasis : void 0
  };
}
function normalizeHoldingsRecord(holdings, updatedAt) {
  const out = {};
  if (!holdings) return out;
  for (const [key, val] of Object.entries(holdings)) {
    if (!val) continue;
    const sym = (val.asset || key).toUpperCase();
    const normalized = normalizeSpotAssetBalance(sym, val, updatedAt);
    if ((normalized.totalQuantity ?? 0) > ZERO_TOLERANCE || (normalized.remainingEntryFee ?? 0) > ZERO_TOLERANCE) {
      out[sym] = normalized;
    }
  }
  return out;
}
function cloneWalletHoldings(holdings) {
  const out = {};
  if (!holdings) return out;
  for (const [k, v] of Object.entries(holdings)) {
    if (!v) continue;
    const sym = (v.asset || k).toUpperCase();
    out[sym] = normalizeSpotAssetBalance(sym, v, v.updatedAt);
  }
  return out;
}
function applyBuyToHoldingsRecord(holdings, baseAsset, quantity, entryPrice, entryFee = 0, updatedAt = (/* @__PURE__ */ new Date()).toISOString()) {
  const sym = baseAsset.toUpperCase();
  const next = cloneWalletHoldings(holdings);
  const safeQty = roundDec(Math.max(0, quantity), 8);
  const safePrice = roundDec(Math.max(0, entryPrice), 8);
  const safeFee = roundDec(Math.max(0, entryFee), 8);
  if (safeQty <= ZERO_TOLERANCE || safePrice <= ZERO_TOLERANCE) return next;
  const prev = next[sym] ? normalizeSpotAssetBalance(sym, next[sym], updatedAt) : normalizeSpotAssetBalance(sym, null, updatedAt);
  const prevTotalQty = prev.totalQuantity ?? addDec(prev.available, prev.reserved, 8);
  const prevAvgCost = prev.averageCostBasis ?? prev.averageCost ?? 0;
  const prevCostSum = mulDec(prevTotalQty, prevAvgCost > 0 ? prevAvgCost : safePrice, 8);
  const addedCost = mulDec(safeQty, safePrice, 8);
  const nextTotalQty = addDec(prevTotalQty, safeQty, 8);
  const nextAvgCost = nextTotalQty > ZERO_TOLERANCE ? divDec(addDec(prevCostSum, addedCost, 8), nextTotalQty, 8) : 0;
  const nextFree = addDec(prev.freeQuantity ?? prev.available, safeQty, 8);
  const nextLocked = prev.lockedQuantity ?? prev.reserved;
  const nextFeePool = addDec(prev.remainingEntryFee ?? 0, safeFee, 8);
  next[sym] = {
    asset: sym,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: nextTotalQty,
    averageCostBasis: nextAvgCost,
    remainingEntryFee: nextFeePool,
    updatedAt,
    available: nextFree,
    reserved: nextLocked,
    averageCost: nextAvgCost > ZERO_TOLERANCE ? nextAvgCost : void 0
  };
  return next;
}
function applySellToHoldingsRecord(holdings, baseAsset, quantity, exitPrice, exitFee = 0, fromReserved = false, updatedAt = (/* @__PURE__ */ new Date()).toISOString(), fallbackEntryFeeOverride) {
  const sym = baseAsset.toUpperCase();
  const next = cloneWalletHoldings(holdings);
  const current = next[sym] ? normalizeSpotAssetBalance(sym, next[sym], updatedAt) : normalizeSpotAssetBalance(sym, null, updatedAt);
  const safeQty = roundDec(Math.max(0, quantity), 8);
  const freeBefore = current.freeQuantity ?? current.available;
  const lockedBefore = current.lockedQuantity ?? current.reserved;
  const totalBefore = current.totalQuantity ?? addDec(freeBefore, lockedBefore, 8);
  const avgCostBefore = current.averageCostBasis ?? current.averageCost ?? 0;
  const maxSellable = fromReserved ? totalBefore : freeBefore;
  if (safeQty <= ZERO_TOLERANCE) {
    return {
      ok: false,
      holdings: next,
      reason: `Rejected ${sym} Spot SELL: quantity must be positive.`,
      soldQuantity: 0,
      averageCostBasis: avgCostBefore,
      allocatedEntryFee: 0,
      grossRealizedPnl: 0,
      netRealizedPnl: 0
    };
  }
  if (safeQty > maxSellable + ZERO_TOLERANCE) {
    return {
      ok: false,
      holdings: next,
      reason: `Rejected ${sym} Spot SELL: requested ${safeQty} ${sym} exceeds available holdings (${maxSellable} ${sym}).`,
      soldQuantity: 0,
      averageCostBasis: avgCostBefore,
      allocatedEntryFee: 0,
      grossRealizedPnl: 0,
      netRealizedPnl: 0
    };
  }
  let remainingToDeduct = safeQty;
  let nextLocked = lockedBefore;
  let nextFree = freeBefore;
  if (fromReserved && nextLocked > ZERO_TOLERANCE) {
    const takeLocked = Math.min(nextLocked, remainingToDeduct);
    nextLocked = subDec(nextLocked, takeLocked, 8);
    remainingToDeduct = subDec(remainingToDeduct, takeLocked, 8);
  }
  if (remainingToDeduct > ZERO_TOLERANCE) {
    if (remainingToDeduct > nextFree + ZERO_TOLERANCE) {
      return {
        ok: false,
        holdings: cloneWalletHoldings(holdings),
        reason: `Rejected ${sym} Spot SELL: insufficient free ${sym} balance (${nextFree} ${sym}).`,
        soldQuantity: 0,
        averageCostBasis: avgCostBefore,
        allocatedEntryFee: 0,
        grossRealizedPnl: 0,
        netRealizedPnl: 0
      };
    }
    nextFree = Math.max(0, subDec(nextFree, remainingToDeduct, 8));
  }
  const nextTotal = addDec(nextFree, nextLocked, 8);
  const feePoolBefore = current.remainingEntryFee ?? 0;
  let allocatedEntryFee = 0;
  if (feePoolBefore > ZERO_TOLERANCE && totalBefore > ZERO_TOLERANCE) {
    if (nextTotal <= ZERO_TOLERANCE) {
      allocatedEntryFee = feePoolBefore;
    } else {
      const ratio = divDec(safeQty, totalBefore, 8);
      allocatedEntryFee = mulDec(feePoolBefore, ratio, 8);
    }
  } else if (typeof fallbackEntryFeeOverride === "number" && fallbackEntryFeeOverride > 0) {
    allocatedEntryFee = roundDec(fallbackEntryFeeOverride, 8);
  }
  const nextFeePool = nextTotal > ZERO_TOLERANCE ? Math.max(0, subDec(feePoolBefore, allocatedEntryFee, 8)) : 0;
  const priceDiff = subDec(exitPrice, avgCostBefore > 0 ? avgCostBefore : exitPrice, 8);
  const grossRealizedPnl = mulDec(priceDiff, safeQty, 8);
  const netRealizedPnl = subDec(subDec(grossRealizedPnl, allocatedEntryFee, 8), exitFee, 8);
  const nextAvgCost = nextTotal > ZERO_TOLERANCE ? avgCostBefore : 0;
  next[sym] = {
    asset: sym,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: nextTotal,
    averageCostBasis: nextAvgCost,
    remainingEntryFee: nextFeePool,
    updatedAt,
    available: nextFree,
    reserved: nextLocked,
    averageCost: nextAvgCost > ZERO_TOLERANCE ? nextAvgCost : void 0
  };
  return {
    ok: true,
    holdings: next,
    soldQuantity: safeQty,
    averageCostBasis: avgCostBefore,
    allocatedEntryFee,
    grossRealizedPnl,
    netRealizedPnl
  };
}
function bootstrapWalletAccount(params) {
  const nowIso = (params.now || /* @__PURE__ */ new Date()).toISOString();
  if (params.existingWallet) {
    const w = params.existingWallet;
    const availableUsdt = roundDec(Math.max(0, w.availableUsdt), 8);
    const reservedUsdt = roundDec(Math.max(0, w.reservedUsdt), 8);
    return {
      ...w,
      mode: params.mode,
      availableUsdt,
      reservedUsdt,
      totalCash: addDec(availableUsdt, reservedUsdt, 8),
      holdings: normalizeHoldingsRecord(w.holdings, w.updatedAt || nowIso),
      cashReservations: { ...w.cashReservations || {} },
      ledger: [...w.ledger || []],
      appliedTransactionKeys: [...w.appliedTransactionKeys || []]
    };
  }
  const safeCurrent = roundDec(Math.max(0, params.currentBalance), 8);
  const safeInitial = roundDec(Math.max(0, params.initialDeposit), 8);
  return {
    mode: params.mode,
    initialDeposit: safeInitial,
    preLedgerBaselineCash: safeCurrent,
    availableUsdt: safeCurrent,
    reservedUsdt: 0,
    totalCash: safeCurrent,
    realizedPnl: 0,
    totalFeesPaid: 0,
    holdings: normalizeHoldingsRecord(params.existingHoldings, nowIso),
    cashReservations: {},
    ledger: [],
    appliedTransactionKeys: [],
    createdAt: nowIso,
    updatedAt: nowIso
  };
}
function cloneWalletAccount(wallet) {
  return {
    ...wallet,
    holdings: cloneWalletHoldings(wallet.holdings),
    cashReservations: { ...wallet.cashReservations },
    ledger: [...wallet.ledger],
    appliedTransactionKeys: [...wallet.appliedTransactionKeys]
  };
}
function getBotCommittedCapital(botId, wallet, bot, excludeOrderId) {
  let reservedByBot = 0;
  for (const res of Object.values(wallet.cashReservations || {})) {
    if (res.botId === botId && res.orderId !== excludeOrderId) {
      reservedByBot = addDec(reservedByBot, res.amount, 8);
    }
  }
  const openPosCost = bot?.openPosition && bot.openPosition.quantity > ZERO_TOLERANCE ? addDec(bot.openPosition.entryTotal || 0, bot.openPosition.entryFee || 0, 8) : 0;
  return addDec(reservedByBot, openPosCost, 8);
}
function getBotRemainingCapital(bot, wallet, excludeOrderId) {
  const allocated = roundDec(Math.max(0, bot.config?.investmentAmount ?? 0), 8);
  const committed = getBotCommittedCapital(bot.id, wallet, bot, excludeOrderId);
  return Math.max(0, subDec(allocated, committed, 8));
}
function compactWalletLedgerForStorage(wallet, maxRecentEntries = 400, maxIdempotencyKeys = 1e3) {
  const ledgerLen = wallet.ledger?.length ?? 0;
  const keysLen = wallet.appliedTransactionKeys?.length ?? 0;
  if (ledgerLen <= maxRecentEntries && keysLen <= maxIdempotencyKeys) {
    return wallet;
  }
  let nextLedger = wallet.ledger || [];
  let nextPreLedgerBaseline = wallet.preLedgerBaselineCash;
  if (maxRecentEntries <= 0) {
    nextLedger = [];
    nextPreLedgerBaseline = roundDec(wallet.totalCash, 8);
  } else if (ledgerLen > maxRecentEntries) {
    const keepRecent = Math.max(1, maxRecentEntries - 2);
    const cutoff = Math.max(0, ledgerLen - keepRecent);
    const head = nextLedger.slice(0, cutoff);
    const tail = nextLedger.slice(cutoff);
    let headHadInitial = false;
    let headCashSum = 0;
    let headRealizedPnl = 0;
    let headFees = 0;
    for (const tx of head) {
      if (tx.type === "INITIAL_DEPOSIT") headHadInitial = true;
      headCashSum = addDec(headCashSum, tx.cashDelta || 0, 8);
      if (tx.type === "REALIZED_PNL" && typeof tx.realizedPnl === "number") {
        headRealizedPnl = addDec(headRealizedPnl, tx.realizedPnl, 8);
      }
      if (typeof tx.fee === "number") {
        headFees = addDec(headFees, tx.fee, 8);
      }
    }
    const lastHead = head[head.length - 1];
    const carryTs = lastHead?.timestamp || wallet.createdAt || (/* @__PURE__ */ new Date()).toISOString();
    const carryEntry = {
      txId: lastHead?.txId || createTxId("tx_carry"),
      idempotencyKey: `carry:${wallet.mode}:${cutoff}:${carryTs}`,
      timestamp: carryTs,
      mode: wallet.mode,
      type: headHadInitial ? "INITIAL_DEPOSIT" : "BALANCE_ADJUSTMENT",
      asset: "USDT",
      cashDelta: headCashSum,
      availableCashDelta: headCashSum,
      reservedCashDelta: 0,
      assetDelta: 0,
      freeAssetDelta: 0,
      lockedAssetDelta: 0,
      fee: headFees > 0 ? headFees : void 0,
      realizedPnl: !headHadInitial && headRealizedPnl !== 0 ? headRealizedPnl : void 0,
      balanceAfter: lastHead?.balanceAfter ?? headCashSum,
      availableAfter: lastHead?.availableAfter ?? headCashSum,
      reservedAfter: lastHead?.reservedAfter ?? 0,
      note: `Compacted ${head.length} earlier ledger entries (carry-forward)`
    };
    const compactedHead = [carryEntry];
    if (headHadInitial && Math.abs(headRealizedPnl) > ZERO_TOLERANCE) {
      compactedHead.push({
        txId: createTxId("tx_carry_pnl"),
        idempotencyKey: `carry_pnl:${wallet.mode}:${cutoff}:${carryTs}`,
        timestamp: carryTs,
        mode: wallet.mode,
        type: "REALIZED_PNL",
        asset: "USDT",
        cashDelta: 0,
        availableCashDelta: 0,
        reservedCashDelta: 0,
        assetDelta: 0,
        freeAssetDelta: 0,
        lockedAssetDelta: 0,
        realizedPnl: headRealizedPnl,
        balanceAfter: carryEntry.balanceAfter,
        availableAfter: carryEntry.availableAfter,
        reservedAfter: carryEntry.reservedAfter,
        note: `Compacted cumulative realized PnL summary`
      });
    }
    nextLedger = [...compactedHead, ...tail];
  }
  const nextKeys = keysLen > maxIdempotencyKeys ? (wallet.appliedTransactionKeys || []).slice(-maxIdempotencyKeys) : wallet.appliedTransactionKeys || [];
  return {
    ...wallet,
    preLedgerBaselineCash: nextPreLedgerBaseline,
    ledger: nextLedger,
    appliedTransactionKeys: nextKeys
  };
}
function appendEntriesAndMarkKey(wallet, entries, idempotencyKey, nowIso) {
  const applied = new Set(wallet.appliedTransactionKeys);
  applied.add(idempotencyKey);
  const updated = {
    ...wallet,
    ledger: [...wallet.ledger, ...entries],
    appliedTransactionKeys: Array.from(applied),
    updatedAt: nowIso
  };
  return updated.ledger.length > 800 || updated.appliedTransactionKeys.length > 1500 ? compactWalletLedgerForStorage(updated, 450, 1e3) : updated;
}
function reserveBuyOrderCash(wallet, params) {
  const nowIso = (params.now || /* @__PURE__ */ new Date()).toISOString();
  const idKey = params.idempotencyKey || `buy_reserve:${params.orderId}`;
  if (wallet.appliedTransactionKeys.includes(idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate BUY reservation ignored for ${params.orderId}.`, wallet, entriesAdded: [] };
  }
  if (wallet.cashReservations[params.orderId]) {
    return { ok: false, duplicate: true, reason: `Order ${params.orderId} already has an active cash reservation.`, wallet, entriesAdded: [] };
  }
  const feeRate = params.feeRate ?? SPOT_FEE_RATE;
  const principal = roundDec(Math.max(0, params.principal), 8);
  const estimatedFee = mulDec(principal, feeRate, 8);
  const reserveAmount = addDec(principal, estimatedFee, 8);
  if (reserveAmount <= ZERO_TOLERANCE) {
    return { ok: false, rejected: true, reason: "BUY reservation amount must be positive.", wallet, entriesAdded: [] };
  }
  if (params.bot) {
    const remainingBotCap = getBotRemainingCapital(params.bot, wallet, params.orderId);
    if (reserveAmount > remainingBotCap + ZERO_TOLERANCE) {
      return {
        ok: false,
        rejected: true,
        reason: `Bot "${params.bot.name}" capital allocation exceeded: needs $${formatCurrency(reserveAmount)}, remaining allocation $${formatCurrency(remainingBotCap)}.`,
        wallet,
        entriesAdded: []
      };
    }
  }
  if (reserveAmount > wallet.availableUsdt + ZERO_TOLERANCE) {
    return {
      ok: false,
      rejected: true,
      reason: `Insufficient Available USDT ($${formatCurrency(wallet.availableUsdt)}) to reserve $${formatCurrency(reserveAmount)} USDT.`,
      wallet,
      entriesAdded: []
    };
  }
  const nextAvailable = Math.max(0, subDec(wallet.availableUsdt, reserveAmount, 8));
  const nextReserved = addDec(wallet.reservedUsdt, reserveAmount, 8);
  const nextTotalCash = addDec(nextAvailable, nextReserved, 8);
  const entry = {
    txId: createTxId("tx_bres"),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: "BUY_RESERVE",
    asset: "USDT",
    symbol: params.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: 0,
    availableCashDelta: -reserveAmount,
    reservedCashDelta: reserveAmount,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    principal,
    fee: estimatedFee,
    balanceAfter: nextTotalCash,
    availableAfter: nextAvailable,
    reservedAfter: nextReserved,
    note: `Reserved $${formatCurrency(reserveAmount)} USDT (Principal + Est. Fee) for OPEN BUY ${params.symbol}`
  };
  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.availableUsdt = nextAvailable;
  nextWallet.reservedUsdt = nextReserved;
  nextWallet.totalCash = nextTotalCash;
  nextWallet.cashReservations[params.orderId] = {
    orderId: params.orderId,
    botId: params.botId,
    symbol: params.symbol,
    mode: wallet.mode,
    amount: reserveAmount,
    principal,
    estimatedFee,
    createdAt: nowIso,
    ...params.requestedPrice !== void 0 ? { requestedPrice: params.requestedPrice } : {},
    ...params.remainingQuantity !== void 0 ? { remainingQuantity: params.remainingQuantity } : {}
  };
  nextWallet = appendEntriesAndMarkKey(nextWallet, [entry], idKey, nowIso);
  return { ok: true, wallet: nextWallet, entriesAdded: [entry], principal, fee: estimatedFee };
}
function cancelBuyOrderReservation(wallet, params) {
  const nowIso = (params.now || /* @__PURE__ */ new Date()).toISOString();
  const idKey = params.idempotencyKey || `buy_cancel:${params.orderId}`;
  if (wallet.appliedTransactionKeys.includes(idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate cancel release ignored for ${params.orderId}.`, wallet, entriesAdded: [] };
  }
  const reservation = wallet.cashReservations[params.orderId];
  if (!reservation) {
    return { ok: true, wallet, entriesAdded: [] };
  }
  const releaseAmt = Math.min(wallet.reservedUsdt, reservation.amount);
  const nextReserved = Math.max(0, subDec(wallet.reservedUsdt, releaseAmt, 8));
  const nextAvailable = addDec(wallet.availableUsdt, releaseAmt, 8);
  const nextTotalCash = addDec(nextAvailable, nextReserved, 8);
  const entry = {
    txId: createTxId("tx_rel"),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: "ORDER_CANCEL_RELEASE",
    asset: "USDT",
    symbol: reservation.symbol,
    orderId: params.orderId,
    botId: reservation.botId,
    cashDelta: 0,
    availableCashDelta: releaseAmt,
    reservedCashDelta: -releaseAmt,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    principal: reservation.principal,
    fee: reservation.estimatedFee,
    balanceAfter: nextTotalCash,
    availableAfter: nextAvailable,
    reservedAfter: nextReserved,
    note: params.reason || `Released $${formatCurrency(releaseAmt)} USDT reservation from canceled BUY ${reservation.symbol}`
  };
  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.availableUsdt = nextAvailable;
  nextWallet.reservedUsdt = nextReserved;
  nextWallet.totalCash = nextTotalCash;
  delete nextWallet.cashReservations[params.orderId];
  nextWallet = appendEntriesAndMarkKey(nextWallet, [entry], idKey, nowIso);
  return { ok: true, wallet: nextWallet, entriesAdded: [entry] };
}
function executeSpotBuy(wallet, params) {
  const nowIso = (params.now || /* @__PURE__ */ new Date()).toISOString();
  const idKey = params.idempotencyKey || `buy_fill:${params.orderId}`;
  if (wallet.appliedTransactionKeys.includes(idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate BUY transaction rejected for ${params.orderId}.`, wallet, entriesAdded: [] };
  }
  const feeRate = params.feeRate ?? SPOT_FEE_RATE;
  const spec = getPairPrecisionSpec(params.symbol, params.price);
  const safePrice = roundDec(params.price, 8);
  const safeQty = roundDec(params.quantity, 8);
  if (safePrice <= ZERO_TOLERANCE || safeQty <= ZERO_TOLERANCE) {
    return { ok: false, rejected: true, reason: "BUY price and quantity must be positive.", wallet, entriesAdded: [] };
  }
  const principal = mulDec(safePrice, safeQty, 8);
  const entryFee = mulDec(principal, feeRate, 8);
  const totalCost = addDec(principal, entryFee, 8);
  const existingReservation = wallet.cashReservations[params.orderId];
  const reservedForOrder = existingReservation ? existingReservation.amount : 0;
  const keepPartial = Boolean(
    existingReservation && params.keepRemainingReservation && typeof params.remainingReservePrincipal === "number" && params.remainingReservePrincipal > ZERO_TOLERANCE
  );
  let retainedPrincipal = keepPartial ? roundDec(Math.max(0, params.remainingReservePrincipal), 8) : 0;
  let retainedEstFee = keepPartial ? mulDec(retainedPrincipal, feeRate, 8) : 0;
  let retainedAmount = keepPartial ? addDec(retainedPrincipal, retainedEstFee, 8) : 0;
  if (keepPartial && retainedAmount > reservedForOrder) {
    retainedAmount = reservedForOrder;
    retainedPrincipal = divDec(retainedAmount, 1 + feeRate, 8);
    retainedEstFee = subDec(retainedAmount, retainedPrincipal, 8);
  }
  if (params.bot) {
    const remainingBotCap = getBotRemainingCapital(params.bot, wallet, params.orderId);
    const totalCommittedNeeded = addDec(totalCost, retainedAmount, 8);
    if (totalCommittedNeeded > remainingBotCap + ZERO_TOLERANCE) {
      return {
        ok: false,
        rejected: true,
        reason: `Bot "${params.bot.name}" allocation limit reached: required $${formatCurrency(totalCommittedNeeded)} exceeds remaining allocation $${formatCurrency(remainingBotCap)}.`,
        wallet,
        entriesAdded: []
      };
    }
  }
  const maxSpendable = addDec(wallet.availableUsdt, reservedForOrder, 8);
  const totalNeededFromSpendable = addDec(totalCost, retainedAmount, 8);
  if (totalNeededFromSpendable > maxSpendable + ZERO_TOLERANCE) {
    return {
      ok: false,
      rejected: true,
      reason: `Insufficient ${wallet.mode} USDT funds: need $${formatCurrency(totalNeededFromSpendable)} (incl. fee), available $${formatCurrency(maxSpendable)}.`,
      wallet,
      entriesAdded: []
    };
  }
  let nextReserved = wallet.reservedUsdt;
  let nextAvailable = wallet.availableUsdt;
  let availDeltaForPrincipal = 0;
  let resDeltaForPrincipal = 0;
  let availDeltaForFee = 0;
  let resDeltaForFee = 0;
  if (existingReservation) {
    const releasedFromOrderReserve = subDec(reservedForOrder, retainedAmount, 8);
    nextReserved = addDec(Math.max(0, subDec(wallet.reservedUsdt, reservedForOrder, 8)), retainedAmount, 8);
    const surplus = subDec(releasedFromOrderReserve, totalCost, 8);
    nextAvailable = Math.max(0, addDec(wallet.availableUsdt, surplus, 8));
    resDeltaForPrincipal = -Math.min(releasedFromOrderReserve, principal);
    availDeltaForPrincipal = addDec(-principal, -resDeltaForPrincipal, 8);
    const remainingResAfterPrincipal = Math.max(0, addDec(releasedFromOrderReserve, resDeltaForPrincipal, 8));
    resDeltaForFee = -Math.min(remainingResAfterPrincipal, entryFee);
    availDeltaForFee = addDec(-entryFee, -resDeltaForFee, 8);
  } else {
    nextAvailable = Math.max(0, subDec(wallet.availableUsdt, totalCost, 8));
    availDeltaForPrincipal = -principal;
    availDeltaForFee = -entryFee;
  }
  const cashAfterPrincipal = subDec(wallet.totalCash, principal, 8);
  const availAfterPrincipal = addDec(wallet.availableUsdt, availDeltaForPrincipal, 8);
  const resAfterPrincipal = addDec(wallet.reservedUsdt, resDeltaForPrincipal, 8);
  const cashAfterFee = subDec(cashAfterPrincipal, entryFee, 8);
  const nextTotalCash = addDec(nextAvailable, nextReserved, 8);
  const principalEntry = {
    txId: createTxId("tx_buy"),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: "BUY_FILL",
    asset: spec.baseAsset,
    symbol: spec.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: -principal,
    availableCashDelta: availDeltaForPrincipal,
    reservedCashDelta: resDeltaForPrincipal,
    assetDelta: safeQty,
    freeAssetDelta: safeQty,
    lockedAssetDelta: 0,
    price: safePrice,
    quantity: safeQty,
    principal,
    balanceAfter: cashAfterPrincipal,
    availableAfter: Math.max(0, availAfterPrincipal),
    reservedAfter: Math.max(0, resAfterPrincipal),
    note: `Spot BUY ${safeQty} ${spec.baseAsset} @ $${safePrice} (Principal $${formatCurrency(principal)} USDT)`
  };
  const feeEntry = {
    txId: createTxId("tx_bfee"),
    idempotencyKey: `${idKey}:fee`,
    timestamp: nowIso,
    mode: wallet.mode,
    type: "BUY_FEE",
    asset: "USDT",
    symbol: spec.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: -entryFee,
    availableCashDelta: availDeltaForFee,
    reservedCashDelta: resDeltaForFee,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    price: safePrice,
    quantity: safeQty,
    fee: entryFee,
    balanceAfter: cashAfterFee,
    availableAfter: nextAvailable,
    reservedAfter: nextReserved,
    note: `Spot BUY entry fee (${(feeRate * 100).toFixed(2)}%): -$${entryFee.toFixed(4)} USDT`
  };
  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.availableUsdt = nextAvailable;
  nextWallet.reservedUsdt = nextReserved;
  nextWallet.totalCash = nextTotalCash;
  nextWallet.totalFeesPaid = addDec(nextWallet.totalFeesPaid, entryFee, 8);
  if (existingReservation) {
    if (keepPartial && retainedAmount > ZERO_TOLERANCE) {
      nextWallet.cashReservations[params.orderId] = {
        ...existingReservation,
        amount: retainedAmount,
        principal: retainedPrincipal,
        estimatedFee: retainedEstFee,
        ...params.remainingQuantity !== void 0 ? { remainingQuantity: params.remainingQuantity } : {}
      };
    } else {
      delete nextWallet.cashReservations[params.orderId];
    }
  }
  nextWallet.holdings = applyBuyToHoldingsRecord(
    nextWallet.holdings,
    spec.baseAsset,
    safeQty,
    safePrice,
    entryFee,
    nowIso
  );
  nextWallet = appendEntriesAndMarkKey(nextWallet, [principalEntry, feeEntry], idKey, nowIso);
  return {
    ok: true,
    wallet: nextWallet,
    entriesAdded: [principalEntry, feeEntry],
    principal,
    fee: entryFee
  };
}
function reserveSellOrderAsset(wallet, params) {
  const nowIso = (params.now || /* @__PURE__ */ new Date()).toISOString();
  const idKey = params.idempotencyKey || `sell_reserve:${params.orderId}`;
  if (wallet.appliedTransactionKeys.includes(idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate SELL reservation ignored for ${params.orderId}.`, wallet, entriesAdded: [] };
  }
  const [baseAsset = "BTC"] = (params.symbol || "BTC/USDT").toUpperCase().split("/");
  const qty = roundDec(Math.max(0, params.quantity), 8);
  const current = wallet.holdings[baseAsset] ? normalizeSpotAssetBalance(baseAsset, wallet.holdings[baseAsset], nowIso) : normalizeSpotAssetBalance(baseAsset, null, nowIso);
  const freeBefore = current.freeQuantity ?? current.available;
  if (qty <= ZERO_TOLERANCE || qty > freeBefore + ZERO_TOLERANCE) {
    return {
      ok: false,
      rejected: true,
      reason: `Rejected ${baseAsset} SELL reservation: requested ${qty} exceeds free balance ${freeBefore} ${baseAsset}.`,
      wallet,
      entriesAdded: []
    };
  }
  const nextFree = Math.max(0, subDec(freeBefore, qty, 8));
  const nextLocked = addDec(current.lockedQuantity ?? current.reserved, qty, 8);
  const nextTotal = addDec(nextFree, nextLocked, 8);
  const entry = {
    txId: createTxId("tx_sres"),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: "SELL_RESERVE",
    asset: baseAsset,
    symbol: params.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: 0,
    availableCashDelta: 0,
    reservedCashDelta: 0,
    assetDelta: 0,
    freeAssetDelta: -qty,
    lockedAssetDelta: qty,
    quantity: qty,
    balanceAfter: wallet.totalCash,
    availableAfter: wallet.availableUsdt,
    reservedAfter: wallet.reservedUsdt,
    note: `Reserved ${qty} ${baseAsset} for OPEN SELL order`
  };
  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.holdings[baseAsset] = {
    ...current,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: nextTotal,
    updatedAt: nowIso,
    available: nextFree,
    reserved: nextLocked
  };
  nextWallet = appendEntriesAndMarkKey(nextWallet, [entry], idKey, nowIso);
  return { ok: true, wallet: nextWallet, entriesAdded: [entry] };
}
function cancelSellOrderReservation(wallet, params) {
  const nowIso = (params.now || /* @__PURE__ */ new Date()).toISOString();
  const idKey = params.idempotencyKey || `sell_cancel:${params.orderId}`;
  if (wallet.appliedTransactionKeys.includes(idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate SELL cancel release ignored for ${params.orderId}.`, wallet, entriesAdded: [] };
  }
  const [baseAsset = "BTC"] = (params.symbol || "BTC/USDT").toUpperCase().split("/");
  const current = wallet.holdings[baseAsset] ? normalizeSpotAssetBalance(baseAsset, wallet.holdings[baseAsset], nowIso) : null;
  if (!current || (current.lockedQuantity ?? current.reserved) <= ZERO_TOLERANCE || params.quantity <= ZERO_TOLERANCE) {
    return { ok: true, wallet, entriesAdded: [] };
  }
  const lockedBefore = current.lockedQuantity ?? current.reserved;
  const releaseAmt = Math.min(lockedBefore, roundDec(params.quantity, 8));
  const nextLocked = Math.max(0, subDec(lockedBefore, releaseAmt, 8));
  const nextFree = addDec(current.freeQuantity ?? current.available, releaseAmt, 8);
  const nextTotal = addDec(nextFree, nextLocked, 8);
  const entry = {
    txId: createTxId("tx_srel"),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: "ORDER_CANCEL_RELEASE",
    asset: baseAsset,
    symbol: params.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: 0,
    availableCashDelta: 0,
    reservedCashDelta: 0,
    assetDelta: 0,
    freeAssetDelta: releaseAmt,
    lockedAssetDelta: -releaseAmt,
    quantity: releaseAmt,
    balanceAfter: wallet.totalCash,
    availableAfter: wallet.availableUsdt,
    reservedAfter: wallet.reservedUsdt,
    note: params.reason || `Released ${releaseAmt} ${baseAsset} reservation from canceled SELL ${params.symbol}`
  };
  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.holdings[baseAsset] = {
    ...current,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: nextTotal,
    updatedAt: nowIso,
    available: nextFree,
    reserved: nextLocked
  };
  nextWallet = appendEntriesAndMarkKey(nextWallet, [entry], idKey, nowIso);
  return { ok: true, wallet: nextWallet, entriesAdded: [entry] };
}
function executeSpotSell(wallet, params) {
  const nowIso = (params.now || /* @__PURE__ */ new Date()).toISOString();
  const idKey = params.idempotencyKey || `sell_fill:${params.orderId}`;
  if (wallet.appliedTransactionKeys.includes(idKey)) {
    return { ok: false, duplicate: true, reason: `Duplicate SELL transaction rejected for ${params.orderId}.`, wallet, entriesAdded: [] };
  }
  const feeRate = params.feeRate ?? SPOT_FEE_RATE;
  const spec = getPairPrecisionSpec(params.symbol, params.price);
  const safePrice = roundDec(params.price, 8);
  const safeQty = roundDec(params.quantity, 8);
  if (safePrice <= ZERO_TOLERANCE || safeQty <= ZERO_TOLERANCE) {
    return { ok: false, rejected: true, reason: "SELL price and quantity must be positive.", wallet, entriesAdded: [] };
  }
  const proceeds = mulDec(safePrice, safeQty, 8);
  const exitFee = mulDec(proceeds, feeRate, 8);
  const sellRes = applySellToHoldingsRecord(
    wallet.holdings,
    spec.baseAsset,
    safeQty,
    safePrice,
    exitFee,
    Boolean(params.fromReserved),
    nowIso,
    params.fallbackEntryFee
  );
  if (!sellRes.ok) {
    return {
      ok: false,
      rejected: true,
      reason: sellRes.reason,
      wallet,
      entriesAdded: []
    };
  }
  const prevHolding = wallet.holdings[spec.baseAsset];
  const nextHolding = sellRes.holdings[spec.baseAsset];
  const prevFree = prevHolding ? prevHolding.freeQuantity ?? prevHolding.available : 0;
  const prevLocked = prevHolding ? prevHolding.lockedQuantity ?? prevHolding.reserved : 0;
  const nextFree = nextHolding ? nextHolding.freeQuantity ?? nextHolding.available : 0;
  const nextLocked = nextHolding ? nextHolding.lockedQuantity ?? nextHolding.reserved : 0;
  const cashAfterProceeds = addDec(wallet.totalCash, proceeds, 8);
  const availAfterProceeds = addDec(wallet.availableUsdt, proceeds, 8);
  const nextAvailable = Math.max(0, subDec(availAfterProceeds, exitFee, 8));
  const nextTotalCash = addDec(nextAvailable, wallet.reservedUsdt, 8);
  const proceedsEntry = {
    txId: createTxId("tx_sell"),
    idempotencyKey: idKey,
    timestamp: nowIso,
    mode: wallet.mode,
    type: "SELL_PROCEEDS",
    asset: spec.baseAsset,
    symbol: spec.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: proceeds,
    availableCashDelta: proceeds,
    reservedCashDelta: 0,
    assetDelta: -safeQty,
    freeAssetDelta: subDec(nextFree, prevFree, 8),
    lockedAssetDelta: subDec(nextLocked, prevLocked, 8),
    price: safePrice,
    quantity: safeQty,
    principal: proceeds,
    balanceAfter: cashAfterProceeds,
    availableAfter: availAfterProceeds,
    reservedAfter: wallet.reservedUsdt,
    note: `Spot SELL ${safeQty} ${spec.baseAsset} @ $${safePrice} (Proceeds +$${formatCurrency(proceeds)} USDT)`
  };
  const feeEntry = {
    txId: createTxId("tx_sfee"),
    idempotencyKey: `${idKey}:fee`,
    timestamp: nowIso,
    mode: wallet.mode,
    type: "SELL_FEE",
    asset: "USDT",
    symbol: spec.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: -exitFee,
    availableCashDelta: -exitFee,
    reservedCashDelta: 0,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    price: safePrice,
    quantity: safeQty,
    fee: exitFee,
    balanceAfter: nextTotalCash,
    availableAfter: nextAvailable,
    reservedAfter: wallet.reservedUsdt,
    note: `Spot SELL exit fee (${(feeRate * 100).toFixed(2)}%): -$${exitFee.toFixed(4)} USDT`
  };
  const pnlEntry = {
    txId: createTxId("tx_pnl"),
    idempotencyKey: `${idKey}:pnl`,
    timestamp: nowIso,
    mode: wallet.mode,
    type: "REALIZED_PNL",
    asset: "USDT",
    symbol: spec.symbol,
    orderId: params.orderId,
    botId: params.botId,
    cashDelta: 0,
    availableCashDelta: 0,
    reservedCashDelta: 0,
    assetDelta: 0,
    freeAssetDelta: 0,
    lockedAssetDelta: 0,
    price: safePrice,
    quantity: safeQty,
    grossPnl: sellRes.grossRealizedPnl,
    allocatedEntryFee: sellRes.allocatedEntryFee,
    fee: exitFee,
    realizedPnl: sellRes.netRealizedPnl,
    balanceAfter: nextTotalCash,
    availableAfter: nextAvailable,
    reservedAfter: wallet.reservedUsdt,
    note: `Net Realized PnL (${sellRes.netRealizedPnl >= 0 ? "+" : "-"}$${Math.abs(sellRes.netRealizedPnl).toFixed(4)} USDT) [Gross ${sellRes.grossRealizedPnl.toFixed(4)} - EntryFee ${sellRes.allocatedEntryFee.toFixed(4)} - ExitFee ${exitFee.toFixed(4)}]`
  };
  let nextWallet = cloneWalletAccount(wallet);
  nextWallet.availableUsdt = nextAvailable;
  nextWallet.totalCash = nextTotalCash;
  nextWallet.realizedPnl = addDec(nextWallet.realizedPnl, sellRes.netRealizedPnl, 8);
  nextWallet.totalFeesPaid = addDec(nextWallet.totalFeesPaid, exitFee, 8);
  nextWallet.holdings = sellRes.holdings;
  nextWallet = appendEntriesAndMarkKey(nextWallet, [proceedsEntry, feeEntry, pnlEntry], idKey, nowIso);
  return {
    ok: true,
    wallet: nextWallet,
    entriesAdded: [proceedsEntry, feeEntry, pnlEntry],
    principal: proceeds,
    fee: exitFee,
    grossRealizedPnl: sellRes.grossRealizedPnl,
    allocatedEntryFee: sellRes.allocatedEntryFee,
    realizedPnl: sellRes.netRealizedPnl
  };
}

// src/services/spotOrderBookExecutionEngine.ts
var EPSILON = 1e-8;
function normalizeBookSymbol(symbol) {
  return (symbol || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}
function simulateOrderBookMatch(params) {
  const {
    side,
    type,
    symbol,
    quantityToFill,
    limitPrice,
    orderBook,
    feeRate = SPOT_FEE_RATE,
    nowMs = Date.now(),
    maxAgeMs = DEFAULT_ORDER_BOOK_MAX_AGE_MS
  } = params;
  const bookCheck = validateOrderBookSnapshot(orderBook, nowMs, maxAgeMs);
  if (!bookCheck.valid || !orderBook) {
    return {
      matched: false,
      rejectReason: bookCheck.reason || "Reliable Binance Spot order book unavailable.",
      requestedPrice: limitPrice ?? 0,
      topOfBookPrice: 0,
      filledQuantity: 0,
      remainingQuantity: Math.max(0, quantityToFill),
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: 0,
      spreadPercent: 0,
      fillLevels: []
    };
  }
  if (normalizeBookSymbol(orderBook.symbol) !== normalizeBookSymbol(symbol)) {
    return {
      matched: false,
      rejectReason: `Order book symbol mismatch: expected ${symbol}, got ${orderBook.symbol}.`,
      requestedPrice: limitPrice ?? 0,
      topOfBookPrice: 0,
      filledQuantity: 0,
      remainingQuantity: Math.max(0, quantityToFill),
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: 0,
      spreadPercent: 0,
      fillLevels: []
    };
  }
  if (!Number.isFinite(quantityToFill) || quantityToFill <= EPSILON) {
    return {
      matched: false,
      rejectReason: "Order quantity must be strictly positive.",
      requestedPrice: limitPrice ?? 0,
      topOfBookPrice: side === "BUY" ? orderBook.asks[0].price : orderBook.bids[0].price,
      filledQuantity: 0,
      remainingQuantity: 0,
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: bookCheck.spread || 0,
      spreadPercent: bookCheck.spreadPct || 0,
      fillLevels: []
    };
  }
  const isLimit = type === "LIMIT" || type === "TAKE_PROFIT";
  if (isLimit && (!Number.isFinite(limitPrice) || (limitPrice ?? 0) <= 0)) {
    return {
      matched: false,
      rejectReason: `${type} order requires a strictly positive requested limit price.`,
      requestedPrice: 0,
      topOfBookPrice: side === "BUY" ? orderBook.asks[0].price : orderBook.bids[0].price,
      filledQuantity: 0,
      remainingQuantity: quantityToFill,
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: bookCheck.spread || 0,
      spreadPercent: bookCheck.spreadPct || 0,
      fillLevels: []
    };
  }
  const spreadInfo = calculateOrderBookSpread(orderBook.bids[0].price, orderBook.asks[0].price);
  const topOfBookPrice = side === "BUY" ? orderBook.asks[0].price : orderBook.bids[0].price;
  const requestedPrice = isLimit ? limitPrice : topOfBookPrice;
  if (isLimit && side === "BUY" && topOfBookPrice > limitPrice + 1e-12) {
    return {
      matched: false,
      unfilledReason: `BUY Limit @ $${limitPrice} waiting: market best ASK is $${topOfBookPrice}.`,
      requestedPrice,
      topOfBookPrice,
      filledQuantity: 0,
      remainingQuantity: quantityToFill,
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: spreadInfo.spread,
      spreadPercent: spreadInfo.spreadPct,
      fillLevels: []
    };
  }
  if (isLimit && side === "SELL" && topOfBookPrice + 1e-12 < limitPrice) {
    return {
      matched: false,
      unfilledReason: `SELL Limit @ $${limitPrice} waiting: market best BID is $${topOfBookPrice}.`,
      requestedPrice,
      topOfBookPrice,
      filledQuantity: 0,
      remainingQuantity: quantityToFill,
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: spreadInfo.spread,
      spreadPercent: spreadInfo.spreadPct,
      fillLevels: []
    };
  }
  const levels = side === "BUY" ? orderBook.asks : orderBook.bids;
  let remainingToFill = roundDec(quantityToFill, 8);
  let filledQty = 0;
  let notionalSum = 0;
  const fillLevels = [];
  for (const lvl of levels) {
    if (remainingToFill <= EPSILON) break;
    if (isLimit && side === "BUY" && lvl.price > limitPrice + 1e-12) break;
    if (isLimit && side === "SELL" && lvl.price + 1e-12 < limitPrice) break;
    const takeQty = Math.min(remainingToFill, roundDec(lvl.quantity, 8));
    if (takeQty <= EPSILON) continue;
    const lvlNotional = mulDec(lvl.price, takeQty, 8);
    fillLevels.push({ price: lvl.price, quantity: takeQty, notional: lvlNotional });
    filledQty = addDec(filledQty, takeQty, 8);
    notionalSum = addDec(notionalSum, lvlNotional, 8);
    remainingToFill = Math.max(0, subDec(remainingToFill, takeQty, 8));
  }
  if (filledQty <= EPSILON) {
    return {
      matched: false,
      rejectReason: `Insufficient order-book ${side === "BUY" ? "ASK" : "BID"} liquidity for ${symbol}.`,
      requestedPrice,
      topOfBookPrice,
      filledQuantity: 0,
      remainingQuantity: roundDec(quantityToFill, 8),
      averageFillPrice: 0,
      principal: 0,
      fee: 0,
      slippage: 0,
      slippagePercent: 0,
      slippageCostUsdt: 0,
      spread: spreadInfo.spread,
      spreadPercent: spreadInfo.spreadPct,
      fillLevels: []
    };
  }
  const avgFillPrice = divDec(notionalSum, filledQty, 8);
  const fee = mulDec(notionalSum, feeRate, 8);
  const slippagePerUnit = side === "BUY" ? subDec(avgFillPrice, topOfBookPrice, 8) : subDec(topOfBookPrice, avgFillPrice, 8);
  const slippagePercent = topOfBookPrice > EPSILON ? roundDec(slippagePerUnit / topOfBookPrice * 100, 6) : 0;
  const slippageCostUsdt = mulDec(slippagePerUnit, filledQty, 8);
  return {
    matched: true,
    requestedPrice,
    topOfBookPrice,
    filledQuantity: filledQty,
    remainingQuantity: remainingToFill,
    averageFillPrice: avgFillPrice,
    principal: notionalSum,
    fee,
    slippage: slippagePerUnit,
    slippagePercent,
    slippageCostUsdt,
    spread: spreadInfo.spread,
    spreadPercent: spreadInfo.spreadPct,
    fillLevels
  };
}

// src/services/dateTimeService.ts
var DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
var ISO_NO_TZ_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
function parseUtcDate(value) {
  if (value === void 0 || value === null || value === "") return null;
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? new Date(value.getTime()) : null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) return null;
    const d2 = new Date(value);
    return Number.isFinite(d2.getTime()) ? d2 : null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  if (/^\d{1,2}:\d{2}(:\d{2})?(\s?[AP]M)?$/i.test(trimmed)) {
    return null;
  }
  let candidate = trimmed;
  if (DATE_ONLY_RE.test(trimmed)) {
    candidate = `${trimmed}T00:00:00.000Z`;
  } else if (ISO_NO_TZ_RE.test(trimmed)) {
    candidate = `${trimmed.replace(" ", "T")}Z`;
  }
  const ms = Date.parse(candidate);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return Number.isFinite(d.getTime()) ? d : null;
}
function toUtcIso(value, fallback) {
  const parsed = parseUtcDate(value);
  if (parsed) return parsed.toISOString();
  return fallback;
}

// src/services/botExecutionEngine.ts
var DEFAULT_MAX_OPEN_POSITIONS = 1;
var SPOT_EPSILON = 1e-9;
var FEE_RATE = SPOT_FEE_RATE;
var uniqueIdSeq = 0;
function createUniqueId(prefix) {
  uniqueIdSeq += 1;
  return `${prefix}_${Date.now()}_${uniqueIdSeq.toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
}
var activeBotExecutionLocks = /* @__PURE__ */ new Set();
function acquireBotExecutionLock(botId) {
  if (!botId || activeBotExecutionLocks.has(botId)) return false;
  activeBotExecutionLocks.add(botId);
  return true;
}
function releaseBotExecutionLock(botId) {
  if (botId) activeBotExecutionLocks.delete(botId);
}
function roundQty(qty) {
  const n = Number(qty);
  if (!Number.isFinite(n) || n <= SPOT_EPSILON) return 0;
  return roundDec(n, 8);
}
function cloneHoldings(holdings) {
  return cloneWalletHoldings(holdings);
}
function getAvailableAssetQty(holdings, baseAsset) {
  if (!holdings) return 0;
  const entry = holdings[baseAsset.toUpperCase()];
  return entry ? roundQty(Math.max(0, entry.freeQuantity ?? entry.available)) : 0;
}
function getReservedAssetQty(holdings, baseAsset) {
  if (!holdings) return 0;
  const entry = holdings[baseAsset.toUpperCase()];
  return entry ? roundQty(Math.max(0, entry.lockedQuantity ?? entry.reserved)) : 0;
}
function reconstructSpotHoldingsFromOrders(orders, bots, targetMode) {
  let holdings = {};
  const chronological = [...orders].filter((o) => (o.mode || (o.isDemo ? "PAPER" : "LIVE")) === targetMode).sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());
  for (const ord of chronological) {
    const baseAsset = (ord.symbol.split("/")[0] || "BTC").toUpperCase();
    const amt = roundQty(Math.max(0, Number(ord.amount) || 0));
    const px = Math.max(0, Number(ord.price) || 0);
    const fee = Math.max(0, Number(ord.fee) || 0);
    if (ord.status === "FILLED" && amt > 0) {
      if (ord.side === "BUY") {
        holdings = applyBuyToHoldingsRecord(holdings, baseAsset, amt, px, fee, ord.timestamp || (/* @__PURE__ */ new Date()).toISOString());
      } else if (ord.side === "SELL") {
        const curQty = getAvailableAssetQty(holdings, baseAsset);
        const deduct = Math.min(curQty, amt);
        if (deduct > SPOT_EPSILON) {
          const sold = applySellToHoldingsRecord(holdings, baseAsset, deduct, px, fee, false, ord.timestamp || (/* @__PURE__ */ new Date()).toISOString());
          if (sold.ok) holdings = sold.holdings;
        }
      }
    }
  }
  for (const bot of bots) {
    if ((bot.mode || "PAPER") !== targetMode) continue;
    const baseAsset = (bot.pair.split("/")[0] || "BTC").toUpperCase();
    if (bot.openPosition && bot.openPosition.quantity > 0) {
      const existingTotal = getAvailableAssetQty(holdings, baseAsset) + getReservedAssetQty(holdings, baseAsset);
      if (bot.openPosition.quantity > existingTotal + SPOT_EPSILON) {
        const diff = subDec(bot.openPosition.quantity, existingTotal, 8);
        holdings = applyBuyToHoldingsRecord(
          holdings,
          baseAsset,
          diff,
          bot.openPosition.entryPrice,
          bot.openPosition.entryFee || 0,
          bot.openPosition.openedAt
        );
      }
    }
    for (const gridOrd of bot.activeGridOrders || []) {
      if (gridOrd.status === "OPEN" && gridOrd.side === "SELL" && gridOrd.amount > 0) {
        const curFree = getAvailableAssetQty(holdings, baseAsset);
        const toLock = Math.min(curFree, gridOrd.amount);
        if (toLock > SPOT_EPSILON) {
          const cur = normalizeSpotAssetBalance(baseAsset, holdings[baseAsset]);
          const nextFree = Math.max(0, subDec(cur.freeQuantity ?? cur.available, toLock, 8));
          const nextLocked = addDec(cur.lockedQuantity ?? cur.reserved, toLock, 8);
          holdings[baseAsset] = {
            ...cur,
            freeQuantity: nextFree,
            lockedQuantity: nextLocked,
            totalQuantity: addDec(nextFree, nextLocked, 8),
            available: nextFree,
            reserved: nextLocked
          };
        }
      }
    }
  }
  const out = {};
  for (const [asset, item] of Object.entries(holdings)) {
    const norm = normalizeSpotAssetBalance(asset, item);
    if ((norm.totalQuantity ?? 0) > SPOT_EPSILON) {
      out[asset] = norm;
    }
  }
  return out;
}
function validateSpotSellOrder(params) {
  const asset = params.baseAsset.toUpperCase();
  const availableQty = getAvailableAssetQty(params.holdings, asset);
  const reservedQty = getReservedAssetQty(params.holdings, asset);
  const reservedForThisOrder = roundQty(Math.max(0, Math.min(reservedQty, params.alreadyReservedForOrder || 0)));
  const maxSellableQty = roundQty(availableQty + reservedForThisOrder);
  const requested = Number(params.sellQty);
  if (!Number.isFinite(requested) || requested <= SPOT_EPSILON) {
    return {
      valid: false,
      reason: `Rejected ${asset} SELL: quantity must be strictly positive.`,
      availableQty,
      reservedQty,
      maxSellableQty
    };
  }
  if (requested > maxSellableQty + SPOT_EPSILON) {
    return {
      valid: false,
      reason: `Rejected ${asset} Spot SELL: requested ${requested} ${asset} exceeds available Spot balance (${maxSellableQty} ${asset}). Short selling is prohibited.`,
      availableQty,
      reservedQty,
      maxSellableQty
    };
  }
  return {
    valid: true,
    availableQty,
    reservedQty,
    maxSellableQty
  };
}
function reserveSpotAssetForSell(holdings, baseAsset, qty) {
  const asset = baseAsset.toUpperCase();
  const validation = validateSpotSellOrder({ holdings, baseAsset: asset, sellQty: qty });
  if (!validation.valid) {
    return { ok: false, holdings: cloneHoldings(holdings), reason: validation.reason };
  }
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const next = cloneHoldings(holdings);
  const current = normalizeSpotAssetBalance(asset, next[asset], nowIso);
  const availBefore = current.freeQuantity ?? current.available;
  const reserveAmt = roundQty(Math.min(availBefore, qty));
  const nextFree = Math.max(0, subDec(availBefore, reserveAmt, 8));
  const nextLocked = addDec(current.lockedQuantity ?? current.reserved, reserveAmt, 8);
  next[asset] = {
    ...current,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: addDec(nextFree, nextLocked, 8),
    updatedAt: nowIso,
    available: nextFree,
    reserved: nextLocked
  };
  return { ok: true, holdings: next };
}
function releaseSpotAssetReservation(holdings, baseAsset, qty) {
  const asset = baseAsset.toUpperCase();
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const next = cloneHoldings(holdings);
  if (!next[asset] || qty <= SPOT_EPSILON) return next;
  const current = normalizeSpotAssetBalance(asset, next[asset], nowIso);
  const lockedBefore = current.lockedQuantity ?? current.reserved;
  const releaseAmt = roundQty(Math.min(lockedBefore, qty));
  const nextFree = addDec(current.freeQuantity ?? current.available, releaseAmt, 8);
  const nextLocked = Math.max(0, subDec(lockedBefore, releaseAmt, 8));
  next[asset] = {
    ...current,
    freeQuantity: nextFree,
    lockedQuantity: nextLocked,
    totalQuantity: addDec(nextFree, nextLocked, 8),
    updatedAt: nowIso,
    available: nextFree,
    reserved: nextLocked
  };
  return next;
}
function applySpotBuyFillToHoldings(holdings, baseAsset, qty, entryPrice, entryFee = 0) {
  return applyBuyToHoldingsRecord(holdings, baseAsset, qty, entryPrice, entryFee);
}
function getTradingDateKey(date = /* @__PURE__ */ new Date()) {
  return date.toISOString().split("T")[0];
}
function normalizeDailyLossProtection(protection, now = /* @__PURE__ */ new Date()) {
  const todayUtc = getTradingDateKey(now);
  if (protection.lastLossDate === todayUtc) {
    return protection;
  }
  return {
    ...protection,
    currentDayLosses: 0,
    consecutiveLosses: 0,
    lastLossDate: todayUtc
  };
}
function recordLossOnProtection(protection, lossIncrement = 1, now = /* @__PURE__ */ new Date()) {
  const normalized = normalizeDailyLossProtection(protection, now);
  if (lossIncrement <= 0) {
    return { protection: normalized, shouldTrip: false };
  }
  const maxLimit = Math.max(1, normalized.maxLossesPerDay || 3);
  const consecutiveLimit = Math.max(1, normalized.consecutiveLossLimit || 3);
  const nextLossCount = (normalized.currentDayLosses || 0) + lossIncrement;
  const nextConsecutive = (normalized.consecutiveLosses || 0) + lossIncrement;
  const hitDailyLimit = Boolean(normalized.enabled && nextLossCount >= maxLimit);
  const hitConsecutiveLimit = Boolean(normalized.autoPauseBots !== false && nextConsecutive >= consecutiveLimit);
  const shouldTrip = hitDailyLimit || hitConsecutiveLimit;
  const tripReason = hitConsecutiveLimit && !hitDailyLimit ? `${consecutiveLimit} consecutive losing trades safety pause (${nextConsecutive}/${consecutiveLimit})` : hitDailyLimit ? `Daily limit reached (${nextLossCount}/${maxLimit} losses)` : void 0;
  return {
    shouldTrip,
    tripReason,
    protection: {
      ...normalized,
      currentDayLosses: nextLossCount,
      consecutiveLosses: nextConsecutive,
      lastLossDate: getTradingDateKey(now)
    }
  };
}
function recordWinOnProtection(protection, now = /* @__PURE__ */ new Date()) {
  const normalized = normalizeDailyLossProtection(protection, now);
  if ((normalized.consecutiveLosses || 0) === 0) {
    return normalized;
  }
  return {
    ...normalized,
    consecutiveLosses: 0
  };
}
function countTodayLosingBotOrders(orders, lastResetAtMs, now = /* @__PURE__ */ new Date()) {
  if (!Array.isArray(orders) || orders.length === 0) return 0;
  const todayUtc = getTradingDateKey(now);
  const resetCutoff = typeof lastResetAtMs === "number" && Number.isFinite(lastResetAtMs) ? lastResetAtMs : 0;
  const seenIds = /* @__PURE__ */ new Set();
  let count = 0;
  for (const ord of orders) {
    if (!ord || !ord.id || seenIds.has(ord.id)) continue;
    seenIds.add(ord.id);
    if (!ord.botId) continue;
    if (ord.status !== "FILLED" && ord.status !== "PARTIALLY_FILLED") continue;
    const isLoss = ord.outcome === "LOSS" || typeof ord.pnl === "number" && ord.pnl < 0;
    if (!isLoss) continue;
    const rawTs = ord.exitTimestamp || ord.timestamp;
    if (!rawTs) continue;
    const parsedMs = Date.parse(rawTs);
    if (!Number.isFinite(parsedMs)) continue;
    if (resetCutoff > 0 && parsedMs <= resetCutoff) continue;
    if (new Date(parsedMs).toISOString().split("T")[0] !== todayUtc) continue;
    count += 1;
  }
  return count;
}
function reconcileDailyLossCircuitBreaker(params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const baseNormalized = normalizeDailyLossProtection(params.protection, now);
  const todayOrderLosses = params.orders ? countTodayLosingBotOrders(params.orders, baseNormalized.lastResetAtMs, now) : 0;
  const effectiveDayLosses = Math.max(baseNormalized.currentDayLosses || 0, todayOrderLosses);
  const maxDaily = Math.max(1, baseNormalized.maxLossesPerDay || 3);
  const maxConsec = Math.max(1, baseNormalized.consecutiveLossLimit || 3);
  const hitDaily = Boolean(baseNormalized.enabled && effectiveDayLosses >= maxDaily);
  const hitConsec = Boolean(
    baseNormalized.autoPauseBots !== false && (baseNormalized.consecutiveLosses || 0) >= maxConsec
  );
  const alreadyTripped = Boolean(baseNormalized.isCircuitBreakerTripped);
  const shouldEnforce = hitDaily || hitConsec || alreadyTripped;
  if (!shouldEnforce) {
    const daySynced = effectiveDayLosses !== (params.protection.currentDayLosses || 0);
    const dateChanged = baseNormalized !== params.protection;
    const nextProt = daySynced ? { ...baseNormalized, currentDayLosses: effectiveDayLosses } : baseNormalized;
    return {
      bots: params.bots,
      protection: nextProt,
      trippedNow: false,
      botsChanged: false,
      protectionChanged: daySynced || dateChanged,
      pausedCount: 0,
      pausedModes: []
    };
  }
  const tripReason = baseNormalized.trippedReason || (hitConsec && !hitDaily ? `${maxConsec} consecutive losing trades safety pause (${baseNormalized.consecutiveLosses}/${maxConsec})` : `Daily limit reached (${effectiveDayLosses}/${maxDaily} losses)`);
  const pauseAllModes = hitDaily || hitConsec || !baseNormalized.trippedMode;
  const pausedModesSet = /* @__PURE__ */ new Set();
  let pausedCount = 0;
  const ts = now.toISOString();
  const nextBots = params.bots.map((b) => {
    if (!b || b.status !== "RUNNING") return b;
    const botMode = b.mode || "PAPER";
    if (!pauseAllModes && baseNormalized.trippedMode && botMode !== baseNormalized.trippedMode) {
      return b;
    }
    pausedCount += 1;
    pausedModesSet.add(botMode);
    return {
      ...b,
      status: "PAUSED",
      pausedBy: "CIRCUIT_BREAKER",
      pauseReason: tripReason,
      pausedMode: botMode,
      lastActivityAt: ts,
      logs: [
        {
          id: createUniqueId("l_cb"),
          timestamp: ts,
          level: "ERROR",
          message: `\u{1F6D1} [CIRCUIT BREAKER \u{1FAF7}] Bot automatically paused (${botMode}): ${tripReason}`
        },
        ...b.logs || []
      ].slice(0, 50)
    };
  });
  const botsChanged = pausedCount > 0;
  const pausedModes = Array.from(pausedModesSet);
  const trippedNow = !alreadyTripped;
  let nextTrippedMode = baseNormalized.trippedMode;
  if (pausedModes.length === 1 && !baseNormalized.trippedMode) {
    nextTrippedMode = pausedModes[0];
  } else if (pausedModes.length > 1 || baseNormalized.trippedMode && pausedModes.some((m) => m !== baseNormalized.trippedMode)) {
    nextTrippedMode = void 0;
  } else if (!nextTrippedMode && trippedNow) {
    nextTrippedMode = params.fallbackMode;
  }
  const nextProtection = {
    ...baseNormalized,
    currentDayLosses: effectiveDayLosses,
    isCircuitBreakerTripped: true,
    trippedAt: baseNormalized.trippedAt || ts,
    trippedReason: tripReason,
    trippedMode: nextTrippedMode
  };
  const protectionChanged = trippedNow || nextProtection.currentDayLosses !== params.protection.currentDayLosses || nextProtection.lastLossDate !== params.protection.lastLossDate || nextProtection.trippedMode !== params.protection.trippedMode || nextProtection.trippedReason !== params.protection.trippedReason;
  return {
    bots: botsChanged ? nextBots : params.bots,
    protection: protectionChanged ? nextProtection : params.protection,
    trippedNow,
    botsChanged,
    protectionChanged,
    pausedCount,
    pausedModes,
    tripReason
  };
}
function getPriceDecimals(price) {
  if (price < 0.1) return 6;
  if (price < 10) return 4;
  return 2;
}
function roundPrice(price, referencePrice) {
  const decimals = getPriceDecimals(referencePrice);
  return Number(price.toFixed(decimals));
}
function calculateSimpleRsi(prices) {
  if (prices.length < 4) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  if (losses === 0) return gains > 0 ? 75 : 50;
  const rs = gains / losses;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}
function getAmountDecimals(price) {
  if (price >= 1e3) return 6;
  if (price >= 10) return 4;
  return 2;
}
var DEFAULT_ESTIMATED_SLIPPAGE_PCT = 3e-4;
var DEFAULT_TRAILING_PROFIT_BUFFER_PCT = 7e-4;
var MIN_DEFAULT_GROSS_EXIT_PCT = 26e-4;
var DEFAULT_SIGNAL_COOLDOWN_MS = 3e4;
var DEFAULT_MAX_PRICE_AGE_MS = 6e4;
var DEFAULT_BEARISH_CONFIRMATION_TICKS = 2;
var DEFAULT_BEARISH_EXIT_MIN_SCORE = -22;
function calculateFeeAwareTrailingThreshold(params) {
  const entryPrice = Math.max(SPOT_EPSILON, params.entryPrice);
  const referencePrice = params.referencePrice ?? entryPrice;
  const feeRate = Math.max(0, params.feeRate ?? FEE_RATE);
  const entryFeeRate = params.entryFeePaid !== void 0 && params.entryNotional !== void 0 && params.entryNotional > SPOT_EPSILON ? Math.max(feeRate, params.entryFeePaid / params.entryNotional) : feeRate;
  const slippagePct = params.estimatedSlippagePercent !== void 0 ? Math.max(0, params.estimatedSlippagePercent / 100) : DEFAULT_ESTIMATED_SLIPPAGE_PCT;
  const profitBufferPct = params.profitBufferPercent !== void 0 ? Math.max(0, params.profitBufferPercent / 100) : DEFAULT_TRAILING_PROFIT_BUFFER_PCT;
  const roundTripFeePct = entryFeeRate + feeRate * (1 + slippagePct);
  const minGrossExitPct = Math.max(
    MIN_DEFAULT_GROSS_EXIT_PCT,
    roundTripFeePct + slippagePct + profitBufferPct
  );
  const callbackPct = Math.max(
    4e-3,
    Math.min((params.trailingStopPercent ?? 1.2) / 100, 0.1)
  );
  const activationPct = Math.max(6e-3, Math.min(75e-4, minGrossExitPct + callbackPct * 0.35));
  return {
    entryPrice,
    feeRate,
    roundTripFeePct,
    slippagePct,
    profitBufferPct,
    minGrossExitPct,
    feeBreakEvenPrice: roundPrice(entryPrice * (1 + roundTripFeePct + slippagePct), referencePrice),
    minProfitLockFloor: roundPrice(entryPrice * (1 + minGrossExitPct), referencePrice),
    activationPct,
    activationPrice: entryPrice * (1 + activationPct)
  };
}
function estimateSpotNetExitPnl(params) {
  const entryPrice = Math.max(0, params.entryPrice);
  const exitPrice = Math.max(0, params.exitPrice);
  const quantity = Math.max(0, params.quantity);
  const feeRate = Math.max(0, params.feeRate ?? FEE_RATE);
  const slippagePct = params.estimatedSlippagePercent !== void 0 ? Math.max(0, params.estimatedSlippagePercent / 100) : DEFAULT_ESTIMATED_SLIPPAGE_PCT;
  const entryNotional = mulDec(entryPrice, quantity, 8);
  const entryFee = params.entryFee !== void 0 && params.entryFee >= 0 ? params.entryFee : mulDec(entryNotional, feeRate, 8);
  const effectiveExitPrice = mulDec(exitPrice, Math.max(0, 1 - slippagePct), 8);
  const exitNotional = mulDec(effectiveExitPrice, quantity, 8);
  const estimatedExitFee = mulDec(exitNotional, feeRate, 8);
  const slippageCost = mulDec(Math.max(0, subDec(exitPrice, effectiveExitPrice, 8)), quantity, 8);
  const grossPnl = mulDec(subDec(exitPrice, entryPrice, 8), quantity, 8);
  const estimatedNetPnl = subDec(
    subDec(subDec(grossPnl, slippageCost, 8), entryFee, 8),
    estimatedExitFee,
    8
  );
  const estimatedNetPnlPct = entryNotional > SPOT_EPSILON ? estimatedNetPnl / entryNotional * 100 : 0;
  return {
    entryPrice,
    exitPrice,
    effectiveExitPriceAfterSlippage: effectiveExitPrice,
    quantity,
    entryFee,
    estimatedExitFee,
    slippageCost,
    grossPnl,
    estimatedNetPnl,
    estimatedNetPnlPct
  };
}
function checkSpotOnlyExecutionEligibility(bot) {
  if (bot.strategy === "FUTURES_GRID") {
    return {
      allowed: false,
      reason: "Blocked FUTURES_GRID: current phase supports Crypto Spot Paper Trading only (1x Spot accounting)."
    };
  }
  if (typeof bot.config.leverage === "number" && bot.config.leverage > 1) {
    return {
      allowed: false,
      reason: `Blocked ${bot.config.leverage}x leveraged execution: leverage and margin trading are disabled in Spot-only scope.`
    };
  }
  if (bot.config.futuresSide === "SHORT") {
    return {
      allowed: false,
      reason: "Blocked SHORT execution: short selling is disabled in Crypto Spot-only scope."
    };
  }
  return { allowed: true };
}
function formatChartAnalysisSummary(analysis) {
  const ind = analysis.indicators;
  const emaTrend = ind.ema9 >= ind.ema21 ? "EMA9>EMA21" : "EMA9<EMA21";
  const topPattern = analysis.candlestickPatterns.find((p) => p.strength >= 2);
  const patternNote = topPattern ? ` \xB7 ${topPattern.name}` : "";
  const macdNote = ind.macdCrossover !== "NONE" ? ` \xB7 ${ind.macdCrossover}` : ` \xB7 MACD ${ind.macdHistogram >= 0 ? "+" : ""}${ind.macdHistogram.toFixed(4)}`;
  const scoreLabel = `${analysis.overallScore >= 0 ? "+" : ""}${analysis.overallScore}`;
  return `${analysis.timeframe} Candles \xB7 RSI(14) ${ind.rsi14.toFixed(1)} \xB7 ${emaTrend}${macdNote} \xB7 BB ${(ind.bollingerPercentB * 100).toFixed(0)}%${patternNote} \xB7 Score ${scoreLabel} [${analysis.verdict}]`;
}
function resolveOpenPositionsForBot(bot, context) {
  const found = /* @__PURE__ */ new Map();
  if (bot.openPosition && bot.openPosition.quantity > SPOT_EPSILON) {
    found.set(bot.openPosition.id, bot.openPosition);
  }
  for (const pos of context?.openPositions || []) {
    if (pos && pos.botId === bot.id && pos.quantity > SPOT_EPSILON && !found.has(pos.id)) {
      found.set(pos.id, pos);
    }
  }
  if (found.size === 0 && context?.existingOrders && context.existingOrders.length > 0) {
    const botOrders = context.existingOrders.filter((o) => o.botId === bot.id && o.status === "FILLED").sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime());
    let netQty = 0;
    let lastBuy = null;
    for (const ord of botOrders) {
      if (ord.side === "BUY") {
        netQty = roundQty(netQty + ord.amount);
        lastBuy = ord;
      } else if (ord.side === "SELL") {
        netQty = roundQty(Math.max(0, netQty - ord.amount));
        if (netQty <= SPOT_EPSILON) lastBuy = null;
      }
    }
    if (netQty > SPOT_EPSILON && lastBuy) {
      const [baseAsset = "BTC", quoteAsset = "USDT"] = bot.pair.split("/");
      const recId = `pos_${lastBuy.id}`;
      found.set(recId, {
        id: recId,
        botId: bot.id,
        symbol: bot.pair,
        baseAsset,
        quoteAsset,
        quantity: netQty,
        entryPrice: lastBuy.price,
        entryTotal: Number((lastBuy.price * netQty).toFixed(2)),
        entryFee: Number(lastBuy.fee || 0),
        openedAt: lastBuy.timestamp,
        entryOrderId: lastBuy.id,
        mode: lastBuy.mode || bot.mode || "PAPER"
      });
    }
  }
  return Array.from(found.values());
}
function hasOpenPositionForBot(bot, context) {
  const maxAllowed = Math.min(1, Math.max(1, bot.maxOpenPositions ?? DEFAULT_MAX_OPEN_POSITIONS));
  const openList = resolveOpenPositionsForBot(bot, context);
  return openList.length >= maxAllowed;
}
function generateInitialGridOrders(bot, currentPrice, baseAsset = "BTC", heldAssetQty = 0, heldCostBasis = 0) {
  if (bot.strategy !== "GRID") {
    return [];
  }
  if (typeof bot.config.leverage === "number" && bot.config.leverage > 1 || bot.config.futuresSide === "SHORT") {
    return [];
  }
  if (bot.openPosition && bot.openPosition.quantity > SPOT_EPSILON) {
    return [];
  }
  const investment = bot.config.investmentAmount || 5e3;
  const gridCount = Math.max(2, bot.config.gridCount || 4);
  const spread = 12e-4;
  const buyLevelCount = Math.max(1, Math.floor(gridCount / 2));
  const orderAmount = Number(
    (investment / (gridCount * 2) / Math.max(currentPrice, 1e-6)).toFixed(getAmountDecimals(currentPrice))
  );
  const orders = [];
  const createdIso = (/* @__PURE__ */ new Date()).toISOString();
  for (let i = 1; i <= buyLevelCount; i++) {
    const targetPrice = roundPrice(currentPrice * (1 - spread * i), currentPrice);
    orders.push({
      id: createUniqueId(`ord_${bot.id}_buy_${i}`),
      side: "BUY",
      type: "LIMIT",
      price: targetPrice,
      amount: orderAmount,
      total: Number((targetPrice * orderAmount).toFixed(2)),
      status: "OPEN",
      createdAt: createdIso
    });
  }
  let remainingAsset = roundQty(Math.max(0, heldAssetQty));
  const feeSafeSellFloor = heldCostBasis > 0 ? heldCostBasis * 1.0035 : 0;
  if (remainingAsset > SPOT_EPSILON && orderAmount > 0) {
    const sellLevelCount = Math.floor(gridCount / 2);
    for (let i = 1; i <= sellLevelCount; i++) {
      if (remainingAsset + SPOT_EPSILON < orderAmount) break;
      const targetPrice = roundPrice(
        Math.max(currentPrice * (1 + spread * i), feeSafeSellFloor),
        currentPrice
      );
      orders.push({
        id: createUniqueId(`ord_${bot.id}_sell_${i}`),
        side: "SELL",
        type: "LIMIT",
        price: targetPrice,
        amount: orderAmount,
        total: Number((targetPrice * orderAmount).toFixed(2)),
        status: "OPEN",
        createdAt: createdIso
      });
      remainingAsset = roundQty(Math.max(0, remainingAsset - orderAmount));
    }
  }
  return orders;
}
function buildCloseOrderAndPnl(params) {
  const {
    bot,
    position,
    execPrice,
    orderId,
    orderType,
    reasonPrefix,
    isPaperMode,
    tradingMode,
    nowIso,
    overrideCostBasis,
    overrideAllocatedEntryFee,
    overrideExitFee,
    overrideRealizedPnl,
    analysisSummary,
    requestedQuantity,
    filledQuantity,
    remainingQuantity,
    requestedPrice,
    slippage,
    slippagePercent,
    slippageCostUsdt,
    spreadAtExecution,
    spreadPercentAtExecution,
    orderStatus,
    fillLevels
  } = params;
  const qty = filledQuantity ?? position.quantity;
  const reqQty = requestedQuantity ?? qty;
  const remQty = remainingQuantity ?? Math.max(0, subDec(reqQty, qty, 8));
  const exitTotal = mulDec(execPrice, qty, 8);
  const exitFee = overrideExitFee ?? mulDec(exitTotal, FEE_RATE, 8);
  const basis = overrideCostBasis && overrideCostBasis > 0 ? overrideCostBasis : position.entryPrice;
  const grossPnl = mulDec(subDec(execPrice, basis, 8), qty, 8);
  const entryFeeAlloc = overrideAllocatedEntryFee ?? position.entryFee;
  const realizedPnl = overrideRealizedPnl ?? subDec(subDec(grossPnl, entryFeeAlloc, 8), exitFee, 8);
  const outcome = realizedPnl > 0 ? "WIN" : "LOSS";
  const status = orderStatus ?? (remQty > SPOT_EPSILON ? "PARTIALLY_FILLED" : "FILLED");
  return {
    realizedPnl,
    exitFee,
    order: {
      id: orderId,
      botId: bot.id,
      symbol: bot.pair,
      side: "SELL",
      type: orderType,
      price: execPrice,
      amount: qty,
      total: roundDec(exitTotal, 2),
      fee: exitFee,
      status,
      timestamp: nowIso,
      entryTimestamp: toUtcIso(position.openedAt) || nowIso,
      exitTimestamp: nowIso,
      isDemo: isPaperMode,
      mode: tradingMode,
      outcome,
      pnl: realizedPnl,
      reason: `${reasonPrefix} (${realizedPnl >= 0 ? "+" : "-"}$${Math.abs(realizedPnl).toFixed(2)} USDT net of fees)`,
      requestedQuantity: reqQty,
      filledQuantity: qty,
      remainingQuantity: remQty,
      requestedPrice: requestedPrice ?? execPrice,
      averageFillPrice: execPrice,
      slippage: slippage ?? 0,
      slippagePercent: slippagePercent ?? 0,
      slippageCostUsdt: slippageCostUsdt ?? 0,
      spreadAtExecution,
      spreadPercentAtExecution,
      fillLevels,
      ...analysisSummary ? { analysisSummary } : {}
    }
  };
}
function evaluateBotMarketTick(bot, ticker, isPaperMode = true, tradingMode = isPaperMode ? "PAPER" : "LIVE", context) {
  const baseAsset = (ticker.baseAsset || bot.pair.split("/")[0] || "BTC").toUpperCase();
  const quoteAsset = (ticker.quoteAsset || bot.pair.split("/")[1] || "USDT").toUpperCase();
  let workingWallet = context?.wallet ? cloneWalletAccount(context.wallet) : void 0;
  const hasExplicitHoldings = Boolean(workingWallet || context && context.holdings !== void 0);
  let workingHoldings = workingWallet ? cloneHoldings(workingWallet.holdings) : hasExplicitHoldings ? cloneHoldings(context.holdings) : (() => {
    let init = {};
    const existingPos = resolveOpenPositionsForBot(bot, context)[0];
    if (existingPos && existingPos.quantity > 0) {
      init = applyBuyToHoldingsRecord(
        init,
        baseAsset,
        existingPos.quantity,
        existingPos.entryPrice,
        existingPos.entryFee || 0,
        existingPos.openedAt
      );
      const openSellsQty = (bot.activeGridOrders || []).filter((o) => o.status === "OPEN" && o.side === "SELL").reduce((s, o) => addDec(s, o.amount, 8), 0);
      if (openSellsQty > SPOT_EPSILON) {
        const res = reserveSpotAssetForSell(init, baseAsset, Math.min(existingPos.quantity, openSellsQty));
        if (res.ok) init = res.holdings;
      }
    }
    return init;
  })();
  if (bot.status !== "RUNNING") {
    return {
      updatedBot: bot,
      executedOrders: [],
      canceledOrders: [],
      rejectedOrders: [],
      updatedHoldings: workingHoldings,
      updatedWallet: workingWallet,
      pnlChange: 0,
      occurredLoss: false
    };
  }
  if (!context?.skipLock && !acquireBotExecutionLock(bot.id)) {
    return {
      updatedBot: bot,
      executedOrders: [],
      canceledOrders: [],
      rejectedOrders: [],
      updatedHoldings: workingHoldings,
      pnlChange: 0,
      occurredLoss: false
    };
  }
  try {
    const nowDate = context?.now || /* @__PURE__ */ new Date();
    const nowMs = nowDate.getTime();
    const nowIso = nowDate.toISOString();
    const todayUtc = getTradingDateKey(nowDate);
    const currentPrice = ticker.price;
    const spotEligibility = checkSpotOnlyExecutionEligibility(bot);
    if (!spotEligibility.allowed) {
      const blockedReason = spotEligibility.reason || "Blocked non-Spot execution in Spot-only scope.";
      return {
        updatedBot: {
          ...bot,
          lastActivityAt: nowIso,
          logs: [
            {
              id: createUniqueId("l_spot_only"),
              timestamp: nowIso,
              level: "WARN",
              message: `\u{1F6D1} [SPOT-ONLY SCOPE] ${blockedReason}`
            },
            ...bot.logs
          ].slice(0, 50)
        },
        executedOrders: [],
        canceledOrders: [],
        rejectedOrders: [
          {
            id: createUniqueId(`ord_${bot.id}_spot_only_rej`),
            botId: bot.id,
            symbol: bot.pair,
            side: "BUY",
            type: "MARKET",
            price: Number.isFinite(currentPrice) ? currentPrice : 0,
            amount: 0,
            total: 0,
            fee: 0,
            status: "CANCELED",
            timestamp: nowIso,
            isDemo: isPaperMode,
            mode: tradingMode,
            outcome: "CANCELED",
            reason: blockedReason
          }
        ],
        updatedHoldings: workingHoldings,
        updatedWallet: workingWallet,
        pnlChange: 0,
        occurredLoss: false
      };
    }
    if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
      return {
        updatedBot: {
          ...bot,
          lastActivityAt: nowIso,
          logs: [
            {
              id: createUniqueId("l_badpx"),
              timestamp: nowIso,
              level: "WARN",
              message: `\u26A0\uFE0F [MARKET DATA REJECTED] Invalid or unavailable price for ${bot.pair} \u2014 skipping execution.`
            },
            ...bot.logs
          ].slice(0, 50)
        },
        executedOrders: [],
        canceledOrders: [],
        rejectedOrders: [],
        updatedHoldings: workingHoldings,
        updatedWallet: workingWallet,
        pnlChange: 0,
        occurredLoss: false
      };
    }
    const tickerTs = typeof ticker.timestamp === "number" ? ticker.timestamp : ticker.updatedAt ? Date.parse(ticker.updatedAt) : void 0;
    const maxPriceAgeMs = Math.max(1e3, bot.config.maxPriceAgeMs ?? DEFAULT_MAX_PRICE_AGE_MS);
    if (tickerTs !== void 0 && (!Number.isFinite(tickerTs) || nowMs - tickerTs > maxPriceAgeMs)) {
      const ageSec = Number.isFinite(tickerTs) ? Math.round((nowMs - tickerTs) / 1e3) : -1;
      return {
        updatedBot: {
          ...bot,
          lastActivityAt: nowIso,
          logs: [
            {
              id: createUniqueId("l_stale"),
              timestamp: nowIso,
              level: "WARN",
              message: `\u26A0\uFE0F [STALE MARKET DATA] Rejected quote (${ageSec}s old > ${Math.round(maxPriceAgeMs / 1e3)}s max age) \u2014 no trade executed.`
            },
            ...bot.logs
          ].slice(0, 50)
        },
        executedOrders: [],
        canceledOrders: [],
        rejectedOrders: [],
        updatedHoldings: workingHoldings,
        updatedWallet: workingWallet,
        pnlChange: 0,
        occurredLoss: false
      };
    }
    const isSyntheticTicker = ticker.isSynthetic === true || ticker.source === "SYNTHETIC" || ticker.source === "FALLBACK";
    const useOrderBookExecution = context?.orderBook !== void 0 || Boolean(context?.requireOrderBook);
    let activeOrderBook = null;
    if (useOrderBookExecution) {
      const obValidation = validateOrderBookSnapshot(context?.orderBook, nowMs, maxPriceAgeMs);
      const bookSymClean = (context?.orderBook?.symbol || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      const botSymClean = bot.pair.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      if (!obValidation.valid || !context?.orderBook || bookSymClean !== botSymClean) {
        const rejMsg = !obValidation.valid ? obValidation.reason || `Unavailable Binance Spot order book for ${bot.pair}.` : `Order book symbol mismatch (${bookSymClean} != ${botSymClean}).`;
        return {
          updatedBot: {
            ...bot,
            lastActivityAt: nowIso,
            logs: [
              {
                id: createUniqueId("l_ob_rej"),
                timestamp: nowIso,
                level: "WARN",
                message: `\u26A0\uFE0F [ORDER BOOK REJECTED] ${rejMsg}`
              },
              ...bot.logs
            ].slice(0, 50)
          },
          executedOrders: [],
          canceledOrders: [],
          rejectedOrders: [],
          updatedHoldings: workingHoldings,
          updatedWallet: workingWallet,
          pnlChange: 0,
          occurredLoss: false
        };
      }
      if (context?.bookTicker) {
        const btCheck = validateBookTickerQuote(context.bookTicker, nowMs, maxPriceAgeMs);
        if (!btCheck.valid) {
          return {
            updatedBot: {
              ...bot,
              lastActivityAt: nowIso,
              logs: [
                {
                  id: createUniqueId("l_bt_rej"),
                  timestamp: nowIso,
                  level: "WARN",
                  message: `\u26A0\uFE0F [BOOK TICKER REJECTED] ${btCheck.reason || "Invalid or stale bookTicker"}`
                },
                ...bot.logs
              ].slice(0, 50)
            },
            executedOrders: [],
            canceledOrders: [],
            rejectedOrders: [],
            updatedHoldings: workingHoldings,
            updatedWallet: workingWallet,
            pnlChange: 0,
            occurredLoss: false
          };
        }
      }
      activeOrderBook = context.orderBook;
    }
    const executedHistoryOrders = [];
    const canceledHistoryOrders = [];
    const rejectedOrders = [];
    const newLogs = [];
    let pnlDelta = 0;
    let winDelta = 0;
    let lossDelta = 0;
    let occurredLoss = false;
    let nextConfig = { ...bot.config };
    let nextOpenPosition = resolveOpenPositionsForBot(bot, context)[0] || null;
    let nextLastEntryPrice = nextOpenPosition?.entryPrice ?? bot.lastEntryPrice;
    let nextHighWatermark = nextOpenPosition ? Math.max(bot.highWatermarkPrice ?? nextOpenPosition.entryPrice, nextOpenPosition.entryPrice) : void 0;
    let nextActiveTrailingStop = nextOpenPosition ? bot.activeTrailingStopPrice : void 0;
    let nextLastExecutionTimestamp = bot.lastExecutionTimestamp;
    let nextBearishConfirmCount = nextOpenPosition ? bot.bearishConfirmationCount || 0 : 0;
    let nextDailyLosses = bot.lastLossDate === todayUtc ? bot.dailyLosses || 0 : 0;
    let nextLastLossDate = todayUtc;
    let nextStatus = bot.status;
    let nextPausedBy = bot.pausedBy;
    let nextPauseReason = bot.pauseReason;
    let nextPausedMode = bot.pausedMode;
    const existingOrderIds = new Set((context?.existingOrders || []).map((o) => o.id));
    const processedSignalKeys = [...bot.processedSignalKeys || []];
    const processedKeySet = new Set(processedSignalKeys);
    const tickSig = `${currentPrice}|${(ticker.sparkline || []).slice(-6).join(",")}`;
    const isDuplicateTick = bot.lastProcessedTickSignature === tickSig;
    const isGridBot = bot.strategy === "GRID";
    const hadNoGridOrders = isGridBot && (!bot.activeGridOrders || bot.activeGridOrders.length === 0);
    const heldInitBasis = workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
    let currentGridOrders = isGridBot ? hadNoGridOrders ? generateInitialGridOrders(
      { ...bot, openPosition: nextOpenPosition },
      currentPrice,
      baseAsset,
      nextOpenPosition ? 0 : getAvailableAssetQty(workingHoldings, baseAsset),
      heldInitBasis
    ) : [...bot.activeGridOrders || []] : [];
    if (workingWallet && hadNoGridOrders && currentGridOrders.length > 0) {
      const reservedInitialOrders = [];
      for (const initOrd of currentGridOrders) {
        if (initOrd.side === "BUY") {
          const rBuy = reserveBuyOrderCash(workingWallet, {
            orderId: initOrd.id,
            botId: bot.id,
            symbol: bot.pair,
            principal: mulDec(initOrd.price, initOrd.amount, 8),
            bot: { ...bot, openPosition: nextOpenPosition },
            now: nowDate
          });
          if (rBuy.ok) {
            workingWallet = rBuy.wallet;
            reservedInitialOrders.push(initOrd);
          }
        } else {
          const rSell = reserveSellOrderAsset(workingWallet, {
            orderId: initOrd.id,
            botId: bot.id,
            symbol: bot.pair,
            quantity: initOrd.amount,
            now: nowDate
          });
          if (rSell.ok) {
            workingWallet = rSell.wallet;
            workingHoldings = cloneHoldings(workingWallet.holdings);
            reservedInitialOrders.push(initOrd);
          }
        }
      }
      currentGridOrders = reservedInitialOrders;
    }
    const chartAnalysis = context?.chartAnalysis && context.chartAnalysis.candleCount >= 20 ? context.chartAnalysis : null;
    const chartSummaryText = chartAnalysis ? formatChartAnalysisSummary(chartAnalysis) : void 0;
    if (hadNoGridOrders && currentGridOrders.length > 0) {
      const gridLabel = bot.strategy === "FUTURES_GRID" ? "Futures GRID" : "Spot GRID";
      const chartNote = chartAnalysis ? ` \xB7 Chart ${chartAnalysis.timeframe} RSI(14) ${chartAnalysis.indicators.rsi14.toFixed(1)} [${chartAnalysis.verdict}]` : "";
      newLogs.push({
        id: createUniqueId("l_init"),
        timestamp: nowIso,
        level: "INFO",
        message: `\u{1F916} [INIT] Synced ${currentGridOrders.length} active ${gridLabel} orders around $${currentPrice.toLocaleString()} USDT${chartNote}`
      });
    }
    const updatedGridOrders = [];
    let closedPositionThisTick = false;
    const releaseOrderReservation = (go, reason) => {
      const totalQty = go.requestedQuantity ?? go.amount;
      const filledSoFar = go.filledQuantity ?? 0;
      const remainingQty = Math.max(0, go.remainingQuantity ?? subDec(totalQty, filledSoFar, 8));
      if (go.side === "SELL") {
        if (remainingQty <= SPOT_EPSILON) return;
        if (workingWallet) {
          const relSell = cancelSellOrderReservation(workingWallet, {
            orderId: go.id,
            botId: bot.id,
            symbol: bot.pair,
            quantity: remainingQty,
            reason,
            now: nowDate
          });
          workingWallet = relSell.wallet;
          workingHoldings = cloneHoldings(workingWallet.holdings);
        } else {
          workingHoldings = releaseSpotAssetReservation(workingHoldings, baseAsset, remainingQty);
        }
      } else if (go.side === "BUY" && workingWallet) {
        const relBuy = cancelBuyOrderReservation(workingWallet, {
          orderId: go.id,
          reason,
          now: nowDate
        });
        workingWallet = relBuy.wallet;
      }
    };
    const cancelAllOpenGridOrders = (reason, sideFilter) => {
      for (let i = 0; i < currentGridOrders.length; i++) {
        const go = currentGridOrders[i];
        if ((go.status === "OPEN" || go.status === "PARTIALLY_FILLED") && (!sideFilter || go.side === sideFilter)) {
          releaseOrderReservation(go, reason);
          const remQty = Math.max(
            0,
            go.remainingQuantity ?? subDec(go.requestedQuantity ?? go.amount, go.filledQuantity ?? 0, 8)
          );
          currentGridOrders[i] = { ...go, status: "CANCELED", outcome: "CANCELED", reason };
          canceledHistoryOrders.push({
            id: go.id,
            botId: bot.id,
            symbol: bot.pair,
            side: go.side,
            type: go.type,
            price: go.averageFillPrice ?? go.price,
            amount: go.amount,
            total: go.total,
            fee: 0,
            status: "CANCELED",
            timestamp: nowIso,
            isDemo: isPaperMode,
            mode: tradingMode,
            outcome: "CANCELED",
            reason,
            requestedQuantity: go.requestedQuantity ?? go.amount,
            filledQuantity: go.filledQuantity ?? 0,
            remainingQuantity: remQty,
            requestedPrice: go.requestedPrice ?? go.price,
            averageFillPrice: go.averageFillPrice,
            expiresAt: go.expiresAt
          });
        }
      }
    };
    const recordBotLossAndCheckLimit = (realizedPnl) => {
      if (realizedPnl < 0) {
        occurredLoss = true;
        nextDailyLosses += 1;
        const botMaxLosses = bot.config.maxLossesPerDay;
        if (typeof botMaxLosses === "number" && botMaxLosses > 0 && nextDailyLosses >= botMaxLosses) {
          nextStatus = "PAUSED";
          nextPausedBy = "BOT_LOSS_LIMIT";
          nextPauseReason = `Bot daily loss limit reached (${nextDailyLosses}/${botMaxLosses})`;
          nextPausedMode = tradingMode;
          newLogs.push({
            id: createUniqueId("l_blim"),
            timestamp: nowIso,
            level: "ERROR",
            message: `\u{1F6D1} [BOT PAUSED] ${nextPauseReason}`
          });
        }
      }
    };
    const executeCloseSell = (params) => {
      const { pos, orderId, orderType, execPrice, qty, fromReserved, reasonPrefix, isLimitBookSell, idempotencyKey } = params;
      let actualExecPrice = execPrice;
      let actualSoldQty = qty;
      let actualRemainingQty = 0;
      let requestedPrice = execPrice;
      let slippage = 0;
      let slippagePercent = 0;
      let slippageCostUsdt = 0;
      let spreadAtExecution = void 0;
      let spreadPercentAtExecution = void 0;
      let fillLevels = void 0;
      if (activeOrderBook) {
        const sim = simulateOrderBookMatch({
          side: "SELL",
          type: isLimitBookSell ? orderType : "MARKET",
          symbol: bot.pair,
          quantityToFill: qty,
          limitPrice: isLimitBookSell ? execPrice : void 0,
          orderBook: activeOrderBook,
          nowMs,
          maxAgeMs: maxPriceAgeMs
        });
        if (!sim.matched || sim.filledQuantity <= SPOT_EPSILON) {
          return {
            ok: false,
            realizedPnl: 0,
            soldQty: 0,
            remainingQty: qty,
            reason: sim.rejectReason || sim.unfilledReason || "Insufficient BID liquidity on Spot order book."
          };
        }
        actualExecPrice = sim.averageFillPrice;
        actualSoldQty = sim.filledQuantity;
        actualRemainingQty = sim.remainingQuantity;
        requestedPrice = sim.requestedPrice;
        slippage = sim.slippage;
        slippagePercent = sim.slippagePercent;
        slippageCostUsdt = sim.slippageCostUsdt;
        spreadAtExecution = sim.spread;
        spreadPercentAtExecution = sim.spreadPercent;
        fillLevels = sim.fillLevels;
      }
      const proportionalPosFee = mulDec(
        pos.entryFee,
        divDec(actualSoldQty, Math.max(pos.quantity, SPOT_EPSILON), 8),
        8
      );
      if (workingWallet) {
        const wSell = executeSpotSell(workingWallet, {
          orderId,
          botId: bot.id,
          symbol: bot.pair,
          price: actualExecPrice,
          quantity: actualSoldQty,
          fromReserved,
          fallbackEntryFee: proportionalPosFee,
          idempotencyKey,
          now: nowDate
        });
        if (!wSell.ok) {
          return { ok: false, realizedPnl: 0, soldQty: 0, remainingQty: qty, reason: wSell.reason };
        }
        workingWallet = wSell.wallet;
        workingHoldings = cloneHoldings(workingWallet.holdings);
        const holdingCost = workingWallet.holdings[baseAsset]?.averageCostBasis;
        const { order: order2 } = buildCloseOrderAndPnl({
          bot,
          position: { ...pos, quantity: actualSoldQty },
          execPrice: actualExecPrice,
          orderId,
          orderType,
          reasonPrefix,
          isPaperMode,
          tradingMode,
          nowIso,
          overrideCostBasis: holdingCost && holdingCost > 0 ? holdingCost : pos.entryPrice,
          overrideAllocatedEntryFee: wSell.allocatedEntryFee,
          overrideExitFee: wSell.fee,
          overrideRealizedPnl: wSell.realizedPnl,
          analysisSummary: chartSummaryText,
          requestedQuantity: qty,
          filledQuantity: actualSoldQty,
          remainingQuantity: actualRemainingQty,
          requestedPrice,
          slippage,
          slippagePercent,
          slippageCostUsdt,
          spreadAtExecution,
          spreadPercentAtExecution,
          orderStatus: actualRemainingQty > SPOT_EPSILON ? "PARTIALLY_FILLED" : "FILLED",
          fillLevels
        });
        return {
          ok: true,
          order: order2,
          realizedPnl: wSell.realizedPnl ?? 0,
          soldQty: actualSoldQty,
          remainingQty: actualRemainingQty
        };
      }
      const sellResult = applySellToHoldingsRecord(
        workingHoldings,
        baseAsset,
        actualSoldQty,
        actualExecPrice,
        mulDec(mulDec(actualExecPrice, actualSoldQty, 8), FEE_RATE, 8),
        fromReserved,
        nowIso,
        proportionalPosFee
      );
      if (!sellResult.ok) {
        return { ok: false, realizedPnl: 0, soldQty: 0, remainingQty: qty, reason: sellResult.reason };
      }
      workingHoldings = sellResult.holdings;
      const { order, realizedPnl } = buildCloseOrderAndPnl({
        bot,
        position: { ...pos, quantity: actualSoldQty },
        execPrice: actualExecPrice,
        orderId,
        orderType,
        reasonPrefix,
        isPaperMode,
        tradingMode,
        nowIso,
        overrideCostBasis: sellResult.averageCostBasis > 0 ? sellResult.averageCostBasis : pos.entryPrice,
        overrideAllocatedEntryFee: sellResult.allocatedEntryFee,
        overrideRealizedPnl: sellResult.netRealizedPnl,
        analysisSummary: chartSummaryText,
        requestedQuantity: qty,
        filledQuantity: actualSoldQty,
        remainingQuantity: actualRemainingQty,
        requestedPrice,
        slippage,
        slippagePercent,
        slippageCostUsdt,
        spreadAtExecution,
        spreadPercentAtExecution,
        orderStatus: actualRemainingQty > SPOT_EPSILON ? "PARTIALLY_FILLED" : "FILLED",
        fillLevels
      });
      return {
        ok: true,
        order,
        realizedPnl,
        soldQty: actualSoldQty,
        remainingQty: actualRemainingQty
      };
    };
    if (nextOpenPosition && nextOpenPosition.quantity > SPOT_EPSILON) {
      const pos = nextOpenPosition;
      const stopLossPct = (bot.config.stopLossPercent ?? 0) / 100;
      const slTriggerPrice = stopLossPct > 0 ? pos.entryPrice * (1 - stopLossPct) : -1;
      const openSellReservedForPos = currentGridOrders.filter((o) => (o.status === "OPEN" || o.status === "PARTIALLY_FILLED") && o.side === "SELL").reduce(
        (s, o) => addDec(s, Math.max(0, o.remainingQuantity ?? subDec(o.requestedQuantity ?? o.amount, o.filledQuantity ?? 0, 8)), 8),
        0
      );
      const applySellOutcomeToPosition = (sellRes) => {
        const soldOrder = sellRes.order;
        const realizedPnl = sellRes.realizedPnl;
        const soldQty = sellRes.soldQty;
        const remQty = sellRes.remainingQty;
        pnlDelta = addDec(pnlDelta, realizedPnl, 8);
        if (realizedPnl > 0) winDelta += 1;
        else lossDelta += 1;
        recordBotLossAndCheckLimit(realizedPnl);
        executedHistoryOrders.push(soldOrder);
        if (remQty <= SPOT_EPSILON) {
          nextOpenPosition = null;
          nextLastEntryPrice = void 0;
          nextHighWatermark = void 0;
          nextActiveTrailingStop = void 0;
          closedPositionThisTick = true;
        } else {
          const soldRatio = divDec(soldQty, Math.max(pos.quantity, SPOT_EPSILON), 8);
          const feeUsed = mulDec(pos.entryFee, Math.min(1, soldRatio), 8);
          nextOpenPosition = {
            ...pos,
            quantity: remQty,
            entryTotal: mulDec(pos.entryPrice, remQty, 8),
            entryFee: Math.max(0, subDec(pos.entryFee, feeUsed, 8))
          };
          closedPositionThisTick = false;
        }
        nextLastExecutionTimestamp = nowMs;
        nextBearishConfirmCount = 0;
        return { soldOrder, realizedPnl, soldQty, remQty };
      };
      if (stopLossPct > 0 && currentPrice <= slTriggerPrice) {
        const slValidation = validateSpotSellOrder({
          holdings: workingHoldings,
          baseAsset,
          sellQty: pos.quantity,
          alreadyReservedForOrder: openSellReservedForPos
        });
        if (slValidation.valid) {
          if (openSellReservedForPos > 0) {
            cancelAllOpenGridOrders("Stop-Loss triggered on open position", "SELL");
          }
          const slOrderId = createUniqueId(`ord_${bot.id}_sl`);
          const sellResult = executeCloseSell({
            pos,
            orderId: slOrderId,
            orderType: "STOP_LOSS",
            execPrice: currentPrice,
            qty: pos.quantity,
            fromReserved: false,
            reasonPrefix: `[RISK PROTECTION] Stop-Loss hit at $${currentPrice.toFixed(getPriceDecimals(currentPrice))} (Entry $${pos.entryPrice.toFixed(getPriceDecimals(pos.entryPrice))})`
          });
          if (sellResult.ok && sellResult.order) {
            const { soldOrder, realizedPnl, soldQty } = applySellOutcomeToPosition({
              order: sellResult.order,
              realizedPnl: sellResult.realizedPnl,
              soldQty: sellResult.soldQty,
              remainingQty: sellResult.remainingQty
            });
            newLogs.push({
              id: createUniqueId("l_sl"),
              timestamp: nowIso,
              level: "ERROR",
              message: `\u{1F534} [RISK PROTECTION \xB7 STOP-LOSS] Closed ${soldQty} ${baseAsset} at $${soldOrder.price} (Net PnL: ${realizedPnl >= 0 ? "+" : "-"}$${Math.abs(realizedPnl).toFixed(2)} USDT)`
            });
          }
        } else {
          rejectedOrders.push({
            id: createUniqueId(`ord_${bot.id}_sl_rej`),
            botId: bot.id,
            symbol: bot.pair,
            side: "SELL",
            type: "STOP_LOSS",
            price: currentPrice,
            amount: pos.quantity,
            total: roundDec(mulDec(currentPrice, pos.quantity, 8), 2),
            fee: 0,
            status: "CANCELED",
            timestamp: nowIso,
            isDemo: isPaperMode,
            mode: tradingMode,
            outcome: "CANCELED",
            reason: slValidation.reason
          });
        }
      }
      const maxDrawdownPct = (bot.config.maxDrawdownPercent ?? 0) / 100;
      if (!closedPositionThisTick && maxDrawdownPct > 0 && currentPrice <= pos.entryPrice * (1 - maxDrawdownPct) && nextOpenPosition) {
        const activePos = nextOpenPosition;
        const ddValidation = validateSpotSellOrder({
          holdings: workingHoldings,
          baseAsset,
          sellQty: activePos.quantity,
          alreadyReservedForOrder: openSellReservedForPos
        });
        if (ddValidation.valid) {
          if (openSellReservedForPos > 0) {
            cancelAllOpenGridOrders("Emergency max drawdown triggered on open position", "SELL");
          }
          const ddOrderId = createUniqueId(`ord_${bot.id}_dd`);
          const sellResult = executeCloseSell({
            pos: activePos,
            orderId: ddOrderId,
            orderType: "STOP_LOSS",
            execPrice: currentPrice,
            qty: activePos.quantity,
            fromReserved: false,
            reasonPrefix: `[RISK PROTECTION] Emergency Max Drawdown (-${(maxDrawdownPct * 100).toFixed(1)}%) exit at $${currentPrice.toFixed(getPriceDecimals(currentPrice))}`
          });
          if (sellResult.ok && sellResult.order) {
            const { soldOrder, realizedPnl, soldQty } = applySellOutcomeToPosition({
              order: sellResult.order,
              realizedPnl: sellResult.realizedPnl,
              soldQty: sellResult.soldQty,
              remainingQty: sellResult.remainingQty
            });
            newLogs.push({
              id: createUniqueId("l_dd"),
              timestamp: nowIso,
              level: "ERROR",
              message: `\u{1F6A8} [RISK PROTECTION \xB7 MAX DRAWDOWN] Emergency exit ${soldQty} ${baseAsset} at $${soldOrder.price} (Net PnL: ${realizedPnl >= 0 ? "+" : "-"}$${Math.abs(realizedPnl).toFixed(2)} USDT)`
            });
          }
        }
      }
      if (!closedPositionThisTick && bot.config.trailingStopEnabled && nextOpenPosition) {
        const activePos = nextOpenPosition;
        const walletAvgBasis = workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
        const entryRef = Math.max(activePos.entryPrice, walletAvgBasis > 0 ? walletAvgBasis : 0);
        const peak = Math.max(nextHighWatermark ?? entryRef, currentPrice);
        nextHighWatermark = peak;
        const baseCallbackPct = Math.max(4e-3, Math.min((bot.config.trailingStopPercent ?? 1.2) / 100, 0.1));
        const peakGainRatio = (peak - entryRef) / Math.max(entryRef, SPOT_EPSILON);
        const configuredTpRatio = Math.max(0, (bot.config.takeProfitPercent ?? 0) / 100);
        const widenTrailForRunner = configuredTpRatio >= 0.02 && bot.strategy !== "SCALP";
        const effectiveBaseCallbackPct = widenTrailForRunner ? Math.max(baseCallbackPct, 0.01) : baseCallbackPct;
        const callbackPct = configuredTpRatio >= 0.012 && peakGainRatio >= configuredTpRatio * 0.7 ? Math.min(effectiveBaseCallbackPct, Math.max(5e-3, peakGainRatio * 0.35)) : effectiveBaseCallbackPct;
        const trailingCalc = calculateFeeAwareTrailingThreshold({
          entryPrice: entryRef,
          referencePrice: currentPrice,
          entryFeePaid: activePos.entryFee,
          entryNotional: activePos.entryTotal,
          estimatedSlippagePercent: bot.config.estimatedSlippagePercent,
          profitBufferPercent: bot.config.trailingProfitBufferPercent,
          trailingStopPercent: bot.config.trailingStopPercent
        });
        const minProfitLockFloor = trailingCalc.minProfitLockFloor;
        const stage2ProfitFloor = widenTrailForRunner ? roundPrice(
          Math.max(minProfitLockFloor, entryRef * (1 + Math.min(8e-3, configuredTpRatio * 0.28))),
          currentPrice
        ) : minProfitLockFloor;
        const activationPrice = widenTrailForRunner ? Math.max(
          trailingCalc.activationPrice,
          entryRef * (1 + Math.min(0.011, configuredTpRatio * 0.4))
        ) : trailingCalc.activationPrice;
        const hasStopLoss = (bot.config.stopLossPercent ?? 0) > 0;
        const earlyBreakevenArmPrice = roundPrice(
          configuredTpRatio >= 0.03 ? entryRef * Math.max(1.0085, 1 + configuredTpRatio * 0.28) : entryRef * Math.max(1.0055, 1 + trailingCalc.minGrossExitPct + 2e-3),
          currentPrice
        );
        const effectiveTrailingFloor = nextActiveTrailingStop ? Math.max(nextActiveTrailingStop, minProfitLockFloor) : void 0;
        if (effectiveTrailingFloor && currentPrice <= effectiveTrailingFloor && (hasStopLoss || currentPrice >= trailingCalc.feeBreakEvenPrice)) {
          const trailValidation = validateSpotSellOrder({
            holdings: workingHoldings,
            baseAsset,
            sellQty: activePos.quantity,
            alreadyReservedForOrder: openSellReservedForPos
          });
          if (trailValidation.valid) {
            if (openSellReservedForPos > 0) {
              cancelAllOpenGridOrders("Trailing Stop-Loss triggered on open position", "SELL");
            }
            const trailOrderId = createUniqueId(`ord_${bot.id}_trail_sl`);
            const trailOrderType = currentPrice >= trailingCalc.feeBreakEvenPrice ? "TAKE_PROFIT" : "STOP_LOSS";
            const sellResult = executeCloseSell({
              pos: activePos,
              orderId: trailOrderId,
              orderType: trailOrderType,
              execPrice: currentPrice,
              qty: activePos.quantity,
              fromReserved: false,
              reasonPrefix: `[STRATEGY SIGNAL] Fee/Slippage-Aware ${peak >= activationPrice ? "Trailing SL" : "Breakeven Shield"} exit at $${currentPrice.toFixed(getPriceDecimals(currentPrice))} (Floor $${effectiveTrailingFloor.toFixed(getPriceDecimals(currentPrice))}, Peak $${peak.toFixed(getPriceDecimals(currentPrice))}; subject to slippage)`
            });
            if (sellResult.ok && sellResult.order) {
              const { soldOrder, realizedPnl, soldQty } = applySellOutcomeToPosition({
                order: sellResult.order,
                realizedPnl: sellResult.realizedPnl,
                soldQty: sellResult.soldQty,
                remainingQty: sellResult.remainingQty
              });
              newLogs.push({
                id: createUniqueId("l_tsl"),
                timestamp: nowIso,
                level: realizedPnl > 0 ? "SUCCESS" : "WARN",
                message: `\u{1F512} [TRAILING SL EXIT] Closed ${soldQty} ${baseAsset} at $${soldOrder.price} (Net PnL: ${realizedPnl >= 0 ? "+" : "-"}$${Math.abs(realizedPnl).toFixed(2)} USDT)`
              });
            }
          }
        } else if (peak >= activationPrice) {
          const candidateFloor = roundPrice(Math.max(stage2ProfitFloor, peak * (1 - callbackPct)), currentPrice);
          const prevFloor = nextActiveTrailingStop || 0;
          if (candidateFloor > prevFloor) {
            nextActiveTrailingStop = candidateFloor;
            if (!prevFloor) {
              newLogs.push({
                id: createUniqueId("l_tsl_arm"),
                timestamp: nowIso,
                level: "INFO",
                message: `\u{1F6E1}\uFE0F [TRAILING SL ARMED] Fee & slippage-aware floor set at $${candidateFloor} (+${(trailingCalc.minGrossExitPct * 100).toFixed(2)}% threshold; Peak $${peak})`
              });
            }
          }
        } else if (hasStopLoss && peak >= earlyBreakevenArmPrice && !nextActiveTrailingStop) {
          nextActiveTrailingStop = minProfitLockFloor;
          newLogs.push({
            id: createUniqueId("l_be_arm"),
            timestamp: nowIso,
            level: "INFO",
            message: `\u{1F6E1}\uFE0F [BREAKEVEN SHIELD ARMED] Trade moved into green profit (Peak $${peak}) \xB7 Floor locked @ $${minProfitLockFloor} (fees covered)`
          });
        }
      }
      if (!closedPositionThisTick && !isGridBot && nextOpenPosition) {
        const activePos = nextOpenPosition;
        const tpPct = (bot.config.takeProfitPercent ?? 0) / 100;
        const walletAvgBasis = workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
        const tpBasis = Math.max(activePos.entryPrice, walletAvgBasis > 0 ? walletAvgBasis : 0);
        const tpEstimate = estimateSpotNetExitPnl({
          entryPrice: tpBasis,
          exitPrice: currentPrice,
          quantity: activePos.quantity,
          entryFee: activePos.entryFee,
          estimatedSlippagePercent: bot.config.estimatedSlippagePercent
        });
        const tpMinThreshold = calculateFeeAwareTrailingThreshold({
          entryPrice: tpBasis,
          referencePrice: currentPrice,
          entryFeePaid: activePos.entryFee,
          entryNotional: activePos.entryTotal,
          estimatedSlippagePercent: bot.config.estimatedSlippagePercent,
          profitBufferPercent: bot.config.trailingProfitBufferPercent
        }).minProfitLockFloor;
        if (tpPct > 0 && currentPrice >= tpBasis * (1 + tpPct) && currentPrice >= tpMinThreshold && tpEstimate.estimatedNetPnl > 0) {
          const tpValidation = validateSpotSellOrder({
            holdings: workingHoldings,
            baseAsset,
            sellQty: activePos.quantity
          });
          if (tpValidation.valid) {
            const tpOrderId = createUniqueId(`ord_${bot.id}_tp`);
            const sellResult = executeCloseSell({
              pos: activePos,
              orderId: tpOrderId,
              orderType: "TAKE_PROFIT",
              execPrice: currentPrice,
              qty: activePos.quantity,
              fromReserved: false,
              reasonPrefix: `[STRATEGY SIGNAL] Take-Profit target reached at $${currentPrice.toFixed(getPriceDecimals(currentPrice))}`
            });
            if (sellResult.ok && sellResult.order) {
              const { soldOrder, realizedPnl, soldQty } = applySellOutcomeToPosition({
                order: sellResult.order,
                realizedPnl: sellResult.realizedPnl,
                soldQty: sellResult.soldQty,
                remainingQty: sellResult.remainingQty
              });
              newLogs.push({
                id: createUniqueId("l_tp"),
                timestamp: nowIso,
                level: realizedPnl > 0 ? "SUCCESS" : "WARN",
                message: `\u{1F7E2} [TAKE-PROFIT] Closed ${soldQty} ${baseAsset} at $${soldOrder.price} (Net PnL: ${realizedPnl >= 0 ? "+" : "-"}$${Math.abs(realizedPnl).toFixed(2)} USDT)`
              });
            }
          }
        }
      }
    }
    if (isGridBot) {
      let openedPositionThisTick = false;
      for (let i = 0; i < currentGridOrders.length; i++) {
        const order = currentGridOrders[i];
        if (order.status !== "OPEN" && order.status !== "PARTIALLY_FILLED") {
          updatedGridOrders.push(order);
          continue;
        }
        const totalOrderQty = order.requestedQuantity ?? order.amount;
        const priorFilledQty = order.filledQuantity ?? 0;
        const remainingOrderQty = Math.max(0, order.remainingQuantity ?? subDec(totalOrderQty, priorFilledQty, 8));
        if (order.expiresAt) {
          const expMs = Date.parse(order.expiresAt);
          if (Number.isFinite(expMs) && nowMs >= expMs) {
            const expiredReason = `Order #${order.id.slice(-4)} expired (${order.expiresAt})`;
            releaseOrderReservation(order, expiredReason);
            updatedGridOrders.push({
              ...order,
              status: "EXPIRED",
              outcome: "CANCELED",
              reason: expiredReason
            });
            canceledHistoryOrders.push({
              id: order.id,
              botId: bot.id,
              symbol: bot.pair,
              side: order.side,
              type: order.type,
              price: order.averageFillPrice ?? order.price,
              amount: order.amount,
              total: order.total,
              fee: 0,
              status: "EXPIRED",
              timestamp: nowIso,
              isDemo: isPaperMode,
              mode: tradingMode,
              outcome: "CANCELED",
              reason: expiredReason,
              requestedQuantity: totalOrderQty,
              filledQuantity: priorFilledQty,
              remainingQuantity: remainingOrderQty,
              requestedPrice: order.requestedPrice ?? order.price,
              averageFillPrice: order.averageFillPrice,
              expiresAt: order.expiresAt
            });
            newLogs.push({
              id: createUniqueId("l_exp"),
              timestamp: nowIso,
              level: "WARN",
              message: `\u231B [ORDER EXPIRED] Released remaining ${remainingOrderQty} ${baseAsset} from ${order.side} #${order.id.slice(-4)}.`
            });
            continue;
          }
        }
        if (order.status === "OPEN" && (order.fillCount ?? 0) === 0 && existingOrderIds.has(order.id)) {
          releaseOrderReservation(order, "Duplicate order ID rejected");
          updatedGridOrders.push({
            ...order,
            status: "CANCELED",
            outcome: "CANCELED",
            reason: "Duplicate order ID rejected"
          });
          continue;
        }
        const isBuyTriggered = activeOrderBook ? order.side === "BUY" && activeOrderBook.bestAsk <= order.price + 1e-12 : order.side === "BUY" && currentPrice <= order.price;
        const isSellTriggered = activeOrderBook ? order.side === "SELL" && activeOrderBook.bestBid + 1e-12 >= order.price : order.side === "SELL" && currentPrice >= order.price;
        if (isBuyTriggered) {
          if (isSyntheticTicker || remainingOrderQty <= SPOT_EPSILON) {
            updatedGridOrders.push(order);
            continue;
          }
          const isContinuationOfSamePartialBuy = nextOpenPosition !== null && nextOpenPosition.entryOrderId === order.id;
          if (closedPositionThisTick || context?.blockNewEntries && !isContinuationOfSamePartialBuy || !isContinuationOfSamePartialBuy && (nextOpenPosition !== null || hasOpenPositionForBot({ ...bot, openPosition: nextOpenPosition }, context))) {
            updatedGridOrders.push(order);
            continue;
          }
          let fillQtyThisStep = remainingOrderQty;
          let execBuyPrice = order.price;
          let nextRemQty = 0;
          let buySlippage = 0;
          let buySlippagePct = 0;
          let buySlippageCost = 0;
          let buySpread = void 0;
          let buySpreadPct = void 0;
          let buyFillLevels = void 0;
          if (activeOrderBook) {
            const sim = simulateOrderBookMatch({
              side: "BUY",
              type: order.type,
              symbol: bot.pair,
              quantityToFill: remainingOrderQty,
              limitPrice: order.price,
              orderBook: activeOrderBook,
              nowMs,
              maxAgeMs: maxPriceAgeMs
            });
            if (!sim.matched || sim.filledQuantity <= SPOT_EPSILON) {
              updatedGridOrders.push(order);
              continue;
            }
            fillQtyThisStep = sim.filledQuantity;
            execBuyPrice = sim.averageFillPrice;
            nextRemQty = sim.remainingQuantity;
            buySlippage = sim.slippage;
            buySlippagePct = sim.slippagePercent;
            buySlippageCost = sim.slippageCostUsdt;
            buySpread = sim.spread;
            buySpreadPct = sim.spreadPercent;
            buyFillLevels = sim.fillLevels;
          }
          let buyPrincipal = mulDec(execBuyPrice, fillQtyThisStep, 8);
          let buyFee = mulDec(buyPrincipal, FEE_RATE, 8);
          const nextFillCount = (order.fillCount ?? 0) + 1;
          const isPartialBuy = nextRemQty > SPOT_EPSILON;
          const buyIdemKey = nextFillCount > 1 || isPartialBuy ? `buy_fill:${order.id}:${nextFillCount}` : void 0;
          if (workingWallet) {
            const buyTx = executeSpotBuy(workingWallet, {
              orderId: order.id,
              botId: bot.id,
              symbol: bot.pair,
              price: execBuyPrice,
              quantity: fillQtyThisStep,
              bot: { ...bot, openPosition: nextOpenPosition },
              keepRemainingReservation: isPartialBuy,
              remainingReservePrincipal: isPartialBuy ? mulDec(order.price, nextRemQty, 8) : 0,
              remainingQuantity: nextRemQty,
              idempotencyKey: buyIdemKey,
              now: nowDate
            });
            if (!buyTx.ok) {
              const rejReason = buyTx.reason || "Insufficient funds for Spot BUY.";
              releaseOrderReservation(order, rejReason);
              updatedGridOrders.push({
                ...order,
                status: "CANCELED",
                outcome: "CANCELED",
                reason: rejReason
              });
              const rejRecord = {
                id: order.id,
                botId: bot.id,
                symbol: bot.pair,
                side: "BUY",
                type: order.type,
                price: order.price,
                amount: order.amount,
                total: order.total,
                fee: 0,
                status: "CANCELED",
                timestamp: nowIso,
                isDemo: isPaperMode,
                mode: tradingMode,
                outcome: "CANCELED",
                reason: rejReason
              };
              rejectedOrders.push(rejRecord);
              canceledHistoryOrders.push(rejRecord);
              newLogs.push({
                id: createUniqueId("l_brej"),
                timestamp: nowIso,
                level: "WARN",
                message: `\u26A0\uFE0F [REJECTED BUY] ${rejReason}`
              });
              continue;
            }
            workingWallet = buyTx.wallet;
            workingHoldings = cloneHoldings(workingWallet.holdings);
            buyPrincipal = buyTx.principal ?? buyPrincipal;
            buyFee = buyTx.fee ?? buyFee;
          } else {
            workingHoldings = applySpotBuyFillToHoldings(workingHoldings, baseAsset, fillQtyThisStep, execBuyPrice, buyFee);
          }
          if (isContinuationOfSamePartialBuy && nextOpenPosition) {
            const mergedQty = addDec(nextOpenPosition.quantity, fillQtyThisStep, 8);
            const mergedTotal = addDec(nextOpenPosition.entryTotal, buyPrincipal, 8);
            const mergedFee = addDec(nextOpenPosition.entryFee, buyFee, 8);
            nextOpenPosition = {
              ...nextOpenPosition,
              quantity: mergedQty,
              entryPrice: divDec(mergedTotal, Math.max(mergedQty, SPOT_EPSILON), 8),
              entryTotal: mergedTotal,
              entryFee: mergedFee
            };
          } else {
            nextOpenPosition = {
              id: createUniqueId(`pos_${bot.id}`),
              botId: bot.id,
              symbol: bot.pair,
              baseAsset,
              quoteAsset,
              quantity: fillQtyThisStep,
              entryPrice: execBuyPrice,
              entryTotal: buyPrincipal,
              entryFee: buyFee,
              openedAt: nowIso,
              entryOrderId: order.id,
              mode: tradingMode
            };
          }
          nextLastEntryPrice = execBuyPrice;
          nextHighWatermark = Math.max(execBuyPrice, currentPrice);
          nextLastExecutionTimestamp = nowMs;
          nextBearishConfirmCount = 0;
          openedPositionThisTick = true;
          const nextCumFilledQty = addDec(priorFilledQty, fillQtyThisStep, 8);
          const nextCumAvgPrice = priorFilledQty > SPOT_EPSILON && (order.averageFillPrice ?? 0) > 0 ? divDec(addDec(mulDec(order.averageFillPrice, priorFilledQty, 8), buyPrincipal, 8), nextCumFilledQty, 8) : execBuyPrice;
          const nextGridBuyStatus = isPartialBuy ? "PARTIALLY_FILLED" : "FILLED";
          const buyReason = activeOrderBook ? `Grid Buy ${isPartialBuy ? "partial fill" : "filled"} (${fillQtyThisStep}/${totalOrderQty} @ VWAP $${execBuyPrice}, Slip ${buySlippagePct.toFixed(3)}%)` : `Grid Buy filled at $${execBuyPrice} (Market $${currentPrice})`;
          updatedGridOrders.push({
            ...order,
            status: nextGridBuyStatus,
            outcome: "ENTRY",
            reason: buyReason,
            requestedQuantity: totalOrderQty,
            filledQuantity: nextCumFilledQty,
            remainingQuantity: nextRemQty,
            requestedPrice: order.requestedPrice ?? order.price,
            averageFillPrice: nextCumAvgPrice,
            slippage: buySlippage,
            slippagePercent: buySlippagePct,
            slippageCostUsdt: addDec(order.slippageCostUsdt ?? 0, buySlippageCost, 8),
            spreadAtExecution: buySpread,
            spreadPercentAtExecution: buySpreadPct,
            fillLevels: buyFillLevels,
            fillCount: nextFillCount
          });
          const historyId = nextFillCount > 1 ? `${order.id}_f${nextFillCount}` : order.id;
          executedHistoryOrders.push({
            id: historyId,
            botId: bot.id,
            symbol: bot.pair,
            side: "BUY",
            type: order.type,
            price: execBuyPrice,
            amount: fillQtyThisStep,
            total: roundDec(buyPrincipal, 2),
            fee: buyFee,
            status: nextGridBuyStatus,
            timestamp: nowIso,
            entryTimestamp: nowIso,
            isDemo: isPaperMode,
            mode: tradingMode,
            outcome: "ENTRY",
            reason: `${buyReason} (Fee: $${buyFee.toFixed(4)})`,
            requestedQuantity: totalOrderQty,
            filledQuantity: nextCumFilledQty,
            remainingQuantity: nextRemQty,
            requestedPrice: order.requestedPrice ?? order.price,
            averageFillPrice: execBuyPrice,
            slippage: buySlippage,
            slippagePercent: buySlippagePct,
            slippageCostUsdt: buySlippageCost,
            spreadAtExecution: buySpread,
            spreadPercentAtExecution: buySpreadPct,
            fillLevels: buyFillLevels,
            executionSequence: nextFillCount,
            ...chartSummaryText ? { analysisSummary: chartSummaryText } : {}
          });
          newLogs.push({
            id: createUniqueId("l_gbuy"),
            timestamp: nowIso,
            level: "SUCCESS",
            message: `\u{1F7E2} [${isPartialBuy ? "PARTIAL BUY" : "FILLED BUY"}] Limit Buy ${fillQtyThisStep} ${baseAsset} @ $${execBuyPrice} USDT (Fee: $${buyFee.toFixed(4)})`
          });
          const isSpotHoldGrid = (bot.config.stopLossPercent ?? 0) <= 0;
          const configuredTpRatio = (bot.config.takeProfitPercent || (isSpotHoldGrid ? 1.2 : 2.5)) / 100;
          const useScalpStepCap = isSpotHoldGrid && ((bot.config.gridCount || 4) >= 8 || configuredTpRatio > 0.025);
          const tpRatio = Math.max(
            35e-4,
            useScalpStepCap ? Math.min(configuredTpRatio, 55e-4) : Math.min(configuredTpRatio, 0.08)
          );
          const postBuyAvgBasis = workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
          const tpReferencePrice = Math.max(execBuyPrice, postBuyAvgBasis > 0 ? postBuyAvgBasis : 0);
          const takeProfitPrice = roundPrice(tpReferencePrice * (1 + tpRatio), execBuyPrice);
          const tpOrderId = createUniqueId(`ord_${bot.id}_tp_sell`);
          let reservedSellOk = false;
          if (workingWallet) {
            const wResSell = reserveSellOrderAsset(workingWallet, {
              orderId: tpOrderId,
              botId: bot.id,
              symbol: bot.pair,
              quantity: fillQtyThisStep,
              now: nowDate
            });
            if (wResSell.ok) {
              workingWallet = wResSell.wallet;
              workingHoldings = cloneHoldings(workingWallet.holdings);
              reservedSellOk = true;
            }
          } else {
            const reserveAttempt = reserveSpotAssetForSell(workingHoldings, baseAsset, fillQtyThisStep);
            if (reserveAttempt.ok) {
              workingHoldings = reserveAttempt.holdings;
              reservedSellOk = true;
            }
          }
          if (reservedSellOk) {
            updatedGridOrders.push({
              id: tpOrderId,
              side: "SELL",
              type: "TAKE_PROFIT",
              price: takeProfitPrice,
              amount: fillQtyThisStep,
              total: roundDec(mulDec(takeProfitPrice, fillQtyThisStep, 8), 2),
              status: "OPEN",
              createdAt: nowIso,
              requestedQuantity: fillQtyThisStep,
              filledQuantity: 0,
              remainingQuantity: fillQtyThisStep,
              requestedPrice: takeProfitPrice
            });
          }
          continue;
        }
        if (isSellTriggered && remainingOrderQty > SPOT_EPSILON) {
          const currentReserved = getReservedAssetQty(workingHoldings, baseAsset);
          const reservedForOrder = Math.min(currentReserved, remainingOrderQty);
          const sellValidation = validateSpotSellOrder({
            holdings: workingHoldings,
            baseAsset,
            sellQty: remainingOrderQty,
            alreadyReservedForOrder: reservedForOrder
          });
          if (!sellValidation.valid || !nextOpenPosition && !hasExplicitHoldings) {
            const rejReason = sellValidation.reason || `Rejected ${baseAsset} Grid SELL: no active position or Spot holdings available.`;
            releaseOrderReservation(order, rejReason);
            updatedGridOrders.push({
              ...order,
              status: "CANCELED",
              outcome: "CANCELED",
              reason: rejReason
            });
            const rejRecord = {
              id: order.id,
              botId: bot.id,
              symbol: bot.pair,
              side: "SELL",
              type: order.type,
              price: order.price,
              amount: order.amount,
              total: order.total,
              fee: 0,
              status: "CANCELED",
              timestamp: nowIso,
              isDemo: isPaperMode,
              mode: tradingMode,
              outcome: "CANCELED",
              reason: rejReason
            };
            rejectedOrders.push(rejRecord);
            canceledHistoryOrders.push(rejRecord);
            newLogs.push({
              id: createUniqueId("l_srej"),
              timestamp: nowIso,
              level: "WARN",
              message: `\u26A0\uFE0F [REJECTED SELL] ${rejReason}`
            });
            continue;
          }
          const execPrice = order.price;
          const walletAvgBasis = workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
          const sellBasisRef = Math.max(
            nextOpenPosition?.entryPrice ?? 0,
            walletAvgBasis > 0 ? walletAvgBasis : 0
          );
          if (order.type !== "STOP_LOSS" && sellBasisRef > 0 && execPrice < sellBasisRef * 1.0025 && ((bot.config.stopLossPercent ?? 0) === 0 || order.type === "TAKE_PROFIT")) {
            const safeFloorPrice = roundPrice(Math.max(order.price, sellBasisRef * 1.0038), currentPrice);
            updatedGridOrders.push({
              ...order,
              price: safeFloorPrice,
              total: roundDec(mulDec(safeFloorPrice, remainingOrderQty, 8), 2),
              requestedPrice: safeFloorPrice
            });
            continue;
          }
          const priorBotBuy = (context?.existingOrders || []).find(
            (o) => o.botId === bot.id && o.side === "BUY" && (o.status === "FILLED" || o.status === "PARTIALLY_FILLED")
          );
          const syntheticOpenedAt = toUtcIso(priorBotBuy?.entryTimestamp || priorBotBuy?.timestamp) || toUtcIso(order.createdAt) || nowIso;
          const syntheticPos = nextOpenPosition || {
            id: `pos_${order.id}`,
            botId: bot.id,
            symbol: bot.pair,
            baseAsset,
            quoteAsset,
            quantity: remainingOrderQty,
            entryPrice: workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? order.price,
            entryTotal: mulDec(workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? order.price, remainingOrderQty, 8),
            entryFee: mulDec(mulDec(workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? order.price, remainingOrderQty, 8), FEE_RATE, 8),
            openedAt: syntheticOpenedAt,
            entryOrderId: order.id,
            mode: tradingMode
          };
          const nextFillCount = (order.fillCount ?? 0) + 1;
          const sellIdemKey = nextFillCount > 1 ? `sell_fill:${order.id}:${nextFillCount}` : void 0;
          const sellResult = executeCloseSell({
            pos: syntheticPos,
            orderId: nextFillCount > 1 ? `${order.id}_f${nextFillCount}` : order.id,
            orderType: order.type,
            execPrice,
            qty: remainingOrderQty,
            fromReserved: reservedForOrder > 0,
            reasonPrefix: `Grid Sell filled @ $${execPrice}`,
            isLimitBookSell: true,
            idempotencyKey: sellIdemKey
          });
          if (!sellResult.ok || !sellResult.order) {
            if (activeOrderBook && sellResult.reason?.toLowerCase().includes("liquidity")) {
              updatedGridOrders.push(order);
              continue;
            }
            const rejReason = sellResult.reason || `Insufficient ${baseAsset} Spot holdings.`;
            releaseOrderReservation(order, rejReason);
            updatedGridOrders.push({ ...order, status: "CANCELED", outcome: "CANCELED", reason: rejReason });
            const rejRecord = {
              id: order.id,
              botId: bot.id,
              symbol: bot.pair,
              side: "SELL",
              type: order.type,
              price: order.price,
              amount: order.amount,
              total: order.total,
              fee: 0,
              status: "CANCELED",
              timestamp: nowIso,
              isDemo: isPaperMode,
              mode: tradingMode,
              outcome: "CANCELED",
              reason: rejReason
            };
            rejectedOrders.push(rejRecord);
            canceledHistoryOrders.push(rejRecord);
            continue;
          }
          const filledSellOrder = sellResult.order;
          const soldQtyThisStep = sellResult.soldQty;
          const nextRemSellQty = sellResult.remainingQty;
          const isPartialSell = nextRemSellQty > SPOT_EPSILON;
          const nextSellStatus = isPartialSell ? "PARTIALLY_FILLED" : "FILLED";
          const realizedPnl = sellResult.realizedPnl;
          const sellOutcome = realizedPnl > 0 ? "WIN" : "LOSS";
          pnlDelta = addDec(pnlDelta, realizedPnl, 8);
          if (realizedPnl > 0) winDelta += 1;
          else lossDelta += 1;
          recordBotLossAndCheckLimit(realizedPnl);
          if (nextOpenPosition) {
            const remainingPosQty = roundQty(Math.max(0, subDec(nextOpenPosition.quantity, soldQtyThisStep, 8)));
            if (remainingPosQty <= SPOT_EPSILON) {
              nextOpenPosition = null;
              nextLastEntryPrice = void 0;
              nextHighWatermark = void 0;
              nextActiveTrailingStop = void 0;
              closedPositionThisTick = true;
            } else {
              const soldRatio = divDec(soldQtyThisStep, Math.max(nextOpenPosition.quantity, SPOT_EPSILON), 8);
              const feeUsed = mulDec(nextOpenPosition.entryFee, Math.min(1, soldRatio), 8);
              nextOpenPosition = {
                ...nextOpenPosition,
                quantity: remainingPosQty,
                entryTotal: mulDec(nextOpenPosition.entryPrice, remainingPosQty, 8),
                entryFee: Math.max(0, subDec(nextOpenPosition.entryFee, feeUsed, 8))
              };
            }
          }
          nextLastExecutionTimestamp = nowMs;
          nextBearishConfirmCount = 0;
          const nextCumSellFilled = addDec(priorFilledQty, soldQtyThisStep, 8);
          updatedGridOrders.push({
            ...order,
            status: nextSellStatus,
            outcome: sellOutcome,
            pnl: addDec(order.pnl ?? 0, realizedPnl, 8),
            reason: filledSellOrder.reason,
            requestedQuantity: totalOrderQty,
            filledQuantity: nextCumSellFilled,
            remainingQuantity: nextRemSellQty,
            requestedPrice: order.requestedPrice ?? order.price,
            averageFillPrice: filledSellOrder.averageFillPrice ?? filledSellOrder.price,
            slippage: filledSellOrder.slippage,
            slippagePercent: filledSellOrder.slippagePercent,
            slippageCostUsdt: addDec(order.slippageCostUsdt ?? 0, filledSellOrder.slippageCostUsdt ?? 0, 8),
            spreadAtExecution: filledSellOrder.spreadAtExecution,
            spreadPercentAtExecution: filledSellOrder.spreadPercentAtExecution,
            fillLevels: filledSellOrder.fillLevels,
            fillCount: nextFillCount
          });
          executedHistoryOrders.push({
            ...filledSellOrder,
            requestedQuantity: totalOrderQty,
            filledQuantity: nextCumSellFilled,
            remainingQuantity: nextRemSellQty,
            executionSequence: nextFillCount
          });
          newLogs.push({
            id: createUniqueId("l_gsell"),
            timestamp: nowIso,
            level: realizedPnl > 0 ? "SUCCESS" : "WARN",
            message: `\u{1F7E2} [${isPartialSell ? "PARTIAL SELL" : "FILLED SELL"}] Spot Sell ${soldQtyThisStep} ${baseAsset} @ $${filledSellOrder.price} \xB7 Net PnL: ${realizedPnl >= 0 ? "+" : "-"}$${Math.abs(realizedPnl).toFixed(2)} USDT`
          });
          if (nextOpenPosition === null && !isPartialSell && !isSyntheticTicker) {
            const existingOpenBuys = [
              ...updatedGridOrders,
              ...currentGridOrders.slice(i + 1)
            ].filter((o) => (o.status === "OPEN" || o.status === "PARTIALLY_FILLED") && o.side === "BUY");
            const hasNearbyOrPreservedBuy = existingOpenBuys.some(
              (o) => Math.abs(o.price - currentPrice) / Math.max(currentPrice, 1e-6) <= 0.04
            );
            const upperCap = nextConfig.upperPrice ?? Infinity;
            if (!hasNearbyOrPreservedBuy && currentPrice <= upperCap) {
              const rebuyPrice = roundPrice(currentPrice * 0.9985, currentPrice);
              const rebuyId = createUniqueId(`ord_${bot.id}_re_buy`);
              const rebuyPrincipal = mulDec(rebuyPrice, order.amount, 8);
              let canPlaceRebuy = true;
              if (workingWallet) {
                const rBuy = reserveBuyOrderCash(workingWallet, {
                  orderId: rebuyId,
                  botId: bot.id,
                  symbol: bot.pair,
                  principal: rebuyPrincipal,
                  bot: { ...bot, openPosition: null },
                  now: nowDate
                });
                canPlaceRebuy = rBuy.ok;
                if (rBuy.ok) workingWallet = rBuy.wallet;
              }
              if (canPlaceRebuy) {
                updatedGridOrders.push({
                  id: rebuyId,
                  side: "BUY",
                  type: "LIMIT",
                  price: rebuyPrice,
                  amount: order.amount,
                  total: roundDec(rebuyPrincipal, 2),
                  status: "OPEN",
                  createdAt: nowIso,
                  requestedQuantity: order.amount,
                  filledQuantity: 0,
                  remainingQuantity: order.amount,
                  requestedPrice: rebuyPrice
                });
              }
            }
          }
          continue;
        }
        const priceDeviationPct = Math.abs(currentPrice - order.price) / Math.max(currentPrice, 1e-6);
        const isProtectedSpotTpSell = order.side === "SELL" && nextOpenPosition !== null && (order.type === "TAKE_PROFIT" || (bot.config.stopLossPercent ?? 0) === 0 || order.price >= nextOpenPosition.entryPrice);
        const isWithinConfiguredBuyBand = order.side === "BUY" && typeof nextConfig.lowerPrice === "number" && order.price >= nextConfig.lowerPrice * 0.995 && order.price <= currentPrice;
        const maxDriftPct = order.side === "BUY" ? 0.05 : 0.035;
        const isOutOfRange = !isProtectedSpotTpSell && !isWithinConfiguredBuyBand && priceDeviationPct > maxDriftPct;
        if (isOutOfRange) {
          const canceledReason = `Price drifted ${(priceDeviationPct * 100).toFixed(1)}% away to $${currentPrice.toFixed(getPriceDecimals(currentPrice))} (Auto-Canceled)`;
          releaseOrderReservation(order, canceledReason);
          updatedGridOrders.push({
            ...order,
            status: "CANCELED",
            outcome: "CANCELED",
            reason: canceledReason
          });
          canceledHistoryOrders.push({
            id: order.id,
            botId: bot.id,
            symbol: bot.pair,
            side: order.side,
            type: order.type,
            price: order.price,
            amount: order.amount,
            total: order.total,
            fee: 0,
            status: "CANCELED",
            timestamp: nowIso,
            isDemo: isPaperMode,
            mode: tradingMode,
            outcome: "CANCELED",
            reason: canceledReason
          });
          newLogs.push({
            id: createUniqueId("l_can"),
            timestamp: nowIso,
            level: "WARN",
            message: `\u26AA [ORDER CANCELED] Canceled ${order.side} Limit #${order.id.slice(-4)}: Market moved to $${currentPrice}.`
          });
          const isOverboughtForGridBuy = Boolean(chartAnalysis) && (chartAnalysis.indicators.rsi14 >= 64 || chartAnalysis.indicators.bollingerPercentB >= 0.88);
          const alreadyHasLowerOpenBuy = updatedGridOrders.some((o) => (o.status === "OPEN" || o.status === "PARTIALLY_FILLED") && o.side === "BUY") || currentGridOrders.slice(i + 1).some((o) => (o.status === "OPEN" || o.status === "PARTIALLY_FILLED") && o.side === "BUY");
          const upperBoundCheck = typeof nextConfig.upperPrice === "number" ? currentPrice <= nextConfig.upperPrice : true;
          if (order.side === "BUY" && !nextOpenPosition && !openedPositionThisTick && !isOverboughtForGridBuy && !alreadyHasLowerOpenBuy && upperBoundCheck && !isSyntheticTicker) {
            const newCloserPrice = roundPrice(currentPrice * 0.9985, currentPrice);
            const replId = createUniqueId(`ord_${bot.id}_rebalanced`);
            const replPrincipal = mulDec(newCloserPrice, order.amount, 8);
            let canReplBuy = true;
            if (workingWallet) {
              const rBuy = reserveBuyOrderCash(workingWallet, {
                orderId: replId,
                botId: bot.id,
                symbol: bot.pair,
                principal: replPrincipal,
                bot: { ...bot, openPosition: nextOpenPosition },
                now: nowDate
              });
              canReplBuy = rBuy.ok;
              if (rBuy.ok) workingWallet = rBuy.wallet;
            }
            if (canReplBuy) {
              updatedGridOrders.push({
                id: replId,
                side: "BUY",
                type: "LIMIT",
                price: newCloserPrice,
                amount: order.amount,
                total: roundDec(replPrincipal, 2),
                status: "OPEN",
                createdAt: nowIso
              });
            }
          } else if (order.side === "SELL" && validateSpotSellOrder({ holdings: workingHoldings, baseAsset, sellQty: order.amount }).valid) {
            const heldAvgCost = workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
            const sellCostFloor = Math.max(
              nextOpenPosition?.entryPrice ?? 0,
              heldAvgCost > 0 ? heldAvgCost : 0
            );
            const safeMinSell = Math.max(
              currentPrice * 1.0035,
              sellCostFloor > 0 ? sellCostFloor * 1.0035 : 0
            );
            const newCloserPrice = roundPrice(safeMinSell, currentPrice);
            const replSellId = createUniqueId(`ord_${bot.id}_rebalanced`);
            let reservedOk = false;
            if (workingWallet) {
              const rSell = reserveSellOrderAsset(workingWallet, {
                orderId: replSellId,
                botId: bot.id,
                symbol: bot.pair,
                quantity: order.amount,
                now: nowDate
              });
              if (rSell.ok) {
                workingWallet = rSell.wallet;
                workingHoldings = cloneHoldings(workingWallet.holdings);
                reservedOk = true;
              }
            } else {
              const res = reserveSpotAssetForSell(workingHoldings, baseAsset, order.amount);
              if (res.ok) {
                workingHoldings = res.holdings;
                reservedOk = true;
              }
            }
            if (reservedOk) {
              updatedGridOrders.push({
                id: replSellId,
                side: "SELL",
                type: "LIMIT",
                price: newCloserPrice,
                amount: order.amount,
                total: roundDec(mulDec(newCloserPrice, order.amount, 8), 2),
                status: "OPEN",
                createdAt: nowIso
              });
            }
          }
          continue;
        }
        const isSpotHoldGridOrder = (bot.config.stopLossPercent ?? 0) <= 0;
        const shouldTightenWideGridTp = isSpotHoldGridOrder && order.side === "SELL" && order.type === "TAKE_PROFIT" && nextOpenPosition !== null && ((bot.config.gridCount || 4) >= 8 || (bot.config.takeProfitPercent || 1.2) / 100 > 0.025) && order.price > nextOpenPosition.entryPrice * 1.012;
        if (shouldTightenWideGridTp && nextOpenPosition) {
          const tightenedPrice = roundPrice(
            Math.max(nextOpenPosition.entryPrice * 1.0055, currentPrice * 1.003),
            currentPrice
          );
          if (tightenedPrice < order.price) {
            updatedGridOrders.push({
              ...order,
              price: tightenedPrice,
              total: roundDec(mulDec(tightenedPrice, order.amount, 8), 2)
            });
            continue;
          }
        }
        updatedGridOrders.push(order);
      }
      const isOverboughtReanchor = Boolean(chartAnalysis) && (chartAnalysis.indicators.rsi14 >= 64 || chartAnalysis.indicators.bollingerPercentB >= 0.88);
      const upperGridCap = nextConfig.upperPrice ?? Infinity;
      if (!nextOpenPosition && !closedPositionThisTick && executedHistoryOrders.length === 0 && canceledHistoryOrders.length === 0 && !isOverboughtReanchor && !isSyntheticTicker && currentPrice <= upperGridCap) {
        const openBuyOrders = updatedGridOrders.filter((o) => o.status === "OPEN" && o.side === "BUY");
        const gridCount = Math.max(2, bot.config.gridCount || 4);
        const maxOpenBuySlots = Math.max(1, Math.floor(gridCount / 2) + 1);
        const minDistPct = openBuyOrders.length > 0 ? Math.min(...openBuyOrders.map((o) => Math.abs(o.price - currentPrice) / Math.max(currentPrice, 1e-6))) : 1;
        const alreadyHasValidLowerBuyInBand = typeof nextConfig.lowerPrice === "number" && openBuyOrders.some((o) => o.price >= nextConfig.lowerPrice && o.price < currentPrice);
        if (minDistPct > 0.012 && !alreadyHasValidLowerBuyInBand && openBuyOrders.length < maxOpenBuySlots) {
          const investment = bot.config.investmentAmount || 5e3;
          const orderAmount = Number(
            (investment / (gridCount * 2) / Math.max(currentPrice, 1e-6)).toFixed(getAmountDecimals(currentPrice))
          );
          const buyPrice = roundPrice(currentPrice * 0.9985, currentPrice);
          const syncBuyId = createUniqueId(`ord_${bot.id}_scalp_buy`);
          const syncPrincipal = mulDec(buyPrice, orderAmount, 8);
          let canSyncBuy = orderAmount > 0;
          if (canSyncBuy && workingWallet) {
            const rBuy = reserveBuyOrderCash(workingWallet, {
              orderId: syncBuyId,
              botId: bot.id,
              symbol: bot.pair,
              principal: syncPrincipal,
              bot: { ...bot, openPosition: nextOpenPosition },
              now: nowDate
            });
            canSyncBuy = rBuy.ok;
            if (rBuy.ok) workingWallet = rBuy.wallet;
          }
          if (canSyncBuy) {
            updatedGridOrders.push({
              id: syncBuyId,
              side: "BUY",
              type: "LIMIT",
              price: buyPrice,
              amount: orderAmount,
              total: roundDec(syncPrincipal, 2),
              status: "OPEN",
              createdAt: nowIso
            });
            newLogs.push({
              id: createUniqueId("l_sync"),
              timestamp: nowIso,
              level: "INFO",
              message: `\u{1F3AF} [GRID SYNC] Anchored stale BUY level @ $${buyPrice} around $${currentPrice}`
            });
          }
        }
      }
      if (bot.config.trailingUpGridEnabled) {
        const currentLower = nextConfig.lowerPrice ?? roundPrice(currentPrice * 0.94, currentPrice);
        const currentUpper = nextConfig.upperPrice ?? roundPrice(currentPrice * 1.06, currentPrice);
        if (currentPrice > currentUpper) {
          const bandWidth = Math.max(currentUpper - currentLower, currentPrice * 0.04);
          const shift = Math.max(currentPrice - currentUpper + bandWidth * 0.2, bandWidth * 0.25);
          const newLower = roundPrice(currentLower + shift, currentPrice);
          const newUpper = roundPrice(currentUpper + shift, currentPrice);
          nextConfig = { ...nextConfig, lowerPrice: newLower, upperPrice: newUpper };
          for (let i = 0; i < updatedGridOrders.length; i++) {
            const ord = updatedGridOrders[i];
            if (ord.status === "OPEN" && ord.side === "BUY" && ord.price < newLower) {
              const shiftReason = `Trailing Up-Grid shifted floor to $${newLower} (Zero-loss rebalance)`;
              releaseOrderReservation(ord, shiftReason);
              updatedGridOrders[i] = { ...ord, status: "CANCELED", outcome: "CANCELED", reason: shiftReason };
              canceledHistoryOrders.push({
                id: ord.id,
                botId: bot.id,
                symbol: bot.pair,
                side: ord.side,
                type: ord.type,
                price: ord.price,
                amount: ord.amount,
                total: ord.total,
                fee: 0,
                status: "CANCELED",
                timestamp: nowIso,
                isDemo: isPaperMode,
                mode: tradingMode,
                outcome: "CANCELED",
                reason: shiftReason
              });
            }
          }
          if (!nextOpenPosition) {
            const investment = nextConfig.investmentAmount || 5e3;
            const gridCount = Math.max(2, nextConfig.gridCount || 4);
            const orderAmount = Number(
              (investment / (gridCount * 2) / Math.max(currentPrice, 1e-6)).toFixed(getAmountDecimals(currentPrice))
            );
            const trailBuyPrice = roundPrice(currentPrice * 0.996, currentPrice);
            const tBuyId = createUniqueId(`ord_${bot.id}_tgrid_buy`);
            const tPrincipal = mulDec(trailBuyPrice, orderAmount, 8);
            let canPlaceTBuy = orderAmount > 0;
            if (canPlaceTBuy && workingWallet) {
              const rBuy = reserveBuyOrderCash(workingWallet, {
                orderId: tBuyId,
                botId: bot.id,
                symbol: bot.pair,
                principal: tPrincipal,
                bot: { ...bot, openPosition: nextOpenPosition },
                now: nowDate
              });
              canPlaceTBuy = rBuy.ok;
              if (rBuy.ok) workingWallet = rBuy.wallet;
            }
            if (canPlaceTBuy) {
              updatedGridOrders.push({
                id: tBuyId,
                side: "BUY",
                type: "LIMIT",
                price: trailBuyPrice,
                amount: orderAmount,
                total: roundDec(tPrincipal, 2),
                status: "OPEN",
                createdAt: nowIso
              });
            }
          }
          newLogs.push({
            id: createUniqueId("l_tgrid"),
            timestamp: nowIso,
            level: "SUCCESS",
            message: `\u{1F4C8} [TRAILING UP-GRID] Breakout $${currentPrice} > $${currentUpper} \xB7 Shifted band to $${newLower}\u2013$${newUpper}`
          });
        }
      }
    } else {
      const hasTickSparkline = Boolean(ticker.sparkline && ticker.sparkline.length >= 4);
      if (!closedPositionThisTick && !isDuplicateTick && (hasTickSparkline || Boolean(chartAnalysis))) {
        const recentWindow = hasTickSparkline ? ticker.sparkline.slice(-6) : [currentPrice];
        const avgWindow = recentWindow.reduce((sum, p) => sum + p, 0) / recentWindow.length;
        const deviationPct = (currentPrice - avgWindow) / Math.max(avgWindow, 1e-6);
        const rsi = chartAnalysis ? chartAnalysis.indicators.rsi14 : calculateSimpleRsi(ticker.sparkline.slice(-10));
        const investment = bot.config.investmentAmount || 5e3;
        const tradeUsd = Math.min(investment, Math.min(investment * 0.25, 1250));
        const tradeAmt = Number(
          (tradeUsd / Math.max(currentPrice, 1e-6)).toFixed(getAmountDecimals(currentPrice))
        );
        const tradeTotal = mulDec(tradeAmt, currentPrice, 8);
        let signalSide = null;
        let signalReason = "";
        const walletAvgBasis = workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? 0;
        const effectiveSignalBasis = nextOpenPosition ? Math.max(nextOpenPosition.entryPrice, walletAvgBasis > 0 ? walletAvgBasis : 0) : 0;
        const exitThresholdCalc = nextOpenPosition ? calculateFeeAwareTrailingThreshold({
          entryPrice: effectiveSignalBasis,
          referencePrice: currentPrice,
          entryFeePaid: nextOpenPosition.entryFee,
          entryNotional: nextOpenPosition.entryTotal,
          estimatedSlippagePercent: bot.config.estimatedSlippagePercent,
          profitBufferPercent: bot.config.trailingProfitBufferPercent
        }) : null;
        const exitNetPnlEstimate = nextOpenPosition ? estimateSpotNetExitPnl({
          entryPrice: effectiveSignalBasis,
          exitPrice: currentPrice,
          quantity: nextOpenPosition.quantity,
          entryFee: nextOpenPosition.entryFee,
          estimatedSlippagePercent: bot.config.estimatedSlippagePercent
        }) : null;
        const hasPositiveNetExit = Boolean(exitNetPnlEstimate) && exitNetPnlEstimate.estimatedNetPnl > 0 && Boolean(exitThresholdCalc) && currentPrice >= exitThresholdCalc.feeBreakEvenPrice;
        const minProfitableExitPrice = nextOpenPosition ? Math.max(effectiveSignalBasis * 1.0028, exitThresholdCalc?.minProfitLockFloor ?? 0) : 0;
        const configuredSlRatio = Math.max(0, (bot.config.stopLossPercent ?? 0) / 100);
        const minRewardExitPrice = nextOpenPosition && configuredSlRatio > 0 && bot.strategy !== "SCALP" ? Math.max(minProfitableExitPrice, effectiveSignalBasis * (1 + Math.max(7e-3, configuredSlRatio * 0.75))) : minProfitableExitPrice;
        const configuredTpRatio = (bot.config.takeProfitPercent ?? 0) / 100;
        const bearishMinProfitExitPrice = nextOpenPosition && configuredSlRatio > 0 && configuredTpRatio >= 0.02 && bot.strategy !== "SCALP" ? Math.max(minProfitableExitPrice, effectiveSignalBasis * (1 + Math.max(6e-3, configuredSlRatio * 0.45))) : minProfitableExitPrice;
        const letWinnersRun = Boolean(bot.config.trailingStopEnabled) && configuredTpRatio >= 0.015 && bot.strategy !== "SCALP";
        const quickScalpTakeProfitPrice = nextOpenPosition ? effectiveSignalBasis * (1 + (letWinnersRun ? Math.max(0.012, configuredTpRatio * 0.85) : 55e-4)) : 0;
        const lastTwo = recentWindow.slice(-2);
        const fastEma = (lastTwo[0] + lastTwo[lastTwo.length - 1]) / 2;
        const slowEma = avgWindow;
        const prevTickPrice = recentWindow.length >= 2 ? recentWindow[recentWindow.length - 2] : currentPrice;
        const hasSparklineMovement = recentWindow.some((p) => Math.abs(p - currentPrice) > 1e-9);
        const requiredBearishTicks = Math.max(1, bot.config.bearishConfirmationTicks ?? DEFAULT_BEARISH_CONFIRMATION_TICKS);
        const bearishExitMinScore = bot.config.bearishExitMinScore ?? DEFAULT_BEARISH_EXIT_MIN_SCORE;
        if (chartAnalysis) {
          const ind = chartAnalysis.indicators;
          const overallScore = chartAnalysis.overallScore;
          const emaBullish = ind.ema9 > ind.ema21;
          const emaBearish = ind.ema9 < ind.ema21;
          const bullishPattern = chartAnalysis.candlestickPatterns.find((p) => p.bias === "BULLISH" && p.strength >= 2);
          const bearishPattern = chartAnalysis.candlestickPatterns.find((p) => p.bias === "BEARISH" && p.strength >= 2);
          const structureZone = chartAnalysis.technicalStructure.priceZone;
          const tf = chartAnalysis.timeframe;
          const isFallingKnifeBreakdown = overallScore <= -18 && emaBearish && ind.macdHistogram < 0;
          const hasReversalTrigger = Boolean(bullishPattern) || ind.macdCrossover === "BULLISH_CROSS" || ind.rsi14 <= 28;
          const hasSpotStopLoss = (bot.config.stopLossPercent ?? 0) > 0;
          const isMacroDowntrend = Boolean(ind.ema50 && ind.ema21 < ind.ema50 * 0.996);
          const macroTrendAllowsEntry = !hasSpotStopLoss || !isMacroDowntrend || hasReversalTrigger && ind.rsi14 <= 32 && overallScore >= 10;
          const entryMomentumAllowed = (!isFallingKnifeBreakdown || hasReversalTrigger) && macroTrendAllowsEntry;
          if (bot.strategy === "RSI_MOMENTUM") {
            const suppressRsiExit = typeof bot.config.rsiSellThreshold === "number" && bot.config.rsiSellThreshold > 100;
            const effectiveRsiBuy = Math.max(44, Math.min(bot.config.rsiBuyThreshold ?? 45, 48));
            const effectiveRsiSell = Math.min(bot.config.rsiSellThreshold ?? 58, letWinnersRun ? 66 : 60);
            if (!nextOpenPosition && !isSyntheticTicker && macroTrendAllowsEntry && (ind.rsi14 <= effectiveRsiBuy || ind.bollingerPercentB <= 0.28 && entryMomentumAllowed || ind.score >= 18 && emaBullish && ind.rsi14 <= 56)) {
              signalSide = "BUY";
              signalReason = `[STRATEGY SIGNAL] ${tf} Chart RSI(14) ${ind.rsi14.toFixed(1)} \xB7 BB ${(ind.bollingerPercentB * 100).toFixed(0)}% \xB7 Score ${overallScore >= 0 ? "+" : ""}${overallScore} triggered BUY`;
            } else if (nextOpenPosition && !suppressRsiExit && hasPositiveNetExit && currentPrice >= minRewardExitPrice && (ind.rsi14 >= effectiveRsiSell || ind.bollingerPercentB >= (letWinnersRun ? 0.92 : 0.85) || currentPrice >= quickScalpTakeProfitPrice)) {
              signalSide = "SELL";
              signalReason = `[STRATEGY SIGNAL] ${tf} Chart RSI(14) ${ind.rsi14.toFixed(1)} net-profitable exit`;
            }
          } else if (bot.strategy === "DCA") {
            const dipThreshold = -Math.max(3e-4, Math.min((bot.config.priceDeviation ?? 0.5) / 1e3, 8e-4));
            if (!nextOpenPosition && !isSyntheticTicker && (ind.bollingerPercentB <= 0.35 || ind.rsi14 <= 46 || structureZone === "NEAR_SUPPORT" || structureZone === "GOLDEN_POCKET_618" || deviationPct <= dipThreshold)) {
              signalSide = "BUY";
              signalReason = `[STRATEGY SIGNAL] ${tf} Chart DCA Dip (${structureZone}, RSI(14) ${ind.rsi14.toFixed(1)}, BB ${(ind.bollingerPercentB * 100).toFixed(0)}%) BUY`;
            } else if (nextOpenPosition && hasPositiveNetExit && currentPrice >= minRewardExitPrice && (ind.bollingerPercentB >= (letWinnersRun ? 0.85 : 0.72) || ind.rsi14 >= (letWinnersRun ? 65 : 58) || currentPrice >= quickScalpTakeProfitPrice)) {
              signalSide = "SELL";
              signalReason = `[STRATEGY SIGNAL] ${tf} Chart DCA Cycle exit (RSI(14) ${ind.rsi14.toFixed(1)}, BB ${(ind.bollingerPercentB * 100).toFixed(0)}%)`;
            }
          } else if (bot.strategy === "MACD_CROSS" || bot.strategy === "AI_ADAPTIVE") {
            const label = bot.strategy === "AI_ADAPTIVE" ? "AI Adaptive" : "MACD Cross";
            if (!nextOpenPosition && !isSyntheticTicker && entryMomentumAllowed && (ind.macdCrossover === "BULLISH_CROSS" || ind.macdHistogram > 0 && emaBullish || Boolean(bullishPattern) && ind.rsi14 <= 55 || ind.score >= 22)) {
              signalSide = "BUY";
              signalReason = `[STRATEGY SIGNAL] ${tf} Chart ${label} (${ind.macdCrossover !== "NONE" ? ind.macdCrossover : emaBullish ? "EMA9>EMA21" : "MACD+"}${bullishPattern ? ` \xB7 ${bullishPattern.name}` : ""}) BUY`;
            } else if (nextOpenPosition) {
              const strongBearishBar = overallScore <= bearishExitMinScore && ind.macdHistogram < 0 && emaBearish || ind.macdCrossover === "BEARISH_CROSS" && emaBearish && ind.rsi14 < 50 || ind.score <= -25 && Boolean(bearishPattern) && emaBearish;
              nextBearishConfirmCount = strongBearishBar ? nextBearishConfirmCount + 1 : 0;
              const confirmedBearishExit = strongBearishBar && nextBearishConfirmCount >= requiredBearishTicks;
              const overboughtProfitExit = currentPrice >= minRewardExitPrice && (currentPrice >= quickScalpTakeProfitPrice || ind.rsi14 >= (letWinnersRun ? 69 : 64));
              if (hasPositiveNetExit && (confirmedBearishExit && currentPrice >= bearishMinProfitExitPrice || overboughtProfitExit)) {
                signalSide = "SELL";
                signalReason = `[STRATEGY SIGNAL] ${tf} Chart ${label} ${confirmedBearishExit ? `confirmed bearish exit (${nextBearishConfirmCount}/${requiredBearishTicks})` : "profit target exit"} (Score ${overallScore}, RSI ${ind.rsi14.toFixed(1)})`;
              }
            }
          } else if (bot.strategy === "REAL_SMART_CONFLUENCE") {
            const hasSpotSl = (bot.config.stopLossPercent ?? 0) > 0;
            const notOverboughtForSl = !hasSpotSl || ind.rsi14 <= 65 && ind.bollingerPercentB <= 0.88;
            if (!nextOpenPosition && !isSyntheticTicker && entryMomentumAllowed && (overallScore >= 8 && notOverboughtForSl || ind.score >= 15 && notOverboughtForSl || ind.rsi14 <= 42 && (emaBullish || overallScore >= -5) || emaBullish && ind.macdHistogram >= 0 && notOverboughtForSl || ind.bollingerPercentB <= 0.28 && overallScore >= -8 || Boolean(bullishPattern))) {
              signalSide = "BUY";
              signalReason = `[STRATEGY SIGNAL] ${tf} Candle Confluence (${chartAnalysis.verdict} ${overallScore >= 0 ? "+" : ""}${overallScore} \xB7 RSI ${ind.rsi14.toFixed(1)}${bullishPattern ? ` \xB7 ${bullishPattern.name}` : ""}) BUY`;
            } else if (nextOpenPosition) {
              const strongBearishBar = overallScore <= bearishExitMinScore && ind.macdHistogram < 0 && emaBearish || ind.macdCrossover === "BEARISH_CROSS" && emaBearish && ind.rsi14 < 50 || ind.score <= -25 && Boolean(bearishPattern) && emaBearish;
              nextBearishConfirmCount = strongBearishBar ? nextBearishConfirmCount + 1 : 0;
              const confirmedBearishExit = strongBearishBar && nextBearishConfirmCount >= requiredBearishTicks;
              const overboughtProfitExit = currentPrice >= minRewardExitPrice && (ind.rsi14 >= (letWinnersRun ? 68 : 62) || currentPrice >= quickScalpTakeProfitPrice);
              if (hasPositiveNetExit && (confirmedBearishExit && currentPrice >= bearishMinProfitExitPrice || overboughtProfitExit)) {
                signalSide = "SELL";
                signalReason = `[STRATEGY SIGNAL] ${tf} Candle Confluence ${confirmedBearishExit ? `confirmed bearish exit (${nextBearishConfirmCount}/${requiredBearishTicks})` : "profit exit"} (${chartAnalysis.verdict} ${overallScore >= 0 ? "+" : ""}${overallScore} \xB7 RSI ${ind.rsi14.toFixed(1)})`;
              }
            }
          } else if (bot.strategy === "SCALP") {
            if (!nextOpenPosition && !isSyntheticTicker && entryMomentumAllowed && (ind.rsi14 <= 46 && overallScore >= -5 || ind.bollingerPercentB <= 0.3 && ind.rsi14 <= 52 && overallScore >= -8 || overallScore >= 12 && emaBullish && ind.rsi14 <= 56 || deviationPct <= -5e-4 && currentPrice >= prevTickPrice * 0.999 && overallScore >= -5)) {
              signalSide = "BUY";
              signalReason = `[STRATEGY SIGNAL] ${tf} High-Frequency Scalp Entry (RSI ${ind.rsi14.toFixed(1)}, BB ${(ind.bollingerPercentB * 100).toFixed(0)}%) BUY`;
            } else if (nextOpenPosition && hasPositiveNetExit && currentPrice >= minProfitableExitPrice && (currentPrice >= quickScalpTakeProfitPrice || ind.rsi14 >= 60)) {
              signalSide = "SELL";
              signalReason = `[STRATEGY SIGNAL] ${tf} Scalp Net-Profit Exit (RSI ${ind.rsi14.toFixed(1)}, Est. Net +$${exitNetPnlEstimate.estimatedNetPnl.toFixed(2)} after fees & slippage)`;
            }
          }
        } else if (hasSparklineMovement && !isSyntheticTicker) {
          if (bot.strategy === "RSI_MOMENTUM") {
            const suppressRsiExit = typeof bot.config.rsiSellThreshold === "number" && bot.config.rsiSellThreshold > 100;
            const effectiveRsiBuy = Math.max(46, Math.min(bot.config.rsiBuyThreshold ?? 46, 48));
            const effectiveRsiSell = Math.min(bot.config.rsiSellThreshold ?? 56, 56);
            if (!nextOpenPosition && (rsi <= effectiveRsiBuy || deviationPct <= -4e-4)) {
              signalSide = "BUY";
              signalReason = `[STRATEGY SIGNAL] RSI Momentum signal (RSI ${rsi}) triggered Market BUY`;
            } else if (nextOpenPosition && !suppressRsiExit && hasPositiveNetExit && currentPrice >= minProfitableExitPrice && (rsi >= effectiveRsiSell || deviationPct >= 8e-4 || currentPrice >= quickScalpTakeProfitPrice)) {
              signalSide = "SELL";
              signalReason = `[STRATEGY SIGNAL] RSI Momentum net-profitable exit (RSI ${rsi})`;
            }
          } else if (bot.strategy === "DCA") {
            const dipThreshold = -Math.max(3e-4, Math.min((bot.config.priceDeviation ?? 0.5) / 1e3, 8e-4));
            if (!nextOpenPosition && deviationPct <= dipThreshold) {
              signalSide = "BUY";
              signalReason = `[STRATEGY SIGNAL] DCA entry dip (${(deviationPct * 100).toFixed(2)}% below avg) executed`;
            } else if (nextOpenPosition && hasPositiveNetExit && currentPrice >= minProfitableExitPrice && (deviationPct >= 4e-4 || currentPrice >= quickScalpTakeProfitPrice)) {
              signalSide = "SELL";
              signalReason = `[STRATEGY SIGNAL] DCA Cycle net-profitable exit (+${(deviationPct * 100).toFixed(2)}% above avg)`;
            }
          } else if (bot.strategy === "MACD_CROSS" || bot.strategy === "AI_ADAPTIVE") {
            const label = bot.strategy === "AI_ADAPTIVE" ? "AI Adaptive" : "MACD Cross";
            if (!nextOpenPosition && (fastEma > slowEma * 1.0005 && currentPrice >= prevTickPrice || deviationPct <= -6e-4 && currentPrice >= prevTickPrice)) {
              signalSide = "BUY";
              signalReason = `[STRATEGY SIGNAL] ${label} bullish signal triggered Market BUY`;
            } else if (nextOpenPosition) {
              const strongSparkBearish = fastEma < slowEma * 0.9985 && currentPrice < prevTickPrice;
              nextBearishConfirmCount = strongSparkBearish ? nextBearishConfirmCount + 1 : 0;
              const confirmedBearish = strongSparkBearish && nextBearishConfirmCount >= requiredBearishTicks;
              if (hasPositiveNetExit && (confirmedBearish && currentPrice >= bearishMinProfitExitPrice || currentPrice >= quickScalpTakeProfitPrice)) {
                signalSide = "SELL";
                signalReason = `[STRATEGY SIGNAL] ${label} ${confirmedBearish ? `confirmed bearish exit (${nextBearishConfirmCount}/${requiredBearishTicks})` : "profit exit"} closed position`;
              }
            }
          } else if (bot.strategy === "REAL_SMART_CONFLUENCE") {
            if (!nextOpenPosition && rsi <= 62 && (rsi <= 46 || fastEma > slowEma * 1.0005 && currentPrice >= prevTickPrice || deviationPct <= -5e-4)) {
              signalSide = "BUY";
              signalReason = `[STRATEGY SIGNAL] Smart Confluence (RSI ${rsi}, EMA trend) triggered Market BUY`;
            } else if (nextOpenPosition) {
              const strongSparkBearish = fastEma < slowEma * 0.9985 && currentPrice < prevTickPrice;
              nextBearishConfirmCount = strongSparkBearish ? nextBearishConfirmCount + 1 : 0;
              const confirmedBearish = strongSparkBearish && nextBearishConfirmCount >= requiredBearishTicks;
              if (hasPositiveNetExit && (confirmedBearish && currentPrice >= bearishMinProfitExitPrice || currentPrice >= minRewardExitPrice && (rsi >= 58 || currentPrice >= quickScalpTakeProfitPrice))) {
                signalSide = "SELL";
                signalReason = `[STRATEGY SIGNAL] Smart Confluence ${confirmedBearish ? `confirmed bearish exit (${nextBearishConfirmCount}/${requiredBearishTicks})` : `profit exit (RSI ${rsi})`} closed position`;
              }
            }
          } else if (bot.strategy === "SCALP") {
            if (!nextOpenPosition && (rsi <= 44 && currentPrice >= prevTickPrice || deviationPct <= -8e-4)) {
              signalSide = "BUY";
              signalReason = `[STRATEGY SIGNAL] High-Frequency Scalp signal (RSI ${rsi}) triggered Market BUY`;
            } else if (nextOpenPosition && hasPositiveNetExit && currentPrice >= minProfitableExitPrice && (currentPrice >= quickScalpTakeProfitPrice || rsi >= 58 || deviationPct >= 6e-4)) {
              signalSide = "SELL";
              signalReason = `[STRATEGY SIGNAL] Scalp Net-Profit Exit (RSI ${rsi}, Est. Net +$${exitNetPnlEstimate.estimatedNetPnl.toFixed(2)} after fees & slippage)`;
            }
          }
        }
        if (signalSide === "BUY") {
          const eventTsKey = tickerTs !== void 0 ? `:${tickerTs}` : "";
          const signalKey = `${bot.strategy}:BUY:${tickSig}${eventTsKey}`;
          const alreadyProcessedSignal = processedKeySet.has(signalKey);
          const positionExists = nextOpenPosition !== null || hasOpenPositionForBot({ ...bot, openPosition: nextOpenPosition }, context);
          const cooldownMs = Math.max(0, bot.config.signalCooldownMs ?? DEFAULT_SIGNAL_COOLDOWN_MS);
          const inCooldown = typeof nextLastExecutionTimestamp === "number" && cooldownMs > 0 && nowMs - nextLastExecutionTimestamp < cooldownMs;
          if (context?.blockNewEntries && !positionExists) {
            const alreadyLoggedPanic = (bot.logs[0]?.message || "").includes("[EMOTIONAL FILTER]");
            if (!alreadyLoggedPanic) {
              newLogs.push({
                id: createUniqueId("l_emo_blk"),
                timestamp: nowIso,
                level: "WARN",
                message: `\u{1F9E0} [EMOTIONAL FILTER] ${context.panicBlockReason || "Market Panic Guard blocked new Spot BUY entry."}`
              });
            }
          } else if (inCooldown) {
            const waitSec = Math.ceil((cooldownMs - (nowMs - nextLastExecutionTimestamp)) / 1e3);
            newLogs.push({
              id: createUniqueId("l_cool"),
              timestamp: nowIso,
              level: "INFO",
              message: `\u23F3 [SIGNAL COOLDOWN] Skipped BUY re-entry (${waitSec}s remaining) to avoid tick overtrading.`
            });
          } else if (!alreadyProcessedSignal && !positionExists && tradeAmt > 0) {
            const orderId = createUniqueId(`ord_${bot.id}_sig_buy`);
            if (!existingOrderIds.has(orderId)) {
              let buyExecPrice = currentPrice;
              let buyExecQty = tradeAmt;
              let buyRemainingQty = 0;
              let buyRequestedPrice = currentPrice;
              let buySlippage = 0;
              let buySlippagePct = 0;
              let buySlippageCost = 0;
              let buySpread = void 0;
              let buySpreadPct = void 0;
              let buyFillLevels = void 0;
              let canExecuteSignalBuy = true;
              if (activeOrderBook) {
                const sim = simulateOrderBookMatch({
                  side: "BUY",
                  type: "MARKET",
                  symbol: bot.pair,
                  quantityToFill: tradeAmt,
                  orderBook: activeOrderBook,
                  nowMs,
                  maxAgeMs: maxPriceAgeMs
                });
                if (!sim.matched || sim.filledQuantity <= SPOT_EPSILON) {
                  canExecuteSignalBuy = false;
                  const rejReason = sim.rejectReason || sim.unfilledReason || "Insufficient ASK liquidity on Spot order book.";
                  rejectedOrders.push({
                    id: orderId,
                    botId: bot.id,
                    symbol: bot.pair,
                    side: "BUY",
                    type: "MARKET",
                    price: currentPrice,
                    amount: tradeAmt,
                    total: roundDec(tradeTotal, 2),
                    fee: 0,
                    status: "CANCELED",
                    timestamp: nowIso,
                    isDemo: isPaperMode,
                    mode: tradingMode,
                    outcome: "CANCELED",
                    reason: rejReason,
                    requestedQuantity: tradeAmt,
                    filledQuantity: 0,
                    remainingQuantity: tradeAmt
                  });
                  newLogs.push({
                    id: createUniqueId("l_sbrej"),
                    timestamp: nowIso,
                    level: "WARN",
                    message: `\u26A0\uFE0F [REJECTED SIGNAL BUY] ${rejReason}`
                  });
                } else {
                  buyExecPrice = sim.averageFillPrice;
                  buyExecQty = sim.filledQuantity;
                  buyRemainingQty = sim.remainingQuantity;
                  buyRequestedPrice = sim.requestedPrice;
                  buySlippage = sim.slippage;
                  buySlippagePct = sim.slippagePercent;
                  buySlippageCost = sim.slippageCostUsdt;
                  buySpread = sim.spread;
                  buySpreadPct = sim.spreadPercent;
                  buyFillLevels = sim.fillLevels;
                }
              }
              let buyPrincipal = mulDec(buyExecPrice, buyExecQty, 8);
              let buyFee = mulDec(buyPrincipal, FEE_RATE, 8);
              if (canExecuteSignalBuy && workingWallet) {
                const buyTx = executeSpotBuy(workingWallet, {
                  orderId,
                  botId: bot.id,
                  symbol: bot.pair,
                  price: buyExecPrice,
                  quantity: buyExecQty,
                  bot: { ...bot, openPosition: nextOpenPosition },
                  now: nowDate
                });
                if (!buyTx.ok) {
                  canExecuteSignalBuy = false;
                  const rejReason = buyTx.reason || "Insufficient funds for Signal BUY.";
                  rejectedOrders.push({
                    id: orderId,
                    botId: bot.id,
                    symbol: bot.pair,
                    side: "BUY",
                    type: "MARKET",
                    price: buyExecPrice,
                    amount: buyExecQty,
                    total: roundDec(buyPrincipal, 2),
                    fee: 0,
                    status: "CANCELED",
                    timestamp: nowIso,
                    isDemo: isPaperMode,
                    mode: tradingMode,
                    outcome: "CANCELED",
                    reason: rejReason,
                    requestedQuantity: tradeAmt,
                    filledQuantity: 0,
                    remainingQuantity: tradeAmt,
                    requestedPrice: buyRequestedPrice
                  });
                  newLogs.push({
                    id: createUniqueId("l_sbrej"),
                    timestamp: nowIso,
                    level: "WARN",
                    message: `\u26A0\uFE0F [REJECTED SIGNAL BUY] ${rejReason}`
                  });
                } else {
                  workingWallet = buyTx.wallet;
                  workingHoldings = cloneHoldings(workingWallet.holdings);
                  buyPrincipal = buyTx.principal ?? buyPrincipal;
                  buyFee = buyTx.fee ?? buyFee;
                }
              } else if (canExecuteSignalBuy) {
                workingHoldings = applySpotBuyFillToHoldings(workingHoldings, baseAsset, buyExecQty, buyExecPrice, buyFee);
              }
              if (canExecuteSignalBuy) {
                nextOpenPosition = {
                  id: createUniqueId(`pos_${bot.id}`),
                  botId: bot.id,
                  symbol: bot.pair,
                  baseAsset,
                  quoteAsset,
                  quantity: buyExecQty,
                  entryPrice: buyExecPrice,
                  entryTotal: buyPrincipal,
                  entryFee: buyFee,
                  openedAt: nowIso,
                  entryOrderId: orderId,
                  mode: tradingMode
                };
                nextLastEntryPrice = buyExecPrice;
                nextHighWatermark = Math.max(buyExecPrice, currentPrice);
                nextLastExecutionTimestamp = nowMs;
                nextBearishConfirmCount = 0;
                processedSignalKeys.push(signalKey);
                processedKeySet.add(signalKey);
                const sigBuyStatus = buyRemainingQty > SPOT_EPSILON ? "PARTIALLY_FILLED" : "FILLED";
                const slippageSuffix = activeOrderBook ? ` (VWAP $${buyExecPrice}, Slippage ${buySlippagePct.toFixed(3)}%)` : "";
                executedHistoryOrders.push({
                  id: orderId,
                  botId: bot.id,
                  symbol: bot.pair,
                  side: "BUY",
                  type: "MARKET",
                  price: buyExecPrice,
                  amount: buyExecQty,
                  total: roundDec(buyPrincipal, 2),
                  fee: buyFee,
                  status: sigBuyStatus,
                  timestamp: nowIso,
                  entryTimestamp: nowIso,
                  isDemo: isPaperMode,
                  mode: tradingMode,
                  outcome: "ENTRY",
                  reason: `${signalReason}${slippageSuffix}`,
                  requestedQuantity: tradeAmt,
                  filledQuantity: buyExecQty,
                  remainingQuantity: buyRemainingQty,
                  requestedPrice: buyRequestedPrice,
                  averageFillPrice: buyExecPrice,
                  slippage: buySlippage,
                  slippagePercent: buySlippagePct,
                  slippageCostUsdt: buySlippageCost,
                  spreadAtExecution: buySpread,
                  spreadPercentAtExecution: buySpreadPct,
                  fillLevels: buyFillLevels,
                  ...chartSummaryText ? { analysisSummary: chartSummaryText } : {}
                });
                newLogs.push({
                  id: createUniqueId("l_sbuy"),
                  timestamp: nowIso,
                  level: "SUCCESS",
                  message: `\u{1F7E2} [${chartAnalysis ? "CHART SIGNAL BUY" : "SIGNAL BUY"}] ${signalReason} \xB7 ${buyExecQty} ${baseAsset} @ $${buyExecPrice} ($${roundDec(buyPrincipal, 2)} USDT)`
                });
              }
            }
          }
        } else if (signalSide === "SELL") {
          if (nextOpenPosition && nextOpenPosition.quantity > SPOT_EPSILON) {
            const signalKey = `${bot.strategy}:SELL:${nextOpenPosition.id}:${tickSig}`;
            if (!processedKeySet.has(signalKey)) {
              const pos = nextOpenPosition;
              const sellValidation = validateSpotSellOrder({
                holdings: workingHoldings,
                baseAsset,
                sellQty: pos.quantity
              });
              if (sellValidation.valid) {
                const sellOrderId = createUniqueId(`ord_${bot.id}_sig_sell`);
                const sellResult = executeCloseSell({
                  pos,
                  orderId: sellOrderId,
                  orderType: "MARKET",
                  execPrice: currentPrice,
                  qty: pos.quantity,
                  fromReserved: false,
                  reasonPrefix: signalReason
                });
                if (sellResult.ok && sellResult.order) {
                  const sellOrder = sellResult.order;
                  const realizedPnl = sellResult.realizedPnl;
                  const soldQty = sellResult.soldQty;
                  const remQty = sellResult.remainingQty;
                  pnlDelta = addDec(pnlDelta, realizedPnl, 8);
                  if (realizedPnl > 0) winDelta += 1;
                  else lossDelta += 1;
                  recordBotLossAndCheckLimit(realizedPnl);
                  processedSignalKeys.push(signalKey);
                  processedKeySet.add(signalKey);
                  executedHistoryOrders.push(sellOrder);
                  if (remQty <= SPOT_EPSILON) {
                    nextOpenPosition = null;
                    nextLastEntryPrice = void 0;
                    nextHighWatermark = void 0;
                    nextActiveTrailingStop = void 0;
                    closedPositionThisTick = true;
                  } else {
                    const soldRatio = divDec(soldQty, Math.max(pos.quantity, SPOT_EPSILON), 8);
                    const feeUsed = mulDec(pos.entryFee, Math.min(1, soldRatio), 8);
                    nextOpenPosition = {
                      ...pos,
                      quantity: remQty,
                      entryTotal: mulDec(pos.entryPrice, remQty, 8),
                      entryFee: Math.max(0, subDec(pos.entryFee, feeUsed, 8))
                    };
                  }
                  nextLastExecutionTimestamp = nowMs;
                  nextBearishConfirmCount = 0;
                  newLogs.push({
                    id: createUniqueId("l_ssell"),
                    timestamp: nowIso,
                    level: realizedPnl > 0 ? "SUCCESS" : "WARN",
                    message: `\u{1F7E2} [${chartAnalysis ? "CHART SIGNAL SELL" : "SIGNAL SELL"}] ${signalReason} \xB7 ${soldQty} ${baseAsset} @ $${sellOrder.price} (Net PnL ${realizedPnl >= 0 ? "+" : "-"}$${Math.abs(realizedPnl).toFixed(2)} USDT)`
                  });
                }
              } else {
                rejectedOrders.push({
                  id: createUniqueId(`ord_${bot.id}_sig_sell_rej`),
                  botId: bot.id,
                  symbol: bot.pair,
                  side: "SELL",
                  type: "MARKET",
                  price: currentPrice,
                  amount: pos.quantity,
                  total: roundDec(mulDec(currentPrice, pos.quantity, 8), 2),
                  fee: 0,
                  status: "CANCELED",
                  timestamp: nowIso,
                  isDemo: isPaperMode,
                  mode: tradingMode,
                  outcome: "CANCELED",
                  reason: sellValidation.reason
                });
              }
            }
          }
        }
      }
    }
    const closedRealizedOrders = executedHistoryOrders.filter(
      (o) => o.side === "SELL" && (o.outcome === "WIN" || o.outcome === "LOSS")
    );
    if (bot.config.autoPauseOnTradeClose === true && closedRealizedOrders.length > 0 && nextOpenPosition === null) {
      if (isGridBot) {
        const autoPauseCancelReason = "Auto-paused after trade completion";
        for (let i = 0; i < updatedGridOrders.length; i++) {
          const go = updatedGridOrders[i];
          if (go.status === "OPEN" || go.status === "PARTIALLY_FILLED") {
            releaseOrderReservation(go, autoPauseCancelReason);
            const remQty = Math.max(
              0,
              go.remainingQuantity ?? subDec(go.requestedQuantity ?? go.amount, go.filledQuantity ?? 0, 8)
            );
            updatedGridOrders[i] = { ...go, status: "CANCELED", outcome: "CANCELED", reason: autoPauseCancelReason };
            canceledHistoryOrders.push({
              id: go.id,
              botId: bot.id,
              symbol: bot.pair,
              side: go.side,
              type: go.type,
              price: go.averageFillPrice ?? go.price,
              amount: go.amount,
              total: go.total,
              fee: 0,
              status: "CANCELED",
              timestamp: nowIso,
              isDemo: isPaperMode,
              mode: tradingMode,
              outcome: "CANCELED",
              reason: autoPauseCancelReason,
              requestedQuantity: go.requestedQuantity ?? go.amount,
              filledQuantity: go.filledQuantity ?? 0,
              remainingQuantity: remQty,
              requestedPrice: go.requestedPrice ?? go.price,
              averageFillPrice: go.averageFillPrice,
              expiresAt: go.expiresAt
            });
          }
        }
      }
      if (nextStatus === "RUNNING") {
        const netClosedPnl = closedRealizedOrders.reduce(
          (sum, o) => addDec(sum, typeof o.pnl === "number" ? o.pnl : 0, 8),
          0
        );
        const isWinClose = netClosedPnl >= 0;
        nextStatus = "PAUSED";
        nextPausedBy = "TRADE_COMPLETE";
        nextPausedMode = tradingMode;
        nextPauseReason = isWinClose ? `Auto-paused after Profit close (+$${netClosedPnl.toFixed(2)} USDT)` : `Auto-paused after Loss close (-$${Math.abs(netClosedPnl).toFixed(2)} USDT)`;
        newLogs.push({
          id: createUniqueId("l_apause"),
          timestamp: nowIso,
          level: isWinClose ? "SUCCESS" : "WARN",
          message: `\u23F8\uFE0F [AUTO-PAUSE \xB7 TRADE COMPLETE] Bot paused automatically after closing trade (${isWinClose ? "PROFIT" : "LOSS"} ${isWinClose ? "+" : "-"}$${Math.abs(netClosedPnl).toFixed(2)} USDT).`
        });
      }
    }
    const seenGridIds = /* @__PURE__ */ new Set();
    const dedupedGridOrders = updatedGridOrders.filter((o) => {
      if (!o.id || seenGridIds.has(o.id)) return false;
      seenGridIds.add(o.id);
      return true;
    });
    const openGridOrders = dedupedGridOrders.filter((o) => o.status === "OPEN" || o.status === "PARTIALLY_FILLED");
    const inactiveGridOrders = dedupedGridOrders.filter((o) => o.status !== "OPEN" && o.status !== "PARTIALLY_FILLED");
    const finalGridOrders = isGridBot ? [...inactiveGridOrders, ...openGridOrders] : [];
    const activeOrdersCount = isGridBot ? openGridOrders.length : nextOpenPosition ? 1 : 0;
    const totalPnL = roundDec(addDec(bot.totalPnL, pnlDelta, 8), 2);
    const pnlPercent = Number((totalPnL / (nextConfig.investmentAmount || 5e3) * 100).toFixed(2));
    const hasMeaningfulActivity = executedHistoryOrders.length > 0 || canceledHistoryOrders.length > 0 || rejectedOrders.length > 0 || newLogs.length > 0 || nextStatus !== bot.status;
    const updatedBot = {
      ...bot,
      status: nextStatus,
      pausedBy: nextPausedBy,
      pauseReason: nextPauseReason,
      pausedMode: nextPausedMode,
      startedAt: bot.startedAt ?? (bot.status === "RUNNING" ? bot.createdTime : void 0),
      lastActivityAt: hasMeaningfulActivity ? nowIso : bot.lastActivityAt ?? bot.createdTime,
      config: nextConfig,
      maxOpenPositions: Math.min(1, Math.max(1, bot.maxOpenPositions ?? DEFAULT_MAX_OPEN_POSITIONS)),
      openPosition: nextOpenPosition,
      lastEntryPrice: nextLastEntryPrice,
      highWatermarkPrice: nextHighWatermark,
      activeTrailingStopPrice: nextActiveTrailingStop,
      averageCostBasis: workingHoldings[baseAsset]?.averageCostBasis ?? workingHoldings[baseAsset]?.averageCost ?? bot.averageCostBasis,
      lastExecutionTimestamp: nextLastExecutionTimestamp,
      processedSignalKeys: processedSignalKeys.slice(-50),
      lastProcessedTickSignature: tickSig,
      bearishConfirmationCount: nextBearishConfirmCount,
      dailyLosses: nextDailyLosses,
      lastLossDate: nextLastLossDate,
      totalPnL,
      pnlPercent,
      tradesExecuted: bot.tradesExecuted + executedHistoryOrders.length,
      winCount: bot.winCount + winDelta,
      lossCount: bot.lossCount + lossDelta,
      activeOrdersCount,
      activeGridOrders: finalGridOrders,
      logs: [...newLogs, ...bot.logs].slice(0, 50)
    };
    return {
      updatedBot,
      executedOrders: executedHistoryOrders,
      canceledOrders: canceledHistoryOrders,
      rejectedOrders,
      updatedHoldings: workingHoldings,
      updatedWallet: workingWallet,
      pnlChange: pnlDelta,
      occurredLoss
    };
  } finally {
    if (!context?.skipLock) {
      releaseBotExecutionLock(bot.id);
    }
  }
}

// src/services/futuresPaperEngine.ts
var DEFAULT_FUTURES_PAPER_BALANCE = 5e3;
var FUTURES_TAKER_FEE_RATE = 4e-4;
var FUTURES_SLIPPAGE_RATE = 4e-4;
var MIN_FUTURES_MARGIN_USDT = 50;
var MIN_FUTURES_LEVERAGE = 1;
var MAX_FUTURES_LEVERAGE = 10;
var DEFAULT_FUTURES_LEVERAGE = 3;
var MIN_FUTURES_STOP_LOSS_ROI_PCT = 1.5;
var DEFAULT_FUTURES_STOP_LOSS_ROI_PCT = 4;
var DEFAULT_FUTURES_TAKE_PROFIT_ROI_PCT = 9;
var DEFAULT_FUTURES_TP1_ROI_PCT = 3;
var DEFAULT_FUTURES_TP2_ROI_PCT = 6;
var DEFAULT_FUTURES_TP3_ROI_PCT = 10;
var DEFAULT_FUTURES_TP1_CLOSE_PCT = 35;
var DEFAULT_FUTURES_TP2_CLOSE_PCT = 35;
var FUTURES_MAINTENANCE_BUFFER = 0.85;
var DEFAULT_MAX_PRICE_AGE_MS2 = 12e4;
var DEFAULT_SIGNAL_COOLDOWN_MS2 = 9e4;
var FUTURES_EPSILON = 1e-8;
var futSeq = 0;
function createFutId(prefix) {
  futSeq += 1;
  return `${prefix}_${Date.now()}_${futSeq.toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
}
function getPriceDecimals2(price) {
  if (price < 1e-3) return 8;
  if (price < 0.1) return 6;
  if (price < 10) return 4;
  return 2;
}
function getAmountDecimals2(price) {
  if (price >= 1e4) return 5;
  if (price >= 1e3) return 4;
  if (price >= 100) return 3;
  if (price >= 1) return 2;
  return 0;
}
function roundPx(val, refPrice) {
  return Number(val.toFixed(getPriceDecimals2(refPrice)));
}
function calculateSimpleRsi2(prices) {
  if (!prices || prices.length < 3) return 50;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i < prices.length; i++) {
    const diff = prices[i] - prices[i - 1];
    if (diff > 0) gains += diff;
    else losses += Math.abs(diff);
  }
  const avgGain = gains / Math.max(1, prices.length - 1);
  const avgLoss = losses / Math.max(1, prices.length - 1);
  if (avgLoss <= 1e-12) return avgGain > 0 ? 78 : 50;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(2));
}
function clampFuturesLeverage(rawLeverage) {
  const parsed = Number(rawLeverage);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_FUTURES_LEVERAGE;
  return Math.max(MIN_FUTURES_LEVERAGE, Math.min(MAX_FUTURES_LEVERAGE, Math.round(parsed)));
}
function isFuturesMultiTpActive(config) {
  if (!config) return false;
  if (config.multiTpEnabled === true) return true;
  if (config.multiTpEnabled === false) return false;
  return config.tp1Percent !== void 0 || config.tp2Percent !== void 0 || config.tp3Percent !== void 0;
}
function enforceFuturesConfigSafety(config) {
  const safeLev = clampFuturesLeverage(config.leverage);
  const rawSl = Number(config.stopLossPercent);
  const safeSl = Number.isFinite(rawSl) && rawSl >= MIN_FUTURES_STOP_LOSS_ROI_PCT ? Number(rawSl.toFixed(2)) : DEFAULT_FUTURES_STOP_LOSS_ROI_PCT;
  const multiTp = isFuturesMultiTpActive(config);
  const rawFinalTp = Number(config.tp3Percent ?? config.takeProfitPercent);
  const safeFinalTp = Number.isFinite(rawFinalTp) && rawFinalTp >= (multiTp ? 2 : 1.5) ? Number(rawFinalTp.toFixed(2)) : DEFAULT_FUTURES_TAKE_PROFIT_ROI_PCT;
  if (!multiTp) {
    return {
      ...config,
      leverage: safeLev,
      marginType: "ISOLATED",
      stopLossPercent: safeSl,
      takeProfitPercent: safeFinalTp,
      trailingStopEnabled: config.trailingStopEnabled ?? true,
      trailingStopPercent: Math.max(0.4, Math.min(5, config.trailingStopPercent ?? 0.8))
    };
  }
  const rawTp3 = Number(config.tp3Percent ?? safeFinalTp);
  const tp3 = Number(Math.max(2, Number.isFinite(rawTp3) ? rawTp3 : DEFAULT_FUTURES_TP3_ROI_PCT).toFixed(2));
  const rawTp1 = Number(config.tp1Percent ?? Math.min(DEFAULT_FUTURES_TP1_ROI_PCT, tp3 * 0.34));
  const tp1 = Number(
    Math.min(tp3 - 0.8, Math.max(0.8, Number.isFinite(rawTp1) ? rawTp1 : tp3 * 0.34)).toFixed(2)
  );
  const rawTp2 = Number(config.tp2Percent ?? Math.max(tp1 + 0.4, tp3 * 0.67));
  const tp2 = Number(
    Math.min(tp3 - 0.4, Math.max(tp1 + 0.4, Number.isFinite(rawTp2) ? rawTp2 : tp3 * 0.67)).toFixed(2)
  );
  const rawClose1 = Number(config.tp1ClosePercent ?? DEFAULT_FUTURES_TP1_CLOSE_PCT);
  const tp1Close = Math.round(Math.min(70, Math.max(10, Number.isFinite(rawClose1) ? rawClose1 : DEFAULT_FUTURES_TP1_CLOSE_PCT)));
  const rawClose2 = Number(config.tp2ClosePercent ?? DEFAULT_FUTURES_TP2_CLOSE_PCT);
  const maxClose2 = Math.max(10, 90 - tp1Close);
  const tp2Close = Math.round(
    Math.min(maxClose2, Math.max(10, Number.isFinite(rawClose2) ? rawClose2 : DEFAULT_FUTURES_TP2_CLOSE_PCT))
  );
  return {
    ...config,
    leverage: safeLev,
    marginType: "ISOLATED",
    stopLossPercent: safeSl,
    takeProfitPercent: tp3,
    multiTpEnabled: true,
    tp1Percent: tp1,
    tp2Percent: tp2,
    tp3Percent: tp3,
    tp1ClosePercent: tp1Close,
    tp2ClosePercent: tp2Close,
    moveSlOnTp1: config.moveSlOnTp1 ?? true,
    trailingStopEnabled: config.trailingStopEnabled ?? true,
    trailingStopPercent: Math.max(0.4, Math.min(5, config.trailingStopPercent ?? 0.8))
  };
}
function calculateFuturesLiquidationPrice(entryPrice, leverage, side) {
  const safeEntry = Math.max(entryPrice, 1e-8);
  const safeLev = Math.max(MIN_FUTURES_LEVERAGE, leverage);
  const moveFraction = FUTURES_MAINTENANCE_BUFFER / safeLev;
  const rawLiq = side === "LONG" ? safeEntry * (1 - moveFraction) : safeEntry * (1 + moveFraction);
  return roundPx(Math.max(1e-8, rawLiq), safeEntry);
}
function calculateFuturesTargetPrices(params) {
  const { entryPrice, leverage, side, takeProfitRoiPct, stopLossRoiPct, tp1RoiPct, tp2RoiPct, tp3RoiPct } = params;
  const effectiveTp3 = tp3RoiPct ?? takeProfitRoiPct;
  const calcTpPx = (roi) => {
    const move = Math.max(2e-3, roi / Math.max(1, leverage) / 100);
    const raw = side === "LONG" ? entryPrice * (1 + move) : entryPrice * (1 - move);
    return roundPx(Math.max(1e-8, raw), entryPrice);
  };
  const tpMove = Math.max(4e-3, effectiveTp3 / Math.max(1, leverage) / 100);
  const slMove = Math.min(0.8 / Math.max(1, leverage), Math.max(3e-3, stopLossRoiPct / Math.max(1, leverage) / 100));
  const rawTp = side === "LONG" ? entryPrice * (1 + tpMove) : entryPrice * (1 - tpMove);
  const rawSl = side === "LONG" ? entryPrice * (1 - slMove) : entryPrice * (1 + slMove);
  const hasMulti = tp1RoiPct !== void 0 || tp2RoiPct !== void 0 || tp3RoiPct !== void 0;
  return {
    takeProfitPrice: roundPx(Math.max(1e-8, rawTp), entryPrice),
    stopLossPrice: roundPx(Math.max(1e-8, rawSl), entryPrice),
    liquidationPrice: calculateFuturesLiquidationPrice(entryPrice, leverage, side),
    tp1Price: hasMulti ? calcTpPx(tp1RoiPct ?? effectiveTp3 * 0.34) : void 0,
    tp2Price: hasMulti ? calcTpPx(tp2RoiPct ?? effectiveTp3 * 0.67) : void 0,
    tp3Price: hasMulti ? roundPx(Math.max(1e-8, rawTp), entryPrice) : void 0
  };
}
function computeFuturesUnrealizedPnl(position, markPrice) {
  const entryPrice = Number(position?.entryPrice ?? 0);
  const quantity = Number(position?.quantity ?? 0);
  const safeMark = Number(markPrice ?? 0);
  if (!position || !Number.isFinite(safeMark) || safeMark <= 0 || !Number.isFinite(entryPrice) || entryPrice <= 0 || !Number.isFinite(quantity)) {
    return { unrealizedPnl: 0, marginRoiPercent: 0, liquidationDistancePct: 0 };
  }
  const entryFee = Number(position.entryFee ?? 0);
  const marginUsed = Number(position.marginUsed ?? 0);
  const liqPx = Number(position.liquidationPrice ?? 0);
  const dir = position.side === "SHORT" ? -1 : 1;
  const grossPnl = dir * quantity * (safeMark - entryPrice);
  const estExitFee = quantity * safeMark * FUTURES_TAKER_FEE_RATE;
  const netPnl = roundDec(grossPnl - (Number.isFinite(entryFee) ? entryFee : 0) - estExitFee, 2);
  const roi = marginUsed > 0 && Number.isFinite(marginUsed) ? roundDec(netPnl / marginUsed * 100, 2) : 0;
  const rawLiqDist = liqPx > 0 && Number.isFinite(liqPx) ? position.side === "SHORT" ? Math.max(0, (liqPx - safeMark) / safeMark * 100) : Math.max(0, (safeMark - liqPx) / safeMark * 100) : 0;
  const liqDist = Number.isFinite(rawLiqDist) ? Number(rawLiqDist.toFixed(2)) : 0;
  return {
    unrealizedPnl: Number.isFinite(netPnl) ? netPnl : 0,
    marginRoiPercent: Number.isFinite(roi) ? roi : 0,
    liquidationDistancePct: liqDist
  };
}
function checkFuturesPaperEligibility(bot, options) {
  if (bot.strategy !== "FUTURES_GRID") {
    return {
      allowed: false,
      reason: "Not a Futures strategy bot."
    };
  }
  const botMode = bot.mode || "PAPER";
  if (botMode !== "PAPER" && !options?.allowRealExchangeMode) {
    return {
      allowed: false,
      reason: `Blocked ${botMode} Futures execution: Futures Paper Bot is isolated to PAPER mode only (no real/testnet exchange orders).`
    };
  }
  return { allowed: true };
}
function evaluateFuturesPaperBotTick(bot, ticker, context) {
  const nowDate = context.now || /* @__PURE__ */ new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const todayUtc = nowIso.split("T")[0];
  let workingMargin = Math.max(0, roundDec(context.availableFuturesMargin, 2));
  const botMode = bot.mode || "PAPER";
  const defaultVenue = context.executionVenueTag || (botMode === "LIVE" ? "EXCHANGE_FUTURES_MAINNET" : botMode === "DEMO" ? "EXCHANGE_FUTURES_TESTNET" : "PAPER_FUTURES_ISOLATED");
  const modeTag = botMode === "PAPER" ? "PAPER FUTURES" : `${botMode} FUTURES`;
  const eligibility = checkFuturesPaperEligibility(bot, {
    allowRealExchangeMode: context.allowRealExchangeMode
  });
  if (!eligibility.allowed) {
    return {
      updatedBot: {
        ...bot,
        lastActivityAt: nowIso,
        logs: [
          {
            id: createFutId("l_fut_blk"),
            timestamp: nowIso,
            level: "WARN",
            message: `\u{1F512} [FUTURES PAPER ONLY] ${eligibility.reason}`
          },
          ...bot.logs
        ].slice(0, 50)
      },
      executedOrders: [],
      rejectedOrders: [
        {
          id: createFutId(`ord_${bot.id}_fut_rej`),
          botId: bot.id,
          symbol: bot.pair,
          side: "BUY",
          type: "MARKET",
          price: Number.isFinite(ticker?.price) ? ticker.price : 0,
          amount: 0,
          total: 0,
          fee: 0,
          status: "CANCELED",
          timestamp: nowIso,
          isDemo: true,
          mode: bot.mode || "PAPER",
          outcome: "CANCELED",
          reason: eligibility.reason
        }
      ],
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false
    };
  }
  if (bot.status !== "RUNNING") {
    return {
      updatedBot: bot,
      executedOrders: [],
      rejectedOrders: [],
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false
    };
  }
  const currentPrice = ticker?.price ?? 0;
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) {
    return {
      updatedBot: bot,
      executedOrders: [],
      rejectedOrders: [],
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false
    };
  }
  const tickerTs = typeof ticker.timestamp === "number" ? ticker.timestamp : ticker.updatedAt ? Date.parse(ticker.updatedAt) : void 0;
  const maxPriceAgeMs = Math.max(1e3, bot.config.maxPriceAgeMs ?? DEFAULT_MAX_PRICE_AGE_MS2);
  if (tickerTs !== void 0 && (!Number.isFinite(tickerTs) || nowMs - tickerTs > maxPriceAgeMs)) {
    return {
      updatedBot: bot,
      executedOrders: [],
      rejectedOrders: [],
      updatedFuturesMargin: workingMargin,
      pnlChange: 0,
      occurredLoss: false
    };
  }
  const isSyntheticTicker = ticker.isSynthetic === true || ticker.source === "SYNTHETIC" || ticker.source === "FALLBACK";
  const safeConfig = enforceFuturesConfigSafety(bot.config);
  const leverage = safeConfig.leverage ?? DEFAULT_FUTURES_LEVERAGE;
  const multiTpActive = isFuturesMultiTpActive(safeConfig);
  const tpRoiPct = safeConfig.takeProfitPercent ?? DEFAULT_FUTURES_TAKE_PROFIT_ROI_PCT;
  const tp1RoiPct = safeConfig.tp1Percent ?? DEFAULT_FUTURES_TP1_ROI_PCT;
  const tp2RoiPct = safeConfig.tp2Percent ?? DEFAULT_FUTURES_TP2_ROI_PCT;
  const tp3RoiPct = safeConfig.tp3Percent ?? tpRoiPct;
  const tp1ClosePct = safeConfig.tp1ClosePercent ?? DEFAULT_FUTURES_TP1_CLOSE_PCT;
  const tp2ClosePct = safeConfig.tp2ClosePercent ?? DEFAULT_FUTURES_TP2_CLOSE_PCT;
  const moveSlOnTp1 = safeConfig.moveSlOnTp1 ?? true;
  const slRoiPct = safeConfig.stopLossPercent ?? DEFAULT_FUTURES_STOP_LOSS_ROI_PCT;
  const trailingEnabled = safeConfig.trailingStopEnabled ?? true;
  const trailingCallbackPct = Math.max(0.4, safeConfig.trailingStopPercent ?? 0.8);
  const executedOrders = [];
  const rejectedOrders = [];
  const newLogs = [];
  let nextPos = bot.futuresPosition ? { ...bot.futuresPosition } : null;
  let nextTrailFloorPx = nextPos ? bot.activeTrailingStopPrice : void 0;
  let pnlDelta = 0;
  let winDelta = 0;
  let lossDelta = 0;
  let occurredLoss = false;
  let nextLastExecTs = bot.lastExecutionTimestamp;
  let nextDailyLosses = bot.lastLossDate === todayUtc ? bot.dailyLosses || 0 : 0;
  let nextReversalConfCount = bot.bearishConfirmationCount || 0;
  let closedThisTick = false;
  let nextStatus = bot.status;
  let nextPausedBy = bot.pausedBy;
  let nextPauseReason = bot.pauseReason;
  let nextPausedMode = bot.pausedMode;
  const tickSig = `${currentPrice}|${(ticker.sparkline || []).slice(-6).join(",")}`;
  const isDuplicateTick = bot.lastProcessedTickSignature === tickSig;
  const closePosition = (rawExitPrice, closeReason, orderType, liquidated = false) => {
    if (!nextPos) return;
    const execPrice = nextPos.side === "LONG" ? roundPx(rawExitPrice * (1 - FUTURES_SLIPPAGE_RATE), rawExitPrice) : roundPx(rawExitPrice * (1 + FUTURES_SLIPPAGE_RATE), rawExitPrice);
    const dir = nextPos.side === "LONG" ? 1 : -1;
    const exitNotional = roundDec(execPrice * nextPos.quantity, 2);
    const exitFee = roundDec(exitNotional * FUTURES_TAKER_FEE_RATE, 4);
    const rawPricePnl = dir * nextPos.quantity * (execPrice - nextPos.entryPrice);
    const netPnl = liquidated ? -roundDec(nextPos.marginUsed, 2) : roundDec(rawPricePnl - nextPos.entryFee - exitFee, 2);
    const returnedMargin = liquidated ? 0 : Math.max(0, roundDec(nextPos.marginUsed + netPnl, 2));
    workingMargin = roundDec(workingMargin + returnedMargin, 2);
    pnlDelta = addDec(pnlDelta, netPnl, 2);
    if (netPnl >= 0) {
      winDelta += 1;
    } else {
      lossDelta += 1;
      occurredLoss = true;
      nextDailyLosses += 1;
    }
    const roiOnMargin = nextPos.marginUsed > 0 ? netPnl / nextPos.marginUsed * 100 : 0;
    const closeOrderSide = nextPos.side === "LONG" ? "SELL" : "BUY";
    executedOrders.push({
      id: createFutId(`ord_${bot.id}_fut_close`),
      botId: bot.id,
      symbol: bot.pair,
      side: closeOrderSide,
      type: orderType,
      price: execPrice,
      amount: nextPos.quantity,
      total: exitNotional,
      fee: exitFee,
      status: "FILLED",
      timestamp: nowIso,
      entryTimestamp: toUtcIso(nextPos.openedAt) || nowIso,
      exitTimestamp: nowIso,
      isDemo: botMode !== "LIVE",
      mode: botMode,
      outcome: netPnl >= 0 ? "WIN" : "LOSS",
      pnl: netPnl,
      requestedQuantity: nextPos.quantity,
      filledQuantity: nextPos.quantity,
      remainingQuantity: 0,
      requestedPrice: rawExitPrice,
      averageFillPrice: execPrice,
      executionVenue: defaultVenue,
      reason: `\u{1F525} [${modeTag} ${nextPos.leverage}x ${nextPos.side}] ${closeReason} \xB7 ROI ${roiOnMargin >= 0 ? "+" : ""}${roiOnMargin.toFixed(1)}% (${netPnl >= 0 ? "+" : ""}$${netPnl.toFixed(2)})`
    });
    newLogs.push({
      id: createFutId("l_fut_cls"),
      timestamp: nowIso,
      level: liquidated ? "ERROR" : netPnl >= 0 ? "SUCCESS" : "WARN",
      message: `${liquidated ? "\u{1F4A5}" : netPnl >= 0 ? "\u2705" : "\u{1F6D1}"} [${nextPos.leverage}x ${nextPos.side} ${liquidated ? "LIQUIDATED" : "CLOSED"}] ${closeReason} @ $${execPrice.toLocaleString()} \xB7 Net ${netPnl >= 0 ? "+" : ""}$${netPnl.toFixed(2)} (${roiOnMargin >= 0 ? "+" : ""}${roiOnMargin.toFixed(1)}% Margin ROI)`
    });
    nextPos = null;
    nextTrailFloorPx = void 0;
    nextLastExecTs = nowMs;
    closedThisTick = true;
    if (safeConfig.autoPauseOnTradeClose === true) {
      const isWinClose = netPnl >= 0;
      nextStatus = "PAUSED";
      nextPausedBy = "TRADE_COMPLETE";
      nextPausedMode = botMode;
      nextPauseReason = isWinClose ? `Auto-paused after Profit close (+$${netPnl.toFixed(2)} USDT)` : `Auto-paused after Loss close (-$${Math.abs(netPnl).toFixed(2)} USDT)`;
      newLogs.push({
        id: createFutId("l_fut_apause"),
        timestamp: nowIso,
        level: isWinClose ? "SUCCESS" : "WARN",
        message: `\u23F8\uFE0F [AUTO-PAUSE \xB7 TRADE COMPLETE] Futures bot paused automatically after closing trade (${isWinClose ? "PROFIT" : "LOSS"} ${isWinClose ? "+" : "-"}$${Math.abs(netPnl).toFixed(2)} USDT).`
      });
    }
  };
  const closePartialPosition = (targetCloseQty, rawExitPrice, tpStageTag, tpDetailReason) => {
    if (!nextPos || nextPos.quantity <= FUTURES_EPSILON) return;
    const amtDecimals = getAmountDecimals2(rawExitPrice);
    const closeQty = Math.min(
      nextPos.quantity,
      Number(Math.max(0, targetCloseQty).toFixed(Math.max(2, amtDecimals)))
    );
    if (closeQty <= FUTURES_EPSILON) return;
    const remainingQty = Number((nextPos.quantity - closeQty).toFixed(8));
    if (remainingQty <= FUTURES_EPSILON || remainingQty * rawExitPrice < 10) {
      closePosition(rawExitPrice, tpDetailReason, "TAKE_PROFIT", false);
      return;
    }
    const ratio = Math.min(1, closeQty / nextPos.quantity);
    const releasedMargin = roundDec(nextPos.marginUsed * ratio, 2);
    const allocatedEntryFee = roundDec(nextPos.entryFee * ratio, 4);
    const execPrice = nextPos.side === "LONG" ? roundPx(rawExitPrice * (1 - FUTURES_SLIPPAGE_RATE), rawExitPrice) : roundPx(rawExitPrice * (1 + FUTURES_SLIPPAGE_RATE), rawExitPrice);
    const dir = nextPos.side === "LONG" ? 1 : -1;
    const exitNotional = roundDec(execPrice * closeQty, 2);
    const exitFee = roundDec(exitNotional * FUTURES_TAKER_FEE_RATE, 4);
    const rawPricePnl = dir * closeQty * (execPrice - nextPos.entryPrice);
    const netPnl = roundDec(rawPricePnl - allocatedEntryFee - exitFee, 2);
    const returnedMargin = Math.max(0, roundDec(releasedMargin + netPnl, 2));
    workingMargin = roundDec(workingMargin + returnedMargin, 2);
    pnlDelta = addDec(pnlDelta, netPnl, 2);
    if (netPnl >= 0) {
      winDelta += 1;
    } else {
      lossDelta += 1;
      occurredLoss = true;
      nextDailyLosses += 1;
    }
    const roiOnLegMargin = releasedMargin > 0 ? netPnl / releasedMargin * 100 : 0;
    const closeOrderSide = nextPos.side === "LONG" ? "SELL" : "BUY";
    nextPos = {
      ...nextPos,
      quantity: remainingQty,
      marginUsed: Math.max(0, roundDec(nextPos.marginUsed - releasedMargin, 2)),
      entryTotal: roundDec(remainingQty * nextPos.entryPrice, 2),
      entryFee: Math.max(0, roundDec(nextPos.entryFee - allocatedEntryFee, 4))
    };
    executedOrders.push({
      id: createFutId(`ord_${bot.id}_fut_${tpStageTag.toLowerCase()}`),
      botId: bot.id,
      symbol: bot.pair,
      side: closeOrderSide,
      type: "TAKE_PROFIT",
      price: execPrice,
      amount: closeQty,
      total: exitNotional,
      fee: exitFee,
      status: "FILLED",
      timestamp: nowIso,
      entryTimestamp: toUtcIso(nextPos.openedAt) || nowIso,
      exitTimestamp: nowIso,
      isDemo: botMode !== "LIVE",
      mode: botMode,
      outcome: netPnl >= 0 ? "WIN" : "LOSS",
      pnl: netPnl,
      requestedQuantity: closeQty,
      filledQuantity: closeQty,
      remainingQuantity: remainingQty,
      requestedPrice: rawExitPrice,
      averageFillPrice: execPrice,
      executionVenue: defaultVenue,
      reason: `\u{1F3AF} [${modeTag} ${nextPos.leverage}x ${nextPos.side} ${tpStageTag}] ${tpDetailReason} \xB7 ROI ${roiOnLegMargin >= 0 ? "+" : ""}${roiOnLegMargin.toFixed(1)}% (${netPnl >= 0 ? "+" : ""}$${netPnl.toFixed(2)})`
    });
    newLogs.push({
      id: createFutId(`l_fut_${tpStageTag.toLowerCase()}`),
      timestamp: nowIso,
      level: "SUCCESS",
      message: `\u{1F3AF} [${tpStageTag} BOOKED \xB7 ${nextPos.leverage}x ${nextPos.side}] ${tpDetailReason} @ $${execPrice.toLocaleString()} \xB7 +$${netPnl.toFixed(2)} (${remainingQty} ${bot.pair.split("/")[0]} runner left)`
    });
    nextLastExecTs = nowMs;
  };
  if (nextPos) {
    const dir = nextPos.side === "LONG" ? 1 : -1;
    nextPos.bestPrice = nextPos.side === "LONG" ? Math.max(nextPos.bestPrice || nextPos.entryPrice, currentPrice) : Math.min(nextPos.bestPrice || nextPos.entryPrice, currentPrice);
    const hitLiq = nextPos.side === "LONG" ? currentPrice <= nextPos.liquidationPrice : currentPrice >= nextPos.liquidationPrice;
    const liveMetrics = computeFuturesUnrealizedPnl(nextPos, currentPrice);
    const grossMovePct = dir * ((currentPrice - nextPos.entryPrice) / nextPos.entryPrice) * 100;
    const grossMarginRoi = grossMovePct * nextPos.leverage;
    if (multiTpActive && (!nextPos.tp1Price || !nextPos.tp2Price || !nextPos.tp3Price)) {
      const derivedTargets = calculateFuturesTargetPrices({
        entryPrice: nextPos.entryPrice,
        leverage: nextPos.leverage,
        side: nextPos.side,
        takeProfitRoiPct: tp3RoiPct,
        stopLossRoiPct: slRoiPct,
        tp1RoiPct,
        tp2RoiPct,
        tp3RoiPct
      });
      nextPos = {
        ...nextPos,
        initialQuantity: nextPos.initialQuantity ?? nextPos.quantity,
        initialMarginUsed: nextPos.initialMarginUsed ?? nextPos.marginUsed,
        tp1Price: derivedTargets.tp1Price,
        tp2Price: derivedTargets.tp2Price,
        tp3Price: derivedTargets.tp3Price,
        takeProfitPrice: derivedTargets.takeProfitPrice
      };
    }
    const slBreachedByPrice = nextPos.side === "LONG" && currentPrice <= nextPos.stopLossPrice || nextPos.side === "SHORT" && currentPrice >= nextPos.stopLossPrice;
    const slBreachedByRoi = !nextPos.tp1Hit && grossMarginRoi <= -slRoiPct;
    const liveChart = context.chartAnalysis && context.chartAnalysis.candleCount >= 20 ? context.chartAnalysis : null;
    const spark = ticker.sparkline || [];
    const sparkBearishSeq = spark.length >= 4 && spark[spark.length - 1] < spark[spark.length - 2] && spark[spark.length - 2] < spark[spark.length - 3];
    const sparkBullishSeq = spark.length >= 4 && spark[spark.length - 1] > spark[spark.length - 2] && spark[spark.length - 2] > spark[spark.length - 3];
    let reversalCutTriggered = false;
    if (liveChart && !nextPos.tp1Hit && grossMarginRoi <= -1.6 && grossMarginRoi > -slRoiPct * 0.85) {
      const ind = liveChart.indicators;
      const stronglyOpposed = nextPos.side === "LONG" ? liveChart.overallScore <= -32 && ind.ema9 < ind.ema21 && ind.macdHistogram < 0 : liveChart.overallScore >= 32 && ind.ema9 > ind.ema21 && ind.macdHistogram > 0;
      if (stronglyOpposed) {
        if (!isDuplicateTick) {
          nextReversalConfCount += 1;
        }
        if (nextReversalConfCount >= 2) {
          reversalCutTriggered = true;
        }
      } else {
        nextReversalConfCount = 0;
      }
    } else if (!liveChart && !nextPos.tp1Hit && grossMarginRoi <= -slRoiPct * 0.55 && grossMarginRoi > -slRoiPct * 0.85) {
      const opposedSpark = nextPos.side === "LONG" ? sparkBearishSeq : sparkBullishSeq;
      if (opposedSpark) {
        if (!isDuplicateTick) {
          nextReversalConfCount += 1;
        }
        if (nextReversalConfCount >= 2) {
          reversalCutTriggered = true;
        }
      } else {
        nextReversalConfCount = 0;
      }
    } else if (!nextPos || grossMarginRoi >= 0) {
      nextReversalConfCount = 0;
    }
    if (hitLiq) {
      closePosition(
        currentPrice,
        `Liquidation Guard triggered (Liq $${nextPos.liquidationPrice.toLocaleString()})`,
        "STOP_LOSS",
        true
      );
    } else if (slBreachedByPrice || slBreachedByRoi) {
      const slLabel = nextPos.tp2Hit ? `TP1-Locked Stop-Loss ($${nextPos.stopLossPrice.toLocaleString()} after TP2)` : nextPos.tp1Hit && moveSlOnTp1 ? `Breakeven Stop-Loss ($${nextPos.stopLossPrice.toLocaleString()} after TP1)` : `Mandatory Stop-Loss (-${slRoiPct}% Margin ROI guard)`;
      const slOrderType = nextPos.tp1Hit && liveMetrics.unrealizedPnl >= 0 ? "TAKE_PROFIT" : "STOP_LOSS";
      closePosition(currentPrice, slLabel, slOrderType, false);
    } else if (reversalCutTriggered) {
      closePosition(
        currentPrice,
        `Smart Trend Reversal Cut-Loss Shield (saved remaining margin before -${slRoiPct}% SL)`,
        "STOP_LOSS",
        false
      );
      nextReversalConfCount = 0;
    } else if (multiTpActive && nextPos.tp1Price && nextPos.tp2Price && nextPos.tp3Price) {
      const isLong = nextPos.side === "LONG";
      const hitTp3 = (isLong ? currentPrice >= nextPos.tp3Price : currentPrice <= nextPos.tp3Price) && liveMetrics.unrealizedPnl > 0;
      const hitTp2 = (isLong ? currentPrice >= nextPos.tp2Price : currentPrice <= nextPos.tp2Price) && liveMetrics.unrealizedPnl > 0;
      const hitTp1 = (isLong ? currentPrice >= nextPos.tp1Price : currentPrice <= nextPos.tp1Price) && liveMetrics.unrealizedPnl > 0;
      const initQty = nextPos.initialQuantity ?? nextPos.quantity;
      if (hitTp3) {
        closePosition(
          currentPrice,
          `TP3 Final Target (+${tp3RoiPct}% Margin ROI)`,
          "TAKE_PROFIT",
          false
        );
      } else {
        if (!nextPos.tp1Hit && hitTp1) {
          const tp1Qty = initQty * (tp1ClosePct / 100);
          closePartialPosition(
            tp1Qty,
            currentPrice,
            "TP1",
            `TP1 Hit (+${tp1RoiPct}% Margin ROI \xB7 Closed ${tp1ClosePct}%)`
          );
          if (nextPos) {
            nextPos.tp1Hit = true;
            if (moveSlOnTp1) {
              const tp1ProfitLock = tp1RoiPct >= 2.5 ? 8e-3 : 2e-3;
              const beMove = FUTURES_TAKER_FEE_RATE * 2 + FUTURES_SLIPPAGE_RATE * 2 + tp1ProfitLock / Math.max(1, nextPos.leverage);
              const beSlPx = isLong ? roundPx(nextPos.entryPrice * (1 + beMove), currentPrice) : roundPx(nextPos.entryPrice * (1 - beMove), currentPrice);
              nextPos.stopLossPrice = isLong ? Math.max(nextPos.stopLossPrice, beSlPx) : Math.min(nextPos.stopLossPrice, beSlPx);
              nextTrailFloorPx = typeof nextTrailFloorPx === "number" ? isLong ? Math.max(nextTrailFloorPx, nextPos.stopLossPrice) : Math.min(nextTrailFloorPx, nextPos.stopLossPrice) : nextPos.stopLossPrice;
              newLogs.push({
                id: createFutId("l_fut_sl_be"),
                timestamp: nowIso,
                level: "INFO",
                message: `\u{1F6E1}\uFE0F [SL -> BREAKEVEN] Stop-Loss auto-moved to $${nextPos.stopLossPrice.toLocaleString()} (Fees Covered)`
              });
            }
          }
        }
        if (nextPos && !nextPos.tp2Hit && hitTp2) {
          const tp2Qty = Math.min(nextPos.quantity, initQty * (tp2ClosePct / 100));
          const tp1LockPx = nextPos.tp1Price;
          closePartialPosition(
            tp2Qty,
            currentPrice,
            "TP2",
            `TP2 Hit (+${tp2RoiPct}% Margin ROI \xB7 Closed ${tp2ClosePct}%)`
          );
          if (nextPos) {
            nextPos.tp2Hit = true;
            if (moveSlOnTp1) {
              nextPos.stopLossPrice = isLong ? Math.max(nextPos.stopLossPrice, tp1LockPx) : Math.min(nextPos.stopLossPrice, tp1LockPx);
              nextTrailFloorPx = typeof nextTrailFloorPx === "number" ? isLong ? Math.max(nextTrailFloorPx, nextPos.stopLossPrice) : Math.min(nextTrailFloorPx, nextPos.stopLossPrice) : nextPos.stopLossPrice;
              newLogs.push({
                id: createFutId("l_fut_sl_tp1"),
                timestamp: nowIso,
                level: "INFO",
                message: `\u{1F512} [SL -> TP1 LOCKED] Stop-Loss raised to TP1 ($${nextPos.stopLossPrice.toLocaleString()}) for remaining runner`
              });
            }
          }
        }
      }
    } else if (grossMarginRoi >= tpRoiPct && liveMetrics.unrealizedPnl > 0) {
      closePosition(
        currentPrice,
        `Take-Profit Target (+${tpRoiPct}% Margin ROI)`,
        "TAKE_PROFIT",
        false
      );
    }
    if (nextPos && trailingEnabled) {
      const peakMovePct = dir * ((nextPos.bestPrice - nextPos.entryPrice) / nextPos.entryPrice) * 100;
      const peakRoi = peakMovePct * nextPos.leverage;
      const isHighTargetRunner = tpRoiPct >= 8;
      const breakevenArmRoi = isHighTargetRunner ? Math.max(3.2, tpRoiPct * 0.32) : Math.max(1.2, tpRoiPct * 0.22);
      const activationRoi = isHighTargetRunner ? Math.max(6.2, tpRoiPct * 0.62) : Math.max(1.8, tpRoiPct * 0.35);
      if (peakRoi >= breakevenArmRoi) {
        const profitLockMarginFraction = isHighTargetRunner ? 0.014 : 5e-3;
        const minProfitLockMove = FUTURES_TAKER_FEE_RATE * 2 + FUTURES_SLIPPAGE_RATE * 2 + profitLockMarginFraction / Math.max(1, nextPos.leverage);
        const minProfitLockFloorPx = nextPos.side === "LONG" ? roundPx(nextPos.entryPrice * (1 + minProfitLockMove), currentPrice) : roundPx(nextPos.entryPrice * (1 - minProfitLockMove), currentPrice);
        let candidateFloorPx = minProfitLockFloorPx;
        let lockModeLabel = "Breakeven Profit Shield";
        if (peakRoi >= activationRoi || nextPos.tp2Hit) {
          lockModeLabel = "Trailing Profit Lock-In";
          const baseRoiCallbackPct = isHighTargetRunner ? Math.max(2.6, Math.min(tpRoiPct * 0.35, trailingCallbackPct * Math.min(4.2, nextPos.leverage * 1.1))) : Math.max(0.85, Math.min(tpRoiPct * 0.32, trailingCallbackPct * Math.min(2.5, nextPos.leverage * 0.45)));
          const effectiveRoiCallbackPct = peakRoi >= tpRoiPct * 0.7 ? Math.min(baseRoiCallbackPct, Math.max(isHighTargetRunner ? 1.8 : 0.75, peakRoi * 0.3)) : baseRoiCallbackPct;
          const effectivePriceCallbackRatio = effectiveRoiCallbackPct / (100 * Math.max(1, nextPos.leverage));
          const rawTrailStopPx = nextPos.side === "LONG" ? roundPx(nextPos.bestPrice * (1 - effectivePriceCallbackRatio), currentPrice) : roundPx(nextPos.bestPrice * (1 + effectivePriceCallbackRatio), currentPrice);
          candidateFloorPx = nextPos.side === "LONG" ? Math.max(minProfitLockFloorPx, rawTrailStopPx) : Math.min(minProfitLockFloorPx, rawTrailStopPx);
        }
        const hadPriorFloor = typeof nextTrailFloorPx === "number" && nextTrailFloorPx > 0;
        let ratchetedFloorPx = hadPriorFloor ? nextPos.side === "LONG" ? Math.max(nextTrailFloorPx, candidateFloorPx) : Math.min(nextTrailFloorPx, candidateFloorPx) : candidateFloorPx;
        if (nextPos.tp1Hit && moveSlOnTp1) {
          ratchetedFloorPx = nextPos.side === "LONG" ? Math.max(ratchetedFloorPx, nextPos.stopLossPrice) : Math.min(ratchetedFloorPx, nextPos.stopLossPrice);
        }
        if (!hadPriorFloor) {
          newLogs.push({
            id: createFutId("l_fut_shield"),
            timestamp: nowIso,
            level: "INFO",
            message: `\u{1F6E1}\uFE0F [BREAKEVEN SHIELD ARMED] ${nextPos.leverage}x ${nextPos.side} peak +${peakRoi.toFixed(1)}% ROI \xB7 Floor locked @ $${ratchetedFloorPx.toLocaleString()} (fees covered)`
          });
        }
        nextTrailFloorPx = ratchetedFloorPx;
        const hitTrail = nextPos.side === "LONG" ? currentPrice <= ratchetedFloorPx : currentPrice >= ratchetedFloorPx;
        if (hitTrail && !closedThisTick) {
          closePosition(
            currentPrice,
            `${lockModeLabel} (Peak +${peakRoi.toFixed(1)}% ROI @ $${nextPos.bestPrice.toLocaleString()}, Floor $${ratchetedFloorPx.toLocaleString()})`,
            liveMetrics.unrealizedPnl >= 0 ? "TAKE_PROFIT" : "STOP_LOSS",
            false
          );
        }
      }
    }
  }
  if (!nextPos && !closedThisTick && !isDuplicateTick && !isSyntheticTicker && context.blockNewEntries) {
    const alreadyLoggedPanic = (bot.logs[0]?.message || "").includes("[EMOTIONAL FILTER]");
    if (!alreadyLoggedPanic) {
      newLogs.push({
        id: createFutId("l_fut_emo"),
        timestamp: nowIso,
        level: "WARN",
        message: `\u{1F9E0} [EMOTIONAL FILTER] ${context.panicBlockReason || "Market Panic Guard blocked new Futures entry."}`
      });
    }
  } else if (!nextPos && !closedThisTick && !isDuplicateTick && !isSyntheticTicker) {
    const baseCooldownMs = Math.max(0, bot.config.signalCooldownMs ?? DEFAULT_SIGNAL_COOLDOWN_MS2);
    const latestLogMsg = bot.logs?.[0]?.message || "";
    const postLossCooldownActive = baseCooldownMs > 0 && (latestLogMsg.includes("LOSS") || bot.logs?.[0]?.level === "WARN" && latestLogMsg.includes("CLOSED"));
    const cooldownMs = postLossCooldownActive ? Math.max(baseCooldownMs, 24e4) : baseCooldownMs;
    const inCooldown = typeof nextLastExecTs === "number" && cooldownMs > 0 && nowMs - nextLastExecTs < cooldownMs;
    if (!inCooldown) {
      const configuredSide = bot.config.futuresSide;
      const chart = context.chartAnalysis && context.chartAnalysis.candleCount >= 20 ? context.chartAnalysis : null;
      let chosenSide = null;
      let signalReason = "";
      if (chart) {
        const ind = chart.indicators;
        const score = chart.overallScore;
        const emaBull = ind.ema9 > ind.ema21;
        const emaBear = ind.ema9 < ind.ema21;
        const macroNotBear = !ind.ema50 || ind.ema21 >= ind.ema50 * 0.996 && currentPrice >= ind.ema50 * 0.996;
        const macroNotBull = !ind.ema50 || ind.ema21 <= ind.ema50 * 1.004 && currentPrice <= ind.ema50 * 1.004;
        const bullPattern = chart.candlestickPatterns.find((p) => p.bias === "BULLISH" && p.strength >= 2);
        const bearPattern = chart.candlestickPatterns.find((p) => p.bias === "BEARISH" && p.strength >= 2);
        const strongPattern = chart.candlestickPatterns.find((p) => p.strength >= 3);
        const adxVal = typeof ind.adx14 === "number" ? ind.adx14 : 25;
        const isChoppySideways = adxVal < 18 && !strongPattern;
        const obImbalance = chart.technicalStructure?.orderbookImbalancePct;
        const obBlocksLong = typeof obImbalance === "number" && obImbalance < -35;
        const obBlocksShort = typeof obImbalance === "number" && obImbalance > 35;
        const atrPct = typeof ind.atrPct === "number" && ind.atrPct > 0 ? ind.atrPct : 0;
        const slPriceDistPct = slRoiPct / Math.max(1, leverage);
        const atrTooWideForSl = atrPct > 0 && slPriceDistPct < atrPct * 0.85;
        if (!isChoppySideways && !atrTooWideForSl) {
          const longSignal = (configuredSide === void 0 || configuredSide === "LONG") && !obBlocksLong && (macroNotBear && (emaBull && ind.macdHistogram > 0 && ind.rsi14 >= 38 && ind.rsi14 <= 59 && score >= 22 || score >= 24 && ind.rsi14 <= 59 && emaBull && ind.macdHistogram >= 0 || ind.macdCrossover === "BULLISH_CROSS" && emaBull && ind.rsi14 <= 57 && score >= 22) || ind.rsi14 <= 30 && Boolean(bullPattern) && ind.macdHistogram >= -1e-4 && score >= 16);
          const shortSignal = (configuredSide === void 0 || configuredSide === "SHORT") && !obBlocksShort && (macroNotBull && (emaBear && ind.macdHistogram < 0 && ind.rsi14 >= 41 && ind.rsi14 <= 62 && score <= -22 || emaBear && ind.macdCrossover === "BEARISH_CROSS" && ind.rsi14 >= 42 && score <= -22 || score <= -24 && ind.rsi14 >= 41 && emaBear && ind.macdHistogram <= 0) || ind.rsi14 >= 70 && Boolean(bearPattern) && ind.macdHistogram <= 1e-4 && score <= -16);
          if (configuredSide === "LONG" && longSignal) {
            chosenSide = "LONG";
            signalReason = `${chart.timeframe} High-Confluence LONG (RSI ${ind.rsi14.toFixed(1)}, ADX ${adxVal.toFixed(0)}, Score +${score})`;
          } else if (configuredSide === "SHORT" && shortSignal) {
            chosenSide = "SHORT";
            signalReason = `${chart.timeframe} High-Confluence SHORT (RSI ${ind.rsi14.toFixed(1)}, ADX ${adxVal.toFixed(0)}, Score ${score})`;
          } else if (!configuredSide) {
            if (longSignal && (!shortSignal || score >= 0)) {
              chosenSide = "LONG";
              signalReason = `Auto-Bias LONG (${chart.timeframe} RSI ${ind.rsi14.toFixed(1)}, ADX ${adxVal.toFixed(0)}, Score +${score})`;
            } else if (shortSignal) {
              chosenSide = "SHORT";
              signalReason = `Auto-Bias SHORT (${chart.timeframe} RSI ${ind.rsi14.toFixed(1)}, ADX ${adxVal.toFixed(0)}, Score ${score})`;
            }
          }
        } else if (atrTooWideForSl && !(bot.logs[0]?.message || "").includes("[ATR NOISE GUARD]")) {
          newLogs.push({
            id: createFutId("l_fut_atr"),
            timestamp: nowIso,
            level: "INFO",
            message: `\u{1F6E1}\uFE0F [ATR NOISE GUARD] Skipped ${bot.pair} entry: SL buffer (${slPriceDistPct.toFixed(2)}% at ${leverage}x) < 0.85x ATR (${atrPct.toFixed(2)}%). Lower leverage to 3x or widen SL to 4%+.`
          });
        }
      } else if (ticker.sparkline && ticker.sparkline.length >= 12) {
        const recent = ticker.sparkline.slice(-12);
        const avg = recent.reduce((s, p) => s + p, 0) / recent.length;
        const prev = recent[recent.length - 2] ?? currentPrice;
        const prev2 = recent[recent.length - 3] ?? prev;
        const rsi = calculateSimpleRsi2(recent);
        const impulsePct = avg > 0 ? (currentPrice - avg) / avg * 100 : 0;
        const bullSpark = (configuredSide === void 0 || configuredSide === "LONG") && impulsePct >= 0.65 && currentPrice > prev && prev > prev2 && rsi >= 46 && rsi <= 60 && (ticker.change24h || 0) >= 1.8;
        const bearSpark = (configuredSide === void 0 || configuredSide === "SHORT") && impulsePct <= -0.65 && currentPrice < prev && prev < prev2 && rsi >= 40 && rsi <= 54 && (ticker.change24h || 0) <= -1.8;
        if (bullSpark) {
          chosenSide = "LONG";
          signalReason = `Confirmed Impulse LONG (RSI ${rsi.toFixed(1)}, +${impulsePct.toFixed(2)}%)`;
        } else if (bearSpark) {
          chosenSide = "SHORT";
          signalReason = `Confirmed Impulse SHORT (RSI ${rsi.toFixed(1)}, ${impulsePct.toFixed(2)}%)`;
        }
      }
      if (chosenSide) {
        const marginAllocated = Math.min(
          workingMargin,
          Math.max(MIN_FUTURES_MARGIN_USDT, Number(safeConfig.investmentAmount) || 300)
        );
        if (workingMargin >= MIN_FUTURES_MARGIN_USDT && marginAllocated >= MIN_FUTURES_MARGIN_USDT) {
          const execEntry = chosenSide === "LONG" ? roundPx(currentPrice * (1 + FUTURES_SLIPPAGE_RATE), currentPrice) : roundPx(currentPrice * (1 - FUTURES_SLIPPAGE_RATE), currentPrice);
          const notional = mulDec(marginAllocated, leverage, 2);
          const amtDecimals = getAmountDecimals2(execEntry);
          const qty = Number((notional / Math.max(execEntry, 1e-8)).toFixed(amtDecimals));
          if (qty > FUTURES_EPSILON) {
            const actualNotional = roundDec(qty * execEntry, 2);
            const entryFee = roundDec(actualNotional * FUTURES_TAKER_FEE_RATE, 4);
            const targets = calculateFuturesTargetPrices({
              entryPrice: execEntry,
              leverage,
              side: chosenSide,
              takeProfitRoiPct: tpRoiPct,
              stopLossRoiPct: slRoiPct,
              tp1RoiPct: multiTpActive ? tp1RoiPct : void 0,
              tp2RoiPct: multiTpActive ? tp2RoiPct : void 0,
              tp3RoiPct: multiTpActive ? tp3RoiPct : void 0
            });
            workingMargin = Math.max(0, roundDec(workingMargin - marginAllocated, 2));
            const entryOrdId = createFutId(`ord_${bot.id}_fut_open`);
            nextPos = {
              id: createFutId(`fpos_${bot.id}`),
              botId: bot.id,
              symbol: bot.pair,
              side: chosenSide,
              leverage,
              marginType: "ISOLATED",
              marginUsed: roundDec(marginAllocated, 2),
              quantity: qty,
              entryPrice: execEntry,
              entryTotal: actualNotional,
              entryFee,
              liquidationPrice: targets.liquidationPrice,
              takeProfitPrice: targets.takeProfitPrice,
              stopLossPrice: targets.stopLossPrice,
              bestPrice: execEntry,
              openedAt: nowIso,
              initialQuantity: qty,
              initialMarginUsed: roundDec(marginAllocated, 2),
              tp1Price: targets.tp1Price,
              tp2Price: targets.tp2Price,
              tp3Price: targets.tp3Price,
              tp1Hit: false,
              tp2Hit: false
            };
            executedOrders.push({
              id: entryOrdId,
              botId: bot.id,
              symbol: bot.pair,
              side: chosenSide === "LONG" ? "BUY" : "SELL",
              type: "MARKET",
              price: execEntry,
              amount: qty,
              total: actualNotional,
              fee: entryFee,
              status: "FILLED",
              timestamp: nowIso,
              entryTimestamp: nowIso,
              isDemo: botMode !== "LIVE",
              mode: botMode,
              outcome: "OPEN",
              pnl: 0,
              requestedQuantity: qty,
              filledQuantity: qty,
              remainingQuantity: 0,
              requestedPrice: currentPrice,
              averageFillPrice: execEntry,
              executionVenue: defaultVenue,
              reason: `\u{1F525} [${modeTag} ${leverage}x ISOLATED ${chosenSide}] ${signalReason} \xB7 Margin $${marginAllocated.toFixed(0)} \xB7 Liq $${targets.liquidationPrice.toLocaleString()}`
            });
            const tpSummary = multiTpActive && targets.tp1Price && targets.tp2Price && targets.tp3Price ? `TP1 $${targets.tp1Price.toLocaleString()} \xB7 TP2 $${targets.tp2Price.toLocaleString()} \xB7 TP3 $${targets.tp3Price.toLocaleString()}` : `TP $${targets.takeProfitPrice.toLocaleString()}`;
            newLogs.push({
              id: createFutId("l_fut_open"),
              timestamp: nowIso,
              level: "INFO",
              message: `\u{1F525} [OPENED ${leverage}x ISOLATED ${chosenSide}] ${qty} ${bot.pair} @ $${execEntry.toLocaleString()} \xB7 Margin $${marginAllocated.toFixed(2)} \xB7 ${tpSummary} \xB7 SL $${targets.stopLossPrice.toLocaleString()} \xB7 Liq $${targets.liquidationPrice.toLocaleString()}`
            });
            nextLastExecTs = nowMs;
          }
        } else if (workingMargin < MIN_FUTURES_MARGIN_USDT) {
          newLogs.push({
            id: createFutId("l_fut_nomarg"),
            timestamp: nowIso,
            level: "WARN",
            message: `\u26A0\uFE0F [INSUFFICIENT FUTURES MARGIN] Need >= $${MIN_FUTURES_MARGIN_USDT} Virtual Futures USDT (Avail: $${workingMargin.toFixed(2)}).`
          });
        }
      }
    }
  }
  const nextTotalPnl = roundDec((bot.totalPnL || 0) + pnlDelta, 2);
  const capitalBasis = Math.max(MIN_FUTURES_MARGIN_USDT, Number(safeConfig.investmentAmount) || 300);
  const nextPnlPct = Number((nextTotalPnl / capitalBasis * 100).toFixed(2));
  const hasMeaningfulActivity = executedOrders.length > 0 || rejectedOrders.length > 0 || newLogs.length > 0 || nextStatus !== bot.status;
  const updatedBot = {
    ...bot,
    status: nextStatus,
    pausedBy: nextPausedBy,
    pauseReason: nextPauseReason,
    pausedMode: nextPausedMode,
    startedAt: bot.startedAt ?? (bot.status === "RUNNING" ? bot.createdTime : void 0),
    lastActivityAt: hasMeaningfulActivity ? nowIso : bot.lastActivityAt ?? bot.createdTime,
    config: safeConfig,
    futuresPosition: nextPos,
    openPosition: null,
    activeOrdersCount: nextPos ? 1 : 0,
    totalPnL: nextTotalPnl,
    pnlPercent: nextPnlPct,
    winCount: (bot.winCount || 0) + winDelta,
    lossCount: (bot.lossCount || 0) + lossDelta,
    tradesExecuted: (bot.tradesExecuted || 0) + executedOrders.length,
    lastEntryPrice: nextPos ? nextPos.entryPrice : void 0,
    highWatermarkPrice: nextPos ? nextPos.bestPrice : void 0,
    activeTrailingStopPrice: nextPos ? nextTrailFloorPx : void 0,
    lastExecutionTimestamp: nextLastExecTs,
    lastProcessedTickSignature: tickSig,
    bearishConfirmationCount: nextReversalConfCount,
    dailyLosses: nextDailyLosses,
    lastLossDate: todayUtc,
    logs: [...newLogs, ...bot.logs || []].slice(0, 50)
  };
  return {
    updatedBot,
    executedOrders,
    rejectedOrders,
    updatedFuturesMargin: workingMargin,
    pnlChange: pnlDelta,
    occurredLoss
  };
}

// src/services/emotionalFilterService.ts
var DEFAULT_EMOTIONAL_FILTER_CONFIG = {
  enabled: true,
  sensitivity: "BALANCED",
  blockNewEntriesInPanic: true,
  autoTightenStopLossInPanic: true,
  pauseFuturesInExtremePanic: false,
  telegramPanicAlertEnabled: true
};
function clamp2(val, min, max) {
  return Math.min(max, Math.max(min, val));
}
function round1(val) {
  return Math.round((val + Number.EPSILON) * 10) / 10;
}
function normalizeEmotionalFilterConfig(raw) {
  const sensitivity = raw?.sensitivity === "STRICT" || raw?.sensitivity === "CONSERVATIVE" || raw?.sensitivity === "BALANCED" ? raw.sensitivity : DEFAULT_EMOTIONAL_FILTER_CONFIG.sensitivity;
  return {
    enabled: raw?.enabled ?? DEFAULT_EMOTIONAL_FILTER_CONFIG.enabled,
    sensitivity,
    blockNewEntriesInPanic: raw?.blockNewEntriesInPanic ?? DEFAULT_EMOTIONAL_FILTER_CONFIG.blockNewEntriesInPanic,
    autoTightenStopLossInPanic: raw?.autoTightenStopLossInPanic ?? DEFAULT_EMOTIONAL_FILTER_CONFIG.autoTightenStopLossInPanic,
    pauseFuturesInExtremePanic: raw?.pauseFuturesInExtremePanic ?? DEFAULT_EMOTIONAL_FILTER_CONFIG.pauseFuturesInExtremePanic,
    telegramPanicAlertEnabled: raw?.telegramPanicAlertEnabled ?? DEFAULT_EMOTIONAL_FILTER_CONFIG.telegramPanicAlertEnabled,
    manualPanicOverrideUntil: typeof raw?.manualPanicOverrideUntil === "number" ? raw.manualPanicOverrideUntil : void 0
  };
}
function getThresholds(sensitivity) {
  if (sensitivity === "STRICT") {
    return { caution: 30, panic: 50, extreme: 70 };
  }
  if (sensitivity === "CONSERVATIVE") {
    return { caution: 48, panic: 70, extreme: 85 };
  }
  return { caution: 38, panic: 60, extreme: 78 };
}
function assessMarketPanicState(input) {
  const config = normalizeEmotionalFilterConfig(input.config);
  const lang = input.language ?? "en";
  const nowMs = input.nowMs ?? Date.now();
  const liveTickers = (input.tickers || []).filter(
    (t) => t && Number.isFinite(t.price) && t.price > 0 && t.isSynthetic !== true && t.source !== "SYNTHETIC" && t.source !== "FALLBACK"
  );
  const tickersUsed = liveTickers.length > 0 ? liveTickers : (input.tickers || []).filter((t) => t && Number.isFinite(t.price) && t.price > 0);
  const btcTicker = tickersUsed.find((t) => t.symbol === "BTC/USDT") || tickersUsed.find((t) => (t.baseAsset || "").toUpperCase() === "BTC");
  const btcChange24h = btcTicker && Number.isFinite(btcTicker.change24h) ? btcTicker.change24h : null;
  let btcSparkDropPct = 0;
  if (btcTicker && Array.isArray(btcTicker.sparkline) && btcTicker.sparkline.length >= 4) {
    const recentSlice = btcTicker.sparkline.slice(-8);
    const recentPeak = Math.max(...recentSlice);
    if (recentPeak > 0 && btcTicker.price < recentPeak) {
      btcSparkDropPct = (recentPeak - btcTicker.price) / recentPeak * 100;
    }
  }
  let btcPoints = 0;
  if (btcChange24h !== null && btcChange24h < 0) {
    btcPoints = clamp2(Math.abs(btcChange24h) / 8 * 24, 0, 24);
  }
  btcPoints = clamp2(btcPoints + clamp2(btcSparkDropPct * 2.5, 0, 6), 0, 30);
  let redCount = 0;
  let sharpDumpCount = 0;
  let volSum = 0;
  let volCount = 0;
  for (const tk of tickersUsed) {
    if (Number.isFinite(tk.change24h)) {
      if (tk.change24h < 0) redCount += 1;
      if (tk.change24h <= -4) sharpDumpCount += 1;
    }
    if (Number.isFinite(tk.high24h) && Number.isFinite(tk.low24h) && tk.high24h > tk.low24h && tk.price > 0) {
      volSum += (tk.high24h - tk.low24h) / tk.price * 100;
      volCount += 1;
    }
  }
  const totalTk = Math.max(1, tickersUsed.length);
  const redBreadthPct = tickersUsed.length > 0 ? round1(redCount / totalTk * 100) : 0;
  const sharpDumpPct = tickersUsed.length > 0 ? sharpDumpCount / totalTk * 100 : 0;
  const breadthPoints = clamp2(
    (redBreadthPct >= 50 ? (redBreadthPct - 40) / 60 * 15 : redBreadthPct / 50 * 4) + sharpDumpPct / 50 * 10,
    0,
    25
  );
  const avgVolatilityPct = volCount > 0 ? round1(volSum / volCount) : 0;
  const volatilityPoints = clamp2(
    avgVolatilityPct > 3 ? (avgVolatilityPct - 3) / 11 * 20 : 0,
    0,
    20
  );
  const newsList = (input.news || []).slice(0, 24);
  let bearishWeight = 0;
  let totalNewsWeight = 0;
  let rawBearishCount = 0;
  for (const item of newsList) {
    const w = item.impact === "HIGH" ? 2 : item.impact === "MEDIUM" ? 1.3 : 1;
    totalNewsWeight += w;
    if (item.sentiment === "BEARISH") {
      bearishWeight += w;
      rawBearishCount += 1;
    }
  }
  const bearishNewsPct = newsList.length > 0 ? round1(rawBearishCount / newsList.length * 100) : 0;
  const weightedBearishRatio = totalNewsWeight > 0 ? bearishWeight / totalNewsWeight : 0;
  const newsPoints = clamp2(weightedBearishRatio * 15, 0, 15);
  const dayLosses = Math.max(0, Number(input.currentDayLosses ?? 0));
  const maxLosses = Math.max(1, Number(input.maxLossesPerDay ?? 3));
  const lossRatio = clamp2(dayLosses / maxLosses, 0, 1);
  const lossPoints = clamp2(lossRatio * 10, 0, 10);
  const panicScore = Math.round(
    clamp2(btcPoints + breadthPoints + volatilityPoints + newsPoints + lossPoints, 0, 100)
  );
  const thresholds = getThresholds(config.sensitivity);
  const level = panicScore >= thresholds.extreme ? "EXTREME_PANIC" : panicScore >= thresholds.panic ? "PANIC" : panicScore >= thresholds.caution ? "CAUTION" : "CALM";
  const isManualOverrideActive = typeof config.manualPanicOverrideUntil === "number" && config.manualPanicOverrideUntil > nowMs;
  const isPanicOrExtreme = level === "PANIC" || level === "EXTREME_PANIC";
  const isProtectionActive = config.enabled && isPanicOrExtreme && !isManualOverrideActive;
  const shouldBlockNewEntries = isProtectionActive && config.blockNewEntriesInPanic;
  const shouldTightenStopLoss = isProtectionActive && config.autoTightenStopLossInPanic;
  const shouldPauseFutures = config.enabled && !isManualOverrideActive && level === "EXTREME_PANIC" && config.pauseFuturesInExtremePanic;
  const recommendedSpotMaxSlPct = shouldTightenStopLoss ? level === "EXTREME_PANIC" ? 1 : 1.5 : null;
  const recommendedFuturesMaxSlRoiPct = shouldTightenStopLoss ? level === "EXTREME_PANIC" ? 5 : 8 : null;
  const drivers = [
    {
      id: "BTC_DRAWDOWN",
      label: lang === "ta" ? "BTC 24\u0BAE\u0BA3\u0BBF \u0BA8\u0BC7\u0BB0 \u0BA8\u0B95\u0BB0\u0BCD\u0BB5\u0BC1" : lang === "si" ? "BTC \u0DB4\u0DD0\u0DBA 24 \u0DC0\u0DD9\u0DB1\u0DC3" : "BTC 24h Drawdown",
      valueLabel: btcChange24h !== null ? `${btcChange24h >= 0 ? "+" : ""}${btcChange24h.toFixed(2)}%` : "N/A",
      points: round1(btcPoints),
      maxPoints: 30,
      severity: btcPoints >= 20 ? "CRITICAL" : btcPoints >= 10 ? "ELEVATED" : "NORMAL"
    },
    {
      id: "MARKET_RED_BREADTH",
      label: lang === "ta" ? "\u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0B9A\u0BB0\u0BBF\u0BB5\u0BC1 \u0BAA\u0BB0\u0BB5\u0BB2\u0BCD (Red Coins)" : lang === "si" ? "\u0DC0\u0DD9\u0DC5\u0DB3\u0DB4\u0DDC\u0DC5 \u0DB4\u0DC4\u0DC5 \u0DBA\u0DD1\u0DB8\u0DDA \u0DB4\u0DCA\u200D\u0DBB\u0DAD\u0DD2\u0DC1\u0DAD\u0DBA" : "Market Sell-Off Breadth",
      valueLabel: `${redBreadthPct.toFixed(0)}% red \xB7 ${sharpDumpCount} \u22654% drops`,
      points: round1(breadthPoints),
      maxPoints: 25,
      severity: breadthPoints >= 17 ? "CRITICAL" : breadthPoints >= 9 ? "ELEVATED" : "NORMAL"
    },
    {
      id: "VOLATILITY_SPIKE",
      label: lang === "ta" ? "\u0B9A\u0BB0\u0BBE\u0B9A\u0BB0\u0BBF \u0BB5\u0BBF\u0BB2\u0BC8 \u0B8F\u0BB1\u0BCD\u0BB1-\u0B87\u0BB1\u0B95\u0BCD\u0B95\u0BAE\u0BCD (Volatility)" : lang === "si" ? "\u0DC3\u0DCF\u0DB8\u0DCF\u0DB1\u0DCA\u200D\u0DBA \u0DB8\u0DD2\u0DBD \u0D85\u0DC3\u0DCA\u0DAE\u0DCF\u0DC0\u0DBB\u0DAD\u0DCA\u0DC0\u0DBA" : "Intraday Volatility Spread",
      valueLabel: `${avgVolatilityPct.toFixed(1)}% avg range`,
      points: round1(volatilityPoints),
      maxPoints: 20,
      severity: volatilityPoints >= 13 ? "CRITICAL" : volatilityPoints >= 7 ? "ELEVATED" : "NORMAL"
    },
    {
      id: "NEWS_BEARISH_SENTIMENT",
      label: lang === "ta" ? "\u0B9A\u0BC6\u0BAF\u0BCD\u0BA4\u0BBF & Bearish \u0B89\u0BA3\u0BB0\u0BCD\u0BB5\u0BC1" : lang === "si" ? "\u0DB4\u0DD4\u0DC0\u0DAD\u0DCA \u0D85\u0DC0\u0DAF\u0DCF\u0DB1\u0DB8\u0DCA \u0DB8\u0DB1\u0DDD\u0DB7\u0DCF\u0DC0\u0DBA" : "Bearish News Sentiment",
      valueLabel: `${bearishNewsPct.toFixed(0)}% bearish`,
      points: round1(newsPoints),
      maxPoints: 15,
      severity: newsPoints >= 10 ? "CRITICAL" : newsPoints >= 5 ? "ELEVATED" : "NORMAL"
    },
    {
      id: "DAILY_LOSS_STRESS",
      label: lang === "ta" ? "\u0B87\u0BA9\u0BCD\u0BB1\u0BC8\u0BAF \u0BA8\u0BB7\u0BCD\u0B9F \u0B85\u0BB4\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BCD" : lang === "si" ? "\u0D85\u0DAF \u0DAF\u0DD2\u0DB1 \u0DB4\u0DCF\u0DA9\u0DD4 \u0DB4\u0DD3\u0DA9\u0DB1\u0DBA" : "Daily Loss Stress",
      valueLabel: `${dayLosses}/${maxLosses} losses`,
      points: round1(lossPoints),
      maxPoints: 10,
      severity: lossPoints >= 7 ? "CRITICAL" : lossPoints >= 4 ? "ELEVATED" : "NORMAL"
    }
  ];
  let headline = "";
  let actionSummary = "";
  if (!config.enabled) {
    headline = lang === "ta" ? `AI \u0B8E\u0BAE\u0BCB\u0BB7\u0BA9\u0BB2\u0BCD \u0BAA\u0BBF\u0BB2\u0BCD\u0B9F\u0BB0\u0BCD \u0BA8\u0BBF\u0BB1\u0BC1\u0BA4\u0BCD\u0BA4\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BC1\u0BB3\u0BCD\u0BB3\u0BA4\u0BC1 (Panic Index: ${panicScore}/100 \xB7 ${level}).` : lang === "si" ? `AI \u0DC4\u0DD0\u0D9F\u0DD3\u0DB8\u0DCA \u0DB4\u0DD9\u0DBB\u0DC4\u0DB1 \u0D85\u0D9A\u0DCA\u200D\u0DBB\u0DD3\u0DBA\u0DBA\u0DD2 (Panic Index: ${panicScore}/100 \xB7 ${level}).` : `AI Emotional Filter is disabled (live Panic Index: ${panicScore}/100 \xB7 ${level}).`;
    actionSummary = lang === "ta" ? "\u0B95\u0BC2\u0B9F\u0BC1\u0BA4\u0BB2\u0BCD \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1 \u0BAA\u0BC6\u0BB1 \u0B95\u0BC0\u0BB4\u0BC7 \u0B89\u0BB3\u0BCD\u0BB3 Toggle-\u0B90 \u0B86\u0BA9\u0BCD \u0B9A\u0BC6\u0BAF\u0BCD\u0BAF\u0BB5\u0BC1\u0BAE\u0BCD." : lang === "si" ? "\u0D85\u0DB8\u0DAD\u0DBB \u0D86\u0DBB\u0D9A\u0DCA\u0DC2\u0DCF\u0DC0 \u0DC3\u0DB3\u0DC4\u0DCF \u0DB4\u0DC4\u0DAD\u0DD2\u0DB1\u0DCA \u0DC3\u0D9A\u0DCA\u200D\u0DBB\u0DD3\u0DBA \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1." : "Enable the filter to automatically block risky dip-buying during market sell-offs.";
  } else if (isManualOverrideActive) {
    headline = lang === "ta" ? `\u0BA4\u0BB1\u0BCD\u0B95\u0BBE\u0BB2\u0BBF\u0B95 Override \u0B9A\u0BC6\u0BAF\u0BB2\u0BBF\u0BB2\u0BCD \u0B89\u0BB3\u0BCD\u0BB3\u0BA4\u0BC1 (Panic Index: ${panicScore}/100).` : lang === "si" ? `\u0DAD\u0DCF\u0DC0\u0D9A\u0DCF\u0DBD\u0DD2\u0D9A Override \u0DC3\u0D9A\u0DCA\u200D\u0DBB\u0DD3\u0DBA\u0DBA\u0DD2 (Panic Index: ${panicScore}/100).` : `Manual cooldown override active (live Panic Index: ${panicScore}/100 \xB7 ${level}).`;
    actionSummary = lang === "ta" ? "Override \u0BA8\u0BC7\u0BB0\u0BAE\u0BCD \u0BAE\u0BC1\u0B9F\u0BBF\u0BA8\u0BCD\u0BA4\u0BA4\u0BC1\u0BAE\u0BCD \u0BA4\u0BBE\u0BA9\u0BBF\u0BAF\u0B99\u0BCD\u0B95\u0BBF \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1 \u0BAE\u0BC0\u0BA3\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD \u0B9A\u0BC6\u0BAF\u0BB2\u0BCD\u0BAA\u0B9F\u0BC1\u0BAE\u0BCD." : lang === "si" ? "Override \u0D9A\u0DCF\u0DBD\u0DBA \u0D85\u0DC0\u0DC3\u0DB1\u0DCA \u0DC0\u0DD6 \u0DB4\u0DC3\u0DD4 \u0DC3\u0DCA\u0DC0\u0DBA\u0D82\u0D9A\u0DCA\u200D\u0DBB\u0DD3\u0DBA \u0D86\u0DBB\u0D9A\u0DCA\u0DC2\u0DCF\u0DC0 \u0DB1\u0DD0\u0DC0\u0DAD \u0D9A\u0DCA\u200D\u0DBB\u0DD2\u0DBA\u0DCF\u0DAD\u0DCA\u0DB8\u0D9A \u0DC0\u0DDA." : "Bots continue normally until the temporary manual override expires.";
  } else if (level === "EXTREME_PANIC") {
    headline = lang === "ta" ? `\u0B85\u0BA4\u0BBF\u0BA4\u0BC0\u0BB5\u0BBF\u0BB0 \u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0BAA\u0BC0\u0BA4\u0BBF (EXTREME PANIC \xB7 ${panicScore}/100): \u0B95\u0B9F\u0BC1\u0BAE\u0BC8\u0BAF\u0BBE\u0BA9 \u0BB5\u0BBF\u0BB1\u0BCD\u0BAA\u0BA9\u0BC8 \u0B85\u0BB4\u0BC1\u0BA4\u0BCD\u0BA4\u0BA4\u0BCD\u0BA4\u0BBE\u0BB2\u0BCD AI \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1 \u0B87\u0BAF\u0B99\u0BCD\u0B95\u0BC1\u0B95\u0BBF\u0BB1\u0BA4\u0BC1!` : lang === "si" ? `\u0D85\u0DB0\u0DD2\u0D9A \u0DC0\u0DD9\u0DC5\u0DB3\u0DB4\u0DDC\u0DC5 \u0DB7\u0DD3\u0DAD\u0DD2\u0DBA (EXTREME PANIC \xB7 ${panicScore}/100): AI \u0D86\u0DBB\u0D9A\u0DCA\u0DC2\u0DAB \u0DB4\u0DCA\u200D\u0DBB\u0D9A\u0DCF\u0DBB\u0DBA \u0DC3\u0D9A\u0DCA\u200D\u0DBB\u0DD3\u0DBA\u0DBA\u0DD2!` : `EXTREME PANIC (${panicScore}/100): Heavy broad sell-off detected \u2014 AI Capital Defense Mode active.`;
    actionSummary = lang === "ta" ? "\u0BAA\u0BC1\u0BA4\u0BBF\u0BAF Buy/Long Entry-\u0B95\u0BB3\u0BCD \u0BA4\u0B9F\u0BC1\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BC1 Stop-Loss \u0BB5\u0BB0\u0BAE\u0BCD\u0BAA\u0BC1\u0B95\u0BB3\u0BCD \u0B87\u0BB1\u0BC1\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BC1\u0BB3\u0BCD\u0BB3\u0BA9." : lang === "si" ? "\u0DB1\u0DC0 Buy/Long \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0DB1\u0DC0\u0DAD\u0DCA\u0DC0\u0DCF Stop-Loss \u0DC3\u0DD3\u0DB8\u0DCF \u0DAF\u0DD0\u0DA9\u0DD2 \u0D9A\u0DBB \u0D87\u0DAD." : "New BUY / Long entries are blocked and Stop-Loss guards are tightened to protect capital.";
  } else if (level === "PANIC") {
    headline = lang === "ta" ? `\u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0BAA\u0BC0\u0BA4\u0BBF \u0BA8\u0BBF\u0BB2\u0BC8 (PANIC \xB7 ${panicScore}/100): Falling-knife \u0BA8\u0BB7\u0BCD\u0B9F\u0B99\u0BCD\u0B95\u0BB3\u0BC8\u0BA4\u0BCD \u0BA4\u0B9F\u0BC1\u0B95\u0BCD\u0B95 AI \u0BAA\u0BBF\u0BB2\u0BCD\u0B9F\u0BB0\u0BCD \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0B95\u0BCD\u0B95\u0BBF\u0BB1\u0BA4\u0BC1.` : lang === "si" ? `\u0DC0\u0DD9\u0DC5\u0DB3\u0DB4\u0DDC\u0DC5 \u0DB7\u0DD3\u0DAD\u0DD2\u0DBA (PANIC \xB7 ${panicScore}/100): \u0D85\u0DB0\u0DD2\u0D9A \u0DB4\u0DCF\u0DA9\u0DD4 \u0DC0\u0DD0\u0DC5\u0DD0\u0D9A\u0DCA\u0DC0\u0DD3\u0DB8\u0DA7 AI \u0DB4\u0DD9\u0DBB\u0DC4\u0DB1 \u0DC3\u0D9A\u0DCA\u200D\u0DBB\u0DD3\u0DBA\u0DBA\u0DD2.` : `PANIC MODE (${panicScore}/100): Elevated downside pressure \u2014 AI Emotional Filter is shielding entries.`;
    actionSummary = lang === "ta" ? "\u0BAA\u0BC1\u0BA4\u0BBF\u0BAF Entry \u0BA4\u0B9F\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 & Tight Stop-Loss \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1 \u0B9A\u0BC6\u0BAF\u0BB2\u0BBF\u0BB2\u0BCD; \u0BA4\u0BBF\u0BB1\u0BA8\u0BCD\u0BA4 \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95\u0B99\u0BCD\u0B95\u0BB3\u0BBF\u0BA9\u0BCD Take-Profit/Stop-Loss \u0BA4\u0BCA\u0B9F\u0BB0\u0BC1\u0BAE\u0BCD." : lang === "si" ? "\u0DB1\u0DC0 \u0D87\u0DAD\u0DD4\u0DC5\u0DAD\u0DCA\u0DC0\u0DD3\u0DB8\u0DCA \u0D85\u0DC0\u0DC4\u0DD2\u0DBB \u0D9A\u0DBB \u0D87\u0DAD\u0DD2 \u0D85\u0DAD\u0DBB \u0DC0\u0DD2\u0DC0\u0DD8\u0DAD \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0D86\u0DBB\u0D9A\u0DCA\u0DC2\u0DD2\u0DAD\u0DC0 \u0D9A\u0DC5\u0DB8\u0DB1\u0DCF\u0D9A\u0DBB\u0DAB\u0DBA \u0DC0\u0DDA." : "Blocking fresh dip buys while tightening Stop-Loss caps on open positions until panic cools.";
  } else if (level === "CAUTION") {
    headline = lang === "ta" ? `\u0B8E\u0B9A\u0BCD\u0B9A\u0BB0\u0BBF\u0B95\u0BCD\u0B95\u0BC8 \u0BA8\u0BBF\u0BB2\u0BC8 (CAUTION \xB7 ${panicScore}/100): \u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0B8F\u0BB1\u0BCD\u0BB1-\u0B87\u0BB1\u0B95\u0BCD\u0B95\u0BAE\u0BCD \u0B9A\u0BB1\u0BCD\u0BB1\u0BC1 \u0B85\u0BA4\u0BBF\u0B95\u0BAE\u0BBE\u0B95 \u0B89\u0BB3\u0BCD\u0BB3\u0BA4\u0BC1.` : lang === "si" ? `\u0D85\u0DC0\u0DB0\u0DCF\u0DB1\u0DBA\u0DD9\u0DB1\u0DCA \u0DC3\u0DD2\u0DA7\u0DD2\u0DB1\u0DCA\u0DB1 (CAUTION \xB7 ${panicScore}/100): \u0DC0\u0DD9\u0DC5\u0DB3\u0DB4\u0DDC\u0DC5 \u0D85\u0DC3\u0DCA\u0DAE\u0DCF\u0DC0\u0DBB\u0DAD\u0DCA\u0DC0\u0DBA \u0DAD\u0DBB\u0DB8\u0D9A\u0DCA \u0D89\u0DC4\u0DC5\u0DBA\u0DD2.` : `CAUTION (${panicScore}/100): Moderate volatility and negative breadth detected \u2014 monitoring closely.`;
    actionSummary = lang === "ta" ? "\u0B87\u0BA9\u0BCD\u0BA9\u0BC1\u0BAE\u0BCD Panic \u0BB5\u0BB0\u0BAE\u0BCD\u0BAA\u0BC8 (${thresholds.panic}) \u0B8E\u0B9F\u0BCD\u0B9F\u0BB5\u0BBF\u0BB2\u0BCD\u0BB2\u0BC8; \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD \u0B87\u0BAF\u0BB2\u0BCD\u0BAA\u0BBE\u0B95 \u0B86\u0BA9\u0BBE\u0BB2\u0BCD \u0B95\u0BA3\u0BCD\u0B95\u0BBE\u0BA3\u0BBF\u0BAA\u0BCD\u0BAA\u0BC1\u0B9F\u0BA9\u0BCD \u0B9A\u0BC6\u0BAF\u0BB2\u0BCD\u0BAA\u0B9F\u0BC1\u0BAE\u0BCD." : lang === "si" ? "\u0DAD\u0DC0\u0DB8 Panic \u0DC3\u0DD3\u0DB8\u0DCF\u0DC0\u0DA7 \u0DC5\u0D9F\u0DCF \u0DC0\u0DD3 \u0DB1\u0DDC\u0DB8\u0DD0\u0DAD; \u0DB6\u0DDC\u0DA7\u0DCA \u0DC3\u0DCF\u0DB8\u0DCF\u0DB1\u0DCA\u200D\u0DBA\u0DBA\u0DD9\u0DB1\u0DCA \u0D9A\u0DCA\u200D\u0DBB\u0DD2\u0DBA\u0DCF\u0DAD\u0DCA\u0DB8\u0D9A \u0DC0\u0DDA." : `Below Panic trigger (${thresholds.panic}/100); bots remain active with real-time volatility tracking.`;
  } else {
    headline = lang === "ta" ? `\u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0B87\u0BAF\u0BB2\u0BCD\u0BAA\u0BBE\u0B95 \u0B89\u0BB3\u0BCD\u0BB3\u0BA4\u0BC1 (CALM \xB7 ${panicScore}/100): \u0B8E\u0BAE\u0BCB\u0BB7\u0BA9\u0BB2\u0BCD \u0BAA\u0BC0\u0BA4\u0BBF \u0B85\u0BB1\u0BBF\u0B95\u0BC1\u0BB1\u0BBF\u0B95\u0BB3\u0BCD \u0B87\u0BB2\u0BCD\u0BB2\u0BC8.` : lang === "si" ? `\u0DC0\u0DD9\u0DC5\u0DB3\u0DB4\u0DDC\u0DC5 \u0DC3\u0DB1\u0DCA\u0DC3\u0DD4\u0DB1\u0DCA\u0DBA (CALM \xB7 ${panicScore}/100): \u0DB7\u0DD3\u0DAD\u0DD2\u0D9A\u0DCF \u0DC3\u0DBD\u0D9A\u0DD4\u0DAB\u0DD4 \u0DB1\u0DDC\u0DB8\u0DD0\u0DAD.` : `CALM MARKET (${panicScore}/100): Healthy breadth and controlled volatility \u2014 normal execution active.`;
    actionSummary = lang === "ta" ? "\u0B85\u0BA9\u0BC8\u0BA4\u0BCD\u0BA4\u0BC1 Spot \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD Futures \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD \u0BB5\u0BB4\u0B95\u0BCD\u0B95\u0BAE\u0BBE\u0BA9 \u0BB5\u0BBF\u0BA4\u0BBF\u0B95\u0BB3\u0BBF\u0BA9\u0BCD\u0BAA\u0B9F\u0BBF \u0B9A\u0BC6\u0BAF\u0BB2\u0BCD\u0BAA\u0B9F\u0BC1\u0BAE\u0BCD." : lang === "si" ? "\u0DC3\u0DD2\u0DBA\u0DBD\u0DD4\u0DB8 Spot \u0DC3\u0DC4 Futures \u0DB6\u0DDC\u0DA7\u0DCA \u0DC3\u0DCF\u0DB8\u0DCF\u0DB1\u0DCA\u200D\u0DBA \u0DB1\u0DD3\u0DAD\u0DD2 \u0D85\u0DB1\u0DD4\u0DC0 \u0D9A\u0DCA\u200D\u0DBB\u0DD2\u0DBA\u0DCF\u0DAD\u0DCA\u0DB8\u0D9A \u0DC0\u0DDA." : "All strategies operate normally with full AI panic guard armed in standby.";
  }
  return {
    panicScore,
    level,
    sensitivity: config.sensitivity,
    isProtectionActive,
    isManualOverrideActive,
    shouldBlockNewEntries,
    shouldTightenStopLoss,
    shouldPauseFutures,
    recommendedSpotMaxSlPct,
    recommendedFuturesMaxSlRoiPct,
    btcChange24h,
    redBreadthPct,
    sharpDumpCount,
    avgVolatilityPct,
    bearishNewsPct,
    drivers,
    headline,
    actionSummary,
    evaluatedAtMs: nowMs
  };
}
function buildPanicGuardedBotForTick(bot, assessment) {
  if (!assessment.shouldTightenStopLoss) {
    return { tickBot: bot, originalStopLoss: bot.config.stopLossPercent };
  }
  const originalStopLoss = bot.config.stopLossPercent;
  if (bot.strategy === "FUTURES_GRID" && assessment.recommendedFuturesMaxSlRoiPct !== null) {
    const cap = assessment.recommendedFuturesMaxSlRoiPct;
    const cur = bot.config.stopLossPercent;
    const tightened = cur && cur > 0 ? Math.min(cur, cap) : cap;
    if (tightened !== cur) {
      return {
        tickBot: {
          ...bot,
          config: {
            ...bot.config,
            stopLossPercent: tightened
          }
        },
        originalStopLoss
      };
    }
    return { tickBot: bot, originalStopLoss };
  }
  if (bot.strategy !== "FUTURES_GRID" && assessment.recommendedSpotMaxSlPct !== null && typeof originalStopLoss === "number" && originalStopLoss > assessment.recommendedSpotMaxSlPct) {
    return {
      tickBot: {
        ...bot,
        config: {
          ...bot.config,
          stopLossPercent: assessment.recommendedSpotMaxSlPct
        }
      },
      originalStopLoss
    };
  }
  return { tickBot: bot, originalStopLoss };
}

// src/services/exchangeExecutionService.ts
function hasRealExchangeCredentials(keyConfig) {
  if (!keyConfig || !keyConfig.isConnected) return false;
  const k = (keyConfig.apiKey || "").trim();
  const s = (keyConfig.apiSecret || "").trim();
  if (k.length < 16 || s.length < 16) return false;
  if (k.includes("...") || s.includes("\u2022\u2022")) return false;
  return true;
}

// src/services/telegramService.ts
var DEFAULT_PRICE_MOVE_COOLDOWN_MS = 15 * 60 * 1e3;
function escapeTelegramHtml(raw) {
  return String(raw ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
var STRATEGY_DISPLAY_NAMES = {
  REAL_SMART_CONFLUENCE: "Smart Confluence",
  GRID: "Spot Grid",
  DCA: "DCA Averaging",
  RSI_MOMENTUM: "RSI Momentum",
  MACD_CROSS: "MACD Cross",
  AI_ADAPTIVE: "AI Adaptive",
  FUTURES_GRID: "Futures Grid",
  SCALP: "Scalp",
  TRADINGVIEW_WEBHOOK: "TradingView Webhook"
};
function formatAlertPrice(price) {
  if (!Number.isFinite(price)) return "$0.00";
  const abs = Math.abs(price);
  if (abs === 0) return "$0.00";
  if (abs >= 1e3) {
    return `$${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (abs >= 1) {
    return `$${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  }
  return `$${price.toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 6 })}`;
}
function formatAlertQty(qty) {
  if (!Number.isFinite(qty)) return "0";
  if (Math.abs(qty) >= 100) {
    return Number(qty.toFixed(2)).toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  if (Math.abs(qty) >= 1) {
    return Number(qty.toFixed(4)).toLocaleString("en-US", { maximumFractionDigits: 4 });
  }
  return Number(qty.toFixed(6)).toString();
}
function formatModeLabel(mode, isFutures) {
  const modeWord = mode === "PAPER" ? "Paper" : mode === "DEMO" ? "Demo" : "Live";
  return `${modeWord} ${isFutures ? "Futures" : "Spot"}`;
}
function parseOrderReasonDetails(rawReason) {
  let text = (rawReason || "").trim();
  if (!text) return { cleanReason: "" };
  let direction;
  let leverage;
  let marginText;
  let liqText;
  let roiText;
  const prefixMatch = text.match(/^(?:[🔥⚡✅🛑💥⚪🧠]\s*)?\[([^\]]+)\]\s*/u);
  if (prefixMatch) {
    const tag = prefixMatch[1].toUpperCase();
    const levMatch = tag.match(/\b(\d+X)\b/i);
    if (levMatch) leverage = levMatch[1].toLowerCase();
    if (tag.includes("LONG")) direction = "LONG";
    else if (tag.includes("SHORT")) direction = "SHORT";
    if (tag.includes("FUTURES") || tag.includes("RISK PROTECTION") || tag.includes("PAPER") || tag.includes("DEMO") || tag.includes("LIVE")) {
      text = text.slice(prefixMatch[0].length).trim();
    }
  }
  const marginMatch = text.match(/\s*·\s*Margin\s+(\$[\d,.]+)/i);
  if (marginMatch) {
    marginText = marginMatch[1];
    text = text.replace(marginMatch[0], "");
  }
  const liqMatch = text.match(/\s*·\s*Liq\s+(\$[\d,.]+)/i);
  if (liqMatch) {
    liqText = liqMatch[1];
    text = text.replace(liqMatch[0], "");
  }
  const roiMatch = text.match(/\s*·\s*ROI\s+([+-]?\d+(?:\.\d+)?%)\s*\([^)]*\)/i);
  if (roiMatch) {
    roiText = roiMatch[1];
    text = text.replace(roiMatch[0], "");
  }
  text = text.replace(/\s*\([+-]?\$[\d,.]+\s+USDT\s+net\s+of\s+fees\)/i, "").trim();
  return {
    cleanReason: text.replace(/\s{2,}/g, " ").trim(),
    direction,
    leverage,
    marginText,
    liqText,
    roiText
  };
}
function formatTradeTelegramMessage(params) {
  const { order, bot, mode, language = "en" } = params;
  const isTa = language === "ta";
  const upperReason = (order.reason || "").toUpperCase();
  const isLiq = upperReason.includes("LIQUIDATION");
  const isStopOrLiq = order.type === "STOP_LOSS" || isLiq || upperReason.includes("RISK PROTECTION");
  const isFutures = bot?.strategy === "FUTURES_GRID" || order.executionVenue === "PAPER_FUTURES_ISOLATED";
  const parsed = parseOrderReasonDetails(order.reason);
  const direction = parsed.direction || bot?.futuresPosition?.side || (order.side === "BUY" ? "LONG" : "SHORT");
  const leverageLabel = parsed.leverage || (bot?.futuresPosition?.leverage ? `${bot.futuresPosition.leverage}x` : bot?.config?.leverage ? `${bot.config.leverage}x` : "");
  const isEntry = !isStopOrLiq && (order.outcome === "OPEN" || order.outcome === "ENTRY" || order.side === "BUY" && !isFutures && typeof order.pnl !== "number");
  const pairSafe = escapeTelegramHtml(order.symbol);
  const baseAsset = escapeTelegramHtml(order.symbol.split("/")[0] || order.symbol);
  const modeLabel = formatModeLabel(mode, isFutures);
  let headerLine;
  if (isLiq) {
    headerLine = `\u{1F4A5} <b>${isTa ? "LIQUIDATION \u0B8E\u0B9A\u0BCD\u0B9A\u0BB0\u0BBF\u0B95\u0BCD\u0B95\u0BC8 (LIQUIDATED)" : "LIQUIDATION TRIGGERED"} \xB7 ${pairSafe}</b>`;
  } else if (isStopOrLiq) {
    headerLine = `\u{1F6A8} <b>${isTa ? "\u0B85\u0BB5\u0B9A\u0BB0 \u0BA8\u0BB7\u0BCD\u0B9F\u0BA4\u0BCD \u0BA4\u0B9F\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 (PRIORITY RISK EXIT)" : "PRIORITY RISK EXIT"} \xB7 ${pairSafe}</b>`;
  } else if (isEntry) {
    if (isFutures) {
      headerLine = `\u{1F7E2} <b>${isTa ? `\u0BAA\u0BC1\u0BA4\u0BBF\u0BAF ${direction} \u0BA8\u0BBF\u0BB2\u0BC8 \u0BA4\u0BBF\u0BB1\u0BAA\u0BCD\u0BAA\u0BC1` : `${direction} POSITION OPENED`} \xB7 ${pairSafe}</b>`;
    } else {
      headerLine = `\u{1F535} <b>${isTa ? "SPOT BUY \u0BA8\u0BBF\u0BB1\u0BC8\u0BB5\u0BC7\u0BB1\u0BBF\u0BAF\u0BA4\u0BC1" : "SPOT BUY FILLED"} \xB7 ${pairSafe}</b>`;
    }
  } else if (order.outcome === "WIN") {
    headerLine = `\u2705 <b>${isTa ? "\u0BB2\u0BBE\u0BAA\u0BAE\u0BCD \u0BAA\u0BA4\u0BBF\u0BB5\u0BC1 (PROFIT LOCKED)" : "PROFIT LOCKED"} \xB7 ${pairSafe}</b>`;
  } else if (order.outcome === "LOSS") {
    headerLine = `\u26A0\uFE0F <b>${isTa ? "\u0BA8\u0BB7\u0BCD\u0B9F\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0BAE\u0BC1\u0B9F\u0BBF\u0BB5\u0BC1 (POSITION CLOSED)" : "POSITION CLOSED"} \xB7 ${pairSafe}</b>`;
  } else {
    headerLine = `\u26A1 <b>${isTa ? "\u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95\u0BAE\u0BCD \u0BA8\u0BBF\u0BB1\u0BC8\u0BB5\u0BC7\u0BB1\u0BCD\u0BB1\u0BAE\u0BCD" : "TRADE EXECUTED"} \xB7 ${pairSafe}</b>`;
  }
  let subtitle;
  if (isFutures) {
    const sideSpec = `${leverageLabel ? `${leverageLabel} Isolated ` : ""}${direction}`.trim();
    if (isEntry) {
      subtitle = `${modeLabel} \xB7 ${sideSpec}`;
    } else {
      const exitType = order.type === "TAKE_PROFIT" ? "Take-Profit Exit" : isLiq ? "Liquidation Exit" : order.type === "STOP_LOSS" ? "Stop-Loss Exit" : "Position Closed";
      subtitle = `${modeLabel} \xB7 ${exitType} (${sideSpec})`;
    }
  } else {
    const actionWord = order.type === "TAKE_PROFIT" ? "Take-Profit Sell" : order.type === "STOP_LOSS" ? "Stop-Loss Exit" : order.side === "BUY" ? `Buy ${order.type}` : `Sell ${order.type}`;
    subtitle = `${modeLabel} \xB7 ${actionWord}`;
  }
  const lines = [
    headerLine,
    `<i>${escapeTelegramHtml(subtitle)}</i>`,
    "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500"
  ];
  if (!isEntry && typeof order.pnl === "number") {
    const sign = order.pnl >= 0 ? "+" : "-";
    const pnlEmoji = order.pnl >= 0 ? "\u{1F4B0}" : "\u{1F4C9}";
    const pnlLabel = isTa ? order.pnl >= 0 ? "\u0BA8\u0BBF\u0B95\u0BB0 \u0BB2\u0BBE\u0BAA\u0BAE\u0BCD (Net Profit)" : "\u0BA8\u0BBF\u0B95\u0BB0 \u0BA8\u0BB7\u0BCD\u0B9F\u0BAE\u0BCD (Net Loss)" : order.pnl >= 0 ? "Net Profit" : "Net Result";
    const roiSuffix = parsed.roiText ? ` (${escapeTelegramHtml(parsed.roiText)} ROI)` : "";
    lines.push(
      `${pnlEmoji} <b>${pnlLabel}:</b> <b>${sign}$${Math.abs(order.pnl).toFixed(2)} USDT</b>${roiSuffix}`
    );
  }
  if (bot) {
    const strategyName = STRATEGY_DISPLAY_NAMES[bot.strategy] || bot.strategy;
    lines.push(
      `\u{1F916} <b>Bot:</b> ${escapeTelegramHtml(bot.name)} \xB7 <i>${escapeTelegramHtml(strategyName)}</i>`
    );
  }
  const priceLabel = isEntry ? isTa ? "\u0BA8\u0BC1\u0BB4\u0BC8\u0BB5\u0BC1 \u0BB5\u0BBF\u0BB2\u0BC8 (Entry)" : "Entry Price" : isTa ? "\u0BB5\u0BC6\u0BB3\u0BBF\u0BAF\u0BC7\u0BB1\u0BCD\u0BB1 \u0BB5\u0BBF\u0BB2\u0BC8 (Exit)" : "Exit Price";
  lines.push(`\u{1F4B5} <b>${priceLabel}:</b> ${formatAlertPrice(order.price)}`);
  const totalFormatted = Number.isFinite(order.total) ? order.total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00";
  lines.push(
    `\u{1F4E6} <b>${isTa ? "\u0B85\u0BB3\u0BB5\u0BC1 (Size)" : "Size"}:</b> ${formatAlertQty(order.amount)} ${baseAsset} ($${totalFormatted})`
  );
  if (isFutures && isEntry) {
    const marginVal = parsed.marginText || (bot?.futuresPosition?.marginUsed ? `$${bot.futuresPosition.marginUsed.toFixed(2)}` : void 0);
    if (marginVal) {
      lines.push(
        `\u{1F4BC} <b>${isTa ? "\u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BBF\u0BAF Margin" : "Margin Used"}:</b> ${escapeTelegramHtml(marginVal)}`
      );
    }
    const fPos = bot?.futuresPosition;
    const tp1Px = fPos?.tp1Price;
    const tp2Px = fPos?.tp2Price;
    const tp3Px = fPos?.tp3Price;
    const tpPx = fPos?.takeProfitPrice;
    const slPx = fPos?.stopLossPrice;
    if (tp1Px && tp2Px && tp3Px) {
      lines.push(
        `\u{1F3AF} <b>TP1:</b> ${formatAlertPrice(tp1Px)} \xB7 <b>TP2:</b> ${formatAlertPrice(tp2Px)} \xB7 <b>TP3:</b> ${formatAlertPrice(tp3Px)}`
      );
      if (slPx) {
        lines.push(`\u{1F6D1} <b>SL:</b> ${formatAlertPrice(slPx)}`);
      }
    } else if (tpPx || slPx) {
      const targetParts = [];
      if (tpPx) targetParts.push(`<b>TP:</b> ${formatAlertPrice(tpPx)}`);
      if (slPx) targetParts.push(`<b>SL:</b> ${formatAlertPrice(slPx)}`);
      lines.push(`\u{1F3AF} ${targetParts.join(" \xB7 ")}`);
    }
    const liqVal = parsed.liqText || (bot?.futuresPosition?.liquidationPrice ? formatAlertPrice(bot.futuresPosition.liquidationPrice) : void 0);
    if (liqVal) {
      lines.push(
        `\u{1F6D1} <b>${isTa ? "Liquidation \u0BB5\u0BBF\u0BB2\u0BC8" : "Liquidation"}:</b> ${escapeTelegramHtml(liqVal)}`
      );
    }
  } else if (isFutures && !isEntry && bot?.futuresPosition && bot.futuresPosition.quantity > 0) {
    const fPos = bot.futuresPosition;
    const slTag = fPos.tp2Hit ? "SL Locked @ TP1" : fPos.tp1Hit ? "SL Moved to BE" : "SL";
    const nextTargets = [];
    if (!fPos.tp2Hit && fPos.tp2Price) nextTargets.push(`<b>Next TP2:</b> ${formatAlertPrice(fPos.tp2Price)}`);
    if (fPos.tp3Price || fPos.takeProfitPrice) {
      nextTargets.push(`<b>TP3:</b> ${formatAlertPrice(fPos.tp3Price || fPos.takeProfitPrice)}`);
    }
    nextTargets.push(`<b>${slTag}:</b> ${formatAlertPrice(fPos.stopLossPrice)}`);
    lines.push(`\u{1F6E1}\uFE0F ${nextTargets.join(" \xB7 ")}`);
  }
  if (parsed.cleanReason) {
    const reasonLabel = isEntry ? isTa ? "\u0B9A\u0BBF\u0B95\u0BCD\u0BA9\u0BB2\u0BCD (Signal)" : "Signal" : isTa ? "\u0B95\u0BBE\u0BB0\u0BA3\u0BAE\u0BCD (Trigger)" : "Trigger";
    const reasonEmoji = isStopOrLiq ? "\u26A0\uFE0F" : "\u{1F4CA}";
    lines.push(`${reasonEmoji} <b>${reasonLabel}:</b> ${escapeTelegramHtml(parsed.cleanReason.slice(0, 180))}`);
  }
  return lines.join("\n");
}
function formatBotStoppedTelegramMessage(params) {
  const { trigger, mode, reason, botName, pair, pausedCount, language = "en" } = params;
  const isTa = language === "ta";
  const headerMap = {
    CIRCUIT_BREAKER: isTa ? "\u{1F6D1} CIRCUIT BREAKER TRIPPED \u2014 \u0BAA\u0BCB\u0B9F\u0BCD\u0B95\u0BB3\u0BCD \u0BA8\u0BBF\u0BB1\u0BC1\u0BA4\u0BCD\u0BA4\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA9" : "\u{1F6D1} CIRCUIT BREAKER TRIPPED \u2014 BOTS PAUSED",
    PANIC_SWITCH: isTa ? "\u{1F6A8} \u0B85\u0BB5\u0B9A\u0BB0 PANIC SWITCH \u0B87\u0BAF\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1" : "\u{1F6A8} EMERGENCY PANIC SWITCH ACTIVATED",
    BOT_LOSS_LIMIT: isTa ? "\u26A0\uFE0F \u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0BA8\u0BB7\u0BCD\u0B9F \u0BB5\u0BB0\u0BAE\u0BCD\u0BAA\u0BC1 \u2014 \u0BAA\u0BCB\u0B9F\u0BCD \u0BA8\u0BBF\u0BB1\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BCD (DAILY LOSS CAP)" : "\u26A0\uFE0F BOT AUTO-PAUSED (DAILY LOSS CAP)",
    LIQUIDATION: isTa ? "\u{1F4A5} FUTURES LIQUIDATION \u0B8E\u0B9A\u0BCD\u0B9A\u0BB0\u0BBF\u0B95\u0BCD\u0B95\u0BC8" : "\u{1F4A5} FUTURES POSITION LIQUIDATED",
    PANIC_GUARD: isTa ? "\u{1F9E0} AI \u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0BAA\u0BC0\u0BA4\u0BBF\u0BAA\u0BCD \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1 (PANIC FILTER)" : "\u{1F9E0} AI EMOTIONAL PANIC FILTER ACTIVATED",
    TRADE_COMPLETE: isTa ? "\u23F8\uFE0F \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95\u0BAE\u0BCD \u0BAE\u0BC1\u0B9F\u0BBF\u0BA8\u0BCD\u0BA4\u0BA4\u0BC1 \u2014 \u0BAA\u0BCB\u0B9F\u0BCD \u0BA4\u0BBE\u0BA9\u0BBE\u0B95 Pause \u0B86\u0BA9\u0BA4\u0BC1" : "\u23F8\uFE0F TRADE CLOSED \u2014 BOT AUTO-PAUSED",
    MANUAL_PAUSE: isTa ? "\u23F8\uFE0F \u0BAA\u0BCB\u0B9F\u0BCD \u0B87\u0B9F\u0BC8\u0BA8\u0BBF\u0BB1\u0BC1\u0BA4\u0BCD\u0BA4\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1" : "\u23F8\uFE0F BOT PAUSED"
  };
  const lines = [
    `<b>AUVYQ \xB7 ${escapeTelegramHtml(headerMap[trigger])}</b>`,
    `<i>${escapeTelegramHtml(mode)} ${isTa ? "\u0B9A\u0BC2\u0BB4\u0BB2\u0BCD" : "Environment"}</i>`,
    "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500"
  ];
  if (botName) {
    lines.push(
      `\u{1F916} <b>Bot:</b> ${escapeTelegramHtml(botName)}${pair ? ` (${escapeTelegramHtml(pair)})` : ""}`
    );
  }
  if (typeof pausedCount === "number" && pausedCount > 0) {
    lines.push(`\u23F8\uFE0F <b>Bots Paused:</b> ${pausedCount}`);
  }
  lines.push(`\u26A0\uFE0F <b>${isTa ? "\u0B95\u0BBE\u0BB0\u0BA3\u0BAE\u0BCD" : "Reason"}:</b> ${escapeTelegramHtml(reason)}`);
  return lines.join("\n");
}

// src/services/serverAutoRunnerEngine.ts
var CLIENT_TAKEOVER_STALE_MS = 15e3;
function isValidRunnerUid(uid) {
  return typeof uid === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(uid);
}
function getBalanceForMode(prof, targetMode) {
  if (targetMode === "LIVE") return prof.liveBalance ?? 12500;
  if (targetMode === "DEMO") return prof.demoBalance ?? 32450.2;
  return prof.paperBalance;
}
function ensureModeWallet(prof, targetMode, currentBots = [], currentOrders = []) {
  const currentBal = getBalanceForMode(prof, targetMode);
  const initialDeposit = targetMode === "PAPER" ? prof.initialPaperBalance ?? currentBal : currentBal;
  const holdings = prof.spotHoldings?.[targetMode] ?? reconstructSpotHoldingsFromOrders(currentOrders, currentBots, targetMode);
  return bootstrapWalletAccount({
    existingWallet: prof.wallets?.[targetMode],
    mode: targetMode,
    currentBalance: currentBal,
    initialDeposit,
    existingHoldings: holdings
  });
}
function findRunnerExchangeKey(keys, targetMode, marketType) {
  if (targetMode === "PAPER") return null;
  const wantTestnet = targetMode === "DEMO";
  const candidates = (keys || []).filter(
    (k) => hasRealExchangeCredentials(k) && Boolean(k.isTestnet) === wantTestnet
  );
  if (candidates.length === 0) return null;
  const capable = candidates.find(
    (k) => marketType === "FUTURES" ? k.canTradeFutures === true || k.marketType === "FUTURES" : k.canTradeSpot === true || k.marketType === "SPOT"
  );
  return capable || null;
}
function shouldServerEvaluateUser(session, nowMs = Date.now()) {
  if (!session.enabled || !session.autoTradeEnabled) return false;
  if (session.profile?.panicKillSwitchActive) return false;
  const hasRunningBot = (session.bots || []).some((b) => b && b.status === "RUNNING");
  if (!hasRunningBot) return false;
  if (session.forceAlwaysServer) return true;
  if (!session.clientVisible) return true;
  return nowMs - session.lastClientHeartbeatAt >= CLIENT_TAKEOVER_STALE_MS;
}
function evaluateServerUserTick(params) {
  const {
    session,
    tickers,
    chartAnalysisByKey = /* @__PURE__ */ new Map(),
    pendingBotIds = /* @__PURE__ */ new Set(),
    nowMs = Date.now()
  } = params;
  if (!shouldServerEvaluateUser(session, nowMs) || tickers.length === 0) {
    return {
      updatedSession: session,
      changed: false,
      telegramAlerts: [],
      pendingRealDispatches: []
    };
  }
  const currentProfile = session.profile;
  const currentBots = session.bots || [];
  const currentOrders = session.orders || [];
  const exchangeKeys = session.exchangeKeys || [];
  const preReconcile = reconcileDailyLossCircuitBreaker({
    bots: currentBots,
    protection: currentProfile.dailyLossProtection,
    orders: currentOrders,
    now: new Date(nowMs)
  });
  const normalizedProtection = preReconcile.protection;
  const workingBots = preReconcile.bots;
  const preChanged = preReconcile.botsChanged || preReconcile.protectionChanged;
  const protectionDayChanged = preReconcile.protectionChanged || normalizedProtection.lastLossDate !== currentProfile.dailyLossProtection?.lastLossDate;
  const serverEventsToAdd = [];
  const telegramAlerts = [];
  if (preReconcile.trippedNow || preReconcile.pausedCount > 0) {
    const preReason = preReconcile.tripReason || normalizedProtection.trippedReason || `Daily loss limit reached (${normalizedProtection.currentDayLosses}/${normalizedProtection.maxLossesPerDay})`;
    serverEventsToAdd.push({
      id: `srv_cb_pre_${nowMs}`,
      timestamp: new Date(nowMs).toISOString(),
      summary: `\u{1F6D1} [SERVER CIRCUIT BREAKER] Paused ${preReconcile.pausedCount} bot(s): ${preReason}`
    });
    telegramAlerts.push({
      eventType: "BOT_STOPPED",
      subject: `Circuit Breaker (${preReconcile.pausedModes.join("/") || "ALL"})`,
      htmlMessage: formatBotStoppedTelegramMessage({
        trigger: "CIRCUIT_BREAKER",
        mode: preReconcile.pausedModes[0] || "PAPER",
        pausedCount: preReconcile.pausedCount,
        reason: preReason,
        language: currentProfile.language || "en"
      }),
      dedupeKey: `srv_cb_pre:${normalizedProtection.lastLossDate}:${normalizedProtection.currentDayLosses}:${preReconcile.pausedCount}`
    });
  }
  const runningModes = /* @__PURE__ */ new Set();
  for (const b of workingBots) {
    if (b?.status === "RUNNING") {
      runningModes.add(b.mode || "PAPER");
    }
  }
  if (runningModes.size === 0) {
    if (!preChanged) {
      return {
        updatedSession: session,
        changed: false,
        telegramAlerts: [],
        pendingRealDispatches: []
      };
    }
    return {
      updatedSession: {
        ...session,
        bots: workingBots,
        profile: {
          ...currentProfile,
          dailyLossProtection: normalizedProtection
        },
        serverRevision: session.serverRevision + 1,
        serverTickCount: session.serverTickCount + 1,
        recentServerEvents: [...serverEventsToAdd, ...session.recentServerEvents].slice(0, 20)
      },
      changed: true,
      telegramAlerts,
      pendingRealDispatches: []
    };
  }
  const walletsByMode = {};
  const holdingsByMode = {};
  for (const activeM of runningModes) {
    const w = ensureModeWallet(currentProfile, activeM, workingBots, currentOrders);
    walletsByMode[activeM] = w;
    holdingsByMode[activeM] = w.holdings;
  }
  const allOpenPositions = workingBots.map((b) => b.openPosition).filter((p) => Boolean(p && p.quantity > 0));
  const isModeBlocked = (targetMode, protection) => {
    const modeMatches = !protection.trippedMode || protection.trippedMode === targetMode;
    if (protection.isCircuitBreakerTripped && modeMatches) return true;
    if (protection.enabled) {
      const maxLimit = Math.max(1, protection.maxLossesPerDay || 3);
      if ((protection.currentDayLosses || 0) >= maxLimit) return true;
    }
    const maxConsec = Math.max(1, protection.consecutiveLossLimit || 3);
    if (protection.autoPauseBots !== false && (protection.consecutiveLosses || 0) >= maxConsec) {
      return true;
    }
    return false;
  };
  const maxDailyLimit = Math.max(1, normalizedProtection.maxLossesPerDay || 3);
  const maxConsecLimit = Math.max(1, normalizedProtection.consecutiveLossLimit || 3);
  let projectedDayLosses = normalizedProtection.currentDayLosses || 0;
  let projectedConsecLosses = normalizedProtection.consecutiveLosses || 0;
  let trippedAllThisCycle = false;
  const trippedModesThisCycle = /* @__PURE__ */ new Set();
  let hasChanges = preChanged;
  let walletUpdated = false;
  let futuresMarginUpdated = false;
  let workingFuturesMargin = currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE;
  const protectionEvents = [];
  const historyOrdersToAdd = [];
  const pendingRealDispatches = [];
  const emotionalFilterConfig = normalizeEmotionalFilterConfig(currentProfile.emotionalFilter);
  const panicAssessment = assessMarketPanicState({
    tickers,
    news: [],
    currentDayLosses: normalizedProtection.currentDayLosses,
    maxLossesPerDay: maxDailyLimit,
    config: emotionalFilterConfig,
    language: currentProfile.language || "en"
  });
  const updatedBots = workingBots.map((bot) => {
    if (!bot || bot.status !== "RUNNING") return bot;
    const botMode = bot.mode || "PAPER";
    const isRealExchange = botMode === "DEMO" || botMode === "LIVE";
    if (isRealExchange && pendingBotIds.has(bot.id)) {
      return bot;
    }
    if (trippedAllThisCycle || trippedModesThisCycle.has(botMode) || isModeBlocked(botMode, normalizedProtection)) {
      return bot;
    }
    const matchingTicker = tickers.find((t) => t.symbol === bot.pair);
    if (!matchingTicker) return bot;
    const freshChartAnalysis = bot.strategy === "FUTURES_GRID" ? chartAnalysisByKey.get(`${bot.pair}:FUTURES`) ?? chartAnalysisByKey.get(bot.pair) ?? null : chartAnalysisByKey.get(bot.pair) ?? null;
    if (panicAssessment.shouldPauseFutures && bot.strategy === "FUTURES_GRID" && !bot.futuresPosition) {
      hasChanges = true;
      const panicTs = new Date(nowMs).toISOString();
      serverEventsToAdd.push({
        id: `srv_evt_${nowMs}_${bot.id}`,
        timestamp: panicTs,
        summary: `Paused ${bot.name} (${bot.pair}) via Panic Guard`
      });
      telegramAlerts.push({
        eventType: "BOT_STOPPED",
        subject: `${bot.name} (${bot.pair})`,
        htmlMessage: formatBotStoppedTelegramMessage({
          trigger: "PANIC_GUARD",
          mode: botMode,
          botName: bot.name,
          pair: bot.pair,
          reason: panicAssessment.headline,
          language: currentProfile.language || "en"
        }),
        dedupeKey: `srv_panic_fut:${bot.id}:${Math.floor(nowMs / (15 * 6e4))}`
      });
      return {
        ...bot,
        status: "PAUSED",
        pausedBy: "CIRCUIT_BREAKER",
        pausedMode: botMode,
        pauseReason: panicAssessment.headline,
        lastActivityAt: panicTs,
        logs: [
          {
            id: `l_srv_emo_${nowMs}_${bot.id}`,
            timestamp: panicTs,
            level: "WARN",
            message: `\u2601\uFE0F\u{1F9E0} [SERVER PANIC GUARD] Auto-paused Futures bot during ${panicAssessment.level} (${panicAssessment.panicScore}/100).`
          },
          ...bot.logs || []
        ].slice(0, 50)
      };
    }
    const { tickBot: guardedBot, originalStopLoss } = buildPanicGuardedBotForTick(
      bot,
      panicAssessment
    );
    if (guardedBot.strategy === "FUTURES_GRID") {
      const futKey = isRealExchange ? findRunnerExchangeKey(exchangeKeys, botMode, "FUTURES") : null;
      if (isRealExchange && !futKey) {
        return bot;
      }
      const futEligibility = checkFuturesPaperEligibility(guardedBot, {
        allowRealExchangeMode: isRealExchange
      });
      if (!futEligibility.allowed) return bot;
      const futAvailMargin = isRealExchange ? walletsByMode[botMode]?.availableUsdt ?? getBalanceForMode(currentProfile, botMode) : workingFuturesMargin;
      const futRes = evaluateFuturesPaperBotTick(guardedBot, matchingTicker, {
        availableFuturesMargin: futAvailMargin,
        chartAnalysis: freshChartAnalysis,
        blockNewEntries: panicAssessment.shouldBlockNewEntries,
        panicBlockReason: panicAssessment.headline,
        allowRealExchangeMode: isRealExchange,
        executionVenueTag: futKey ? `${futKey.exchangeId.toUpperCase()}_FUTURES_${futKey.isTestnet ? "TESTNET" : "MAINNET"}` : void 0
      });
      const normalizedFutBot = {
        ...futRes.updatedBot,
        config: {
          ...futRes.updatedBot.config,
          stopLossPercent: originalStopLoss
        }
      };
      if (isRealExchange && futRes.executedOrders.length > 0 && futKey) {
        pendingRealDispatches.push({
          bot,
          botMode,
          marketType: "FUTURES",
          exchangeKey: futKey,
          updatedBot: normalizedFutBot,
          executedOrders: futRes.executedOrders,
          canceledOrders: [],
          updatedFuturesMargin: futRes.updatedFuturesMargin,
          pnlChange: futRes.pnlChange,
          occurredLoss: futRes.occurredLoss
        });
        return bot;
      }
      if (!isRealExchange && futRes.updatedFuturesMargin !== workingFuturesMargin) {
        workingFuturesMargin = futRes.updatedFuturesMargin;
        futuresMarginUpdated = true;
      }
      if (futRes.executedOrders.length > 0 || futRes.pnlChange !== 0 || futRes.updatedBot.status !== bot.status || futRes.updatedBot.futuresPosition?.id !== bot.futuresPosition?.id || futRes.updatedBot.futuresPosition?.quantity !== bot.futuresPosition?.quantity || futRes.updatedBot.futuresPosition?.stopLossPrice !== bot.futuresPosition?.stopLossPrice || futRes.updatedBot.futuresPosition?.tp1Hit !== bot.futuresPosition?.tp1Hit || futRes.updatedBot.futuresPosition?.tp2Hit !== bot.futuresPosition?.tp2Hit || futRes.updatedBot.futuresPosition?.bestPrice !== bot.futuresPosition?.bestPrice || futRes.updatedBot.highWatermarkPrice !== bot.highWatermarkPrice || futRes.updatedBot.activeTrailingStopPrice !== bot.activeTrailingStopPrice || futRes.updatedBot.lastProcessedTickSignature !== bot.lastProcessedTickSignature || futRes.updatedBot.logs?.[0]?.id !== bot.logs?.[0]?.id) {
        hasChanges = true;
        if (futRes.occurredLoss) {
          projectedDayLosses += 1;
          projectedConsecLosses += 1;
          protectionEvents.push({ type: "LOSS", mode: botMode });
          if (normalizedProtection.enabled && projectedDayLosses >= maxDailyLimit || normalizedProtection.autoPauseBots !== false && projectedConsecLosses >= maxConsecLimit) {
            trippedAllThisCycle = true;
            trippedModesThisCycle.add(botMode);
          }
        } else if (futRes.pnlChange > 0) {
          projectedConsecLosses = 0;
          protectionEvents.push({ type: "WIN", mode: botMode });
        }
        if (futRes.executedOrders.length > 0) {
          historyOrdersToAdd.push(...futRes.executedOrders);
          for (const execOrd of futRes.executedOrders) {
            const isRisk = execOrd.type === "STOP_LOSS" || (execOrd.reason || "").toUpperCase().includes("LIQUIDATION");
            serverEventsToAdd.push({
              id: `srv_evt_${execOrd.id}`,
              timestamp: execOrd.timestamp || new Date(nowMs).toISOString(),
              summary: `[${botMode} FUTURES] ${bot.name}: ${execOrd.side} ${execOrd.symbol} @ $${execOrd.price}`
            });
            telegramAlerts.push({
              eventType: isRisk ? "STOP_LOSS" : "TRADE",
              subject: `${execOrd.symbol} ${execOrd.side} \xB7 ${bot.name}`,
              htmlMessage: formatTradeTelegramMessage({
                order: execOrd,
                bot: normalizedFutBot,
                mode: botMode,
                language: currentProfile.language || "en"
              }),
              dedupeKey: `order:${execOrd.id}`
            });
          }
        }
        if (bot.status === "RUNNING" && futRes.updatedBot.status === "PAUSED") {
          telegramAlerts.push({
            eventType: "BOT_STOPPED",
            subject: `${bot.name} (${bot.pair})`,
            htmlMessage: formatBotStoppedTelegramMessage({
              trigger: futRes.updatedBot.pausedBy === "TRADE_COMPLETE" ? "TRADE_COMPLETE" : futRes.updatedBot.pausedBy === "BOT_LOSS_LIMIT" ? "BOT_LOSS_LIMIT" : "LIQUIDATION",
              mode: botMode,
              botName: bot.name,
              pair: bot.pair,
              reason: futRes.updatedBot.pauseReason || "Auto-paused by Server Auto-Runner",
              language: currentProfile.language || "en"
            }),
            dedupeKey: `bot_stop:${bot.id}:${futRes.updatedBot.pauseReason || "paused"}`
          });
        }
        return normalizedFutBot;
      }
      return bot;
    }
    const spotKey = isRealExchange ? findRunnerExchangeKey(exchangeKeys, botMode, "SPOT") : null;
    if (isRealExchange && !spotKey) {
      return bot;
    }
    const spotScope = checkSpotOnlyExecutionEligibility(guardedBot);
    if (!spotScope.allowed) return bot;
    const prevWallet = walletsByMode[botMode] ?? ensureModeWallet(currentProfile, botMode, workingBots, currentOrders);
    const evalResult = evaluateBotMarketTick(guardedBot, matchingTicker, true, botMode, {
      holdings: holdingsByMode[botMode] ?? prevWallet.holdings,
      wallet: prevWallet,
      openPositions: allOpenPositions,
      existingOrders: [...currentOrders, ...historyOrdersToAdd],
      chartAnalysis: freshChartAnalysis,
      requireOrderBook: false,
      blockNewEntries: panicAssessment.shouldBlockNewEntries,
      panicBlockReason: panicAssessment.headline
    });
    const normalizedSpotBot = {
      ...evalResult.updatedBot,
      config: {
        ...evalResult.updatedBot.config,
        stopLossPercent: originalStopLoss
      }
    };
    if (isRealExchange && evalResult.executedOrders.length > 0 && spotKey) {
      pendingRealDispatches.push({
        bot,
        botMode,
        marketType: "SPOT",
        exchangeKey: spotKey,
        updatedBot: normalizedSpotBot,
        executedOrders: evalResult.executedOrders,
        canceledOrders: evalResult.canceledOrders,
        updatedWallet: evalResult.updatedWallet,
        pnlChange: evalResult.pnlChange,
        occurredLoss: evalResult.occurredLoss
      });
      return bot;
    }
    if (evalResult.updatedWallet && evalResult.updatedWallet !== prevWallet) {
      walletsByMode[botMode] = evalResult.updatedWallet;
      holdingsByMode[botMode] = evalResult.updatedWallet.holdings;
      walletUpdated = true;
    } else if (evalResult.executedOrders.length > 0 || evalResult.canceledOrders.length > 0) {
      holdingsByMode[botMode] = evalResult.updatedHoldings;
      walletsByMode[botMode] = {
        ...prevWallet,
        holdings: evalResult.updatedHoldings
      };
      walletUpdated = true;
    }
    if (evalResult.executedOrders.length > 0 || evalResult.canceledOrders.length > 0 || evalResult.pnlChange !== 0 || evalResult.updatedBot.status !== bot.status || evalResult.updatedBot.openPosition?.id !== bot.openPosition?.id || evalResult.updatedBot.activeOrdersCount !== bot.activeOrdersCount || evalResult.updatedBot.activeTrailingStopPrice !== bot.activeTrailingStopPrice || evalResult.updatedBot.highWatermarkPrice !== bot.highWatermarkPrice || evalResult.updatedBot.bearishConfirmationCount !== bot.bearishConfirmationCount || evalResult.updatedBot.config.upperPrice !== bot.config.upperPrice || evalResult.updatedBot.lastProcessedTickSignature !== bot.lastProcessedTickSignature || evalResult.updatedBot.logs?.[0]?.id !== bot.logs?.[0]?.id) {
      hasChanges = true;
      if (evalResult.occurredLoss) {
        projectedDayLosses += 1;
        projectedConsecLosses += 1;
        protectionEvents.push({ type: "LOSS", mode: botMode });
        if (normalizedProtection.enabled && projectedDayLosses >= maxDailyLimit || normalizedProtection.autoPauseBots !== false && projectedConsecLosses >= maxConsecLimit) {
          trippedAllThisCycle = true;
          trippedModesThisCycle.add(botMode);
        }
      } else if (evalResult.pnlChange > 0) {
        projectedConsecLosses = 0;
        protectionEvents.push({ type: "WIN", mode: botMode });
      }
      if (evalResult.executedOrders.length > 0) {
        historyOrdersToAdd.push(...evalResult.executedOrders);
        for (const execOrd of evalResult.executedOrders) {
          const isRisk = execOrd.type === "STOP_LOSS" || (execOrd.reason || "").toUpperCase().includes("RISK PROTECTION");
          serverEventsToAdd.push({
            id: `srv_evt_${execOrd.id}`,
            timestamp: execOrd.timestamp || new Date(nowMs).toISOString(),
            summary: `[${botMode} SPOT] ${bot.name}: ${execOrd.side} ${execOrd.symbol} @ $${execOrd.price}`
          });
          telegramAlerts.push({
            eventType: isRisk ? "STOP_LOSS" : "TRADE",
            subject: `${execOrd.symbol} ${execOrd.side} \xB7 ${bot.name}`,
            htmlMessage: formatTradeTelegramMessage({
              order: execOrd,
              bot: normalizedSpotBot,
              mode: botMode,
              language: currentProfile.language || "en"
            }),
            dedupeKey: `order:${execOrd.id}`
          });
        }
      }
      if (bot.status === "RUNNING" && evalResult.updatedBot.status === "PAUSED") {
        telegramAlerts.push({
          eventType: "BOT_STOPPED",
          subject: `${bot.name} (${bot.pair})`,
          htmlMessage: formatBotStoppedTelegramMessage({
            trigger: evalResult.updatedBot.pausedBy === "TRADE_COMPLETE" ? "TRADE_COMPLETE" : evalResult.updatedBot.pausedBy === "BOT_LOSS_LIMIT" ? "BOT_LOSS_LIMIT" : "CIRCUIT_BREAKER",
            mode: botMode,
            botName: bot.name,
            pair: bot.pair,
            reason: evalResult.updatedBot.pauseReason || "Auto-paused by Server Spot risk rule",
            language: currentProfile.language || "en"
          }),
          dedupeKey: `bot_stop:${bot.id}:${evalResult.updatedBot.pauseReason || "paused"}`
        });
      }
      if (evalResult.canceledOrders.length > 0) {
        historyOrdersToAdd.push(...evalResult.canceledOrders);
      }
      return normalizedSpotBot;
    }
    return bot;
  });
  if (!hasChanges && !protectionDayChanged && pendingRealDispatches.length === 0) {
    return {
      updatedSession: {
        ...session,
        serverTickCount: session.serverTickCount + 1
      },
      changed: false,
      telegramAlerts: [],
      pendingRealDispatches: []
    };
  }
  let nextProtection = normalizedProtection;
  for (const evt of protectionEvents) {
    if (evt.type === "WIN") {
      nextProtection = recordWinOnProtection(nextProtection);
    } else {
      nextProtection = recordLossOnProtection(nextProtection, 1).protection;
    }
  }
  let nextOrders = currentOrders;
  if (historyOrdersToAdd.length > 0) {
    const seen = /* @__PURE__ */ new Set();
    nextOrders = [...historyOrdersToAdd, ...currentOrders].filter((o) => {
      if (!o?.id || seen.has(o.id)) return false;
      seen.add(o.id);
      return true;
    }).slice(0, 350);
  }
  const cycleFallbackMode = trippedModesThisCycle.values().next().value;
  const postReconcile = reconcileDailyLossCircuitBreaker({
    bots: updatedBots,
    protection: nextProtection,
    orders: nextOrders,
    fallbackMode: cycleFallbackMode,
    now: new Date(nowMs)
  });
  const nextBots = postReconcile.bots;
  nextProtection = postReconcile.protection;
  if (postReconcile.botsChanged || postReconcile.protectionChanged) {
    hasChanges = true;
  }
  if (postReconcile.trippedNow || postReconcile.pausedCount > 0) {
    const cbReason = postReconcile.tripReason || nextProtection.trippedReason || `Daily loss limit reached (${nextProtection.currentDayLosses}/${nextProtection.maxLossesPerDay})`;
    serverEventsToAdd.push({
      id: `srv_cb_${nowMs}`,
      timestamp: new Date(nowMs).toISOString(),
      summary: `\u{1F6D1} [SERVER CIRCUIT BREAKER] Paused ${postReconcile.pausedCount} bot(s): ${cbReason}`
    });
    telegramAlerts.push({
      eventType: "BOT_STOPPED",
      subject: `Circuit Breaker (${postReconcile.pausedModes.join("/") || cycleFallbackMode || "ALL"})`,
      htmlMessage: formatBotStoppedTelegramMessage({
        trigger: "CIRCUIT_BREAKER",
        mode: postReconcile.pausedModes[0] || cycleFallbackMode || "PAPER",
        pausedCount: postReconcile.pausedCount,
        reason: cbReason,
        language: currentProfile.language || "en"
      }),
      dedupeKey: `srv_cb:${normalizedProtection.lastLossDate}:${nextProtection.currentDayLosses}:${postReconcile.pausedCount}`
    });
  }
  let nextProfile = currentProfile;
  if (walletUpdated || futuresMarginUpdated || protectionDayChanged || postReconcile.protectionChanged || nextProtection !== normalizedProtection) {
    const nextPaper = walletsByMode.PAPER ? roundDec(walletsByMode.PAPER.availableUsdt, 2) : currentProfile.paperBalance;
    const nextDemo = walletsByMode.DEMO ? roundDec(walletsByMode.DEMO.availableUsdt, 2) : currentProfile.demoBalance;
    const nextLive = walletsByMode.LIVE ? roundDec(walletsByMode.LIVE.availableUsdt, 2) : currentProfile.liveBalance;
    nextProfile = {
      ...currentProfile,
      paperBalance: nextPaper,
      futuresPaperBalance: futuresMarginUpdated ? roundDec(workingFuturesMargin, 2) : currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE,
      demoBalance: nextDemo,
      liveBalance: nextLive,
      dailyLossProtection: nextProtection,
      wallets: {
        ...currentProfile.wallets || {},
        ...walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER } : {},
        ...walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO } : {},
        ...walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE } : {}
      },
      spotHoldings: {
        ...currentProfile.spotHoldings || {},
        ...walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER.holdings } : {},
        ...walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO.holdings } : {},
        ...walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE.holdings } : {}
      }
    };
  }
  const tradesAdded = historyOrdersToAdd.filter((o) => o.status === "FILLED").length;
  const nowIso = new Date(nowMs).toISOString();
  return {
    updatedSession: {
      ...session,
      bots: nextBots,
      orders: nextOrders,
      profile: nextProfile,
      serverRevision: session.serverRevision + (hasChanges || protectionDayChanged ? 1 : 0),
      serverTickCount: session.serverTickCount + 1,
      serverTradesExecuted: session.serverTradesExecuted + tradesAdded,
      lastExecutedAt: tradesAdded > 0 || serverEventsToAdd.length > 0 ? nowIso : session.lastExecutedAt,
      recentServerEvents: [...serverEventsToAdd, ...session.recentServerEvents].slice(0, 20)
    },
    changed: hasChanges || protectionDayChanged,
    telegramAlerts,
    pendingRealDispatches
  };
}
function sanitizeSessionForDisk(session) {
  const safeNotifications = session.profile?.notifications ? {
    ...session.profile.notifications,
    telegramBotToken: void 0,
    telegramWebhook: void 0
  } : void 0;
  return {
    uid: session.uid,
    enabled: session.enabled,
    forceAlwaysServer: session.forceAlwaysServer,
    autoTradeEnabled: session.autoTradeEnabled,
    lastClientSyncAt: session.lastClientSyncAt,
    bots: (session.bots || []).slice(0, 80),
    orders: (session.orders || []).slice(0, 350),
    profile: {
      ...session.profile,
      notifications: safeNotifications
    },
    serverRevision: session.serverRevision,
    serverTickCount: session.serverTickCount,
    serverTradesExecuted: session.serverTradesExecuted,
    lastExecutedAt: session.lastExecutedAt || null,
    recentServerEvents: (session.recentServerEvents || []).slice(0, 20)
  };
}
function sanitizeSessionForClient(session, nowMs = Date.now()) {
  const runningBotsCount = (session.bots || []).filter((b) => b && b.status === "RUNNING").length;
  const isEvaluatingOnServer = shouldServerEvaluateUser(session, nowMs);
  const modeStatus = !session.enabled ? "PAUSED" : isEvaluatingOnServer ? "SERVER_RUNNING" : "BROWSER_STANDBY";
  return {
    enabled: session.enabled,
    forceAlwaysServer: session.forceAlwaysServer,
    modeStatus,
    runningBotsCount,
    serverRevision: session.serverRevision,
    serverTickCount: session.serverTickCount,
    serverTradesExecuted: session.serverTradesExecuted,
    lastExecutedAt: session.lastExecutedAt || null,
    lastClientSyncAt: session.lastClientSyncAt,
    recentServerEvents: session.recentServerEvents || [],
    bots: session.bots || [],
    orders: session.orders || [],
    profilePatch: {
      paperBalance: session.profile?.paperBalance,
      futuresPaperBalance: session.profile?.futuresPaperBalance,
      demoBalance: session.profile?.demoBalance,
      liveBalance: session.profile?.liveBalance,
      wallets: session.profile?.wallets,
      spotHoldings: session.profile?.spotHoldings,
      dailyLossProtection: session.profile?.dailyLossProtection
    }
  };
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
dotenv.config();
var app = express();
var PORT = process.env.NODE_ENV !== "production" ? 3e3 : Number(
  process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT ? process.env.DEFAULT_APP_PORT || 3e3 : process.env.PORT || 3e3
);
app.use(express.json({ limit: "4mb" }));
var GEMINI_PRIMARY_MODEL = "gemini-4-hydrogen";
var GEMINI_FALLBACK_MODEL = "gemini-3.1-flash-lite";
var getAi = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 22e3,
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
};
var extractCleanGeminiError = (error) => {
  const rawMsg = typeof error?.message === "string" ? error.message : "Gemini request failed";
  let cleanMsg = rawMsg;
  let parsedCode = Number(error?.status || error?.code || 0);
  if (rawMsg.trim().startsWith("{")) {
    try {
      const outer = JSON.parse(rawMsg);
      const inner = outer?.error || outer;
      if (typeof inner?.message === "string") cleanMsg = inner.message;
      if (Number(inner?.code)) parsedCode = Number(inner.code);
    } catch {
    }
  }
  const isTimeout = error?.name === "TimeoutError" || error?.name === "AbortError" || /timeout|aborted|ETIMEDOUT/i.test(cleanMsg);
  const isTransient = isTimeout || parsedCode === 503 || parsedCode === 500 || parsedCode === 429 || /high demand|unavailable|overloaded|try again/i.test(cleanMsg);
  const status = isTimeout ? 504 : parsedCode >= 400 && parsedCode < 600 ? parsedCode : 500;
  return {
    status,
    message: isTimeout ? "AI model response timed out. Please tap Retry." : cleanMsg,
    isTransient
  };
};
var getLanguageLabel = (lang) => {
  if (lang === "ta") return "Tamil (\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD)";
  if (lang === "si") return "Sinhala (\u0DC3\u0DD2\u0D82\u0DC4\u0DBD)";
  return "English";
};
var normalizeStrategyEnum = (raw) => {
  const s = (raw || "").trim().toUpperCase();
  if (s === "FUTURES_GRID" || s.includes("FUTURES") || s.includes("PERPETUAL") || s.includes("LEVERAGE")) {
    return "FUTURES_GRID";
  }
  if (s === "REAL_SMART_CONFLUENCE" || s.includes("CONFLUENCE")) {
    return "REAL_SMART_CONFLUENCE";
  }
  if (s === "DCA" || s.includes("DCA") || s.includes("MARTINGALE")) {
    return "DCA";
  }
  if (s === "RSI_MOMENTUM" || s.includes("RSI")) {
    return "RSI_MOMENTUM";
  }
  if (s === "MACD_CROSS" || s.includes("MACD")) {
    return "MACD_CROSS";
  }
  if (s === "SCALP" || s.includes("SCALP") || s.includes("SCALPING") || s.includes("QUICK")) {
    return "SCALP";
  }
  if (s === "AI_ADAPTIVE" || s.includes("ADAPTIVE")) {
    return "AI_ADAPTIVE";
  }
  return "GRID";
};
var normalizeSentimentEnum = (raw) => {
  const s = (raw || "").trim().toUpperCase();
  if (s === "BULLISH" || s === "BEARISH" || s === "CAUTION") return s;
  return "NEUTRAL";
};
var normalizeSuggestedBotPayload = (rawBot) => {
  if (!rawBot || !rawBot.shouldSuggest) return { shouldSuggest: false };
  const strategy = normalizeStrategyEnum(rawBot.strategy);
  const isFutures = strategy === "FUTURES_GRID";
  const rawLev = Number(rawBot.leverage);
  const leverage = isFutures ? Math.max(1, Math.min(10, Number.isFinite(rawLev) && rawLev > 0 ? Math.round(rawLev) : 3)) : void 0;
  const rawSide = String(rawBot.futuresSide || "").trim().toUpperCase();
  const futuresSide = isFutures && (rawSide === "LONG" || rawSide === "SHORT") ? rawSide : void 0;
  const tp3 = Number(rawBot.tp3Percent || rawBot.takeProfitPercent) || (isFutures ? 9 : 2.5);
  return {
    ...rawBot,
    shouldSuggest: true,
    strategy,
    gridCount: Math.max(2, Math.min(24, Number(rawBot.gridCount) || (isFutures ? 6 : 8))),
    takeProfitPercent: tp3,
    stopLossPercent: rawBot.stopLossPercent !== void 0 ? Number(rawBot.stopLossPercent) : isFutures ? 3.6 : 2,
    leverage,
    futuresSide,
    marginType: isFutures ? "ISOLATED" : void 0,
    multiTpEnabled: isFutures ? true : void 0,
    tp1Percent: isFutures ? Number(rawBot.tp1Percent) || Number((tp3 * 0.28).toFixed(1)) : void 0,
    tp2Percent: isFutures ? Number(rawBot.tp2Percent) || Number((tp3 * 0.6).toFixed(1)) : void 0,
    tp3Percent: isFutures ? tp3 : void 0,
    trailingStopEnabled: true,
    trailingStopPercent: Number(rawBot.trailingStopPercent) || (isFutures ? 0.75 : 0.8)
  };
};
var buildDynamicFallbackConfig = (symbol = "BTC/USDT", currentPrice) => {
  const defaultPrices = {
    "BTC/USDT": 73785,
    "ETH/USDT": 2064,
    "SOL/USDT": 83.5,
    "BNB/USDT": 683,
    "XRP/USDT": 1.06,
    "ADA/USDT": 0.18,
    "AVAX/USDT": 8.47,
    "LINK/USDT": 10.4
  };
  const price = currentPrice && currentPrice > 0 ? currentPrice : defaultPrices[symbol] || 100;
  const decimals = price < 1 ? 4 : price < 50 ? 2 : 0;
  return {
    lowerPrice: Number((price * 0.94).toFixed(decimals)),
    upperPrice: Number((price * 1.06).toFixed(decimals)),
    gridCount: 8,
    takeProfitPercent: 3.5,
    stopLossPercent: 2
  };
};
var buildLocalQuantAssistantPayload = (params) => {
  const { message, effectiveLang, tickers, bots, mode, activeBalance, focusPair } = params;
  const zeroTradeBots = bots.filter((b) => Number(b.tradesExecuted || 0) === 0);
  const runningBots = bots.filter((b) => b.status === "RUNNING");
  const topTicker = tickers.find((t) => t.symbol === focusPair) || tickers[0] || { symbol: "BTC/USDT", price: 73785, change24h: -1.06 };
  const cfg = buildDynamicFallbackConfig(topTicker.symbol, Number(topTicker.price));
  const msgLower = message.toLowerCase();
  const wantsBot = /grid|dca|rsi|macd|bot|strategy|setup|deploy|futures|algo|algorithm|leverage|long|short|scalp|squeeze|உத்தி|பாட்|அல்காரிதம்|பியூச்சர்ஸ்|අදහස|බොට්/i.test(msgLower) || zeroTradeBots.length > 0;
  const wantsFutures = /futures|algo|algorithm|leverage|long|short|perp|squeeze|funding|liquidation|oi|பியூச்சர்ஸ்|அல்காரிதம்/i.test(msgLower);
  const priceNum = Number(topTicker.price) || 100;
  const decimals = priceNum < 1 ? 4 : priceNum < 50 ? 2 : 0;
  const futLower = Number((priceNum * 0.95).toFixed(decimals));
  const futUpper = Number((priceNum * 1.05).toFixed(decimals));
  const futSide = topTicker.change24h >= 1.5 ? "LONG" : topTicker.change24h <= -1.5 ? "SHORT" : void 0;
  const botListText = bots.length > 0 ? bots.slice(0, 4).map((b) => `\u2022 ${b.name} (${b.pair}, ${b.strategy}, ${b.status}, ${b.tradesExecuted || 0} trades, PnL $${Number(b.totalPnL || 0).toFixed(2)})`).join("\n") : "";
  const replyByLang = wantsFutures ? {
    ta: `Futures Profit Algorithm \u0BAA\u0BB0\u0BBF\u0BA8\u0BCD\u0BA4\u0BC1\u0BB0\u0BC8 (${topTicker.symbol} \xB7 ${mode}):
\u2022 \u0BA8\u0BC7\u0BB0\u0B9F\u0BBF \u0BB5\u0BBF\u0BB2\u0BC8: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? "+" : ""}${topTicker.change24h}%)
\u2022 \u0BAA\u0BB0\u0BBF\u0BA8\u0BCD\u0BA4\u0BC1\u0BB0\u0BC8 \u0B89\u0BA4\u0BCD\u0BA4\u0BBF: [FPA-091] Isolated 3\xD7 Auto-Shield Futures Grid (${futSide || "AUTO"} \u0BA4\u0BBF\u0B9A\u0BC8)
\u2022 \u0BB5\u0BB0\u0BAE\u0BCD\u0BAA\u0BC1: $${futLower.toLocaleString()}\u2013$${futUpper.toLocaleString()} (6 \u0BA8\u0BBF\u0BB2\u0BC8\u0B95\u0BB3\u0BCD)
\u2022 \u0B87\u0BB2\u0B95\u0BCD\u0B95\u0BC1: TP1 +2.5% \xB7 TP2 +5.4% \xB7 TP3 +9.0% | Stop-Loss -3.6% + Early Breakeven.

\u0B95\u0BC0\u0BB4\u0BC7 \u0B89\u0BB3\u0BCD\u0BB3 Apply \u0BAA\u0B9F\u0BCD\u0B9F\u0BA9\u0BC8 \u0B85\u0BB4\u0BC1\u0BA4\u0BCD\u0BA4\u0BBF \u0B89\u0B9F\u0BA9\u0BC7 Deploy \u0B9A\u0BC6\u0BAF\u0BCD\u0BAF\u0BB2\u0BBE\u0BAE\u0BCD, \u0B85\u0BB2\u0BCD\u0BB2\u0BA4\u0BC1 AI Assistant \u0BAA\u0B95\u0BCD\u0B95\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD 100 Futures Profit Algorithms \u0B85\u0BA9\u0BC8\u0BA4\u0BCD\u0BA4\u0BC8\u0BAF\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0BB0\u0BCD\u0B95\u0BCD\u0B95\u0BB2\u0BBE\u0BAE\u0BCD.`,
    si: `Futures Profit Algorithm \u0DB1\u0DD2\u0DBB\u0DCA\u0DAF\u0DDA\u0DC1\u0DBA (${topTicker.symbol} \xB7 ${mode}):
\u2022 \u0DC3\u0DA2\u0DD3\u0DC0\u0DD3 \u0DB8\u0DD2\u0DBD: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? "+" : ""}${topTicker.change24h}%)
\u2022 \u0D8B\u0DB4\u0DCF\u0DBA\u0DB8\u0DCF\u0DBB\u0DCA\u0D9C\u0DBA: [FPA-091] Isolated 3\xD7 Auto-Shield Futures Grid (${futSide || "AUTO"})
\u2022 \u0DB4\u0DBB\u0DCF\u0DC3\u0DBA: $${futLower.toLocaleString()}\u2013$${futUpper.toLocaleString()} (\u0DB8\u0DA7\u0DCA\u0DA7\u0DB8\u0DCA 6)
\u2022 \u0D89\u0DBD\u0D9A\u0DCA\u0D9A: TP1 +2.5% \xB7 TP2 +5.4% \xB7 TP3 +9.0% | SL -3.6% + Breakeven.`,
    en: `Futures Profit Algorithm Recommendation (${topTicker.symbol} \xB7 ${mode}):
\u2022 Live Price: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? "+" : ""}${topTicker.change24h}%)
\u2022 Selected Algorithm: [FPA-091] Isolated 3\xD7 Auto-Shield Futures Grid (${futSide || "AUTO"})
\u2022 Grid Range: $${futLower.toLocaleString()}\u2013$${futUpper.toLocaleString()} (6 levels)
\u2022 Targets: TP1 +2.5% \xB7 TP2 +5.4% \xB7 TP3 +9.0% | SL -3.6% with TP1 Auto-Breakeven.

Click Apply & Deploy below or browse all 100 Futures Profit Algorithms in the AI Assistant workspace.`
  } : {
    ta: `\u0BA4\u0BB1\u0BCD\u0BAA\u0BCB\u0BA4\u0BC8\u0BAF \u0BA8\u0BC7\u0BB0\u0B9F\u0BBF \u0B9A\u0BC1\u0BB0\u0BC1\u0B95\u0BCD\u0B95\u0BAE\u0BCD (${mode} Mode):
\u2022 \u0B87\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1: $${activeBalance.toLocaleString()} USDT
\u2022 \u0B9A\u0BC6\u0BAF\u0BB2\u0BBF\u0BB2\u0BCD \u0B89\u0BB3\u0BCD\u0BB3 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD: ${runningBots.length}/${bots.length} (0 \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD: ${zeroTradeBots.length})
\u2022 ${topTicker.symbol} \u0BB5\u0BBF\u0BB2\u0BC8: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? "+" : ""}${topTicker.change24h}%)${botListText ? `

\u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD:
${botListText}` : ""}

\u0BAA\u0BB0\u0BBF\u0BA8\u0BCD\u0BA4\u0BC1\u0BB0\u0BC8: $${cfg.lowerPrice.toLocaleString()}\u2013$${cfg.upperPrice.toLocaleString()} \u0BB5\u0BB0\u0BAE\u0BCD\u0BAA\u0BBF\u0BB2\u0BCD ${cfg.gridCount} Grid \u0BA8\u0BBF\u0BB2\u0BC8\u0B95\u0BB3\u0BCD (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL) \u0B9A\u0BBF\u0BB1\u0BAA\u0BCD\u0BAA\u0BBE\u0B95 \u0B87\u0BB0\u0BC1\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD.`,
    si: `\u0DC3\u0DA2\u0DD3\u0DC0\u0DD3 \u0D9A\u0DC5\u0DB9 \u0DC3\u0DCF\u0DBB\u0DCF\u0D82\u0DC1\u0DBA (${mode} Mode):
\u2022 \u0DC1\u0DDA\u0DC2\u0DBA: $${activeBalance.toLocaleString()} USDT
\u2022 \u0D9A\u0DCA\u200D\u0DBB\u0DD2\u0DBA\u0DCF\u0DAD\u0DCA\u0DB8\u0D9A \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA: ${runningBots.length}/${bots.length} (0 \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4: ${zeroTradeBots.length})
\u2022 ${topTicker.symbol} \u0DB8\u0DD2\u0DBD: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? "+" : ""}${topTicker.change24h}%)${botListText ? `

\u0D94\u0DB6\u0DDA \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA:
${botListText}` : ""}

\u0DB1\u0DD2\u0DBB\u0DCA\u0DAF\u0DDA\u0DC1\u0DBA: $${cfg.lowerPrice.toLocaleString()}\u2013$${cfg.upperPrice.toLocaleString()} \u0DB4\u0DBB\u0DCF\u0DC3\u0DBA\u0DDA Grid \u0DB8\u0DA7\u0DCA\u0DA7\u0DB8\u0DCA ${cfg.gridCount} (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL) \u0DC3\u0DD4\u0DAF\u0DD4\u0DC3\u0DD4\u0DBA\u0DD2.`,
    en: `Live Portfolio & Market Summary (${mode} Mode):
\u2022 Balance: $${activeBalance.toLocaleString()} USDT
\u2022 Bots: ${runningBots.length}/${bots.length} running (${zeroTradeBots.length} with 0 trades)
\u2022 ${topTicker.symbol}: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? "+" : ""}${topTicker.change24h}% 24h)${botListText ? `

Active Fleet:
${botListText}` : ""}

Recommendation: Deploy ${cfg.gridCount} Grid levels between $${cfg.lowerPrice.toLocaleString()} and $${cfg.upperPrice.toLocaleString()} (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL).`
  };
  return {
    source: "LOCAL_QUANT_ENGINE",
    reply: replyByLang[effectiveLang] || replyByLang.en,
    sentiment: topTicker.change24h >= 0 ? "BULLISH" : topTicker.change24h <= -2 ? "BEARISH" : "NEUTRAL",
    followUpPrompts: effectiveLang === "ta" ? ["3\xD7 Futures Profit Algorithm \u0B85\u0BAE\u0BC8\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BCA\u0B9F\u0BC1", "0 \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BC8 \u0B86\u0BAF\u0BCD\u0BB5\u0BC1 \u0B9A\u0BC6\u0BAF\u0BCD", "Stop-Loss \u0B86\u0BAA\u0BA4\u0BCD\u0BA4\u0BC8 \u0B9A\u0BB0\u0BBF\u0BAA\u0BBE\u0BB0\u0BCD"] : effectiveLang === "si" ? ["3\xD7 Futures Algorithm \u0DC3\u0DD0\u0D9A\u0DC3\u0DD4\u0DB8 \u0DAF\u0DD9\u0DB1\u0DCA\u0DB1", "0 \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA \u0DB4\u0DBB\u0DD3\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1", "Stop-Loss \u0D85\u0DC0\u0DAF\u0DCF\u0DB1\u0DB8 \u0DB4\u0DBB\u0DD3\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1"] : ["Build a 3\xD7 Futures Profit Algorithm", "Audit my 0-trade bots", "Review my portfolio risk"],
    suggestedBot: wantsBot ? wantsFutures ? {
      shouldSuggest: true,
      name: `FPA-091 \xB7 ${topTicker.symbol.split("/")[0]} 3\xD7 Auto-Shield`,
      symbol: topTicker.symbol,
      strategy: "FUTURES_GRID",
      lowerPrice: futLower,
      upperPrice: futUpper,
      gridCount: 6,
      investmentAmount: Math.min(1e3, Math.max(200, Math.round(activeBalance * 0.08) || 300)),
      leverage: 3,
      futuresSide: futSide,
      marginType: "ISOLATED",
      multiTpEnabled: true,
      tp1Percent: 2.5,
      tp2Percent: 5.4,
      tp3Percent: 9,
      takeProfitPercent: 9,
      stopLossPercent: 3.6,
      trailingStopEnabled: true,
      trailingStopPercent: 0.75,
      rationale: `3\xD7 Isolated Futures Grid with TP1/TP2/TP3 scaling & TP1 breakeven shield around $${priceNum.toLocaleString()}.`
    } : {
      shouldSuggest: true,
      name: `AUVYQ ${topTicker.symbol.split("/")[0]} AI Grid`,
      symbol: topTicker.symbol,
      strategy: "GRID",
      lowerPrice: cfg.lowerPrice,
      upperPrice: cfg.upperPrice,
      gridCount: cfg.gridCount,
      investmentAmount: Math.min(2500, Math.max(500, Math.round(activeBalance * 0.1) || 1e3)),
      takeProfitPercent: cfg.takeProfitPercent,
      stopLossPercent: cfg.stopLossPercent,
      rationale: `Balanced ${cfg.gridCount}-level grid around live $${priceNum.toLocaleString()} price.`
    } : { shouldSuggest: false }
  };
};
async function runWithHedgedFailover(params) {
  const hedgeDelayMs = params.hedgeDelayMs ?? 2500;
  return new Promise((resolve, reject) => {
    let settled = false;
    let fallbackStarted = false;
    let pendingErrors = [];
    let hedgeTimer = null;
    const finishSuccess = (result, source) => {
      if (settled) return;
      settled = true;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      resolve({ result, source });
    };
    const startFallback = () => {
      if (settled || fallbackStarted) return;
      fallbackStarted = true;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      params.fallback().then((res) => finishSuccess(res, "GEMINI_3_1_FLASH_LITE")).catch((err) => {
        pendingErrors.push(err);
        if (pendingErrors.length >= 2 && !settled) {
          settled = true;
          reject(err);
        }
      });
    };
    hedgeTimer = setTimeout(() => {
      startFallback();
    }, hedgeDelayMs);
    params.primary().then((res) => finishSuccess(res, "GEMINI_4_HYDROGEN")).catch((err) => {
      const info = extractCleanGeminiError(err);
      if (!info.isTransient) {
        if (!settled) {
          settled = true;
          if (hedgeTimer) clearTimeout(hedgeTimer);
          reject(err);
        }
        return;
      }
      pendingErrors.push(err);
      startFallback();
      if (pendingErrors.length >= 2 && !settled) {
        settled = true;
        if (hedgeTimer) clearTimeout(hedgeTimer);
        reject(err);
      }
    });
  });
}
app.post("/api/ai/analyze-strategy", async (req, res) => {
  try {
    const { symbol = "BTC/USDT", strategyType = "GRID", userNotes, currentPrice, language = "en" } = req.body;
    const targetLanguage = getLanguageLabel(language);
    const ai = getAi();
    if (!ai) {
      const cfg = buildDynamicFallbackConfig(symbol, Number(currentPrice));
      return res.json({
        source: "LOCAL_QUANT_ENGINE",
        analysis: `Quantitative Engine (${symbol} \xB7 ${strategyType}): Price range $${cfg.lowerPrice.toLocaleString()}\u2013$${cfg.upperPrice.toLocaleString()} with ${cfg.gridCount} grid levels, +${cfg.takeProfitPercent}% TP, and -${cfg.stopLossPercent}% SL is balanced for current volatility.`,
        riskRating: "MEDIUM",
        recommendedConfig: cfg
      });
    }
    const prompt = `Analyze a crypto algorithmic trading setup for ${symbol} using strategy "${strategyType}".
Current market price: ${currentPrice ? `$${currentPrice}` : "Latest market rate"}.
Trader notes: "${userNotes || "Optimize for balanced risk-adjusted returns"}".
Respond in ${targetLanguage}. Keep numbers realistic around the current market price.`;
    const runAnalyze = (model, thinkingLevel, timeoutMs) => ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        abortSignal: AbortSignal.timeout(timeoutMs),
        thinkingConfig: { thinkingLevel },
        systemInstruction: `You are AUVYQ AI, an expert quantitative crypto trading strategist. Return concise, practical strategy parameters in ${targetLanguage}.`,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            analysis: {
              type: Type.STRING,
              description: `2-3 sentence quantitative analysis in ${targetLanguage}.`
            },
            riskRating: {
              type: Type.STRING,
              description: "One of LOW, MEDIUM, HIGH"
            },
            recommendedConfig: {
              type: Type.OBJECT,
              properties: {
                lowerPrice: { type: Type.NUMBER },
                upperPrice: { type: Type.NUMBER },
                gridCount: { type: Type.INTEGER },
                takeProfitPercent: { type: Type.NUMBER },
                stopLossPercent: { type: Type.NUMBER }
              }
            }
          }
        }
      }
    });
    const { result: response, source: modelUsed } = await runWithHedgedFailover({
      primary: () => runAnalyze(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW, 14e3),
      fallback: () => runAnalyze(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 14e3),
      hedgeDelayMs: 1200
    });
    const responseText = (response.text ?? "{}").trim();
    const parsed = JSON.parse(responseText);
    return res.json({ source: modelUsed, ...parsed });
  } catch (error) {
    const clean = extractCleanGeminiError(error);
    console.error("Gemini API error (/api/ai/analyze-strategy):", clean.status, clean.message);
    if (clean.isTransient) {
      const { symbol = "BTC/USDT", strategyType = "GRID", currentPrice } = req.body || {};
      const cfg = buildDynamicFallbackConfig(symbol, Number(currentPrice));
      return res.json({
        source: "LOCAL_QUANT_ENGINE",
        analysis: `Quantitative Engine (${symbol} \xB7 ${strategyType}): Price range $${cfg.lowerPrice.toLocaleString()}\u2013$${cfg.upperPrice.toLocaleString()} with ${cfg.gridCount} grid levels, +${cfg.takeProfitPercent}% TP, and -${cfg.stopLossPercent}% SL is balanced for current market volatility.`,
        riskRating: "MEDIUM",
        recommendedConfig: cfg
      });
    }
    return res.status(clean.status).json({
      error: clean.message,
      code: clean.status
    });
  }
});
app.post("/api/ai/assistant", async (req, res) => {
  const { message, history = [], language = "en", context = {}, stream = false } = req.body || {};
  if (!message || typeof message !== "string") {
    return res.status(400).json({ error: "Message is required." });
  }
  const effectiveLang = /[\u0B80-\u0BFF]/.test(message) ? "ta" : /[\u0D80-\u0DFF]/.test(message) ? "si" : language;
  const targetLanguage = getLanguageLabel(effectiveLang);
  const tickers = Array.isArray(context.tickers) ? context.tickers : [];
  const bots = Array.isArray(context.bots) ? context.bots : [];
  const mode = context.mode || "PAPER";
  const activeBalance = Number(context.activeBalance ?? 0);
  const focusPair = context.focusPair;
  const zeroTradeBots = bots.filter((b) => Number(b.tradesExecuted || 0) === 0);
  const runningBots = bots.filter((b) => b.status === "RUNNING");
  const sendSseEvent = (payload) => {
    res.write(`data: ${JSON.stringify(payload)}

`);
  };
  try {
    const ai = getAi();
    if (!ai) {
      const localPayload = buildLocalQuantAssistantPayload({
        message,
        effectiveLang,
        tickers,
        bots,
        mode,
        activeBalance,
        focusPair
      });
      if (stream) {
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        sendSseEvent({ type: "meta", source: localPayload.source });
        sendSseEvent({ type: "chunk", text: localPayload.reply });
        sendSseEvent({ type: "done", ...localPayload });
        return res.end();
      }
      return res.json(localPayload);
    }
    const tickerSummary = tickers.slice(0, 6).map((t) => `${t.symbol}: $${t.price} (${t.change24h >= 0 ? "+" : ""}${t.change24h}%)`).join(" | ");
    const botsSummary = bots.length === 0 ? "None" : bots.slice(0, 8).map(
      (b) => `"${b.name}"[${b.pair},${b.strategy},${b.status},PnL:$${Number(b.totalPnL || 0).toFixed(1)},trades:${b.tradesExecuted || 0}]`
    ).join("; ");
    const normalizedHistory = [];
    if (Array.isArray(history)) {
      for (const item of history.slice(-6)) {
        if (!item || typeof item.content !== "string" || !item.content.trim()) continue;
        const mappedRole = item.role === "user" ? "user" : "model";
        if (normalizedHistory.length === 0 && mappedRole === "model") continue;
        const last = normalizedHistory[normalizedHistory.length - 1];
        if (last && last.role === mappedRole) {
          last.parts[0].text = `${last.parts[0].text}
${item.content.trim()}`;
        } else {
          normalizedHistory.push({
            role: mappedRole,
            parts: [{ text: item.content.trim() }]
          });
        }
      }
      if (normalizedHistory[normalizedHistory.length - 1]?.role === "user") {
        normalizedHistory.pop();
      }
    }
    const defaultPrompts = effectiveLang === "ta" ? ["0 \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BC8 \u0B86\u0BAF\u0BCD\u0BB5\u0BC1 \u0B9A\u0BC6\u0BAF\u0BCD", "\u0B9A\u0BBF\u0BB1\u0BA8\u0BCD\u0BA4 Grid \u0B89\u0BA4\u0BCD\u0BA4\u0BBF \u0B95\u0BCA\u0B9F\u0BC1", "Stop-Loss \u0B86\u0BAA\u0BA4\u0BCD\u0BA4\u0BC8 \u0B9A\u0BB0\u0BBF\u0BAA\u0BBE\u0BB0\u0BCD"] : effectiveLang === "si" ? ["0 \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA \u0DB4\u0DBB\u0DD3\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1", "\u0DC4\u0DDC\u0DB3\u0DB8 Grid \u0D8B\u0DB4\u0DCF\u0DBA\u0DB8\u0DCF\u0DBB\u0DCA\u0D9C\u0DBA \u0DAF\u0DD9\u0DB1\u0DCA\u0DB1", "Stop-Loss \u0D85\u0DC0\u0DAF\u0DCF\u0DB1\u0DB8 \u0DB4\u0DBB\u0DD3\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1"] : ["Audit my 0-trade bots", "Suggest best Grid setup", "Check Stop-Loss risk"];
    if (stream) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      const streamSystemInstruction = `You are the "AUVYQ AI Support Bot", an expert crypto trading & 100 Futures Profit Algorithms architect inside AUVYQ.
LIVE CONTEXT:
- Mode: ${mode} | Balance: $${activeBalance.toLocaleString()} USDT | Focus: ${focusPair || tickers[0]?.symbol || "BTC/USDT"}
- Prices: ${tickerSummary || "BTC/USDT"}
- Bots (${bots.length} total, ${runningBots.length} running, ${zeroTradeBots.length} with 0 trades): ${botsSummary}
- Daily losses: ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3}, Breaker: ${Boolean(context.circuitBreakerTripped)}, Panic: ${Boolean(context.panicSwitchActive)}

RULES:
1. Reply directly in ${targetLanguage} with concise plain text and bullet points (no markdown ** or #). Ground advice in the user's real bots/prices, and support questions across all 100 Futures Profit Algorithms (Trend, Scalping, Breakout, Mean Reversion, SMC Orderflow, Funding Carry, Volatility Adaptive, OI/Liquidation, Multi-TF, Risk-Hedged Grids), Spot strategies, and platform support.
2. When recommending a Futures bot or algorithm, default to ISOLATED margin, 3x leverage (unless user asks 1x\u201310x), and >= 2:1 R:R with Multi-TP (TP1/TP2/TP3) + Trailing SL.
3. At the very end ONLY (after your complete human answer), append a single line in this exact format:
[[AUVYQ_META]]{"sentiment":"BULLISH|BEARISH|NEUTRAL|CAUTION","followUpPrompts":["q1","q2","q3"],"suggestedBot":{"shouldSuggest":false}}[[/AUVYQ_META]]
Set suggestedBot.shouldSuggest to true with {shouldSuggest:true,name,symbol,strategy,lowerPrice,upperPrice,gridCount,investmentAmount,takeProfitPercent,stopLossPercent,leverage,futuresSide,tp1Percent,tp2Percent,tp3Percent,trailingStopPercent,rationale} ONLY if recommending a specific bot setup.
Valid strategy enum values ONLY: GRID | DCA | RSI_MOMENTUM | MACD_CROSS | AI_ADAPTIVE | REAL_SMART_CONFLUENCE | FUTURES_GRID | SCALP.`;
      const startModelStream = async (model, thinkingLevel, timeoutMs) => {
        const chat = ai.chats.create({
          model,
          history: normalizedHistory,
          config: {
            abortSignal: AbortSignal.timeout(timeoutMs),
            thinkingConfig: { thinkingLevel },
            systemInstruction: streamSystemInstruction
          }
        });
        const streamIter = await chat.sendMessageStream({ message });
        const iterator = streamIter[Symbol.asyncIterator]();
        const firstChunk = await iterator.next();
        return { iterator, firstChunk };
      };
      try {
        const { result: streamPack, source: modelUsed } = await runWithHedgedFailover({
          primary: () => startModelStream(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW, 14e3),
          fallback: () => startModelStream(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 14e3),
          hedgeDelayMs: 1200
        });
        sendSseEvent({ type: "meta", source: modelUsed });
        const META_OPEN = "[[AUVYQ_META]]";
        let fullRaw = "";
        let emittedLen = 0;
        const processDelta = (chunkText) => {
          if (!chunkText) return;
          fullRaw += chunkText;
          const metaIdx = fullRaw.indexOf(META_OPEN);
          const safeEnd = metaIdx >= 0 ? metaIdx : Math.max(0, fullRaw.length - (META_OPEN.length - 1));
          if (safeEnd > emittedLen) {
            const visibleSlice = fullRaw.slice(emittedLen, safeEnd);
            emittedLen = safeEnd;
            if (visibleSlice) {
              sendSseEvent({ type: "chunk", text: visibleSlice });
            }
          }
        };
        if (!streamPack.firstChunk.done && streamPack.firstChunk.value?.text) {
          processDelta(streamPack.firstChunk.value.text);
        }
        while (true) {
          const step = await streamPack.iterator.next();
          if (step.done) break;
          if (step.value?.text) {
            processDelta(step.value.text);
          }
        }
        const metaStart = fullRaw.indexOf(META_OPEN);
        const metaEnd = fullRaw.indexOf("[[/AUVYQ_META]]");
        const visibleFinalEnd = metaStart >= 0 ? metaStart : fullRaw.length;
        if (visibleFinalEnd > emittedLen) {
          const tail = fullRaw.slice(emittedLen, visibleFinalEnd);
          if (tail) sendSseEvent({ type: "chunk", text: tail });
        }
        const cleanReply = fullRaw.slice(0, visibleFinalEnd).trim() || "Analysis completed.";
        let parsedMeta = {};
        if (metaStart >= 0) {
          const jsonCandidate = fullRaw.slice(metaStart + META_OPEN.length, metaEnd > metaStart ? metaEnd : void 0).trim();
          try {
            parsedMeta = JSON.parse(jsonCandidate);
          } catch {
            parsedMeta = {};
          }
        }
        sendSseEvent({
          type: "done",
          source: modelUsed,
          reply: cleanReply,
          sentiment: normalizeSentimentEnum(parsedMeta.sentiment),
          followUpPrompts: Array.isArray(parsedMeta.followUpPrompts) && parsedMeta.followUpPrompts.length > 0 ? parsedMeta.followUpPrompts.slice(0, 3) : defaultPrompts,
          suggestedBot: normalizeSuggestedBotPayload(parsedMeta.suggestedBot)
        });
        return res.end();
      } catch (streamErr) {
        const clean = extractCleanGeminiError(streamErr);
        if (clean.isTransient) {
          const localPayload = buildLocalQuantAssistantPayload({
            message,
            effectiveLang,
            tickers,
            bots,
            mode,
            activeBalance,
            focusPair
          });
          sendSseEvent({ type: "meta", source: localPayload.source });
          sendSseEvent({ type: "chunk", text: localPayload.reply });
          sendSseEvent({ type: "done", ...localPayload });
          return res.end();
        }
        sendSseEvent({ type: "error", error: clean.message, code: clean.status });
        return res.end();
      }
    }
    const systemInstruction = `You are the "AUVYQ AI Support Bot", a senior quantitative crypto trading & 100 Futures Profit Algorithms co-pilot built inside AUVYQ.
LIVE CONTEXT:
- Mode: ${mode} | Balance: $${activeBalance.toLocaleString()} USDT
- Tickers: ${tickerSummary || "BTC/USDT"}
- Bots (${bots.length} total, ${runningBots.length} running, ${zeroTradeBots.length} with 0 trades): ${botsSummary}
- Daily losses: ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3}, Breaker: ${Boolean(context.circuitBreakerTripped)}, Panic: ${Boolean(context.panicSwitchActive)}

INSTRUCTIONS:
1. Reply clearly and concisely in ${targetLanguage} with plain-text bullets (no markdown ** or #).
2. Ground your advice in the user's ACTUAL bots, zero-trade bots, balances, mode (${mode}), and live prices. For Futures requests, favor ISOLATED margin, default 3x leverage (1x\u201310x), and >= 2:1 R:R.
3. Populate "suggestedBot" ONLY when recommending a specific bot setup (otherwise shouldSuggest: false).
4. Provide 3 short "followUpPrompts" in ${targetLanguage}.`;
    const assistantSchema = {
      type: Type.OBJECT,
      properties: {
        reply: { type: Type.STRING },
        sentiment: { type: Type.STRING },
        followUpPrompts: { type: Type.ARRAY, items: { type: Type.STRING } },
        suggestedBot: {
          type: Type.OBJECT,
          properties: {
            shouldSuggest: { type: Type.BOOLEAN },
            name: { type: Type.STRING },
            symbol: { type: Type.STRING },
            strategy: { type: Type.STRING },
            lowerPrice: { type: Type.NUMBER },
            upperPrice: { type: Type.NUMBER },
            gridCount: { type: Type.INTEGER },
            investmentAmount: { type: Type.NUMBER },
            takeProfitPercent: { type: Type.NUMBER },
            stopLossPercent: { type: Type.NUMBER },
            leverage: { type: Type.INTEGER },
            futuresSide: { type: Type.STRING },
            tp1Percent: { type: Type.NUMBER },
            tp2Percent: { type: Type.NUMBER },
            tp3Percent: { type: Type.NUMBER },
            trailingStopPercent: { type: Type.NUMBER },
            rationale: { type: Type.STRING }
          }
        }
      }
    };
    const runChat = async (model, thinkingLevel, timeoutMs) => {
      const chat = ai.chats.create({
        model,
        history: normalizedHistory,
        config: {
          abortSignal: AbortSignal.timeout(timeoutMs),
          thinkingConfig: { thinkingLevel },
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: assistantSchema
        }
      });
      return chat.sendMessage({ message });
    };
    try {
      const { result: response, source: modelUsed } = await runWithHedgedFailover({
        primary: () => runChat(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW, 14e3),
        fallback: () => runChat(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 14e3),
        hedgeDelayMs: 1200
      });
      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      return res.json({
        source: modelUsed,
        reply: parsed.reply || "Analysis completed.",
        sentiment: normalizeSentimentEnum(parsed.sentiment),
        followUpPrompts: Array.isArray(parsed.followUpPrompts) && parsed.followUpPrompts.length > 0 ? parsed.followUpPrompts.slice(0, 3) : defaultPrompts,
        suggestedBot: normalizeSuggestedBotPayload(parsed.suggestedBot)
      });
    } catch (chatErr) {
      const clean = extractCleanGeminiError(chatErr);
      if (clean.isTransient) {
        return res.json(
          buildLocalQuantAssistantPayload({
            message,
            effectiveLang,
            tickers,
            bots,
            mode,
            activeBalance,
            focusPair
          })
        );
      }
      throw chatErr;
    }
  } catch (error) {
    const clean = extractCleanGeminiError(error);
    console.error("Gemini API error (/api/ai/assistant):", clean.status, clean.message);
    return res.status(clean.status).json({
      error: clean.message,
      code: clean.status
    });
  }
});
var liveFeedCache = null;
async function getCombinedBinanceTickerMaps() {
  if (liveFeedCache && liveFeedCache.expiresAt > Date.now()) {
    return { spotMap: liveFeedCache.spotMap, futMap: liveFeedCache.futMap };
  }
  const [spotRes, futRes] = await Promise.allSettled([
    fetch("https://api.binance.com/api/v3/ticker/24hr", { signal: AbortSignal.timeout(5e3) }),
    fetch("https://fapi.binance.com/fapi/v1/ticker/24hr", { signal: AbortSignal.timeout(5e3) })
  ]);
  const spotMap = /* @__PURE__ */ new Map();
  const futMap = /* @__PURE__ */ new Map();
  if (spotRes.status === "fulfilled" && spotRes.value.ok) {
    const arr = await spotRes.value.json().catch(() => []);
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (item?.symbol) spotMap.set(item.symbol, item);
      }
    }
  }
  if (futRes.status === "fulfilled" && futRes.value.ok) {
    const arr = await futRes.value.json().catch(() => []);
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (item?.symbol) futMap.set(item.symbol, item);
      }
    }
  }
  if (spotMap.size > 0 || futMap.size > 0) {
    liveFeedCache = { expiresAt: Date.now() + 2500, spotMap, futMap };
  }
  return { spotMap, futMap };
}
app.get("/api/market/live-tickers", async (req, res) => {
  let symbols = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "ADAUSDT", "AVAXUSDT", "LINKUSDT"];
  if (req.query.symbols) {
    try {
      const parsed = typeof req.query.symbols === "string" ? JSON.parse(req.query.symbols) : req.query.symbols;
      if (Array.isArray(parsed) && parsed.length > 0) {
        symbols = parsed.map((s) => s.replace(/[^A-Za-z0-9]/g, "").toUpperCase());
      }
    } catch {
    }
  }
  const uniqueSymbols = Array.from(new Set(symbols));
  const encoded = encodeURIComponent(JSON.stringify(uniqueSymbols));
  const endpoints = [
    `https://api.binance.com/api/v3/ticker/24hr?symbols=${encoded}`,
    `https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${encoded}`
  ];
  for (const url of endpoints) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (response.ok) {
        const data = await response.json();
        return res.json({ success: true, source: "BINANCE_LIVE", timestamp: Date.now(), data });
      }
    } catch {
    }
  }
  try {
    const { spotMap, futMap } = await getCombinedBinanceTickerMaps();
    const resolved = [];
    for (const sym of uniqueSymbols) {
      const match = spotMap.get(sym) || futMap.get(sym);
      if (match) resolved.push(match);
    }
    if (resolved.length > 0) {
      return res.json({ success: true, source: "BINANCE_LIVE", timestamp: Date.now(), data: resolved });
    }
  } catch {
  }
  return res.status(503).json({
    success: false,
    error: "Live Binance market feed temporarily unreachable. Retrying automatically.",
    timestamp: Date.now(),
    data: []
  });
});
var futuresExchangeInfoCache = null;
async function getActiveBinanceFuturesPerps() {
  if (futuresExchangeInfoCache && futuresExchangeInfoCache.expiresAt > Date.now()) {
    return futuresExchangeInfoCache.activePerps;
  }
  const res = await fetch("https://fapi.binance.com/fapi/v1/exchangeInfo", { signal: AbortSignal.timeout(6e3) });
  if (!res.ok) throw new Error(`Binance Futures exchangeInfo status ${res.status}`);
  const json = await res.json();
  const activePerps = /* @__PURE__ */ new Map();
  for (const sym of json?.symbols || []) {
    if (sym?.contractType === "PERPETUAL" && sym?.quoteAsset === "USDT" && sym?.status === "TRADING" && sym?.symbol) {
      activePerps.set(String(sym.symbol).toUpperCase(), {
        baseAsset: String(sym.baseAsset || sym.symbol.replace(/USDT$/, "")).toUpperCase(),
        quoteAsset: "USDT",
        pricePrecision: Number(sym.pricePrecision || 4),
        quantityPrecision: Number(sym.quantityPrecision || 3)
      });
    }
  }
  futuresExchangeInfoCache = { expiresAt: Date.now() + 3e5, activePerps };
  return activePerps;
}
app.get("/api/market/futures-scanner", async (req, res) => {
  const limit = Math.max(1, Math.min(24, Number(req.query.limit) || 12));
  const minVolume = Math.max(5e6, Number(req.query.minVolume) || 2e7);
  const excludedBases = /* @__PURE__ */ new Set(["USDC", "FDUSD", "TUSD", "BUSD", "USDE", "EUR"]);
  try {
    const [activePerps, tickerRes, premiumRes] = await Promise.all([
      getActiveBinanceFuturesPerps(),
      fetch("https://fapi.binance.com/fapi/v1/ticker/24hr", { signal: AbortSignal.timeout(6500) }),
      fetch("https://fapi.binance.com/fapi/v1/premiumIndex", { signal: AbortSignal.timeout(5500) }).catch(() => null)
    ]);
    if (!tickerRes.ok) {
      return res.status(502).json({ success: false, error: `Binance Futures ticker error ${tickerRes.status}`, data: [] });
    }
    const rawTickers = await tickerRes.json();
    const fundingMap = /* @__PURE__ */ new Map();
    if (premiumRes && premiumRes.ok) {
      const rawPremium = await premiumRes.json().catch(() => []);
      if (Array.isArray(rawPremium)) {
        for (const p of rawPremium) {
          if (p?.symbol) {
            fundingMap.set(String(p.symbol).toUpperCase(), {
              markPrice: parseFloat(p.markPrice || "0"),
              fundingRatePct: parseFloat(p.lastFundingRate || "0") * 100
            });
          }
        }
      }
    }
    const scored = [];
    for (const item of rawTickers) {
      const sym = String(item?.symbol || "").toUpperCase();
      const perpMeta = activePerps.get(sym);
      if (!perpMeta) continue;
      if (excludedBases.has(perpMeta.baseAsset)) continue;
      const price = parseFloat(item.lastPrice);
      const high24h = parseFloat(item.highPrice);
      const low24h = parseFloat(item.lowPrice);
      const change24h = parseFloat(item.priceChangePercent);
      const volume24h = parseFloat(item.quoteVolume);
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(high24h) || !Number.isFinite(low24h) || high24h <= low24h || low24h <= 0 || !Number.isFinite(volume24h) || volume24h < minVolume) {
        continue;
      }
      const volatilityPct = (high24h - low24h) / low24h * 100;
      const rangePositionPct = (price - low24h) / (high24h - low24h) * 100;
      if (volatilityPct < 1.2 || volatilityPct > 18) continue;
      if (change24h < -12 || change24h > 15) continue;
      const fundingInfo = fundingMap.get(sym);
      const markPrice = fundingInfo?.markPrice && fundingInfo.markPrice > 0 ? fundingInfo.markPrice : price;
      const fundingRatePct = fundingInfo?.fundingRatePct ?? 0;
      if (Math.abs(fundingRatePct) > 0.12) continue;
      const isConfirmedUptrend = change24h >= 1.2 && change24h <= 12 && rangePositionPct >= 45 && rangePositionPct <= 84;
      const volSweetSpot = Math.max(0, 26 - Math.abs(volatilityPct - 7.5) * 2);
      const trendZoneScore = isConfirmedUptrend && rangePositionPct >= 50 && rangePositionPct <= 80 ? 34 : rangePositionPct >= 42 && rangePositionPct <= 84 && change24h > 0 ? 27 : rangePositionPct >= 18 && rangePositionPct <= 55 ? 18 : 8;
      const liquidityScore = Math.min(22, Math.log10(Math.max(1, volume24h / 1e6)) * 7.8);
      const momentumBonus = change24h >= 1.5 && change24h <= 10 ? 18 : change24h >= 0.5 && change24h < 1.5 ? 13 : change24h <= -2.5 && rangePositionPct <= 35 ? 11 : 3;
      const fundingBonus = Math.abs(fundingRatePct) <= 0.03 ? 4 : 0;
      const score = Math.max(35, Math.min(99, Math.round(volSweetSpot + trendZoneScore + liquidityScore + momentumBonus + fundingBonus)));
      const isHealthyShortTrend = change24h <= -2 && change24h >= -12 && rangePositionPct >= 18 && rangePositionPct <= 58;
      const recommendedSide = isConfirmedUptrend ? "LONG" : isHealthyShortTrend ? "SHORT" : volatilityPct >= 4 && rangePositionPct >= 30 && rangePositionPct <= 70 ? "NEUTRAL" : "LONG";
      const recommendedLeverage = volatilityPct >= 12 ? 2 : 3;
      const decimals = Math.min(8, Math.max(2, perpMeta.pricePrecision || (price < 1e-3 ? 8 : price < 0.1 ? 6 : price < 10 ? 4 : 2)));
      const lowerPrice = Number((price * 0.96).toFixed(decimals));
      const upperPrice = Number((price * 1.04).toFixed(decimals));
      const reason = isConfirmedUptrend ? `Perp Uptrend (+${change24h.toFixed(1)}% 24h \xB7 $${Math.round(volume24h / 1e6)}M Perp Vol \xB7 Funding ${fundingRatePct >= 0 ? "+" : ""}${fundingRatePct.toFixed(4)}%)` : isHealthyShortTrend ? `Perp Downtrend SHORT Bias (${change24h.toFixed(1)}% 24h \xB7 $${Math.round(volume24h / 1e6)}M Perp Vol \xB7 Funding ${fundingRatePct >= 0 ? "+" : ""}${fundingRatePct.toFixed(4)}%)` : `Active USD-M Perp (${volatilityPct.toFixed(1)}% swing \xB7 $${Math.round(volume24h / 1e6)}M Vol \xB7 Funding ${fundingRatePct >= 0 ? "+" : ""}${fundingRatePct.toFixed(4)}%)`;
      scored.push({
        symbol: `${perpMeta.baseAsset}/USDT`,
        contractSymbol: sym,
        name: `${perpMeta.baseAsset} Perp`,
        baseAsset: perpMeta.baseAsset,
        quoteAsset: "USDT",
        price: Number(price.toFixed(decimals)),
        markPrice: Number(markPrice.toFixed(decimals)),
        change24h: Number(change24h.toFixed(2)),
        high24h: Number(high24h.toFixed(decimals)),
        low24h: Number(low24h.toFixed(decimals)),
        volume24h,
        volatilityPct: Number(volatilityPct.toFixed(2)),
        rangePositionPct: Number(rangePositionPct.toFixed(1)),
        fundingRatePct: Number(fundingRatePct.toFixed(4)),
        score,
        isUptrend: isConfirmedUptrend,
        recommendedSide,
        recommendedLeverage,
        lowerPrice,
        upperPrice,
        gridCount: 6,
        takeProfitPercent: 10,
        stopLossPercent: 4,
        tp1Percent: 3,
        tp2Percent: 6,
        tp3Percent: 10,
        reason,
        source: "BINANCE_FUTURES_SCANNER"
      });
    }
    scored.sort((a, b) => b.score - a.score);
    const uptrendCount = scored.filter((item) => item.isUptrend).length;
    return res.json({
      success: true,
      source: "BINANCE_FUTURES_SCANNER",
      scannedContracts: activePerps.size,
      uptrendCount,
      timestamp: Date.now(),
      data: scored.slice(0, limit)
    });
  } catch (err) {
    return res.status(503).json({
      success: false,
      error: err?.message || "Binance USD-M Futures scanner temporarily unavailable.",
      data: []
    });
  }
});
app.get("/api/market/spot-scanner", async (req, res) => {
  const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 12));
  const minVolume = Math.max(1e6, Number(req.query.minVolume) || 15e6);
  const excludedBases = /* @__PURE__ */ new Set([
    "USDC",
    "FDUSD",
    "TUSD",
    "USDP",
    "DAI",
    "BUSD",
    "USD1",
    "USDE",
    "PYUSD",
    "EUR",
    "AEUR",
    "EURI",
    "GBP",
    "AUD",
    "TRY",
    "BRL",
    "UST",
    "USTC",
    "PAXG",
    "XAUT",
    "WBTC",
    "BETH"
  ]);
  const endpoints = [
    "https://api.binance.com/api/v3/ticker/24hr",
    "https://data-api.binance.vision/api/v3/ticker/24hr"
  ];
  for (const url of endpoints) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(7e3) });
      if (!response.ok) continue;
      const rawList = await response.json();
      if (!Array.isArray(rawList)) continue;
      const scored = [];
      for (const item of rawList) {
        const rawSym = String(item?.symbol || "");
        if (!rawSym.endsWith("USDT") || rawSym.length <= 4) continue;
        const base = rawSym.slice(0, -4);
        if (excludedBases.has(base) || /(UP|DOWN|BULL|BEAR)$/.test(base)) {
          continue;
        }
        const price = parseFloat(item.lastPrice);
        const high24h = parseFloat(item.highPrice);
        const low24h = parseFloat(item.lowPrice);
        const change24h = parseFloat(item.priceChangePercent);
        const volume24h = parseFloat(item.quoteVolume);
        if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(high24h) || !Number.isFinite(low24h) || high24h <= low24h || low24h <= 0 || !Number.isFinite(volume24h) || volume24h < minVolume) {
          continue;
        }
        const volatilityPct = (high24h - low24h) / low24h * 100;
        const rangePositionPct = (price - low24h) / (high24h - low24h) * 100;
        if (volatilityPct < 1 || volatilityPct > 22) continue;
        if (change24h < -10 || change24h > 18) continue;
        const isConfirmedUptrend = change24h >= 1.2 && change24h <= 10.5 && rangePositionPct >= 42 && rangePositionPct <= 84;
        const volSweetSpot = Math.max(0, 26 - Math.abs(volatilityPct - 6.5) * 2.2);
        const trendZoneScore = isConfirmedUptrend && rangePositionPct >= 45 && rangePositionPct <= 78 ? 34 : rangePositionPct >= 40 && rangePositionPct <= 84 && change24h > 0 ? 27 : rangePositionPct >= 20 && rangePositionPct <= 55 ? 20 : 8;
        const liquidityScore = Math.min(22, Math.log10(Math.max(1, volume24h / 1e6)) * 8.5);
        const momentumBonus = change24h >= 1.5 && change24h <= 9.5 ? 18 : change24h >= 0.5 && change24h < 1.5 ? 13 : change24h >= -2.5 && change24h < 0.5 ? 7 : 1;
        const overextensionPenalty = change24h > 11 || rangePositionPct > 86 ? 14 : change24h < -6 && rangePositionPct < 20 ? 10 : 0;
        const score = Math.max(
          35,
          Math.min(99, Math.round(volSweetSpot + trendZoneScore + liquidityScore + momentumBonus - overextensionPenalty))
        );
        let recommendedStrategy = "REAL_SMART_CONFLUENCE";
        let reason = `High liquidity ($${Math.round(volume24h / 1e6)}M vol) & ${volatilityPct.toFixed(1)}% active intraday swing`;
        if (isConfirmedUptrend && change24h >= 3) {
          recommendedStrategy = "MACD_CROSS";
          reason = `Strong Uptrend (+${change24h.toFixed(1)}% 24h \xB7 ${rangePositionPct.toFixed(0)}% upper band \xB7 $${Math.round(volume24h / 1e6)}M vol) \u2014 Trend Follow`;
        } else if (isConfirmedUptrend) {
          recommendedStrategy = "REAL_SMART_CONFLUENCE";
          reason = `Confirmed Uptrend (+${change24h.toFixed(1)}% 24h \xB7 ${rangePositionPct.toFixed(0)}% of 24h band \xB7 $${Math.round(volume24h / 1e6)}M vol)`;
        } else if (volatilityPct >= 3.2 && rangePositionPct >= 22 && rangePositionPct <= 70 && Math.abs(change24h) <= 4.5) {
          recommendedStrategy = "GRID";
          reason = `Ideal ${volatilityPct.toFixed(1)}% oscillating range (${rangePositionPct.toFixed(0)}% of 24h band) for fast Grid fills`;
        } else if (change24h <= -2.5 && rangePositionPct <= 35) {
          recommendedStrategy = "DCA";
          reason = `Pullback near 24h support (${change24h.toFixed(1)}%, $${Math.round(volume24h / 1e6)}M vol) favors DCA accumulation`;
        } else if (rangePositionPct <= 32) {
          recommendedStrategy = "RSI_MOMENTUM";
          reason = `Oversold lower band (${rangePositionPct.toFixed(0)}% of 24h range) primed for rebound bounce`;
        }
        const decimals = price < 1e-3 ? 8 : price < 0.1 ? 6 : price < 10 ? 4 : 2;
        const lowerPrice = Number((price * 0.965).toFixed(decimals));
        const upperPrice = Number((price * 1.035).toFixed(decimals));
        scored.push({
          symbol: `${base}/USDT`,
          name: base,
          baseAsset: base,
          quoteAsset: "USDT",
          price: Number(price.toFixed(decimals)),
          change24h: Number(change24h.toFixed(2)),
          high24h: Number(high24h.toFixed(decimals)),
          low24h: Number(low24h.toFixed(decimals)),
          volume24h,
          volatilityPct: Number(volatilityPct.toFixed(2)),
          rangePositionPct: Number(rangePositionPct.toFixed(1)),
          score,
          isUptrend: isConfirmedUptrend,
          recommendedStrategy,
          lowerPrice,
          upperPrice,
          gridCount: 8,
          takeProfitPercent: 2.5,
          stopLossPercent: 0,
          reason,
          source: "BINANCE_SPOT_SCANNER"
        });
      }
      scored.sort((a, b) => b.score - a.score);
      const uptrendCount = scored.filter((item) => item.isUptrend).length;
      return res.json({
        success: true,
        source: "BINANCE_SPOT_SCANNER",
        scannedPairs: rawList.length,
        uptrendCount,
        timestamp: Date.now(),
        data: scored.slice(0, limit)
      });
    } catch {
    }
  }
  return res.status(503).json({
    success: false,
    error: "Binance Spot scanner temporarily unavailable.",
    data: []
  });
});
var allPairsCache = {};
app.get("/api/market/all-pairs", async (req, res) => {
  const marketType = String(req.query.marketType || "SPOT").toUpperCase() === "FUTURES" ? "FUTURES" : "SPOT";
  const q = String(req.query.q || "").trim().toUpperCase();
  const limit = Math.max(1, Math.min(1500, Number(req.query.limit) || 600));
  const formatSymbolParts = (rawSym) => {
    const quotes = ["USDT", "FDUSD", "USDC", "BUSD", "BTC", "ETH", "BNB", "EUR", "TRY"];
    for (const quote of quotes) {
      if (rawSym.length > quote.length && rawSym.endsWith(quote)) {
        const base = rawSym.slice(0, -quote.length);
        return { symbol: `${base}/${quote}`, baseAsset: base, quoteAsset: quote };
      }
    }
    return null;
  };
  let cached = allPairsCache[marketType];
  if (!cached || Date.now() - cached.timestamp > 3e4) {
    const endpoints = marketType === "FUTURES" ? ["https://fapi.binance.com/fapi/v1/ticker/24hr"] : [
      "https://api.binance.com/api/v3/ticker/24hr",
      "https://data-api.binance.vision/api/v3/ticker/24hr"
    ];
    for (const url of endpoints) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(7e3) });
        if (!response.ok) continue;
        const rawList = await response.json();
        if (!Array.isArray(rawList)) continue;
        const parsed = [];
        for (const item of rawList) {
          const rawSym = String(item?.symbol || "");
          const parts = formatSymbolParts(rawSym);
          if (!parts) continue;
          const price = parseFloat(item.lastPrice || "0");
          const volume24h = parseFloat(item.quoteVolume || "0");
          if (!Number.isFinite(price) || price <= 0) continue;
          if (!Number.isFinite(volume24h) || volume24h < 5e3) continue;
          const change24h = parseFloat(item.priceChangePercent || "0");
          const high24h = parseFloat(item.highPrice || "0") || price;
          const low24h = parseFloat(item.lowPrice || "0") || price;
          const decimals = price < 1e-3 ? 8 : price < 0.1 ? 6 : price < 10 ? 4 : 2;
          const pRounded = Number(price.toFixed(decimals));
          parsed.push({
            symbol: parts.symbol,
            name: marketType === "FUTURES" ? `${parts.baseAsset} Perp` : parts.baseAsset,
            baseAsset: parts.baseAsset,
            quoteAsset: parts.quoteAsset,
            price: pRounded,
            change24h: Number((Number.isFinite(change24h) ? change24h : 0).toFixed(2)),
            high24h: Number(high24h.toFixed(decimals)),
            low24h: Number(low24h.toFixed(decimals)),
            volume24h,
            sparkline: [pRounded, pRounded, pRounded, pRounded, pRounded]
          });
        }
        parsed.sort((a, b) => {
          const aUsdt = a.quoteAsset === "USDT" ? 1 : 0;
          const bUsdt = b.quoteAsset === "USDT" ? 1 : 0;
          if (aUsdt !== bUsdt) return bUsdt - aUsdt;
          return b.volume24h - a.volume24h;
        });
        cached = {
          timestamp: Date.now(),
          pairs: parsed,
          source: marketType === "FUTURES" ? "BINANCE_FUTURES_LIVE" : "BINANCE_SPOT_LIVE"
        };
        allPairsCache[marketType] = cached;
        break;
      } catch {
      }
    }
  }
  if (!cached) {
    return res.status(503).json({
      success: false,
      error: `Binance ${marketType} catalog temporarily unavailable.`,
      totalPairs: 0,
      data: []
    });
  }
  let list = cached.pairs;
  if (q) {
    const normQ = q.replace(/[^A-Z0-9]/g, "");
    list = list.filter(
      (p) => p.symbol.includes(q) || p.baseAsset.includes(normQ) || p.symbol.replace("/", "").includes(normQ)
    );
  } else {
    const usdtOnly = list.filter((p) => p.quoteAsset === "USDT");
    if (usdtOnly.length >= 20) list = usdtOnly;
  }
  return res.json({
    success: true,
    source: cached.source,
    marketType,
    totalPairs: list.length,
    data: list.slice(0, limit)
  });
});
app.get("/api/market/validate-pair", async (req, res) => {
  try {
    const rawSymbol = req.query.symbol || "";
    if (!rawSymbol) {
      return res.status(400).json({ success: false, error: "Symbol parameter required" });
    }
    let cleanSymbol = rawSymbol.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const quoteSuffixes = ["USDT", "FDUSD", "USDC", "BUSD", "EUR", "BTC", "ETH"];
    const hasQuotePair = quoteSuffixes.some(
      (q) => cleanSymbol.length > q.length && cleanSymbol.endsWith(q)
    );
    if (!hasQuotePair) {
      cleanSymbol = `${cleanSymbol}USDT`;
    }
    const response = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${cleanSymbol}`, {
      signal: AbortSignal.timeout(4e3)
    });
    if (response.ok) {
      const data = await response.json();
      return res.json({
        success: true,
        source: "BINANCE_LIVE",
        data: {
          symbol: cleanSymbol,
          lastPrice: data.lastPrice,
          priceChangePercent: data.priceChangePercent,
          highPrice: data.highPrice,
          lowPrice: data.lowPrice,
          quoteVolume: data.quoteVolume,
          volume: data.volume,
          openPrice: data.openPrice
        }
      });
    }
    const errJson = await response.json().catch(() => ({}));
    return res.status(404).json({
      success: false,
      error: `Binance pair ${cleanSymbol} not found. Please verify the symbol.`,
      upstream: errJson
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});
var BINANCE_VALID_INTERVALS = /* @__PURE__ */ new Set([
  "1s",
  "1m",
  "3m",
  "5m",
  "15m",
  "30m",
  "1h",
  "2h",
  "4h",
  "6h",
  "8h",
  "12h",
  "1d",
  "3d",
  "1w",
  "1M"
]);
var BINANCE_INTERVAL_ALIASES = {
  "2m": "1m",
  "1y": "1M",
  "1Y": "1M",
  "1D": "1d",
  "3D": "3d",
  "1W": "1w",
  "1H": "1h",
  "2H": "2h",
  "4H": "4h",
  "6H": "6h",
  "8H": "8h",
  "12H": "12h"
};
app.get("/api/market/klines", async (req, res) => {
  try {
    const symbolParam = req.query.symbol || "BTCUSDT";
    const intervalParam = (req.query.interval || "1h").trim();
    const rawLimit = parseInt(req.query.limit || "40", 10);
    const safeLimit = Number.isFinite(rawLimit) ? Math.min(1e3, Math.max(1, rawLimit)) : 40;
    let cleanSymbol = symbolParam.replace(/[^A-Za-z0-9]/g, "").toUpperCase() || "BTCUSDT";
    const quoteSuffixes = ["USDT", "FDUSD", "USDC", "BUSD", "EUR", "BTC", "ETH"];
    const hasQuotePair = quoteSuffixes.some(
      (q) => cleanSymbol.length > q.length && cleanSymbol.endsWith(q)
    );
    if (!hasQuotePair) {
      cleanSymbol = `${cleanSymbol}USDT`;
    }
    const mappedInterval = BINANCE_INTERVAL_ALIASES[intervalParam] || intervalParam;
    const cleanInterval = BINANCE_VALID_INTERVALS.has(mappedInterval) ? mappedInterval : BINANCE_VALID_INTERVALS.has(mappedInterval.toLowerCase()) ? mappedInterval.toLowerCase() : "1h";
    const marketTypeParam = String(req.query.marketType || "SPOT").toUpperCase();
    const futuresKlineUrl = `https://fapi.binance.com/fapi/v1/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${safeLimit}`;
    const klineEndpoints = marketTypeParam === "FUTURES" ? [
      futuresKlineUrl,
      `https://api.binance.com/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${safeLimit}`
    ] : [
      `https://api.binance.com/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${safeLimit}`,
      `https://data-api.binance.vision/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${safeLimit}`,
      futuresKlineUrl
    ];
    let lastStatus = 502;
    let lastErrBody = {};
    for (const url of klineEndpoints) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(4500) });
        if (response.ok) {
          const rawKlines = await response.json();
          const candles = rawKlines.map((item) => ({
            timestamp: Number(item[0]),
            open: parseFloat(item[1]),
            high: parseFloat(item[2]),
            low: parseFloat(item[3]),
            close: parseFloat(item[4]),
            volume: parseFloat(item[5])
          }));
          return res.json({ success: true, source: "BINANCE_LIVE", symbol: cleanSymbol, interval: cleanInterval, candles });
        }
        lastStatus = response.status;
        lastErrBody = await response.json().catch(() => ({}));
      } catch {
      }
    }
    return res.status(lastStatus >= 400 && lastStatus < 500 ? 400 : 502).json({
      success: false,
      error: lastErrBody?.msg || `Binance klines response status: ${lastStatus}`,
      candles: []
    });
  } catch (err) {
    console.warn("Binance klines fetch warning:", err.message);
    res.status(502).json({ success: false, error: err.message, candles: [] });
  }
});
var binaryKlineCache = /* @__PURE__ */ new Map();
var BINARY_SYMBOL_PROVIDERS = {
  EURUSD: { yahoo: "EURUSD=X", kraken: "EURUSD", binance: "EURUSDT", decimals: 5 },
  GBPUSD: { yahoo: "GBPUSD=X", kraken: "GBPUSD", decimals: 5 },
  USDJPY: { yahoo: "JPY=X", kraken: "USDJPY", decimals: 3 },
  AUDCAD: { yahoo: "AUDCAD=X", decimals: 5 },
  EURGBP: { yahoo: "EURGBP=X", kraken: "EURGBP", decimals: 5 },
  CHFJPY: { yahoo: "CHFJPY=X", decimals: 3 },
  GBPJPY: { yahoo: "GBPJPY=X", decimals: 3 },
  XAUUSD: { yahoo: "GC=F", kraken: "PAXGUSD", binance: "PAXGUSDT", decimals: 2 },
  GOLD: { yahoo: "GC=F", kraken: "PAXGUSD", binance: "PAXGUSDT", decimals: 2 },
  BTCUSDT: { binance: "BTCUSDT", kraken: "XBTUSD", yahoo: "BTC-USD", decimals: 2 },
  BTCUSD: { binance: "BTCUSDT", kraken: "XBTUSD", yahoo: "BTC-USD", decimals: 2 },
  ETHUSDT: { binance: "ETHUSDT", kraken: "ETHUSD", yahoo: "ETH-USD", decimals: 2 }
};
function resolveBinaryCanonicalKey(rawSymbol) {
  const upper = (rawSymbol || "EUR/USD").replace(/\(OTC\)/gi, "").replace(/\bOTC\b/gi, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (upper.startsWith("GOLD")) return "GOLD";
  return upper || "EURUSD";
}
async function fetchRealBinaryCandles(rawSymbol, interval = "1m", limit = 80) {
  const key = resolveBinaryCanonicalKey(rawSymbol);
  const cacheKey = `${key}:${interval}:${limit}`;
  const cached = binaryKlineCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }
  const mapping = BINARY_SYMBOL_PROVIDERS[key] || {
    binance: key.endsWith("USDT") ? key : `${key}USDT`,
    decimals: 4
  };
  const isCryptoPrimary = key === "BTCUSDT" || key === "BTCUSD" || key === "ETHUSDT";
  const tryBinance = async () => {
    if (!mapping.binance) return null;
    const urls = [
      `https://data-api.binance.vision/api/v3/klines?symbol=${mapping.binance}&interval=${interval}&limit=${limit}`,
      `https://api.binance.com/api/v3/klines?symbol=${mapping.binance}&interval=${interval}&limit=${limit}`
    ];
    for (const url of urls) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(4e3) });
        if (!r.ok) continue;
        const rows = await r.json();
        if (!Array.isArray(rows) || rows.length === 0) continue;
        const candles = rows.map((row) => ({
          timestamp: Number(row[0]),
          open: parseFloat(row[1]),
          high: parseFloat(row[2]),
          low: parseFloat(row[3]),
          close: parseFloat(row[4]),
          volume: parseFloat(row[5])
        }));
        const livePrice = candles[candles.length - 1]?.close || 0;
        if (livePrice > 0) {
          return {
            success: true,
            source: "BINANCE_LIVE",
            symbol: key,
            interval,
            livePrice,
            candles
          };
        }
      } catch {
      }
    }
    return null;
  };
  const tryYahoo = async () => {
    if (!mapping.yahoo) return null;
    try {
      const range = interval === "1m" ? "1d" : "5d";
      const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(mapping.yahoo)}?interval=${interval}&range=${range}`;
      const r = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; AUVYQ/1.0)" },
        signal: AbortSignal.timeout(4500)
      });
      if (!r.ok) return null;
      const json = await r.json();
      const result = json?.chart?.result?.[0];
      const timestamps = result?.timestamp || [];
      const quote = result?.indicators?.quote?.[0];
      if (!timestamps.length || !quote) return null;
      const candles = [];
      for (let i = 0; i < timestamps.length; i++) {
        const o = quote.open?.[i];
        const h = quote.high?.[i];
        const l = quote.low?.[i];
        const c = quote.close?.[i];
        const v = quote.volume?.[i] ?? 0;
        if (Number.isFinite(o) && Number.isFinite(h) && Number.isFinite(l) && Number.isFinite(c) && o > 0 && c > 0) {
          candles.push({
            timestamp: timestamps[i] * 1e3,
            open: Number(o),
            high: Number(h),
            low: Number(l),
            close: Number(c),
            volume: Number.isFinite(v) ? Number(v) : 1
          });
        }
      }
      if (candles.length === 0) return null;
      const sliced = candles.slice(-limit);
      const metaPx = Number(result?.meta?.regularMarketPrice);
      const livePrice = Number.isFinite(metaPx) && metaPx > 0 ? metaPx : sliced[sliced.length - 1].close;
      const lastCandle = sliced[sliced.length - 1];
      if (lastCandle && livePrice > 0) {
        lastCandle.close = livePrice;
        lastCandle.high = Math.max(lastCandle.high, livePrice);
        lastCandle.low = Math.min(lastCandle.low, livePrice);
      }
      return {
        success: true,
        source: "YAHOO_FX_LIVE",
        symbol: key,
        interval,
        livePrice,
        candles: sliced
      };
    } catch {
      return null;
    }
  };
  const tryKraken = async () => {
    if (!mapping.kraken) return null;
    try {
      const kInterval = interval === "5m" ? 5 : interval === "15m" ? 15 : 1;
      const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(mapping.kraken)}&interval=${kInterval}`;
      const r = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!r.ok) return null;
      const json = await r.json();
      const resultObj = json?.result;
      if (!resultObj) return null;
      const pairKey = Object.keys(resultObj).find((k) => k !== "last");
      if (!pairKey || !Array.isArray(resultObj[pairKey])) return null;
      const rows = resultObj[pairKey].slice(-limit);
      const candles = rows.map((row) => ({
        timestamp: Number(row[0]) * 1e3,
        open: parseFloat(row[1]),
        high: parseFloat(row[2]),
        low: parseFloat(row[3]),
        close: parseFloat(row[4]),
        volume: parseFloat(row[6] ?? "1")
      })).filter((c) => Number.isFinite(c.open) && Number.isFinite(c.close) && c.close > 0);
      if (candles.length === 0) return null;
      return {
        success: true,
        source: "KRAKEN_FX_LIVE",
        symbol: key,
        interval,
        livePrice: candles[candles.length - 1].close,
        candles
      };
    } catch {
      return null;
    }
  };
  const payload = isCryptoPrimary ? await tryBinance() || await tryKraken() || await tryYahoo() : await tryKraken() || await tryBinance() || await tryYahoo();
  if (payload) {
    binaryKlineCache.set(cacheKey, { expiresAt: Date.now() + 2500, payload });
    return payload;
  }
  return {
    success: false,
    source: "UNAVAILABLE",
    symbol: key,
    interval,
    livePrice: 0,
    candles: []
  };
}
app.get("/api/market/binary-klines", async (req, res) => {
  try {
    const symbolParam = String(req.query.symbol || "EUR/USD (OTC)");
    const rawInterval = String(req.query.interval || "1m");
    const interval = rawInterval === "5m" ? "5m" : rawInterval === "15m" ? "15m" : "1m";
    const rawLimit = parseInt(String(req.query.limit || "80"), 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(180, Math.max(20, rawLimit)) : 80;
    const result = await fetchRealBinaryCandles(symbolParam, interval, limit);
    if (result.success) {
      return res.json(result);
    }
    return res.status(503).json({
      success: false,
      source: "UNAVAILABLE",
      error: `Real live feed unavailable for ${symbolParam}`,
      candles: [],
      livePrice: 0
    });
  } catch (err) {
    return res.status(500).json({ success: false, source: "UNAVAILABLE", error: err.message, candles: [], livePrice: 0 });
  }
});
app.get("/api/market/binary-prices", async (req, res) => {
  try {
    const rawSymbols = String(req.query.symbols || "EUR/USD,GBP/USD,USD/JPY,AUD/CAD,XAU/USD,BTC/USDT");
    const list = rawSymbols.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12);
    const results = await Promise.all(
      list.map(async (sym) => {
        const data = await fetchRealBinaryCandles(sym, "1m", 2);
        return [sym, { price: data.livePrice, source: data.source, timestamp: Date.now() }];
      })
    );
    const prices = {};
    for (const [sym, info] of results) {
      if (info.price > 0) {
        prices[sym] = info;
      }
    }
    return res.json({ success: true, prices });
  } catch (err) {
    return res.status(500).json({ success: false, prices: {}, error: err.message });
  }
});
function normalizeBinancePair(rawSymbol = "BTCUSDT") {
  let clean = rawSymbol.replace(/[^A-Za-z0-9]/g, "").toUpperCase() || "BTCUSDT";
  const quoteSuffixes = ["USDT", "FDUSD", "USDC", "BUSD", "EUR", "BTC", "ETH"];
  const hasQuote = quoteSuffixes.some((q) => clean.length > q.length && clean.endsWith(q));
  if (!hasQuote) clean = `${clean}USDT`;
  return clean;
}
app.get("/api/market/orderbook", async (req, res) => {
  try {
    const cleanSymbol = normalizeBinancePair(req.query.symbol || "BTCUSDT");
    const limit = Math.min(100, Math.max(5, parseInt(req.query.limit || "20", 10) || 20));
    const marketTypeParam = String(req.query.marketType || "SPOT").toUpperCase();
    const futuresDepthUrl = `https://fapi.binance.com/fapi/v1/depth?symbol=${cleanSymbol}&limit=${limit}`;
    const endpoints = marketTypeParam === "FUTURES" ? [futuresDepthUrl] : [
      `https://api.binance.com/api/v3/depth?symbol=${cleanSymbol}&limit=${limit}`,
      `https://data-api.binance.vision/api/v3/depth?symbol=${cleanSymbol}&limit=${limit}`
    ];
    for (const url of endpoints) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(4e3) });
        if (response.ok) {
          const raw = await response.json();
          const bids = (raw.bids || []).map((row) => {
            const price = parseFloat(row[0]);
            const quantity = parseFloat(row[1]);
            return { price, quantity, totalUsdt: price * quantity };
          }).filter((lvl) => Number.isFinite(lvl.price) && lvl.price > 0 && Number.isFinite(lvl.quantity) && lvl.quantity > 0).sort((a, b) => b.price - a.price);
          const asks = (raw.asks || []).map((row) => {
            const price = parseFloat(row[0]);
            const quantity = parseFloat(row[1]);
            return { price, quantity, totalUsdt: price * quantity };
          }).filter((lvl) => Number.isFinite(lvl.price) && lvl.price > 0 && Number.isFinite(lvl.quantity) && lvl.quantity > 0).sort((a, b) => a.price - b.price);
          if (bids.length === 0 || asks.length === 0) continue;
          const bestBid = bids[0].price;
          const bestAsk = asks[0].price;
          if (!(bestAsk > bestBid)) continue;
          const spread = bestAsk - bestBid;
          const midPrice = (bestAsk + bestBid) / 2;
          const spreadPct = midPrice > 0 ? spread / midPrice * 100 : 0;
          const bidLiquidityUsdt = bids.reduce((acc, b) => acc + b.totalUsdt, 0);
          const askLiquidityUsdt = asks.reduce((acc, a) => acc + a.totalUsdt, 0);
          const totalLiq = bidLiquidityUsdt + askLiquidityUsdt;
          const imbalancePct = totalLiq > 0 ? (bidLiquidityUsdt - askLiquidityUsdt) / totalLiq * 100 : 0;
          const biggestBidWall = [...bids].sort((a, b) => b.totalUsdt - a.totalUsdt)[0] || null;
          const biggestAskWall = [...asks].sort((a, b) => b.totalUsdt - a.totalUsdt)[0] || null;
          return res.json({
            success: true,
            data: {
              symbol: cleanSymbol,
              bids,
              asks,
              bestBid,
              bestAsk,
              spread,
              midPrice,
              spreadPct,
              bidLiquidityUsdt,
              askLiquidityUsdt,
              imbalancePct,
              biggestBidWall,
              biggestAskWall,
              lastUpdateId: typeof raw.lastUpdateId === "number" ? raw.lastUpdateId : void 0,
              source: "BINANCE_LIVE",
              timestamp: Date.now()
            }
          });
        }
      } catch {
      }
    }
    return res.status(503).json({ success: false, source: "UNAVAILABLE", error: "Live Binance Spot orderbook unavailable" });
  } catch (err) {
    return res.status(500).json({ success: false, source: "UNAVAILABLE", error: err.message });
  }
});
app.get("/api/market/book-ticker", async (req, res) => {
  try {
    const cleanSymbol = normalizeBinancePair(req.query.symbol || "BTCUSDT");
    const endpoints = [
      `https://api.binance.com/api/v3/ticker/bookTicker?symbol=${cleanSymbol}`,
      `https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${cleanSymbol}`
    ];
    for (const url of endpoints) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(4e3) });
        if (!response.ok) continue;
        const raw = await response.json();
        const bidPrice = parseFloat(raw.bidPrice);
        const bidQty = parseFloat(raw.bidQty);
        const askPrice = parseFloat(raw.askPrice);
        const askQty = parseFloat(raw.askQty);
        if (!Number.isFinite(bidPrice) || bidPrice <= 0 || !Number.isFinite(askPrice) || askPrice <= 0 || !Number.isFinite(bidQty) || bidQty <= 0 || !Number.isFinite(askQty) || askQty <= 0 || askPrice <= bidPrice) {
          continue;
        }
        const spread = askPrice - bidPrice;
        const midPrice = (askPrice + bidPrice) / 2;
        const spreadPct = midPrice > 0 ? spread / midPrice * 100 : 0;
        return res.json({
          success: true,
          data: {
            symbol: String(raw.symbol || cleanSymbol).toUpperCase(),
            bidPrice,
            bidQty,
            askPrice,
            askQty,
            spread,
            midPrice,
            spreadPct,
            timestamp: Date.now(),
            source: "BINANCE_LIVE"
          }
        });
      } catch {
      }
    }
    return res.status(503).json({ success: false, source: "UNAVAILABLE", error: "Binance Spot bookTicker unavailable" });
  } catch (err) {
    return res.status(500).json({ success: false, source: "UNAVAILABLE", error: err.message });
  }
});
var spotExchangeInfoCache = null;
app.get("/api/market/spot-pairs", async (req, res) => {
  try {
    const quoteFilter = String(req.query.quote || "USDT").toUpperCase();
    const limit = Math.max(1, Math.min(2e3, Number(req.query.limit) || 500));
    if (!spotExchangeInfoCache || spotExchangeInfoCache.expiresAt <= Date.now()) {
      const endpoints = [
        "https://api.binance.com/api/v3/exchangeInfo?permissions=SPOT",
        "https://data-api.binance.vision/api/v3/exchangeInfo?permissions=SPOT"
      ];
      for (const url of endpoints) {
        try {
          const response = await fetch(url, { signal: AbortSignal.timeout(7e3) });
          if (!response.ok) continue;
          const raw = await response.json();
          if (!Array.isArray(raw?.symbols)) continue;
          const pairs = [];
          for (const s of raw.symbols) {
            if (s?.status !== "TRADING" || s?.isSpotTradingAllowed === false) continue;
            const lotFilter = (s.filters || []).find((f) => f.filterType === "LOT_SIZE");
            const priceFilter = (s.filters || []).find((f) => f.filterType === "PRICE_FILTER");
            const notionalFilter = (s.filters || []).find((f) => f.filterType === "NOTIONAL" || f.filterType === "MIN_NOTIONAL");
            pairs.push({
              exchangeSymbol: String(s.symbol).toUpperCase(),
              symbol: `${String(s.baseAsset).toUpperCase()}/${String(s.quoteAsset).toUpperCase()}`,
              baseAsset: String(s.baseAsset).toUpperCase(),
              quoteAsset: String(s.quoteAsset).toUpperCase(),
              stepSize: lotFilter ? parseFloat(lotFilter.stepSize) : void 0,
              minQty: lotFilter ? parseFloat(lotFilter.minQty) : void 0,
              tickSize: priceFilter ? parseFloat(priceFilter.tickSize) : void 0,
              minNotional: notionalFilter ? parseFloat(notionalFilter.minNotional || "5") : 5
            });
          }
          if (pairs.length > 0) {
            spotExchangeInfoCache = { expiresAt: Date.now() + 3e5, pairs };
            break;
          }
        } catch {
        }
      }
    }
    if (!spotExchangeInfoCache) {
      return res.status(503).json({
        success: false,
        source: "UNAVAILABLE",
        error: "Binance Spot exchangeInfo unavailable",
        data: []
      });
    }
    const filtered = quoteFilter === "ALL" ? spotExchangeInfoCache.pairs : spotExchangeInfoCache.pairs.filter((p) => p.quoteAsset === quoteFilter);
    return res.json({
      success: true,
      source: "BINANCE_LIVE",
      timestamp: Date.now(),
      totalPairs: filtered.length,
      data: filtered.slice(0, limit)
    });
  } catch (err) {
    return res.status(500).json({ success: false, source: "UNAVAILABLE", error: err.message, data: [] });
  }
});
var institutionalCache = /* @__PURE__ */ new Map();
app.get("/api/market/institutional", async (req, res) => {
  try {
    const cleanSymbol = normalizeBinancePair(req.query.symbol || "BTCUSDT");
    const period = (req.query.period || "1h").trim();
    const cacheKey = `${cleanSymbol}_${period}`;
    const cached = institutionalCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json({ success: true, data: cached.data });
    }
    const fetchInstitutionalForSymbol = async (sym) => {
      const [topPosRes, topAccRes, globalAccRes, takerRes, premiumRes, oiRes, fngRes] = await Promise.allSettled([
        fetch(`https://fapi.binance.com/futures/data/topLongShortPositionRatio?symbol=${sym}&period=${period}&limit=2`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://fapi.binance.com/futures/data/topLongShortAccountRatio?symbol=${sym}&period=${period}&limit=2`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${sym}&period=${period}&limit=2`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://fapi.binance.com/futures/data/takerlongshortRatio?symbol=${sym}&period=${period}&limit=2`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${sym}`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${sym}`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://api.alternative.me/fng/?limit=1`, { signal: AbortSignal.timeout(4500) })
      ]);
      const readJson = async (settled) => {
        if (settled.status !== "fulfilled" || !settled.value.ok) return null;
        return settled.value.json().catch(() => null);
      };
      const [topPosJson, topAccJson, globalAccJson, takerJson, premiumJson, oiJson, fngJson] = await Promise.all([
        readJson(topPosRes),
        readJson(topAccRes),
        readJson(globalAccRes),
        readJson(takerRes),
        readJson(premiumRes),
        readJson(oiRes),
        readJson(fngRes)
      ]);
      const latestTopPos = Array.isArray(topPosJson) && topPosJson.length > 0 ? topPosJson[topPosJson.length - 1] : null;
      const latestTopAcc = Array.isArray(topAccJson) && topAccJson.length > 0 ? topAccJson[topAccJson.length - 1] : null;
      const latestGlobal = Array.isArray(globalAccJson) && globalAccJson.length > 0 ? globalAccJson[globalAccJson.length - 1] : null;
      const latestTaker = Array.isArray(takerJson) && takerJson.length > 0 ? takerJson[takerJson.length - 1] : null;
      const latestFng = Array.isArray(fngJson?.data) && fngJson.data.length > 0 ? fngJson.data[0] : null;
      return { latestTopPos, latestTopAcc, latestGlobal, latestTaker, premiumJson, oiJson, latestFng };
    };
    let macroReferenceSymbol;
    let raw = await fetchInstitutionalForSymbol(cleanSymbol);
    if (!raw.latestTopPos && cleanSymbol !== "BTCUSDT") {
      raw = await fetchInstitutionalForSymbol("BTCUSDT");
      macroReferenceSymbol = "BTCUSDT";
    }
    if (!raw.latestTopPos && !raw.latestFng) {
      return res.status(502).json({ success: false, error: "Institutional sentiment feeds unavailable" });
    }
    const topTraderPositionRatio = parseFloat(raw.latestTopPos?.longShortRatio || "1");
    const topTraderPositionLongPct = parseFloat(raw.latestTopPos?.longAccount || "0.5") * 100;
    const topTraderPositionShortPct = parseFloat(raw.latestTopPos?.shortAccount || "0.5") * 100;
    const topTraderAccountRatio = parseFloat(raw.latestTopAcc?.longShortRatio || String(topTraderPositionRatio));
    const globalRetailRatio = parseFloat(raw.latestGlobal?.longShortRatio || "1");
    const globalRetailLongPct = parseFloat(raw.latestGlobal?.longAccount || "0.5") * 100;
    const globalRetailShortPct = parseFloat(raw.latestGlobal?.shortAccount || "0.5") * 100;
    const takerBuySellRatio = parseFloat(raw.latestTaker?.buySellRatio || "1");
    const fundingRatePct = parseFloat(raw.premiumJson?.lastFundingRate || "0") * 100;
    const openInterestContracts = parseFloat(raw.oiJson?.openInterest || "0");
    const fearGreedValue = parseInt(raw.latestFng?.value || "50", 10);
    const fearGreedClassification = raw.latestFng?.value_classification || "Neutral";
    const payload = {
      symbol: cleanSymbol,
      macroReferenceSymbol,
      topTraderPositionLongPct,
      topTraderPositionShortPct,
      topTraderPositionRatio,
      topTraderAccountRatio,
      globalRetailLongPct,
      globalRetailShortPct,
      globalRetailRatio,
      smartMoneyDivergence: topTraderPositionRatio - globalRetailRatio,
      takerBuySellRatio,
      fundingRatePct,
      openInterestContracts,
      fearGreedValue,
      fearGreedClassification,
      source: "BINANCE_FUTURES_LIVE",
      updatedAt: Date.now()
    };
    institutionalCache.set(cacheKey, { expiresAt: Date.now() + 25e3, data: payload });
    return res.json({ success: true, data: payload });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
var COINGECKO_ID_MAP = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  BNB: "binancecoin",
  XRP: "ripple",
  ADA: "cardano",
  AVAX: "avalanche-2",
  LINK: "chainlink",
  DOGE: "dogecoin",
  PEPE: "pepe",
  SHIB: "shiba-inu",
  SUI: "sui",
  NEAR: "near",
  MATIC: "matic-network",
  POL: "polygon-ecosystem-token",
  DOT: "polkadot",
  APT: "aptos",
  INJ: "injective-protocol",
  RENDER: "render-token",
  FET: "fetch-ai",
  TIA: "celestia",
  TRX: "tron",
  LTC: "litecoin",
  ATOM: "cosmos",
  ARB: "arbitrum",
  OP: "optimism",
  KAS: "kaspa"
};
var fundamentalsCache = /* @__PURE__ */ new Map();
app.get("/api/market/fundamentals", async (req, res) => {
  try {
    const cleanSymbol = normalizeBinancePair(req.query.symbol || "BTCUSDT");
    const baseAsset = cleanSymbol.replace(/(USDT|FDUSD|USDC|BUSD|EUR|BTC|ETH)$/, "") || "BTC";
    const cached = fundamentalsCache.get(baseAsset);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json({ success: true, data: cached.data });
    }
    let cgId = COINGECKO_ID_MAP[baseAsset];
    if (!cgId) {
      const searchRes = await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(baseAsset)}`, {
        signal: AbortSignal.timeout(4500)
      });
      if (searchRes.ok) {
        const searchJson = await searchRes.json();
        const match = (searchJson.coins || []).find((c) => String(c.symbol || "").toUpperCase() === baseAsset) || searchJson.coins?.[0];
        if (match?.id) cgId = match.id;
      }
    }
    if (!cgId) {
      return res.status(404).json({ success: false, error: `Fundamental data ID not found for ${baseAsset}` });
    }
    const cgRes = await fetch(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(cgId)}&sparkline=false&price_change_percentage=7d,30d`,
      { signal: AbortSignal.timeout(5e3) }
    );
    if (!cgRes.ok) {
      return res.status(502).json({ success: false, error: `CoinGecko API status ${cgRes.status}` });
    }
    const list = await cgRes.json();
    const coin = list?.[0];
    if (!coin) {
      return res.status(404).json({ success: false, error: "Asset fundamentals unavailable" });
    }
    const marketCapUsd = Number(coin.market_cap || 0);
    const volume24hUsd = Number(coin.total_volume || 0);
    const payload = {
      symbol: cleanSymbol,
      name: coin.name,
      marketCapUsd,
      fullyDilutedValuationUsd: Number(coin.fully_diluted_valuation || marketCapUsd || 0),
      circulatingSupply: Number(coin.circulating_supply || 0),
      maxSupply: coin.max_supply ? Number(coin.max_supply) : null,
      volume24hUsd,
      volumeToMcapRatioPct: marketCapUsd > 0 ? volume24hUsd / marketCapUsd * 100 : 0,
      marketCapRank: coin.market_cap_rank || null,
      athUsd: Number(coin.ath || 0),
      athChangePct: Number(coin.ath_change_percentage || 0),
      priceChange7dPct: Number(coin.price_change_percentage_7d_in_currency || 0),
      priceChange30dPct: Number(coin.price_change_percentage_30d_in_currency || 0),
      source: "COINGECKO_LIVE",
      updatedAt: Date.now()
    };
    fundamentalsCache.set(baseAsset, { expiresAt: Date.now() + 12e4, data: payload });
    return res.json({ success: true, data: payload });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
var cryptoNewsCache = null;
var newsTranslationCache = /* @__PURE__ */ new Map();
function cacheNewsTranslation(id, lang, title, summary) {
  if (newsTranslationCache.size > 800) {
    const firstKey = newsTranslationCache.keys().next().value;
    if (firstKey) newsTranslationCache.delete(firstKey);
  }
  newsTranslationCache.set(`${id}:${lang}`, { title, summary });
}
async function translateTextMyMemory(text, lang) {
  if (!text.trim()) return null;
  const trimmed = text.slice(0, 480);
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=en|${lang}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const json = await res.json();
    const translated = json?.responseData?.translatedText;
    if (typeof translated === "string" && translated.trim() && !/MYMEMORY WARNING/i.test(translated)) {
      return translated.trim();
    }
  } catch {
  }
  return null;
}
async function translateTextGtxSingle(text, lang) {
  if (!text.trim()) return null;
  const trimmed = text.slice(0, 900);
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${lang}&dt=t&q=${encodeURIComponent(trimmed)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const data = await res.json();
    if (Array.isArray(data?.[0])) {
      const joined = data[0].map((part) => Array.isArray(part) && typeof part[0] === "string" ? part[0] : "").join("").trim();
      if (joined) return joined;
    }
  } catch {
  }
  return null;
}
async function translateNewsBatchWithGtx(items, lang) {
  const translatedMap = /* @__PURE__ */ new Map();
  if (items.length === 0) return translatedMap;
  const chunks = [];
  let currentChunk = [];
  let currentLen = 0;
  for (const item of items) {
    const cleanTitle = item.title.replace(/\s+/g, " ").trim().slice(0, 220);
    const cleanSummary = item.summary.replace(/\s+/g, " ").trim().slice(0, 280);
    const estLen = cleanTitle.length + cleanSummary.length + 24;
    if (currentChunk.length >= 5 || currentChunk.length > 0 && currentLen + estLen > 1250) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentLen = 0;
    }
    currentChunk.push({ id: item.id, title: cleanTitle, summary: cleanSummary });
    currentLen += estLen;
  }
  if (currentChunk.length > 0) chunks.push(currentChunk);
  await Promise.allSettled(
    chunks.map(async (chunk) => {
      const payload = chunk.map((it, idx) => `[[${idx}T]] ${it.title}
[[${idx}S]] ${it.summary}`).join("\n");
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${lang}&dt=t&q=${encodeURIComponent(payload)}`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(5500) });
        if (!res.ok) return;
        const data = await res.json();
        if (!Array.isArray(data?.[0])) return;
        const joined = data[0].map((part) => Array.isArray(part) && typeof part[0] === "string" ? part[0] : "").join("");
        for (let idx = 0; idx < chunk.length; idx++) {
          const item = chunk[idx];
          const tRegex = new RegExp(`\\[\\[${idx}\\s*T\\]\\]\\s*([\\s\\S]*?)(?=\\[\\[${idx}\\s*S\\]\\]|\\[\\[${idx + 1}\\s*T\\]\\]|$)`, "i");
          const sRegex = new RegExp(`\\[\\[${idx}\\s*S\\]\\]\\s*([\\s\\S]*?)(?=\\[\\[${idx + 1}\\s*T\\]\\]|$)`, "i");
          const tMatch = joined.match(tRegex);
          const sMatch = joined.match(sRegex);
          const trTitle = tMatch?.[1]?.replace(/\s+/g, " ").trim();
          const trSummary = sMatch?.[1]?.replace(/\s+/g, " ").trim();
          if (trTitle) {
            translatedMap.set(item.id, {
              title: trTitle,
              summary: trSummary || trTitle
            });
          }
        }
      } catch {
      }
    })
  );
  return translatedMap;
}
async function translateNewsBatchWithGemini(items, lang) {
  const ai = getAi();
  const translatedMap = /* @__PURE__ */ new Map();
  if (!ai || items.length === 0) return translatedMap;
  const targetLanguage = lang === "ta" ? "Tamil (\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD)" : "Sinhala (\u0DC3\u0DD2\u0D82\u0DC4\u0DBD)";
  const promptPayload = items.map((item) => ({
    id: item.id,
    title: item.title,
    summary: item.summary
  }));
  const runTranslate = (model, thinkingLevel, timeoutMs) => ai.models.generateContent({
    model,
    contents: `Translate each JSON item's "title" and "summary" faithfully into natural financial ${targetLanguage}.
RULES:
1. Keep each "title" as a short single-line headline matching the original meaning ONLY.
2. NEVER invent or add extra sentences, prices, dates, or commentary not present in the source text.
3. Keep standard crypto symbols (BTC, ETH, SOL, XRP, ETF, SEC, USDT) in English letters.

${JSON.stringify(promptPayload)}`,
    config: {
      abortSignal: AbortSignal.timeout(timeoutMs),
      thinkingConfig: { thinkingLevel },
      systemInstruction: `You are a strict financial translator. Translate each item's title and summary faithfully into concise ${targetLanguage} without adding or fabricating any details, keeping every id identical.`,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            title: { type: Type.STRING },
            summary: { type: Type.STRING }
          }
        }
      }
    }
  });
  const { result: response } = await runWithHedgedFailover({
    primary: () => runTranslate(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 8e3),
    fallback: () => runTranslate(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW, 8e3),
    hedgeDelayMs: 1200
  });
  const sourceMap = new Map(items.map((it) => [it.id, it]));
  const parsed = JSON.parse((response.text ?? "[]").trim());
  if (Array.isArray(parsed)) {
    for (const row of parsed) {
      if (row && typeof row.id === "string" && typeof row.title === "string" && row.title.trim()) {
        const src = sourceMap.get(row.id);
        let cleanTitle = row.title.trim();
        if (src && cleanTitle.length > Math.max(180, src.title.length * 2.8)) {
          cleanTitle = cleanTitle.split(/[.!?|।]\s+/)[0].trim().slice(0, 180);
        }
        translatedMap.set(row.id, {
          title: cleanTitle,
          summary: typeof row.summary === "string" && row.summary.trim() ? row.summary.trim() : cleanTitle
        });
      }
    }
  }
  return translatedMap;
}
var localizationInFlight = /* @__PURE__ */ new Map();
async function attachLocalizedNewsTranslations(items, lang) {
  if (lang === "en" || items.length === 0) return items;
  const missing = items.slice(0, 40).filter((item) => !newsTranslationCache.has(`${item.id}:${lang}`));
  if (missing.length > 0) {
    try {
      const gtxMap = await translateNewsBatchWithGtx(missing, lang);
      for (const [id, tr] of gtxMap.entries()) {
        cacheNewsTranslation(id, lang, tr.title, tr.summary);
      }
    } catch {
    }
    const afterGtxMissing = missing.filter((item) => !newsTranslationCache.has(`${item.id}:${lang}`));
    if (afterGtxMissing.length > 0) {
      try {
        const chunks = [];
        for (let i = 0; i < afterGtxMissing.length; i += 10) {
          chunks.push(afterGtxMissing.slice(i, i + 10));
        }
        const chunkResults = await Promise.allSettled(
          chunks.map((chunk) => translateNewsBatchWithGemini(chunk, lang))
        );
        for (const res of chunkResults) {
          if (res.status === "fulfilled") {
            for (const [id, tr] of res.value.entries()) {
              cacheNewsTranslation(id, lang, tr.title, tr.summary);
            }
          }
        }
      } catch {
      }
    }
    const stillMissing = missing.filter((item) => !newsTranslationCache.has(`${item.id}:${lang}`)).slice(0, 12);
    if (stillMissing.length > 0) {
      await Promise.allSettled(
        stillMissing.map(async (item) => {
          const [gtxTitle, gtxSummary] = await Promise.all([
            translateTextGtxSingle(item.title, lang),
            translateTextGtxSingle(item.summary, lang)
          ]);
          if (gtxTitle) {
            cacheNewsTranslation(item.id, lang, gtxTitle, gtxSummary || gtxTitle);
            return;
          }
          const [mmTitle, mmSummary] = await Promise.all([
            translateTextMyMemory(item.title, lang),
            translateTextMyMemory(item.summary, lang)
          ]);
          if (mmTitle) {
            cacheNewsTranslation(item.id, lang, mmTitle, mmSummary || mmTitle);
          }
        })
      );
    }
  }
  return items.map((item) => {
    const cached = newsTranslationCache.get(`${item.id}:${lang}`);
    if (!cached) return item;
    if (lang === "ta") {
      return {
        ...item,
        titleTa: cached.title,
        summaryTa: cached.summary
      };
    }
    return {
      ...item,
      titleSi: cached.title,
      summarySi: cached.summary
    };
  });
}
function prewarmTamilNewsCache(items, cacheKey) {
  if (items.length === 0 || localizationInFlight.has(cacheKey)) return;
  const task = attachLocalizedNewsTranslations(items, "ta").then(() => void 0).catch(() => void 0).finally(() => {
    localizationInFlight.delete(cacheKey);
  });
  localizationInFlight.set(cacheKey, task);
}
app.get("/api/market/crypto-news", async (req, res) => {
  const forceRefresh = req.query.refresh === "1" || req.query.force === "1";
  const rawLang = typeof req.query.lang === "string" ? req.query.lang.trim().toLowerCase() : "en";
  const lang = rawLang === "ta" ? "ta" : rawLang === "si" ? "si" : "en";
  const now = Date.now();
  const canServeCache = cryptoNewsCache && (!forceRefresh && cryptoNewsCache.expiresAt > now || forceRefresh && now - cryptoNewsCache.fetchedAt < 5e3);
  if (canServeCache && cryptoNewsCache) {
    const refreshedItems = cryptoNewsCache.items.map((item) => ({
      ...item,
      timestamp: formatRelativeTimestamp(item.publishedAt, now)
    }));
    const localizedItems = await attachLocalizedNewsTranslations(refreshedItems, lang);
    return res.json({
      success: true,
      source: "LIVE_RSS_WIRE",
      cached: true,
      lang,
      feedsActive: cryptoNewsCache.feedsActive,
      updatedAt: cryptoNewsCache.fetchedAt,
      items: localizedItems
    });
  }
  try {
    const results = await Promise.allSettled(
      LIVE_CRYPTO_RSS_FEEDS.map(async (feed) => {
        const response = await fetch(feed.url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; AuvyqCryptoWire/1.0)",
            Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8"
          },
          signal: AbortSignal.timeout(7e3)
        });
        if (!response.ok) {
          throw new Error(`${feed.name} RSS HTTP ${response.status}`);
        }
        const xml = await response.text();
        const parsed = parseRssFeedXml(xml, feed.name, now);
        if (parsed.length === 0) {
          throw new Error(`${feed.name} returned 0 RSS items`);
        }
        return { feedName: feed.name, items: parsed };
      })
    );
    const feedLists = [];
    const feedsActive = [];
    for (const result of results) {
      if (result.status === "fulfilled") {
        feedsActive.push(result.value.feedName);
        feedLists.push(result.value.items);
      }
    }
    const merged = mergeAndDeduplicateNews(feedLists, 40, { maxAgeMs: 24 * 3600 * 1e3, now });
    if (merged.length > 0) {
      cryptoNewsCache = {
        fetchedAt: now,
        expiresAt: now + 25e3,
        feedsActive,
        items: merged
      };
      if (lang === "en") {
        prewarmTamilNewsCache(merged, `crypto:${now}`);
      }
      const localizedItems = await attachLocalizedNewsTranslations(merged, lang);
      return res.json({
        success: true,
        source: "LIVE_RSS_WIRE",
        cached: false,
        lang,
        feedsActive,
        updatedAt: now,
        items: localizedItems
      });
    }
    if (cryptoNewsCache && cryptoNewsCache.items.length > 0) {
      const staleItems = cryptoNewsCache.items.map((item) => ({
        ...item,
        timestamp: formatRelativeTimestamp(item.publishedAt, now)
      }));
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang);
      return res.json({
        success: true,
        source: "LIVE_RSS_WIRE",
        cached: true,
        stale: true,
        lang,
        feedsActive: cryptoNewsCache.feedsActive,
        updatedAt: cryptoNewsCache.fetchedAt,
        items: localizedStale
      });
    }
    return res.status(503).json({
      success: false,
      error: "Live crypto news RSS feeds are temporarily unreachable.",
      feedsActive: [],
      items: []
    });
  } catch (err) {
    if (cryptoNewsCache && cryptoNewsCache.items.length > 0) {
      const staleItems = cryptoNewsCache.items.map((item) => ({
        ...item,
        timestamp: formatRelativeTimestamp(item.publishedAt, now)
      }));
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang);
      return res.json({
        success: true,
        source: "LIVE_RSS_WIRE",
        cached: true,
        stale: true,
        lang,
        feedsActive: cryptoNewsCache.feedsActive,
        updatedAt: cryptoNewsCache.fetchedAt,
        items: localizedStale
      });
    }
    return res.status(503).json({
      success: false,
      error: err?.message || "Failed to fetch live crypto news feeds.",
      feedsActive: [],
      items: []
    });
  }
});
var forexNewsCache = null;
app.get("/api/market/forex-news", async (req, res) => {
  const forceRefresh = req.query.refresh === "1" || req.query.force === "1";
  const rawLang = typeof req.query.lang === "string" ? req.query.lang.trim().toLowerCase() : "en";
  const lang = rawLang === "ta" ? "ta" : rawLang === "si" ? "si" : "en";
  const now = Date.now();
  const canServeCache = forexNewsCache && (!forceRefresh && forexNewsCache.expiresAt > now || forceRefresh && now - forexNewsCache.fetchedAt < 5e3);
  if (canServeCache && forexNewsCache) {
    const refreshedItems = forexNewsCache.items.map((item) => ({
      ...item,
      timestamp: formatRelativeTimestamp(item.publishedAt, now)
    }));
    const localizedItems = await attachLocalizedNewsTranslations(refreshedItems, lang);
    return res.json({
      success: true,
      source: "LIVE_FOREX_RSS_WIRE",
      cached: true,
      lang,
      feedsActive: forexNewsCache.feedsActive,
      updatedAt: forexNewsCache.fetchedAt,
      items: localizedItems
    });
  }
  try {
    const results = await Promise.allSettled(
      LIVE_FOREX_RSS_FEEDS.map(async (feed) => {
        const response = await fetch(feed.url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8"
          },
          signal: AbortSignal.timeout(7e3)
        });
        if (!response.ok) {
          throw new Error(`${feed.name} RSS HTTP ${response.status}`);
        }
        const xml = await response.text();
        const parsed = parseRssFeedXml(xml, feed.name, now, {
          marketScope: "FOREX",
          defaultCategory: feed.defaultCategory
        });
        if (parsed.length === 0) {
          throw new Error(`${feed.name} returned 0 RSS items`);
        }
        return { feedName: feed.name, items: parsed };
      })
    );
    const feedLists = [];
    const feedsActive = [];
    for (const result of results) {
      if (result.status === "fulfilled") {
        feedsActive.push(result.value.feedName);
        feedLists.push(result.value.items);
      }
    }
    const merged = mergeAndDeduplicateNews(feedLists, 40, { maxAgeMs: 24 * 3600 * 1e3, now });
    if (merged.length > 0) {
      forexNewsCache = {
        fetchedAt: now,
        expiresAt: now + 25e3,
        feedsActive,
        items: merged
      };
      if (lang === "en") {
        prewarmTamilNewsCache(merged, `forex:${now}`);
      }
      const localizedItems = await attachLocalizedNewsTranslations(merged, lang);
      return res.json({
        success: true,
        source: "LIVE_FOREX_RSS_WIRE",
        cached: false,
        lang,
        feedsActive,
        updatedAt: now,
        items: localizedItems
      });
    }
    if (forexNewsCache && forexNewsCache.items.length > 0) {
      const staleItems = forexNewsCache.items.map((item) => ({
        ...item,
        timestamp: formatRelativeTimestamp(item.publishedAt, now)
      }));
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang);
      return res.json({
        success: true,
        source: "LIVE_FOREX_RSS_WIRE",
        cached: true,
        stale: true,
        lang,
        feedsActive: forexNewsCache.feedsActive,
        updatedAt: forexNewsCache.fetchedAt,
        items: localizedStale
      });
    }
    return res.status(503).json({
      success: false,
      error: "Live Forex & Gold news feeds are temporarily unreachable.",
      feedsActive: [],
      items: []
    });
  } catch (err) {
    if (forexNewsCache && forexNewsCache.items.length > 0) {
      const staleItems = forexNewsCache.items.map((item) => ({
        ...item,
        timestamp: formatRelativeTimestamp(item.publishedAt, now)
      }));
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang);
      return res.json({
        success: true,
        source: "LIVE_FOREX_RSS_WIRE",
        cached: true,
        stale: true,
        lang,
        feedsActive: forexNewsCache.feedsActive,
        updatedAt: forexNewsCache.fetchedAt,
        items: localizedStale
      });
    }
    return res.status(503).json({
      success: false,
      error: err?.message || "Failed to fetch live Forex & Gold news feeds.",
      feedsActive: [],
      items: []
    });
  }
});
var fullNewsArticleCache = /* @__PURE__ */ new Map();
var fullArticleTranslationCache = /* @__PURE__ */ new Map();
function isSafePublicHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host || host === "localhost" || host === "0.0.0.0" || host === "::1" || host.endsWith(".local") || host.endsWith(".internal")) {
      return false;
    }
    if (/^127\./.test(host) || /^10\./.test(host) || /^169\.254\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) || /^f[cd][0-9a-f]{2}:/i.test(host) || /^fe80:/i.test(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
function splitTextIntoTranslatableChunks(text, maxChunkChars = 820) {
  const normalized = (text || "").trim();
  if (!normalized) return [];
  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  let current = "";
  const pushPiece = (piece) => {
    if (!piece) return;
    if (!current) {
      current = piece;
    } else if (current.length + piece.length + 2 <= maxChunkChars) {
      current = `${current}

${piece}`;
    } else {
      chunks.push(current);
      current = piece;
    }
  };
  for (const para of paragraphs) {
    if (para.length <= maxChunkChars) {
      pushPiece(para);
      continue;
    }
    const sentences = para.split(/(?<=[.!?])\s+/);
    let sentGroup = "";
    for (const s of sentences) {
      if (s.length > maxChunkChars) {
        if (sentGroup) {
          pushPiece(sentGroup);
          sentGroup = "";
        }
        for (let i = 0; i < s.length; i += maxChunkChars) {
          pushPiece(s.slice(i, i + maxChunkChars));
        }
      } else if (!sentGroup) {
        sentGroup = s;
      } else if (sentGroup.length + s.length + 1 <= maxChunkChars) {
        sentGroup = `${sentGroup} ${s}`;
      } else {
        pushPiece(sentGroup);
        sentGroup = s;
      }
    }
    if (sentGroup) pushPiece(sentGroup);
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 14);
}
async function translateChunkWithGemini(chunk, lang) {
  const ai = getAi();
  if (!ai || !chunk.trim()) return null;
  const targetLanguage = lang === "ta" ? "Tamil (\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD)" : "Sinhala (\u0DC3\u0DD2\u0D82\u0DC4\u0DBD)";
  try {
    const runChunk = (model, thinkingLevel) => ai.models.generateContent({
      model,
      contents: `Translate the following financial news passage faithfully into natural ${targetLanguage}. Preserve paragraph breaks (blank lines). Keep crypto ticker symbols (BTC, ETH, SOL, XRP, USDT, ETF, SEC, FED) in English. Return ONLY the translated text.

${chunk}`,
      config: {
        abortSignal: AbortSignal.timeout(8e3),
        thinkingConfig: { thinkingLevel },
        systemInstruction: `You are a strict financial news translator translating English news faithfully into ${targetLanguage} without adding or inventing facts.`
      }
    });
    const { result } = await runWithHedgedFailover({
      primary: () => runChunk(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL),
      fallback: () => runChunk(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW),
      hedgeDelayMs: 1400
    });
    const out = (result.text ?? "").trim();
    return out || null;
  } catch {
    return null;
  }
}
async function translateLongText(text, lang) {
  const chunks = splitTextIntoTranslatableChunks(text, 820);
  if (chunks.length === 0) return "";
  const translatedChunks = await Promise.all(
    chunks.map(async (chunk) => {
      const gtx = await translateTextGtxSingle(chunk, lang);
      if (gtx) return gtx;
      const gemini = await translateChunkWithGemini(chunk, lang);
      if (gemini) return gemini;
      if (chunk.length <= 480) {
        const mm = await translateTextMyMemory(chunk, lang);
        if (mm) return mm;
      } else {
        const half1 = await translateTextMyMemory(chunk.slice(0, 460), lang);
        const half2 = await translateTextMyMemory(chunk.slice(460, 920), lang);
        if (half1) return [half1, half2].filter(Boolean).join(" ");
      }
      return chunk;
    })
  );
  return translatedChunks.join("\n\n").trim();
}
app.post("/api/market/news-article", async (req, res) => {
  try {
    const body = req.body || {};
    const id = typeof body.id === "string" && body.id.trim() ? body.id.trim() : "article";
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const summary = typeof body.summary === "string" ? body.summary.trim() : "";
    const existingFull = typeof body.fullContent === "string" ? body.fullContent.trim() : "";
    const rawLang = typeof body.lang === "string" ? body.lang.trim().toLowerCase() : "en";
    const lang = rawLang === "ta" ? "ta" : rawLang === "si" ? "si" : "en";
    const cacheKey = `${id}:${rawUrl || title.slice(0, 48)}`;
    const now = Date.now();
    const cachedArticle = fullNewsArticleCache.get(cacheKey);
    let fullContent = "";
    let fullArticleLoaded = false;
    if (cachedArticle && now - cachedArticle.fetchedAt < 30 * 6e4) {
      fullContent = cachedArticle.fullContent;
      fullArticleLoaded = cachedArticle.fullArticleLoaded;
    } else {
      let extractedFromUrl = "";
      if (rawUrl && isSafePublicHttpUrl(rawUrl) && !rawUrl.includes("news.google.com")) {
        try {
          const resp = await fetch(rawUrl, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
              Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              "Accept-Language": "en-US,en;q=0.9"
            },
            redirect: "follow",
            signal: AbortSignal.timeout(7e3)
          });
          const finalUrl = resp.url || rawUrl;
          if (resp.ok && isSafePublicHttpUrl(finalUrl)) {
            const contentType = (resp.headers.get("content-type") || "").toLowerCase();
            if (!contentType || contentType.includes("text/html") || contentType.includes("application/xhtml")) {
              const html = await resp.text();
              extractedFromUrl = extractFullArticleTextFromHtml(html, 12e3);
            }
          }
        } catch {
        }
      }
      if (extractedFromUrl.length >= Math.max(260, existingFull.length)) {
        fullContent = extractedFromUrl;
        fullArticleLoaded = true;
      } else if (existingFull.length > summary.length + 40) {
        fullContent = existingFull;
        fullArticleLoaded = existingFull.length >= 320;
      } else {
        fullContent = extractedFromUrl || existingFull || summary || title;
        fullArticleLoaded = extractedFromUrl.length >= 220;
      }
      if (fullNewsArticleCache.size > 300) {
        const oldestKey = fullNewsArticleCache.keys().next().value;
        if (oldestKey) fullNewsArticleCache.delete(oldestKey);
      }
      fullNewsArticleCache.set(cacheKey, {
        fullContent,
        fetchedAt: now,
        fullArticleLoaded
      });
    }
    let localizedTitle = title;
    let localizedFullContent = fullContent;
    if (lang === "ta" || lang === "si") {
      const trCacheKey = `${cacheKey}:${lang}:${fullContent.length}`;
      const cachedTr = fullArticleTranslationCache.get(trCacheKey);
      if (cachedTr) {
        localizedTitle = cachedTr.title;
        localizedFullContent = cachedTr.fullContent;
      } else {
        const [trTitle, trBody] = await Promise.all([
          title ? translateLongText(title, lang) : Promise.resolve(""),
          fullContent ? translateLongText(fullContent, lang) : Promise.resolve("")
        ]);
        localizedTitle = trTitle || title;
        localizedFullContent = trBody || fullContent;
        if (fullArticleTranslationCache.size > 400) {
          const oldestTrKey = fullArticleTranslationCache.keys().next().value;
          if (oldestTrKey) fullArticleTranslationCache.delete(oldestTrKey);
        }
        fullArticleTranslationCache.set(trCacheKey, {
          title: localizedTitle,
          fullContent: localizedFullContent
        });
      }
    }
    const paragraphs = localizedFullContent.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    return res.json({
      success: true,
      id,
      lang,
      title,
      fullContent,
      localizedTitle,
      localizedFullContent,
      fullArticleLoaded,
      paragraphCount: paragraphs.length
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to load full news article."
    });
  }
});
var forexCalendarCache = null;
app.get("/api/market/forex-calendar", async (req, res) => {
  const forceRefresh = req.query.refresh === "1" || req.query.force === "1";
  const rawLang = typeof req.query.lang === "string" ? req.query.lang.trim().toLowerCase() : "en";
  const lang = rawLang === "ta" ? "ta" : rawLang === "si" ? "si" : "en";
  const now = Date.now();
  const attachCalendarTranslations = async (events) => {
    const refreshed = events.map((ev) => ({
      ...ev,
      minutesUntil: Math.round((ev.timestamp - now) / 6e4)
    }));
    if (lang === "en") return refreshed;
    const priorityEvents = refreshed.filter((ev) => ev.impact === "HIGH" || ev.impact === "MEDIUM").slice(0, 40).map((ev) => ({
      id: ev.id,
      title: ev.title,
      summary: `${ev.country} ${ev.title} (Forecast: ${ev.forecast}, Previous: ${ev.previous})`
    }));
    const translatedInput = await attachLocalizedNewsTranslations(priorityEvents, lang);
    const byId = new Map(translatedInput.map((item) => [item.id, item]));
    return refreshed.map((ev) => {
      const tr = byId.get(ev.id);
      if (!tr) return ev;
      if (lang === "ta") return { ...ev, titleTa: tr.titleTa || ev.title };
      return { ...ev, titleSi: tr.titleSi || ev.title };
    });
  };
  const canServeCache = forexCalendarCache && (!forceRefresh && forexCalendarCache.expiresAt > now || forceRefresh && now - forexCalendarCache.fetchedAt < 5e3);
  if (canServeCache && forexCalendarCache) {
    const events = await attachCalendarTranslations(forexCalendarCache.events);
    return res.json({
      success: true,
      source: "FOREX_FACTORY_CALENDAR",
      cached: true,
      lang,
      updatedAt: forexCalendarCache.fetchedAt,
      redFolderCount: events.filter((e) => e.isRedFolder).length,
      events
    });
  }
  try {
    let response = null;
    let lastCalendarErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await fetch(FOREX_FACTORY_CALENDAR_URL, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            Accept: "application/json"
          },
          signal: AbortSignal.timeout(11e3)
        });
        if (response.ok) break;
        lastCalendarErr = new Error(`Forex Factory calendar HTTP ${response.status}`);
      } catch (e) {
        lastCalendarErr = e;
      }
    }
    if (!response || !response.ok) {
      throw lastCalendarErr || new Error("Forex Factory calendar unreachable");
    }
    const rawJson = await response.json();
    const parsed = parseForexFactoryCalendar(rawJson, now);
    if (parsed.length === 0) {
      throw new Error("Forex Factory returned 0 calendar events");
    }
    forexCalendarCache = {
      fetchedAt: now,
      expiresAt: now + 3e5,
      events: parsed
    };
    const events = await attachCalendarTranslations(parsed);
    return res.json({
      success: true,
      source: "FOREX_FACTORY_CALENDAR",
      cached: false,
      lang,
      updatedAt: now,
      redFolderCount: events.filter((e) => e.isRedFolder).length,
      events
    });
  } catch (err) {
    if (forexCalendarCache && forexCalendarCache.events.length > 0) {
      const events = await attachCalendarTranslations(forexCalendarCache.events);
      return res.json({
        success: true,
        source: "FOREX_FACTORY_CALENDAR",
        cached: true,
        stale: true,
        lang,
        updatedAt: forexCalendarCache.fetchedAt,
        redFolderCount: events.filter((e) => e.isRedFolder).length,
        events
      });
    }
    return res.status(503).json({
      success: false,
      error: err?.message || "Forex Factory calendar temporarily unreachable.",
      events: []
    });
  }
});
var binanceSymbolFiltersCache = /* @__PURE__ */ new Map();
var binanceTimeOffsetCache = /* @__PURE__ */ new Map();
function signHmacSha256(secret, queryString) {
  return crypto.createHmac("sha256", secret).update(queryString).digest("hex");
}
function roundToStepSize(val, stepStr) {
  const step = parseFloat(stepStr);
  if (!Number.isFinite(step) || step <= 0) return val.toFixed(6);
  const precision = (stepStr.split(".")[1] || "").replace(/0+$/, "").length;
  const floored = Math.floor(val / step + 1e-12) * step;
  return floored.toFixed(precision);
}
async function syncBinanceTimeOffset(baseUrl, timePath) {
  try {
    const r = await fetch(`${baseUrl}${timePath}`, { signal: AbortSignal.timeout(4e3) });
    if (r.ok) {
      const json = await r.json();
      if (typeof json?.serverTime === "number") {
        const offset = json.serverTime - Date.now();
        binanceTimeOffsetCache.set(baseUrl, offset);
        return offset;
      }
    }
  } catch {
  }
  return binanceTimeOffsetCache.get(baseUrl) ?? 0;
}
async function signedBinanceRequest(params) {
  const { baseUrl, path: path2, timePath, method = "GET", apiKey, apiSecret, timeoutMs = 7e3 } = params;
  const execOnce = async (offsetMs) => {
    const qp = new URLSearchParams(params.queryParams ? params.queryParams.toString() : "");
    qp.set("recvWindow", qp.get("recvWindow") || "10000");
    qp.set("timestamp", String(Date.now() + offsetMs));
    const qs = qp.toString();
    const signature = signHmacSha256(apiSecret, qs);
    const res = await fetch(`${baseUrl}${path2}?${qs}&signature=${signature}`, {
      method,
      headers: { "X-MBX-APIKEY": apiKey },
      signal: AbortSignal.timeout(timeoutMs)
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };
  const initialOffset = binanceTimeOffsetCache.get(baseUrl) ?? 0;
  let attempt = await execOnce(initialOffset);
  if (!attempt.ok && attempt.data?.code === -1021) {
    const syncedOffset = await syncBinanceTimeOffset(baseUrl, timePath);
    attempt = await execOnce(syncedOffset);
  }
  return attempt;
}
async function getBinanceSymbolFilters(baseUrl, symbol, isFutures = false) {
  const key = `${baseUrl}_${isFutures ? "FUT" : "SPOT"}_${symbol}`;
  const cached = binanceSymbolFiltersCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached;
  const infoPath = isFutures ? "/fapi/v1/exchangeInfo" : `/api/v3/exchangeInfo?symbol=${symbol}`;
  const res = await fetch(`${baseUrl}${infoPath}`, { signal: AbortSignal.timeout(5e3) });
  if (!res.ok) {
    return {
      expiresAt: Date.now() + 6e4,
      stepSize: isFutures ? "0.001" : "0.00001000",
      tickSize: "0.10",
      minNotional: isFutures ? 5 : 10
    };
  }
  const info = await res.json();
  const symInfo = (info?.symbols || []).find((s) => s.symbol === symbol) || info?.symbols?.[0];
  const lotFilter = (symInfo?.filters || []).find((f) => f.filterType === "LOT_SIZE");
  const priceFilter = (symInfo?.filters || []).find((f) => f.filterType === "PRICE_FILTER");
  const notionalFilter = (symInfo?.filters || []).find(
    (f) => f.filterType === "NOTIONAL" || f.filterType === "MIN_NOTIONAL"
  );
  const parsed = {
    expiresAt: Date.now() + 3e5,
    stepSize: lotFilter?.stepSize || (isFutures ? "0.001" : "0.00001000"),
    tickSize: priceFilter?.tickSize || "0.01000000",
    minNotional: parseFloat(notionalFilter?.minNotional || notionalFilter?.notional || (isFutures ? "5" : "10"))
  };
  binanceSymbolFiltersCache.set(key, parsed);
  return parsed;
}
async function probeBinanceSpotAccount(hosts, apiKey, apiSecret) {
  let lastError = null;
  for (const baseUrl of hosts) {
    try {
      const resp = await signedBinanceRequest({
        baseUrl,
        path: "/api/v3/account",
        timePath: "/api/v3/time",
        method: "GET",
        apiKey,
        apiSecret,
        timeoutMs: 6e3
      });
      if (resp.ok) {
        const balances = (resp.data?.balances || []).map((b) => ({
          asset: String(b.asset).toUpperCase(),
          free: parseFloat(b.free || "0"),
          locked: parseFloat(b.locked || "0"),
          total: parseFloat(b.free || "0") + parseFloat(b.locked || "0")
        })).filter((b) => b.total > 0);
        const usdt = balances.find((b) => b.asset === "USDT") || { free: 0, locked: 0, total: 0 };
        return {
          ok: true,
          baseUrl,
          canTrade: Boolean(resp.data?.canTrade ?? true),
          usdtFree: usdt.free,
          usdtLocked: usdt.locked,
          usdtTotal: usdt.total,
          balances
        };
      }
      lastError = {
        status: resp.status,
        msg: resp.data?.msg || `Spot auth failed (HTTP ${resp.status})`,
        code: resp.data?.code
      };
    } catch (e) {
      lastError = { status: 502, msg: e?.message || "Spot endpoint unreachable" };
    }
  }
  return { ok: false, error: lastError };
}
async function probeBinanceFuturesAccount(hosts, apiKey, apiSecret) {
  let lastError = null;
  for (const baseUrl of hosts) {
    try {
      const resp = await signedBinanceRequest({
        baseUrl,
        path: "/fapi/v2/account",
        timePath: "/fapi/v1/time",
        method: "GET",
        apiKey,
        apiSecret,
        timeoutMs: 6e3
      });
      if (resp.ok) {
        const assets = resp.data?.assets || [];
        const usdtAsset = assets.find((a) => String(a.asset).toUpperCase() === "USDT");
        const futUsdtFree = parseFloat(usdtAsset?.availableBalance || resp.data?.availableBalance || "0");
        const futUsdtTotal = parseFloat(usdtAsset?.walletBalance || resp.data?.totalWalletBalance || "0");
        const futUsdtLocked = Math.max(0, futUsdtTotal - futUsdtFree);
        const openPositionsCount = (resp.data?.positions || []).filter(
          (p) => Math.abs(parseFloat(p.positionAmt || "0")) > 0
        ).length;
        const balances = assets.map((a) => ({
          asset: String(a.asset).toUpperCase(),
          free: parseFloat(a.availableBalance || "0"),
          locked: Math.max(0, parseFloat(a.walletBalance || "0") - parseFloat(a.availableBalance || "0")),
          total: parseFloat(a.walletBalance || "0")
        })).filter((b) => b.total > 0);
        return {
          ok: true,
          baseUrl,
          canTrade: Boolean(resp.data?.canTrade ?? true),
          usdtFree: futUsdtFree,
          usdtLocked: futUsdtLocked,
          usdtTotal: futUsdtTotal,
          openPositionsCount,
          balances
        };
      }
      lastError = {
        status: resp.status,
        msg: resp.data?.msg || `Futures auth failed (HTTP ${resp.status})`,
        code: resp.data?.code
      };
    } catch (e) {
      lastError = { status: 502, msg: e?.message || "Futures endpoint unreachable" };
    }
  }
  return { ok: false, error: lastError };
}
app.post("/api/exchange/account", async (req, res) => {
  try {
    const {
      exchangeId = "binance",
      apiKey,
      apiSecret,
      isTestnet = false,
      marketType = "BOTH"
    } = req.body || {};
    if (!apiKey || !apiSecret) {
      return res.status(400).json({ success: false, error: "API Key and API Secret are required." });
    }
    if (exchangeId === "bybit") {
      const baseUrl = isTestnet ? "https://api-testnet.bybit.com" : "https://api.bybit.com";
      const ts = Date.now().toString();
      const recvWindow = "5000";
      const query = "accountType=UNIFIED";
      const sigPayload = `${ts}${apiKey}${recvWindow}${query}`;
      const sign = signHmacSha256(apiSecret, sigPayload);
      const bybitRes = await fetch(`${baseUrl}/v5/account/wallet-balance?${query}`, {
        headers: {
          "X-BAPI-API-KEY": apiKey,
          "X-BAPI-SIGN": sign,
          "X-BAPI-TIMESTAMP": ts,
          "X-BAPI-RECV-WINDOW": recvWindow
        },
        signal: AbortSignal.timeout(6e3)
      });
      const json = await bybitRes.json().catch(() => ({}));
      if (!bybitRes.ok || json.retCode !== 0) {
        return res.status(401).json({
          success: false,
          error: json?.retMsg || `Bybit authentication failed (HTTP ${bybitRes.status})`
        });
      }
      const coins = json?.result?.list?.[0]?.coin || [];
      const balances = coins.map((c) => ({
        asset: String(c.coin).toUpperCase(),
        free: parseFloat(c.availableToWithdraw || c.walletBalance || "0"),
        locked: Math.max(0, parseFloat(c.walletBalance || "0") - parseFloat(c.availableToWithdraw || c.walletBalance || "0")),
        total: parseFloat(c.walletBalance || "0")
      })).filter((b) => b.total > 0);
      const usdt = balances.find((b) => b.asset === "USDT") || { free: 0, locked: 0, total: 0 };
      return res.json({
        success: true,
        data: {
          exchangeId: "bybit",
          isTestnet: Boolean(isTestnet),
          marketType,
          canTrade: true,
          canTradeSpot: marketType !== "FUTURES",
          canTradeFutures: marketType !== "SPOT",
          usdtFree: usdt.free,
          usdtLocked: usdt.locked,
          usdtTotal: usdt.total,
          spotUsdtFree: usdt.free,
          spotUsdtTotal: usdt.total,
          futuresUsdtFree: usdt.free,
          futuresUsdtTotal: usdt.total,
          balances,
          syncedAt: Date.now()
        }
      });
    }
    const spotHosts = isTestnet ? ["https://testnet.binance.vision", "https://demo-api.binance.com"] : ["https://api.binance.com"];
    const futuresHosts = isTestnet ? ["https://testnet.binancefuture.com", "https://demo-fapi.binance.com"] : ["https://fapi.binance.com"];
    const checkSpot = marketType !== "FUTURES";
    const checkFutures = marketType !== "SPOT";
    const [spotRes, futuresRes] = await Promise.all([
      checkSpot ? probeBinanceSpotAccount(spotHosts, apiKey, apiSecret) : Promise.resolve(null),
      checkFutures ? probeBinanceFuturesAccount(futuresHosts, apiKey, apiSecret) : Promise.resolve(null)
    ]);
    const spotOk = Boolean(spotRes && spotRes.ok);
    const futuresOk = Boolean(futuresRes && futuresRes.ok);
    if (!spotOk && !futuresOk) {
      const errObj = (spotRes && !spotRes.ok ? spotRes.error : null) || (futuresRes && !futuresRes.ok ? futuresRes.error : null);
      const status = errObj?.status === 451 ? 451 : 401;
      return res.status(status).json({
        success: false,
        error: errObj?.msg || "Binance API authentication failed. Verify your API Key, Secret Key, Environment (Demo/Testnet vs Mainnet), and permissions.",
        code: errObj?.code
      });
    }
    const spotData = spotOk && spotRes && spotRes.ok ? spotRes : null;
    const futuresData = futuresOk && futuresRes && futuresRes.ok ? futuresRes : null;
    const spotFree = spotData?.usdtFree ?? 0;
    const spotTotal = spotData?.usdtTotal ?? 0;
    const futFree = futuresData?.usdtFree ?? 0;
    const futTotal = futuresData?.usdtTotal ?? 0;
    const mergedUsdtFree = spotFree + futFree;
    const mergedUsdtTotal = spotTotal + futTotal;
    const mergedBalances = /* @__PURE__ */ new Map();
    for (const b of spotData?.balances || []) {
      mergedBalances.set(b.asset, { ...b });
    }
    for (const b of futuresData?.balances || []) {
      const existing = mergedBalances.get(b.asset);
      if (existing) {
        mergedBalances.set(b.asset, {
          asset: b.asset,
          free: existing.free + b.free,
          locked: existing.locked + b.locked,
          total: existing.total + b.total
        });
      } else {
        mergedBalances.set(b.asset, { ...b });
      }
    }
    return res.json({
      success: true,
      data: {
        exchangeId: "binance",
        isTestnet: Boolean(isTestnet),
        marketType,
        canTrade: Boolean(spotData?.canTrade || futuresData?.canTrade),
        canTradeSpot: Boolean(spotData?.canTrade),
        canTradeFutures: Boolean(futuresData?.canTrade),
        usdtFree: mergedUsdtFree,
        usdtLocked: Math.max(0, mergedUsdtTotal - mergedUsdtFree),
        usdtTotal: mergedUsdtTotal,
        spotUsdtFree: spotFree,
        spotUsdtTotal: spotTotal,
        futuresUsdtFree: futFree,
        futuresUsdtTotal: futTotal,
        spotBaseUrl: spotData?.baseUrl,
        futuresBaseUrl: futuresData?.baseUrl,
        futuresPositionsCount: futuresData?.openPositionsCount ?? 0,
        balances: Array.from(mergedBalances.values()),
        syncedAt: Date.now()
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
var OFFICIAL_EXCHANGE_HOSTS = /* @__PURE__ */ new Set([
  "api.binance.com",
  "data-api.binance.vision",
  "testnet.binance.vision",
  "fapi.binance.com",
  "testnet.binancefuture.com",
  "api.bybit.com",
  "api-testnet.bybit.com"
]);
function resolveSafeExchangeBaseUrl(rawUrl, fallbackUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return fallbackUrl;
  }
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== "https:" || !OFFICIAL_EXCHANGE_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Unsupported exchange host: ${parsed.hostname}`);
  }
  return parsed.origin;
}
async function executeServerExchangeOrder(input) {
  const {
    exchangeId = "binance",
    apiKey,
    apiSecret,
    isTestnet = false,
    marketType = "SPOT",
    spotBaseUrl,
    futuresBaseUrl,
    leverage,
    marginType,
    reduceOnly = false,
    positionSide,
    symbol,
    side,
    type = "MARKET",
    quantity,
    quoteOrderQty,
    price
  } = input;
  if (!apiKey || !apiSecret || !symbol || !side) {
    return {
      ok: false,
      status: 400,
      error: "Missing required exchange credentials or order parameters."
    };
  }
  const cleanSymbol = normalizeBinancePair(symbol);
  const cleanSide = String(side).toUpperCase() === "SELL" ? "SELL" : "BUY";
  const cleanType = String(type).toUpperCase() === "LIMIT" ? "LIMIT" : "MARKET";
  const isFuturesOrder = String(marketType).toUpperCase() === "FUTURES";
  if (exchangeId === "bybit") {
    const baseUrl2 = isTestnet ? "https://api-testnet.bybit.com" : "https://api.bybit.com";
    const ts = Date.now().toString();
    const recvWindow = "5000";
    const category = isFuturesOrder ? "linear" : "spot";
    const bodyPayload = {
      category,
      symbol: cleanSymbol,
      side: cleanSide === "BUY" ? "Buy" : "Sell",
      orderType: cleanType === "LIMIT" ? "Limit" : "Market",
      qty: String(!isFuturesOrder && cleanType === "MARKET" && cleanSide === "BUY" && quoteOrderQty ? quoteOrderQty : quantity)
    };
    if (!isFuturesOrder && cleanType === "MARKET" && cleanSide === "BUY" && quoteOrderQty) {
      bodyPayload.marketUnit = "quoteCoin";
    }
    if (cleanType === "LIMIT" && price) {
      bodyPayload.price = String(price);
    }
    if (isFuturesOrder && reduceOnly) {
      bodyPayload.reduceOnly = true;
    }
    const rawBody = JSON.stringify(bodyPayload);
    const sign = signHmacSha256(apiSecret, `${ts}${apiKey}${recvWindow}${rawBody}`);
    const bybitRes = await fetch(`${baseUrl2}/v5/order/create`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-BAPI-API-KEY": apiKey,
        "X-BAPI-SIGN": sign,
        "X-BAPI-TIMESTAMP": ts,
        "X-BAPI-RECV-WINDOW": recvWindow
      },
      body: rawBody,
      signal: AbortSignal.timeout(7e3)
    });
    const json = await bybitRes.json().catch(() => ({}));
    if (!bybitRes.ok || json.retCode !== 0) {
      return {
        ok: false,
        status: 400,
        error: json?.retMsg || `Bybit order rejected (HTTP ${bybitRes.status})`
      };
    }
    return {
      ok: true,
      status: 200,
      data: {
        exchangeOrderId: String(json?.result?.orderId || ""),
        symbol: cleanSymbol,
        side: cleanSide,
        type: cleanType,
        status: cleanType === "MARKET" ? "FILLED" : "OPEN",
        executedQty: Number(quantity || 0),
        executedPrice: Number(price || 0),
        cummulativeQuoteQty: Number(quoteOrderQty || Number(quantity || 0) * Number(price || 0)),
        fee: Number(quoteOrderQty || Number(quantity || 0) * Number(price || 0)) * (isFuturesOrder ? 5e-4 : 1e-3),
        feeAsset: "USDT",
        executionVenue: isFuturesOrder ? isTestnet ? "BYBIT_FUTURES_TESTNET" : "BYBIT_FUTURES_MAINNET" : isTestnet ? "BYBIT_TESTNET" : "BYBIT_MAINNET"
      }
    };
  }
  if (isFuturesOrder) {
    let baseUrl2;
    try {
      baseUrl2 = resolveSafeExchangeBaseUrl(
        futuresBaseUrl,
        isTestnet ? "https://testnet.binancefuture.com" : "https://fapi.binance.com"
      );
    } catch (e) {
      return { ok: false, status: 400, error: e?.message || "Unsupported exchange endpoint host." };
    }
    const filters2 = await getBinanceSymbolFilters(baseUrl2, cleanSymbol, true);
    if (marginType === "ISOLATED" || marginType === "CROSS") {
      const mParams = new URLSearchParams();
      mParams.set("symbol", cleanSymbol);
      mParams.set("marginType", marginType === "CROSS" ? "CROSSED" : "ISOLATED");
      await signedBinanceRequest({
        baseUrl: baseUrl2,
        path: "/fapi/v1/marginType",
        timePath: "/fapi/v1/time",
        method: "POST",
        apiKey,
        apiSecret,
        queryParams: mParams
      }).catch(() => {
      });
    }
    if (typeof leverage === "number" && leverage >= 1 && leverage <= 50) {
      const lParams = new URLSearchParams();
      lParams.set("symbol", cleanSymbol);
      lParams.set("leverage", String(Math.round(leverage)));
      await signedBinanceRequest({
        baseUrl: baseUrl2,
        path: "/fapi/v1/leverage",
        timePath: "/fapi/v1/time",
        method: "POST",
        apiKey,
        apiSecret,
        queryParams: lParams
      }).catch(() => {
      });
    }
    const rawQty = Number(quantity) > 0 ? Number(quantity) : quoteOrderQty && Number(price) > 0 ? Number(quoteOrderQty) / Number(price) : 0;
    const roundedQtyStr = roundToStepSize(rawQty, filters2.stepSize);
    if (parseFloat(roundedQtyStr) <= 0) {
      return {
        ok: false,
        status: 400,
        error: `Futures order quantity too small for ${cleanSymbol} stepSize ${filters2.stepSize}. Increase investment amount.`
      };
    }
    const orderParams = new URLSearchParams();
    orderParams.set("symbol", cleanSymbol);
    orderParams.set("side", cleanSide);
    orderParams.set("type", cleanType);
    orderParams.set("quantity", roundedQtyStr);
    if (reduceOnly) {
      orderParams.set("reduceOnly", "true");
    }
    if (cleanType === "LIMIT" && price) {
      orderParams.set("timeInForce", "GTC");
      orderParams.set("price", roundToStepSize(Number(price), filters2.tickSize));
    }
    let futResp = await signedBinanceRequest({
      baseUrl: baseUrl2,
      path: "/fapi/v1/order",
      timePath: "/fapi/v1/time",
      method: "POST",
      apiKey,
      apiSecret,
      queryParams: orderParams,
      timeoutMs: 8e3
    });
    if (!futResp.ok && futResp.data?.code === -4061) {
      const hedgeParams = new URLSearchParams(orderParams.toString());
      hedgeParams.delete("reduceOnly");
      hedgeParams.set("positionSide", positionSide === "SHORT" ? "SHORT" : "LONG");
      futResp = await signedBinanceRequest({
        baseUrl: baseUrl2,
        path: "/fapi/v1/order",
        timePath: "/fapi/v1/time",
        method: "POST",
        apiKey,
        apiSecret,
        queryParams: hedgeParams,
        timeoutMs: 8e3
      });
    }
    if (!futResp.ok) {
      return {
        ok: false,
        status: 400,
        error: futResp.data?.msg || `Binance Futures order failed (HTTP ${futResp.status})`,
        code: futResp.data?.code
      };
    }
    const result2 = futResp.data || {};
    const executedQty2 = parseFloat(result2.executedQty || result2.origQty || roundedQtyStr);
    const cumQuote = parseFloat(result2.cumQuote || "0");
    const avgPrice = parseFloat(result2.avgPrice || "0") > 0 ? parseFloat(result2.avgPrice) : executedQty2 > 0 && cumQuote > 0 ? cumQuote / executedQty2 : parseFloat(result2.price || String(price || 0));
    const notionalVal = cumQuote > 0 ? cumQuote : executedQty2 * avgPrice;
    return {
      ok: true,
      status: 200,
      data: {
        exchangeOrderId: String(result2.orderId),
        symbol: cleanSymbol,
        side: cleanSide,
        type: cleanType,
        status: result2.status === "FILLED" || cleanType === "MARKET" ? "FILLED" : "OPEN",
        executedQty: executedQty2,
        executedPrice: avgPrice,
        cummulativeQuoteQty: notionalVal,
        fee: notionalVal * 5e-4,
        feeAsset: "USDT",
        executionVenue: isTestnet ? "BINANCE_FUTURES_TESTNET" : "BINANCE_FUTURES_MAINNET"
      }
    };
  }
  let baseUrl;
  try {
    baseUrl = resolveSafeExchangeBaseUrl(
      spotBaseUrl,
      isTestnet ? "https://testnet.binance.vision" : "https://api.binance.com"
    );
  } catch (e) {
    return { ok: false, status: 400, error: e?.message || "Unsupported exchange endpoint host." };
  }
  const filters = await getBinanceSymbolFilters(baseUrl, cleanSymbol, false);
  const params = new URLSearchParams();
  params.set("symbol", cleanSymbol);
  params.set("side", cleanSide);
  params.set("type", cleanType);
  if (cleanType === "LIMIT") {
    if (!price || !quantity) {
      return { ok: false, status: 400, error: "LIMIT orders require price and quantity." };
    }
    params.set("timeInForce", "GTC");
    params.set("price", roundToStepSize(Number(price), filters.tickSize));
    params.set("quantity", roundToStepSize(Number(quantity), filters.stepSize));
  } else if (cleanSide === "BUY" && quoteOrderQty && Number(quoteOrderQty) > 0) {
    params.set("quoteOrderQty", Number(quoteOrderQty).toFixed(2));
  } else {
    const roundedQtyStr = roundToStepSize(Number(quantity), filters.stepSize);
    if (parseFloat(roundedQtyStr) <= 0) {
      return {
        ok: false,
        status: 400,
        error: `Spot order quantity too small for ${cleanSymbol} stepSize ${filters.stepSize}.`
      };
    }
    params.set("quantity", roundedQtyStr);
  }
  const spotResp = await signedBinanceRequest({
    baseUrl,
    path: "/api/v3/order",
    timePath: "/api/v3/time",
    method: "POST",
    apiKey,
    apiSecret,
    queryParams: params,
    timeoutMs: 8e3
  });
  if (!spotResp.ok) {
    return {
      ok: false,
      status: 400,
      error: spotResp.data?.msg || `Binance Spot order failed (HTTP ${spotResp.status})`,
      code: spotResp.data?.code
    };
  }
  const result = spotResp.data || {};
  const executedQty = parseFloat(result.executedQty || result.origQty || "0");
  const cummulativeQuoteQty = parseFloat(result.cummulativeQuoteQty || "0");
  const avgFillPrice = executedQty > 0 && cummulativeQuoteQty > 0 ? cummulativeQuoteQty / executedQty : parseFloat(result.price || String(price || 0));
  const fills = Array.isArray(result.fills) ? result.fills : [];
  const totalCommissionUsdt = fills.reduce((acc, f) => {
    const comm = parseFloat(f.commission || "0");
    const fillPx = parseFloat(f.price || String(avgFillPrice || 0));
    if (f.commissionAsset === "USDT" || f.commissionAsset === "FDUSD" || f.commissionAsset === "USDC") {
      return acc + comm;
    }
    return acc + comm * fillPx;
  }, 0);
  return {
    ok: true,
    status: 200,
    data: {
      exchangeOrderId: String(result.orderId),
      symbol: cleanSymbol,
      side: cleanSide,
      type: cleanType,
      status: result.status === "FILLED" ? "FILLED" : "OPEN",
      executedQty,
      executedPrice: avgFillPrice,
      cummulativeQuoteQty,
      fee: totalCommissionUsdt || cummulativeQuoteQty * 1e-3,
      feeAsset: fills[0]?.commissionAsset || "USDT",
      executionVenue: isTestnet ? "BINANCE_TESTNET" : "BINANCE_MAINNET"
    }
  };
}
app.post("/api/exchange/order", async (req, res) => {
  try {
    const result = await executeServerExchangeOrder(req.body || {});
    if (!result.ok) {
      return res.status(result.status).json({
        success: false,
        error: result.error,
        ...result.code !== void 0 ? { code: result.code } : {}
      });
    }
    return res.json({ success: true, data: result.data });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
app.post("/api/exchange/cancel", async (req, res) => {
  try {
    const {
      exchangeId = "binance",
      apiKey,
      apiSecret,
      isTestnet = false,
      marketType = "SPOT",
      spotBaseUrl,
      futuresBaseUrl,
      symbol,
      orderId
    } = req.body || {};
    if (!apiKey || !apiSecret || !symbol || !orderId) {
      return res.status(400).json({ success: false, error: "Missing required fields to cancel order." });
    }
    const cleanSymbol = normalizeBinancePair(symbol);
    const isFuturesOrder = String(marketType).toUpperCase() === "FUTURES";
    if (exchangeId === "binance") {
      let baseUrl;
      try {
        baseUrl = isFuturesOrder ? resolveSafeExchangeBaseUrl(
          futuresBaseUrl,
          isTestnet ? "https://testnet.binancefuture.com" : "https://fapi.binance.com"
        ) : resolveSafeExchangeBaseUrl(
          spotBaseUrl,
          isTestnet ? "https://testnet.binance.vision" : "https://api.binance.com"
        );
      } catch (e) {
        return res.status(400).json({ success: false, error: e?.message || "Unsupported exchange endpoint host." });
      }
      const qp = new URLSearchParams();
      qp.set("symbol", cleanSymbol);
      qp.set("orderId", String(orderId));
      const cancelResp = await signedBinanceRequest({
        baseUrl,
        path: isFuturesOrder ? "/fapi/v1/order" : "/api/v3/order",
        timePath: isFuturesOrder ? "/fapi/v1/time" : "/api/v3/time",
        method: "DELETE",
        apiKey,
        apiSecret,
        queryParams: qp,
        timeoutMs: 5e3
      });
      if (!cancelResp.ok) {
        return res.status(400).json({ success: false, error: cancelResp.data?.msg || "Cancel order failed" });
      }
      return res.json({ success: true, data: cancelResp.data });
    }
    return res.status(400).json({ success: false, error: "Cancel endpoint currently supports Binance orders." });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
app.get("/api/v1/demo/ticker", (req, res) => {
  res.json({
    status: "success",
    data: {
      symbol: "BTC/USDT",
      bid: 73782,
      ask: 73786.5,
      last: 73785.12,
      high24h: 74996.01,
      low24h: 72727.27,
      volume24h: 12902e5,
      timestamp: Date.now()
    }
  });
});
app.get("/api/v1/demo/balance", (req, res) => {
  const authHeader = req.headers["x-api-key"] || req.headers["authorization"];
  res.json({
    status: "success",
    apiKeyUsed: authHeader || "auv_demo_7f8a91b2c3d4e5f6g7h8i9j0",
    balances: {
      USDT: { free: 32450.2, locked: 16070.25 },
      BTC: { free: 0.185, locked: 0.05 },
      ETH: { free: 2.45, locked: 0 },
      SOL: { free: 14.2, locked: 0 }
    }
  });
});
app.post("/api/v1/demo/order", (req, res) => {
  const { symbol, side, type, price, amount } = req.body;
  const orderId = "ord_demo_" + Math.random().toString(36).substring(2, 9);
  const executionPrice = price || (symbol === "ETH/USDT" ? 2063.57 : symbol === "SOL/USDT" ? 83.48 : 73785.12);
  res.json({
    status: "success",
    order: {
      orderId,
      symbol: symbol || "BTC/USDT",
      side: side || "BUY",
      type: type || "MARKET",
      price: executionPrice,
      amount: amount || 0.05,
      executedQty: amount || 0.05,
      cumulativeQuoteQty: executionPrice * (amount || 0.05),
      status: "FILLED",
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    }
  });
});
app.post("/api/v1/demo/execute-code", (req, res) => {
  const { code, language } = req.body;
  const outputLogs = [];
  outputLogs.push(`[SYSTEM] Initializing ${language === "python" ? "Python 3.11" : "Node.js v20"} Sandbox Environment...`);
  outputLogs.push(`[AUTH] Authenticating demo API Key: auv_demo_7f8a91b... OK`);
  outputLogs.push(`[API] GET /api/v1/demo/ticker -> BTC/USDT Last: $88,450.25 (24h Change: +3.42%)`);
  if (code.includes("BUY") || code.includes("order") || code.includes("place_order")) {
    outputLogs.push(`[STRATEGY] Condition triggered! Price > SMA(20).`);
    outputLogs.push(`[ORDER] POST /api/v1/demo/order -> Executed MARKET BUY 0.05 BTC @ $88,450.25`);
    outputLogs.push(`[PORTFOLIO] Balance Updated: free USDT $28,027.68 | free BTC 0.235 BTC`);
    outputLogs.push(`[SUCCESS] Paper Trade order executed successfully! Order ID: ord_demo_x9281a`);
  } else {
    outputLogs.push(`[STRATEGY] Evaluating indicators... RSI = 54.2 (Neutral). No order triggered.`);
    outputLogs.push(`[SYSTEM] Script completed with return code 0.`);
  }
  res.json({
    success: true,
    executionTimeMs: Math.floor(120 + Math.random() * 80),
    logs: outputLogs
  });
});
function normalizeServerTelegramToken(rawInput) {
  let token = typeof rawInput === "string" ? rawInput.trim() : "";
  if (!token) return "";
  const urlMatch = token.match(/https?:\/\/api\.telegram\.org\/bot([^/?\s]+)/i);
  if (urlMatch && urlMatch[1]) {
    token = urlMatch[1].trim();
  }
  const botPrefixMatch = token.match(/^bot(\d+:[A-Za-z0-9_-]+)$/i);
  if (botPrefixMatch && botPrefixMatch[1]) {
    token = botPrefixMatch[1].trim();
  }
  return token;
}
function resolveServerTelegramToken(rawInput, allowScannerServerFallback = false) {
  const direct = normalizeServerTelegramToken(rawInput);
  if (direct) return direct;
  if (allowScannerServerFallback) {
    return normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN);
  }
  return "";
}
function extractDetectedTelegramChats(updates) {
  const seen = /* @__PURE__ */ new Set();
  const chats = [];
  for (let i = updates.length - 1; i >= 0; i--) {
    const u = updates[i];
    const candidates = [
      u?.message?.forward_origin?.chat,
      u?.message?.forward_from_chat,
      u?.channel_post?.chat,
      u?.edited_channel_post?.chat,
      u?.my_chat_member?.chat,
      u?.chat_member?.chat,
      u?.message?.chat,
      u?.callback_query?.message?.chat
    ];
    for (const chatObj of candidates) {
      if (!chatObj || chatObj.id === void 0 || chatObj.id === null) continue;
      const cid = String(chatObj.id);
      if (seen.has(cid)) continue;
      seen.add(cid);
      const label = chatObj.title || (chatObj.username ? `@${chatObj.username}` : "") || [chatObj.first_name, chatObj.last_name].filter(Boolean).join(" ") || cid;
      chats.push({
        chatId: cid,
        label,
        type: String(chatObj.type || "private")
      });
    }
  }
  return chats.sort((a, b) => {
    const rank = (t) => t === "channel" ? 0 : t === "supergroup" ? 1 : 2;
    return rank(a.type) - rank(b.type);
  });
}
function formatTelegramDeliveryError(rawDesc) {
  const lower = (rawDesc || "").toLowerCase();
  if (lower.includes("chat not found")) {
    return 'Telegram says "chat not found": Open your bot in Telegram, press Start (/start), or verify your numeric Chat ID.';
  }
  if (lower.includes("bot was blocked") || lower.includes("user is deactivated") || lower.includes("forbidden")) {
    return "Telegram bot cannot message this chat (blocked or not started). Open your bot in Telegram and send /start.";
  }
  if (lower.includes("unauthorized") || lower.includes("not found")) {
    return "Invalid Telegram Bot Token (Unauthorized). Copy the exact token from @BotFather.";
  }
  return rawDesc || "Telegram API returned an error. Please verify your Bot Token and Chat ID.";
}
app.get("/api/scanner-bot/channel-status", async (_req, res) => {
  try {
    const serverToken = normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN);
    if (!serverToken || !serverToken.includes(":")) {
      return res.json({ success: true, serverTokenConfigured: false, chats: [] });
    }
    const allowed = encodeURIComponent(
      JSON.stringify(["message", "channel_post", "edited_channel_post", "my_chat_member", "chat_member"])
    );
    const [meRes, updRes] = await Promise.all([
      fetch(`https://api.telegram.org/bot${encodeURIComponent(serverToken)}/getMe`, {
        method: "GET",
        signal: AbortSignal.timeout(6e3)
      }),
      fetch(`https://api.telegram.org/bot${encodeURIComponent(serverToken)}/getUpdates?limit=25&allowed_updates=${allowed}`, {
        method: "GET",
        signal: AbortSignal.timeout(6e3)
      })
    ]);
    const meData = await meRes.json().catch(() => null);
    const updData = await updRes.json().catch(() => null);
    if (!meRes.ok || !meData?.ok) {
      return res.json({
        success: false,
        serverTokenConfigured: false,
        error: formatTelegramDeliveryError(String(meData?.description || "Invalid server bot token.")),
        chats: []
      });
    }
    const updates = updRes.ok && updData?.ok && Array.isArray(updData.result) ? updData.result : [];
    const chats = extractDetectedTelegramChats(updates);
    const preferredChannel = chats.find((c) => c.type === "channel" || c.type === "supergroup") || null;
    return res.json({
      success: true,
      serverTokenConfigured: true,
      botUsername: String(meData.result?.username || ""),
      botName: String(meData.result?.first_name || ""),
      chats,
      detectedChannelId: preferredChannel?.chatId || "",
      detectedChannelLabel: preferredChannel?.label || ""
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      serverTokenConfigured: false,
      error: err?.message || "Failed to verify server Telegram scanner bot status.",
      chats: []
    });
  }
});
app.post("/api/telegram/send", async (req, res) => {
  try {
    const rawToken = resolveServerTelegramToken(
      req.body?.botToken,
      Boolean(req.body?.useServerScannerToken)
    );
    const rawChatId = typeof req.body?.chatId === "string" || typeof req.body?.chatId === "number" ? String(req.body.chatId).trim() : "";
    const rawMessage = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!rawToken || !rawChatId || !rawMessage) {
      return res.status(400).json({ success: false, error: "botToken, chatId, and message are required." });
    }
    if (!rawToken.includes(":") || rawToken.length < 10) {
      return res.status(400).json({ success: false, error: "Invalid Telegram Bot Token format (must look like 123456789:AAH...)." });
    }
    if (rawChatId.length < 2) {
      return res.status(400).json({ success: false, error: "Invalid Telegram Chat ID or Channel ID." });
    }
    if (rawMessage.length > 4096) {
      return res.status(400).json({ success: false, error: "Telegram message exceeds 4096 character limit." });
    }
    const url = `https://api.telegram.org/bot${encodeURIComponent(rawToken)}/sendMessage`;
    const tgRes = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: rawChatId,
        text: rawMessage,
        parse_mode: "HTML",
        disable_web_page_preview: true
      }),
      signal: AbortSignal.timeout(8e3)
    });
    const tgData = await tgRes.json();
    if (tgRes.ok && tgData.ok) {
      return res.json({ success: true, result: tgData.result });
    }
    return res.status(400).json({
      success: false,
      error: formatTelegramDeliveryError(String(tgData?.description || ""))
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: err?.message || "Telegram network delivery failed. Check outbound connection or token validity."
    });
  }
});
app.post("/api/telegram/detect-chat", async (req, res) => {
  try {
    const rawToken = resolveServerTelegramToken(
      req.body?.botToken,
      Boolean(req.body?.useServerScannerToken)
    );
    if (!rawToken || !rawToken.includes(":") || rawToken.length < 10) {
      return res.status(400).json({ success: false, error: "Valid Telegram Bot Token is required first." });
    }
    const allowed = encodeURIComponent(
      JSON.stringify(["message", "channel_post", "edited_channel_post", "my_chat_member", "chat_member"])
    );
    const url = `https://api.telegram.org/bot${encodeURIComponent(rawToken)}/getUpdates?limit=25&allowed_updates=${allowed}`;
    const tgRes = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(8e3)
    });
    const tgData = await tgRes.json();
    if (!tgRes.ok || !tgData.ok) {
      return res.status(400).json({
        success: false,
        error: formatTelegramDeliveryError(String(tgData?.description || "Could not verify Bot Token with Telegram API."))
      });
    }
    const updates = Array.isArray(tgData.result) ? tgData.result : [];
    const chats = extractDetectedTelegramChats(updates);
    return res.json({ success: true, chats });
  } catch (err) {
    res.status(500).json({
      success: false,
      error: err?.message || "Failed to query Telegram updates."
    });
  }
});
var cachedFirebaseWebApiKey = null;
function getFirebaseWebApiKey() {
  if (cachedFirebaseWebApiKey !== null) return cachedFirebaseWebApiKey;
  try {
    const cfgPath = path.resolve(__dirname, "firebase-applet-config.json");
    const raw = fs.readFileSync(cfgPath, "utf-8");
    const parsed = JSON.parse(raw);
    const val = typeof parsed?.apiKey === "string" ? parsed.apiKey.trim() : "";
    cachedFirebaseWebApiKey = val;
    return val;
  } catch {
    cachedFirebaseWebApiKey = "";
    return "";
  }
}
var verifiedIdTokenCache = /* @__PURE__ */ new Map();
async function verifyFirebaseBearerToken(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) return null;
  const tokenHash = crypto.createHash("sha256").update(idToken).digest("hex");
  const cached = verifiedIdTokenCache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    return { uid: cached.uid, emailVerified: cached.emailVerified };
  }
  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(7e3)
      }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    if (!user?.localId) return null;
    const verified = { uid: String(user.localId), emailVerified: Boolean(user.emailVerified) };
    if (verifiedIdTokenCache.size > 500) verifiedIdTokenCache.clear();
    verifiedIdTokenCache.set(tokenHash, { ...verified, expiresAt: Date.now() + 6e4 });
    return verified;
  } catch {
    return null;
  }
}
var COMMUNITY_MEDIA_DIR = path.resolve(__dirname, "data", "community-media");
var COMMUNITY_MEDIA_MAX_BYTES = 25 * 1024 * 1024;
var COMMUNITY_MEDIA_ID_RE = /^cm_[0-9]+_[a-f0-9]+\.(png|jpe?g|webp|gif|mp4|webm|mov|m4v|pdf)$/i;
var EXTENSION_MIME_MAP = {
  png: { mime: "image/png", kind: "IMAGE" },
  jpg: { mime: "image/jpeg", kind: "IMAGE" },
  jpeg: { mime: "image/jpeg", kind: "IMAGE" },
  webp: { mime: "image/webp", kind: "IMAGE" },
  gif: { mime: "image/gif", kind: "IMAGE" },
  mp4: { mime: "video/mp4", kind: "VIDEO" },
  webm: { mime: "video/webm", kind: "VIDEO" },
  mov: { mime: "video/quicktime", kind: "VIDEO" },
  m4v: { mime: "video/x-m4v", kind: "VIDEO" },
  pdf: { mime: "application/pdf", kind: "PDF" }
};
var MIME_EXTENSION_FALLBACK = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-m4v": "m4v",
  "application/pdf": "pdf"
};
function resolveSafeMediaExt(originalName, contentTypeHeader) {
  const cleanMime = contentTypeHeader.split(";")[0].trim().toLowerCase();
  const match = originalName.toLowerCase().match(/\.([a-z0-9]+)$/);
  const extFromName = match?.[1] || "";
  if (extFromName && EXTENSION_MIME_MAP[extFromName]) {
    return extFromName;
  }
  if (cleanMime && MIME_EXTENSION_FALLBACK[cleanMime]) {
    return MIME_EXTENSION_FALLBACK[cleanMime];
  }
  return null;
}
app.post(
  "/api/community/media",
  express.raw({ type: "*/*", limit: "26mb" }),
  async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ success: false, error: "Authentication required to upload media." });
      }
      if (!authUser.emailVerified) {
        return res.status(403).json({ success: false, error: "Verified email required to upload media." });
      }
      const rawBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (rawBuf.length === 0) {
        return res.status(400).json({ success: false, error: "Empty file payload." });
      }
      if (rawBuf.length > COMMUNITY_MEDIA_MAX_BYTES) {
        return res.status(413).json({ success: false, error: "File exceeds the 25 MB limit." });
      }
      let rawFileName = "attachment";
      const headerName = typeof req.headers["x-file-name"] === "string" ? req.headers["x-file-name"] : "";
      if (headerName) {
        try {
          rawFileName = decodeURIComponent(headerName);
        } catch {
          rawFileName = headerName;
        }
      }
      const safeDisplayName = path.basename(rawFileName).replace(/[^\w.\-\s()]/g, "_").slice(0, 140) || "attachment";
      const contentType = typeof req.headers["content-type"] === "string" ? req.headers["content-type"] : "";
      const ext = resolveSafeMediaExt(safeDisplayName, contentType);
      if (!ext || !EXTENSION_MIME_MAP[ext]) {
        return res.status(400).json({
          success: false,
          error: "Only PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, M4V, and PDF files are allowed."
        });
      }
      const info = EXTENSION_MIME_MAP[ext];
      const mediaId = `cm_${Date.now()}_${crypto.randomBytes(6).toString("hex")}.${ext}`;
      await fs.promises.mkdir(COMMUNITY_MEDIA_DIR, { recursive: true });
      const targetPath = path.resolve(COMMUNITY_MEDIA_DIR, mediaId);
      if (!targetPath.startsWith(COMMUNITY_MEDIA_DIR + path.sep)) {
        return res.status(400).json({ success: false, error: "Invalid target path." });
      }
      await fs.promises.writeFile(targetPath, rawBuf);
      return res.json({
        success: true,
        mediaId,
        url: `/api/community/media/${mediaId}`,
        name: safeDisplayName,
        mimeType: info.mime,
        kind: info.kind,
        sizeBytes: rawBuf.length
      });
    } catch (err) {
      return res.status(500).json({
        success: false,
        error: err?.message || "Community media upload failed."
      });
    }
  }
);
app.get("/api/community/media/:mediaId", async (req, res) => {
  try {
    const rawId = String(req.params.mediaId || "").trim();
    if (!COMMUNITY_MEDIA_ID_RE.test(rawId)) {
      return res.status(400).json({ success: false, error: "Invalid media ID." });
    }
    const ext = rawId.split(".").pop()?.toLowerCase() || "";
    const info = EXTENSION_MIME_MAP[ext];
    if (!info) {
      return res.status(400).json({ success: false, error: "Unsupported media type." });
    }
    const resolvedPath = path.resolve(COMMUNITY_MEDIA_DIR, rawId);
    if (!resolvedPath.startsWith(COMMUNITY_MEDIA_DIR + path.sep)) {
      return res.status(403).json({ success: false, error: "Forbidden path." });
    }
    const exists = await fs.promises.access(resolvedPath, fs.constants.R_OK).then(() => true).catch(() => false);
    if (!exists) {
      return res.status(404).json({ success: false, error: "Media file not found." });
    }
    const isDownload = req.query?.download === "1";
    res.setHeader("Content-Type", info.mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("Content-Disposition", isDownload ? "attachment" : "inline");
    return res.sendFile(resolvedPath);
  } catch {
    return res.status(500).json({ success: false, error: "Failed to serve media." });
  }
});
async function sendServerTelegramHtmlAlert(botTokenRaw, chatIdRaw, htmlMessage) {
  const token = normalizeServerTelegramToken(botTokenRaw);
  const chatId = typeof chatIdRaw === "string" || typeof chatIdRaw === "number" ? String(chatIdRaw).trim() : "";
  if (!token || !token.includes(":") || !chatId || !htmlMessage) return false;
  try {
    const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
    const tgRes = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlMessage.slice(0, 4096),
        parse_mode: "HTML",
        disable_web_page_preview: true
      }),
      signal: AbortSignal.timeout(7e3)
    });
    const tgData = await tgRes.json().catch(() => ({}));
    return Boolean(tgRes.ok && tgData?.ok);
  } catch {
    return false;
  }
}
var RUNNER_CACHE_DIR = path.resolve(__dirname, ".runner-cache");
function loadFirebaseProjectId() {
  try {
    const cfgPath = path.resolve(__dirname, "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
      if (typeof parsed?.projectId === "string" && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch {
  }
  return process.env.FIREBASE_PROJECT_ID || "gen-lang-client-0743828830";
}
var FIREBASE_PROJECT_ID = loadFirebaseProjectId();
var firebaseCertsCache = {
  expiresAt: 0,
  certs: {}
};
async function getGoogleSecureTokenCerts() {
  if (Date.now() < firebaseCertsCache.expiresAt && Object.keys(firebaseCertsCache.certs).length > 0) {
    return firebaseCertsCache.certs;
  }
  const res = await fetch(
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com",
    { signal: AbortSignal.timeout(6e3) }
  );
  if (!res.ok) {
    if (Object.keys(firebaseCertsCache.certs).length > 0) {
      return firebaseCertsCache.certs;
    }
    throw new Error(`Failed to fetch Firebase verification certs (HTTP ${res.status})`);
  }
  const certs = await res.json();
  const cacheHeader = res.headers.get("cache-control") || "";
  const maxAgeMatch = cacheHeader.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(6e4, Number(maxAgeMatch[1]) * 1e3) : 36e5;
  firebaseCertsCache = {
    expiresAt: Date.now() + ttlMs,
    certs
  };
  return certs;
}
function decodeBase64UrlToBuffer(segment) {
  const padded = segment.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  const fixed = mod === 0 ? padded : padded + "=".repeat(4 - mod);
  return Buffer.from(fixed, "base64");
}
async function verifyFirebaseIdTokenFromRequest(req) {
  const authHeader = String(req.headers.authorization || "").trim();
  if (!authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 8192) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(decodeBase64UrlToBuffer(parts[0]).toString("utf-8"));
    const payload = JSON.parse(decodeBase64UrlToBuffer(parts[1]).toString("utf-8"));
    const signatureBuf = decodeBase64UrlToBuffer(parts[2]);
    if (header?.alg !== "RS256" || typeof header?.kid !== "string" || !header.kid) {
      return null;
    }
    const nowSec = Math.floor(Date.now() / 1e3);
    const expectedIss = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
    if (payload?.aud !== FIREBASE_PROJECT_ID || payload?.iss !== expectedIss) {
      return null;
    }
    if (!isValidRunnerUid(payload?.sub)) {
      return null;
    }
    if (payload?.email_verified !== true) {
      return null;
    }
    if (typeof payload?.exp !== "number" || payload.exp <= nowSec) {
      return null;
    }
    if (typeof payload?.iat !== "number" || payload.iat > nowSec + 300) {
      return null;
    }
    if (typeof payload?.auth_time !== "number" || payload.auth_time > nowSec + 300) {
      return null;
    }
    let certs = await getGoogleSecureTokenCerts();
    let pem = certs[header.kid];
    if (!pem) {
      firebaseCertsCache.expiresAt = 0;
      certs = await getGoogleSecureTokenCerts();
      pem = certs[header.kid];
    }
    if (!pem) return null;
    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    if (!verifier.verify(pem, signatureBuf)) {
      return null;
    }
    return {
      uid: payload.sub,
      email: typeof payload.email === "string" ? payload.email : void 0
    };
  } catch {
    return null;
  }
}
var serverRunnerSessions = /* @__PURE__ */ new Map();
var serverPendingRealBotIds = /* @__PURE__ */ new Map();
var serverSentTelegramKeys = /* @__PURE__ */ new Map();
var serverTickerHistoryCache = /* @__PURE__ */ new Map();
var serverChartAnalysisCache = /* @__PURE__ */ new Map();
function getRunnerSessionFilePath(uid) {
  if (!isValidRunnerUid(uid)) {
    throw new Error("Invalid runner session UID");
  }
  const resolved = path.resolve(RUNNER_CACHE_DIR, `${uid}.json`);
  if (!resolved.startsWith(RUNNER_CACHE_DIR + path.sep)) {
    throw new Error("Invalid runner session path");
  }
  return resolved;
}
function hasServerExchangeCredentials(k) {
  return Boolean(k && typeof k.apiKey === "string" && k.apiKey.trim() && typeof k.apiSecret === "string" && k.apiSecret.trim());
}
async function persistRunnerSessionToDisk(session) {
  try {
    await fs.promises.mkdir(RUNNER_CACHE_DIR, { recursive: true });
    const filePath = getRunnerSessionFilePath(session.uid);
    const sanitized = sanitizeSessionForDisk(session);
    await fs.promises.writeFile(filePath, JSON.stringify(sanitized), "utf-8");
  } catch {
  }
}
function loadRunnerSessionsFromDisk() {
  try {
    if (!fs.existsSync(RUNNER_CACHE_DIR)) return;
    const files = fs.readdirSync(RUNNER_CACHE_DIR);
    for (const fileName of files) {
      if (!fileName.endsWith(".json")) continue;
      const uid = fileName.slice(0, -5);
      if (!isValidRunnerUid(uid)) continue;
      try {
        const filePath = getRunnerSessionFilePath(uid);
        const raw = fs.readFileSync(filePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || parsed.uid !== uid) continue;
        const restored = {
          uid,
          enabled: parsed.enabled !== false,
          forceAlwaysServer: Boolean(parsed.forceAlwaysServer),
          autoTradeEnabled: parsed.autoTradeEnabled !== false,
          clientVisible: false,
          lastClientHeartbeatAt: Number(parsed.lastClientSyncAt || 0),
          lastClientSyncAt: Number(parsed.lastClientSyncAt || 0),
          bots: Array.isArray(parsed.bots) ? parsed.bots : [],
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          profile: parsed.profile || {},
          exchangeKeys: [],
          serverRevision: Number(parsed.serverRevision || 1),
          serverTickCount: Number(parsed.serverTickCount || 0),
          serverTradesExecuted: Number(parsed.serverTradesExecuted || 0),
          lastExecutedAt: typeof parsed.lastExecutedAt === "string" ? parsed.lastExecutedAt : void 0,
          recentServerEvents: Array.isArray(parsed.recentServerEvents) ? parsed.recentServerEvents : []
        };
        serverRunnerSessions.set(uid, restored);
      } catch {
      }
    }
  } catch {
  }
}
loadRunnerSessionsFromDisk();
async function fetchServerRunnerLiveTickersAndAnalysis(sessionsToRun) {
  const pairSet = /* @__PURE__ */ new Set();
  const futuresPairSet = /* @__PURE__ */ new Set();
  const spotPairSet = /* @__PURE__ */ new Set();
  for (const s of sessionsToRun) {
    for (const b of s.bots || []) {
      if (b?.status === "RUNNING" && b.pair) {
        pairSet.add(b.pair);
        if (b.strategy === "FUTURES_GRID") futuresPairSet.add(b.pair);
        else spotPairSet.add(b.pair);
      }
    }
  }
  const chartAnalysisByKey = /* @__PURE__ */ new Map();
  if (pairSet.size === 0) {
    return { tickers: [], chartAnalysisByKey };
  }
  const { spotMap, futMap } = await getCombinedBinanceTickerMaps();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const tickers = [];
  for (const pair of pairSet) {
    const cleanSym = normalizeBinancePair(pair);
    const raw = futuresPairSet.has(pair) ? futMap.get(cleanSym) || spotMap.get(cleanSym) : spotMap.get(cleanSym) || futMap.get(cleanSym);
    if (!raw) continue;
    const price = parseFloat(raw.lastPrice || raw.weightedAvgPrice || "0");
    if (!Number.isFinite(price) || price <= 0) continue;
    const prevHist = serverTickerHistoryCache.get(pair) || [];
    const nextHist = prevHist.length === 0 || Math.abs(prevHist[prevHist.length - 1] - price) / price > 1e-5 ? [...prevHist, price].slice(-36) : prevHist;
    serverTickerHistoryCache.set(pair, nextHist);
    const changePct = parseFloat(raw.priceChangePercent || "0");
    const quoteVol = parseFloat(raw.quoteVolume || "0");
    const [baseAssetPart, quoteAssetPart] = pair.split("/");
    tickers.push({
      symbol: pair,
      name: baseAssetPart || cleanSym,
      price,
      change24h: Number.isFinite(changePct) ? changePct : 0,
      volume24h: Number.isFinite(quoteVol) ? quoteVol : 0,
      high24h: parseFloat(raw.highPrice || String(price)),
      low24h: parseFloat(raw.lowPrice || String(price)),
      sparkline: nextHist.length >= 2 ? nextHist : [price * 0.999, price],
      baseAsset: (baseAssetPart || cleanSym.replace(/USDT$/, "")).toUpperCase(),
      quoteAsset: (quoteAssetPart || "USDT").toUpperCase(),
      timestamp: nowMs,
      updatedAt: nowIso,
      source: "BINANCE_LIVE",
      isSynthetic: false
    });
  }
  const klineTasks = [];
  for (const p of spotPairSet) klineTasks.push({ pair: p, isFutures: false, cacheKey: p });
  for (const p of futuresPairSet) klineTasks.push({ pair: p, isFutures: true, cacheKey: `${p}:FUTURES` });
  await Promise.allSettled(
    klineTasks.slice(0, 8).map(async (item) => {
      const existing = serverChartAnalysisCache.get(item.cacheKey);
      if (existing && nowMs - existing.fetchedAt < 6e4) {
        chartAnalysisByKey.set(item.cacheKey, existing.analysis);
        return;
      }
      const cleanSym = normalizeBinancePair(item.pair);
      const url = item.isFutures ? `https://fapi.binance.com/fapi/v1/klines?symbol=${cleanSym}&interval=15m&limit=60` : `https://api.binance.com/api/v3/klines?symbol=${cleanSym}&interval=15m&limit=60`;
      const r = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!r.ok) return;
      const rawKlines = await r.json().catch(() => []);
      if (!Array.isArray(rawKlines) || rawKlines.length < 15) return;
      const candles = rawKlines.map((k) => ({
        timestamp: Number(k[0]),
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5])
      }));
      const analysis = analyzeRealMarket({
        symbol: item.pair,
        timeframe: "15m",
        candles
      });
      serverChartAnalysisCache.set(item.cacheKey, { fetchedAt: Date.now(), analysis });
      chartAnalysisByKey.set(item.cacheKey, analysis);
    })
  );
  return { tickers, chartAnalysisByKey };
}
async function dispatchServerPendingRealOrder(uid, item) {
  const pendingSet = serverPendingRealBotIds.get(uid) || /* @__PURE__ */ new Set();
  if (pendingSet.has(item.bot.id)) return;
  pendingSet.add(item.bot.id);
  serverPendingRealBotIds.set(uid, pendingSet);
  try {
    const confirmedOrders = [];
    for (const ord of item.executedOrders) {
      const isFuturesClose = item.marketType === "FUTURES" && ord.outcome !== "OPEN" && ord.outcome !== "ENTRY";
      const posSide = item.marketType === "FUTURES" ? (isFuturesClose ? item.bot.futuresPosition?.side : ord.side === "BUY" ? "LONG" : "SHORT") || "LONG" : void 0;
      const exchRes = await executeServerExchangeOrder({
        exchangeId: item.exchangeKey.exchangeId,
        apiKey: item.exchangeKey.apiKey,
        apiSecret: item.exchangeKey.apiSecret,
        isTestnet: item.exchangeKey.isTestnet,
        marketType: item.marketType,
        symbol: ord.symbol,
        side: ord.side,
        type: "MARKET",
        quantity: ord.amount,
        price: ord.price,
        leverage: item.marketType === "FUTURES" ? item.bot.config.leverage || 3 : void 0,
        marginType: item.marketType === "FUTURES" ? item.bot.config.marginType || "ISOLATED" : void 0,
        reduceOnly: isFuturesClose,
        positionSide: posSide
      });
      if (!exchRes.ok || !exchRes.data) {
        throw new Error(exchRes.error || "Server exchange order rejected");
      }
      const fillData = exchRes.data;
      const actualPx = fillData.executedPrice > 0 ? fillData.executedPrice : ord.price;
      const actualQty = fillData.executedQty > 0 ? fillData.executedQty : ord.amount;
      confirmedOrders.push({
        ...ord,
        mode: item.botMode,
        isDemo: item.botMode !== "LIVE",
        price: actualPx,
        amount: actualQty,
        total: roundDec(actualPx * actualQty, 2),
        fee: fillData.fee > 0 ? roundDec(fillData.fee, 8) : ord.fee,
        exchangeOrderId: fillData.exchangeOrderId,
        executionVenue: fillData.executionVenue,
        reason: `${ord.reason || ord.side} \xB7 ${fillData.executionVenue} #${fillData.exchangeOrderId}`
      });
    }
    const latestSession = serverRunnerSessions.get(uid);
    if (!latestSession) return;
    const exchNowIso = (/* @__PURE__ */ new Date()).toISOString();
    const firstConfirmed = confirmedOrders[0];
    const venueTag = firstConfirmed?.executionVenue || `${item.exchangeKey.exchangeId.toUpperCase()} ${item.marketType}`;
    const exchLog = {
      id: `l_srv_ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: exchNowIso,
      level: "SUCCESS",
      message: `\u2601\uFE0F\u{1F310} [${venueTag}] Server Executed ${firstConfirmed?.side} #${firstConfirmed?.exchangeOrderId} @ $${firstConfirmed?.price}`
    };
    const isConfirmedFuturesEntry = Boolean(firstConfirmed) && (firstConfirmed.outcome === "OPEN" || firstConfirmed.outcome === "ENTRY");
    const syncedBot = {
      ...item.updatedBot,
      lastActivityAt: exchNowIso,
      openPosition: item.updatedBot.openPosition && firstConfirmed && item.marketType === "SPOT" ? {
        ...item.updatedBot.openPosition,
        entryPrice: firstConfirmed.price,
        quantity: firstConfirmed.amount
      } : item.updatedBot.openPosition,
      futuresPosition: item.updatedBot.futuresPosition && firstConfirmed && item.marketType === "FUTURES" && isConfirmedFuturesEntry ? {
        ...item.updatedBot.futuresPosition,
        entryPrice: firstConfirmed.price,
        quantity: firstConfirmed.amount,
        initialQuantity: firstConfirmed.amount
      } : item.updatedBot.futuresPosition,
      logs: [exchLog, ...item.updatedBot.logs || []].slice(0, 50)
    };
    const nextBots = latestSession.bots.map((b) => b.id === item.bot.id ? syncedBot : b);
    const seen = /* @__PURE__ */ new Set();
    const nextOrders = [...confirmedOrders, ...item.canceledOrders, ...latestSession.orders].filter((o) => {
      if (!o?.id || seen.has(o.id)) return false;
      seen.add(o.id);
      return true;
    }).slice(0, 350);
    let nextProfile = { ...latestSession.profile };
    if (item.marketType === "SPOT" && item.updatedWallet) {
      const avail = roundDec(item.updatedWallet.availableUsdt, 2);
      nextProfile = {
        ...nextProfile,
        demoBalance: item.botMode === "DEMO" ? avail : nextProfile.demoBalance,
        liveBalance: item.botMode === "LIVE" ? avail : nextProfile.liveBalance,
        wallets: {
          ...nextProfile.wallets || {},
          [item.botMode]: item.updatedWallet
        },
        spotHoldings: {
          ...nextProfile.spotHoldings || {},
          [item.botMode]: item.updatedWallet.holdings
        }
      };
    } else if (item.marketType === "FUTURES" && typeof item.updatedFuturesMargin === "number") {
      const avail = roundDec(item.updatedFuturesMargin, 2);
      const curWallet = ensureModeWallet(nextProfile, item.botMode, nextBots, nextOrders);
      const nextWallet = {
        ...curWallet,
        availableUsdt: avail,
        totalCash: roundDec(avail + (curWallet.reservedUsdt || 0), 2),
        updatedAt: exchNowIso
      };
      nextProfile = {
        ...nextProfile,
        demoBalance: item.botMode === "DEMO" ? avail : nextProfile.demoBalance,
        liveBalance: item.botMode === "LIVE" ? avail : nextProfile.liveBalance,
        wallets: {
          ...nextProfile.wallets || {},
          [item.botMode]: nextWallet
        }
      };
    }
    let nextProt = normalizeDailyLossProtection(nextProfile.dailyLossProtection);
    if (item.occurredLoss) {
      nextProt = recordLossOnProtection(nextProt, 1).protection;
    } else if (item.pnlChange > 0) {
      nextProt = recordWinOnProtection(nextProt);
    }
    const reconciled = reconcileDailyLossCircuitBreaker({
      bots: nextBots,
      protection: nextProt,
      orders: nextOrders,
      fallbackMode: item.botMode
    });
    const finalBots = reconciled.bots;
    nextProfile.dailyLossProtection = reconciled.protection;
    const newEvents = confirmedOrders.map((execOrd) => ({
      id: `srv_evt_${execOrd.id}`,
      timestamp: execOrd.timestamp || exchNowIso,
      summary: `[${item.botMode} ${item.marketType}] ${item.bot.name}: ${execOrd.side} ${execOrd.symbol} @ $${execOrd.price} (#${execOrd.exchangeOrderId})`
    }));
    if (reconciled.trippedNow || reconciled.pausedCount > 0) {
      const cbReason = reconciled.tripReason || reconciled.protection.trippedReason || `Daily loss limit reached (${reconciled.protection.currentDayLosses}/${reconciled.protection.maxLossesPerDay})`;
      newEvents.unshift({
        id: `srv_cb_ex_${Date.now()}`,
        timestamp: exchNowIso,
        summary: `\u{1F6D1} [SERVER CIRCUIT BREAKER] Paused ${reconciled.pausedCount} bot(s): ${cbReason}`
      });
    }
    const updatedSession = {
      ...latestSession,
      bots: finalBots,
      orders: nextOrders,
      profile: nextProfile,
      serverRevision: latestSession.serverRevision + 1,
      serverTradesExecuted: latestSession.serverTradesExecuted + confirmedOrders.length,
      lastExecutedAt: exchNowIso,
      recentServerEvents: [...newEvents, ...latestSession.recentServerEvents].slice(0, 20)
    };
    serverRunnerSessions.set(uid, updatedSession);
    await persistRunnerSessionToDisk(updatedSession);
    const notifs = nextProfile.notifications;
    if (notifs?.telegramEnabled !== false && notifs?.telegramBotToken && notifs?.telegramChatId) {
      for (const execOrd of confirmedOrders) {
        const htmlMsg = formatTradeTelegramMessage({
          order: execOrd,
          bot: syncedBot,
          mode: item.botMode,
          language: nextProfile.language || "en"
        });
        await sendServerTelegramHtmlAlert(notifs.telegramBotToken, notifs.telegramChatId, htmlMsg);
      }
      if (reconciled.trippedNow || reconciled.pausedCount > 0) {
        const cbReason = reconciled.tripReason || reconciled.protection.trippedReason || `Daily loss limit reached (${reconciled.protection.currentDayLosses}/${reconciled.protection.maxLossesPerDay})`;
        const cbHtml = formatBotStoppedTelegramMessage({
          trigger: "CIRCUIT_BREAKER",
          mode: reconciled.pausedModes[0] || item.botMode,
          pausedCount: reconciled.pausedCount,
          reason: cbReason,
          language: nextProfile.language || "en"
        });
        await sendServerTelegramHtmlAlert(notifs.telegramBotToken, notifs.telegramChatId, cbHtml);
      }
    }
  } catch (err) {
    const latestSession = serverRunnerSessions.get(uid);
    if (!latestSession) return;
    const errNowIso = (/* @__PURE__ */ new Date()).toISOString();
    const errLog = {
      id: `l_srv_ex_err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: errNowIso,
      level: "WARN",
      message: `\u26A0\uFE0F [SERVER ${item.botMode} ${item.marketType} REJECTED] ${err?.message || "Exchange order rejected"}`
    };
    const nextBots = latestSession.bots.map(
      (b) => b.id === item.bot.id ? { ...b, lastActivityAt: errNowIso, logs: [errLog, ...b.logs || []].slice(0, 50) } : b
    );
    const updatedSession = {
      ...latestSession,
      bots: nextBots,
      serverRevision: latestSession.serverRevision + 1,
      recentServerEvents: [
        {
          id: `srv_err_${Date.now()}`,
          timestamp: errNowIso,
          summary: `Exchange error on ${item.bot.name}: ${err?.message || "Rejected"}`
        },
        ...latestSession.recentServerEvents
      ].slice(0, 20)
    };
    serverRunnerSessions.set(uid, updatedSession);
    await persistRunnerSessionToDisk(updatedSession);
  } finally {
    const currentSet = serverPendingRealBotIds.get(uid);
    if (currentSet) {
      currentSet.delete(item.bot.id);
    }
  }
}
var serverTickCount = 0;
var serverStartTime = Date.now();
var isRunnerTickInFlight = false;
async function runCloudServerAutoRunnerCycle() {
  serverTickCount += 1;
  if (isRunnerTickInFlight) return;
  const nowMs = Date.now();
  const evaluatingSessions = Array.from(serverRunnerSessions.values()).filter(
    (s) => shouldServerEvaluateUser(s, nowMs)
  );
  if (evaluatingSessions.length === 0) return;
  isRunnerTickInFlight = true;
  try {
    const { tickers, chartAnalysisByKey } = await fetchServerRunnerLiveTickersAndAnalysis(evaluatingSessions);
    if (tickers.length === 0) return;
    for (const session of evaluatingSessions) {
      const pendingSet = serverPendingRealBotIds.get(session.uid) || /* @__PURE__ */ new Set();
      const res = evaluateServerUserTick({
        session,
        tickers,
        chartAnalysisByKey,
        pendingBotIds: pendingSet,
        nowMs: Date.now()
      });
      serverRunnerSessions.set(session.uid, res.updatedSession);
      if (res.changed) {
        await persistRunnerSessionToDisk(res.updatedSession);
      }
      if (res.telegramAlerts.length > 0) {
        const notifs = res.updatedSession.profile?.notifications;
        if (notifs?.telegramEnabled !== false && notifs?.telegramBotToken && notifs?.telegramChatId) {
          for (const alert of res.telegramAlerts) {
            const canSendEvent = alert.eventType === "TRADE" ? notifs.tradeExecuted !== false : alert.eventType === "STOP_LOSS" ? notifs.stopLossTriggered !== false : notifs.botErrorAlert !== false;
            if (!canSendEvent) continue;
            const lastSent = serverSentTelegramKeys.get(alert.dedupeKey);
            if (lastSent && Date.now() - lastSent < 15 * 6e4) continue;
            serverSentTelegramKeys.set(alert.dedupeKey, Date.now());
            if (serverSentTelegramKeys.size > 500) {
              const firstKey = serverSentTelegramKeys.keys().next().value;
              if (firstKey) serverSentTelegramKeys.delete(firstKey);
            }
            void sendServerTelegramHtmlAlert(notifs.telegramBotToken, notifs.telegramChatId, alert.htmlMessage);
          }
        }
      }
      for (const dispatchItem of res.pendingRealDispatches) {
        void dispatchServerPendingRealOrder(session.uid, dispatchItem);
      }
    }
  } catch {
  } finally {
    isRunnerTickInFlight = false;
  }
}
setInterval(() => {
  void runCloudServerAutoRunnerCycle();
}, 1e4);
app.get("/api/runner/status", async (req, res) => {
  const uptimeSeconds = Math.floor((Date.now() - serverStartTime) / 1e3);
  const nowMs = Date.now();
  let evaluatingUsersCount = 0;
  for (const s of serverRunnerSessions.values()) {
    if (shouldServerEvaluateUser(s, nowMs)) evaluatingUsersCount++;
  }
  let userRunner;
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (verified) {
    const existing = serverRunnerSessions.get(verified.uid);
    if (existing) {
      const sanitized = sanitizeSessionForClient(existing, nowMs);
      userRunner = {
        enabled: sanitized.enabled,
        forceAlwaysServer: sanitized.forceAlwaysServer,
        modeStatus: sanitized.modeStatus,
        runningBotsCount: sanitized.runningBotsCount,
        serverRevision: sanitized.serverRevision,
        serverTickCount: sanitized.serverTickCount,
        serverTradesExecuted: sanitized.serverTradesExecuted,
        lastExecutedAt: sanitized.lastExecutedAt,
        lastClientSyncAt: sanitized.lastClientSyncAt,
        recentServerEvents: sanitized.recentServerEvents
      };
    }
  }
  res.json({
    success: true,
    status: "ACTIVE",
    mode: "CLOUD_SERVER_AUTORUNNER",
    uptimeSeconds,
    tickCount: serverTickCount,
    activeSessionsCount: serverRunnerSessions.size,
    evaluatingUsersCount,
    serverTimestamp: (/* @__PURE__ */ new Date()).toISOString(),
    ...userRunner ? { userRunner } : {}
  });
});
app.get("/api/runner/state", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }
  const existing = serverRunnerSessions.get(verified.uid);
  if (!existing) {
    return res.json({ success: true, hasSession: false });
  }
  return res.json({
    success: true,
    hasSession: true,
    state: sanitizeSessionForClient(existing, Date.now())
  });
});
app.post("/api/runner/sync", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }
  const body = req.body || {};
  const existing = serverRunnerSessions.get(verified.uid);
  const nowMs = Date.now();
  const knownServerRevision = typeof body.knownServerRevision === "number" ? body.knownServerRevision : 0;
  const syncReason = String(body.syncReason || "HEARTBEAT");
  if (existing && syncReason === "HEARTBEAT" && knownServerRevision < existing.serverRevision) {
    const updatedHeartbeat = {
      ...existing,
      clientVisible: typeof body.clientVisible === "boolean" ? body.clientVisible : existing.clientVisible,
      lastClientHeartbeatAt: nowMs,
      ...Array.isArray(body.exchangeKeys) && body.exchangeKeys.length > 0 ? { exchangeKeys: body.exchangeKeys } : {},
      ...body.profile?.notifications?.telegramBotToken ? {
        profile: {
          ...existing.profile,
          notifications: {
            ...existing.profile.notifications,
            telegramBotToken: body.profile.notifications.telegramBotToken,
            telegramChatId: body.profile.notifications.telegramChatId || existing.profile.notifications?.telegramChatId,
            telegramEnabled: body.profile.notifications.telegramEnabled ?? existing.profile.notifications?.telegramEnabled
          }
        }
      } : {}
    };
    serverRunnerSessions.set(verified.uid, updatedHeartbeat);
    const sanitized2 = sanitizeSessionForClient(updatedHeartbeat, nowMs);
    return res.json({
      success: true,
      serverRevision: updatedHeartbeat.serverRevision,
      needsClientPull: true,
      modeStatus: sanitized2.modeStatus
    });
  }
  const incomingBots = Array.isArray(body.bots) ? body.bots.slice(0, 80) : existing?.bots || [];
  const incomingOrders = Array.isArray(body.orders) ? body.orders.slice(0, 350) : existing?.orders || [];
  const incomingProfile = body.profile && typeof body.profile === "object" ? body.profile : existing?.profile || {};
  const incomingExchangeKeys = Array.isArray(body.exchangeKeys) ? body.exchangeKeys : existing?.exchangeKeys || [];
  const enabled = typeof body.enabled === "boolean" ? body.enabled : typeof incomingProfile?.serverAutoRunEnabled === "boolean" ? incomingProfile.serverAutoRunEnabled : existing?.enabled ?? true;
  const forceAlwaysServer = typeof body.forceAlwaysServer === "boolean" ? body.forceAlwaysServer : existing?.forceAlwaysServer ?? false;
  const nextSession = {
    uid: verified.uid,
    enabled,
    forceAlwaysServer,
    autoTradeEnabled: typeof body.autoTradeEnabled === "boolean" ? body.autoTradeEnabled : existing?.autoTradeEnabled ?? true,
    clientVisible: typeof body.clientVisible === "boolean" ? body.clientVisible : true,
    lastClientHeartbeatAt: nowMs,
    lastClientSyncAt: nowMs,
    bots: incomingBots,
    orders: incomingOrders,
    profile: incomingProfile,
    exchangeKeys: incomingExchangeKeys,
    serverRevision: existing ? existing.serverRevision : 1,
    serverTickCount: existing?.serverTickCount || 0,
    serverTradesExecuted: existing?.serverTradesExecuted || 0,
    lastExecutedAt: existing?.lastExecutedAt,
    recentServerEvents: existing?.recentServerEvents || []
  };
  serverRunnerSessions.set(verified.uid, nextSession);
  await persistRunnerSessionToDisk(nextSession);
  const sanitized = sanitizeSessionForClient(nextSession, nowMs);
  return res.json({
    success: true,
    serverRevision: nextSession.serverRevision,
    needsClientPull: false,
    modeStatus: sanitized.modeStatus
  });
});
app.post("/api/runner/toggle", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }
  const existing = serverRunnerSessions.get(verified.uid);
  const nowMs = Date.now();
  const base = existing || {
    uid: verified.uid,
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    clientVisible: true,
    lastClientHeartbeatAt: nowMs,
    lastClientSyncAt: nowMs,
    bots: [],
    orders: [],
    profile: {},
    exchangeKeys: [],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: []
  };
  const nextEnabled = typeof req.body?.enabled === "boolean" ? req.body.enabled : base.enabled;
  const nextForceAlways = typeof req.body?.forceAlwaysServer === "boolean" ? req.body.forceAlwaysServer : base.forceAlwaysServer;
  const updated = {
    ...base,
    enabled: nextEnabled,
    forceAlwaysServer: nextForceAlways,
    profile: {
      ...base.profile,
      serverAutoRunEnabled: nextEnabled
    }
  };
  serverRunnerSessions.set(verified.uid, updated);
  await persistRunnerSessionToDisk(updated);
  const sanitized = sanitizeSessionForClient(updated, nowMs);
  return res.json({
    success: true,
    state: {
      enabled: sanitized.enabled,
      forceAlwaysServer: sanitized.forceAlwaysServer,
      modeStatus: sanitized.modeStatus,
      runningBotsCount: sanitized.runningBotsCount,
      serverRevision: sanitized.serverRevision,
      serverTickCount: sanitized.serverTickCount,
      serverTradesExecuted: sanitized.serverTradesExecuted,
      lastExecutedAt: sanitized.lastExecutedAt,
      lastClientSyncAt: sanitized.lastClientSyncAt,
      recentServerEvents: sanitized.recentServerEvents
    }
  });
});
app.post("/api/webhook/tradingview", async (req, res) => {
  try {
    const body = req.body || {};
    const secret = String(body.secret || req.query.secret || "").trim();
    const uid = String(body.uid || req.query.uid || "").trim();
    if (!secret && !uid) {
      return res.status(400).json({ success: false, error: "Webhook secret or uid is required." });
    }
    let targetSession = void 0;
    if (uid && isValidRunnerUid(uid)) {
      const sess = serverRunnerSessions.get(uid);
      if (sess && (!sess.profile?.tradingViewWebhookSecret || sess.profile.tradingViewWebhookSecret === secret)) {
        targetSession = sess;
      }
    }
    if (!targetSession && secret) {
      for (const sess of serverRunnerSessions.values()) {
        if (sess.profile?.tradingViewWebhookSecret === secret) {
          targetSession = sess;
          break;
        }
      }
    }
    if (!targetSession) {
      return res.status(403).json({ success: false, error: "Invalid or unregistered TradingView webhook secret/UID." });
    }
    const symbol = String(body.symbol || "BTC/USDT").trim().toUpperCase();
    const side = String(body.side || "BUY").trim().toUpperCase() === "SELL" ? "SELL" : "BUY";
    const marketType = String(body.marketType || "SPOT").trim().toUpperCase() === "FUTURES" ? "FUTURES" : "SPOT";
    const mode = String(body.mode || "PAPER").trim().toUpperCase() === "LIVE" ? "LIVE" : String(body.mode).toUpperCase() === "DEMO" ? "DEMO" : "PAPER";
    const orderType = String(body.type || "MARKET").trim().toUpperCase() === "LIMIT" ? "LIMIT" : "MARKET";
    const quantity = Number(body.quantity || 0);
    const quoteOrderQty = Number(body.quoteOrderQty || 100);
    const price = Number(body.price || 0);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const orderId = `ord_tv_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
    const exchangeKey = mode !== "PAPER" ? targetSession.exchangeKeys.find((k) => hasServerExchangeCredentials(k) && (mode === "DEMO" ? k.isTestnet : !k.isTestnet)) : null;
    if (exchangeKey && marketType === "SPOT") {
      const exRes = await executeServerExchangeOrder({
        exchangeId: exchangeKey.exchangeId,
        apiKey: exchangeKey.apiKey,
        apiSecret: exchangeKey.apiSecret,
        isTestnet: exchangeKey.isTestnet,
        marketType: "SPOT",
        symbol,
        side,
        type: orderType,
        quantity: quantity > 0 ? quantity : void 0,
        quoteOrderQty: quantity <= 0 ? quoteOrderQty : void 0,
        price: orderType === "LIMIT" ? price : void 0
      });
      if (!exRes.ok || !exRes.data) {
        return res.status(400).json({ success: false, error: exRes.error || "Exchange webhook execution rejected" });
      }
      const fill = exRes.data;
      const newOrd = {
        id: orderId,
        botId: "tv_webhook",
        symbol,
        side,
        type: orderType === "LIMIT" ? "LIMIT" : "MARKET",
        price: fill.executedPrice > 0 ? fill.executedPrice : price,
        amount: fill.executedQty > 0 ? fill.executedQty : quantity > 0 ? quantity : 1,
        total: roundDec(fill.cummulativeQuoteQty > 0 ? fill.cummulativeQuoteQty : fill.executedPrice * fill.executedQty, 2),
        fee: fill.fee,
        status: "FILLED",
        timestamp: nowIso,
        isDemo: mode !== "LIVE",
        mode,
        outcome: side === "BUY" ? "ENTRY" : "WIN",
        reason: `TradingView Webhook Alert \xB7 ${fill.executionVenue} #${fill.exchangeOrderId}`,
        exchangeOrderId: fill.exchangeOrderId,
        executionVenue: fill.executionVenue
      };
      targetSession.orders = [newOrd, ...targetSession.orders].slice(0, 350);
      targetSession.serverRevision += 1;
      targetSession.serverTradesExecuted += 1;
      targetSession.lastExecutedAt = nowIso;
      targetSession.recentServerEvents = [
        {
          id: `srv_tv_${nowMs}`,
          timestamp: nowIso,
          summary: `TradingView Webhook [${mode} SPOT]: ${side} ${symbol} @ $${newOrd.price}`
        },
        ...targetSession.recentServerEvents
      ].slice(0, 20);
      serverRunnerSessions.set(targetSession.uid, targetSession);
      await persistRunnerSessionToDisk(targetSession);
      return res.json({ success: true, orderId, executedPrice: newOrd.price, venue: fill.executionVenue });
    }
    const estPrice = price > 0 ? price : 65e3;
    const estQty = quantity > 0 ? quantity : roundDec(quoteOrderQty / estPrice, 6);
    const estTotal = roundDec(estPrice * estQty, 2);
    const fee = roundDec(estTotal * 1e-3, 4);
    const paperOrd = {
      id: orderId,
      botId: "tv_webhook",
      symbol,
      side,
      type: orderType === "LIMIT" ? "LIMIT" : "MARKET",
      price: estPrice,
      amount: estQty,
      total: estTotal,
      fee,
      status: "FILLED",
      timestamp: nowIso,
      isDemo: mode !== "LIVE",
      mode,
      outcome: side === "BUY" ? "ENTRY" : "WIN",
      reason: `TradingView Webhook Alert (${mode})`,
      executionVenue: `AUVYQ_${mode}_SIMULATED`
    };
    targetSession.orders = [paperOrd, ...targetSession.orders].slice(0, 350);
    targetSession.serverRevision += 1;
    targetSession.serverTradesExecuted += 1;
    targetSession.lastExecutedAt = nowIso;
    targetSession.recentServerEvents = [
      {
        id: `srv_tv_${nowMs}`,
        timestamp: nowIso,
        summary: `TradingView Webhook [${mode} PAPER]: ${side} ${symbol} @ $${estPrice}`
      },
      ...targetSession.recentServerEvents
    ].slice(0, 20);
    serverRunnerSessions.set(targetSession.uid, targetSession);
    await persistRunnerSessionToDisk(targetSession);
    const notifs = targetSession.profile?.notifications;
    if (notifs?.telegramEnabled !== false && notifs?.telegramBotToken && notifs?.telegramChatId) {
      const htmlMsg = `<b>\u{1F6A8} TradingView Webhook Triggered</b>
Symbol: <code>${symbol}</code>
Side: <b>${side}</b>
Price: <code>$${estPrice}</code>
Mode: <code>${mode}</code>`;
      await sendServerTelegramHtmlAlert(notifs.telegramBotToken, notifs.telegramChatId, htmlMsg);
    }
    return res.json({ success: true, orderId, executedPrice: estPrice, venue: `AUVYQ_${mode}_SIMULATED` });
  } catch (err) {
    return res.status(500).json({ success: false, error: err?.message || "Webhook processing failed" });
  }
});
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const devNoStoreHeaders = {
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      Expires: "0"
    };
    app.use((req, res, next) => {
      if (req.path === "/sw.js" || req.path === "/dev-sw.js" || req.path === "/manifest.webmanifest" || req.path === "/registerSW.js") {
        res.set(devNoStoreHeaders);
      }
      next();
    });
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, allowedHosts: true },
      appType: "custom"
    });
    app.get("/@vite/client", async (_req, res, next) => {
      try {
        const result = await vite.transformRequest("/@vite/client");
        if (!result) return next();
        const patched = result.code.replace("await wsTransport.connect(handlers);", "return;").replace(
          "ws.send(JSON.stringify(data));",
          "if (ws && ws.readyState === 1) ws.send(JSON.stringify(data));"
        );
        res.status(200).set({ "Content-Type": "application/javascript; charset=utf-8", ...devNoStoreHeaders }).end(patched);
      } catch (e) {
        next(e);
      }
    });
    app.use(vite.middlewares);
    app.use("*", async (req, res, next) => {
      const url = req.originalUrl;
      try {
        const rawHtml = await fs.promises.readFile(path.resolve(__dirname, "index.html"), "utf-8");
        const template = await vite.transformIndexHtml(url, rawHtml);
        res.status(200).set({ "Content-Type": "text/html", ...devNoStoreHeaders }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e);
        next(e);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, "dist");
    const noStoreHeaders = {
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      Expires: "0"
    };
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.endsWith(".html") || filePath.endsWith("sw.js") || filePath.endsWith("manifest.webmanifest") || filePath.endsWith("registerSW.js")) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            res.setHeader("Pragma", "no-cache");
            res.setHeader("Expires", "0");
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        }
      })
    );
    app.get("*", (req, res) => {
      if (req.path.startsWith("/assets/") || /\.(?:js|mjs|css|map|png|svg|ico|webp|woff2?)$/i.test(req.path)) {
        res.status(404).end("Asset not found");
        return;
      }
      res.set(noStoreHeaders);
      res.sendFile(path.resolve(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AUVYQ Trading Bot server running at http://0.0.0.0:${PORT}`);
  });
}
startServer();
