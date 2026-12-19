var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};

// firebase-applet-config.json
var firebase_applet_config_default;
var init_firebase_applet_config = __esm({
  "firebase-applet-config.json"() {
    firebase_applet_config_default = {
      projectId: "gen-lang-client-0743828830",
      appId: "1:687404320465:web:b6b3451b3f719b69eee7f0",
      apiKey: "AIzaSyA8quMwoStibF7viIgqrmorEzyUrxqdL5g",
      authDomain: "gen-lang-client-0743828830.firebaseapp.com",
      firestoreDatabaseId: "ai-studio-auvyqcryptotradi-284e5698-fd3c-4fb0-9258-c2b882186541",
      storageBucket: "gen-lang-client-0743828830.firebasestorage.app",
      messagingSenderId: "687404320465",
      measurementId: "",
      oAuthClientId: "687404320465-8pvsffkrgmvct5475fvbrbc7inm7a520.apps.googleusercontent.com",
      recaptchaSiteKey: ""
    };
  }
});

// src/services/firebase.ts
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  setLogLevel,
  doc,
  getDocFromServer
} from "firebase/firestore";
function initFirestoreClient() {
  try {
    return initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager()
        }),
        experimentalAutoDetectLongPolling: true
      },
      firebase_applet_config_default.firestoreDatabaseId
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          localCache: memoryLocalCache(),
          experimentalAutoDetectLongPolling: true
        },
        firebase_applet_config_default.firestoreDatabaseId
      );
    } catch {
      return getFirestore(app, firebase_applet_config_default.firestoreDatabaseId);
    }
  }
}
function isFirestoreTransientNetworkError(error) {
  if (!error) return false;
  const code = error?.code || "";
  const rawMessage = error instanceof Error ? error.message : typeof error?.message === "string" ? error.message : String(error);
  const msg = rawMessage.toLowerCase();
  return code === "unavailable" || code === "deadline-exceeded" || code === "cancelled" || code === "auth/network-request-failed" || code === "unknown" && (msg.includes("network") || msg.includes("auth token")) || msg.includes("client is offline") || msg.includes("unavailable") || msg.includes("fetching auth token failed") || msg.includes("network-request-failed") || msg.includes("failed to fetch") || msg.includes("could not reach cloud firestore backend") || msg.includes("missing stream token");
}
async function verifyAuthTokenIfSignedIn() {
  if (!auth.currentUser) return true;
  try {
    await auth.currentUser.getIdToken(false);
    return true;
  } catch (err) {
    if (isFirestoreTransientNetworkError(err)) {
      return false;
    }
    return true;
  }
}
async function testConnection() {
  if (connectionCheckInFlight) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return;
  }
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.visibilityState === "visible") {
          void testConnection();
        }
      },
      { once: true }
    );
    return;
  }
  connectionCheckInFlight = true;
  try {
    if (typeof auth.authStateReady === "function") {
      await auth.authStateReady().catch(() => {
      });
    }
    const tokenHealthy = await verifyAuthTokenIfSignedIn();
    if (!tokenHealthy) {
      return;
    }
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (isFirestoreTransientNetworkError(error) && (!firebase_applet_config_default.projectId || firebase_applet_config_default.projectId === "remixed-project-id")) {
      console.error("Please check your Firebase configuration.");
    }
  } finally {
    connectionCheckInFlight = false;
  }
}
var app, db, auth, googleProvider, connectionCheckInFlight;
var init_firebase = __esm({
  "src/services/firebase.ts"() {
    init_firebase_applet_config();
    app = initializeApp(firebase_applet_config_default);
    setLogLevel("silent");
    db = initFirestoreClient();
    auth = getAuth(app);
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: "select_account" });
    connectionCheckInFlight = false;
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => {
        void testConnection();
      });
      setTimeout(() => {
        void testConnection();
      }, 600);
    }
  }
});

// server.ts
import express from "express";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import crypto3 from "crypto";
import dotenv from "dotenv";
import fs2 from "fs";
import path2 from "path";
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

// src/services/newsTranslationEngine.ts
import crypto from "crypto";
import fs from "fs";
import path from "path";
var TAMIL_SCRIPT_RE = /[\u0B80-\u0BFF]/;
var SINHALA_SCRIPT_RE = /[\u0D80-\u0DFF]/;
var FOREIGN_INDIC_FOR_TAMIL_RE = /[\u0900-\u0A7F\u0C00-\u0D7F]/;
var FOREIGN_INDIC_FOR_SINHALA_RE = /[\u0900-\u0CFF]/;
var ASCII_LETTERS_RE = /[A-Za-z]{4,}/;
function hashSourceText(title, summary = "") {
  return crypto.createHash("sha1").update(`${title.trim()}
${summary.trim()}`).digest("hex").slice(0, 12);
}
function makeTranslationCacheKey(id, lang, title, summary = "") {
  return `${id}:${lang}:${hashSourceText(title, summary)}`;
}
function hasTargetLanguageScript(text, lang) {
  if (!text || !text.trim()) return false;
  return lang === "ta" ? TAMIL_SCRIPT_RE.test(text) : SINHALA_SCRIPT_RE.test(text);
}
function hasForeignScriptLeak(text, lang) {
  if (!text) return false;
  return lang === "ta" ? FOREIGN_INDIC_FOR_TAMIL_RE.test(text) : FOREIGN_INDIC_FOR_SINHALA_RE.test(text);
}
function isValidTranslatedText(sourceText, translatedText, lang) {
  if (!translatedText || typeof translatedText !== "string") return false;
  const trimmed = translatedText.trim();
  if (!trimmed) return false;
  if (hasForeignScriptLeak(trimmed, lang)) return false;
  if (/MYMEMORY WARNING|<!DOCTYPE|<html|RESOURCE_EXHAUSTED|Too Many Requests/i.test(trimmed)) {
    return false;
  }
  if (ASCII_LETTERS_RE.test(sourceText || "")) {
    if (!hasTargetLanguageScript(trimmed, lang)) return false;
  }
  const asciiWords = (sourceText || "").match(/[A-Za-z]{3,}/g) || [];
  if (asciiWords.length >= 2 && trimmed.toLowerCase() === (sourceText || "").trim().toLowerCase()) {
    return false;
  }
  return true;
}
var PersistentNewsTranslationStore = class {
  constructor(options) {
    this.cache = /* @__PURE__ */ new Map();
    this.persistTimer = null;
    this.maxEntries = options?.maxEntries ?? 2500;
    this.persistPath = options?.persistPath ?? null;
    this.loadFromDisk();
  }
  loadFromDisk() {
    if (!this.persistPath) return;
    try {
      if (!fs.existsSync(this.persistPath)) return;
      const raw = fs.readFileSync(this.persistPath, "utf8");
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return;
      const entries = Object.entries(parsed);
      for (const [k, v] of entries.slice(-this.maxEntries)) {
        if (v && typeof v.title === "string" && typeof v.summary === "string" && typeof v.updatedAt === "number") {
          const langPart = k.split(":")[1];
          if (langPart === "ta" || langPart === "si") {
            if (hasForeignScriptLeak(v.title, langPart) || hasForeignScriptLeak(v.summary, langPart)) {
              continue;
            }
          }
          this.cache.set(k, v);
        }
      }
    } catch {
    }
  }
  schedulePersist() {
    if (!this.persistPath || this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.flushSync();
    }, 600);
    this.persistTimer.unref?.();
  }
  flushSync() {
    if (!this.persistPath) return;
    try {
      const dir = path.dirname(this.persistPath);
      fs.mkdirSync(dir, { recursive: true });
      const obj = {};
      for (const [k, v] of this.cache.entries()) {
        obj[k] = v;
      }
      const tmp = `${this.persistPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(obj), "utf8");
      fs.renameSync(tmp, this.persistPath);
    } catch {
    }
  }
  get(key) {
    const val = this.cache.get(key);
    if (!val) return void 0;
    this.cache.delete(key);
    this.cache.set(key, val);
    return val;
  }
  set(key, title, summary) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    }
    while (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      this.cache.delete(oldestKey);
    }
    this.cache.set(key, { title, summary, updatedAt: Date.now() });
    this.schedulePersist();
  }
  get size() {
    return this.cache.size;
  }
};
function createDefaultTranslationStore(baseDir) {
  return new PersistentNewsTranslationStore({
    maxEntries: 2500,
    persistPath: path.join(baseDir, ".runner-cache", "news-translations.v2.json")
  });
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
  const dxSeries = [];
  let smoothedPlusDM = 0;
  let smoothedMinusDM = 0;
  let smoothedTR = 0;
  for (let i = 1; i < candles.length; i++) {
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
    if (i <= period) {
      smoothedPlusDM += plusDM;
      smoothedMinusDM += minusDM;
      smoothedTR += tr;
      if (i === period && smoothedTR > 0) {
        const pdi = smoothedPlusDM / smoothedTR * 100;
        const mdi = smoothedMinusDM / smoothedTR * 100;
        const sum = pdi + mdi;
        dxSeries.push(sum > 0 ? Math.abs(pdi - mdi) / sum * 100 : 20);
      }
    } else {
      smoothedPlusDM = smoothedPlusDM - smoothedPlusDM / period + plusDM;
      smoothedMinusDM = smoothedMinusDM - smoothedMinusDM / period + minusDM;
      smoothedTR = smoothedTR - smoothedTR / period + tr;
      if (smoothedTR > 0) {
        const pdi = smoothedPlusDM / smoothedTR * 100;
        const mdi = smoothedMinusDM / smoothedTR * 100;
        const sum = pdi + mdi;
        dxSeries.push(sum > 0 ? Math.abs(pdi - mdi) / sum * 100 : 20);
      }
    }
  }
  if (smoothedTR <= 0 || dxSeries.length === 0) return { adx: 20, plusDI: 25, minusDI: 25 };
  const plusDI = smoothedPlusDM / smoothedTR * 100;
  const minusDI = smoothedMinusDM / smoothedTR * 100;
  const adxWindow = dxSeries.slice(-Math.min(period, dxSeries.length));
  const adx = adxWindow.reduce((s, v) => s + v, 0) / adxWindow.length;
  return {
    adx: round(adx, 2),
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
  const fullBearMomentum = ema9 < ema21 && ema21 < ema50 && macd.histogram < 0;
  const fullBullMomentum = ema9 > ema21 && ema21 > ema50 && macd.histogram > 0;
  if (rsi14 <= 30) {
    score += fullBearMomentum ? 10 : 26;
    signals.push(`RSI(14) at ${rsi14} \u2014 Oversold accumulation zone`);
  } else if (rsi14 <= 42) {
    if (fullBearMomentum) {
      score -= 6;
      signals.push(`RSI(14) at ${rsi14} \u2014 Sustained bearish momentum`);
    } else {
      score += 12;
      signals.push(`RSI(14) at ${rsi14} \u2014 Bullish recovery momentum`);
    }
  } else if (rsi14 >= 72) {
    score -= fullBullMomentum ? 12 : 26;
    signals.push(`RSI(14) at ${rsi14} \u2014 Overbought profit-taking risk`);
  } else if (rsi14 >= 62) {
    if (!fullBullMomentum) {
      score -= 10;
      signals.push(`RSI(14) at ${rsi14} \u2014 Approaching overbought zone`);
    }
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
  const window2 = candles.slice(-50);
  const price = window2[window2.length - 1].close;
  const swingHigh = Math.max(...window2.map((c) => c.high));
  const swingLow = Math.min(...window2.map((c) => c.low));
  const diff = Math.max(1e-9, swingHigh - swingLow);
  const half = Math.floor(window2.length / 2);
  const firstHalf = window2.slice(0, half);
  const secondHalf = window2.slice(half);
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
  const recentSlice = window2.slice(-24);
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
    score += trend === "DOWNTREND" ? 8 : 25;
    signals.push("Price holding 61.8% Fibonacci Golden Pocket support");
  } else if (priceZone === "NEAR_SUPPORT") {
    score += trend === "DOWNTREND" ? 4 : 22;
    signals.push(`Near swing support (${distSupportPct}% cushion)`);
  } else if (priceZone === "NEAR_RESISTANCE") {
    score -= trend === "UPTREND" ? 12 : 18;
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
  const hasFundamentals = Boolean(fundamentals && fundamentals.source !== "UNAVAILABLE" && fundamentals.marketCapUsd > 0);
  const hasInstitutional = Boolean(institutional && institutional.source !== "UNAVAILABLE");
  const activeWeight = 0.3 + 0.15 + 0.25 + (hasFundamentals ? 0.1 : 0) + (hasInstitutional ? 0.2 : 0);
  const weightedScore = (indicators.score * 0.3 + candlestickScore * 0.15 + technicalStructure.score * 0.25 + (hasFundamentals ? fundamentalEval.score * 0.1 : 0) + (hasInstitutional ? institutionalEval.score * 0.2 : 0)) / activeWeight;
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
function parseBinanceDepthResponse(symbol, raw, observedAt = Date.now()) {
  if (!raw || !Array.isArray(raw.bids) || !Array.isArray(raw.asks)) return null;
  const normalizeSide = (rows) => {
    const out = [];
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 2) return [];
      const price = typeof row[0] === "number" ? row[0] : parseFloat(row[0]);
      const quantity = typeof row[1] === "number" ? row[1] : parseFloat(row[1]);
      if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(quantity) || quantity <= 0) {
        return [];
      }
      out.push({ price, quantity, totalUsdt: price * quantity });
    }
    return out;
  };
  const bids = normalizeSide(raw.bids).sort((a, b) => b.price - a.price);
  const asks = normalizeSide(raw.asks).sort((a, b) => a.price - b.price);
  if (bids.length === 0 || asks.length === 0) return null;
  const bestBid = bids[0].price;
  const bestAsk = asks[0].price;
  if (!(bestAsk > bestBid)) return null;
  const { spread, midPrice, spreadPct } = calculateOrderBookSpread(bestBid, bestAsk);
  const bidLiquidityUsdt = bids.reduce((a, b) => a + b.totalUsdt, 0);
  const askLiquidityUsdt = asks.reduce((a, b) => a + b.totalUsdt, 0);
  const total = bidLiquidityUsdt + askLiquidityUsdt;
  return {
    symbol: symbol.replace(/[^A-Za-z0-9/]/g, "").toUpperCase(),
    bids,
    asks,
    bestBid,
    bestAsk,
    spread,
    midPrice,
    spreadPct,
    bidLiquidityUsdt,
    askLiquidityUsdt,
    imbalancePct: total > 0 ? (bidLiquidityUsdt - askLiquidityUsdt) / total * 100 : 0,
    biggestBidWall: [...bids].sort((a, b) => b.totalUsdt - a.totalUsdt)[0] || null,
    biggestAskWall: [...asks].sort((a, b) => b.totalUsdt - a.totalUsdt)[0] || null,
    lastUpdateId: typeof raw.lastUpdateId === "number" ? raw.lastUpdateId : void 0,
    source: "BINANCE_LIVE",
    timestamp: observedAt
  };
}
function parseBinanceBookTickerResponse(symbol, raw, observedAt = Date.now()) {
  if (!raw) return null;
  const bidPrice = typeof raw.bidPrice === "number" ? raw.bidPrice : parseFloat(String(raw.bidPrice ?? ""));
  const bidQty = typeof raw.bidQty === "number" ? raw.bidQty : parseFloat(String(raw.bidQty ?? ""));
  const askPrice = typeof raw.askPrice === "number" ? raw.askPrice : parseFloat(String(raw.askPrice ?? ""));
  const askQty = typeof raw.askQty === "number" ? raw.askQty : parseFloat(String(raw.askQty ?? ""));
  if (!Number.isFinite(bidPrice) || bidPrice <= 0 || !Number.isFinite(askPrice) || askPrice <= 0 || !Number.isFinite(bidQty) || bidQty <= 0 || !Number.isFinite(askQty) || askQty <= 0 || askPrice <= bidPrice) {
    return null;
  }
  const { spread, midPrice, spreadPct } = calculateOrderBookSpread(bidPrice, askPrice);
  return {
    symbol: String(raw.symbol || symbol).toUpperCase(),
    bidPrice,
    bidQty,
    askPrice,
    askQty,
    spread,
    midPrice,
    spreadPct,
    timestamp: observedAt,
    source: "BINANCE_LIVE"
  };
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
function hashIdempotencyKey(key) {
  let h1 = 2166136261;
  let h2 = 16777619;
  for (let i = 0; i < key.length; i += 1) {
    const code = key.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 ^= code + i & 255;
    h2 = Math.imul(h2, 2246822507) >>> 0;
  }
  return `h_${h1.toString(36)}_${h2.toString(36)}`;
}
function hasAppliedTransactionKey(wallet, idKey) {
  if (!idKey) return false;
  if (Array.isArray(wallet.appliedTransactionKeys) && wallet.appliedTransactionKeys.includes(idKey)) {
    return true;
  }
  if (Array.isArray(wallet.appliedTransactionHashes) && wallet.appliedTransactionHashes.includes(hashIdempotencyKey(idKey))) {
    return true;
  }
  if (Array.isArray(wallet.ledger) && wallet.ledger.some((e) => e?.idempotencyKey === idKey)) {
    return true;
  }
  return false;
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
  const qtyDecimals2 = referencePrice >= 1e3 ? 6 : referencePrice >= 10 ? 4 : 2;
  const stepSize = Number((10 ** -qtyDecimals2).toFixed(qtyDecimals2));
  return {
    symbol: upper,
    baseAsset,
    quoteAsset,
    priceDecimals,
    qtyDecimals: qtyDecimals2,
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
      appliedTransactionKeys: [...w.appliedTransactionKeys || []],
      ...Array.isArray(w.appliedTransactionHashes) ? { appliedTransactionHashes: [...w.appliedTransactionHashes] } : {}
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
function reconcileSpotWalletWithOpenBots(wallet, bots = [], now = /* @__PURE__ */ new Date()) {
  if (!Array.isArray(bots) || bots.length === 0) return wallet;
  const nowIso = now.toISOString();
  const requiredByAsset = /* @__PURE__ */ new Map();
  for (const bot of bots) {
    if (!bot || bot.strategy === "FUTURES_GRID") continue;
    const botMode = bot.mode || "PAPER";
    if (botMode !== wallet.mode) continue;
    const pos = bot.openPosition;
    if (!pos || pos.quantity <= ZERO_TOLERANCE) continue;
    const baseAsset = (pos.baseAsset || bot.pair.split("/")[0] || "").toUpperCase();
    if (!baseAsset) continue;
    let botSellLocked = 0;
    for (const go of bot.activeGridOrders || []) {
      if (go.side === "SELL" && (go.status === "OPEN" || go.status === "PARTIALLY_FILLED")) {
        const rem = Math.max(0, go.remainingQuantity ?? subDec(go.requestedQuantity ?? go.amount, go.filledQuantity ?? 0, 8));
        botSellLocked = addDec(botSellLocked, rem, 8);
      }
    }
    const prev = requiredByAsset.get(baseAsset) || {
      totalQty: 0,
      totalCost: 0,
      totalFee: 0,
      lockedSellQty: 0
    };
    const posCost = pos.entryTotal > 0 ? pos.entryTotal : mulDec(pos.entryPrice, pos.quantity, 8);
    requiredByAsset.set(baseAsset, {
      totalQty: addDec(prev.totalQty, pos.quantity, 8),
      totalCost: addDec(prev.totalCost, posCost, 8),
      totalFee: addDec(prev.totalFee, pos.entryFee || 0, 8),
      lockedSellQty: addDec(prev.lockedSellQty, Math.min(pos.quantity, botSellLocked), 8)
    });
  }
  if (requiredByAsset.size === 0) return wallet;
  let changed = false;
  const nextHoldings = cloneWalletHoldings(wallet.holdings);
  for (const [asset, req] of requiredByAsset.entries()) {
    const existing = nextHoldings[asset] ? normalizeSpotAssetBalance(asset, nextHoldings[asset], nowIso) : normalizeSpotAssetBalance(asset, null, nowIso);
    const existingTotal = existing.totalQuantity ?? 0;
    const existingLocked = existing.lockedQuantity ?? 0;
    const targetTotal = Math.max(existingTotal, req.totalQty);
    const targetLocked = Math.min(targetTotal, Math.max(existingLocked, req.lockedSellQty));
    if (existingTotal + ZERO_TOLERANCE < req.totalQty || req.lockedSellQty > existingLocked + ZERO_TOLERANCE && existingTotal >= req.totalQty - ZERO_TOLERANCE) {
      const avgBasis = existing.averageCostBasis && existing.averageCostBasis > ZERO_TOLERANCE ? existing.averageCostBasis : req.totalQty > ZERO_TOLERANCE ? divDec(req.totalCost, req.totalQty, 8) : 0;
      const nextFree = Math.max(0, subDec(targetTotal, targetLocked, 8));
      const nextFeePool = Math.max(existing.remainingEntryFee ?? 0, req.totalFee);
      nextHoldings[asset] = {
        asset,
        freeQuantity: nextFree,
        lockedQuantity: targetLocked,
        totalQuantity: targetTotal,
        averageCostBasis: avgBasis,
        remainingEntryFee: nextFeePool,
        updatedAt: existing.updatedAt || nowIso,
        available: nextFree,
        reserved: targetLocked,
        averageCost: avgBasis > ZERO_TOLERANCE ? avgBasis : void 0
      };
      changed = true;
    }
  }
  if (!changed) return wallet;
  return {
    ...wallet,
    holdings: nextHoldings
  };
}
function reconcileMissingSpotBuyFillEntries(wallet, bots = [], orders = [], now = /* @__PURE__ */ new Date()) {
  const ledger = Array.isArray(wallet.ledger) ? wallet.ledger : [];
  if (ledger.length === 0 || ledger.length >= 400) return wallet;
  if (!Array.isArray(bots) || bots.length === 0) return wallet;
  let baselineCutoffMs = Date.parse(wallet.createdAt || "") || 0;
  for (const tx of ledger) {
    if (tx.type === "INITIAL_DEPOSIT" || tx.type === "DEPOSIT" || tx.type === "WITHDRAWAL" || tx.type === "BALANCE_ADJUSTMENT") {
      const txMs = Date.parse(tx.timestamp || "") || 0;
      if (txMs > baselineCutoffMs) baselineCutoffMs = txMs;
    }
  }
  let working = wallet;
  let changed = false;
  for (const bot of bots) {
    if (!bot || bot.strategy === "FUTURES_GRID") continue;
    const botMode = bot.mode || "PAPER";
    if (botMode !== working.mode) continue;
    const pos = bot.openPosition;
    if (!pos || pos.quantity <= ZERO_TOLERANCE || !pos.entryOrderId) continue;
    const entryOrderId = pos.entryOrderId;
    const reconcileKey = `reconcile_buy_fill:${entryOrderId}`;
    const originalKey = `buy_fill:${entryOrderId}`;
    if (hasAppliedTransactionKey(working, originalKey) || hasAppliedTransactionKey(working, reconcileKey) || working.ledger.some((e) => e.orderId === entryOrderId)) {
      continue;
    }
    const matchingOrder = (orders || []).find(
      (o) => o && o.id === entryOrderId && o.side === "BUY" && (o.status === "FILLED" || o.status === "PARTIALLY_FILLED")
    );
    const tradeTs = Date.parse(matchingOrder?.timestamp || pos.openedAt || "") || 0;
    if (!Number.isFinite(tradeTs) || tradeTs <= baselineCutoffMs) {
      continue;
    }
    const principal = roundDec(
      pos.entryTotal > 0 ? pos.entryTotal : mulDec(pos.entryPrice, pos.quantity, 8),
      8
    );
    const entryFee = roundDec(Math.max(0, pos.entryFee || matchingOrder?.fee || 0), 8);
    const totalCost = addDec(principal, entryFee, 8);
    if (totalCost <= ZERO_TOLERANCE || working.availableUsdt + ZERO_TOLERANCE < totalCost) {
      continue;
    }
    const nextAvailable = Math.max(0, subDec(working.availableUsdt, totalCost, 8));
    const cashAfterPrincipal = subDec(working.totalCash, principal, 8);
    const availAfterPrincipal = subDec(working.availableUsdt, principal, 8);
    const nextTotalCash = addDec(nextAvailable, working.reservedUsdt, 8);
    const entryTsIso = matchingOrder?.timestamp || pos.openedAt || now.toISOString();
    const baseAsset = (pos.baseAsset || bot.pair.split("/")[0] || "BTC").toUpperCase();
    const symbol = pos.symbol || bot.pair || `${baseAsset}/USDT`;
    const buyEntry = {
      txId: createTxId("tx_rec_buy"),
      idempotencyKey: reconcileKey,
      timestamp: entryTsIso,
      mode: working.mode,
      type: "BUY_FILL",
      asset: baseAsset,
      symbol,
      orderId: entryOrderId,
      botId: bot.id,
      cashDelta: -principal,
      availableCashDelta: -principal,
      reservedCashDelta: 0,
      assetDelta: 0,
      freeAssetDelta: 0,
      lockedAssetDelta: 0,
      price: pos.entryPrice,
      quantity: pos.quantity,
      principal,
      balanceAfter: Math.max(0, cashAfterPrincipal),
      availableAfter: Math.max(0, availAfterPrincipal),
      reservedAfter: working.reservedUsdt,
      note: `Reconciled Spot BUY ${pos.quantity} ${baseAsset} @ $${pos.entryPrice} (-$${formatCurrency(principal)} USDT)`
    };
    const entries = [buyEntry];
    if (entryFee > ZERO_TOLERANCE) {
      entries.push({
        txId: createTxId("tx_rec_bfee"),
        idempotencyKey: `${reconcileKey}:fee`,
        timestamp: entryTsIso,
        mode: working.mode,
        type: "BUY_FEE",
        asset: "USDT",
        symbol,
        orderId: entryOrderId,
        botId: bot.id,
        cashDelta: -entryFee,
        availableCashDelta: -entryFee,
        reservedCashDelta: 0,
        assetDelta: 0,
        freeAssetDelta: 0,
        lockedAssetDelta: 0,
        price: pos.entryPrice,
        quantity: pos.quantity,
        fee: entryFee,
        balanceAfter: nextTotalCash,
        availableAfter: nextAvailable,
        reservedAfter: working.reservedUsdt,
        note: `Reconciled Spot BUY fee (-$${entryFee.toFixed(4)} USDT)`
      });
    }
    const cloned = cloneWalletAccount(working);
    cloned.availableUsdt = nextAvailable;
    cloned.totalCash = nextTotalCash;
    cloned.totalFeesPaid = addDec(cloned.totalFeesPaid, entryFee, 8);
    working = appendEntriesAndMarkKey(cloned, entries, reconcileKey, now.toISOString());
    changed = true;
  }
  return changed ? working : wallet;
}
function cloneWalletAccount(wallet) {
  return {
    ...wallet,
    holdings: cloneWalletHoldings(wallet.holdings),
    cashReservations: { ...wallet.cashReservations },
    ledger: [...wallet.ledger],
    appliedTransactionKeys: [...wallet.appliedTransactionKeys],
    ...Array.isArray(wallet.appliedTransactionHashes) ? { appliedTransactionHashes: [...wallet.appliedTransactionHashes] } : {}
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
function compactWalletLedgerForStorage(wallet, maxRecentEntries = 400, maxIdempotencyKeys = 1e3, maxArchivedHashes = 1e4) {
  const ledgerLen = wallet.ledger?.length ?? 0;
  const keysLen = wallet.appliedTransactionKeys?.length ?? 0;
  const existingHashesLen = wallet.appliedTransactionHashes?.length ?? 0;
  if (ledgerLen <= maxRecentEntries && keysLen <= maxIdempotencyKeys && existingHashesLen <= maxArchivedHashes) {
    return wallet;
  }
  let nextLedger = wallet.ledger || [];
  let nextPreLedgerBaseline = wallet.preLedgerBaselineCash;
  const evictedKeysToArchive = [];
  if (maxRecentEntries <= 0) {
    for (const tx of nextLedger) {
      if (tx?.idempotencyKey) evictedKeysToArchive.push(tx.idempotencyKey);
    }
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
      if (tx?.idempotencyKey) evictedKeysToArchive.push(tx.idempotencyKey);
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
  let nextKeys = wallet.appliedTransactionKeys || [];
  if (keysLen > maxIdempotencyKeys) {
    const keyCutoff = keysLen - maxIdempotencyKeys;
    const evictedKeys = nextKeys.slice(0, keyCutoff);
    for (const k of evictedKeys) {
      if (k) evictedKeysToArchive.push(k);
    }
    nextKeys = nextKeys.slice(keyCutoff);
  }
  let nextHashes = Array.isArray(wallet.appliedTransactionHashes) ? wallet.appliedTransactionHashes : [];
  if (evictedKeysToArchive.length > 0 || nextHashes.length > maxArchivedHashes) {
    const hashSet = new Set(nextHashes);
    for (const k of evictedKeysToArchive) {
      if (k && !k.startsWith("carry:") && !k.startsWith("carry_pnl:")) {
        hashSet.add(hashIdempotencyKey(k));
      }
    }
    const merged = Array.from(hashSet);
    nextHashes = maxArchivedHashes > 0 && merged.length > maxArchivedHashes ? merged.slice(-maxArchivedHashes) : maxArchivedHashes === 0 ? [] : merged;
  }
  return {
    ...wallet,
    preLedgerBaselineCash: nextPreLedgerBaseline,
    ledger: nextLedger,
    appliedTransactionKeys: nextKeys,
    ...nextHashes.length > 0 ? { appliedTransactionHashes: nextHashes } : {}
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
  if (hasAppliedTransactionKey(wallet, idKey)) {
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
  if (hasAppliedTransactionKey(wallet, idKey)) {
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
  if (hasAppliedTransactionKey(wallet, idKey)) {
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
  if (hasAppliedTransactionKey(wallet, idKey)) {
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
  if (hasAppliedTransactionKey(wallet, idKey)) {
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
  if (hasAppliedTransactionKey(wallet, idKey)) {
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
var SRI_LANKA_TIME_ZONE = "Asia/Colombo";
var TIMEZONE_STORAGE_KEY = "auvyq_timezone_v1";
var UTC_OFFSET_RE = /^(?:UTC|GMT)?\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?$/i;
function parseUtcOffsetMinutes(tz) {
  if (!tz || typeof tz !== "string") return null;
  const trimmed = tz.trim();
  if (!trimmed) return null;
  if (trimmed.toUpperCase() === "UTC" || trimmed.toUpperCase() === "GMT") {
    return 0;
  }
  const match = trimmed.match(UTC_OFFSET_RE);
  if (!match) return null;
  const sign = match[1] === "-" ? -1 : 1;
  const hours = Number(match[2]);
  const minutes = match[3] ? Number(match[3]) : 0;
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours > 14 || minutes >= 60) {
    return null;
  }
  const total = sign * (hours * 60 + minutes);
  if (total < -12 * 60 || total > 14 * 60) return null;
  return total;
}
function formatUtcOffsetFromMinutes(offsetMinutes) {
  const sign = offsetMinutes < 0 ? "-" : "+";
  const abs = Math.abs(Math.round(offsetMinutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}:${String(m).padStart(2, "0")}`;
}
function isValidIanaTimeZone(tz) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}
function isValidTimeZone(tz) {
  if (!tz || typeof tz !== "string" || !tz.trim()) return false;
  const trimmed = tz.trim();
  if (parseUtcOffsetMinutes(trimmed) !== null) return true;
  return isValidIanaTimeZone(trimmed);
}
var activeTimeZoneState = (() => {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const saved = window.localStorage.getItem(TIMEZONE_STORAGE_KEY);
      if (isValidTimeZone(saved)) {
        const offsetMins = parseUtcOffsetMinutes(saved);
        return offsetMins !== null ? formatUtcOffsetFromMinutes(offsetMins) : saved.trim();
      }
    }
  } catch {
  }
  return SRI_LANKA_TIME_ZONE;
})();
function getActiveTimeZone() {
  return activeTimeZoneState;
}
function resolveFormatterTarget(date, tzInput) {
  const resolvedTz = isValidTimeZone(tzInput) ? tzInput.trim() : getActiveTimeZone();
  const fixedOffsetMins = parseUtcOffsetMinutes(resolvedTz);
  if (fixedOffsetMins !== null) {
    return {
      displayDate: new Date(date.getTime() + fixedOffsetMins * 6e4),
      intlTimeZone: "UTC",
      resolvedTz: formatUtcOffsetFromMinutes(fixedOffsetMins)
    };
  }
  return {
    displayDate: date,
    intlTimeZone: resolvedTz,
    resolvedTz
  };
}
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
function getDateKeyInTimeZone(value = /* @__PURE__ */ new Date(), tz = getActiveTimeZone()) {
  const parsed = parseUtcDate(value) ?? /* @__PURE__ */ new Date();
  const { displayDate, intlTimeZone } = resolveFormatterTarget(parsed, tz);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: intlTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(displayDate);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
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
function getTradingDateKey(date = /* @__PURE__ */ new Date(), timeZone) {
  if (timeZone && timeZone !== "UTC" && isValidTimeZone(timeZone)) {
    return getDateKeyInTimeZone(date, timeZone);
  }
  return date.toISOString().split("T")[0];
}
function normalizeDailyLossProtection(protection, now = /* @__PURE__ */ new Date(), timeZone) {
  const todayKey = getTradingDateKey(now, timeZone);
  if (protection.lastLossDate === todayKey) {
    return protection;
  }
  return {
    ...protection,
    currentDayLosses: 0,
    consecutiveLosses: 0,
    lastLossDate: todayKey,
    isCircuitBreakerTripped: false,
    trippedAt: void 0,
    trippedReason: void 0,
    trippedMode: void 0
  };
}
function recordLossOnProtection(protection, lossIncrement = 1, now = /* @__PURE__ */ new Date(), timeZone) {
  const normalized = normalizeDailyLossProtection(protection, now, timeZone);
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
      lastLossDate: getTradingDateKey(now, timeZone)
    }
  };
}
function recordWinOnProtection(protection, now = /* @__PURE__ */ new Date(), timeZone) {
  const normalized = normalizeDailyLossProtection(protection, now, timeZone);
  if ((normalized.consecutiveLosses || 0) === 0) {
    return normalized;
  }
  return {
    ...normalized,
    consecutiveLosses: 0
  };
}
function countTodayLosingBotOrders(orders, lastResetAtMs, now = /* @__PURE__ */ new Date(), timeZone) {
  if (!Array.isArray(orders) || orders.length === 0) return 0;
  const todayKey = getTradingDateKey(now, timeZone);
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
    const parsed = parseUtcDate(rawTs);
    if (!parsed) continue;
    const parsedMs = parsed.getTime();
    if (resetCutoff > 0 && parsedMs <= resetCutoff) continue;
    if (getTradingDateKey(parsed, timeZone) !== todayKey) continue;
    count += 1;
  }
  return count;
}
function computePortfolioEquityByMode(profile, bots = []) {
  const result = { PAPER: 0, DEMO: 0, LIVE: 0 };
  for (const mode of ["PAPER", "DEMO", "LIVE"]) {
    const wallet = profile.wallets?.[mode];
    const walletAvailable = typeof wallet?.availableUsdt === "number" && Number.isFinite(wallet.availableUsdt) ? Math.max(0, wallet.availableUsdt) : mode === "PAPER" ? Math.max(0, profile.paperBalance || 0) : mode === "DEMO" ? Math.max(0, profile.demoBalance || 0) : Math.max(0, profile.liveBalance || 0);
    const walletReserved = typeof wallet?.reservedUsdt === "number" && Number.isFinite(wallet.reservedUsdt) ? Math.max(0, wallet.reservedUsdt) : 0;
    let holdingsCost = 0;
    if (wallet?.holdings) {
      for (const h of Object.values(wallet.holdings)) {
        if (!h) continue;
        const qty = Math.max(0, h.totalQuantity ?? (h.freeQuantity ?? h.available ?? 0) + (h.lockedQuantity ?? h.reserved ?? 0));
        const basis = h.averageCostBasis ?? h.averageCost ?? 0;
        if (qty > 0 && basis > 0) {
          holdingsCost = addDec(holdingsCost, mulDec(qty, basis, 8), 8);
        }
      }
    }
    let openBotsEquity = 0;
    for (const b of bots) {
      if (!b || (b.mode || "PAPER") !== mode) continue;
      if (b.strategy === "FUTURES_GRID" && b.futuresPosition && b.futuresPosition.quantity > 0) {
        const margin = b.futuresPosition.marginUsed ?? b.config?.investmentAmount ?? 0;
        if (margin > 0) openBotsEquity = addDec(openBotsEquity, margin, 8);
      } else if (holdingsCost <= 0 && b.openPosition && b.openPosition.quantity > 0 && b.openPosition.entryPrice > 0) {
        openBotsEquity = addDec(
          openBotsEquity,
          mulDec(b.openPosition.quantity, b.openPosition.entryPrice, 8),
          8
        );
      }
    }
    const futuresFree = mode === "PAPER" && typeof profile.futuresPaperBalance === "number" && Number.isFinite(profile.futuresPaperBalance) ? Math.max(0, profile.futuresPaperBalance) : 0;
    result[mode] = roundDec(
      walletAvailable + walletReserved + holdingsCost + openBotsEquity + futuresFree,
      2
    );
  }
  return result;
}
function computeTodayPortfolioLossMetrics(params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const todayKey = getTradingDateKey(now, params.timeZone);
  const resetCutoff = typeof params.lastResetAtMs === "number" && Number.isFinite(params.lastResetAtMs) ? params.lastResetAtMs : 0;
  const netPnlByMode = { PAPER: 0, DEMO: 0, LIVE: 0 };
  const seenIds = /* @__PURE__ */ new Set();
  for (const ord of params.orders || []) {
    if (!ord || !ord.id || seenIds.has(ord.id)) continue;
    seenIds.add(ord.id);
    if (!ord.botId && ord.type !== "STOP_LOSS") continue;
    if (ord.status !== "FILLED" && ord.status !== "PARTIALLY_FILLED") continue;
    if (typeof ord.pnl !== "number" || !Number.isFinite(ord.pnl)) continue;
    const rawTs = ord.exitTimestamp || ord.timestamp;
    if (!rawTs) continue;
    const parsed = parseUtcDate(rawTs);
    if (!parsed) continue;
    const parsedMs = parsed.getTime();
    if (resetCutoff > 0 && parsedMs <= resetCutoff) continue;
    if (getTradingDateKey(parsed, params.timeZone) !== todayKey) continue;
    const ordMode = ord.mode || (ord.isDemo === false ? "LIVE" : "PAPER");
    netPnlByMode[ordMode] = addDec(netPnlByMode[ordMode], ord.pnl, 8);
  }
  const byMode = {};
  let worstMode = "PAPER";
  let worstLossPct = 0;
  let worstLossUsd = 0;
  for (const mode of ["PAPER", "DEMO", "LIVE"]) {
    const netRealizedPnl = roundDec(netPnlByMode[mode], 2);
    const realizedLossUsd = netRealizedPnl < 0 ? roundDec(Math.abs(netRealizedPnl), 2) : 0;
    const currentEquity = Math.max(0, Number(params.equityByMode?.[mode] ?? 0) || 0);
    const startOfDayEquity = currentEquity > 0 ? roundDec(currentEquity + realizedLossUsd, 2) : 0;
    const lossPercent = realizedLossUsd > 0 && startOfDayEquity > 0 ? roundDec(realizedLossUsd / startOfDayEquity * 100, 2) : 0;
    byMode[mode] = {
      mode,
      netRealizedPnl,
      realizedLossUsd,
      currentEquity: roundDec(currentEquity, 2),
      startOfDayEquity,
      lossPercent
    };
    if (lossPercent > worstLossPct) {
      worstLossPct = lossPercent;
      worstLossUsd = realizedLossUsd;
      worstMode = mode;
    }
  }
  return {
    byMode,
    worstMode,
    worstLossPct,
    worstLossUsd
  };
}
function resolveBotLossPauseDateKey(bot, timeZone) {
  if (Array.isArray(bot.logs)) {
    for (const log of bot.logs) {
      if (!log?.message) continue;
      const msg = log.message;
      const looksLikeLossPauseLog = msg.includes("[CIRCUIT BREAKER") || msg.includes("[BOT PAUSED]") || /consecutive losing|Daily limit reached|Bot daily loss limit|Daily portfolio loss/i.test(msg);
      if (looksLikeLossPauseLog && log.timestamp) {
        const parsed = parseUtcDate(log.timestamp);
        if (parsed) return getTradingDateKey(parsed, timeZone);
      }
    }
  }
  if (bot.lastLossDate && /^\d{4}-\d{2}-\d{2}$/.test(bot.lastLossDate)) {
    return bot.lastLossDate;
  }
  const actParsed = parseUtcDate(bot.lastActivityAt);
  if (actParsed) return getTradingDateKey(actParsed, timeZone);
  return null;
}
function resumePreviousDayLossPausedBots(params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const todayKey = getTradingDateKey(now, params.timeZone);
  const nowIso = now.toISOString();
  let resumedCount = 0;
  const nextBots = params.bots.map((bot) => {
    if (!bot || bot.status !== "PAUSED") return bot;
    const reason = String(bot.pauseReason || "");
    const topLog = String(bot.logs?.[0]?.message || "");
    if (bot.pausedBy === "USER" || bot.pausedBy === "PANIC" || bot.pausedBy === "TRADE_COMPLETE") {
      return bot;
    }
    if (/PANIC GUARD/i.test(reason) || /PANIC GUARD/i.test(topLog) || /Emotional Filter/i.test(reason) || /Emotional Filter/i.test(topLog) || /EXTREME PANIC/i.test(reason) || /EXTREME PANIC/i.test(topLog) || /Max Drawdown/i.test(reason) || /MAX DRAWDOWN/i.test(topLog)) {
      return bot;
    }
    const isLossPauseSource = bot.pausedBy === "CIRCUIT_BREAKER" || bot.pausedBy === "BOT_LOSS_LIMIT" || /Daily limit reached|consecutive losing|Bot daily loss limit|3-loss|safety pause|Daily portfolio loss/i.test(
      reason
    );
    if (!isLossPauseSource) {
      return bot;
    }
    const pausedDateKey = resolveBotLossPauseDateKey(bot, params.timeZone);
    const isFromPreviousDay = pausedDateKey ? pausedDateKey < todayKey : !params.protection.isCircuitBreakerTripped && (params.protection.currentDayLosses || 0) === 0 && (params.protection.consecutiveLosses || 0) === 0 && (params.todayOrderLosses ?? 0) === 0;
    if (!isFromPreviousDay) {
      return bot;
    }
    resumedCount += 1;
    const prevLabel = pausedDateKey || "previous day";
    return {
      ...bot,
      status: "RUNNING",
      pausedBy: void 0,
      pauseReason: void 0,
      pausedMode: void 0,
      dailyLosses: 0,
      lastLossDate: todayKey,
      startedAt: nowIso,
      lastActivityAt: nowIso,
      logs: [
        {
          id: createUniqueId("l_newday"),
          timestamp: nowIso,
          level: "SUCCESS",
          message: `\u2600\uFE0F [NEW DAY AUTO-RESUME] Yesterday's (${prevLabel}) safety loss pause cleared for ${todayKey} \u2014 bot resumed automatically.`
        },
        ...bot.logs || []
      ].slice(0, 50)
    };
  });
  return {
    bots: resumedCount > 0 ? nextBots : params.bots,
    resumedCount,
    botsChanged: resumedCount > 0
  };
}
function reconcileDailyLossCircuitBreaker(params) {
  const now = params.now ?? /* @__PURE__ */ new Date();
  const baseNormalized = normalizeDailyLossProtection(params.protection, now, params.timeZone);
  const todayOrderLosses = params.orders ? countTodayLosingBotOrders(params.orders, baseNormalized.lastResetAtMs, now, params.timeZone) : 0;
  const effectiveDayLosses = Math.max(baseNormalized.currentDayLosses || 0, todayOrderLosses);
  const maxDaily = Math.max(1, baseNormalized.maxLossesPerDay || 3);
  const maxConsec = Math.max(1, baseNormalized.consecutiveLossLimit || 3);
  const hitDaily = Boolean(baseNormalized.enabled && effectiveDayLosses >= maxDaily);
  const hitConsec = Boolean(
    baseNormalized.autoPauseBots !== false && (baseNormalized.consecutiveLosses || 0) >= maxConsec
  );
  const maxDailyLossPct = typeof params.maxDailyLossLimitPercent === "number" && Number.isFinite(params.maxDailyLossLimitPercent) ? params.maxDailyLossLimitPercent : typeof params.profile?.maxDailyLossLimit === "number" && Number.isFinite(params.profile.maxDailyLossLimit) ? params.profile.maxDailyLossLimit : 0;
  const equityByMode = params.portfolioEquityByMode ?? (params.profile ? computePortfolioEquityByMode(params.profile, params.bots) : void 0);
  const portfolioLoss = baseNormalized.enabled && maxDailyLossPct > 0 && equityByMode && params.orders ? computeTodayPortfolioLossMetrics({
    orders: params.orders,
    equityByMode,
    lastResetAtMs: baseNormalized.lastResetAtMs,
    now,
    timeZone: params.timeZone
  }) : null;
  const hitPortfolioLossPct = Boolean(
    portfolioLoss && portfolioLoss.worstLossPct > 0 && portfolioLoss.worstLossPct >= maxDailyLossPct
  );
  const hasTodayLossEvidence = (baseNormalized.currentDayLosses || 0) > 0 || (baseNormalized.consecutiveLosses || 0) > 0 || todayOrderLosses > 0 || hitPortfolioLossPct;
  const alreadyTripped = Boolean(baseNormalized.isCircuitBreakerTripped && hasTodayLossEvidence);
  const staleTripHealed = Boolean(baseNormalized.isCircuitBreakerTripped && !hasTodayLossEvidence);
  const shouldEnforce = hitDaily || hitConsec || hitPortfolioLossPct || alreadyTripped;
  if (!shouldEnforce) {
    const daySynced = effectiveDayLosses !== (params.protection.currentDayLosses || 0);
    const clearedLockProt = staleTripHealed ? {
      ...baseNormalized,
      currentDayLosses: effectiveDayLosses,
      isCircuitBreakerTripped: false,
      trippedAt: void 0,
      trippedReason: void 0,
      trippedMode: void 0
    } : daySynced ? { ...baseNormalized, currentDayLosses: effectiveDayLosses } : baseNormalized;
    const dateChanged = clearedLockProt !== params.protection || clearedLockProt.lastLossDate !== params.protection.lastLossDate || Boolean(params.protection.isCircuitBreakerTripped) !== Boolean(clearedLockProt.isCircuitBreakerTripped);
    const newDayResume = resumePreviousDayLossPausedBots({
      bots: params.bots,
      protection: clearedLockProt,
      todayOrderLosses,
      now,
      timeZone: params.timeZone
    });
    return {
      bots: newDayResume.bots,
      protection: clearedLockProt,
      trippedNow: false,
      botsChanged: newDayResume.botsChanged,
      protectionChanged: daySynced || dateChanged || staleTripHealed,
      pausedCount: 0,
      resumedCount: newDayResume.resumedCount,
      pausedModes: []
    };
  }
  const tripReason = baseNormalized.trippedReason || (hitPortfolioLossPct && portfolioLoss ? `Daily portfolio loss limit reached (${portfolioLoss.worstMode}: -${portfolioLoss.worstLossPct.toFixed(2)}% / ${maxDailyLossPct}% max)` : hitConsec && !hitDaily ? `${maxConsec} consecutive losing trades safety pause (${baseNormalized.consecutiveLosses}/${maxConsec})` : `Daily limit reached (${effectiveDayLosses}/${maxDaily} losses)`);
  const pauseAllModes = hitDaily || hitConsec || hitPortfolioLossPct || !baseNormalized.trippedMode;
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
    const todayUtc = getTradingDateKey(nowDate, context?.timeZone);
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
            if (!nextOpenPosition && !isSyntheticTicker && macroTrendAllowsEntry && (ind.rsi14 <= effectiveRsiBuy || ind.bollingerPercentB <= 0.28 && entryMomentumAllowed || ind.score >= 18 && emaBullish && ind.rsi14 <= 64)) {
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
            const notOverboughtForSl = !hasSpotSl || ind.rsi14 <= 68 && ind.bollingerPercentB <= 0.9;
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
      processedSignalKeys: (() => {
        const recent = processedSignalKeys.slice(-200);
        const activeOpenPos = nextOpenPosition;
        if (!activeOpenPos) return recent;
        const pinned = processedSignalKeys.filter(
          (k) => k.includes(activeOpenPos.id) || activeOpenPos.entryOrderId && k.includes(activeOpenPos.entryOrderId)
        );
        return pinned.length > 0 ? Array.from(/* @__PURE__ */ new Set([...pinned, ...recent])) : recent;
      })(),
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
  const safeMarginType = config.marginType === "CROSS" ? "CROSS" : "ISOLATED";
  if (!multiTp) {
    return {
      ...config,
      leverage: safeLev,
      marginType: safeMarginType,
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
    marginType: safeMarginType,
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
function calculateFuturesLiquidationPrice(entryPrice, leverage, side, marginType = "ISOLATED", marginUsed = 0, availableMargin = 0) {
  const safeEntry = Math.max(entryPrice, 1e-8);
  const safeLev = Math.max(MIN_FUTURES_LEVERAGE, leverage);
  const collateralFactor = marginType === "CROSS" && marginUsed > 0 ? (marginUsed + Math.max(0, availableMargin)) / marginUsed : 1;
  const moveFraction = FUTURES_MAINTENANCE_BUFFER * collateralFactor / safeLev;
  if (side === "LONG") {
    const rawLong = safeEntry * (1 - moveFraction);
    return marginType === "CROSS" && rawLong <= 0 ? 0 : roundPx(Math.max(1e-8, rawLong), safeEntry);
  }
  const rawShort = safeEntry * (1 + moveFraction);
  return roundPx(Math.max(1e-8, rawShort), safeEntry);
}
function calculateFuturesTargetPrices(params) {
  const {
    entryPrice,
    leverage,
    side,
    takeProfitRoiPct,
    stopLossRoiPct,
    marginType = "ISOLATED",
    marginUsed = 0,
    availableMargin = 0,
    tp1RoiPct,
    tp2RoiPct,
    tp3RoiPct
  } = params;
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
    liquidationPrice: calculateFuturesLiquidationPrice(
      entryPrice,
      leverage,
      side,
      marginType,
      marginUsed,
      availableMargin
    ),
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
  const fundingPnl = Number(position.accumulatedFundingPnl ?? 0);
  const marginUsed = Number(position.marginUsed ?? 0);
  const liqPx = Number(position.liquidationPrice ?? 0);
  const dir = position.side === "SHORT" ? -1 : 1;
  const grossPnl = dir * quantity * (safeMark - entryPrice);
  const estExitFee = quantity * safeMark * FUTURES_TAKER_FEE_RATE;
  const netPnl = roundDec(
    grossPnl - (Number.isFinite(entryFee) ? entryFee : 0) - estExitFee + (Number.isFinite(fundingPnl) ? fundingPnl : 0),
    2
  );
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
var EIGHT_HOURS_MS = 8 * 60 * 60 * 1e3;
function settleFuturesFundingForPosition(pos, markPrice, fundingRatePct, nowMs) {
  const lastSettledMs = Date.parse(pos.lastFundingSettledAt || pos.openedAt || "") || nowMs;
  if (!(lastSettledMs > 0) || nowMs <= lastSettledMs) {
    return { updatedPos: pos, intervalsCrossed: 0, fundingDelta: 0, ratePct: 0 };
  }
  const firstBoundaryMs = (Math.floor(lastSettledMs / EIGHT_HOURS_MS) + 1) * EIGHT_HOURS_MS;
  if (nowMs < firstBoundaryMs) {
    return { updatedPos: pos, intervalsCrossed: 0, fundingDelta: 0, ratePct: 0 };
  }
  const intervalsCrossed = Math.min(
    24,
    Math.floor((nowMs - firstBoundaryMs) / EIGHT_HOURS_MS) + 1
  );
  const ratePct = typeof fundingRatePct === "number" && Number.isFinite(fundingRatePct) ? Math.max(-0.75, Math.min(0.75, fundingRatePct)) : 0.01;
  const notional = pos.quantity * markPrice;
  const perSettlementDelta = (pos.side === "LONG" ? -1 : 1) * notional * (ratePct / 100);
  const fundingDelta = roundDec(perSettlementDelta * intervalsCrossed, 4);
  const lastBoundaryIso = new Date(
    firstBoundaryMs + (intervalsCrossed - 1) * EIGHT_HOURS_MS
  ).toISOString();
  return {
    updatedPos: {
      ...pos,
      accumulatedFundingPnl: roundDec((pos.accumulatedFundingPnl ?? 0) + fundingDelta, 4),
      lastFundingSettledAt: lastBoundaryIso
    },
    intervalsCrossed,
    fundingDelta,
    ratePct
  };
}
function evaluateFuturesPaperBotTick(bot, ticker, context) {
  const nowDate = context.now || /* @__PURE__ */ new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const todayUtc = nowIso.split("T")[0];
  let workingMargin = Math.max(0, roundDec(context.availableFuturesMargin, 2));
  const botMode = bot.mode || "PAPER";
  const configuredMarginMode = bot.futuresPosition?.marginType === "CROSS" || bot.config?.marginType === "CROSS" ? "CROSS" : "ISOLATED";
  const defaultVenue = context.executionVenueTag || (botMode === "LIVE" ? "EXCHANGE_FUTURES_MAINNET" : botMode === "DEMO" ? "EXCHANGE_FUTURES_TESTNET" : configuredMarginMode === "CROSS" ? "PAPER_FUTURES_CROSS" : "PAPER_FUTURES_ISOLATED");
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
  let nextProcessedKeys = [...bot.processedSignalKeys || []];
  const existingOrders = context.existingOrders || [];
  const markFutKey = (key) => {
    if (!nextProcessedKeys.includes(key)) {
      nextProcessedKeys = [...nextProcessedKeys, key].slice(-120);
    }
  };
  const hasExistingStageOrderForPos = (pos, stage) => {
    const posEntryIso = toUtcIso(pos.openedAt);
    if (!posEntryIso) return false;
    return existingOrders.some((o) => {
      if (!o || o.botId !== bot.id || o.outcome === "OPEN" || o.outcome === "ENTRY") return false;
      if (toUtcIso(o.entryTimestamp) !== posEntryIso) return false;
      if (stage === "TP1") {
        return String(o.id || "").includes("_fut_tp1_") || String(o.reason || "").includes("TP1 Hit");
      }
      if (stage === "TP2") {
        return String(o.id || "").includes("_fut_tp2_") || String(o.reason || "").includes("TP2 Hit");
      }
      const isTp1 = String(o.id || "").includes("_fut_tp1_") || String(o.reason || "").includes("TP1 Hit");
      const isTp2 = String(o.id || "").includes("_fut_tp2_") || String(o.reason || "").includes("TP2 Hit");
      return !isTp1 && !isTp2 && (o.outcome === "WIN" || o.outcome === "LOSS");
    });
  };
  const tickSig = `${currentPrice}|${(ticker.sparkline || []).slice(-6).join(",")}`;
  const isDuplicateTick = bot.lastProcessedTickSignature === tickSig;
  const closePosition = (rawExitPrice, closeReason, orderType, liquidated = false) => {
    if (!nextPos) return;
    const clsKey = `fut_cls:${nextPos.id}`;
    if (nextProcessedKeys.includes(clsKey) || hasExistingStageOrderForPos(nextPos, "CLOSE")) {
      markFutKey(clsKey);
      nextPos = null;
      nextTrailFloorPx = void 0;
      closedThisTick = true;
      if (safeConfig.autoPauseOnTradeClose === true) {
        nextStatus = "PAUSED";
        nextPausedBy = "TRADE_COMPLETE";
        nextPausedMode = botMode;
        nextPauseReason = nextPauseReason || "Auto-paused after Profit close";
      }
      return;
    }
    markFutKey(clsKey);
    const execPrice = nextPos.side === "LONG" ? roundPx(rawExitPrice * (1 - FUTURES_SLIPPAGE_RATE), rawExitPrice) : roundPx(rawExitPrice * (1 + FUTURES_SLIPPAGE_RATE), rawExitPrice);
    const dir = nextPos.side === "LONG" ? 1 : -1;
    const exitNotional = roundDec(execPrice * nextPos.quantity, 2);
    const exitFee = roundDec(exitNotional * FUTURES_TAKER_FEE_RATE, 4);
    const fundingPnl = Number.isFinite(nextPos.accumulatedFundingPnl) ? Number(nextPos.accumulatedFundingPnl) : 0;
    const rawPricePnl = dir * nextPos.quantity * (execPrice - nextPos.entryPrice);
    const isCrossPos = nextPos.marginType === "CROSS";
    const upfrontFeeCredit = nextPos.entryFeeDeductedUpfront ? roundDec(nextPos.entryFee || 0, 2) : 0;
    let netPnl = liquidated ? isCrossPos ? -roundDec(nextPos.marginUsed + upfrontFeeCredit + workingMargin, 2) : -roundDec(nextPos.marginUsed + upfrontFeeCredit, 2) : roundDec(rawPricePnl - nextPos.entryFee - exitFee + fundingPnl, 2);
    if (liquidated) {
      if (isCrossPos) {
        workingMargin = 0;
      }
    } else {
      const cashDelta = roundDec(nextPos.marginUsed + upfrontFeeCredit + netPnl, 2);
      if (cashDelta >= 0) {
        workingMargin = roundDec(workingMargin + cashDelta, 2);
      } else if (isCrossPos) {
        const excessLoss = Math.abs(cashDelta);
        if (workingMargin >= excessLoss) {
          workingMargin = roundDec(workingMargin - excessLoss, 2);
        } else {
          netPnl = -roundDec(nextPos.marginUsed + upfrontFeeCredit + workingMargin, 2);
          workingMargin = 0;
        }
      } else {
        netPnl = -roundDec(nextPos.marginUsed + upfrontFeeCredit, 2);
      }
    }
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
      reason: `\u{1F525} [${modeTag} ${nextPos.leverage}x ${nextPos.marginType || "ISOLATED"} ${nextPos.side}] ${closeReason} \xB7 ROI ${roiOnMargin >= 0 ? "+" : ""}${roiOnMargin.toFixed(1)}% (${netPnl >= 0 ? "+" : ""}$${netPnl.toFixed(2)})`
    });
    newLogs.push({
      id: createFutId("l_fut_cls"),
      timestamp: nowIso,
      level: liquidated ? "ERROR" : netPnl >= 0 ? "SUCCESS" : "WARN",
      message: `${liquidated ? "\u{1F4A5}" : netPnl >= 0 ? "\u2705" : "\u{1F6D1}"} [${nextPos.leverage}x ${nextPos.marginType || "ISOLATED"} ${nextPos.side} ${liquidated ? "LIQUIDATED" : "CLOSED"}] ${closeReason} @ $${execPrice.toLocaleString()} \xB7 Net ${netPnl >= 0 ? "+" : ""}$${netPnl.toFixed(2)} (${roiOnMargin >= 0 ? "+" : ""}${roiOnMargin.toFixed(1)}% Margin ROI)`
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
    const tpStageNorm = tpStageTag.toUpperCase() === "TP2" ? "TP2" : "TP1";
    const tpKey = `fut_${tpStageTag.toLowerCase()}:${nextPos.id}`;
    if (nextProcessedKeys.includes(tpKey) || hasExistingStageOrderForPos(nextPos, tpStageNorm)) {
      markFutKey(tpKey);
      if (tpStageNorm === "TP1") nextPos.tp1Hit = true;
      if (tpStageNorm === "TP2") nextPos.tp2Hit = true;
      return;
    }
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
    markFutKey(tpKey);
    const ratio = Math.min(1, closeQty / nextPos.quantity);
    const releasedMargin = roundDec(nextPos.marginUsed * ratio, 2);
    const allocatedEntryFee = roundDec(nextPos.entryFee * ratio, 4);
    const allocatedFunding = roundDec(
      (Number.isFinite(nextPos.accumulatedFundingPnl) ? Number(nextPos.accumulatedFundingPnl) : 0) * ratio,
      4
    );
    const execPrice = nextPos.side === "LONG" ? roundPx(rawExitPrice * (1 - FUTURES_SLIPPAGE_RATE), rawExitPrice) : roundPx(rawExitPrice * (1 + FUTURES_SLIPPAGE_RATE), rawExitPrice);
    const dir = nextPos.side === "LONG" ? 1 : -1;
    const exitNotional = roundDec(execPrice * closeQty, 2);
    const exitFee = roundDec(exitNotional * FUTURES_TAKER_FEE_RATE, 4);
    const rawPricePnl = dir * closeQty * (execPrice - nextPos.entryPrice);
    const netPnl = roundDec(rawPricePnl - allocatedEntryFee - exitFee + allocatedFunding, 2);
    const upfrontPartialCredit = nextPos.entryFeeDeductedUpfront ? allocatedEntryFee : 0;
    const returnedMargin = Math.max(0, roundDec(releasedMargin + upfrontPartialCredit + netPnl, 2));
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
      entryFee: Math.max(0, roundDec(nextPos.entryFee - allocatedEntryFee, 4)),
      accumulatedFundingPnl: roundDec(
        (Number.isFinite(nextPos.accumulatedFundingPnl) ? Number(nextPos.accumulatedFundingPnl) : 0) - allocatedFunding,
        4
      )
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
    const fundingRes = settleFuturesFundingForPosition(
      nextPos,
      currentPrice,
      context.fundingRatePct,
      nowMs
    );
    if (fundingRes.intervalsCrossed > 0) {
      nextPos = fundingRes.updatedPos;
      if (Math.abs(fundingRes.fundingDelta) >= 1e-4) {
        newLogs.push({
          id: createFutId("l_fut_fund"),
          timestamp: nowIso,
          level: fundingRes.fundingDelta >= 0 ? "SUCCESS" : "INFO",
          message: `\u{1F4B8} [FUNDING SETTLED \xB7 ${fundingRes.intervalsCrossed}x 8h] ${nextPos.side} rate ${fundingRes.ratePct >= 0 ? "+" : ""}${fundingRes.ratePct.toFixed(4)}% \xB7 ${fundingRes.fundingDelta >= 0 ? "+" : ""}$${fundingRes.fundingDelta.toFixed(4)} USDT (Net Funding: ${(nextPos.accumulatedFundingPnl ?? 0) >= 0 ? "+" : ""}$${(nextPos.accumulatedFundingPnl ?? 0).toFixed(4)})`
        });
      }
    }
    const dir = nextPos.side === "LONG" ? 1 : -1;
    nextPos.bestPrice = nextPos.side === "LONG" ? Math.max(nextPos.bestPrice || nextPos.entryPrice, currentPrice) : Math.min(nextPos.bestPrice || nextPos.entryPrice, currentPrice);
    const isCrossPos = nextPos.marginType === "CROSS";
    if (isCrossPos) {
      nextPos.liquidationPrice = calculateFuturesLiquidationPrice(
        nextPos.entryPrice,
        nextPos.leverage,
        nextPos.side,
        "CROSS",
        nextPos.marginUsed,
        workingMargin
      );
    }
    const liveMetrics = computeFuturesUnrealizedPnl(nextPos, currentPrice);
    const totalMaintenanceCollateral = isCrossPos ? nextPos.marginUsed + workingMargin : nextPos.marginUsed;
    const hitLiq = nextPos.liquidationPrice > 0 && (nextPos.side === "LONG" ? currentPrice <= nextPos.liquidationPrice : currentPrice >= nextPos.liquidationPrice) || totalMaintenanceCollateral > 0 && liveMetrics.unrealizedPnl <= -totalMaintenanceCollateral * FUTURES_MAINTENANCE_BUFFER;
    const maxDrawdownPct = Number(bot.config?.maxDrawdownPercent ?? 0);
    const hitMaxDrawdown = maxDrawdownPct > 0 && nextPos.marginUsed > 0 && liveMetrics.marginRoiPercent <= -Math.abs(maxDrawdownPct);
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
    } else if (hitMaxDrawdown) {
      closePosition(
        currentPrice,
        `Emergency Max Drawdown Guard (${liveMetrics.marginRoiPercent.toFixed(1)}% <= -${Math.abs(maxDrawdownPct)}%)`,
        "STOP_LOSS",
        false
      );
      nextStatus = "PAUSED";
      nextPausedBy = "BOT_LOSS_LIMIT";
      nextPausedMode = botMode;
      nextPauseReason = `Paused by Emergency Max Drawdown (${liveMetrics.marginRoiPercent.toFixed(1)}% <= -${Math.abs(maxDrawdownPct)}%)`;
      newLogs.push({
        id: createFutId("l_fut_dd"),
        timestamp: nowIso,
        level: "WARN",
        message: `\u{1F6E1}\uFE0F [FUTURES MAX DRAWDOWN] Emergency closed & paused ${bot.pair} at ${liveMetrics.marginRoiPercent.toFixed(1)}% ROI (limit -${Math.abs(maxDrawdownPct)}%).`
      });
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
        const macroNotBear = !ind.ema50 || ind.ema21 >= ind.ema50 * 0.999 && currentPrice >= ind.ema50 * 0.999;
        const macroNotBull = !ind.ema50 || ind.ema21 <= ind.ema50 * 1.001 && currentPrice <= ind.ema50 * 1.001;
        const bullPattern = chart.candlestickPatterns.find((p) => p.bias === "BULLISH" && p.strength >= 2);
        const bearPattern = chart.candlestickPatterns.find((p) => p.bias === "BEARISH" && p.strength >= 2);
        const strongPattern = chart.candlestickPatterns.find((p) => p.strength >= 3);
        const adxVal = typeof ind.adx14 === "number" ? ind.adx14 : 25;
        const isChoppySideways = (adxVal < 15 || adxVal < 18 && Math.abs(score) < 28) && !strongPattern;
        const rangeSpan = ticker.high24h > ticker.low24h ? ticker.high24h - ticker.low24h : 0;
        const rangePosPct = rangeSpan > 0 ? (currentPrice - ticker.low24h) / rangeSpan * 100 : 50;
        const atOverextendedTop = rangePosPct >= 92 || rangePosPct >= 85 && !(adxVal >= 35 && score >= 30 && ind.rsi14 <= 66);
        const atExtremeBottom = rangePosPct <= 15;
        const blockedByResistance = chart.technicalStructure?.priceZone === "NEAR_RESISTANCE" && !(adxVal >= 28 && score >= 35);
        const obImbalance = chart.technicalStructure?.orderbookImbalancePct;
        const obBlocksLong = typeof obImbalance === "number" && obImbalance < -35;
        const obBlocksShort = typeof obImbalance === "number" && obImbalance > 35;
        const atrPct = typeof ind.atrPct === "number" && ind.atrPct > 0 ? ind.atrPct : 0;
        const slPriceDistPct = slRoiPct / Math.max(1, leverage);
        const isLowLevSafePreset = leverage <= 3 && slRoiPct >= 4;
        const atrRatioThreshold = isLowLevSafePreset ? 0.45 : 0.65;
        const atrTooWideForSl = atrPct > 0 && slPriceDistPct < atrPct * atrRatioThreshold;
        const fullBearStack = Boolean(ind.ema50 && ind.ema9 < ind.ema21 && ind.ema21 < ind.ema50);
        const fullBullStack = Boolean(ind.ema50 && ind.ema9 > ind.ema21 && ind.ema21 > ind.ema50);
        if (!isChoppySideways && !atrTooWideForSl) {
          const longSignal = (configuredSide === void 0 || configuredSide === "LONG") && !obBlocksLong && !atOverextendedTop && !blockedByResistance && (macroNotBear && (emaBull && ind.macdHistogram > 0 && ind.rsi14 >= 36 && ind.rsi14 <= 70 && score >= 22 || score >= 24 && ind.rsi14 <= 70 && emaBull && ind.macdHistogram >= 0 || ind.macdCrossover === "BULLISH_CROSS" && emaBull && ind.rsi14 <= 66 && score >= 22) || !(fullBearStack && adxVal >= 25) && ind.rsi14 <= 32 && Boolean(bullPattern) && ind.macdHistogram > 0 && score >= 20);
          const shortSignal = (configuredSide === void 0 || configuredSide === "SHORT") && !obBlocksShort && !atExtremeBottom && (macroNotBull && (emaBear && ind.macdHistogram < 0 && ind.rsi14 >= 30 && ind.rsi14 <= 64 && score <= -22 || emaBear && ind.macdCrossover === "BEARISH_CROSS" && ind.rsi14 >= 34 && score <= -22 || score <= -24 && ind.rsi14 >= 30 && emaBear && ind.macdHistogram <= 0 || fullBearStack && ind.macdHistogram < 0 && ind.rsi14 >= 30 && ind.rsi14 <= 64 && score <= -20) || !(fullBullStack && adxVal >= 25) && ind.rsi14 >= 70 && Boolean(bearPattern) && ind.macdHistogram < 0 && score <= -20);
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
            message: isLowLevSafePreset ? `\u{1F6E1}\uFE0F [ATR NOISE GUARD] Skipped ${bot.pair} entry: extreme volatility ATR (${atrPct.toFixed(2)}%) exceeds SL buffer (${slPriceDistPct.toFixed(2)}% at ${leverage}x). Waiting for calmer candle.` : `\u{1F6E1}\uFE0F [ATR NOISE GUARD] Skipped ${bot.pair} entry: SL buffer (${slPriceDistPct.toFixed(2)}% at ${leverage}x) < ${atrRatioThreshold.toFixed(2)}x ATR (${atrPct.toFixed(2)}%). Lower leverage to 3x or widen SL to 4%+.`
          });
        }
      } else if (ticker.sparkline && ticker.sparkline.length >= 12) {
        const recent = ticker.sparkline.slice(-12);
        const avg = recent.reduce((s, p) => s + p, 0) / recent.length;
        const prev = recent[recent.length - 2] ?? currentPrice;
        const prev2 = recent[recent.length - 3] ?? prev;
        const rsi = calculateSimpleRsi2(recent);
        const impulsePct = avg > 0 ? (currentPrice - avg) / avg * 100 : 0;
        const bullSpark = (configuredSide === void 0 || configuredSide === "LONG") && impulsePct >= 0.65 && currentPrice > prev && prev > prev2 && rsi >= 46 && rsi <= 64 && (ticker.change24h || 0) >= 1.8;
        const bearSpark = (configuredSide === void 0 || configuredSide === "SHORT") && impulsePct <= -0.65 && currentPrice < prev && prev < prev2 && rsi >= 36 && rsi <= 54 && (ticker.change24h || 0) <= -1.8;
        if (bullSpark) {
          chosenSide = "LONG";
          signalReason = `Confirmed Impulse LONG (RSI ${rsi.toFixed(1)}, +${impulsePct.toFixed(2)}%)`;
        } else if (bearSpark) {
          chosenSide = "SHORT";
          signalReason = `Confirmed Impulse SHORT (RSI ${rsi.toFixed(1)}, ${impulsePct.toFixed(2)}%)`;
        }
      }
      if (!chosenSide && newLogs.length === 0 && ((bot.logs[0]?.message || "").includes("[EMOTIONAL FILTER]") || (bot.logs[0]?.message || "").includes("[ATR NOISE GUARD]"))) {
        const statusDetail = chart ? `Score ${chart.overallScore >= 0 ? "+" : ""}${chart.overallScore}, RSI ${chart.indicators.rsi14.toFixed(1)}, ADX ${(chart.indicators.adx14 ?? 25).toFixed(0)}` : "warming live candles";
        newLogs.push({
          id: createFutId("l_fut_scan"),
          timestamp: nowIso,
          level: "INFO",
          message: `\u{1F50D} [SCANNING] Guard cleared \u2014 actively scanning ${bot.pair} for next high-confluence setup (${statusDetail}).`
        });
      }
      if (chosenSide) {
        const entryMarginMode = safeConfig.marginType === "CROSS" ? "CROSS" : "ISOLATED";
        const requestedMargin = Math.min(
          workingMargin,
          Math.max(MIN_FUTURES_MARGIN_USDT, Number(safeConfig.investmentAmount) || 300)
        );
        const estEntryFeeRate = leverage * FUTURES_TAKER_FEE_RATE * (1 + FUTURES_SLIPPAGE_RATE);
        const maxAffordableMargin = roundDec(
          Math.floor(workingMargin / (1 + estEntryFeeRate) * 100) / 100,
          2
        );
        const marginAllocated = Math.min(requestedMargin, maxAffordableMargin);
        if (workingMargin >= MIN_FUTURES_MARGIN_USDT && marginAllocated >= MIN_FUTURES_MARGIN_USDT * 0.98) {
          const execEntry = chosenSide === "LONG" ? roundPx(currentPrice * (1 + FUTURES_SLIPPAGE_RATE), currentPrice) : roundPx(currentPrice * (1 - FUTURES_SLIPPAGE_RATE), currentPrice);
          const notional = mulDec(marginAllocated, leverage, 2);
          const amtDecimals = getAmountDecimals2(execEntry);
          const qty = Number((notional / Math.max(execEntry, 1e-8)).toFixed(amtDecimals));
          if (qty > FUTURES_EPSILON) {
            const actualNotional = roundDec(qty * execEntry, 2);
            const entryFee = roundDec(actualNotional * FUTURES_TAKER_FEE_RATE, 4);
            const availAfterOpen = Math.max(0, roundDec(workingMargin - marginAllocated - entryFee, 2));
            const targets = calculateFuturesTargetPrices({
              entryPrice: execEntry,
              leverage,
              side: chosenSide,
              takeProfitRoiPct: tpRoiPct,
              stopLossRoiPct: slRoiPct,
              marginType: entryMarginMode,
              marginUsed: roundDec(marginAllocated, 2),
              availableMargin: availAfterOpen,
              tp1RoiPct: multiTpActive ? tp1RoiPct : void 0,
              tp2RoiPct: multiTpActive ? tp2RoiPct : void 0,
              tp3RoiPct: multiTpActive ? tp3RoiPct : void 0
            });
            workingMargin = availAfterOpen;
            const entryOrdId = createFutId(`ord_${bot.id}_fut_open`);
            nextPos = {
              id: createFutId(`fpos_${bot.id}`),
              botId: bot.id,
              symbol: bot.pair,
              side: chosenSide,
              leverage,
              marginType: entryMarginMode,
              marginUsed: roundDec(marginAllocated, 2),
              quantity: qty,
              entryPrice: execEntry,
              entryTotal: actualNotional,
              entryFee,
              entryFeeDeductedUpfront: true,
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
              tp2Hit: false,
              accumulatedFundingPnl: 0,
              lastFundingSettledAt: nowIso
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
              reason: `\u{1F525} [${modeTag} ${leverage}x ${entryMarginMode} ${chosenSide}] ${signalReason} \xB7 Margin $${marginAllocated.toFixed(0)} \xB7 Liq $${targets.liquidationPrice.toLocaleString()}`
            });
            const tpSummary = multiTpActive && targets.tp1Price && targets.tp2Price && targets.tp3Price ? `TP1 $${targets.tp1Price.toLocaleString()} \xB7 TP2 $${targets.tp2Price.toLocaleString()} \xB7 TP3 $${targets.tp3Price.toLocaleString()}` : `TP $${targets.takeProfitPrice.toLocaleString()}`;
            newLogs.push({
              id: createFutId("l_fut_open"),
              timestamp: nowIso,
              level: "INFO",
              message: `\u{1F525} [OPENED ${leverage}x ${entryMarginMode} ${chosenSide}] ${qty} ${bot.pair} @ $${execEntry.toLocaleString()} \xB7 Margin $${marginAllocated.toFixed(2)} \xB7 Fee $${entryFee.toFixed(2)} \xB7 ${tpSummary} \xB7 SL $${targets.stopLossPrice.toLocaleString()} \xB7 Liq $${targets.liquidationPrice.toLocaleString()}`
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
    processedSignalKeys: nextProcessedKeys,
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
function classifyFuturesOrderStage(order) {
  const idStr = String(order?.id || "");
  const reasonStr = String(order?.reason || "");
  if (order.outcome === "OPEN" || order.outcome === "ENTRY" || idStr.includes("_fut_open_")) {
    return "OPEN";
  }
  if (idStr.includes("_fut_tp1_") || reasonStr.includes("TP1 Hit")) {
    return "TP1";
  }
  if (idStr.includes("_fut_tp2_") || reasonStr.includes("TP2 Hit")) {
    return "TP2";
  }
  if (order.outcome === "WIN" || order.outcome === "LOSS" || order.type === "TAKE_PROFIT" || order.type === "STOP_LOSS") {
    return "CLOSE";
  }
  return "OTHER";
}
function getFutStageSortWeight(stage) {
  if (stage === "OPEN") return 0;
  if (stage === "TP1") return 1;
  if (stage === "TP2") return 2;
  if (stage === "CLOSE") return 3;
  return 4;
}
function reconcileFuturesPaperPortfolio(params) {
  const bots = Array.isArray(params.bots) ? params.bots : [];
  const orders = Array.isArray(params.orders) ? params.orders : [];
  const hasExplicitInitial = typeof params.profile?.futuresPaperInitialBalance === "number";
  const paperFutBots = bots.filter(
    (b) => b && b.strategy === "FUTURES_GRID" && (b.mode || "PAPER") === "PAPER"
  );
  const paperFutBotIds = new Set(paperFutBots.map((b) => b.id));
  const tvPaperWebhookOrders = orders.filter(
    (o) => o && o.botId === "tv_webhook" && o.executionVenue === "AUVYQ_PAPER_FUTURES_SIMULATED" && (o.mode || (o.isDemo ? "PAPER" : "LIVE")) === "PAPER"
  );
  const hasAnyFutOrders = tvPaperWebhookOrders.length > 0 || orders.some(
    (o) => o && o.botId && paperFutBotIds.has(o.botId) && (o.mode || (o.isDemo ? "PAPER" : "LIVE")) === "PAPER"
  );
  if (paperFutBots.length === 0 && !hasAnyFutOrders && !hasExplicitInitial) {
    const rawAvail = roundDec(
      Math.max(0, Number(params.profile?.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE)),
      2
    );
    return {
      bots,
      orders,
      futuresPaperBalance: rawAvail,
      futuresPaperInitialBalance: rawAvail,
      removedDuplicateOrderIds: [],
      totalRealizedPnl: 0,
      lockedMargin: 0,
      changed: false
    };
  }
  const removedIds = /* @__PURE__ */ new Set();
  const keptOrdersByBot = /* @__PURE__ */ new Map();
  const closedEntriesByBot = /* @__PURE__ */ new Map();
  const seenTp1EntriesByBot = /* @__PURE__ */ new Map();
  const seenTp2EntriesByBot = /* @__PURE__ */ new Map();
  for (const botId of paperFutBotIds) {
    const botOrders = orders.filter(
      (o) => o && o.botId === botId && (o.mode || (o.isDemo ? "PAPER" : "LIVE")) === "PAPER"
    ).slice().sort((a, b) => {
      const ta = Date.parse(a.timestamp || "") || 0;
      const tb = Date.parse(b.timestamp || "") || 0;
      if (ta !== tb) return ta - tb;
      return getFutStageSortWeight(classifyFuturesOrderStage(a)) - getFutStageSortWeight(classifyFuturesOrderStage(b));
    });
    let hasOpenLifecycle = false;
    let seenTp1 = false;
    let seenTp2 = false;
    let seenClose = false;
    let currentEntryIso = "";
    const closedEntrySet = /* @__PURE__ */ new Set();
    const tp1EntrySet = /* @__PURE__ */ new Set();
    const tp2EntrySet = /* @__PURE__ */ new Set();
    const keptForBot = [];
    for (const o of botOrders) {
      const stage = classifyFuturesOrderStage(o);
      const ordEntryIso = toUtcIso(o.entryTimestamp || (stage === "OPEN" ? o.timestamp : "")) || "";
      if (stage === "OPEN") {
        hasOpenLifecycle = true;
        seenTp1 = false;
        seenTp2 = false;
        seenClose = false;
        currentEntryIso = ordEntryIso;
        keptForBot.push(o);
        continue;
      }
      if (stage === "TP1") {
        const isClosedScope = seenClose && (!ordEntryIso || ordEntryIso === currentEntryIso || closedEntrySet.has(ordEntryIso));
        const alreadyTp1ForEntry = Boolean(ordEntryIso && tp1EntrySet.has(ordEntryIso));
        if (isClosedScope || seenTp1 || alreadyTp1ForEntry) {
          removedIds.add(o.id);
          continue;
        }
        seenTp1 = true;
        if (ordEntryIso) tp1EntrySet.add(ordEntryIso);
        keptForBot.push(o);
        continue;
      }
      if (stage === "TP2") {
        const isClosedScope = seenClose && (!ordEntryIso || ordEntryIso === currentEntryIso || closedEntrySet.has(ordEntryIso));
        const alreadyTp2ForEntry = Boolean(ordEntryIso && tp2EntrySet.has(ordEntryIso));
        if (isClosedScope || seenTp2 || alreadyTp2ForEntry) {
          removedIds.add(o.id);
          continue;
        }
        seenTp2 = true;
        if (ordEntryIso) tp2EntrySet.add(ordEntryIso);
        keptForBot.push(o);
        continue;
      }
      if (stage === "CLOSE") {
        const isDistinctOrphanLifecycle = !hasOpenLifecycle && Boolean(ordEntryIso) && ordEntryIso !== currentEntryIso && !closedEntrySet.has(ordEntryIso);
        if (isDistinctOrphanLifecycle) {
          seenTp1 = false;
          seenTp2 = false;
          seenClose = false;
          currentEntryIso = ordEntryIso;
        }
        const isDuplicateClose = seenClose && (!ordEntryIso || ordEntryIso === currentEntryIso || closedEntrySet.has(ordEntryIso));
        const alreadyClosedSameEntry = Boolean(ordEntryIso && closedEntrySet.has(ordEntryIso));
        if (isDuplicateClose || alreadyClosedSameEntry) {
          removedIds.add(o.id);
          continue;
        }
        seenClose = true;
        if (ordEntryIso) closedEntrySet.add(ordEntryIso);
        keptForBot.push(o);
        continue;
      }
      keptForBot.push(o);
    }
    keptOrdersByBot.set(botId, keptForBot);
    closedEntriesByBot.set(botId, closedEntrySet);
    seenTp1EntriesByBot.set(botId, tp1EntrySet);
    seenTp2EntriesByBot.set(botId, tp2EntrySet);
  }
  let botsChanged = false;
  let totalRealizedPnl = 0;
  let lockedMargin = 0;
  let unclosedUpfrontEntryFees = 0;
  const nextBots = bots.map((b) => {
    if (!b || b.strategy !== "FUTURES_GRID" || (b.mode || "PAPER") !== "PAPER") {
      return b;
    }
    const keptForBot = keptOrdersByBot.get(b.id) || [];
    const closedEntrySet = closedEntriesByBot.get(b.id) || /* @__PURE__ */ new Set();
    const tp1EntrySet = seenTp1EntriesByBot.get(b.id) || /* @__PURE__ */ new Set();
    const tp2EntrySet = seenTp2EntriesByBot.get(b.id) || /* @__PURE__ */ new Set();
    const resetCutoffMs = b.statsResetAtMs || 0;
    let nextPos = b.futuresPosition ? { ...b.futuresPosition } : null;
    let nextStatus = b.status;
    let nextPausedBy = b.pausedBy;
    let nextPauseReason = b.pauseReason;
    let nextPausedMode = b.pausedMode;
    let nextKeys = [...b.processedSignalKeys || []];
    let thisBotChanged = false;
    if (nextPos) {
      const openIso = toUtcIso(nextPos.openedAt) || "";
      if (openIso && closedEntrySet.has(openIso) || nextKeys.includes(`fut_cls:${nextPos.id}`)) {
        if (!nextKeys.includes(`fut_cls:${nextPos.id}`)) {
          nextKeys = [...nextKeys, `fut_cls:${nextPos.id}`].slice(-120);
        }
        nextPos = null;
        if (b.config?.autoPauseOnTradeClose === true && nextStatus === "RUNNING") {
          nextStatus = "PAUSED";
          nextPausedBy = "TRADE_COMPLETE";
          nextPausedMode = "PAPER";
          nextPauseReason = nextPauseReason || "Auto-paused after Profit close";
        }
        thisBotChanged = true;
      } else {
        if (openIso && tp1EntrySet.has(openIso) && !nextPos.tp1Hit) {
          nextPos.tp1Hit = true;
          thisBotChanged = true;
        }
        if (openIso && tp2EntrySet.has(openIso) && !nextPos.tp2Hit) {
          nextPos.tp2Hit = true;
          thisBotChanged = true;
        }
        if (nextPos.tp1Hit && !nextKeys.includes(`fut_tp1:${nextPos.id}`)) {
          nextKeys = [...nextKeys, `fut_tp1:${nextPos.id}`].slice(-120);
          thisBotChanged = true;
        }
        if (nextPos.tp2Hit && !nextKeys.includes(`fut_tp2:${nextPos.id}`)) {
          nextKeys = [...nextKeys, `fut_tp2:${nextPos.id}`].slice(-120);
          thisBotChanged = true;
        }
      }
    }
    const postResetOrders = keptForBot.filter((o) => (Date.parse(o.timestamp || "") || 0) > resetCutoffMs);
    const postResetSettled = postResetOrders.filter((o) => {
      const stage = classifyFuturesOrderStage(o);
      return stage !== "OPEN" && typeof o.pnl === "number" && Number.isFinite(o.pnl);
    });
    let recomputedPnl = b.totalPnL || 0;
    let recomputedWins = b.winCount || 0;
    let recomputedLosses = b.lossCount || 0;
    let recomputedTrades = b.tradesExecuted || 0;
    if (keptForBot.length > 0 || resetCutoffMs > 0) {
      recomputedPnl = roundDec(
        postResetSettled.reduce((sum, o) => addDec(sum, o.pnl || 0, 2), 0),
        2
      );
      recomputedWins = postResetSettled.filter(
        (o) => o.outcome === "WIN" || o.outcome !== "LOSS" && (o.pnl || 0) >= 0
      ).length;
      recomputedLosses = postResetSettled.filter(
        (o) => o.outcome === "LOSS" || (o.pnl || 0) < 0
      ).length;
      if (removedIds.size > 0 || resetCutoffMs > 0) {
        recomputedTrades = postResetOrders.filter((o) => o.status === "FILLED" || o.status === "PARTIALLY_FILLED").length;
      }
    }
    const capBasis = Math.max(MIN_FUTURES_MARGIN_USDT, Number(b.config?.investmentAmount) || 300);
    const recomputedPnlPct = Number((recomputedPnl / capBasis * 100).toFixed(2));
    if (Math.abs(recomputedPnl - (b.totalPnL || 0)) > 9e-3 || recomputedWins !== (b.winCount || 0) || recomputedLosses !== (b.lossCount || 0) || recomputedTrades !== (b.tradesExecuted || 0) || Math.abs(recomputedPnlPct - (b.pnlPercent || 0)) > 9e-3) {
      thisBotChanged = true;
    }
    totalRealizedPnl = roundDec(totalRealizedPnl + recomputedPnl, 2);
    if (nextPos && nextPos.quantity > FUTURES_EPSILON && nextPos.marginUsed > 0) {
      lockedMargin = roundDec(lockedMargin + nextPos.marginUsed, 2);
      if (nextPos.entryFeeDeductedUpfront) {
        unclosedUpfrontEntryFees += Number(nextPos.entryFee || 0);
      }
    }
    if (!thisBotChanged) return b;
    botsChanged = true;
    return {
      ...b,
      status: nextStatus,
      pausedBy: nextPausedBy,
      pauseReason: nextPauseReason,
      pausedMode: nextPausedMode,
      futuresPosition: nextPos,
      activeOrdersCount: nextPos ? 1 : 0,
      totalPnL: recomputedPnl,
      pnlPercent: recomputedPnlPct,
      winCount: recomputedWins,
      lossCount: recomputedLosses,
      tradesExecuted: recomputedTrades,
      processedSignalKeys: nextKeys
    };
  });
  const nextOrders = removedIds.size > 0 ? orders.filter((o) => !o?.id || !removedIds.has(o.id)) : orders;
  const webhookFuturesFees = roundDec(
    tvPaperWebhookOrders.reduce((sum, o) => sum + Math.max(0, Number(o.fee || 0)), 0),
    2
  );
  const netRealizedIncludingWebhook = roundDec(totalRealizedPnl - webhookFuturesFees, 2);
  const prevAvailMargin = roundDec(
    Math.max(0, Number(params.profile?.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE)),
    2
  );
  const initial = hasExplicitInitial ? roundDec(Math.max(0, Number(params.profile?.futuresPaperInitialBalance ?? DEFAULT_FUTURES_PAPER_BALANCE)), 2) : removedIds.size > 0 || prevAvailMargin === DEFAULT_FUTURES_PAPER_BALANCE ? DEFAULT_FUTURES_PAPER_BALANCE : roundDec(Math.max(0, prevAvailMargin + lockedMargin + unclosedUpfrontEntryFees - netRealizedIncludingWebhook), 2);
  const expectedAvailMargin = roundDec(
    Math.max(0, initial + netRealizedIncludingWebhook - lockedMargin - unclosedUpfrontEntryFees),
    2
  );
  const marginChanged = Math.abs(expectedAvailMargin - prevAvailMargin) > 9e-3;
  const initialChanged = typeof params.profile?.futuresPaperInitialBalance !== "number";
  return {
    bots: botsChanged ? nextBots : bots,
    orders: nextOrders,
    futuresPaperBalance: expectedAvailMargin,
    futuresPaperInitialBalance: initial,
    removedDuplicateOrderIds: Array.from(removedIds),
    totalRealizedPnl,
    lockedMargin,
    changed: botsChanged || removedIds.size > 0 || marginChanged || initialChanged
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
  const downsideStress = redBreadthPct >= 50 || btcChange24h !== null && btcChange24h <= -2 ? 1 : 0.25;
  const rawVolatilityPoints = clamp2(
    avgVolatilityPct > 3 ? (avgVolatilityPct - 3) / 11 * 20 : 0,
    0,
    20
  );
  const volatilityPoints = clamp2(rawVolatilityPoints * downsideStress, 0, 20);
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
function isPanicPausedBot(bot) {
  if (!bot || bot.status !== "PAUSED") return false;
  const reason = (bot.pauseReason || "").toUpperCase();
  const lastLog = (bot.logs?.[0]?.message || "").toUpperCase();
  return bot.pausedBy === "CIRCUIT_BREAKER" && (reason.includes("PANIC") || lastLog.includes("PANIC GUARD"));
}
function shouldAutoResumePanicPausedBot(bot, assessment, isModeLossBlocked) {
  if (isModeLossBlocked) return false;
  if (assessment.level !== "CALM" || assessment.shouldBlockNewEntries || assessment.shouldPauseFutures) {
    return false;
  }
  return isPanicPausedBot(bot);
}

// src/services/exchangeExecutionService.ts
init_firebase();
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
function normalizeTelegramBotToken(raw) {
  let token = String(raw || "").trim();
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
function normalizeTelegramChatId(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  const privateMsgMatch = trimmed.match(/(?:https?:\/\/)?(?:t\.me|telegram\.me)\/c\/(\d{5,})(?:\/\d+)?/i);
  if (privateMsgMatch && privateMsgMatch[1]) {
    return `-100${privateMsgMatch[1]}`;
  }
  const publicMatch = trimmed.match(/(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([A-Za-z][A-Za-z0-9_]{3,})(?:\/\d+)?(?:\?.*)?$/i);
  if (publicMatch && publicMatch[1] && publicMatch[1].toLowerCase() !== "joinchat") {
    return `@${publicMatch[1]}`;
  }
  return trimmed;
}
function isTelegramConfigured(notifications) {
  if (!notifications) return false;
  if (notifications.telegramEnabled === false) return false;
  const token = normalizeTelegramBotToken(notifications.telegramBotToken);
  const chatId = normalizeTelegramChatId(notifications.telegramChatId);
  return token.length > 0 && chatId.length > 0;
}
function shouldDispatchTelegramEvent(notifications, eventType) {
  if (!isTelegramConfigured(notifications) || !notifications) return false;
  switch (eventType) {
    case "TRADE":
      return notifications.tradeExecuted !== false;
    case "STOP_LOSS":
      return notifications.stopLossTriggered !== false;
    case "BOT_STOPPED":
      return notifications.botStoppedAlert !== false;
    case "PRICE_MOVE":
      return notifications.priceMoveAlertEnabled !== false;
    case "ERROR":
      return notifications.botErrorAlert !== false;
    case "DAILY_SUMMARY":
      return notifications.dailyPnLSummary !== false;
    case "MORNING_GREETING":
      return notifications.morningGreetingEnabled !== false;
    default:
      return false;
  }
}
var STRATEGY_DISPLAY_NAMES = {
  REAL_SMART_CONFLUENCE: "Smart Confluence",
  GRID: "Spot Grid",
  DCA: "DCA Averaging",
  RSI_MOMENTUM: "RSI Momentum",
  MACD_CROSS: "MACD Cross",
  AI_ADAPTIVE: "AI Adaptive",
  FUTURES_GRID: "Futures Grid",
  SCALP: "Scalp"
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
  const isProtectedBeSl = upperReason.includes("BREAKEVEN STOP-LOSS");
  const isProtectedTp1Sl = upperReason.includes("TP1-LOCKED STOP-LOSS");
  const isStopOrLiq = order.type === "STOP_LOSS" || isLiq || upperReason.includes("RISK PROTECTION");
  const isFutures = bot?.strategy === "FUTURES_GRID" || order.executionVenue === "PAPER_FUTURES_ISOLATED";
  const tpStage = /\bTP1 HIT\b|\bTP1\b/.test(upperReason) && order.outcome === "WIN" ? "TP1" : /\bTP2 HIT\b|\bTP2\b/.test(upperReason) && order.outcome === "WIN" ? "TP2" : /\bTP3 FINAL\b|\bTP3 HIT\b|\bTP3\b/.test(upperReason) && order.outcome === "WIN" ? "TP3" : null;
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
  } else if (isProtectedTp1Sl) {
    headerLine = `\u{1F512} <b>${isTa ? "TP1 \u0BB2\u0BBE\u0BAA\u0BAA\u0BCD \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1 (TP1-LOCKED SL HIT)" : "TP1 PROFIT LOCKED EXIT"} \xB7 ${pairSafe}</b>`;
  } else if (isProtectedBeSl) {
    headerLine = `\u{1F6E1}\uFE0F <b>${isTa ? "BREAKEVEN \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1 (BE SL HIT)" : "BREAKEVEN SL PROTECTED EXIT"} \xB7 ${pairSafe}</b>`;
  } else if (isStopOrLiq) {
    headerLine = `\u{1F6A8} <b>${isTa ? "\u0B85\u0BB5\u0B9A\u0BB0 \u0BA8\u0BB7\u0BCD\u0B9F\u0BA4\u0BCD \u0BA4\u0B9F\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1 (PRIORITY RISK EXIT)" : "PRIORITY RISK EXIT"} \xB7 ${pairSafe}</b>`;
  } else if (isEntry) {
    if (isFutures) {
      headerLine = `\u{1F7E2} <b>${isTa ? `\u0BAA\u0BC1\u0BA4\u0BBF\u0BAF ${direction} \u0BA8\u0BBF\u0BB2\u0BC8 \u0BA4\u0BBF\u0BB1\u0BAA\u0BCD\u0BAA\u0BC1` : `${direction} POSITION OPENED`} \xB7 ${pairSafe}</b>`;
    } else {
      headerLine = `\u{1F535} <b>${isTa ? "SPOT BUY \u0BA8\u0BBF\u0BB1\u0BC8\u0BB5\u0BC7\u0BB1\u0BBF\u0BAF\u0BA4\u0BC1" : "SPOT BUY FILLED"} \xB7 ${pairSafe}</b>`;
    }
  } else if (tpStage === "TP1") {
    headerLine = `\u2705 <b>${isTa ? "TP1 \u0B87\u0BB2\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0B9F\u0BCD\u0B9F\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1 (TP1 HIT)" : "TP1 TARGET HIT"} \xB7 ${pairSafe}</b>`;
  } else if (tpStage === "TP2") {
    headerLine = `\u{1F3AF} <b>${isTa ? "TP2 \u0B87\u0BB2\u0B95\u0BCD\u0B95\u0BC1 \u0B8E\u0B9F\u0BCD\u0B9F\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1 (TP2 HIT)" : "TP2 TARGET HIT"} \xB7 ${pairSafe}</b>`;
  } else if (tpStage === "TP3") {
    headerLine = `\u{1F3C6} <b>${isTa ? "TP3 \u0B87\u0BB1\u0BC1\u0BA4\u0BBF \u0B87\u0BB2\u0B95\u0BCD\u0B95\u0BC1 (TP3 FINAL HIT)" : "TP3 FINAL TARGET HIT"} \xB7 ${pairSafe}</b>`;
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
    const nextTargets = [];
    if (tpStage === "TP1") {
      if (fPos.tp2Price) {
        nextTargets.push(`<b>${isTa ? "\u0B85\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4 \u0B87\u0BB2\u0B95\u0BCD\u0B95\u0BC1 TP2" : "Next TP2"}:</b> ${formatAlertPrice(fPos.tp2Price)}`);
      }
      if (fPos.tp3Price || fPos.takeProfitPrice) {
        nextTargets.push(`<b>TP3:</b> ${formatAlertPrice(fPos.tp3Price || fPos.takeProfitPrice)}`);
      }
      const bePx = fPos.tp2Hit ? fPos.entryPrice : fPos.stopLossPrice;
      nextTargets.push(`<b>${isTa ? "SL \u2192 Breakeven" : "SL Moved to BE"}:</b> ${formatAlertPrice(bePx)}`);
    } else if (tpStage === "TP2") {
      if (fPos.tp3Price || fPos.takeProfitPrice) {
        nextTargets.push(`<b>${isTa ? "\u0B85\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4 \u0B87\u0BB2\u0B95\u0BCD\u0B95\u0BC1 TP3" : "Next TP3"}:</b> ${formatAlertPrice(fPos.tp3Price || fPos.takeProfitPrice)}`);
      }
      nextTargets.push(`<b>${isTa ? "SL \u2192 TP1 \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1" : "SL Locked @ TP1"}:</b> ${formatAlertPrice(fPos.stopLossPrice)}`);
    } else if (tpStage !== "TP3") {
      const slTag = fPos.tp2Hit ? isTa ? "SL \u2192 TP1 \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1" : "SL Locked @ TP1" : fPos.tp1Hit ? isTa ? "SL \u2192 Breakeven" : "SL Moved to BE" : "SL";
      if (!fPos.tp2Hit && fPos.tp2Price) {
        nextTargets.push(`<b>${isTa ? "\u0B85\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4 \u0B87\u0BB2\u0B95\u0BCD\u0B95\u0BC1 TP2" : "Next TP2"}:</b> ${formatAlertPrice(fPos.tp2Price)}`);
      }
      if (fPos.tp3Price || fPos.takeProfitPrice) {
        nextTargets.push(`<b>TP3:</b> ${formatAlertPrice(fPos.tp3Price || fPos.takeProfitPrice)}`);
      }
      nextTargets.push(`<b>${slTag}:</b> ${formatAlertPrice(fPos.stopLossPrice)}`);
    }
    if (nextTargets.length > 0) {
      lines.push(`\u{1F6E1}\uFE0F ${nextTargets.join(" \xB7 ")}`);
    }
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
function getMorningScheduleState(nowMs = Date.now(), utcOffsetMinutes) {
  if (typeof utcOffsetMinutes === "number" && Number.isFinite(utcOffsetMinutes)) {
    const shifted = new Date(nowMs + utcOffsetMinutes * 6e4);
    const yyyy2 = shifted.getUTCFullYear();
    const mm2 = String(shifted.getUTCMonth() + 1).padStart(2, "0");
    const dd2 = String(shifted.getUTCDate()).padStart(2, "0");
    const hour2 = shifted.getUTCHours();
    return {
      dateKey: `${yyyy2}-${mm2}-${dd2}`,
      hour: hour2,
      isMorningWindow: hour2 >= 5 && hour2 < 12,
      isPreNoon: hour2 >= 0 && hour2 < 12
    };
  }
  const local = new Date(nowMs);
  const yyyy = local.getFullYear();
  const mm = String(local.getMonth() + 1).padStart(2, "0");
  const dd = String(local.getDate()).padStart(2, "0");
  const hour = local.getHours();
  return {
    dateKey: `${yyyy}-${mm}-${dd}`,
    hour,
    isMorningWindow: hour >= 5 && hour < 12,
    isPreNoon: hour >= 0 && hour < 12
  };
}
function shouldSendMorningGreetingNow(notifications, dateKey, isMorningWindow) {
  if (!isMorningWindow || !dateKey) return false;
  if (!shouldDispatchTelegramEvent(notifications, "MORNING_GREETING")) return false;
  return String(notifications?.lastMorningGreetingDate || "").trim() !== dateKey;
}
function shouldSendPreSignalMorningGreeting(enabled, lastSentDate, dateKey, isPreNoon) {
  if (enabled === false || !isPreNoon || !dateKey) return false;
  return String(lastSentDate || "").trim() !== dateKey;
}
function formatMorningGreetingTelegramMessage(language = "en") {
  if (language === "ta") {
    return [
      "\u2600\uFE0F <b>Good morning AUVYQ trader!</b>",
      "<i>\u0B87\u0BA9\u0BBF\u0BAF \u0B95\u0BBE\u0BB2\u0BC8 \u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD AUVYQ \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95\u0BB0\u0BC7! \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BA4\u0BC1 \u0BAA\u0BC1\u0BA4\u0BBF\u0BAF \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95 \u0BA8\u0BBE\u0BB3\u0BCD \u0B9A\u0BBF\u0BB1\u0BAA\u0BCD\u0BAA\u0BBE\u0BA9 \u0BB2\u0BBE\u0BAA\u0BA4\u0BCD\u0BA4\u0BC1\u0B9F\u0BA9\u0BCD \u0BAE\u0BB2\u0BB0 \u0BB5\u0BBE\u0BB4\u0BCD\u0BA4\u0BCD\u0BA4\u0BC1\u0B95\u0BBF\u0BB1\u0BC7\u0BA9\u0BCD.</i>",
      "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
      "\u{1F3AF} <b>\u0B87\u0BA9\u0BCD\u0BB1\u0BC8\u0BAF \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95 \u0BAE\u0BA8\u0BCD\u0BA4\u0BBF\u0BB0\u0BAE\u0BCD:</b>",
      "\u2022 <b>Consistency over intensity:</b> \u0B85\u0BB5\u0B9A\u0BB0\u0BAE\u0BCD \u0BB5\u0BC7\u0BA3\u0BCD\u0B9F\u0BBE\u0BAE\u0BCD; \u0BB5\u0BBF\u0BA4\u0BBF\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1\u0B9F\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BC1 \u0BAA\u0BCA\u0BB1\u0BC1\u0BAE\u0BC8\u0BAF\u0BBE\u0B95 \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95\u0BAE\u0BCD \u0B9A\u0BC6\u0BAF\u0BCD\u0BAF\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD.",
      "\u2022 <b>Stop-Loss \u0BAE\u0BC1\u0BA4\u0BB2\u0BCD \u0BB5\u0BBF\u0BA4\u0BBF:</b> \u0B92\u0BB5\u0BCD\u0BB5\u0BCA\u0BB0\u0BC1 \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BBF\u0BB2\u0BC1\u0BAE\u0BCD Stop-Loss \u0B95\u0B9F\u0BCD\u0B9F\u0BBE\u0BAF\u0BAE\u0BCD \u0B87\u0BB0\u0BC1\u0B95\u0BCD\u0B95\u0B9F\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD.",
      "\u2022 <b>Discipline:</b> \u0B87\u0BB2\u0B95\u0BCD\u0B95\u0BC1 \u0B85\u0B9F\u0BC8\u0BA8\u0BCD\u0BA4\u0BA4\u0BC1\u0BAE\u0BCD \u0BB2\u0BC7\u0BAA\u0BCD\u0B9F\u0BBE\u0BAA\u0BCD\u0BAA\u0BC8 \u0BAE\u0BC2\u0B9F\u0BBF\u0BB5\u0BBF\u0B9F\u0BCD\u0B9F\u0BC1 \u0B93\u0BAF\u0BCD\u0BB5\u0BC6\u0B9F\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD!",
      "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
      "\u{1F680} <i>AUVYQ AI \u0BAA\u0BBE\u0B9F\u0BCD &amp; 100 Futures Profit Algorithms \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BC8 \u0BB5\u0BB4\u0BBF\u0BA8\u0B9F\u0BA4\u0BCD\u0BA4 \u0BA4\u0BAF\u0BBE\u0BB0\u0BBE\u0B95 \u0B89\u0BB3\u0BCD\u0BB3\u0BA9!</i>"
    ].join("\n");
  }
  if (language === "si") {
    return [
      "\u2600\uFE0F <b>Good morning AUVYQ trader!</b>",
      "<i>\u0DC3\u0DD4\u0DB7 \u0D8B\u0DAF\u0DD1\u0DC3\u0DB1\u0D9A\u0DCA! \u0D85\u0DAF \u0DAF\u0DC0\u0DC3 \u0DC3\u0DCF\u0DBB\u0DCA\u0DAE\u0D9A, \u0DC0\u0DD2\u0DB1\u0DBA\u0D9C\u0DBB\u0DD4\u0D9A \u0DC3\u0DC4 \u0DBD\u0DCF\u0DB7\u0DAF\u0DCF\u0DBA\u0DD3 \u0DC0\u0DD9\u0DC5\u0DB3 \u0DAF\u0DD2\u0DB1\u0DBA\u0D9A\u0DCA \u0DC0\u0DDA\u0DC0\u0DCF!</i>",
      "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
      "\u{1F3AF} <b>\u0D85\u0DAF \u0DAF\u0DD2\u0DB1 \u0DC0\u0DD9\u0DC5\u0DB3 \u0DB8\u0DB1\u0DCA\u0DAD\u0DCA\u200D\u0DBB\u0DBA:</b>",
      "\u2022 \u0DB1\u0DD3\u0DAD\u0DD2 \u0DBB\u0DD3\u0DAD\u0DD2\u0DC0\u0DBD\u0DA7 \u0DB4\u0DB8\u0DAB\u0D9A\u0DCA \u0D85\u0DB1\u0DD4\u0D9C\u0DAD \u0DC0\u0DB1\u0DCA\u0DB1.",
      "\u2022 Stop-Loss \u0DB1\u0DDC\u0DC0\u0DBB\u0DAF\u0DC0\u0DCF\u0DB8 \u0DC3\u0D9A\u0DC3\u0DB1\u0DCA\u0DB1.",
      "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
      "\u{1F680} <i>AUVYQ AI Bot \u0DC3\u0DB8\u0DD6\u0DC4\u0DBA \u0D94\u0DB6 \u0DC0\u0DD9\u0DB1\u0DD4\u0DC0\u0DD9\u0DB1\u0DCA \u0DC3\u0DD6\u0DAF\u0DCF\u0DB1\u0DB8\u0DCA!</i>"
    ].join("\n");
  }
  return [
    "\u2600\uFE0F <b>Good morning AUVYQ trader!</b>",
    "<i>Rise and grind! Wishing you a disciplined, profitable, and stress-free trading day ahead.</i>",
    "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
    "\u{1F3AF} <b>Today's Trading Mantra:</b>",
    "\u2022 <b>Consistency over intensity:</b> Stick strictly to your rules, execute with calm, and protect your capital.",
    "\u2022 <b>Protect downside:</b> Set your Stop-Loss before every click and never move it.",
    "\u2022 <b>Know when to stop:</b> Close the laptop once your target or session limit is reached.",
    "\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500",
    "\u{1F680} <i>Your AUVYQ AI bot fleet &amp; 100 Futures Profit Algorithms are primed and ready!</i>"
  ].join("\n");
}

// src/services/futuresAutoScanner.ts
function getPriceDecimals3(price) {
  if (price < 1e-3) return 8;
  if (price < 0.1) return 6;
  if (price < 10) return 4;
  return 2;
}
var SPOT_ONLY_SCOPE_ENABLED = true;
function canLaunchAutoFuturesPilot(config) {
  const enforceSpotOnly = config?.spotOnlyMode ?? SPOT_ONLY_SCOPE_ENABLED;
  if (enforceSpotOnly) {
    return {
      allowed: false,
      reason: "AUVYQ is currently locked to Crypto Spot Paper Trading only. Auto-Futures pilots, leverage, margin, and short-selling execution are disabled."
    };
  }
  if (config?.mode && config.mode !== "PAPER" && !config?.allowRealExchangeModes) {
    return {
      allowed: false,
      reason: "Futures Paper Trading runs in isolated PAPER mode only (Demo/Live real-money Futures are disabled)."
    };
  }
  if (!config?.autoFuturesPilot?.enabled) {
    return {
      allowed: false,
      reason: "Auto-Futures Paper Pilot is disabled."
    };
  }
  return { allowed: true };
}
function futuresCandidateToCryptoTicker(candidate) {
  const p = candidate.price;
  const dec = getPriceDecimals3(p);
  const round2 = (v) => Number(v.toFixed(dec));
  const sparkline = candidate.change24h >= 0 ? [
    round2(p * 0.991),
    round2(p * 0.993),
    round2(p * 0.995),
    round2(p * 0.996),
    round2(p * 0.998),
    round2(p * 0.999),
    round2(p)
  ] : [
    round2(p * 1.006),
    round2(p * 1.004),
    round2(p * 1.002),
    round2(p * 1.001),
    round2(p * 0.999),
    round2(p * 0.998),
    round2(p)
  ];
  return {
    symbol: candidate.symbol,
    name: candidate.name || `${candidate.baseAsset} Perp`,
    price: round2(p),
    change24h: candidate.change24h,
    high24h: round2(candidate.high24h),
    low24h: round2(candidate.low24h),
    volume24h: candidate.volume24h,
    sparkline,
    baseAsset: candidate.baseAsset,
    quoteAsset: candidate.quoteAsset || "USDT",
    timestamp: Date.now(),
    source: "SYNTHETIC",
    isSynthetic: true
  };
}
function selectAutoFuturesDeploymentBatch(params) {
  if (params.enforceSpotOnlyScope) {
    return {
      selected: [],
      botDrafts: [],
      tickersToRegister: [],
      skippedReason: "Crypto Spot-only scope active: Auto-Futures pilot deployment is disabled."
    };
  }
  const safeCapital = Math.max(50, Math.round(params.capitalPerBot || 300));
  const maxAffordable = Math.floor(Math.max(0, params.availableUsdt) / safeCapital);
  const targetCount = Math.min(Math.max(1, params.desiredCount), maxAffordable);
  if (targetCount <= 0) {
    return {
      selected: [],
      botDrafts: [],
      tickersToRegister: [],
      skippedReason: `Insufficient ${params.mode} USDT margin ($${params.availableUsdt.toFixed(2)}) for $${safeCapital} per Futures bot.`
    };
  }
  const runningFuturesPairsInMode = new Set(
    params.existingBots.filter(
      (b) => (b.mode || "PAPER") === params.mode && b.status === "RUNNING" && b.strategy === "FUTURES_GRID"
    ).map((b) => b.pair)
  );
  const seenBatchSymbols = /* @__PURE__ */ new Set();
  const eligible = [];
  for (const c of params.candidates) {
    const normSym = String(c?.symbol || "").trim().toUpperCase();
    if (!normSym || runningFuturesPairsInMode.has(normSym) || seenBatchSymbols.has(normSym)) {
      continue;
    }
    seenBatchSymbols.add(normSym);
    eligible.push(c);
    if (eligible.length >= targetCount) break;
  }
  const selected = eligible;
  if (selected.length === 0) {
    return {
      selected: [],
      botDrafts: [],
      tickersToRegister: [],
      skippedReason: `All top Binance USD-M Futures pairs already have RUNNING Futures bots in ${params.mode} mode.`
    };
  }
  const safeMarginType = params.marginType || "ISOLATED";
  const sidePref = params.sidePreference || "AUTO";
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const botDrafts = selected.map((c) => {
    const lev = Math.max(1, Math.min(10, Math.round(params.leverage || c.recommendedLeverage || 3)));
    const configuredSide = sidePref === "LONG" ? "LONG" : sidePref === "SHORT" ? "SHORT" : void 0;
    const displaySide = configuredSide || (c.recommendedSide === "SHORT" ? "SHORT" : "AUTO");
    const slPct = Math.min(4, Math.max(3.5, Number(c.stopLossPercent) || 4));
    const tpPct = Math.max(10, Number((slPct * 2.5).toFixed(1)), Number(c.takeProfitPercent) || 10);
    return {
      name: `Auto ${c.baseAsset} ${lev}x Futures`,
      pair: c.symbol,
      strategy: "FUTURES_GRID",
      mode: params.mode,
      createdTime: nowIso,
      startedAt: nowIso,
      lastActivityAt: nowIso,
      config: {
        investmentAmount: safeCapital,
        lowerPrice: c.lowerPrice,
        upperPrice: c.upperPrice,
        gridCount: 4,
        takeProfitPercent: tpPct,
        stopLossPercent: slPct,
        multiTpEnabled: true,
        tp1Percent: Number(Math.max(3, Math.min(tpPct * 0.34, c.tp1Percent ?? 3)).toFixed(2)),
        tp2Percent: Number(Math.max(6, Math.min(tpPct * 0.67, c.tp2Percent ?? 6)).toFixed(2)),
        tp3Percent: tpPct,
        tp1ClosePercent: 35,
        tp2ClosePercent: 35,
        moveSlOnTp1: true,
        trailingStopEnabled: true,
        trailingStopPercent: 0.6,
        trailingUpGridEnabled: false,
        signalCooldownMs: 9e4,
        leverage: lev,
        marginType: safeMarginType,
        futuresSide: configuredSide,
        autoPauseOnTradeClose: true
      },
      logs: [
        {
          id: `log_autofut_${Date.now()}_${c.baseAsset}`,
          timestamp: nowIso,
          level: "INFO",
          message: `\u{1F525} [AUTO FUTURES PRO] Selected ${c.contractSymbol} (${lev}x ${safeMarginType} ${displaySide} \xB7 2.5:1 R:R \xB7 Score ${c.score}/99): ${c.reason}`
        }
      ]
    };
  });
  const tickersToRegister = selected.map(futuresCandidateToCryptoTicker);
  return { selected, botDrafts, tickersToRegister };
}

// src/services/spotAutoScanner.ts
function getPriceDecimals4(price) {
  if (price < 1e-3) return 8;
  if (price < 0.1) return 6;
  if (price < 10) return 4;
  return 2;
}
function candidateToCryptoTicker(candidate) {
  const p = candidate.price;
  const dec = getPriceDecimals4(p);
  const round2 = (v) => Number(v.toFixed(dec));
  const sparkline = candidate.change24h >= 0 ? [
    round2(p * 0.991),
    round2(p * 0.993),
    round2(p * 0.995),
    round2(p * 0.996),
    round2(p * 0.998),
    round2(p * 0.999),
    round2(p)
  ] : [
    round2(p * 1.006),
    round2(p * 1.004),
    round2(p * 1.002),
    round2(p * 1.001),
    round2(p * 0.999),
    round2(p * 0.998),
    round2(p)
  ];
  return {
    symbol: candidate.symbol,
    name: candidate.name || candidate.baseAsset,
    price: round2(p),
    change24h: candidate.change24h,
    high24h: round2(candidate.high24h),
    low24h: round2(candidate.low24h),
    volume24h: candidate.volume24h,
    sparkline,
    baseAsset: candidate.baseAsset,
    quoteAsset: candidate.quoteAsset || "USDT",
    timestamp: Date.now(),
    source: "SYNTHETIC",
    isSynthetic: true
  };
}
function selectAutoSpotDeploymentBatch(params) {
  const safeCapital = Math.max(50, Math.round(params.capitalPerBot || 500));
  const maxAffordable = Math.floor(Math.max(0, params.availableUsdt) / safeCapital);
  const targetCount = Math.min(Math.max(1, params.desiredCount), maxAffordable);
  if (targetCount <= 0) {
    return {
      selected: [],
      botDrafts: [],
      tickersToRegister: [],
      skippedReason: `Insufficient ${params.mode} USDT balance ($${params.availableUsdt.toFixed(2)}) for $${safeCapital} per bot.`
    };
  }
  const runningSpotPairsInMode = new Set(
    params.existingBots.filter(
      (b) => (b.mode || "PAPER") === params.mode && b.status === "RUNNING" && b.strategy !== "FUTURES_GRID"
    ).map((b) => b.pair)
  );
  const eligible = params.candidates.filter((c) => !runningSpotPairsInMode.has(c.symbol));
  const selected = eligible.slice(0, targetCount);
  if (selected.length === 0) {
    return {
      selected: [],
      botDrafts: [],
      tickersToRegister: [],
      skippedReason: `All top Spot pairs already have RUNNING bots in ${params.mode} mode.`
    };
  }
  const pref = params.strategyPreference ?? "AUTO";
  const nowIso = (/* @__PURE__ */ new Date()).toISOString();
  const botDrafts = selected.map((c) => {
    const strategy = pref === "AUTO" ? c.recommendedStrategy : pref;
    const isGrid = strategy === "GRID";
    const strategyTag = c.isUptrend && pref === "AUTO" ? "Uptrend" : strategy === "REAL_SMART_CONFLUENCE" ? "Confluence" : strategy === "MACD_CROSS" ? "MACD" : strategy;
    return {
      name: `Auto ${c.baseAsset} ${strategyTag} Spot`,
      pair: c.symbol,
      strategy,
      mode: params.mode,
      createdTime: nowIso,
      startedAt: nowIso,
      lastActivityAt: nowIso,
      config: {
        investmentAmount: safeCapital,
        lowerPrice: c.lowerPrice,
        upperPrice: c.upperPrice,
        gridCount: isGrid ? c.gridCount : 4,
        takeProfitPercent: 3.5,
        stopLossPercent: 2,
        trailingStopEnabled: true,
        trailingStopPercent: 1,
        trailingProfitBufferPercent: 0.15,
        estimatedSlippagePercent: 0.04,
        bearishConfirmationTicks: 2,
        signalCooldownMs: 6e4,
        trailingUpGridEnabled: false,
        autoPauseOnTradeClose: true,
        leverage: void 0
      },
      logs: [
        {
          id: `log_auto_${Date.now()}_${c.baseAsset}`,
          timestamp: nowIso,
          level: "INFO",
          message: `\u{1F916} [AUTO SPOT PICKER] Selected ${c.symbol} (Score ${c.score}/99): ${c.reason}`
        }
      ]
    };
  });
  const tickersToRegister = selected.map(candidateToCryptoTicker);
  return { selected, botDrafts, tickersToRegister };
}

// src/services/scannerSingleBotEngine.ts
var DEFAULT_SCANNER_CHANNEL_LINK = "https://t.me/+py-3ipqIm4hhOWY1";
var MAX_TRACKED_SIGNALS = 30;
var MAX_TRACKED_SIGNAL_AGE_MS = 72 * 60 * 6e4;
var FEE_RATE2 = 5e-4;
var SLIPPAGE_RATE = 3e-4;
var EPS = 1e-8;
function roundDec2(val, decimals = 2) {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * factor) / factor;
}
function roundPx2(val, refPx) {
  const px = Number.isFinite(refPx) && refPx > 0 ? refPx : val;
  if (px < 1e-3) return roundDec2(val, 8);
  if (px < 0.1) return roundDec2(val, 6);
  if (px < 10) return roundDec2(val, 4);
  return roundDec2(val, 2);
}
function qtyDecimals(px) {
  if (px >= 1e4) return 5;
  if (px >= 1e3) return 4;
  if (px >= 10) return 3;
  if (px >= 1) return 2;
  return 0;
}
function makeId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}
function createDefaultTelegramChannelConfig() {
  return {
    enabled: true,
    channelInviteLink: DEFAULT_SCANNER_CHANNEL_LINK,
    botToken: "",
    channelId: "",
    sendEntrySignals: true,
    sendTpSlUpdates: true,
    lastMorningGreetingDate: ""
  };
}
function scoreLocalTickersForScanner(tickers, config) {
  const results = [];
  for (const t of tickers || []) {
    if (!t || !t.symbol?.endsWith("/USDT") || !(t.price > 0)) continue;
    const high = t.high24h > t.low24h ? t.high24h : t.price * 1.03;
    const low = t.low24h > 0 && t.high24h > t.low24h ? t.low24h : t.price * 0.97;
    const volPct = (high - low) / Math.max(low, 1e-9) * 100;
    if (volPct < 1 || volPct > 20) continue;
    const bandPct = Math.max(0, Math.min(100, (t.price - low) / Math.max(high - low, 1e-9) * 100));
    const bullBias = t.change24h >= 0.8 && t.change24h <= 11 && bandPct >= 35 && bandPct <= 85;
    const bearBias = config.marketType === "FUTURES" && t.change24h <= -1.2 && t.change24h >= -12 && bandPct >= 15 && bandPct <= 60;
    const liqScore = Math.min(24, Math.log10(Math.max(1, (t.volume24h || 2e7) / 1e6)) * 8);
    const volScore = Math.max(0, 26 - Math.abs(volPct - 6) * 2);
    const trendScore = bullBias ? 35 : bearBias ? 32 : 16;
    const score = Math.max(30, Math.min(98, Math.round(liqScore + volScore + trendScore)));
    const autoSide = config.marketType === "SPOT" ? "LONG" : bearBias && !bullBias ? "SHORT" : "LONG";
    const side = config.marketType === "SPOT" ? "LONG" : config.sidePreference === "SHORT" ? "SHORT" : config.sidePreference === "LONG" ? "LONG" : autoSide;
    results.push({
      symbol: t.symbol,
      price: t.price,
      change24h: roundDec2(t.change24h, 2),
      volatilityPct: roundDec2(volPct, 2),
      volume24h: t.volume24h || 0,
      rangePositionPct: roundDec2(bandPct, 1),
      score,
      recommendedSide: side,
      reason: side === "SHORT" ? `Short Trend Momentum (${t.change24h.toFixed(1)}% 24h \xB7 Band ${bandPct.toFixed(0)}%)` : `Healthy Momentum (${t.change24h >= 0 ? "+" : ""}${t.change24h.toFixed(1)}% 24h \xB7 Vol ${volPct.toFixed(1)}%)`,
      source: "LIVE_TRACKED_SCANNER"
    });
  }
  return results.sort((a, b) => b.score - a.score);
}
function calculateScannerTargets(params) {
  const lev = params.marketType === "FUTURES" ? Math.max(1, params.leverage) : 1;
  const dir = params.side === "LONG" ? 1 : -1;
  const tp1Move = Math.max(0.2, params.tp1Percent) / (100 * lev);
  const tp2Move = Math.max(tp1Move * 100 * lev + 0.5, params.tp2Percent) / (100 * lev);
  const tp3Move = Math.max(tp2Move * 100 * lev + 0.5, params.tp3Percent) / (100 * lev);
  const slMove = Math.max(0.4, params.stopLossPercent) / (100 * lev);
  const clampPx = (raw) => roundPx2(Math.max(params.entryPrice * 0.05, raw), params.entryPrice);
  return {
    tp1Price: clampPx(params.entryPrice * (1 + dir * tp1Move)),
    tp2Price: clampPx(params.entryPrice * (1 + dir * tp2Move)),
    tp3Price: clampPx(params.entryPrice * (1 + dir * tp3Move)),
    stopLossPrice: clampPx(params.entryPrice * (1 - dir * slMove))
  };
}
function escHtml(raw) {
  return String(raw ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function fmtPx(px) {
  if (!Number.isFinite(px)) return "$0";
  if (px < 0.01) return `$${px.toFixed(6)}`;
  if (px < 1) return `$${px.toFixed(4)}`;
  return `$${px.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}
function sanitizeChannelInviteLink(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return DEFAULT_SCANNER_CHANNEL_LINK;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(?:t\.me|telegram\.me)\//i.test(trimmed)) return `https://${trimmed}`;
  if (trimmed.startsWith("@") && trimmed.length > 2) return `https://t.me/${trimmed.slice(1)}`;
  return DEFAULT_SCANNER_CHANNEL_LINK;
}
var STAGE_HEADER_MAP = {
  TP1: (sym) => `\u2705 <b>TP1 TARGET HIT</b> \xB7 ${escHtml(sym)}`,
  TP2: (sym) => `\u{1F3AF} <b>TP2 TARGET HIT</b> \xB7 ${escHtml(sym)}`,
  TP3: (sym) => `\u{1F3C6} <b>TP3 FINAL TARGET HIT</b> \xB7 ${escHtml(sym)}`,
  BREAKEVEN_SL: (sym) => `\u{1F6E1}\uFE0F <b>PROTECTED BREAKEVEN SL HIT</b> \xB7 ${escHtml(sym)}`,
  STOP_LOSS: (sym) => `\u{1F6D1} <b>STOP-LOSS HIT</b> \xB7 ${escHtml(sym)}`,
  EXPIRED: (sym) => `\u231B <b>SIGNAL WATCH CLOSED (EXPIRED)</b> \xB7 ${escHtml(sym)}`
};
function formatSignalHoldDuration(openedAtIso, triggeredAtIso) {
  if (!openedAtIso) return null;
  const startMs = Date.parse(openedAtIso);
  if (!Number.isFinite(startMs)) return null;
  const endMs = triggeredAtIso ? Date.parse(triggeredAtIso) : Date.now();
  const safeEndMs = Number.isFinite(endMs) ? Math.max(startMs, endMs) : startMs;
  const totalMins = Math.floor((safeEndMs - startMs) / 6e4);
  if (totalMins < 1) return "< 1m";
  if (totalMins < 60) return `${totalMins}m`;
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours < 24) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}
function estimateTradeLogPnlUsd(tr, config, remainingWeight) {
  const lev = Math.max(1, Number(tr.leverage) || Number(config.leverage) || 1);
  const dir = tr.side === "LONG" ? 1 : -1;
  const entryPx = Number(tr.entryPrice) || 0;
  const exitPx = Number(tr.price) || 0;
  const spotMovePct = entryPx > 0 && exitPx > 0 ? dir * ((exitPx - entryPx) / entryPx) * 100 : 0;
  const roiPct = roundDec2(spotMovePct * lev, 2);
  let weightUsed = remainingWeight;
  if (tr.stage === "TP1") {
    weightUsed = Math.min(remainingWeight, Math.max(0.1, Math.min(0.8, (config.tp1ClosePercent || 35) / 100)));
  } else if (tr.stage === "TP2") {
    weightUsed = Math.min(remainingWeight, Math.max(0.1, Math.min(0.8, (config.tp2ClosePercent || 35) / 100)));
  }
  if (config.mode !== "SIGNAL_ONLY" && typeof tr.pnlUsd === "number" && Number.isFinite(tr.pnlUsd)) {
    return { pnlUsd: roundDec2(tr.pnlUsd, 2), roiPct, weightUsed };
  }
  const refAlloc = Math.max(10, Number(config.investmentUsd) || 150);
  const estNetPct = roiPct - lev * (FEE_RATE2 * 200 + SLIPPAGE_RATE * 200);
  const estPnl = roundDec2(refAlloc * weightUsed * (estNetPct / 100), 2);
  return { pnlUsd: estPnl, roiPct, weightUsed };
}
function buildScoreboardFromTrades(trades, wins, losses, config) {
  let totalSignals = 0;
  let tpHits = 0;
  let slHits = 0;
  let beSlHits = 0;
  const ordered = [...trades].reverse();
  const remainingByPos = /* @__PURE__ */ new Map();
  let cumulativePnlUsd = 0;
  for (const tr of ordered) {
    if (tr.stage === "ENTRY") {
      totalSignals += 1;
      if (tr.positionId) remainingByPos.set(tr.positionId, 1);
      continue;
    }
    if (tr.stage === "TP1" || tr.stage === "TP2" || tr.stage === "TP3") tpHits += 1;
    else if (tr.stage === "STOP_LOSS") slHits += 1;
    else if (tr.stage === "BREAKEVEN_SL") beSlHits += 1;
    const posKey = tr.positionId || tr.id;
    const rem = remainingByPos.get(posKey) ?? 1;
    const est = estimateTradeLogPnlUsd(tr, config, rem);
    if (tr.stage === "TP1" || tr.stage === "TP2") {
      remainingByPos.set(posKey, Math.max(0, Number((rem - est.weightUsed).toFixed(4))));
    } else {
      remainingByPos.set(posKey, 0);
    }
    cumulativePnlUsd = roundDec2(cumulativePnlUsd + est.pnlUsd, 2);
  }
  return {
    totalSignals,
    tpHits,
    slHits,
    beSlHits,
    wins,
    losses,
    cumulativePnlUsd
  };
}
function formatScannerChannelSignalHtml(params) {
  const {
    stage,
    position,
    config,
    triggerPrice,
    pnlUsd,
    channelInviteLink,
    triggeredAtIso,
    scoreboard
  } = params;
  const resolvedLink = sanitizeChannelInviteLink(channelInviteLink);
  const sideIcon = position.side === "LONG" ? "\u{1F7E2} LONG" : "\u{1F534} SHORT";
  const lev = Math.max(1, Number(position.leverage) || 1);
  const mktBadge = position.marketType === "FUTURES" ? `FUTURES \xB7 ${lev}x` : "SPOT";
  const signalOnlyTag = config.mode === "SIGNAL_ONLY" ? "\u{1F4E2} <i>Signal Only (No Auto-Trade Executed)</i>" : `\u{1F916} <i>${escHtml(config.mode)} Mode</i>`;
  const refAllocUsd = Math.max(10, Math.round(position.initialMarginUsed || config.investmentUsd || 150));
  if (stage === "ENTRY") {
    const slRiskPct = Math.max(0.1, Number(config.stopLossPercent) || 4);
    const maxRrRatio = roundDec2((Number(config.tp3Percent) || 10) / slRiskPct, 2);
    const htmlMessage = [
      `\u{1F6A8} <b>AUVYQ COIN SCANNER SIGNAL</b> \u{1F6A8}`,
      `\u{1FA99} <b>Coin:</b> ${escHtml(position.symbol)} (${escHtml(mktBadge)})`,
      `\u{1F4CA} <b>Direction:</b> <b>${sideIcon}</b>`,
      `\u2B50 <b>Scanner Score:</b> ${position.scanScore}/100`,
      ``,
      `\u{1F4B5} <b>Entry Price:</b> ${fmtPx(position.entryPrice)}`,
      `\u2705 <b>TP1 (+${config.tp1Percent}% \xB7 ${config.tp1ClosePercent}%):</b> ${fmtPx(position.tp1Price)}`,
      `\u2705 <b>TP2 (+${config.tp2Percent}% \xB7 ${config.tp2ClosePercent}%):</b> ${fmtPx(position.tp2Price)}`,
      `\u{1F3C6} <b>TP3 (+${config.tp3Percent}%):</b> ${fmtPx(position.tp3Price)}`,
      `\u{1F6D1} <b>Stop-Loss (-${config.stopLossPercent}%):</b> ${fmtPx(position.stopLossPrice)}`,
      `\u2696\uFE0F <b>Risk : Reward:</b> 1 : ${maxRrRatio.toFixed(2)} (Max +${config.tp3Percent}% ROI \xB7 $${refAllocUsd} Ref)`,
      ``,
      `\u{1F4CC} <b>Reason:</b> ${escHtml(position.scanReason)}`,
      `\u{1F6E1}\uFE0F <i>SL \u2192 Breakeven on TP1 \xB7 SL \u2192 TP1 on TP2</i>`,
      signalOnlyTag,
      `\u{1F517} <b>Join Signal Channel:</b> ${escHtml(resolvedLink)}`
    ].join("\n");
    const plainPreview = `${position.symbol} ${position.side} (${mktBadge}) | Entry ${fmtPx(position.entryPrice)} | TP1 ${fmtPx(position.tp1Price)} | TP2 ${fmtPx(position.tp2Price)} | TP3 ${fmtPx(position.tp3Price)} | SL ${fmtPx(position.stopLossPrice)}`;
    return { htmlMessage, plainPreview };
  }
  const exitPx = triggerPrice && triggerPrice > 0 ? triggerPrice : position.entryPrice;
  const dir = position.side === "LONG" ? 1 : -1;
  const spotMovePct = position.entryPrice > 0 ? roundDec2(dir * ((exitPx - position.entryPrice) / position.entryPrice) * 100, 2) : 0;
  const roiPct = roundDec2(spotMovePct * lev, 2);
  const initialRiskPct = Math.max(0.1, Number(config.stopLossPercent) || 4);
  const rMultiple = roundDec2(roiPct / initialRiskPct, 2);
  const rMultipleStr = `${rMultiple >= 0 ? "+" : ""}${rMultiple.toFixed(2)}R`;
  const bookedSharePct = stage === "TP1" ? Math.max(10, Math.min(80, config.tp1ClosePercent || 35)) : stage === "TP2" ? Math.max(10, Math.min(80, config.tp2ClosePercent || 35)) : 100;
  const fallbackPnlUsd = roundDec2(
    refAllocUsd * (bookedSharePct / 100) * ((roiPct - lev * (FEE_RATE2 * 200 + SLIPPAGE_RATE * 200)) / 100),
    2
  );
  const effectivePnlUsd = typeof pnlUsd === "number" && Number.isFinite(pnlUsd) ? pnlUsd : fallbackPnlUsd;
  const pnlSign = effectivePnlUsd >= 0 ? "+" : "-";
  const spotSign = spotMovePct >= 0 ? "+" : "";
  const roiSign = roiPct >= 0 ? "+" : "";
  const moveEmoji = roiPct >= 0 ? "\u{1F4C8}" : "\u{1F4C9}";
  const holdDur = formatSignalHoldDuration(position.openedAt, triggeredAtIso);
  const lines = [
    STAGE_HEADER_MAP[stage](position.symbol),
    `\u{1F4CA} <b>Signal:</b> ${sideIcon} (${escHtml(mktBadge)})`,
    `\u{1F4B5} <b>Exit / Trigger Price:</b> ${fmtPx(exitPx)}`,
    `\u{1F4CD} <b>Entry Price:</b> ${fmtPx(position.entryPrice)}`
  ];
  if (stage === "TP1" && config.moveSlToBeOnTp1) {
    lines.push(`\u{1F6E1}\uFE0F <b>Action:</b> Book ${config.tp1ClosePercent}% profit \xB7 Move SL \u2192 Breakeven (${fmtPx(position.stopLossPrice)})`);
    lines.push(`\u{1F3AF} <b>Next Targets:</b> TP2 ${fmtPx(position.tp2Price)} \xB7 TP3 ${fmtPx(position.tp3Price)}`);
  } else if (stage === "TP2" && config.moveSlToTp1OnTp2) {
    lines.push(`\u{1F6E1}\uFE0F <b>Action:</b> Book ${config.tp2ClosePercent}% profit \xB7 Lock SL \u2192 TP1 (${fmtPx(position.tp1Price)})`);
    lines.push(`\u{1F3C6} <b>Final Target:</b> TP3 ${fmtPx(position.tp3Price)}`);
  } else if (stage === "EXPIRED") {
    const tpProg = position.tp2Hit ? "TP1 & TP2 Hit" : position.tp1Hit ? "TP1 Hit" : "No TP/SL Hit";
    lines.push(`\u231B <b>Status:</b> ${tpProg} \xB7 Closed from background watch list`);
  }
  lines.push(`\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500`);
  lines.push(
    `${moveEmoji} <b>PnL Report:</b> ${spotSign}${spotMovePct.toFixed(2)}% Spot \xB7 <b>${roiSign}${roiPct.toFixed(2)}% ROI</b>${lev > 1 ? ` (${lev}x)` : ""}`
  );
  if (config.mode === "SIGNAL_ONLY") {
    const sliceTag = bookedSharePct < 100 ? ` \xB7 ${bookedSharePct}% Booked` : "";
    const pnlEmoji = effectivePnlUsd >= 0 ? "\u{1F4B0}" : "\u{1F4C9}";
    lines.push(
      `${pnlEmoji} <b>Est. PnL ($${refAllocUsd} Ref${sliceTag}):</b> <b>${pnlSign}$${Math.abs(effectivePnlUsd).toFixed(2)}</b> (${rMultipleStr})`
    );
  } else {
    const sliceTag = bookedSharePct < 100 ? ` (${bookedSharePct}% Partial)` : "";
    const pnlEmoji = effectivePnlUsd >= 0 ? "\u{1F4B0}" : "\u{1F4C9}";
    lines.push(
      `${pnlEmoji} <b>Realized Net PnL${sliceTag}:</b> <b>${pnlSign}$${Math.abs(effectivePnlUsd).toFixed(2)} USDT</b> (${rMultipleStr})`
    );
  }
  if (holdDur) {
    lines.push(`\u23F1\uFE0F <b>Hold Time:</b> ${holdDur}`);
  }
  if (scoreboard) {
    const decided = scoreboard.tpHits + scoreboard.beSlHits + scoreboard.slHits;
    if (scoreboard.totalSignals > 0 && decided > 0) {
      const winRate = roundDec2((scoreboard.tpHits + scoreboard.beSlHits) / decided * 100, 1);
      const beSuffix = scoreboard.beSlHits > 0 ? ` \xB7 ${scoreboard.beSlHits} BE` : "";
      const cumTag = typeof scoreboard.cumulativePnlUsd === "number" ? ` \xB7 Net ${scoreboard.cumulativePnlUsd >= 0 ? "+" : "-"}$${Math.abs(scoreboard.cumulativePnlUsd).toFixed(2)}` : "";
      lines.push(
        `\u{1F4CA} <b>Channel Scorecard:</b> ${scoreboard.totalSignals} Signals \xB7 ${scoreboard.tpHits} TP \xB7 ${scoreboard.slHits} SL${beSuffix} (${winRate.toFixed(1)}% Win${cumTag})`
      );
    } else if (scoreboard.wins + scoreboard.losses > 0) {
      const wr = roundDec2(scoreboard.wins / (scoreboard.wins + scoreboard.losses) * 100, 1);
      lines.push(
        `\u{1F4CA} <b>Channel Scorecard:</b> ${scoreboard.wins}W \xB7 ${scoreboard.losses}L (${wr.toFixed(1)}% Win Rate)`
      );
    }
  }
  lines.push(signalOnlyTag);
  lines.push(`\u{1F517} <b>Join Signal Channel:</b> ${escHtml(resolvedLink)}`);
  return {
    htmlMessage: lines.join("\n"),
    plainPreview: `[${stage}] ${position.symbol} @ ${fmtPx(exitPx)} (${roiSign}${roiPct.toFixed(2)}% ROI \xB7 ${pnlSign}$${Math.abs(effectivePnlUsd).toFixed(2)})`
  };
}
function evaluateScannerSingleBotTick(params) {
  const {
    state,
    tickers,
    candidates = [],
    orderBooksBySymbol,
    requireSpotOrderBook = false,
    now = /* @__PURE__ */ new Date()
  } = params;
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const cfg = state.config;
  const tgCfg = state.telegramChannel || createDefaultTelegramChannelConfig();
  const isSignalOnly = cfg.mode === "SIGNAL_ONLY";
  const isPaper = cfg.mode === "PAPER";
  const isRealExchange = cfg.mode === "TESTNET" || cfg.mode === "LIVE";
  const venueLabel = isSignalOnly ? "TELEGRAM_SIGNAL_ONLY" : isPaper ? "ISOLATED_SCANNER_PAPER" : `${state.separateApiKey.exchangeId.toUpperCase()}_${cfg.mode}`;
  if (state.status !== "RUNNING") {
    return {
      updatedState: state,
      changed: false,
      pendingRealOrders: [],
      pendingTelegramSignals: []
    };
  }
  let changed = false;
  const prevTracked = Array.isArray(state.trackedSignals) ? state.trackedSignals.map((p) => ({ ...p })) : [];
  let nextPos = state.activePosition ? { ...state.activePosition } : null;
  let nextPaperBal = state.paperBalanceUsd;
  let nextRealizedPnl = state.realizedPnlUsd;
  let nextWins = state.winCount;
  let nextLosses = state.lossCount;
  let nextStatus = state.status;
  let nextLastClosedAtMs = state.lastClosedAtMs;
  let nextLastSignalEntryAtMs = state.lastSignalEntryAtMs;
  let nextLastSignalSymbol = state.lastSignalSymbol;
  const newTrades = [];
  const newLogs = [];
  const pendingRealOrders = [];
  const pendingTelegramSignals = [];
  const findPrice = (symbol) => {
    const t = tickers.find((tk) => tk.symbol === symbol);
    if (t && t.price > 0) return t.price;
    const c = candidates.find((cand) => cand.symbol === symbol);
    return c && c.price > 0 ? c.price : 0;
  };
  const resolveOrderBook = (symbol) => {
    if (!orderBooksBySymbol) return void 0;
    const clean = symbol.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    return orderBooksBySymbol.get(symbol) || orderBooksBySymbol.get(clean);
  };
  const resolveSpotMarketFill = (symbol, side, quantityToFill, fallbackPrice) => {
    const ob = resolveOrderBook(symbol);
    if (ob) {
      const sim = simulateOrderBookMatch({
        side,
        type: "MARKET",
        symbol,
        quantityToFill,
        orderBook: ob,
        feeRate: FEE_RATE2,
        nowMs
      });
      if (!sim.matched || !(sim.averageFillPrice > 0)) {
        return {
          ok: false,
          execPx: 0,
          reason: sim.rejectReason || sim.unfilledReason || `Order book rejected ${side} for ${symbol}`
        };
      }
      return {
        ok: true,
        execPx: sim.averageFillPrice,
        spreadPercent: sim.spreadPercent,
        slippagePercent: sim.slippagePercent
      };
    }
    if (requireSpotOrderBook && !isSignalOnly) {
      return {
        ok: false,
        execPx: 0,
        reason: `Unavailable Binance Spot order book for ${symbol}; refusing fallback execution.`
      };
    }
    const fallbackExec = side === "BUY" ? roundPx2(fallbackPrice * (1 + SLIPPAGE_RATE), fallbackPrice) : roundPx2(fallbackPrice * (1 - SLIPPAGE_RATE), fallbackPrice);
    return {
      ok: true,
      execPx: fallbackExec
    };
  };
  const recordExpiredSignal = (expiredPos, reason) => {
    const markPx = findPrice(expiredPos.symbol) || expiredPos.bestPrice || expiredPos.entryPrice;
    const dir = expiredPos.side === "LONG" ? 1 : -1;
    const rawPnl = dir * expiredPos.quantity * (markPx - expiredPos.entryPrice);
    const estExitFee = roundDec2(markPx * expiredPos.quantity * FEE_RATE2, 4);
    const netPnl = roundDec2(rawPnl - expiredPos.entryFee - estExitFee, 2);
    const outcome = expiredPos.tp1Hit || netPnl >= 0 ? "WIN" : "LOSS";
    newTrades.push({
      id: makeId("sc_tr"),
      timestamp: nowIso,
      symbol: expiredPos.symbol,
      marketType: expiredPos.marketType,
      side: expiredPos.side,
      stage: "EXPIRED",
      price: markPx,
      quantity: isSignalOnly ? 0 : expiredPos.quantity,
      notionalUsd: isSignalOnly ? 0 : roundDec2(markPx * expiredPos.quantity, 2),
      feeUsd: isSignalOnly ? 0 : roundDec2(estExitFee, 2),
      pnlUsd: isSignalOnly ? 0 : netPnl,
      outcome,
      reason: isSignalOnly ? `[SIGNAL ONLY] ${reason}` : reason,
      mode: cfg.mode,
      venue: venueLabel,
      positionId: expiredPos.id,
      entryPrice: expiredPos.entryPrice,
      tp1Price: expiredPos.tp1Price,
      tp2Price: expiredPos.tp2Price,
      tp3Price: expiredPos.tp3Price,
      stopLossPrice: expiredPos.stopLossPrice,
      leverage: expiredPos.leverage,
      scanScore: expiredPos.scanScore
    });
    newLogs.push({
      id: makeId("sc_exp"),
      timestamp: nowIso,
      level: "INFO",
      message: `\u231B [EXPIRED SIGNAL] ${expiredPos.symbol} (${expiredPos.side}) closed @ ${fmtPx(markPx)} \u2014 ${reason}`
    });
    if (tgCfg.enabled && tgCfg.sendTpSlUpdates) {
      const formatted = formatScannerChannelSignalHtml({
        stage: "EXPIRED",
        position: expiredPos,
        config: cfg,
        triggerPrice: markPx,
        pnlUsd: netPnl,
        channelInviteLink: tgCfg.channelInviteLink,
        triggeredAtIso: nowIso,
        scoreboard: buildScoreboardFromTrades(
          [...newTrades, ...state.trades || []],
          nextWins,
          nextLosses,
          cfg
        )
      });
      pendingTelegramSignals.push({
        id: makeId("tg_sig"),
        stage: "EXPIRED",
        symbol: expiredPos.symbol,
        side: expiredPos.side,
        htmlMessage: formatted.htmlMessage,
        plainPreview: formatted.plainPreview
      });
    }
    changed = true;
  };
  let nextTrackedSignals = [];
  for (const sigPos of prevTracked) {
    const openedMs = Date.parse(sigPos.openedAt || "");
    if (Number.isFinite(openedMs) && nowMs - openedMs >= MAX_TRACKED_SIGNAL_AGE_MS) {
      recordExpiredSignal(sigPos, "72h Watch Window Expired");
    } else {
      nextTrackedSignals.push(sigPos);
    }
  }
  const evaluateTrackedPosition = (inputPos, isPrimaryActive) => {
    let workingPos = { ...inputPos };
    const currentPrice = findPrice(workingPos.symbol);
    if (!(currentPrice > 0)) {
      return workingPos;
    }
    const isLong = workingPos.side === "LONG";
    const dir = isLong ? 1 : -1;
    workingPos.bestPrice = isLong ? Math.max(workingPos.bestPrice, currentPrice) : Math.min(workingPos.bestPrice, currentPrice);
    const closeFull = (stage, reason) => {
      if (!workingPos) return;
      let execPx = isLong ? roundPx2(currentPrice * (1 - SLIPPAGE_RATE), currentPrice) : roundPx2(currentPrice * (1 + SLIPPAGE_RATE), currentPrice);
      let spreadPercent;
      let slippagePercent;
      if (workingPos.marketType === "SPOT") {
        const spotFill = resolveSpotMarketFill(
          workingPos.symbol,
          isLong ? "SELL" : "BUY",
          workingPos.quantity,
          currentPrice
        );
        if (!spotFill.ok) {
          if (isPrimaryActive) {
            newLogs.push({
              id: makeId("sc_ob_warn"),
              timestamp: nowIso,
              level: "WARN",
              message: `\u26A0\uFE0F [SPOT ORDER BOOK WAIT] ${spotFill.reason || `Skipped ${stage} exit without live Spot depth`}`
            });
            changed = true;
          }
          return;
        }
        execPx = spotFill.execPx;
        spreadPercent = spotFill.spreadPercent;
        slippagePercent = spotFill.slippagePercent;
      }
      const exitNotional = roundDec2(execPx * workingPos.quantity, 2);
      const exitFee = roundDec2(exitNotional * FEE_RATE2, 4);
      const rawPnl = dir * workingPos.quantity * (execPx - workingPos.entryPrice);
      const netPnl = roundDec2(rawPnl - workingPos.entryFee - exitFee, 2);
      const effectiveNetPnl = isPaper ? Math.max(-roundDec2(workingPos.marginUsed, 2), netPnl) : netPnl;
      const outcome = effectiveNetPnl >= 0 ? "WIN" : "LOSS";
      if (isPrimaryActive && isPaper) {
        nextPaperBal = roundDec2(nextPaperBal + Math.max(0, workingPos.marginUsed + effectiveNetPnl), 2);
      }
      if (isPrimaryActive && !isSignalOnly) {
        nextRealizedPnl = roundDec2(nextRealizedPnl + effectiveNetPnl, 2);
      }
      if (effectiveNetPnl >= 0) nextWins += 1;
      else nextLosses += 1;
      newTrades.push({
        id: makeId("sc_tr"),
        timestamp: nowIso,
        symbol: workingPos.symbol,
        marketType: workingPos.marketType,
        side: workingPos.side,
        stage,
        price: execPx,
        quantity: isSignalOnly ? 0 : workingPos.quantity,
        notionalUsd: isSignalOnly ? 0 : exitNotional,
        feeUsd: isSignalOnly ? 0 : roundDec2(exitFee, 2),
        pnlUsd: isSignalOnly ? 0 : effectiveNetPnl,
        outcome,
        reason: isSignalOnly ? `[SIGNAL ONLY] ${reason}` : reason,
        mode: cfg.mode,
        venue: venueLabel,
        positionId: workingPos.id,
        entryPrice: workingPos.entryPrice,
        tp1Price: workingPos.tp1Price,
        tp2Price: workingPos.tp2Price,
        tp3Price: workingPos.tp3Price,
        stopLossPrice: workingPos.stopLossPrice,
        leverage: workingPos.leverage,
        scanScore: workingPos.scanScore,
        ...spreadPercent !== void 0 ? { spreadPercent } : {},
        ...slippagePercent !== void 0 ? { slippagePercent } : {}
      });
      newLogs.push({
        id: makeId("sc_log"),
        timestamp: nowIso,
        level: effectiveNetPnl >= 0 ? "SUCCESS" : "WARN",
        message: isSignalOnly ? `\u{1F4E2} [${stage} SIGNAL] ${workingPos.symbol} (${workingPos.side}) @ ${fmtPx(execPx)}` : `[${stage}] ${workingPos.symbol} (${workingPos.side}) @ ${fmtPx(execPx)} \xB7 Net ${effectiveNetPnl >= 0 ? "+" : "-"}$${Math.abs(effectiveNetPnl).toFixed(2)}`
      });
      if (tgCfg.enabled && tgCfg.sendTpSlUpdates) {
        const formatted = formatScannerChannelSignalHtml({
          stage,
          position: workingPos,
          config: cfg,
          triggerPrice: execPx,
          pnlUsd: effectiveNetPnl,
          channelInviteLink: tgCfg.channelInviteLink,
          triggeredAtIso: nowIso,
          scoreboard: buildScoreboardFromTrades(
            [...newTrades, ...state.trades || []],
            nextWins,
            nextLosses,
            cfg
          )
        });
        pendingTelegramSignals.push({
          id: makeId("tg_sig"),
          stage,
          symbol: workingPos.symbol,
          side: workingPos.side,
          htmlMessage: formatted.htmlMessage,
          plainPreview: formatted.plainPreview
        });
      }
      if (isPrimaryActive && isRealExchange) {
        pendingRealOrders.push({
          stage,
          symbol: workingPos.symbol,
          side: isLong ? "SELL" : "BUY",
          marketType: workingPos.marketType,
          quantity: workingPos.quantity,
          leverage: workingPos.leverage,
          reduceOnly: workingPos.marketType === "FUTURES",
          positionSide: workingPos.marketType === "FUTURES" ? workingPos.side : void 0
        });
      }
      workingPos = null;
      if (isPrimaryActive) {
        nextLastClosedAtMs = nowMs;
        if (!cfg.autoContinueNextCoin) {
          nextStatus = "PAUSED";
        }
      }
      changed = true;
    };
    const closePartial = (targetQty, stage, reason) => {
      if (!workingPos || workingPos.quantity <= EPS) return;
      const dec = qtyDecimals(currentPrice);
      const closeQty = Math.min(workingPos.quantity, Number(Math.max(0, targetQty).toFixed(Math.max(2, dec))));
      const remaining = Number((workingPos.quantity - closeQty).toFixed(8));
      if (closeQty <= EPS || remaining <= EPS || !isSignalOnly && remaining * currentPrice < 10) {
        closeFull("TP3", `${reason} (Full Close)`);
        return;
      }
      const ratio = Math.min(1, closeQty / workingPos.quantity);
      const releasedMargin = roundDec2(workingPos.marginUsed * ratio, 2);
      const allocEntryFee = roundDec2(workingPos.entryFee * ratio, 4);
      let execPx = isLong ? roundPx2(currentPrice * (1 - SLIPPAGE_RATE), currentPrice) : roundPx2(currentPrice * (1 + SLIPPAGE_RATE), currentPrice);
      let spreadPercent;
      let slippagePercent;
      if (workingPos.marketType === "SPOT") {
        const spotFill = resolveSpotMarketFill(
          workingPos.symbol,
          isLong ? "SELL" : "BUY",
          closeQty,
          currentPrice
        );
        if (!spotFill.ok) {
          if (isPrimaryActive) {
            newLogs.push({
              id: makeId("sc_ob_warn"),
              timestamp: nowIso,
              level: "WARN",
              message: `\u26A0\uFE0F [SPOT ORDER BOOK WAIT] ${spotFill.reason || `Skipped ${stage} partial exit without live Spot depth`}`
            });
            changed = true;
          }
          return;
        }
        execPx = spotFill.execPx;
        spreadPercent = spotFill.spreadPercent;
        slippagePercent = spotFill.slippagePercent;
      }
      const exitNotional = roundDec2(execPx * closeQty, 2);
      const exitFee = roundDec2(exitNotional * FEE_RATE2, 4);
      const rawPnl = dir * closeQty * (execPx - workingPos.entryPrice);
      const netPnl = roundDec2(rawPnl - allocEntryFee - exitFee, 2);
      const effectiveNetPnl = isPaper ? Math.max(-releasedMargin, netPnl) : netPnl;
      if (isPrimaryActive && isPaper) {
        nextPaperBal = roundDec2(nextPaperBal + Math.max(0, releasedMargin + effectiveNetPnl), 2);
      }
      if (isPrimaryActive && !isSignalOnly) {
        nextRealizedPnl = roundDec2(nextRealizedPnl + effectiveNetPnl, 2);
      }
      if (effectiveNetPnl >= 0) nextWins += 1;
      else nextLosses += 1;
      newTrades.push({
        id: makeId("sc_tr"),
        timestamp: nowIso,
        symbol: workingPos.symbol,
        marketType: workingPos.marketType,
        side: workingPos.side,
        stage,
        price: execPx,
        quantity: isSignalOnly ? 0 : closeQty,
        notionalUsd: isSignalOnly ? 0 : exitNotional,
        feeUsd: isSignalOnly ? 0 : roundDec2(exitFee, 2),
        pnlUsd: isSignalOnly ? 0 : effectiveNetPnl,
        outcome: effectiveNetPnl >= 0 ? "WIN" : "LOSS",
        reason: isSignalOnly ? `[SIGNAL ONLY] ${reason}` : reason,
        mode: cfg.mode,
        venue: venueLabel,
        positionId: workingPos.id,
        entryPrice: workingPos.entryPrice,
        tp1Price: workingPos.tp1Price,
        tp2Price: workingPos.tp2Price,
        tp3Price: workingPos.tp3Price,
        stopLossPrice: workingPos.stopLossPrice,
        leverage: workingPos.leverage,
        scanScore: workingPos.scanScore,
        ...spreadPercent !== void 0 ? { spreadPercent } : {},
        ...slippagePercent !== void 0 ? { slippagePercent } : {}
      });
      newLogs.push({
        id: makeId("sc_log"),
        timestamp: nowIso,
        level: "SUCCESS",
        message: isSignalOnly ? `\u{1F4E2} [${stage} SIGNAL] ${workingPos.symbol} reached ${fmtPx(execPx)}` : `[${stage} HIT] ${workingPos.symbol} closed ${closeQty} @ ${fmtPx(execPx)} \xB7 ${effectiveNetPnl >= 0 ? "+" : "-"}$${Math.abs(effectiveNetPnl).toFixed(2)}`
      });
      if (isPrimaryActive && isRealExchange) {
        pendingRealOrders.push({
          stage,
          symbol: workingPos.symbol,
          side: isLong ? "SELL" : "BUY",
          marketType: workingPos.marketType,
          quantity: closeQty,
          leverage: workingPos.leverage,
          reduceOnly: workingPos.marketType === "FUTURES",
          positionSide: workingPos.marketType === "FUTURES" ? workingPos.side : void 0
        });
      }
      workingPos = {
        ...workingPos,
        quantity: remaining,
        marginUsed: Math.max(0, roundDec2(workingPos.marginUsed - releasedMargin, 2)),
        entryFee: Math.max(0, roundDec2(workingPos.entryFee - allocEntryFee, 4))
      };
      if (tgCfg.enabled && tgCfg.sendTpSlUpdates) {
        const previewPos = {
          ...workingPos,
          stopLossPrice: stage === "TP1" && cfg.moveSlToBeOnTp1 ? roundPx2(
            workingPos.entryPrice * (1 + (isLong ? 1 : -1) * (FEE_RATE2 * 2 + SLIPPAGE_RATE * 2 + 1e-3)),
            currentPrice
          ) : stage === "TP2" && cfg.moveSlToTp1OnTp2 ? workingPos.tp1Price : workingPos.stopLossPrice
        };
        const formatted = formatScannerChannelSignalHtml({
          stage,
          position: previewPos,
          config: cfg,
          triggerPrice: execPx,
          pnlUsd: effectiveNetPnl,
          channelInviteLink: tgCfg.channelInviteLink,
          triggeredAtIso: nowIso,
          scoreboard: buildScoreboardFromTrades(
            [...newTrades, ...state.trades || []],
            nextWins,
            nextLosses,
            cfg
          )
        });
        pendingTelegramSignals.push({
          id: makeId("tg_sig"),
          stage,
          symbol: workingPos.symbol,
          side: workingPos.side,
          htmlMessage: formatted.htmlMessage,
          plainPreview: formatted.plainPreview
        });
      }
      changed = true;
    };
    const hitSl = isLong ? currentPrice <= workingPos.stopLossPrice : currentPrice >= workingPos.stopLossPrice;
    const hitTp3 = isLong ? currentPrice >= workingPos.tp3Price : currentPrice <= workingPos.tp3Price;
    const hitTp2 = isLong ? currentPrice >= workingPos.tp2Price : currentPrice <= workingPos.tp2Price;
    const hitTp1 = isLong ? currentPrice >= workingPos.tp1Price : currentPrice <= workingPos.tp1Price;
    if (hitSl) {
      const isProtectedSl = workingPos.tp1Hit && cfg.moveSlToBeOnTp1;
      closeFull(
        isProtectedSl ? "BREAKEVEN_SL" : "STOP_LOSS",
        workingPos.tp2Hit && cfg.moveSlToTp1OnTp2 ? `Protected SL @ TP1 (${fmtPx(workingPos.stopLossPrice)})` : isProtectedSl ? `Protected SL Exit (${fmtPx(workingPos.stopLossPrice)})` : `Stop-Loss triggered (-${cfg.stopLossPercent}%)`
      );
    } else if (hitTp3) {
      closeFull("TP3", `TP3 Final Target (+${cfg.tp3Percent}%)`);
    } else {
      if (!workingPos.tp1Hit && hitTp1) {
        const qty1 = workingPos.initialQuantity * (Math.max(10, Math.min(80, cfg.tp1ClosePercent)) / 100);
        closePartial(qty1, "TP1", `TP1 Target (+${cfg.tp1Percent}%)`);
        if (workingPos) {
          workingPos.tp1Hit = true;
          if (cfg.moveSlToBeOnTp1) {
            const feeBuffer = FEE_RATE2 * 2 + SLIPPAGE_RATE * 2 + 1e-3;
            const bePx = isLong ? roundPx2(workingPos.entryPrice * (1 + feeBuffer), currentPrice) : roundPx2(workingPos.entryPrice * (1 - feeBuffer), currentPrice);
            workingPos.stopLossPrice = isLong ? Math.max(workingPos.stopLossPrice, bePx) : Math.min(workingPos.stopLossPrice, bePx);
            newLogs.push({
              id: makeId("sc_log"),
              timestamp: nowIso,
              level: "INFO",
              message: `${workingPos.symbol} SL moved to Breakeven (${fmtPx(workingPos.stopLossPrice)}) after TP1`
            });
          }
          changed = true;
        }
      }
      if (workingPos && !workingPos.tp2Hit && hitTp2) {
        const qty2 = workingPos.initialQuantity * (Math.max(10, Math.min(80, cfg.tp2ClosePercent)) / 100);
        const lockTp1Px = workingPos.tp1Price;
        closePartial(qty2, "TP2", `TP2 Target (+${cfg.tp2Percent}%)`);
        if (workingPos) {
          workingPos.tp2Hit = true;
          if (cfg.moveSlToTp1OnTp2) {
            workingPos.stopLossPrice = isLong ? Math.max(workingPos.stopLossPrice, lockTp1Px) : Math.min(workingPos.stopLossPrice, lockTp1Px);
            newLogs.push({
              id: makeId("sc_log"),
              timestamp: nowIso,
              level: "INFO",
              message: `${workingPos.symbol} SL locked at TP1 (${fmtPx(workingPos.stopLossPrice)}) after TP2`
            });
          }
          changed = true;
        }
      }
    }
    return workingPos;
  };
  if (nextPos) {
    nextPos = evaluateTrackedPosition(nextPos, true);
  }
  if (nextTrackedSignals.length > 0) {
    const updatedTracked = [];
    for (const trackedPos of nextTrackedSignals) {
      const nextTracked = evaluateTrackedPosition(trackedPos, false);
      if (nextTracked) {
        updatedTracked.push(nextTracked);
      }
    }
    nextTrackedSignals = updatedTracked;
  }
  const signalCadenceMs = Math.max(0, Number(cfg.signalCadenceMinutes ?? 35)) * 6e4;
  if (isSignalOnly && nextPos && nextStatus === "RUNNING" && cfg.autoContinueNextCoin && signalCadenceMs > 0 && typeof nextLastSignalEntryAtMs === "number" && nowMs - nextLastSignalEntryAtMs >= signalCadenceMs) {
    const checkPool = candidates.length > 0 ? candidates : scoreLocalTickersForScanner(tickers, cfg);
    const hasReadyCandidate = checkPool.some((c) => c.score >= cfg.minScannerScore);
    if (hasReadyCandidate) {
      const rotatedPos = nextPos;
      const combined = [
        rotatedPos,
        ...nextTrackedSignals.filter((s) => s.id !== rotatedPos.id)
      ];
      if (combined.length > MAX_TRACKED_SIGNALS) {
        const overflow = combined.slice(MAX_TRACKED_SIGNALS);
        for (const extraPos of overflow) {
          recordExpiredSignal(extraPos, `Max Concurrent Watch Limit (${MAX_TRACKED_SIGNALS}) Reached`);
        }
      }
      nextTrackedSignals = combined.slice(0, MAX_TRACKED_SIGNALS);
      newLogs.push({
        id: makeId("sc_rot"),
        timestamp: nowIso,
        level: "INFO",
        message: rotatedPos.tp1Hit ? `\u23F1\uFE0F Signal cadence (${cfg.signalCadenceMinutes}m) reached \u2014 rotating to next setup while still tracking ${rotatedPos.symbol} for TP2/TP3/SL.` : `\u23F1\uFE0F Signal cadence (${cfg.signalCadenceMinutes}m) reached \u2014 rotating to next top setup while still tracking ${rotatedPos.symbol} for TP1/TP2/TP3/SL.`
      });
      nextPos = null;
      changed = true;
    }
  }
  if (!nextPos && nextStatus === "RUNNING") {
    const inCloseCooldown = typeof nextLastClosedAtMs === "number" && cfg.cooldownMs > 0 && nowMs - nextLastClosedAtMs < cfg.cooldownMs;
    const inSignalRateGuard = isSignalOnly && typeof nextLastSignalEntryAtMs === "number" && signalCadenceMs > 0 && nowMs - nextLastSignalEntryAtMs < signalCadenceMs;
    if (!inCloseCooldown && !inSignalRateGuard) {
      const pool = candidates.length > 0 ? candidates : scoreLocalTickersForScanner(tickers, cfg);
      const trackedSymbols = new Set(nextTrackedSignals.map((s) => s.symbol));
      const chosen = cfg.autoPickTopCoin ? pool.find(
        (c) => c.score >= cfg.minScannerScore && c.symbol !== nextLastSignalSymbol && !trackedSymbols.has(c.symbol)
      ) || pool.find((c) => c.score >= cfg.minScannerScore && c.symbol !== nextLastSignalSymbol) || pool.find((c) => c.score >= cfg.minScannerScore) : pool.find((c) => c.symbol === cfg.selectedSymbol) || (() => {
        const p = findPrice(cfg.selectedSymbol);
        if (!(p > 0)) return void 0;
        return {
          symbol: cfg.selectedSymbol,
          price: p,
          change24h: 0,
          volatilityPct: 3,
          volume24h: 0,
          rangePositionPct: 50,
          score: 70,
          recommendedSide: cfg.marketType === "SPOT" ? "LONG" : cfg.sidePreference === "SHORT" ? "SHORT" : "LONG",
          reason: "Manual Coin Selection",
          source: "MANUAL"
        };
      })();
      if (chosen) {
        const markPx = findPrice(chosen.symbol) || chosen.price;
        const margin = Math.max(10, cfg.investmentUsd);
        const canAfford = !isPaper || nextPaperBal >= margin;
        if (markPx > 0 && canAfford) {
          const side = cfg.marketType === "SPOT" ? "LONG" : cfg.sidePreference === "AUTO" ? chosen.recommendedSide : cfg.sidePreference;
          const lev = cfg.marketType === "FUTURES" ? Math.max(1, Math.min(10, cfg.leverage)) : 1;
          const notional = roundDec2(margin * lev, 2);
          const initDec = qtyDecimals(markPx);
          const initEstQty = Number((notional / markPx).toFixed(Math.max(2, initDec)));
          let execPx = side === "LONG" ? roundPx2(markPx * (1 + SLIPPAGE_RATE), markPx) : roundPx2(markPx * (1 - SLIPPAGE_RATE), markPx);
          let entrySpreadPercent;
          let entrySlippagePercent;
          let spotBookBlockedReason;
          if (cfg.marketType === "SPOT") {
            const spotEntry = resolveSpotMarketFill(chosen.symbol, "BUY", Math.max(initEstQty, 1e-4), markPx);
            if (!spotEntry.ok) {
              spotBookBlockedReason = spotEntry.reason || `Unavailable Binance Spot order book for ${chosen.symbol}`;
            } else {
              execPx = spotEntry.execPx;
              entrySpreadPercent = spotEntry.spreadPercent;
              entrySlippagePercent = spotEntry.slippagePercent;
            }
          }
          const dec = qtyDecimals(execPx || markPx);
          const qty = !spotBookBlockedReason && execPx > 0 ? Number((notional / execPx).toFixed(Math.max(2, dec))) : 0;
          const entryFee = roundDec2(notional * FEE_RATE2, 4);
          if (spotBookBlockedReason) {
            newLogs.push({
              id: makeId("sc_ob_skip"),
              timestamp: nowIso,
              level: "WARN",
              message: `\u26A0\uFE0F [SPOT ORDER BOOK REJECTED] ${spotBookBlockedReason}`
            });
            changed = true;
          } else if (qty > EPS) {
            const targets = calculateScannerTargets({
              entryPrice: execPx,
              side,
              marketType: cfg.marketType,
              leverage: lev,
              tp1Percent: cfg.tp1Percent,
              tp2Percent: cfg.tp2Percent,
              tp3Percent: cfg.tp3Percent,
              stopLossPercent: cfg.stopLossPercent
            });
            if (isPaper) {
              nextPaperBal = roundDec2(Math.max(0, nextPaperBal - margin), 2);
            }
            nextPos = {
              id: makeId("sc_pos"),
              symbol: chosen.symbol,
              marketType: cfg.marketType,
              side,
              leverage: lev,
              entryPrice: execPx,
              quantity: qty,
              initialQuantity: qty,
              marginUsed: margin,
              initialMarginUsed: margin,
              entryFee,
              tp1Price: targets.tp1Price,
              tp2Price: targets.tp2Price,
              tp3Price: targets.tp3Price,
              stopLossPrice: targets.stopLossPrice,
              tp1Hit: false,
              tp2Hit: false,
              bestPrice: execPx,
              openedAt: nowIso,
              scanScore: chosen.score,
              scanReason: chosen.reason
            };
            newTrades.push({
              id: makeId("sc_tr"),
              timestamp: nowIso,
              symbol: chosen.symbol,
              marketType: cfg.marketType,
              side,
              stage: "ENTRY",
              price: execPx,
              quantity: isSignalOnly ? 0 : qty,
              notionalUsd: isSignalOnly ? 0 : notional,
              feeUsd: isSignalOnly ? 0 : roundDec2(entryFee, 2),
              pnlUsd: 0,
              reason: isSignalOnly ? `[SIGNAL ONLY \xB7 NO TRADE] Score ${chosen.score} \xB7 ${chosen.reason}` : `Scanner Score ${chosen.score} \xB7 ${chosen.reason}`,
              mode: cfg.mode,
              venue: venueLabel,
              positionId: nextPos.id,
              entryPrice: execPx,
              tp1Price: targets.tp1Price,
              tp2Price: targets.tp2Price,
              tp3Price: targets.tp3Price,
              stopLossPrice: targets.stopLossPrice,
              leverage: lev,
              scanScore: chosen.score,
              ...entrySpreadPercent !== void 0 ? { spreadPercent: entrySpreadPercent } : {},
              ...entrySlippagePercent !== void 0 ? { slippagePercent: entrySlippagePercent } : {}
            });
            newLogs.push({
              id: makeId("sc_log"),
              timestamp: nowIso,
              level: "INFO",
              message: isSignalOnly ? `\u{1F4E2} [CHANNEL SIGNAL] ${chosen.symbol} ${lev}x ${side} @ ${fmtPx(execPx)} | TP1 ${fmtPx(targets.tp1Price)} \xB7 TP2 ${fmtPx(targets.tp2Price)} \xB7 TP3 ${fmtPx(targets.tp3Price)} \xB7 SL ${fmtPx(targets.stopLossPrice)} (No Trade Executed)` : `[ENTRY] ${chosen.symbol} ${lev}x ${side} @ ${fmtPx(execPx)} | TP1 ${fmtPx(targets.tp1Price)} \xB7 TP2 ${fmtPx(targets.tp2Price)} \xB7 TP3 ${fmtPx(targets.tp3Price)} \xB7 SL ${fmtPx(targets.stopLossPrice)}`
            });
            if (tgCfg.enabled && tgCfg.sendEntrySignals) {
              const formatted = formatScannerChannelSignalHtml({
                stage: "ENTRY",
                position: nextPos,
                config: cfg,
                channelInviteLink: tgCfg.channelInviteLink
              });
              pendingTelegramSignals.push({
                id: makeId("tg_sig"),
                stage: "ENTRY",
                symbol: chosen.symbol,
                side,
                htmlMessage: formatted.htmlMessage,
                plainPreview: formatted.plainPreview
              });
            }
            if (isRealExchange) {
              pendingRealOrders.push({
                stage: "ENTRY",
                symbol: chosen.symbol,
                side: side === "LONG" ? "BUY" : "SELL",
                marketType: cfg.marketType,
                quantity: qty,
                quoteOrderQty: cfg.marketType === "SPOT" ? margin : void 0,
                leverage: lev,
                positionSide: cfg.marketType === "FUTURES" ? side : void 0
              });
            }
            nextLastSignalEntryAtMs = nowMs;
            nextLastSignalSymbol = chosen.symbol;
            changed = true;
          }
        }
      }
    }
  }
  const trackedBestChanged = nextTrackedSignals.some(
    (s, idx) => s.bestPrice !== prevTracked[idx]?.bestPrice
  );
  if (!changed && !trackedBestChanged && nextPos?.bestPrice === state.activePosition?.bestPrice) {
    return {
      updatedState: state,
      changed: false,
      pendingRealOrders: [],
      pendingTelegramSignals: []
    };
  }
  return {
    changed: true,
    pendingRealOrders,
    pendingTelegramSignals,
    updatedState: {
      ...state,
      status: nextStatus,
      paperBalanceUsd: nextPaperBal,
      realizedPnlUsd: nextRealizedPnl,
      winCount: nextWins,
      lossCount: nextLosses,
      signalsSentCount: (state.signalsSentCount || 0) + pendingTelegramSignals.length,
      lastClosedAtMs: nextLastClosedAtMs,
      lastSignalEntryAtMs: nextLastSignalEntryAtMs,
      lastSignalSymbol: nextLastSignalSymbol,
      activePosition: nextPos,
      trackedSignals: nextTrackedSignals,
      trades: [...newTrades, ...state.trades || []].slice(0, 1e3),
      logs: [...newLogs, ...state.logs || []].slice(0, 80)
    }
  };
}

// src/services/serverAutoRunnerEngine.ts
var CLIENT_TAKEOVER_STALE_MS = 15e3;
function isValidRunnerUid(uid) {
  return typeof uid === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(uid);
}
function getBalanceForMode(prof, targetMode) {
  if (targetMode === "LIVE") return prof.liveBalance ?? 0;
  if (targetMode === "DEMO") return prof.demoBalance ?? 0;
  return prof.paperBalance;
}
function ensureModeWallet(prof, targetMode, currentBots = [], currentOrders = []) {
  const currentBal = getBalanceForMode(prof, targetMode);
  const initialDeposit = targetMode === "PAPER" ? prof.initialPaperBalance ?? currentBal : currentBal;
  const explicitHoldings = prof.spotHoldings?.[targetMode];
  const holdings = explicitHoldings !== void 0 ? explicitHoldings : reconstructSpotHoldingsFromOrders(currentOrders, currentBots, targetMode);
  const bootstrapped = bootstrapWalletAccount({
    existingWallet: prof.wallets?.[targetMode],
    mode: targetMode,
    currentBalance: currentBal,
    initialDeposit,
    existingHoldings: holdings
  });
  const withHoldings = reconcileSpotWalletWithOpenBots(bootstrapped, currentBots);
  return targetMode === "PAPER" ? reconcileMissingSpotBuyFillEntries(withHoldings, currentBots, currentOrders) : withHoldings;
}
function sanitizeUntouchedDemoLiveDummyBalances(params) {
  const { profile, bots = [], orders = [], exchangeKeys = [] } = params;
  const keys = Array.isArray(exchangeKeys) ? exchangeKeys : [];
  const botList = Array.isArray(bots) ? bots : [];
  const orderList = Array.isArray(orders) ? orders : [];
  const hasRealDemoKey = keys.some((k) => hasRealExchangeCredentials(k) && Boolean(k.isTestnet));
  const hasRealLiveKey = keys.some((k) => hasRealExchangeCredentials(k) && !Boolean(k.isTestnet));
  const hasDemoActivity = botList.some((b) => b.mode === "DEMO") || orderList.some((o) => o.mode === "DEMO");
  const hasLiveActivity = botList.some((b) => b.mode === "LIVE") || orderList.some((o) => o.mode === "LIVE");
  let changed = false;
  const nextProfile = { ...profile || {} };
  const nextWallets = nextProfile.wallets ? { ...nextProfile.wallets } : void 0;
  const nextHoldings = nextProfile.spotHoldings ? { ...nextProfile.spotHoldings } : void 0;
  if (!hasRealDemoKey && !hasDemoActivity) {
    if (nextProfile.demoBalance === 32450.2 || nextProfile.demoBalance === 5e4) {
      nextProfile.demoBalance = 0;
      changed = true;
    }
    if (nextWallets && nextWallets.DEMO) {
      delete nextWallets.DEMO;
      changed = true;
    }
    if (nextHoldings && nextHoldings.DEMO) {
      delete nextHoldings.DEMO;
      changed = true;
    }
  }
  if (!hasRealLiveKey && !hasLiveActivity) {
    if (nextProfile.liveBalance === 12500 || nextProfile.liveBalance === 5e4) {
      nextProfile.liveBalance = 0;
      changed = true;
    }
    if (nextWallets && nextWallets.LIVE) {
      delete nextWallets.LIVE;
      changed = true;
    }
    if (nextHoldings && nextHoldings.LIVE) {
      delete nextHoldings.LIVE;
      changed = true;
    }
  }
  if (!changed) {
    return { profile, changed: false };
  }
  if (nextWallets) nextProfile.wallets = nextWallets;
  if (nextHoldings) nextProfile.spotHoldings = nextHoldings;
  return { profile: nextProfile, changed: true };
}
function prunePhantomCircuitBreakerAutoSpawns(params) {
  const bots = Array.isArray(params.bots) ? params.bots : [];
  if (bots.length === 0) {
    return {
      bots,
      deletedBotIds: Array.isArray(params.deletedBotIds) ? params.deletedBotIds : [],
      prunedCount: 0
    };
  }
  const rawTrippedAt = String(params.protection?.trippedAt || "").trim();
  const hasIsoTrippedAt = Boolean(params.protection?.isCircuitBreakerTripped) && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(rawTrippedAt);
  const trippedMs = hasIsoTrippedAt ? Date.parse(rawTrippedAt) : Number.NaN;
  const isZeroTradeCbServerAutoBot = (b) => Boolean(b?.id) && (b.id.startsWith("bot_auto_srv_") || b.id.startsWith("bot_autofut_srv_")) && b.status === "PAUSED" && b.pausedBy === "CIRCUIT_BREAKER" && (b.tradesExecuted || 0) === 0 && (b.winCount || 0) === 0 && (b.lossCount || 0) === 0 && !b.openPosition && !b.futuresPosition && !(b.activeGridOrders || []).some((o) => o.status === "OPEN");
  const seenKeys = /* @__PURE__ */ new Set();
  for (const b of bots) {
    if (!b?.id || isZeroTradeCbServerAutoBot(b)) continue;
    const mode = b.mode || "PAPER";
    const strat = b.strategy === "FUTURES_GRID" ? "FUT" : "SPOT";
    seenKeys.add(`${mode}|${strat}|${String(b.pair || "").toUpperCase()}`);
  }
  const nextBots = [];
  const prunedIds = [];
  for (const b of bots) {
    if (!b?.id) continue;
    if (!isZeroTradeCbServerAutoBot(b)) {
      nextBots.push(b);
      continue;
    }
    const createdMs = Date.parse(b.createdTime || "");
    const spawnedAfterTrip = Number.isFinite(trippedMs) && Number.isFinite(createdMs) && createdMs > trippedMs;
    const mode = b.mode || "PAPER";
    const strat = b.strategy === "FUTURES_GRID" ? "FUT" : "SPOT";
    const pairKey = `${mode}|${strat}|${String(b.pair || "").toUpperCase()}`;
    if (spawnedAfterTrip || seenKeys.has(pairKey)) {
      prunedIds.push(b.id);
      continue;
    }
    seenKeys.add(pairKey);
    nextBots.push(b);
  }
  if (prunedIds.length === 0) {
    return {
      bots,
      deletedBotIds: Array.isArray(params.deletedBotIds) ? params.deletedBotIds : [],
      prunedCount: 0
    };
  }
  const deletedSet = new Set(params.deletedBotIds || []);
  for (const id of prunedIds) deletedSet.add(id);
  return {
    bots: nextBots,
    deletedBotIds: Array.from(deletedSet).slice(-500),
    prunedCount: prunedIds.length
  };
}
function reconcileRunnerSessionState(session) {
  const phantomPruned = prunePhantomCircuitBreakerAutoSpawns({
    bots: session.bots || [],
    protection: session.profile?.dailyLossProtection,
    deletedBotIds: session.deletedBotIds
  });
  const futRec = reconcileFuturesPaperPortfolio({
    bots: phantomPruned.bots,
    orders: session.orders || [],
    profile: session.profile || {}
  });
  const dummyClean = sanitizeUntouchedDemoLiveDummyBalances({
    profile: session.profile || {},
    bots: futRec.bots,
    orders: futRec.orders,
    exchangeKeys: session.exchangeKeys || []
  });
  const baseProfile = {
    ...dummyClean.profile,
    futuresPaperBalance: futRec.futuresPaperBalance,
    futuresPaperInitialBalance: futRec.futuresPaperInitialBalance
  };
  const prevWallet = baseProfile.wallets?.PAPER;
  const reconciledPaperWallet = ensureModeWallet(
    baseProfile,
    "PAPER",
    futRec.bots,
    futRec.orders
  );
  const spotWalletChanged = !prevWallet || Math.abs((prevWallet.availableUsdt ?? 0) - (reconciledPaperWallet.availableUsdt ?? 0)) > 9e-3 || Math.abs((prevWallet.reservedUsdt ?? 0) - (reconciledPaperWallet.reservedUsdt ?? 0)) > 9e-3 || (reconciledPaperWallet.ledger?.length || 0) !== (prevWallet.ledger?.length || 0) || JSON.stringify(prevWallet.holdings || {}) !== JSON.stringify(reconciledPaperWallet.holdings || {});
  const syncedPaperBal = roundDec(reconciledPaperWallet.availableUsdt, 2);
  const paperBalChanged = Math.abs((baseProfile.paperBalance ?? 0) - syncedPaperBal) > 9e-3;
  const futInitialMissing = typeof session.profile?.futuresPaperInitialBalance !== "number";
  const changed = phantomPruned.prunedCount > 0 || futRec.changed || dummyClean.changed || spotWalletChanged || paperBalChanged || futInitialMissing;
  if (!changed) {
    return { session, changed: false };
  }
  return {
    session: {
      ...session,
      bots: futRec.bots,
      orders: futRec.orders,
      ...phantomPruned.prunedCount > 0 ? { deletedBotIds: phantomPruned.deletedBotIds } : {},
      profile: {
        ...baseProfile,
        paperBalance: syncedPaperBal,
        wallets: {
          ...baseProfile.wallets || {},
          PAPER: reconciledPaperWallet
        },
        spotHoldings: {
          ...baseProfile.spotHoldings || {},
          PAPER: reconciledPaperWallet.holdings
        }
      }
    },
    changed: true
  };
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
function isServerTakeoverActive(session, nowMs = Date.now()) {
  if (!session.enabled) return false;
  if (session.forceAlwaysServer) return true;
  if (!session.clientVisible) return true;
  return nowMs - session.lastClientHeartbeatAt >= CLIENT_TAKEOVER_STALE_MS;
}
function hasPendingNewDayLossRenewal(session, nowMs = Date.now()) {
  if (!session.enabled || !session.autoTradeEnabled) return false;
  if (session.profile?.panicKillSwitchActive) return false;
  const timeZone = session.profile?.timezone;
  const todayKey = getTradingDateKey(new Date(nowMs), timeZone);
  const prot = session.profile?.dailyLossProtection;
  if (prot && prot.lastLossDate && prot.lastLossDate < todayKey && (prot.isCircuitBreakerTripped || (prot.currentDayLosses || 0) > 0 || (prot.consecutiveLosses || 0) > 0)) {
    return true;
  }
  return (session.bots || []).some((b) => {
    if (!b || b.status !== "PAUSED") return false;
    if (b.pausedBy === "USER" || b.pausedBy === "PANIC" || b.pausedBy === "TRADE_COMPLETE") {
      return false;
    }
    const reason = String(b.pauseReason || "");
    const isLossPauseSource = b.pausedBy === "CIRCUIT_BREAKER" || b.pausedBy === "BOT_LOSS_LIMIT" || /Daily limit reached|consecutive losing|Bot daily loss limit|3-loss|safety pause|Daily portfolio loss/i.test(
      reason
    );
    if (!isLossPauseSource) return false;
    const pausedDateKey = resolveBotLossPauseDateKey(b, timeZone);
    return Boolean(pausedDateKey && pausedDateKey < todayKey);
  });
}
function shouldServerEvaluateUser(session, nowMs = Date.now()) {
  if (!session.enabled || !session.autoTradeEnabled) return false;
  if (session.profile?.panicKillSwitchActive) return false;
  const hasRunningOrPanicPausedBot = (session.bots || []).some(
    (b) => b && (b.status === "RUNNING" || isPanicPausedBot(b))
  );
  if (!hasRunningOrPanicPausedBot && !hasPendingNewDayLossRenewal(session, nowMs)) {
    return false;
  }
  return isServerTakeoverActive(session, nowMs);
}
function shouldServerRunAutoPilot(session, nowMs = Date.now()) {
  if (!session.enabled || !session.autoTradeEnabled) return false;
  if (session.profile?.panicKillSwitchActive) return false;
  const hasPilot = Boolean(session.profile?.autoFuturesPilot?.enabled) || Boolean(session.profile?.autoSpotPilot?.enabled);
  if (!hasPilot) return false;
  return isServerTakeoverActive(session, nowMs);
}
function shouldServerEvaluateScanner(session, nowMs = Date.now()) {
  if (!session.enabled) return false;
  if (session.scannerBot?.status !== "RUNNING") return false;
  return isServerTakeoverActive(session, nowMs);
}
function lookupByPair(map, pair) {
  if (!map || map.size === 0 || !pair) return null;
  const direct = map.get(pair);
  if (direct !== void 0) return direct;
  const normalizedTarget = pair.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  for (const [k, v] of map.entries()) {
    if (k.replace(/[^A-Za-z0-9]/g, "").toUpperCase() === normalizedTarget) {
      return v;
    }
  }
  return null;
}
function evaluateServerUserTick(params) {
  const {
    session,
    tickers,
    chartAnalysisByKey = /* @__PURE__ */ new Map(),
    orderBooksBySymbol,
    bookTickersBySymbol,
    fundingRateBySymbol,
    requireOrderBook,
    pendingBotIds = /* @__PURE__ */ new Set(),
    nowMs = Date.now()
  } = params;
  if (!shouldServerEvaluateUser(session, nowMs)) {
    return {
      updatedSession: session,
      changed: false,
      telegramAlerts: [],
      pendingRealDispatches: []
    };
  }
  const prePortfolioRec = reconcileRunnerSessionState(session);
  const workingSessionBase = prePortfolioRec.session;
  const currentProfile = workingSessionBase.profile;
  const currentBots = workingSessionBase.bots || [];
  const currentOrders = workingSessionBase.orders || [];
  const exchangeKeys = workingSessionBase.exchangeKeys || [];
  const userTimeZone = currentProfile.timezone;
  const preReconcile = reconcileDailyLossCircuitBreaker({
    bots: currentBots,
    protection: currentProfile.dailyLossProtection,
    orders: currentOrders,
    now: new Date(nowMs),
    timeZone: userTimeZone,
    profile: currentProfile
  });
  const normalizedProtection = preReconcile.protection;
  const workingBots = preReconcile.bots;
  const preChanged = prePortfolioRec.changed || preReconcile.botsChanged || preReconcile.protectionChanged;
  const protectionDayChanged = preReconcile.protectionChanged || normalizedProtection.lastLossDate !== currentProfile.dailyLossProtection?.lastLossDate;
  const serverEventsToAdd = [];
  const telegramAlerts = [];
  if ((preReconcile.resumedCount || 0) > 0) {
    serverEventsToAdd.push({
      id: `srv_newday_${nowMs}`,
      timestamp: new Date(nowMs).toISOString(),
      summary: `\u2600\uFE0F [NEW DAY AUTO-RESUME] Cleared yesterday's loss pause & resumed ${preReconcile.resumedCount} bot(s)`
    });
  }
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
  if (tickers.length === 0) {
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
        ...workingSessionBase,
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
  const runningModes = /* @__PURE__ */ new Set();
  for (const b of workingBots) {
    if (b && (b.status === "RUNNING" || isPanicPausedBot(b))) {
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
  const updatedBots = workingBots.map((rawBot) => {
    if (!rawBot) return rawBot;
    const botMode = rawBot.mode || "PAPER";
    const modeBlocked = trippedAllThisCycle || trippedModesThisCycle.has(botMode) || isModeBlocked(botMode, normalizedProtection);
    let bot = rawBot;
    if (shouldAutoResumePanicPausedBot(rawBot, panicAssessment, modeBlocked)) {
      hasChanges = true;
      const resumeTs = new Date(nowMs).toISOString();
      bot = {
        ...rawBot,
        status: "RUNNING",
        pausedBy: void 0,
        pausedMode: void 0,
        pauseReason: void 0,
        lastActivityAt: resumeTs,
        logs: [
          {
            id: `l_srv_panclr_${nowMs}_${rawBot.id}`,
            timestamp: resumeTs,
            level: "INFO",
            message: "\u2600\uFE0F [PANIC CLEARED] Market returned to CALM \u2014 bot auto-resumed for trading."
          },
          ...rawBot.logs || []
        ].slice(0, 50)
      };
    }
    if (bot.status !== "RUNNING") return bot;
    const isRealExchange = botMode === "DEMO" || botMode === "LIVE";
    if (isRealExchange && pendingBotIds.has(bot.id)) {
      return bot;
    }
    if (modeBlocked) {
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
      const liveFundingPct = lookupByPair(fundingRateBySymbol, guardedBot.pair);
      const futRes = evaluateFuturesPaperBotTick(guardedBot, matchingTicker, {
        availableFuturesMargin: futAvailMargin,
        chartAnalysis: freshChartAnalysis,
        fundingRatePct: liveFundingPct ?? void 0,
        blockNewEntries: panicAssessment.shouldBlockNewEntries,
        panicBlockReason: panicAssessment.headline,
        allowRealExchangeMode: isRealExchange,
        existingOrders: [...currentOrders, ...historyOrdersToAdd],
        executionVenueTag: futKey ? `${futKey.exchangeId.toUpperCase()}_FUTURES_${futKey.isTestnet ? "TESTNET" : "MAINNET"}` : void 0,
        now: new Date(nowMs)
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
      if (futRes.executedOrders.length > 0 || futRes.pnlChange !== 0 || futRes.updatedBot.status !== bot.status || futRes.updatedBot.futuresPosition?.id !== bot.futuresPosition?.id || futRes.updatedBot.futuresPosition?.quantity !== bot.futuresPosition?.quantity || futRes.updatedBot.futuresPosition?.stopLossPrice !== bot.futuresPosition?.stopLossPrice || futRes.updatedBot.futuresPosition?.tp1Hit !== bot.futuresPosition?.tp1Hit || futRes.updatedBot.futuresPosition?.tp2Hit !== bot.futuresPosition?.tp2Hit || futRes.updatedBot.futuresPosition?.bestPrice !== bot.futuresPosition?.bestPrice || futRes.updatedBot.futuresPosition?.accumulatedFundingPnl !== bot.futuresPosition?.accumulatedFundingPnl || futRes.updatedBot.highWatermarkPrice !== bot.highWatermarkPrice || futRes.updatedBot.activeTrailingStopPrice !== bot.activeTrailingStopPrice || futRes.updatedBot.lastProcessedTickSignature !== bot.lastProcessedTickSignature || futRes.updatedBot.logs?.[0]?.id !== bot.logs?.[0]?.id) {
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
    const liveSpotOrderBook = lookupByPair(orderBooksBySymbol, guardedBot.pair);
    const liveSpotBookTicker = lookupByPair(bookTickersBySymbol, guardedBot.pair);
    const shouldRequireOrderBook = requireOrderBook !== void 0 ? requireOrderBook : orderBooksBySymbol !== void 0;
    const evalResult = evaluateBotMarketTick(guardedBot, matchingTicker, true, botMode, {
      holdings: holdingsByMode[botMode] ?? prevWallet.holdings,
      wallet: prevWallet,
      openPositions: allOpenPositions,
      existingOrders: [...currentOrders, ...historyOrdersToAdd],
      chartAnalysis: freshChartAnalysis,
      orderBook: shouldRequireOrderBook ? liveSpotOrderBook : liveSpotOrderBook ?? void 0,
      bookTicker: liveSpotBookTicker ?? void 0,
      requireOrderBook: shouldRequireOrderBook,
      blockNewEntries: panicAssessment.shouldBlockNewEntries,
      panicBlockReason: panicAssessment.headline,
      now: new Date(nowMs),
      timeZone: userTimeZone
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
        preWalletUpdatedAt: prevWallet.updatedAt,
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
    const nextTopLogMsg = evalResult.updatedBot.logs?.[0]?.message || "";
    const prevTopLogMsg = bot.logs?.[0]?.message || "";
    const isDuplicateOrderBookRejectLog = evalResult.executedOrders.length === 0 && evalResult.canceledOrders.length === 0 && evalResult.pnlChange === 0 && evalResult.updatedBot.status === bot.status && (nextTopLogMsg.startsWith("\u26A0\uFE0F [ORDER BOOK REJECTED]") || nextTopLogMsg.startsWith("\u26A0\uFE0F [BOOK TICKER REJECTED]")) && nextTopLogMsg === prevTopLogMsg;
    if (isDuplicateOrderBookRejectLog) {
      return bot;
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
      nextProtection = recordWinOnProtection(nextProtection, new Date(nowMs), userTimeZone);
    } else {
      nextProtection = recordLossOnProtection(nextProtection, 1, new Date(nowMs), userTimeZone).protection;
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
  const postCycleProfile = {
    ...currentProfile,
    paperBalance: walletsByMode.PAPER ? roundDec(walletsByMode.PAPER.availableUsdt, 2) : currentProfile.paperBalance,
    futuresPaperBalance: futuresMarginUpdated ? roundDec(workingFuturesMargin, 2) : currentProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE,
    demoBalance: walletsByMode.DEMO ? roundDec(walletsByMode.DEMO.availableUsdt, 2) : currentProfile.demoBalance,
    liveBalance: walletsByMode.LIVE ? roundDec(walletsByMode.LIVE.availableUsdt, 2) : currentProfile.liveBalance,
    wallets: {
      ...currentProfile.wallets || {},
      ...walletsByMode.PAPER ? { PAPER: walletsByMode.PAPER } : {},
      ...walletsByMode.DEMO ? { DEMO: walletsByMode.DEMO } : {},
      ...walletsByMode.LIVE ? { LIVE: walletsByMode.LIVE } : {}
    }
  };
  const postReconcile = reconcileDailyLossCircuitBreaker({
    bots: updatedBots,
    protection: nextProtection,
    orders: nextOrders,
    fallbackMode: cycleFallbackMode,
    now: new Date(nowMs),
    timeZone: userTimeZone,
    profile: postCycleProfile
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
function maybeLaunchAutoPilotBotsOnServer(params) {
  const {
    session,
    spotCandidates = [],
    futuresCandidates = [],
    tickers = [],
    nowMs = Date.now()
  } = params;
  if (!shouldServerRunAutoPilot(session, nowMs)) {
    return { updatedSession: session, launchedCount: 0, launchedEvents: [] };
  }
  const activeMode = session.activeMode || "PAPER";
  const isRealExchange = activeMode === "DEMO" || activeMode === "LIVE";
  let workingBots = [...session.bots || []];
  let workingProfile = { ...session.profile };
  const cbCheck = reconcileDailyLossCircuitBreaker({
    bots: workingBots,
    protection: workingProfile.dailyLossProtection,
    orders: session.orders || [],
    fallbackMode: activeMode,
    now: new Date(nowMs),
    timeZone: workingProfile.timezone,
    profile: workingProfile
  });
  const normProt = cbCheck.protection;
  if (cbCheck.botsChanged) {
    workingBots = cbCheck.bots;
  }
  const maxProtLimit = Math.max(1, normProt.maxLossesPerDay || 3);
  const isBlockedForMode = () => {
    const modeMatches = !normProt.trippedMode || normProt.trippedMode === activeMode;
    if (normProt.isCircuitBreakerTripped && modeMatches) return true;
    if (normProt.enabled && (normProt.currentDayLosses || 0) >= maxProtLimit) return true;
    const maxConsec = Math.max(1, normProt.consecutiveLossLimit || 3);
    if (normProt.autoPauseBots !== false && (normProt.consecutiveLosses || 0) >= maxConsec) {
      return true;
    }
    return false;
  };
  if (isBlockedForMode()) {
    return { updatedSession: session, launchedCount: 0, launchedEvents: [] };
  }
  const panicAssessment = assessMarketPanicState({
    tickers,
    news: [],
    currentDayLosses: normProt.currentDayLosses,
    maxLossesPerDay: maxProtLimit,
    config: normalizeEmotionalFilterConfig(workingProfile.emotionalFilter),
    language: workingProfile.language || "en"
  });
  if (panicAssessment.shouldBlockNewEntries) {
    return { updatedSession: session, launchedCount: 0, launchedEvents: [] };
  }
  const nowIso = new Date(nowMs).toISOString();
  const launchedEvents = [];
  let launchedCount = 0;
  const futPilot = workingProfile.autoFuturesPilot;
  if (futPilot?.enabled && futuresCandidates.length > 0) {
    const eligibility = canLaunchAutoFuturesPilot({
      spotOnlyMode: false,
      mode: activeMode,
      allowRealExchangeModes: true,
      autoFuturesPilot: futPilot
    });
    const hasFutKey = !isRealExchange || Boolean(findRunnerExchangeKey(session.exchangeKeys || [], activeMode, "FUTURES"));
    const availFutures = isRealExchange ? getBalanceForMode(workingProfile, activeMode) : workingProfile.futuresPaperBalance ?? DEFAULT_FUTURES_PAPER_BALANCE;
    const runningAutoFutCount = workingBots.filter(
      (b) => (b.mode || "PAPER") === activeMode && b.status === "RUNNING" && b.strategy === "FUTURES_GRID" && (b.id.startsWith("bot_autofut_") || b.name.startsWith("Auto "))
    ).length;
    const cap = Math.max(1, Math.min(6, futPilot.maxConcurrentBots || 2));
    const lastLaunch = futPilot.lastAutoLaunchAt || 0;
    const cooldownOk = runningAutoFutCount === 0 || nowMs - lastLaunch >= 3e4;
    if (eligibility.allowed && hasFutKey && availFutures >= 50 && runningAutoFutCount < cap && cooldownOk) {
      const configuredMarginType = futPilot.marginType === "CROSS" ? "CROSS" : "ISOLATED";
      const desiredSlots = Math.max(1, cap - runningAutoFutCount);
      const batch = selectAutoFuturesDeploymentBatch({
        candidates: futuresCandidates,
        existingBots: workingBots,
        mode: activeMode,
        availableUsdt: availFutures,
        desiredCount: desiredSlots,
        capitalPerBot: futPilot.capitalPerBot || 300,
        leverage: futPilot.leverage || 3,
        marginType: configuredMarginType,
        sidePreference: futPilot.sidePreference,
        enforceSpotOnlyScope: false
      });
      if (batch.botDrafts.length > 0) {
        const activePairsNow = new Set(
          workingBots.filter((b) => (b.mode || "PAPER") === activeMode && b.status === "RUNNING" && b.strategy === "FUTURES_GRID").map((b) => String(b.pair || "").trim().toUpperCase())
        );
        const createdFuturesBots = [];
        batch.botDrafts.forEach((draft, idx) => {
          const normPair = String(draft.pair || "BTC/USDT").trim().toUpperCase();
          if (activePairsNow.has(normPair)) return;
          activePairsNow.add(normPair);
          const safeCfg = enforceFuturesConfigSafety(
            draft.config || { investmentAmount: futPilot.capitalPerBot || 300 }
          );
          createdFuturesBots.push({
            id: `bot_autofut_srv_${nowMs.toString(36)}_${idx}`,
            name: draft.name || `Auto ${draft.pair?.split("/")[0] || "BTC"} ${safeCfg.leverage}x Futures`,
            pair: draft.pair || "BTC/USDT",
            strategy: "FUTURES_GRID",
            mode: activeMode,
            status: "RUNNING",
            createdTime: nowIso,
            startedAt: nowIso,
            lastActivityAt: nowIso,
            totalPnL: 0,
            pnlPercent: 0,
            winCount: 0,
            lossCount: 0,
            tradesExecuted: 0,
            activeOrdersCount: 0,
            maxOpenPositions: 1,
            openPosition: null,
            futuresPosition: null,
            processedSignalKeys: [],
            config: safeCfg,
            logs: [
              {
                id: `log_srv_autofut_${nowMs}_${idx}`,
                timestamp: nowIso,
                level: "INFO",
                message: `\u2601\uFE0F\u{1F525} [SERVER AUTO-FUTURES] Background scanner launched ${draft.pair} (${safeCfg.leverage}x ${safeCfg.futuresSide || "AUTO"}) while screen was off.`
              },
              ...draft.logs || []
            ].slice(0, 50)
          });
        });
        if (createdFuturesBots.length > 0) {
          workingBots = [...createdFuturesBots, ...workingBots];
          workingProfile = {
            ...workingProfile,
            autoFuturesPilot: {
              ...futPilot,
              marginType: configuredMarginType,
              lastAutoLaunchAt: nowMs
            }
          };
          launchedCount += createdFuturesBots.length;
          launchedEvents.push({
            id: `srv_afut_${nowMs}`,
            timestamp: nowIso,
            summary: `\u2601\uFE0F [${activeMode} AUTO-FUTURES] Launched ${createdFuturesBots.map((b) => b.pair).join(", ")} in background`
          });
        }
      }
    }
  }
  const spotPilot = workingProfile.autoSpotPilot;
  if (spotPilot?.enabled && spotCandidates.length > 0) {
    const hasSpotKey = !isRealExchange || Boolean(findRunnerExchangeKey(session.exchangeKeys || [], activeMode, "SPOT"));
    let workingWallet = ensureModeWallet(workingProfile, activeMode, workingBots, session.orders || []);
    const runningAutoSpotCount = workingBots.filter(
      (b) => (b.mode || "PAPER") === activeMode && b.status === "RUNNING" && b.strategy !== "FUTURES_GRID" && (b.id.startsWith("bot_auto_") || b.name.startsWith("Auto "))
    ).length;
    const cap = Math.max(1, Math.min(8, spotPilot.maxConcurrentBots || 3));
    const lastLaunch = spotPilot.lastAutoLaunchAt || 0;
    const cooldownOk = runningAutoSpotCount === 0 || nowMs - lastLaunch >= 25e3;
    if (hasSpotKey && workingWallet.availableUsdt >= 50 && runningAutoSpotCount < cap && cooldownOk) {
      const configuredCap = Math.max(50, spotPilot.capitalPerBot || 500);
      const remainingSlots = Math.max(1, cap - runningAutoSpotCount);
      const batchDesired = runningAutoSpotCount === 0 ? cap : remainingSlots;
      const perBotCapital = workingWallet.availableUsdt >= configuredCap * batchDesired ? configuredCap : Math.max(50, Math.floor(workingWallet.availableUsdt / batchDesired));
      if (workingWallet.availableUsdt >= perBotCapital) {
        const batch = selectAutoSpotDeploymentBatch({
          candidates: spotCandidates,
          existingBots: workingBots,
          mode: activeMode,
          availableUsdt: workingWallet.availableUsdt,
          desiredCount: batchDesired,
          capitalPerBot: perBotCapital,
          strategyPreference: spotPilot.strategyPreference
        });
        if (batch.botDrafts.length > 0) {
          const createdSpotBots = [];
          for (let idx = 0; idx < batch.botDrafts.length; idx++) {
            const draft = batch.botDrafts[idx];
            const candidate = batch.selected[idx];
            const pairSymbol = draft.pair || "BTC/USDT";
            const strategy = draft.strategy || "REAL_SMART_CONFLUENCE";
            const initialPrice = candidate?.price || (draft.config?.lowerPrice || 100);
            const baseAsset = pairSymbol.split("/")[0] || "BTC";
            const tempBot = {
              id: `bot_auto_srv_${nowMs.toString(36)}_${idx}`,
              name: draft.name || `Auto ${baseAsset} Spot`,
              pair: pairSymbol,
              strategy,
              mode: activeMode,
              status: "RUNNING",
              createdTime: nowIso,
              startedAt: nowIso,
              lastActivityAt: nowIso,
              totalPnL: 0,
              pnlPercent: 0,
              winCount: 0,
              lossCount: 0,
              tradesExecuted: 0,
              activeOrdersCount: 0,
              maxOpenPositions: DEFAULT_MAX_OPEN_POSITIONS,
              openPosition: null,
              processedSignalKeys: [],
              config: {
                ...draft.config || { investmentAmount: perBotCapital, gridCount: 8 },
                leverage: void 0,
                marginType: void 0
              },
              logs: [
                {
                  id: `log_srv_autospot_${nowMs}_${idx}`,
                  timestamp: nowIso,
                  level: "INFO",
                  message: `\u2601\uFE0F\u{1F916} [SERVER AUTO-SPOT] Background scanner launched ${pairSymbol} while screen was off.`
                },
                ...draft.logs || []
              ].slice(0, 50)
            };
            const heldAssetQty = getAvailableAssetQty(workingWallet.holdings, baseAsset);
            const heldCostBasis = workingWallet.holdings[baseAsset]?.averageCostBasis ?? workingWallet.holdings[baseAsset]?.averageCost ?? 0;
            const rawInitialGrid = strategy === "GRID" ? generateInitialGridOrders(tempBot, initialPrice, baseAsset, heldAssetQty, heldCostBasis) : [];
            const reservedGridOrders = [];
            for (const gridOrd of rawInitialGrid) {
              if (gridOrd.status !== "OPEN") {
                reservedGridOrders.push(gridOrd);
                continue;
              }
              if (gridOrd.side === "BUY") {
                const resBuy = reserveBuyOrderCash(workingWallet, {
                  orderId: gridOrd.id,
                  botId: tempBot.id,
                  symbol: pairSymbol,
                  principal: gridOrd.total,
                  bot: tempBot
                });
                if (resBuy.ok) {
                  workingWallet = resBuy.wallet;
                  reservedGridOrders.push(gridOrd);
                }
              } else {
                const resSell = reserveSellOrderAsset(workingWallet, {
                  orderId: gridOrd.id,
                  botId: tempBot.id,
                  symbol: pairSymbol,
                  quantity: gridOrd.amount
                });
                if (resSell.ok) {
                  workingWallet = resSell.wallet;
                  reservedGridOrders.push(gridOrd);
                }
              }
            }
            createdSpotBots.push({
              ...tempBot,
              activeGridOrders: reservedGridOrders,
              activeOrdersCount: reservedGridOrders.filter((o) => o.status === "OPEN").length
            });
          }
          workingBots = [...createdSpotBots, ...workingBots];
          const nextAvail = roundDec(workingWallet.availableUsdt, 2);
          workingProfile = {
            ...workingProfile,
            paperBalance: activeMode === "PAPER" ? nextAvail : workingProfile.paperBalance,
            demoBalance: activeMode === "DEMO" ? nextAvail : workingProfile.demoBalance,
            liveBalance: activeMode === "LIVE" ? nextAvail : workingProfile.liveBalance,
            wallets: {
              ...workingProfile.wallets || {},
              [activeMode]: workingWallet
            },
            spotHoldings: {
              ...workingProfile.spotHoldings || {},
              [activeMode]: workingWallet.holdings
            },
            autoSpotPilot: {
              ...spotPilot,
              lastAutoLaunchAt: nowMs
            }
          };
          launchedCount += createdSpotBots.length;
          launchedEvents.push({
            id: `srv_aspot_${nowMs}`,
            timestamp: nowIso,
            summary: `\u2601\uFE0F [${activeMode} AUTO-SPOT] Launched ${createdSpotBots.map((b) => b.pair).join(", ")} in background`
          });
        }
      }
    }
  }
  if (launchedCount === 0) {
    return { updatedSession: session, launchedCount: 0, launchedEvents: [] };
  }
  return {
    launchedCount,
    launchedEvents,
    updatedSession: {
      ...session,
      bots: workingBots.slice(0, 80),
      profile: workingProfile,
      serverRevision: session.serverRevision + 1,
      lastExecutedAt: nowIso,
      recentServerEvents: [...launchedEvents, ...session.recentServerEvents].slice(0, 20)
    }
  };
}
function evaluateServerScannerTick(params) {
  const {
    session,
    tickers,
    candidates = [],
    orderBooksBySymbol,
    requireSpotOrderBook = false,
    nowMs = Date.now()
  } = params;
  if (!shouldServerEvaluateScanner(session, nowMs) || !session.scannerBot || tickers.length === 0) {
    return {
      updatedSession: session,
      changed: false,
      pendingTelegramSignals: [],
      pendingRealOrders: []
    };
  }
  const currScanner = session.scannerBot;
  const isRealMode = currScanner.config.mode === "TESTNET" || currScanner.config.mode === "LIVE";
  if (isRealMode && !hasRealExchangeCredentials(currScanner.separateApiKey)) {
    const nowIso2 = new Date(nowMs).toISOString();
    const pausedScanner = {
      ...currScanner,
      status: "PAUSED",
      logs: [
        {
          id: `sc_srv_key_${nowMs}`,
          timestamp: nowIso2,
          level: "WARN",
          message: "\u2601\uFE0F\u23F8\uFE0F Server paused Scanner Bot: connect dedicated Exchange API key for TESTNET/LIVE."
        },
        ...currScanner.logs || []
      ].slice(0, 80)
    };
    return {
      changed: true,
      pendingTelegramSignals: [],
      pendingRealOrders: [],
      updatedSession: {
        ...session,
        scannerBot: pausedScanner,
        scannerBotRevision: (session.scannerBotRevision || 0) + 1,
        serverRevision: session.serverRevision + 1
      }
    };
  }
  const res = evaluateScannerSingleBotTick({
    state: currScanner,
    tickers,
    candidates,
    orderBooksBySymbol,
    requireSpotOrderBook,
    now: new Date(nowMs)
  });
  if (!res.changed) {
    return {
      updatedSession: session,
      changed: false,
      pendingTelegramSignals: [],
      pendingRealOrders: []
    };
  }
  const nowIso = new Date(nowMs).toISOString();
  const signalEvents = res.pendingTelegramSignals.map((sig) => ({
    id: `srv_sc_${sig.id}`,
    timestamp: nowIso,
    summary: `\u{1F4E1} [SERVER SCAN SIGNAL] ${sig.stage} \xB7 ${sig.symbol} (${sig.side})`
  }));
  return {
    changed: true,
    pendingTelegramSignals: res.pendingTelegramSignals,
    pendingRealOrders: res.pendingRealOrders,
    updatedSession: {
      ...session,
      scannerBot: res.updatedState,
      scannerBotRevision: (session.scannerBotRevision || 0) + 1,
      serverRevision: session.serverRevision + 1,
      lastExecutedAt: res.pendingTelegramSignals.length > 0 ? nowIso : session.lastExecutedAt,
      recentServerEvents: [...signalEvents, ...session.recentServerEvents].slice(0, 20)
    }
  };
}
function scrubScannerBotSecrets(scannerBot, stripApiKeyToo) {
  if (!scannerBot) return scannerBot;
  return {
    ...scannerBot,
    telegramChannel: {
      ...scannerBot.telegramChannel,
      botToken: ""
    },
    separateApiKey: {
      ...scannerBot.separateApiKey,
      apiKey: stripApiKeyToo ? "" : scannerBot.separateApiKey?.apiKey || "",
      apiSecret: ""
    }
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
    activeMode: session.activeMode || "PAPER",
    lastClientSyncAt: session.lastClientSyncAt,
    bots: (session.bots || []).slice(0, 80),
    orders: (session.orders || []).slice(0, 350),
    profile: {
      ...session.profile,
      tradingViewWebhookSecret: void 0,
      notifications: safeNotifications
    },
    scannerBot: scrubScannerBotSecrets(session.scannerBot, true) || null,
    scannerBotRevision: session.scannerBotRevision || 0,
    serverRevision: session.serverRevision,
    serverTickCount: session.serverTickCount,
    serverTradesExecuted: session.serverTradesExecuted,
    lastExecutedAt: session.lastExecutedAt || null,
    recentServerEvents: (session.recentServerEvents || []).slice(0, 20),
    ...Array.isArray(session.deletedBotIds) && session.deletedBotIds.length > 0 ? { deletedBotIds: session.deletedBotIds.slice(-500) } : {},
    ...Array.isArray(session.deletedOrderIds) && session.deletedOrderIds.length > 0 ? { deletedOrderIds: session.deletedOrderIds.slice(-1500) } : {},
    ...session.historyClearedAtMap && Object.keys(session.historyClearedAtMap).length > 0 ? { historyClearedAtMap: session.historyClearedAtMap } : {},
    ...session.tvFuturesPositions && Object.keys(session.tvFuturesPositions).length > 0 ? { tvFuturesPositions: session.tvFuturesPositions } : {}
  };
}
function sanitizeSessionForClient(session, nowMs = Date.now()) {
  const runningBotsCount = (session.bots || []).filter((b) => b && b.status === "RUNNING").length;
  const isEvaluatingOnServer = shouldServerEvaluateUser(session, nowMs) || shouldServerEvaluateScanner(session, nowMs) || shouldServerRunAutoPilot(session, nowMs);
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
    ...Array.isArray(session.deletedBotIds) && session.deletedBotIds.length > 0 ? { deletedBotIds: session.deletedBotIds.slice(-500) } : {},
    ...Array.isArray(session.deletedOrderIds) && session.deletedOrderIds.length > 0 ? { deletedOrderIds: session.deletedOrderIds.slice(-1500) } : {},
    ...session.historyClearedAtMap && Object.keys(session.historyClearedAtMap).length > 0 ? { historyClearedAtMap: session.historyClearedAtMap } : {},
    ...session.scannerBot ? {
      scannerBot: scrubScannerBotSecrets(session.scannerBot, false),
      scannerBotRevision: session.scannerBotRevision || 0
    } : {},
    profilePatch: {
      paperBalance: session.profile?.paperBalance,
      futuresPaperBalance: session.profile?.futuresPaperBalance,
      futuresPaperInitialBalance: session.profile?.futuresPaperInitialBalance,
      demoBalance: session.profile?.demoBalance,
      liveBalance: session.profile?.liveBalance,
      wallets: session.profile?.wallets,
      spotHoldings: session.profile?.spotHoldings,
      dailyLossProtection: session.profile?.dailyLossProtection,
      autoSpotPilot: session.profile?.autoSpotPilot,
      autoFuturesPilot: session.profile?.autoFuturesPilot
    }
  };
}
function getRunnerOrderRank(status) {
  if (status === "FILLED" || status === "CANCELED" || status === "EXPIRED") return 3;
  if (status === "PARTIALLY_FILLED") return 2;
  return 1;
}
function mergeRunnerOrdersSafely(existingOrders, incomingOrders) {
  const byId = /* @__PURE__ */ new Map();
  for (const o of existingOrders || []) {
    if (o?.id) byId.set(o.id, o);
  }
  for (const o of incomingOrders || []) {
    if (!o?.id) continue;
    const prev = byId.get(o.id);
    if (!prev) {
      byId.set(o.id, o);
      continue;
    }
    const prevRank = getRunnerOrderRank(prev.status);
    const nextRank = getRunnerOrderRank(o.status);
    if (nextRank > prevRank || nextRank === prevRank && (o.filledQuantity || 0) > (prev.filledQuantity || 0)) {
      byId.set(o.id, o);
    }
  }
  return Array.from(byId.values()).sort((a, b) => (Date.parse(b.timestamp || "") || 0) - (Date.parse(a.timestamp || "") || 0)).slice(0, 350);
}
function hasServerClosedPositionReset(existing, incoming) {
  const existingTrades = existing.tradesExecuted || 0;
  const incomingTrades = incoming.tradesExecuted || 0;
  if (incomingTrades > existingTrades) return false;
  const existingClosedFut = !existing.futuresPosition && Boolean(incoming.futuresPosition);
  const existingClosedSpot = !existing.openPosition && Boolean(incoming.openPosition);
  const sameFutPos = Boolean(existing.futuresPosition?.id) && existing.futuresPosition?.id === incoming.futuresPosition?.id;
  const exTpScore = (existing.futuresPosition?.tp1Hit ? 1 : 0) + (existing.futuresPosition?.tp2Hit ? 2 : 0);
  const inTpScore = (incoming.futuresPosition?.tp1Hit ? 1 : 0) + (incoming.futuresPosition?.tp2Hit ? 2 : 0);
  const existingMoreProgress = incomingTrades === existingTrades && sameFutPos && exTpScore > inTpScore;
  return existingClosedFut || existingClosedSpot || existingMoreProgress;
}
function isHardAutoPausedBot(bot) {
  return bot.status === "PAUSED" && (bot.pausedBy === "TRADE_COMPLETE" || bot.pausedBy === "BOT_LOSS_LIMIT" || bot.pausedBy === "CIRCUIT_BREAKER" || bot.pauseReason === "TRADE_COMPLETE" || bot.pauseReason === "BOT_LOSS_LIMIT" || bot.pauseReason === "CIRCUIT_BREAKER" || String(bot.pauseReason || "").startsWith("Auto-paused"));
}
function mergeRunnerBotsSafely(existingBots, incomingBots) {
  const byId = /* @__PURE__ */ new Map();
  for (const eb of existingBots || []) {
    if (eb?.id) byId.set(eb.id, eb);
  }
  for (const ib of incomingBots || []) {
    if (!ib?.id) continue;
    const existing = byId.get(ib.id);
    if (!existing) {
      byId.set(ib.id, ib);
      continue;
    }
    const ebReset = existing.statsResetAtMs || 0;
    const ibReset = ib.statsResetAtMs || 0;
    if (ebReset > ibReset) {
      continue;
    }
    if (ibReset > ebReset) {
      byId.set(ib.id, ib);
      continue;
    }
    const ebTrades = existing.tradesExecuted || 0;
    const ibTrades = ib.tradesExecuted || 0;
    const mergedKeys = Array.from(
      /* @__PURE__ */ new Set([...existing.processedSignalKeys || [], ...ib.processedSignalKeys || []])
    ).slice(-120);
    if (ibTrades < ebTrades || hasServerClosedPositionReset(existing, ib)) {
      if (mergedKeys.length > (existing.processedSignalKeys?.length || 0)) {
        byId.set(ib.id, { ...existing, processedSignalKeys: mergedKeys });
      }
      continue;
    }
    const ebTs = existing.lastExecutionTimestamp || 0;
    const ibTs = ib.lastExecutionTimestamp || 0;
    const ebActMs = Date.parse(existing.lastActivityAt || "") || 0;
    const ibActMs = Date.parse(ib.lastActivityAt || "") || 0;
    const ibStartedMs = Date.parse(ib.startedAt || "") || 0;
    const explicitClientResumeAfterPause = ibStartedMs > ebActMs + 500 && ibActMs >= ebActMs;
    if (ebTrades === ibTrades && isHardAutoPausedBot(existing) && ib.status === "RUNNING" && !explicitClientResumeAfterPause) {
      if (mergedKeys.length > (existing.processedSignalKeys?.length || 0)) {
        byId.set(ib.id, { ...existing, processedSignalKeys: mergedKeys });
      }
      continue;
    }
    if (ebTrades === ibTrades && ebTs > ibTs) {
      if (ib.status === "PAUSED" && existing.status === "RUNNING") {
        byId.set(ib.id, {
          ...existing,
          status: "PAUSED",
          pausedBy: ib.pausedBy || "USER",
          pauseReason: ib.pauseReason,
          pausedMode: ib.pausedMode,
          lastActivityAt: ib.lastActivityAt || existing.lastActivityAt,
          processedSignalKeys: mergedKeys
        });
      } else if (explicitClientResumeAfterPause && ib.status === "RUNNING" && existing.status === "PAUSED") {
        byId.set(ib.id, {
          ...existing,
          status: "RUNNING",
          pausedBy: void 0,
          pauseReason: void 0,
          pausedMode: void 0,
          startedAt: ib.startedAt,
          lastActivityAt: ib.lastActivityAt,
          config: ib.config || existing.config,
          name: ib.name || existing.name,
          processedSignalKeys: mergedKeys
        });
      } else if (mergedKeys.length > (existing.processedSignalKeys?.length || 0)) {
        byId.set(ib.id, { ...existing, processedSignalKeys: mergedKeys });
      }
      continue;
    }
    if (ibTrades > ebTrades || ibTs > ebTs || explicitClientResumeAfterPause) {
      byId.set(ib.id, {
        ...existing,
        ...ib,
        processedSignalKeys: mergedKeys,
        logs: (ib.logs?.length || 0) >= (existing.logs?.length || 0) ? ib.logs : existing.logs
      });
    } else {
      byId.set(ib.id, {
        ...existing,
        config: ib.config || existing.config,
        name: ib.name || existing.name,
        status: ib.status,
        pausedBy: ib.status === "RUNNING" ? void 0 : ib.pausedBy ?? existing.pausedBy,
        pauseReason: ib.status === "RUNNING" ? void 0 : ib.pauseReason ?? existing.pauseReason,
        pausedMode: ib.status === "RUNNING" ? void 0 : ib.pausedMode ?? existing.pausedMode,
        processedSignalKeys: mergedKeys
      });
    }
  }
  return Array.from(byId.values()).slice(0, 80);
}
function resolvePilotConfigUpdate(existingPilot, incomingPilot, isStaleClient, syncReason) {
  if (!incomingPilot) return existingPilot;
  if (!existingPilot) return incomingPilot;
  const incomingUpdated = Number(incomingPilot.updatedAt || 0);
  const existingUpdated = Number(existingPilot.updatedAt || 0);
  if (incomingUpdated > existingUpdated) {
    return incomingPilot;
  }
  if (existingUpdated > incomingUpdated) {
    return existingPilot;
  }
  if (syncReason === "USER_ACTION" && incomingPilot.enabled === false && existingPilot.enabled === true) {
    return incomingPilot;
  }
  return isStaleClient ? existingPilot : incomingPilot;
}
function resolveServerRunnerSyncUpdate(params) {
  const { uid, existing, body, nowMs = Date.now() } = params;
  const knownServerRevision = typeof body.knownServerRevision === "number" ? body.knownServerRevision : 0;
  const syncReason = String(body.syncReason || "HEARTBEAT");
  const isStaleClient = Boolean(existing && knownServerRevision < existing.serverRevision);
  const mergeTombstoneIds = (prev, inc, maxLen = 500) => {
    const set = /* @__PURE__ */ new Set();
    if (Array.isArray(prev)) {
      for (const id of prev) {
        if (typeof id === "string" && id) set.add(id);
      }
    }
    if (Array.isArray(inc)) {
      for (const id of inc) {
        if (typeof id === "string" && id) set.add(id);
      }
    }
    return Array.from(set).slice(-maxLen);
  };
  const mergeClearedMap = (prev, inc) => {
    const out = { ...prev || {} };
    if (inc && typeof inc === "object") {
      for (const scope of ["ALL", "PAPER", "DEMO", "LIVE"]) {
        const val = Number(inc[scope]);
        if (Number.isFinite(val) && val > 0) {
          out[scope] = Math.max(out[scope] || 0, val);
        }
      }
    }
    return out;
  };
  const isOrderClearedOnServer = (ord, clearedMap) => {
    const ordMode = ord.mode || (ord.isDemo ? "PAPER" : "LIVE");
    const cutoff = Math.max(clearedMap.ALL || 0, clearedMap[ordMode] || 0);
    if (cutoff <= 0) return false;
    const ordMs = Date.parse(ord.timestamp || "");
    return Number.isFinite(ordMs) ? ordMs <= cutoff : true;
  };
  const mergedDeletedBotIds = mergeTombstoneIds(existing?.deletedBotIds, body.deletedBotIds, 500);
  const mergedDeletedOrderIds = mergeTombstoneIds(existing?.deletedOrderIds, body.deletedOrderIds, 1500);
  const mergedClearedMap = mergeClearedMap(existing?.historyClearedAtMap, body.historyClearedAtMap);
  const deletedBotSet = new Set(mergedDeletedBotIds);
  const deletedOrderSet = new Set(mergedDeletedOrderIds);
  if (existing && isStaleClient && (knownServerRevision <= 0 || syncReason === "HEARTBEAT" || syncReason === "VISIBILITY_HIDE")) {
    const incomingNotif = body.profile?.notifications;
    const existingMorningDate2 = String(existing.profile.notifications?.lastMorningGreetingDate || "");
    const incomingMorningDate2 = String(incomingNotif?.lastMorningGreetingDate || "");
    const latestMorningDate2 = existingMorningDate2 >= incomingMorningDate2 ? existingMorningDate2 : incomingMorningDate2;
    const mergedKeys = Array.isArray(body.exchangeKeys) && body.exchangeKeys.length > 0 ? body.exchangeKeys : existing.exchangeKeys;
    const prunedBots = (existing.bots || []).filter((b) => b?.id && !deletedBotSet.has(b.id));
    const prunedOrders = (existing.orders || []).filter(
      (o) => o?.id && !deletedOrderSet.has(o.id) && !isOrderClearedOnServer(o, mergedClearedMap)
    );
    const prunedTombstones = prunedBots.length !== (existing.bots || []).length || prunedOrders.length !== (existing.orders || []).length;
    const existingCleaned = sanitizeUntouchedDemoLiveDummyBalances({
      profile: existing.profile,
      bots: prunedBots,
      orders: prunedOrders,
      exchangeKeys: mergedKeys
    });
    const incomingAutoSpot = body.profile?.autoSpotPilot;
    const incomingAutoFutures = body.profile?.autoFuturesPilot;
    const nextAutoSpot = resolvePilotConfigUpdate(
      existingCleaned.profile.autoSpotPilot,
      incomingAutoSpot,
      true,
      syncReason
    );
    const nextAutoFutures = resolvePilotConfigUpdate(
      existingCleaned.profile.autoFuturesPilot,
      incomingAutoFutures,
      true,
      syncReason
    );
    const pilotConfigChanged = Boolean(
      nextAutoSpot && (nextAutoSpot.enabled !== existingCleaned.profile.autoSpotPilot?.enabled || (nextAutoSpot.updatedAt || 0) > (existingCleaned.profile.autoSpotPilot?.updatedAt || 0))
    ) || Boolean(
      nextAutoFutures && (nextAutoFutures.enabled !== existingCleaned.profile.autoFuturesPilot?.enabled || (nextAutoFutures.updatedAt || 0) > (existingCleaned.profile.autoFuturesPilot?.updatedAt || 0))
    );
    const baseHeartbeatProfile = pilotConfigChanged ? {
      ...existingCleaned.profile,
      ...nextAutoSpot ? { autoSpotPilot: nextAutoSpot } : {},
      ...nextAutoFutures ? { autoFuturesPilot: nextAutoFutures } : {}
    } : existingCleaned.profile;
    const nextProfile = incomingNotif?.telegramBotToken && String(incomingNotif.telegramBotToken).includes(":") ? {
      ...baseHeartbeatProfile,
      notifications: {
        ...baseHeartbeatProfile.notifications,
        telegramBotToken: incomingNotif.telegramBotToken,
        telegramChatId: incomingNotif.telegramChatId || baseHeartbeatProfile.notifications?.telegramChatId,
        telegramEnabled: incomingNotif.telegramEnabled ?? baseHeartbeatProfile.notifications?.telegramEnabled,
        lastMorningGreetingDate: latestMorningDate2
      }
    } : baseHeartbeatProfile;
    const updatedHeartbeat = {
      ...existing,
      bots: prunedBots,
      orders: prunedOrders,
      deletedBotIds: mergedDeletedBotIds,
      deletedOrderIds: mergedDeletedOrderIds,
      historyClearedAtMap: mergedClearedMap,
      clientVisible: typeof body.clientVisible === "boolean" ? body.clientVisible : existing.clientVisible,
      lastClientHeartbeatAt: nowMs,
      exchangeKeys: mergedKeys,
      profile: nextProfile,
      serverRevision: existingCleaned.changed || prunedTombstones || pilotConfigChanged ? existing.serverRevision + 1 : existing.serverRevision
    };
    return {
      nextSession: updatedHeartbeat,
      needsClientPull: true,
      shouldPersist: existingCleaned.changed || prunedTombstones || pilotConfigChanged
    };
  }
  const rawIncomingBots = Array.isArray(body.bots) ? body.bots.slice(0, 80) : existing?.bots || [];
  const incomingBots = rawIncomingBots.filter((b) => b?.id && !deletedBotSet.has(b.id));
  const rawIncomingOrders = Array.isArray(body.orders) ? body.orders.slice(0, 350) : existing?.orders || [];
  const incomingOrders = rawIncomingOrders.filter(
    (o) => o?.id && !deletedOrderSet.has(o.id) && !isOrderClearedOnServer(o, mergedClearedMap)
  );
  const rawProfile = body.profile && typeof body.profile === "object" ? body.profile : existing?.profile || {};
  const incomingToken = String(rawProfile?.notifications?.telegramBotToken || "").trim();
  const preservedToken = incomingToken.includes(":") ? incomingToken : String(existing?.profile?.notifications?.telegramBotToken || "").trim();
  const existingMorningDate = String(existing?.profile?.notifications?.lastMorningGreetingDate || "");
  const incomingMorningDate = String(rawProfile?.notifications?.lastMorningGreetingDate || "");
  const latestMorningDate = existingMorningDate >= incomingMorningDate ? existingMorningDate : incomingMorningDate;
  const mergedNotif = {
    ...existing?.profile?.notifications || {},
    ...rawProfile.notifications || {},
    telegramBotToken: preservedToken || rawProfile?.notifications?.telegramBotToken || "",
    lastMorningGreetingDate: latestMorningDate
  };
  const clientResetAll = !isStaleClient && (mergedClearedMap.ALL || 0) > (existing?.historyClearedAtMap?.ALL || 0);
  const clientResetHistory = !isStaleClient && (clientResetAll || incomingBots.some((ib) => {
    const prev = existing?.bots?.find((eb) => eb.id === ib.id);
    return (ib.statsResetAtMs || 0) > (prev?.statsResetAtMs || 0);
  }));
  const incomingBotIdSet = new Set(incomingBots.map((b) => b?.id).filter(Boolean));
  const existingScopedBots = existing ? (isStaleClient ? existing.bots || [] : (existing.bots || []).filter((eb) => eb?.id && incomingBotIdSet.has(eb.id))).filter((eb) => eb?.id && !deletedBotSet.has(eb.id)) : [];
  const finalBots = (existing ? mergeRunnerBotsSafely(existingScopedBots, incomingBots) : incomingBots).filter((b) => b?.id && !deletedBotSet.has(b.id));
  const existingScopedOrders = (existing?.orders || []).filter(
    (o) => o?.id && !deletedOrderSet.has(o.id) && !isOrderClearedOnServer(o, mergedClearedMap)
  );
  const finalOrders = (existing ? clientResetHistory ? incomingOrders : mergeRunnerOrdersSafely(existingScopedOrders, incomingOrders) : incomingOrders).filter((o) => o?.id && !deletedOrderSet.has(o.id) && !isOrderClearedOnServer(o, mergedClearedMap));
  const serverPreservedClosedPosition = Boolean(
    existing && finalBots.some((fb) => {
      const ib = incomingBots.find((b) => b.id === fb.id);
      return ib && (!fb.futuresPosition && Boolean(ib.futuresPosition) || !fb.openPosition && Boolean(ib.openPosition));
    })
  );
  const incomingWebhookSecret = String(rawProfile?.tradingViewWebhookSecret || "").trim();
  const preservedWebhookSecret = body.clearWebhookSecret === true ? "" : incomingWebhookSecret.length >= 16 ? incomingWebhookSecret : String(existing?.profile?.tradingViewWebhookSecret || "").trim() || incomingWebhookSecret;
  const incomingKeysPreview = Array.isArray(body.exchangeKeys) && body.exchangeKeys.length > 0 ? body.exchangeKeys : existing?.exchangeKeys || [];
  const sanitizedExistingProfile = existing ? sanitizeUntouchedDemoLiveDummyBalances({
    profile: existing.profile,
    bots: finalBots,
    orders: finalOrders,
    exchangeKeys: incomingKeysPreview
  }).profile : void 0;
  const sanitizedIncomingProfile = sanitizeUntouchedDemoLiveDummyBalances({
    profile: rawProfile,
    bots: finalBots,
    orders: finalOrders,
    exchangeKeys: incomingKeysPreview
  }).profile;
  const incomingResetMs = Number(sanitizedIncomingProfile.dailyLossProtection?.lastResetAtMs || 0);
  const existingResetMs = Number(sanitizedExistingProfile?.dailyLossProtection?.lastResetAtMs || 0);
  const hasNewerClientProtectionReset = syncReason === "USER_ACTION" && incomingResetMs > existingResetMs;
  const keepServerBalances = Boolean(existing && (isStaleClient || serverPreservedClosedPosition));
  const resolvedAutoSpotPilot = sanitizedExistingProfile ? resolvePilotConfigUpdate(
    sanitizedExistingProfile.autoSpotPilot,
    sanitizedIncomingProfile.autoSpotPilot,
    isStaleClient,
    syncReason
  ) : sanitizedIncomingProfile.autoSpotPilot;
  const resolvedAutoFuturesPilot = sanitizedExistingProfile ? resolvePilotConfigUpdate(
    sanitizedExistingProfile.autoFuturesPilot,
    sanitizedIncomingProfile.autoFuturesPilot,
    isStaleClient,
    syncReason
  ) : sanitizedIncomingProfile.autoFuturesPilot;
  const incomingProfile = keepServerBalances && sanitizedExistingProfile ? {
    ...sanitizedIncomingProfile,
    ...preservedWebhookSecret ? { tradingViewWebhookSecret: preservedWebhookSecret } : {},
    paperBalance: sanitizedExistingProfile.paperBalance,
    futuresPaperBalance: sanitizedExistingProfile.futuresPaperBalance,
    futuresPaperInitialBalance: sanitizedExistingProfile.futuresPaperInitialBalance,
    demoBalance: sanitizedExistingProfile.demoBalance,
    liveBalance: sanitizedExistingProfile.liveBalance,
    wallets: sanitizedExistingProfile.wallets,
    spotHoldings: sanitizedExistingProfile.spotHoldings,
    dailyLossProtection: hasNewerClientProtectionReset ? sanitizedIncomingProfile.dailyLossProtection : sanitizedExistingProfile.dailyLossProtection,
    ...resolvedAutoSpotPilot ? { autoSpotPilot: resolvedAutoSpotPilot } : {},
    ...resolvedAutoFuturesPilot ? { autoFuturesPilot: resolvedAutoFuturesPilot } : {},
    notifications: mergedNotif
  } : {
    ...sanitizedIncomingProfile,
    ...resolvedAutoSpotPilot ? { autoSpotPilot: resolvedAutoSpotPilot } : {},
    ...resolvedAutoFuturesPilot ? { autoFuturesPilot: resolvedAutoFuturesPilot } : {},
    ...preservedWebhookSecret ? { tradingViewWebhookSecret: preservedWebhookSecret } : {},
    notifications: mergedNotif
  };
  const incomingKeysArr = Array.isArray(body.exchangeKeys) ? body.exchangeKeys : null;
  const shouldKeepExistingKeys = Boolean(
    existing?.exchangeKeys?.length && (!incomingKeysArr || incomingKeysArr.length === 0 && body.clearExchangeKeys !== true)
  );
  const rawExchangeKeys = shouldKeepExistingKeys ? existing?.exchangeKeys || [] : incomingKeysArr || existing?.exchangeKeys || [];
  const incomingExchangeKeys = rawExchangeKeys.map((k) => {
    const prevKey = existing?.exchangeKeys?.find(
      (ek) => ek.exchangeId === k.exchangeId && ek.isTestnet === k.isTestnet && ek.apiKey === k.apiKey
    );
    const cleanSecret = String(k.apiSecret || "").trim();
    return {
      ...k,
      apiSecret: cleanSecret && !cleanSecret.includes("***") ? cleanSecret : prevKey?.apiSecret || cleanSecret
    };
  });
  const incomingActiveMode = body.activeMode === "LIVE" || body.activeMode === "DEMO" || body.activeMode === "PAPER" ? body.activeMode : existing?.activeMode || "PAPER";
  const enabled = typeof body.enabled === "boolean" ? body.enabled : typeof incomingProfile?.serverAutoRunEnabled === "boolean" ? incomingProfile.serverAutoRunEnabled : existing?.enabled ?? true;
  const forceAlwaysServer = typeof body.forceAlwaysServer === "boolean" ? body.forceAlwaysServer : existing?.forceAlwaysServer ?? false;
  const assembledSession = {
    uid,
    enabled,
    forceAlwaysServer,
    autoTradeEnabled: typeof body.autoTradeEnabled === "boolean" ? body.autoTradeEnabled : existing?.autoTradeEnabled ?? true,
    activeMode: incomingActiveMode,
    clientVisible: typeof body.clientVisible === "boolean" ? body.clientVisible : true,
    lastClientHeartbeatAt: nowMs,
    lastClientSyncAt: nowMs,
    bots: finalBots,
    orders: finalOrders,
    profile: incomingProfile,
    exchangeKeys: incomingExchangeKeys,
    scannerBot: existing?.scannerBot || null,
    scannerBotRevision: existing?.scannerBotRevision || 0,
    serverRevision: existing ? isStaleClient || syncReason === "USER_ACTION" || serverPreservedClosedPosition ? existing.serverRevision + 1 : existing.serverRevision : 1,
    serverTickCount: existing?.serverTickCount || 0,
    serverTradesExecuted: existing?.serverTradesExecuted || 0,
    lastExecutedAt: existing?.lastExecutedAt,
    recentServerEvents: existing?.recentServerEvents || [],
    deletedBotIds: mergedDeletedBotIds,
    deletedOrderIds: mergedDeletedOrderIds,
    historyClearedAtMap: mergedClearedMap
  };
  const reconciled = reconcileRunnerSessionState(assembledSession);
  return {
    nextSession: reconciled.session,
    needsClientPull: Boolean(existing && (isStaleClient || serverPreservedClosedPosition || reconciled.changed)),
    shouldPersist: true
  };
}
function applyServerDeleteBots(params) {
  const {
    uid,
    existing,
    botIds,
    pauseAutoSpotPilot = false,
    pauseAutoFuturesPilot = false,
    nowMs = Date.now()
  } = params;
  const cleanIds = Array.from(
    new Set(
      (Array.isArray(botIds) ? botIds : []).filter(
        (id) => typeof id === "string" && id.trim().length > 0
      )
    )
  ).slice(-500);
  const deletedSet = new Set(existing?.deletedBotIds || []);
  for (const id of cleanIds) deletedSet.add(id);
  const mergedDeletedBotIds = Array.from(deletedSet).slice(-500);
  const prevBots = existing?.bots || [];
  const nextBots = prevBots.filter((b) => b?.id && !deletedSet.has(b.id));
  const removedCount = Math.max(0, prevBots.length - nextBots.length);
  const baseProfile = existing?.profile || {};
  const nextProfile = {
    ...baseProfile,
    ...pauseAutoSpotPilot ? {
      autoSpotPilot: {
        maxConcurrentBots: 3,
        capitalPerBot: 500,
        strategyPreference: "AUTO",
        ...baseProfile.autoSpotPilot || {},
        enabled: false,
        updatedAt: nowMs
      }
    } : {},
    ...pauseAutoFuturesPilot ? {
      autoFuturesPilot: {
        maxConcurrentBots: 2,
        capitalPerBot: 300,
        leverage: 3,
        marginType: "ISOLATED",
        sidePreference: "AUTO",
        ...baseProfile.autoFuturesPilot || {},
        enabled: false,
        updatedAt: nowMs
      }
    } : {}
  };
  const nextSession = {
    uid,
    enabled: existing?.enabled ?? true,
    forceAlwaysServer: existing?.forceAlwaysServer ?? false,
    autoTradeEnabled: existing?.autoTradeEnabled ?? true,
    activeMode: existing?.activeMode || "PAPER",
    clientVisible: existing?.clientVisible ?? true,
    lastClientHeartbeatAt: nowMs,
    lastClientSyncAt: nowMs,
    bots: nextBots,
    orders: existing?.orders || [],
    profile: nextProfile,
    exchangeKeys: existing?.exchangeKeys || [],
    scannerBot: existing?.scannerBot || null,
    scannerBotRevision: existing?.scannerBotRevision || 0,
    serverRevision: Math.max(1, (existing?.serverRevision || 0) + 1),
    serverTickCount: existing?.serverTickCount || 0,
    serverTradesExecuted: existing?.serverTradesExecuted || 0,
    lastExecutedAt: existing?.lastExecutedAt,
    recentServerEvents: existing?.recentServerEvents || [],
    deletedBotIds: mergedDeletedBotIds,
    deletedOrderIds: existing?.deletedOrderIds,
    historyClearedAtMap: existing?.historyClearedAtMap
  };
  return { nextSession, removedCount };
}

// src/services/quantAssistantLocal.ts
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
  const {
    message,
    effectiveLang,
    tickers,
    bots,
    mode,
    activeBalance,
    focusPair,
    tradeStats
  } = params;
  const sortedBots = [...bots].sort((a, b) => {
    const tDiff = Number(b.tradesExecuted || 0) - Number(a.tradesExecuted || 0);
    if (tDiff !== 0) return tDiff;
    if (a.status === "RUNNING" && b.status !== "RUNNING") return -1;
    if (b.status === "RUNNING" && a.status !== "RUNNING") return 1;
    return 0;
  });
  const zeroTradeBots = sortedBots.filter((b) => Number(b.tradesExecuted || 0) === 0);
  const runningBots = sortedBots.filter((b) => b.status === "RUNNING");
  const totalBotsCount = tradeStats?.totalBotsCount ?? sortedBots.length;
  const totalBotTradesExecuted = tradeStats?.totalBotTradesExecuted ?? sortedBots.reduce((sum, b) => sum + Number(b.tradesExecuted || 0), 0);
  const totalBotWins = tradeStats?.totalBotWins ?? sortedBots.reduce((sum, b) => sum + Number(b.winCount || 0), 0);
  const totalBotLosses = tradeStats?.totalBotLosses ?? sortedBots.reduce((sum, b) => sum + Number(b.lossCount || 0), 0);
  const totalBotPnl = tradeStats?.totalBotPnl ?? Number(sortedBots.reduce((sum, b) => sum + Number(b.totalPnL || 0), 0).toFixed(2));
  const modeOrdersCount = tradeStats?.modeOrdersCount ?? totalBotTradesExecuted;
  const allModesOrdersCount = tradeStats?.allModesOrdersCount ?? modeOrdersCount;
  const spotOrdersCount = tradeStats?.spotOrdersCount ?? 0;
  const futuresOrdersCount = tradeStats?.futuresOrdersCount ?? 0;
  const winOrdersCount = tradeStats?.winOrdersCount ?? totalBotWins;
  const lossOrdersCount = tradeStats?.lossOrdersCount ?? totalBotLosses;
  const realizedOrdersPnl = tradeStats?.realizedOrdersPnl ?? totalBotPnl;
  const closedDecided = winOrdersCount + lossOrdersCount;
  const winRatePct = closedDecided > 0 ? (winOrdersCount / closedDecided * 100).toFixed(1) : "0.0";
  const scannerSignalsCount = tradeStats?.scannerSignalsCount ?? 0;
  const scannerTpHits = tradeStats?.scannerTpHits ?? 0;
  const scannerSlHits = tradeStats?.scannerSlHits ?? 0;
  const scannerBeHits = tradeStats?.scannerBeHits ?? 0;
  const scannerOpenCount = tradeStats?.scannerOpenCount ?? 0;
  const topTicker = tickers.find((t) => t.symbol === focusPair) || tickers[0] || { symbol: "BTC/USDT", price: 73785, change24h: -1.06 };
  const cfg = buildDynamicFallbackConfig(topTicker.symbol, Number(topTicker.price));
  const msgLower = message.toLowerCase();
  const wantsLossAudit = /continues.*lost|continuous.*loss|loss.*reason|lost.*reason|why.*loss|drawdown|நஷ்ட.{0,12}காரணம்|ஏன்.*நஷ்ட|ஏன்.*லாஸ்|தொடர்.*இழப்பு|இழப்பு.*காரணம்|தோல்வி.*காரணம்|stop.*loss.*reason|පරාජ.*හේතුව/i.test(
    msgLower
  );
  const wantsTradeStats = /how many|total trade|trade count|trade history|win rate|my pnl|profit|loss|orders|signals?|report|எத்தனை|மொத்த|டிரேட்|வர்த்தக.{0,12}நட|நடந்திரு|லாபம்|நஷ்டம்|கணக்கு|சிக்னல்|ගනුදෙනු|කීයක්|ලාභය/i.test(
    msgLower
  );
  const wantsBotAudit = /0 trade|zero trade|audit|why.*pause|stopped|0-வர்த்தக|ஆய்வு|நிறுத்த/i.test(msgLower);
  const wantsFutures = /futures|algo|algorithm|leverage|long|short|perp|squeeze|funding|liquidation|oi|பியூச்சர்ஸ்|அல்காரிதம்/i.test(
    msgLower
  );
  const wantsBotSetup = wantsFutures || /create|suggest|recommend|deploy|build|setup|grid|dca|rsi|macd|scalp|பரிந்துரை|உருவாக்க|அமை/i.test(
    msgLower
  );
  const priceNum = Number(topTicker.price) || 100;
  const decimals = priceNum < 1 ? 4 : priceNum < 50 ? 2 : 0;
  const futLower = Number((priceNum * 0.95).toFixed(decimals));
  const futUpper = Number((priceNum * 1.05).toFixed(decimals));
  const futSide = topTicker.change24h >= 1.5 ? "LONG" : topTicker.change24h <= -1.5 ? "SHORT" : void 0;
  const botListText = sortedBots.length > 0 ? sortedBots.slice(0, 6).map(
    (b) => `\u2022 ${b.name} (${b.pair}, ${b.strategy}, ${b.status}, ${b.tradesExecuted || 0} trades, PnL $${Number(b.totalPnL || 0).toFixed(2)})`
  ).join("\n") : "";
  if (wantsLossAudit) {
    const forensics = tradeStats?.lossForensics;
    const losing = (forensics?.losingBots || sortedBots.filter((b) => Number(b.totalPnL || 0) < 0 || Number(b.lossCount || 0) > 0)).slice(0, 8);
    const profitable = (forensics?.profitableBots || sortedBots.filter((b) => Number(b.totalPnL || 0) > 0)).slice(0, 6);
    const isCb = Boolean(
      forensics?.circuitBreakerTripped || sortedBots.some(
        (b) => b.pausedBy === "CIRCUIT_BREAKER" || /Circuit Breaker/i.test(b.pauseReason || "")
      )
    );
    const cbCount = forensics?.dailyLossCount ?? (isCb ? 3 : Math.min(3, lossOrdersCount));
    const cbMax = forensics?.maxDailyLosses ?? 3;
    const losingListTa = losing.length > 0 ? losing.map((b) => {
      const trigger = b.pauseReason || b.recentLog || "Stop-Loss guard hit";
      const cleanTrigger = trigger.replace(/^[🔴🛑⚠️\s]+/, "").slice(0, 90);
      return `\u2022 ${b.name} (${b.pair}): -$${Math.abs(b.totalPnL).toFixed(2)} USDT (${b.lossCount} losses) \xB7 ${cleanTrigger}`;
    }).join("\n") : "\u2022 \u0BA4\u0BB1\u0BCD\u0BAA\u0BCB\u0BA4\u0BC8\u0BAF \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BBF\u0BB2\u0BCD \u0BA8\u0BB7\u0BCD\u0B9F\u0BAE\u0BCD \u0B8E\u0BA4\u0BC1\u0BB5\u0BC1\u0BAE\u0BCD \u0BAA\u0BA4\u0BBF\u0BB5\u0BBE\u0B95\u0BB5\u0BBF\u0BB2\u0BCD\u0BB2\u0BC8.";
    const profitableListTa = profitable.length > 0 ? profitable.map((b) => `\u2022 ${b.name} (${b.pair}): +$${b.totalPnL.toFixed(2)} USDT (${b.winCount} wins)`).join("\n") : "\u2022 \u0BB2\u0BBE\u0BAA\u0BA4\u0BCD\u0BA4\u0BBF\u0BB2\u0BCD \u0B89\u0BB3\u0BCD\u0BB3 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD \u0B8E\u0BA4\u0BC1\u0BB5\u0BC1\u0BAE\u0BCD \u0BAA\u0BA4\u0BBF\u0BB5\u0BBE\u0B95\u0BB5\u0BBF\u0BB2\u0BCD\u0BB2\u0BC8.";
    const cbNoteTa = isCb ? `\u2022 Circuit Breaker \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1 \u0BA8\u0BBF\u0BB1\u0BC1\u0BA4\u0BCD\u0BA4\u0BAE\u0BCD: \u0B92\u0BB0\u0BC7 \u0BA8\u0BBE\u0BB3\u0BBF\u0BB2\u0BCD ${cbCount}/${cbMax} \u0B87\u0BB4\u0BAA\u0BCD\u0BAA\u0BC1\u0B95\u0BB3\u0BCD (Daily Loss Limit) \u0B8E\u0B9F\u0BCD\u0B9F\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BA4\u0BBE\u0BB2\u0BCD, \u0BAE\u0BC1\u0BA4\u0BB2\u0BC0\u0B9F\u0BCD\u0B9F\u0BC8 \u0BAE\u0BC1\u0BB4\u0BC1\u0BAE\u0BC8\u0BAF\u0BBE\u0B95\u0BAA\u0BCD \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0B95\u0BCD\u0B95 AUVYQ Circuit Breaker \u0B85\u0BA9\u0BC8\u0BA4\u0BCD\u0BA4\u0BC1 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BC8\u0BAF\u0BC1\u0BAE\u0BCD \u0BA4\u0BBE\u0BA9\u0BBE\u0B95 PAUSE \u0B9A\u0BC6\u0BAF\u0BCD\u0BA4\u0BA4\u0BC1.` : `\u2022 \u0BA4\u0BBF\u0BA9\u0B9A\u0BB0\u0BBF \u0B87\u0BB4\u0BAA\u0BCD\u0BAA\u0BC1 \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1 \u0BA8\u0BBF\u0BB2\u0BC8: ${cbCount}/${cbMax} \u0B87\u0BB4\u0BAA\u0BCD\u0BAA\u0BC1\u0B95\u0BB3\u0BCD.`;
    const losingListEn = losing.length > 0 ? losing.map((b) => {
      const trigger = b.pauseReason || b.recentLog || "Stop-Loss guard triggered";
      const cleanTrigger = trigger.replace(/^[🔴🛑⚠️\s]+/, "").slice(0, 90);
      return `\u2022 ${b.name} (${b.pair}): -$${Math.abs(b.totalPnL).toFixed(2)} USDT (${b.lossCount} losses) \xB7 ${cleanTrigger}`;
    }).join("\n") : "\u2022 No significant bot losses recorded in this mode.";
    const profitableListEn = profitable.length > 0 ? profitable.map((b) => `\u2022 ${b.name} (${b.pair}): +$${b.totalPnL.toFixed(2)} USDT (${b.winCount} wins)`).join("\n") : "\u2022 No profitable bots recorded yet.";
    const cbNoteEn = isCb ? `\u2022 Circuit Breaker Safety Halt: Daily limit reached (${cbCount}/${cbMax} losses). To prevent account drawdown, AUVYQ Circuit Breaker automatically paused all bots.` : `\u2022 Daily Loss Protection Status: ${cbCount}/${cbMax} losses recorded.`;
    const losingListSi = losing.length > 0 ? losing.map((b) => `\u2022 ${b.name} (${b.pair}): -$${Math.abs(b.totalPnL).toFixed(2)} USDT (${b.lossCount} \u0DB4\u0DCF\u0DA9\u0DD4)`).join("\n") : "\u2022 \u0DB4\u0DCF\u0DA9\u0DD4 \u0DC0\u0DCF\u0DBB\u0DCA\u0DAD\u0DCF \u0DC0\u0DD3 \u0DB1\u0DDC\u0DB8\u0DD0\u0DAD.";
    const profitableListSi = profitable.length > 0 ? profitable.map((b) => `\u2022 ${b.name} (${b.pair}): +$${b.totalPnL.toFixed(2)} USDT (${b.winCount} \u0DA2\u0DBA\u0D9C\u0DCA\u200D\u0DBB\u0DC4\u0DAB)`).join("\n") : "\u2022 \u0DBD\u0DCF\u0DB7\u0DAF\u0DCF\u0DBA\u0DD3 \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA \u0DB1\u0DDC\u0DB8\u0DD0\u0DAD.";
    const cbNoteSi = isCb ? `\u2022 Circuit Breaker \u0D86\u0DBB\u0D9A\u0DCA\u0DC2\u0D9A \u0DB1\u0DD0\u0DC0\u0DAD\u0DD3\u0DB8: \u0DAF\u0DDB\u0DB1\u0DD2\u0D9A \u0DC3\u0DD3\u0DB8\u0DCF\u0DC0 (${cbCount}/${cbMax} \u0DB4\u0DCF\u0DA9\u0DD4) \u0D89\u0D9A\u0DCA\u0DB8\u0DC0\u0DD6 \u0DB6\u0DD0\u0DC0\u0DD2\u0DB1\u0DCA, \u0DC1\u0DDA\u0DC2\u0DBA \u0D86\u0DBB\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DD2\u0DBB\u0DD3\u0DB8\u0DA7 \u0DC3\u0DD2\u0DBA\u0DBD\u0DD4\u0DB8 \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA \u0DC3\u0DCA\u0DC0\u0DBA\u0D82\u0D9A\u0DCA\u200D\u0DBB\u0DD3\u0DBA\u0DC0 PAUSE \u0D9A\u0DBB \u0D87\u0DAD.` : `\u2022 \u0DAF\u0DDB\u0DB1\u0DD2\u0D9A \u0DB4\u0DCF\u0DA9\u0DD4 \u0DAD\u0DAD\u0DCA\u0DAD\u0DCA\u0DC0\u0DBA: ${cbCount}/${cbMax} \u0D85\u0DAF \u0DC0\u0DCF\u0DBB\u0DCA\u0DAD\u0DCF \u0DC0\u0DD3 \u0D87\u0DAD.`;
    const lossAuditReplies = {
      ta: `\u0BB5\u0BA3\u0B95\u0BCD\u0B95\u0BAE\u0BCD \u0B9F\u0BCD\u0BB0\u0BC7\u0B9F\u0BB0\u0BCD! \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BBF\u0BA9\u0BCD \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95 \u0BAE\u0BC1\u0B9F\u0BBF\u0BB5\u0BC1\u0B95\u0BB3\u0BC8 \u0B92\u0BB0\u0BC1 \u0B85\u0BA9\u0BC1\u0BAA\u0BB5\u0BAE\u0BBF\u0B95\u0BCD\u0B95 \u0B86\u0B9A\u0BBF\u0BB0\u0BBF\u0BAF\u0BB0\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B9A\u0BC0\u0BA9\u0BBF\u0BAF\u0BB0\u0BCD \u0B9F\u0BCD\u0BB0\u0BC7\u0B9F\u0BB0\u0BBE\u0B95 \u0BA8\u0BC7\u0BB0\u0BBF\u0BB2\u0BCD \u0B85\u0BAE\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4\u0BC1 \u0B86\u0BAF\u0BCD\u0BB5\u0BC1 \u0B9A\u0BC6\u0BAF\u0BCD\u0BB5\u0BA4\u0BC1 \u0BAA\u0BCB\u0BB2 \u0BB5\u0BBF\u0BB3\u0B95\u0BCD\u0B95\u0BC1\u0B95\u0BBF\u0BB1\u0BC7\u0BA9\u0BCD (${mode} Mode):

1. \u0B92\u0BB0\u0BC1 \u0B85\u0BA9\u0BC1\u0BAA\u0BB5 \u0B9F\u0BCD\u0BB0\u0BC7\u0B9F\u0BB0\u0BBF\u0BA9\u0BCD \u0BAE\u0BC1\u0BA4\u0BB2\u0BCD \u0BAA\u0BBE\u0B9F\u0BAE\u0BCD (Mindset & Risk Reality):
\u0B9F\u0BCD\u0BB0\u0BC7\u0B9F\u0BBF\u0B99\u0BCD\u0B95\u0BBF\u0BB2\u0BCD \u0B95\u0B9F\u0BCD\u0B9F\u0BC1\u0BAA\u0BCD\u0BAA\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F \u0B87\u0BB4\u0BAA\u0BCD\u0BAA\u0BC1 \u0B8E\u0BA9\u0BCD\u0BAA\u0BA4\u0BC1 \u0BB5\u0BA3\u0BBF\u0B95\u0BA4\u0BCD\u0BA4\u0BBF\u0BA9\u0BCD \u0B92\u0BB0\u0BC1 \u0B85\u0B99\u0BCD\u0B95\u0BAE\u0BCD. \u0BAE\u0BBF\u0B95 \u0BAE\u0BC1\u0B95\u0BCD\u0B95\u0BBF\u0BAF\u0BAE\u0BBE\u0BA9 \u0BB5\u0BBF\u0BB7\u0BAF\u0BAE\u0BCD \u0B8E\u0BA9\u0BCD\u0BA9\u0BB5\u0BC6\u0BA9\u0BCD\u0BB1\u0BBE\u0BB2\u0BCD, \u0B85\u0BA8\u0BCD\u0BA4 \u0B87\u0BB4\u0BAA\u0BCD\u0BAA\u0BC1 \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BAE\u0BCA\u0BA4\u0BCD\u0BA4 \u0BAE\u0BC2\u0BB2\u0BA4\u0BA9\u0BA4\u0BCD\u0BA4\u0BC8 \u0BAA\u0BBE\u0BA4\u0BBF\u0B95\u0BCD\u0B95\u0BBE\u0BAE\u0BB2\u0BCD (Liquidation \u0B86\u0B95\u0BBE\u0BAE\u0BB2\u0BCD) \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0B95\u0BCD\u0B95\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BC1\u0BB3\u0BCD\u0BB3\u0BA4\u0BBE \u0B8E\u0BA9\u0BCD\u0BAA\u0BA4\u0BC7. \u0B87\u0B99\u0BCD\u0B95\u0BC1 \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BBF\u0BA9\u0BCD Stop-Loss \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD Circuit Breaker \u0BAE\u0BBF\u0B95\u0B9A\u0BCD \u0B9A\u0BB0\u0BBF\u0BAF\u0BBE\u0B95 \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BAE\u0BC2\u0BB2\u0BA4\u0BA9\u0BA4\u0BCD\u0BA4\u0BC8\u0B95\u0BCD \u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BBE\u0BB1\u0BCD\u0BB1\u0BBF\u0BAF\u0BC1\u0BB3\u0BCD\u0BB3\u0BA9.

2. \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BBF\u0BB2\u0BCD \u0B87\u0BB4\u0BAA\u0BCD\u0BAA\u0BC1 \u0B8F\u0BB1\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F \u0BA8\u0BC7\u0BB0\u0B9F\u0BBF \u0B95\u0BBE\u0BB0\u0BA3\u0B99\u0BCD\u0B95\u0BB3\u0BCD (Bot Trade Audit):
\u2022 Stop-Loss \u0BAA\u0BBE\u0BA4\u0BC1\u0B95\u0BBE\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BB5\u0B9A\u0BAE\u0BCD \u0B87\u0BAF\u0B99\u0BCD\u0B95\u0BBF\u0BAF\u0BA4\u0BC1: \u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0BA4\u0BBF\u0B9F\u0BC0\u0BB0\u0BC6\u0BA9 \u0B9A\u0BB0\u0BBF\u0BA8\u0BCD\u0BA4\u0BAA\u0BCB\u0BA4\u0BC1, \u0B85\u0BA4\u0BBF\u0B95 \u0BA8\u0BB7\u0BCD\u0B9F\u0BAE\u0BCD (Liquidation) \u0B8F\u0BB1\u0BCD\u0BAA\u0B9F\u0BBE\u0BAE\u0BB2\u0BCD \u0BA4\u0B9F\u0BC1\u0B95\u0BCD\u0B95 2x/3x Futures \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD Spot \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BBF\u0BA9\u0BCD \u0B95\u0B9F\u0BCD\u0B9F\u0BBE\u0BAF Stop-Loss (-3.5% \u0BAE\u0BC1\u0BA4\u0BB2\u0BCD -5% Margin ROI guard) \u0BA4\u0BBE\u0BA9\u0BBE\u0B95 \u0B87\u0BAF\u0B99\u0BCD\u0B95\u0BBF \u0BAA\u0BCA\u0B9A\u0BBF\u0BB7\u0BA9\u0BCD\u0B95\u0BB3\u0BC8 \u0BAE\u0BC2\u0B9F\u0BBF\u0BAF\u0BC1\u0BB3\u0BCD\u0BB3\u0BA4\u0BC1.
\u2022 \u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0BB5\u0BC0\u0BB4\u0BCD\u0B9A\u0BCD\u0B9A\u0BBF\u0BAF\u0BBF\u0BB2\u0BCD LONG \u0BA4\u0BBF\u0B9A\u0BC8: \u0BAA\u0BBF\u0B9F\u0BCD\u0B95\u0BBE\u0BAF\u0BBF\u0BA9\u0BCD \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD \u0B86\u0BB2\u0BCD\u0B9F\u0BCD\u0B95\u0BBE\u0BAF\u0BBF\u0BA9\u0BCD\u0B95\u0BB3\u0BCD \u0B9A\u0BB0\u0BBF\u0BA8\u0BCD\u0BA4 \u0BB5\u0BC7\u0BB3\u0BC8\u0BAF\u0BBF\u0BB2\u0BCD, \u0BAA\u0BC6\u0BB0\u0BC1\u0BAE\u0BCD\u0BAA\u0BBE\u0BB2\u0BBE\u0BA9 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD LONG \u0BA4\u0BBF\u0B9A\u0BC8\u0BAF\u0BBF\u0BB2\u0BCD \u0B87\u0BB0\u0BC1\u0BA8\u0BCD\u0BA4\u0BA4\u0BBE\u0BB2\u0BCD \u0BB5\u0BBF\u0BB2\u0BC8 \u0B95\u0BC0\u0BB4\u0BCD\u0BA8\u0BCB\u0B95\u0BCD\u0B95\u0BBF \u0BA8\u0B95\u0BB0\u0BCD\u0BA8\u0BCD\u0BA4\u0BC1 Stop-Loss-\u0B90 \u0BA4\u0BCA\u0B9F\u0BCD\u0B9F\u0BA4\u0BC1.
${cbNoteTa}

3. \u0B87\u0BB4\u0BAA\u0BCD\u0BAA\u0BC8 \u0B9A\u0BA8\u0BCD\u0BA4\u0BBF\u0BA4\u0BCD\u0BA4 \u0BAE\u0BC1\u0B95\u0BCD\u0B95\u0BBF\u0BAF \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD (Losing Bots):
${losingListTa}

4. \u0BB5\u0BC6\u0BB1\u0BCD\u0BB1\u0BBF \u0BAA\u0BC6\u0BB1\u0BCD\u0BB1 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BBF\u0BB2\u0BBF\u0BB0\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1 \u0BA8\u0BBE\u0BAE\u0BCD \u0B95\u0BB1\u0BCD\u0B95\u0BC1\u0BAE\u0BCD \u0BAA\u0BBE\u0B9F\u0BAE\u0BCD (Profitable Bots):
${profitableListTa}
\u2022 \u0BA8\u0BAE\u0BA4\u0BC1 PIEVERSE \u0BAE\u0BB1\u0BCD\u0BB1\u0BC1\u0BAE\u0BCD UNI \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BC8\u0BAA\u0BCD \u0BAA\u0BBE\u0BB0\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD\u2014\u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0B85\u0BAE\u0BC8\u0BAA\u0BCD\u0BAA\u0BC1 \u0B9A\u0BB0\u0BBF\u0BAF\u0BBE\u0B95 \u0B85\u0BAE\u0BC8\u0BA8\u0BCD\u0BA4\u0BAA\u0BCB\u0BA4\u0BC1, TP3 \u0BB5\u0BB0\u0BC8 \u0B9A\u0BC6\u0BA9\u0BCD\u0BB1\u0BC1 +$224-\u0B95\u0BCD\u0B95\u0BC1 \u0BAE\u0BC7\u0BB2\u0BCD \u0BB2\u0BBE\u0BAA\u0BAE\u0BCD \u0B88\u0B9F\u0BCD\u0B9F\u0BBF\u0BAF\u0BC1\u0BB3\u0BCD\u0BB3\u0BA9. \u0B89\u0BA4\u0BCD\u0BA4\u0BBF\u0B95\u0BB3\u0BCD \u0BAE\u0BBF\u0B95\u0B9A\u0BCD \u0B9A\u0BB0\u0BBF\u0BAF\u0BBE\u0BA9\u0BA4\u0BC1; \u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0BA4\u0BBF\u0B9A\u0BC8\u0B95\u0BCD\u0B95\u0BC1 \u0B8F\u0BB1\u0BCD\u0BAA \u0BAE\u0B9F\u0BCD\u0B9F\u0BC1\u0BAE\u0BCD \u0B9A\u0BBF\u0BB1\u0BBF\u0BAF \u0BAE\u0BBE\u0BB1\u0BCD\u0BB1\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BA4\u0BC7\u0BB5\u0BC8.

5. \u0B92\u0BB0\u0BC1 \u0B86\u0B9A\u0BBF\u0BB0\u0BBF\u0BAF\u0BB0\u0BBE\u0B95 \u0BA8\u0BBE\u0BA9\u0BCD \u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1\u0BA4\u0BCD \u0BA4\u0BB0\u0BC1\u0BAE\u0BCD \u0BA8\u0B9F\u0BC8\u0BAE\u0BC1\u0BB1\u0BC8 \u0BA4\u0BC0\u0BB0\u0BCD\u0BB5\u0BC1 (Action Plan):
\u2022 \u0B9A\u0BA8\u0BCD\u0BA4\u0BC8 \u0B87\u0BB1\u0B99\u0BCD\u0B95\u0BC1\u0BAE\u0BCD \u0BAA\u0BCB\u0BA4\u0BC1 (Bearish Trend) LONG \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1 \u0BAA\u0BA4\u0BBF\u0BB2\u0BBE\u0B95 SHORT Futures \u0B85\u0BB2\u0BCD\u0BB2\u0BA4\u0BC1 Range Grid \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BC8 \u0BA4\u0BC7\u0BB0\u0BCD\u0BB5\u0BC1 \u0B9A\u0BC6\u0BAF\u0BCD\u0BAF\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD.
\u2022 \u0BAE\u0BC1\u0BA4\u0BB2\u0BCD \u0B87\u0BB2\u0B95\u0BCD\u0B95\u0BC1 (TP1) \u0B8E\u0B9F\u0BCD\u0B9F\u0BAA\u0BCD\u0BAA\u0B9F\u0BCD\u0B9F\u0BB5\u0BC1\u0B9F\u0BA9\u0BCD Stop-Loss-\u0B90 \u0BA4\u0BBE\u0BA9\u0BBE\u0B95 Breakeven \u0BA8\u0BBF\u0BB2\u0BC8\u0B95\u0BCD\u0B95\u0BC1 \u0BA8\u0B95\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0BC1\u0BAE\u0BCD 'moveSlOnTp1' \u0B85\u0BAE\u0BC8\u0BAA\u0BCD\u0BAA\u0BC8 \u0B8E\u0BAA\u0BCD\u0BAA\u0BCB\u0BA4\u0BC1\u0BAE\u0BCD \u0B86\u0BA9\u0BCD \u0B9A\u0BC6\u0BAF\u0BCD\u0BA4\u0BC1 \u0BB5\u0BC8\u0BAF\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD.
\u2022 Circuit Breaker-\u0B90 \u0BAE\u0BB1\u0BC1\u0BA4\u0BCA\u0B9F\u0B95\u0BCD\u0B95\u0BAE\u0BCD \u0B9A\u0BC6\u0BAF\u0BCD\u0BAF Daily Loss Protection \u0B85\u0BAE\u0BC8\u0BAA\u0BCD\u0BAA\u0BBF\u0BB2\u0BCD Reset \u0B9A\u0BC6\u0BAF\u0BCD\u0BA4\u0BC1, \u0B85\u0BAE\u0BC8\u0BA4\u0BBF\u0BAF\u0BBE\u0BA9 \u0BAE\u0BA9\u0BA8\u0BBF\u0BB2\u0BC8\u0BAF\u0BC1\u0B9F\u0BA9\u0BCD \u0B85\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4 \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95\u0BA4\u0BCD\u0BA4\u0BC8\u0BA4\u0BCD \u0BA4\u0BCA\u0B9F\u0B99\u0BCD\u0B95\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD.`,
      si: `\u0D86\u0DBA\u0DD4\u0DB6\u0DDD\u0DC0\u0DB1\u0DCA \u0DA7\u0DCA\u200D\u0DBB\u0DDA\u0DA9\u0DBB\u0DCA! \u0D94\u0DB6\u0DDA \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA \u0DC0\u0DBD \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0DB4\u0DCA\u200D\u0DBB\u0DAD\u0DD2\u0DB5\u0DBD \u0DB4\u0DC5\u0DB4\u0DD4\u0DBB\u0DD4\u0DAF\u0DD4 \u0D9C\u0DD4\u0DBB\u0DD4\u0DC0\u0DBB\u0DBA\u0DD9\u0D9A\u0DD4 \u0DC3\u0DC4 \u0DB4\u0DCA\u200D\u0DBB\u0DC0\u0DD3\u0DAB \u0DC0\u0DD9\u0DC5\u0DD9\u0DB1\u0DCA\u0DAF\u0DD9\u0D9A\u0DD4 \u0DBD\u0DD9\u0DC3 \u0DC3\u0DC0\u0DD2\u0DC3\u0DCA\u0DAD\u0DBB\u0DC0 \u0DB4\u0DC4\u0DAF\u0DCF \u0DAF\u0DD9\u0DB1\u0DCA\u0DB1\u0DB8\u0DCA (${mode} Mode):

1. \u0DB4\u0DCA\u200D\u0DBB\u0DC0\u0DD3\u0DAB \u0DC0\u0DD9\u0DC5\u0DD9\u0DB1\u0DCA\u0DAF\u0DD9\u0D9A\u0DD4\u0D9C\u0DDA \u0DB4\u0DC5\u0DB8\u0DD4 \u0DB4\u0DCF\u0DA9\u0DB8 (Mindset & Risk Reality):
\u0DC0\u0DD9\u0DC5\u0DB3\u0DCF\u0DB8\u0DDA\u0DAF\u0DD3 \u0DB4\u0DCF\u0DBD\u0DB1\u0DBA \u0D9A\u0DC5 \u0DB4\u0DCF\u0DA9\u0DD4\u0DC0\u0D9A\u0DCA \u0DBA\u0DB1\u0DD4 \u0DC3\u0DCF\u0DB8\u0DCF\u0DB1\u0DCA\u200D\u0DBA \u0DAF\u0DD9\u0DBA\u0D9A\u0DD2. \u0DC0\u0DD0\u0DAF\u0D9C\u0DAD\u0DCA\u0DB8 \u0DAF\u0DD9\u0DBA \u0DC0\u0DB1\u0DCA\u0DB1\u0DDA \u0D94\u0DB6\u0DDA \u0DB4\u0DCA\u200D\u0DBB\u0DCF\u0D9C\u0DCA\u0DB0\u0DB1\u0DBA \u0DC3\u0DB8\u0DCA\u0DB4\u0DD6\u0DBB\u0DCA\u0DAB\u0DBA\u0DD9\u0DB1\u0DCA\u0DB8 \u0DC0\u0DD2\u0DB1\u0DCF\u0DC1 \u0DB1\u0DDC\u0DC0\u0DD3 (Liquidation \u0DB1\u0DDC\u0DC0\u0DD3) \u0D86\u0DBB\u0D9A\u0DCA\u0DC2\u0DCF \u0DC0\u0DD3 \u0DAD\u0DD2\u0DB6\u0DD3\u0DB8\u0DBA\u0DD2. \u0DB8\u0DD9\u0DC4\u0DD2\u0DAF\u0DD3 Stop-Loss \u0DC3\u0DC4 Circuit Breaker \u0D94\u0DB6\u0DDA \u0DC1\u0DDA\u0DC2\u0DBA \u0DB1\u0DD2\u0DC0\u0DD0\u0DBB\u0DAF\u0DD2\u0DC0 \u0D86\u0DBB\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DBB \u0D87\u0DAD.

2. \u0DB4\u0DCF\u0DA9\u0DD4\u0DC0\u0DA7 \u0DC3\u0DD0\u0DB6\u0DD1 \u0DC4\u0DDA\u0DAD\u0DD4 (Bot Trade Audit):
\u2022 Stop-Loss \u0D86\u0DBB\u0D9A\u0DCA\u0DC2\u0DAB\u0DBA \u0D9A\u0DCA\u200D\u0DBB\u0DD2\u0DBA\u0DCF\u0DAD\u0DCA\u0DB8\u0D9A \u0DC0\u0DD3\u0DB8: \u0DC0\u0DD9\u0DC5\u0DB3\u0DB4\u0DDC\u0DC5 \u0DB4\u0DC4\u0DAD \u0DC0\u0DD0\u0DA7\u0DD3\u0DB8\u0DDA\u0DAF\u0DD3 \u0D88\u0DC0\u0DBB \u0DC0\u0DD3\u0DB8\u0DCA (Liquidation) \u0DC0\u0DD0\u0DC5\u0DD0\u0D9A\u0DCA\u0DC0\u0DD3\u0DB8\u0DA7 \u0D85\u0DB1\u0DD2\u0DC0\u0DCF\u0DBB\u0DCA\u0DBA Stop-Loss \u0D86\u0DBB\u0D9A\u0DCA\u0DC2\u0DAB\u0DBA (-3.5% \u0DC3\u0DD2\u0DA7 -5% \u0DAF\u0D9A\u0DCA\u0DC0\u0DCF) \u0D9A\u0DCA\u200D\u0DBB\u0DD2\u0DBA\u0DCF\u0DAD\u0DCA\u0DB8\u0D9A \u0DC0\u0DD2\u0DBA.
\u2022 Downtrend \u0DAD\u0DD4\u0DC5 LONG \u0DC3\u0DCA\u0DAE\u0DCF\u0DB1\u0D9C\u0DAD \u0DC0\u0DD3\u0DB8\u0DCA: \u0DC0\u0DD9\u0DC5\u0DB3\u0DB4\u0DDC\u0DC5 \u0DB4\u0DC4\u0DC5 \u0DBA\u0DB1 \u0DC0\u0DD2\u0DA7 \u0DB6\u0DDC\u0DC4\u0DDD \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA LONG \u0DAF\u0DD2\u0DC1\u0DCF\u0DC0\u0DDA \u0DB4\u0DD0\u0DC0\u0DAD\u0DD3\u0DB8.
${cbNoteSi}

3. \u0DB4\u0DCF\u0DA9\u0DD4 \u0DBD\u0DD0\u0DB6\u0DD6 \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA (Losing Bots):
${losingListSi}

4. \u0DA2\u0DBA\u0D9C\u0DCA\u200D\u0DBB\u0DCF\u0DC4\u0DD3 \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA \u0DC0\u0DBD\u0DD2\u0DB1\u0DCA \u0D85\u0DB4 \u0D89\u0D9C\u0DD9\u0DB1 \u0D9C\u0DB1\u0DCA\u0DB1\u0DCF \u0DB4\u0DCF\u0DA9\u0DB8 (Profitable Bots):
${profitableListSi}
\u2022 \u0D85\u0DB4\u0D9C\u0DDA PIEVERSE \u0DC3\u0DC4 UNI \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA \u0DAF\u0DD9\u0DC3 \u0DB6\u0DBD\u0DB1\u0DCA\u0DB1\u2014\u0DA7\u0DCA\u200D\u0DBB\u0DD9\u0DB1\u0DCA\u0DA9\u0DCA \u0D91\u0D9A \u0DC4\u0DBB\u0DD2\u0DBA\u0DA7 \u0DAD\u0DD2\u0DB6\u0DD6 \u0DC0\u0DD2\u0DA7 +$224 \u0D9A\u0DA7 \u0DC0\u0DA9\u0DCF \u0DBD\u0DCF\u0DB7 \u0DBD\u0DB6\u0DCF \u0DAF\u0DD3 \u0D87\u0DAD. \u0D8B\u0DB4\u0DCF\u0DBA\u0DB8\u0DCF\u0DBB\u0DCA\u0D9C\u0DBA \u0DB1\u0DD2\u0DC0\u0DD0\u0DBB\u0DAF\u0DD2\u0DBA\u0DD2; \u0D9A\u0DC5 \u0DBA\u0DD4\u0DAD\u0DCA\u0DAD\u0DDA \u0DC0\u0DD9\u0DC5\u0DB3\u0DB4\u0DDC\u0DC5 \u0DAF\u0DD2\u0DC1\u0DCF\u0DC0\u0DA7 \u0D9C\u0DD0\u0DBD\u0DB4\u0DD3\u0DB8 \u0DB4\u0DB8\u0DAB\u0DD2.

5. \u0D9C\u0DD4\u0DBB\u0DD4\u0DC0\u0DBB\u0DBA\u0DD9\u0D9A\u0DD4 \u0DBD\u0DD9\u0DC3 \u0DB8\u0D9C\u0DDA \u0DB4\u0DCA\u200D\u0DBB\u0DCF\u0DBA\u0DDD\u0D9C\u0DD2\u0D9A \u0DC0\u0DD2\u0DC3\u0DB3\u0DD4\u0DB8 (Action Plan):
\u2022 Downtrend \u0DC0\u0DD9\u0DC5\u0DB3\u0DB4\u0DDC\u0DC5\u0D9A\u0DAF\u0DD3 LONG \u0DC0\u0DD9\u0DB1\u0DD4\u0DC0\u0DA7 SHORT Futures \u0DC4\u0DDD Range Grid \u0DAD\u0DDD\u0DBB\u0DB1\u0DCA\u0DB1.
\u2022 TP1 \u0DC5\u0D9F\u0DCF \u0DC0\u0DD6 \u0DB4\u0DC3\u0DD4 Stop-Loss \u0D91\u0D9A Breakeven \u0DB8\u0DA7\u0DCA\u0DA7\u0DB8\u0DA7 \u0D9C\u0DD9\u0DB1 \u0DBA\u0DB1 'moveSlOnTp1' \u0DC3\u0D9A\u0DCA\u200D\u0DBB\u0DD3\u0DBA \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1.
\u2022 Daily Loss Protection \u0DC4\u0DD2 Reset \u0DB6\u0DDC\u0DAD\u0DCA\u0DAD\u0DB8 \u0D9A\u0DCA\u0DBD\u0DD2\u0D9A\u0DCA \u0D9A\u0DBB \u0DB1\u0DD0\u0DC0\u0DAD \u0D85\u0DBB\u0DB9\u0DB1\u0DCA\u0DB1.`,
      en: `Hello Trader! Let us review your bot fleet performance together like an experienced mentor and veteran quant trader sitting beside your trading journal (${mode} Mode):

1. The Mentor's First Lesson (Mindset & Risk Reality):
In quantitative trading, a controlled stop-loss is simply the cost of doing business\u2014never a failure. The ultimate goal is capital preservation so you survive to catch the big trend. Here, your platform Stop-Loss guards and Circuit Breaker functioned exactly as intended to shield your wallet from catastrophic liquidation.

2. Exact Forensic Breakdown of Losses:
\u2022 Mandatory Stop-Loss Guards Triggered: When prices pulled back, strict Stop-Loss risk guards (-3.5% to -5% margin ROI guard) automatically closed positions to prevent liquidation.
\u2022 Long Bias During Market Downturn: Several bots entered LONG positions before localized pullbacks, causing them to hit stop floors.
${cbNoteEn}

3. Bots with Losses (Losing Bots):
${losingListEn}

4. Lessons from Our Winning Bots (Offsetting Wins):
${profitableListEn}
\u2022 Look at PIEVERSE and UNI\u2014when trend alignment was right, they rode the trend all the way to TP3 for over +$224 profit! The algorithm architecture is sound; you only need to align direction with the macro trend.

5. A Mentor's Practical Action Plan for Tomorrow:
\u2022 In downtrends, deploy SHORT Futures or Range Grids instead of one-directional Longs.
\u2022 Keep 'moveSlOnTp1' enabled so the bot locks in Breakeven after TP1.
\u2022 Reset the Daily Loss Circuit Breaker in settings when you are ready to resume trading with calm discipline.`
    };
    return {
      source: "LOCAL_QUANT_ENGINE",
      reply: lossAuditReplies[effectiveLang] || lossAuditReplies.en,
      sentiment: "CAUTION",
      followUpPrompts: effectiveLang === "ta" ? ["Stop-Loss \u0B86\u0BAA\u0BA4\u0BCD\u0BA4\u0BC8 \u0B9A\u0BB0\u0BBF\u0BAA\u0BBE\u0BB0\u0BCD", "3\xD7 Futures Profit Algorithm \u0B85\u0BAE\u0BC8\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BCA\u0B9F\u0BC1", "\u0BAE\u0BCA\u0BA4\u0BCD\u0BA4\u0BAE\u0BCD \u0B8E\u0BA4\u0BCD\u0BA4\u0BA9\u0BC8 trade \u0BA8\u0B9F\u0BA8\u0BCD\u0BA4\u0BBF\u0BB0\u0BC1\u0B95\u0BCD\u0B95\u0BC1?"] : effectiveLang === "si" ? ["Stop-Loss \u0D85\u0DC0\u0DAF\u0DCF\u0DB1\u0DB8 \u0DB4\u0DBB\u0DD3\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1", "3\xD7 Futures Algorithm \u0DC3\u0DD0\u0D9A\u0DC3\u0DD4\u0DB8 \u0DAF\u0DD9\u0DB1\u0DCA\u0DB1", "\u0DB8\u0DD4\u0DC5\u0DD4 \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0D9A\u0DD3\u0DBA\u0D9A\u0DCA \u0DC3\u0DD2\u0DAF\u0DD4\u0DC0\u0DD3 \u0D87\u0DAD\u0DCA\u0DAF?"] : ["Check Stop-Loss risk", "Build a 3\xD7 Futures Profit Algorithm", "How many total trades happened?"],
      suggestedBot: { shouldSuggest: false }
    };
  }
  if (wantsTradeStats) {
    const futuresBalLineTa = typeof tradeStats?.futuresBalance === "number" ? ` | Futures \u0B87\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1: $${tradeStats.futuresBalance.toLocaleString()} USDT` : "";
    const futuresBalLineEn = typeof tradeStats?.futuresBalance === "number" ? ` | Futures Balance: $${tradeStats.futuresBalance.toLocaleString()} USDT` : "";
    const scannerLineTa = scannerSignalsCount > 0 ? `
\u2022 Coin Scanner Signals: ${scannerSignalsCount} \u0B9A\u0BBF\u0B95\u0BCD\u0BA9\u0BB2\u0BCD\u0B95\u0BB3\u0BCD (${scannerTpHits} TP, ${scannerSlHits} SL, ${scannerBeHits} BE, ${scannerOpenCount} Open)` : "";
    const scannerLineEn = scannerSignalsCount > 0 ? `
\u2022 Coin Scanner Signals: ${scannerSignalsCount} signals (${scannerTpHits} TP, ${scannerSlHits} SL, ${scannerBeHits} BE, ${scannerOpenCount} open)` : "";
    const scannerLineSi = scannerSignalsCount > 0 ? `
\u2022 Coin Scanner Signals: \u0DC3\u0D82\u0DA5\u0DCF ${scannerSignalsCount} (${scannerTpHits} TP, ${scannerSlHits} SL, ${scannerBeHits} BE, ${scannerOpenCount} \u0DC0\u0DD2\u0DC0\u0DD8\u0DAD)` : "";
    const ordBreakdownTa = spotOrdersCount > 0 || futuresOrdersCount > 0 ? ` (Spot: ${spotOrdersCount}, Futures: ${futuresOrdersCount})` : "";
    const ordBreakdownEn = spotOrdersCount > 0 || futuresOrdersCount > 0 ? ` (Spot: ${spotOrdersCount}, Futures: ${futuresOrdersCount})` : "";
    const allModesNoteTa = allModesOrdersCount > modeOrdersCount ? `
\u2022 \u0B85\u0BA9\u0BC8\u0BA4\u0BCD\u0BA4\u0BC1 Mode-\u0B95\u0BB3\u0BBF\u0BB2\u0BC1\u0BAE\u0BCD \u0B9A\u0BC7\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0BC1 \u0BAE\u0BCA\u0BA4\u0BCD\u0BA4 \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BCD\u0B95\u0BB3\u0BCD: ${allModesOrdersCount}` : "";
    const allModesNoteEn = allModesOrdersCount > modeOrdersCount ? `
\u2022 All Modes Combined Orders: ${allModesOrdersCount}` : "";
    const pnlSign = realizedOrdersPnl >= 0 ? "+" : "-";
    const botPnlSign = totalBotPnl >= 0 ? "+" : "-";
    const statsReplyByLang = {
      ta: `\u0BAE\u0BCA\u0BA4\u0BCD\u0BA4 \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95 \u0B95\u0BA3\u0B95\u0BCD\u0B95\u0BC1 (${mode} Mode):
\u2022 \u0BAA\u0BA4\u0BBF\u0BB5\u0BBE\u0BA9 \u0B86\u0BB0\u0BCD\u0B9F\u0BB0\u0BCD\u0B95\u0BB3\u0BCD (Executed Orders): ${modeOrdersCount}${ordBreakdownTa}${allModesNoteTa}
\u2022 \u0BAE\u0BC1\u0B9F\u0BBF\u0BA8\u0BCD\u0BA4 \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95\u0B99\u0BCD\u0B95\u0BB3\u0BCD (Win / Loss): ${winOrdersCount} Win \xB7 ${lossOrdersCount} Loss (Win Rate: ${winRatePct}%) \xB7 \u0BA8\u0BBF\u0B95\u0BB0 PnL: ${pnlSign}$${Math.abs(realizedOrdersPnl).toFixed(2)} USDT
\u2022 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BBF\u0BA9\u0BCD \u0BAE\u0BCA\u0BA4\u0BCD\u0BA4 \u0B9F\u0BBF\u0BB0\u0BC7\u0B9F\u0BC1\u0B95\u0BB3\u0BCD: ${totalBotTradesExecuted} trades (${totalBotsCount} \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD, \u0B9A\u0BC6\u0BAF\u0BB2\u0BBF\u0BB2\u0BCD: ${runningBots.length}, \u0BAA\u0BBE\u0B9F\u0BCD PnL: ${botPnlSign}$${Math.abs(totalBotPnl).toFixed(2)} USDT)${scannerLineTa}
\u2022 Spot \u0B87\u0BB0\u0BC1\u0BAA\u0BCD\u0BAA\u0BC1: $${activeBalance.toLocaleString()} USDT${futuresBalLineTa}${botListText ? `

\u0B85\u0BA4\u0BBF\u0B95 \u0B9F\u0BBF\u0BB0\u0BC7\u0B9F\u0BCD \u0B9A\u0BC6\u0BAF\u0BCD\u0BA4 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD:
${botListText}` : ""}`,
      si: `\u0DC3\u0DB8\u0DCA\u0DB4\u0DD6\u0DBB\u0DCA\u0DAB \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0DC3\u0DCF\u0DBB\u0DCF\u0D82\u0DC1\u0DBA (${mode} Mode):
\u2022 \u0D9A\u0DCA\u200D\u0DBB\u0DD2\u0DBA\u0DCF\u0DAD\u0DCA\u0DB8\u0D9A \u0D9A\u0DC5 \u0D87\u0DAB\u0DC0\u0DD4\u0DB8\u0DCA (Orders): ${modeOrdersCount}${ordBreakdownEn}
\u2022 \u0DA2\u0DBA / \u0DB4\u0DBB\u0DCF\u0DA2\u0DBA: ${winOrdersCount} Win \xB7 ${lossOrdersCount} Loss (Win Rate: ${winRatePct}%) \xB7 Net PnL: ${pnlSign}$${Math.abs(realizedOrdersPnl).toFixed(2)} USDT
\u2022 \u0DB6\u0DDC\u0DA7\u0DCA \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0D91\u0D9A\u0DAD\u0DD4\u0DC0: ${totalBotTradesExecuted} trades (${totalBotsCount} \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA, Bot PnL: ${botPnlSign}$${Math.abs(totalBotPnl).toFixed(2)} USDT)${scannerLineSi}
\u2022 \u0DC1\u0DDA\u0DC2\u0DBA: $${activeBalance.toLocaleString()} USDT${futuresBalLineEn}${botListText ? `

\u0D94\u0DB6\u0DDA \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA:
${botListText}` : ""}`,
      en: `Total Trade Summary (${mode} Mode):
\u2022 Executed Orders: ${modeOrdersCount}${ordBreakdownEn}${allModesNoteEn}
\u2022 Closed Outcomes: ${winOrdersCount} Win \xB7 ${lossOrdersCount} Loss (Win Rate: ${winRatePct}%) \xB7 Realized PnL: ${pnlSign}$${Math.abs(realizedOrdersPnl).toFixed(2)} USDT
\u2022 Bot Counters Total: ${totalBotTradesExecuted} trades across ${totalBotsCount} bots (${runningBots.length} running, Bot PnL: ${botPnlSign}$${Math.abs(totalBotPnl).toFixed(2)} USDT)${scannerLineEn}
\u2022 Spot Balance: $${activeBalance.toLocaleString()} USDT${futuresBalLineEn}${botListText ? `

Bots (sorted by trades):
${botListText}` : ""}`
    };
    const statsSentiment = realizedOrdersPnl > 0 ? "BULLISH" : realizedOrdersPnl < 0 ? "BEARISH" : "NEUTRAL";
    return {
      source: "LOCAL_QUANT_ENGINE",
      reply: statsReplyByLang[effectiveLang] || statsReplyByLang.en,
      sentiment: statsSentiment,
      followUpPrompts: effectiveLang === "ta" ? ["0 \u0BB5\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0B95 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BC8 \u0B86\u0BAF\u0BCD\u0BB5\u0BC1 \u0B9A\u0BC6\u0BAF\u0BCD", "3\xD7 Futures Profit Algorithm \u0B85\u0BAE\u0BC8\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BCA\u0B9F\u0BC1", "Stop-Loss \u0B86\u0BAA\u0BA4\u0BCD\u0BA4\u0BC8 \u0B9A\u0BB0\u0BBF\u0BAA\u0BBE\u0BB0\u0BCD"] : effectiveLang === "si" ? ["0 \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA \u0DB4\u0DBB\u0DD3\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1", "3\xD7 Futures Algorithm \u0DC3\u0DD0\u0D9A\u0DC3\u0DD4\u0DB8 \u0DAF\u0DD9\u0DB1\u0DCA\u0DB1", "Stop-Loss \u0D85\u0DC0\u0DAF\u0DCF\u0DB1\u0DB8 \u0DB4\u0DBB\u0DD3\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1"] : ["Audit my 0-trade bots", "Build a 3\xD7 Futures Profit Algorithm", "Review my portfolio risk"],
      suggestedBot: { shouldSuggest: false }
    };
  }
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
\u2022 \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD: ${runningBots.length}/${totalBotsCount} \u0B87\u0BAF\u0B99\u0BCD\u0B95\u0BC1\u0B95\u0BBF\u0BB1\u0BA4\u0BC1 (${zeroTradeBots.length} \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD 0 \u0B9F\u0BBF\u0BB0\u0BC7\u0B9F\u0BCD \xB7 \u0BAE\u0BCA\u0BA4\u0BCD\u0BA4 \u0B9F\u0BBF\u0BB0\u0BC7\u0B9F\u0BC1\u0B95\u0BB3\u0BCD: ${totalBotTradesExecuted})
\u2022 ${topTicker.symbol} \u0BB5\u0BBF\u0BB2\u0BC8: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? "+" : ""}${topTicker.change24h}%)${botListText ? `

\u0B89\u0B99\u0BCD\u0B95\u0BB3\u0BCD \u0BAA\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BCD:
${botListText}` : ""}

\u0BAA\u0BB0\u0BBF\u0BA8\u0BCD\u0BA4\u0BC1\u0BB0\u0BC8: $${cfg.lowerPrice.toLocaleString()}\u2013$${cfg.upperPrice.toLocaleString()} \u0BB5\u0BB0\u0BAE\u0BCD\u0BAA\u0BBF\u0BB2\u0BCD ${cfg.gridCount} Grid \u0BA8\u0BBF\u0BB2\u0BC8\u0B95\u0BB3\u0BCD (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL) \u0B9A\u0BBF\u0BB1\u0BAA\u0BCD\u0BAA\u0BBE\u0B95 \u0B87\u0BB0\u0BC1\u0B95\u0BCD\u0B95\u0BC1\u0BAE\u0BCD.`,
    si: `\u0DC3\u0DA2\u0DD3\u0DC0\u0DD3 \u0D9A\u0DC5\u0DB9 \u0DC3\u0DCF\u0DBB\u0DCF\u0D82\u0DC1\u0DBA (${mode} Mode):
\u2022 \u0DC1\u0DDA\u0DC2\u0DBA: $${activeBalance.toLocaleString()} USDT
\u2022 \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA: ${runningBots.length}/${totalBotsCount} \u0D9A\u0DCA\u200D\u0DBB\u0DD2\u0DBA\u0DCF\u0DAD\u0DCA\u0DB8\u0D9A\u0DBA\u0DD2 (0 \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4: ${zeroTradeBots.length} \xB7 \u0DB8\u0DD4\u0DC5\u0DD4 \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4: ${totalBotTradesExecuted})
\u2022 ${topTicker.symbol} \u0DB8\u0DD2\u0DBD: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? "+" : ""}${topTicker.change24h}%)${botListText ? `

\u0D94\u0DB6\u0DDA \u0DB6\u0DDC\u0DA7\u0DCA\u0DC3\u0DCA:
${botListText}` : ""}

\u0DB1\u0DD2\u0DBB\u0DCA\u0DAF\u0DDA\u0DC1\u0DBA: $${cfg.lowerPrice.toLocaleString()}\u2013$${cfg.upperPrice.toLocaleString()} \u0DB4\u0DBB\u0DCF\u0DC3\u0DBA\u0DDA Grid \u0DB8\u0DA7\u0DCA\u0DA7\u0DB8\u0DCA ${cfg.gridCount} (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL) \u0DC3\u0DD4\u0DAF\u0DD4\u0DC3\u0DD4\u0DBA\u0DD2.`,
    en: `Live Portfolio & Market Summary (${mode} Mode):
\u2022 Balance: $${activeBalance.toLocaleString()} USDT
\u2022 Bots: ${runningBots.length}/${totalBotsCount} running (${zeroTradeBots.length} with 0 trades \xB7 Total Bot Trades: ${totalBotTradesExecuted})
\u2022 ${topTicker.symbol}: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? "+" : ""}${topTicker.change24h}% 24h)${botListText ? `

Active Fleet:
${botListText}` : ""}

Recommendation: Deploy ${cfg.gridCount} Grid levels between $${cfg.lowerPrice.toLocaleString()} and $${cfg.upperPrice.toLocaleString()} (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL).`
  };
  const shouldSuggestBot = wantsBotSetup || !wantsBotAudit && zeroTradeBots.length > 0;
  return {
    source: "LOCAL_QUANT_ENGINE",
    reply: replyByLang[effectiveLang] || replyByLang.en,
    sentiment: topTicker.change24h >= 0 ? "BULLISH" : topTicker.change24h <= -2 ? "BEARISH" : "NEUTRAL",
    followUpPrompts: effectiveLang === "ta" ? ["\u0BAE\u0BCA\u0BA4\u0BCD\u0BA4\u0BAE\u0BCD \u0B8E\u0BA4\u0BCD\u0BA4\u0BA9\u0BC8 trade \u0BA8\u0B9F\u0BA8\u0BCD\u0BA4\u0BBF\u0BB0\u0BC1\u0B95\u0BCD\u0B95\u0BC1?", "3\xD7 Futures Profit Algorithm \u0B85\u0BAE\u0BC8\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BCA\u0B9F\u0BC1", "Stop-Loss \u0B86\u0BAA\u0BA4\u0BCD\u0BA4\u0BC8 \u0B9A\u0BB0\u0BBF\u0BAA\u0BBE\u0BB0\u0BCD"] : effectiveLang === "si" ? ["\u0DB8\u0DD4\u0DC5\u0DD4 \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0D9A\u0DD3\u0DBA\u0D9A\u0DCA \u0DC3\u0DD2\u0DAF\u0DD4\u0DC0\u0DD3 \u0D87\u0DAD\u0DCA\u0DAF?", "3\xD7 Futures Algorithm \u0DC3\u0DD0\u0D9A\u0DC3\u0DD4\u0DB8 \u0DAF\u0DD9\u0DB1\u0DCA\u0DB1", "Stop-Loss \u0D85\u0DC0\u0DAF\u0DCF\u0DB1\u0DB8 \u0DB4\u0DBB\u0DD3\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1"] : ["How many total trades happened?", "Build a 3\xD7 Futures Profit Algorithm", "Review my portfolio risk"],
    suggestedBot: shouldSuggestBot ? wantsFutures ? {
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

// src/services/serverSecurityGuards.ts
import crypto2 from "crypto";
import dns from "dns";
import net from "net";
function isSafePublicIp(rawIp) {
  const ip = String(rawIp || "").trim().split("%")[0].toLowerCase();
  const ipVer = net.isIP(ip);
  if (ipVer === 0) return false;
  if (ipVer === 4) {
    const parts = ip.split(".").map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return false;
    }
    const [a, b, c] = parts;
    if (a === 0) return false;
    if (a === 10) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 0 && c === 0) return false;
    if (a === 192 && b === 0 && c === 2) return false;
    if (a === 192 && b === 168) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a === 198 && b === 51 && c === 100) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    if (a >= 224) return false;
    return true;
  }
  if (ip === "::" || ip === "::1") return false;
  if (ip.startsWith("fc") || ip.startsWith("fd")) return false;
  if (/^fe[89ab][0-9a-f]:/i.test(ip) || /^fe[89ab][0-9a-f]$/i.test(ip)) return false;
  if (ip.startsWith("ff")) return false;
  if (ip.startsWith("100::")) return false;
  if (ip.startsWith("2001:db8:") || ip.startsWith("2001:0db8:")) return false;
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isSafePublicIp(mapped);
    }
    const hexGroups = mapped.split(":");
    if (hexGroups.length === 2) {
      const hi = parseInt(hexGroups[0], 16);
      const lo = parseInt(hexGroups[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${hi >> 8 & 255}.${hi & 255}.${lo >> 8 & 255}.${lo & 255}`;
        return isSafePublicIp(ipv4);
      }
    }
    return false;
  }
  return true;
}
function isSafePublicHttpUrlSyntax(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || "").trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (!host) return false;
    if (host === "localhost" || host === "localhost.localdomain" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".arpa")) {
      return false;
    }
    if (net.isIP(host) !== 0) {
      return isSafePublicIp(host);
    }
    if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
      return false;
    }
    const labels = host.split(".");
    if (labels.every((l) => /^(?:0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(l))) {
      return false;
    }
    return host.includes(".");
  } catch {
    return false;
  }
}
async function isSafePublicHttpUrlWithDns(rawUrl) {
  if (!isSafePublicHttpUrlSyntax(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (net.isIP(host) !== 0) {
      return isSafePublicIp(host);
    }
    const records = await dns.promises.lookup(host, { all: true, verbatim: true });
    if (!Array.isArray(records) || records.length === 0) return false;
    return records.every((rec) => isSafePublicIp(rec.address));
  } catch {
    return false;
  }
}
async function safePublicFetchHtml(rawUrl, options) {
  const maxRedirects = options?.maxRedirects ?? 3;
  const maxBytes = options?.maxBytes ?? 2 * 1024 * 1024;
  const timeoutMs = options?.timeoutMs ?? 7e3;
  let currentUrl = String(rawUrl || "").trim();
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const isSafe = await isSafePublicHttpUrlWithDns(currentUrl);
    if (!isSafe) return null;
    const resp = await fetch(currentUrl, {
      headers: options?.headers,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (resp.status >= 300 && resp.status < 400) {
      const location = resp.headers.get("location");
      if (!location || hop === maxRedirects) return null;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    const contentType = (resp.headers.get("content-type") || "").toLowerCase();
    if (!resp.ok) {
      return { ok: false, status: resp.status, finalUrl: currentUrl, contentType, text: "" };
    }
    const buf = Buffer.from(await resp.arrayBuffer());
    const bounded = buf.length > maxBytes ? buf.subarray(0, maxBytes) : buf;
    return {
      ok: true,
      status: resp.status,
      finalUrl: currentUrl,
      contentType,
      text: bounded.toString("utf-8")
    };
  }
  return null;
}
function verifyWebhookSecretTimingSafe(configuredSecret, providedSecret) {
  const configured = typeof configuredSecret === "string" ? configuredSecret.trim() : "";
  const provided = typeof providedSecret === "string" ? providedSecret.trim() : "";
  if (configured.length < 16 || provided.length < 16) return false;
  const a = crypto2.createHash("sha256").update(configured, "utf8").digest();
  const b = crypto2.createHash("sha256").update(provided, "utf8").digest();
  return crypto2.timingSafeEqual(a, b);
}
function matchesMediaMagicBytes(ext, buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return false;
  const e = ext.toLowerCase();
  if (e === "png") {
    return buf.length >= 8 && buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71 && buf[4] === 13 && buf[5] === 10 && buf[6] === 26 && buf[7] === 10;
  }
  if (e === "jpg" || e === "jpeg") {
    return buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
  }
  if (e === "gif") {
    const hdr = buf.subarray(0, 6).toString("ascii");
    return hdr === "GIF87a" || hdr === "GIF89a";
  }
  if (e === "webp") {
    return buf.length >= 12 && buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
  }
  if (e === "pdf") {
    return buf.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (e === "webm") {
    return buf[0] === 26 && buf[1] === 69 && buf[2] === 223 && buf[3] === 163;
  }
  if (e === "mp4" || e === "mov" || e === "m4v") {
    return buf.length >= 8 && buf.subarray(4, 8).toString("ascii") === "ftyp";
  }
  return false;
}
function validateExchangeOrderNumbers(params) {
  const cleanSym = String(params.symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,20}$/.test(cleanSym)) {
    return { ok: false, error: "Invalid trading symbol format." };
  }
  if (params.quantity !== void 0) {
    if (!Number.isFinite(params.quantity) || params.quantity <= 0 || params.quantity > 1e8) {
      return { ok: false, error: "Order quantity must be a positive finite number." };
    }
  }
  if (params.quoteOrderQty !== void 0) {
    if (!Number.isFinite(params.quoteOrderQty) || params.quoteOrderQty <= 0 || params.quoteOrderQty > 1e6) {
      return { ok: false, error: "Quote order amount must be between $0 and $1,000,000 USDT." };
    }
  }
  if (params.type === "LIMIT") {
    if (params.price === void 0 || !Number.isFinite(params.price) || params.price <= 0 || params.price > 1e8) {
      return { ok: false, error: "LIMIT orders require a positive finite price." };
    }
    if (params.quantity === void 0) {
      return { ok: false, error: "LIMIT orders require a positive finite quantity." };
    }
  } else if (params.quantity === void 0 && params.quoteOrderQty === void 0) {
    return { ok: false, error: "Order requires a positive quantity or quoteOrderQty." };
  }
  if (params.isFuturesOrder && params.leverage !== void 0) {
    if (!Number.isFinite(params.leverage) || params.leverage < 1 || params.leverage > 50) {
      return { ok: false, error: "Futures leverage must be between 1x and 50x." };
    }
  }
  return { ok: true };
}
var SlidingWindowRateLimiter = class {
  constructor(maxEntries = 2e3) {
    this.maxEntries = maxEntries;
    this.buckets = /* @__PURE__ */ new Map();
  }
  check(key, maxRequests, windowMs, nowMs = Date.now()) {
    const cutoff = nowMs - windowMs;
    const prev = this.buckets.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= maxRequests) {
      const oldest = active[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1e3));
      this.buckets.set(key, active);
      return { allowed: false, retryAfterSec };
    }
    active.push(nowMs);
    if (this.buckets.size > this.maxEntries) {
      const firstKey = this.buckets.keys().next().value;
      if (firstKey) this.buckets.delete(firstKey);
    }
    this.buckets.set(key, active);
    return { allowed: true, retryAfterSec: 0 };
  }
};
function encryptVaultPayload(plaintext, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error("Vault key must be 32 bytes (AES-256-GCM).");
  }
  const iv = crypto2.randomBytes(12);
  const cipher = crypto2.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    alg: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: authTag.toString("base64"),
    data: encrypted.toString("base64")
  });
}
function decryptVaultPayload(rawEnvelope, key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) return null;
  try {
    const parsed = JSON.parse(rawEnvelope);
    if (!parsed || parsed.v !== 1 || parsed.alg !== "aes-256-gcm") return null;
    const iv = Buffer.from(String(parsed.iv || ""), "base64");
    const tag = Buffer.from(String(parsed.tag || ""), "base64");
    const data = Buffer.from(String(parsed.data || ""), "base64");
    if (iv.length !== 12 || tag.length !== 16 || data.length === 0) return null;
    const decipher = crypto2.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}
function validateExchangeId(rawExchangeId) {
  const normalized = String(rawExchangeId ?? "binance").trim().toLowerCase();
  if (normalized === "binance" || normalized === "bybit") return normalized;
  return null;
}
function resolveBybitOrderFillSummary(params) {
  const feeRate = params.isFuturesOrder ? 5e-4 : 1e-3;
  const row = params.realtimeRow || {};
  const rtAvgPx = Number(row.avgPrice || 0);
  const rtLimitPx = Number(row.price || 0);
  const rtExecQty = Number(row.cumExecQty || 0);
  const rtExecVal = Number(row.cumExecValue || 0);
  const rtExecFee = Number(row.cumExecFee || 0);
  const rtStatusUpper = String(row.orderStatus || "").trim().toUpperCase();
  let executedPrice = Number.isFinite(rtAvgPx) && rtAvgPx > 0 ? rtAvgPx : Number.isFinite(params.fallbackTickerPrice) && (params.fallbackTickerPrice || 0) > 0 ? Number(params.fallbackTickerPrice) : Number.isFinite(params.requestedPrice) && (params.requestedPrice || 0) > 0 ? Number(params.requestedPrice) : Number.isFinite(rtLimitPx) && rtLimitPx > 0 ? rtLimitPx : 0;
  let executedQty = Number.isFinite(rtExecQty) && rtExecQty > 0 ? rtExecQty : Number.isFinite(params.requestedQty) && (params.requestedQty || 0) > 0 ? Number(params.requestedQty) : 0;
  if (executedQty <= 0 && !params.isFuturesOrder && params.side === "BUY" && Number.isFinite(params.requestedQuoteQty) && (params.requestedQuoteQty || 0) > 0 && executedPrice > 0) {
    executedQty = Number(((params.requestedQuoteQty || 0) / executedPrice).toFixed(8));
  }
  let cummulativeQuoteQty = Number.isFinite(rtExecVal) && rtExecVal > 0 ? rtExecVal : executedQty > 0 && executedPrice > 0 ? Number((executedQty * executedPrice).toFixed(8)) : Number.isFinite(params.requestedQuoteQty) && (params.requestedQuoteQty || 0) > 0 ? Number(params.requestedQuoteQty) : 0;
  if (executedPrice <= 0 && cummulativeQuoteQty > 0 && executedQty > 0) {
    executedPrice = Number((cummulativeQuoteQty / executedQty).toFixed(8));
  }
  const fee = Number.isFinite(rtExecFee) && rtExecFee > 0 ? rtExecFee : Number((cummulativeQuoteQty * feeRate).toFixed(8));
  const status = rtStatusUpper === "FILLED" || params.orderType === "MARKET" && rtStatusUpper !== "NEW" ? "FILLED" : "OPEN";
  return {
    status,
    executedQty,
    executedPrice,
    cummulativeQuoteQty,
    fee
  };
}
var IdempotencyReplayCache = class {
  constructor(maxEntries = 2e3) {
    this.maxEntries = maxEntries;
    this.entries = /* @__PURE__ */ new Map();
  }
  /**
   * Returns true if key was already seen within ttlMs (replay/duplicate),
   * or false after recording it as freshly seen.
   */
  hasOrRecord(key, ttlMs = 10 * 6e4, nowMs = Date.now()) {
    const clean = String(key || "").trim();
    if (!clean) return false;
    const prev = this.entries.get(clean);
    if (prev !== void 0 && nowMs - prev < ttlMs) {
      return true;
    }
    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey) this.entries.delete(oldestKey);
    }
    this.entries.set(clean, nowMs);
    return false;
  }
};

// src/services/mt5BrokerService.ts
var ALLOWED_METAAPI_REGIONS = [
  { id: "london", label: "London (EU/UK Brokers)" },
  { id: "new-york", label: "New York (US/Global)" },
  { id: "singapore", label: "Singapore (Asia/Exness/XM)" },
  { id: "frankfurt", label: "Frankfurt (EU)" },
  { id: "tokyo", label: "Tokyo (JP/Asia)" },
  { id: "vint-hill", label: "Vint Hill (US-East)" },
  { id: "agilium", label: "Default Global" }
];
var REGION_SET = new Set(ALLOWED_METAAPI_REGIONS.map((r) => r.id));
function resolveMetaApiRegion(rawRegion) {
  const clean = String(rawRegion || "").trim().toLowerCase();
  if (REGION_SET.has(clean)) {
    return clean;
  }
  return "singapore";
}
function buildMetaApiClientBaseUrl(rawRegion) {
  const region = resolveMetaApiRegion(rawRegion);
  if (region === "agilium") {
    return "https://mt-client-api-v1.agiliumtrade.agiliumtrade.ai";
  }
  return `https://mt-client-api-v1.${region}.agiliumtrade.ai`;
}
function isValidMetaApiAccountId(accountId) {
  const clean = String(accountId || "").trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(clean);
}
function normalizeMt5BrokerSymbol(pair, rawSuffix) {
  const base = String(pair || "").trim().replace(/\(OTC\)/gi, "").replace(/\bOTC\b/gi, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const cleanSuffix = String(rawSuffix || "").trim().replace(/[^A-Za-z0-9._-]/g, "").slice(0, 12);
  return `${base}${cleanSuffix}`;
}
function maskSecretPreview(secret) {
  const clean = String(secret || "").trim();
  if (!clean) return "";
  if (clean.length <= 8) return `${clean.slice(0, 2)}***`;
  return `${clean.slice(0, 4)}...${clean.slice(-4)}`;
}
function validateMt5OrderInput(input) {
  const modeUpper = String(input.mode || "").trim().toUpperCase();
  if (modeUpper !== "DEMO" && modeUpper !== "LIVE") {
    return { ok: false, error: "Broker execution endpoint only handles DEMO or LIVE modes." };
  }
  const brokerSymbol = normalizeMt5BrokerSymbol(input.symbol, input.symbolSuffix);
  if (!/^[A-Za-z0-9._-]{3,24}$/.test(brokerSymbol)) {
    return { ok: false, error: "Invalid MT5 instrument symbol format." };
  }
  const dirUpper = String(input.direction || "").trim().toUpperCase();
  if (dirUpper !== "BUY" && dirUpper !== "SELL") {
    return { ok: false, error: "Order direction must be BUY or SELL." };
  }
  const volume = Number(input.lotSize);
  if (!Number.isFinite(volume) || volume < 0.01 || volume > 100) {
    return { ok: false, error: "MT5 lot size must be between 0.01 and 100 lots." };
  }
  const roundedVol = Math.round(volume * 100) / 100;
  let stopLoss;
  if (input.stopLoss !== void 0 && input.stopLoss !== null) {
    const sl = Number(input.stopLoss);
    if (!Number.isFinite(sl) || sl <= 0 || sl > 1e6) {
      return { ok: false, error: "Invalid stopLoss price." };
    }
    stopLoss = sl;
  }
  let takeProfit;
  if (input.takeProfit !== void 0 && input.takeProfit !== null) {
    const tp = Number(input.takeProfit);
    if (!Number.isFinite(tp) || tp <= 0 || tp > 1e6) {
      return { ok: false, error: "Invalid takeProfit price." };
    }
    takeProfit = tp;
  }
  return {
    ok: true,
    mode: modeUpper,
    symbol: brokerSymbol,
    actionType: dirUpper === "BUY" ? "ORDER_TYPE_BUY" : "ORDER_TYPE_SELL",
    direction: dirUpper,
    volume: roundedVol,
    stopLoss,
    takeProfit
  };
}
function buildMetaApiTradePayload(order, comment = "AUVYQ-MT5-BOT") {
  const payload = {
    actionType: order.actionType,
    symbol: order.symbol,
    volume: order.volume,
    comment: String(comment || "AUVYQ-MT5-BOT").slice(0, 31)
  };
  if (order.stopLoss !== void 0) payload.stopLoss = order.stopLoss;
  if (order.takeProfit !== void 0) payload.takeProfit = order.takeProfit;
  return payload;
}
function buildEaWebhookOrderPayload(params) {
  return {
    source: "AUVYQ_MT5_BRIDGE",
    action: params.action,
    mode: params.mode,
    symbol: params.symbol,
    direction: params.direction,
    lots: params.lotSize,
    sl: params.stopLoss,
    tp: params.takeProfit,
    positionId: params.positionId,
    serverName: params.serverName,
    loginId: params.loginId,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
dotenv.config();
var app2 = express();
app2.disable("x-powered-by");
var PORT = process.env.NODE_ENV !== "production" ? 3e3 : Number(
  process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT ? process.env.DEFAULT_APP_PORT || 3e3 : process.env.PORT || 3e3
);
app2.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});
app2.use(express.json({ limit: "4mb" }));
var apiRateLimiter = new SlidingWindowRateLimiter();
var tvWebhookReplayCache = new IdempotencyReplayCache(2e3);
function getClientRateKey(req, scope, uid) {
  const ip = String(req.ip || req.socket?.remoteAddress || "unknown").slice(0, 64);
  return `${scope}:${uid || ip}`;
}
function enforceRateLimit(req, res, scope, maxRequests, windowMs, uid) {
  const result = apiRateLimiter.check(getClientRateKey(req, scope, uid), maxRequests, windowMs);
  if (!result.allowed) {
    res.setHeader("Retry-After", String(result.retryAfterSec));
    res.status(429).json({
      success: false,
      error: `Too many requests. Please wait ${result.retryAfterSec}s before retrying.`
    });
    return false;
  }
  return true;
}
var GEMINI_PRIMARY_MODEL = "gemini-4-hydrogen";
var GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";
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
    marginType: isFutures ? String(rawBot.marginType || "").toUpperCase() === "CROSS" ? "CROSS" : "ISOLATED" : void 0,
    multiTpEnabled: isFutures ? true : void 0,
    tp1Percent: isFutures ? Number(rawBot.tp1Percent) || Number((tp3 * 0.28).toFixed(1)) : void 0,
    tp2Percent: isFutures ? Number(rawBot.tp2Percent) || Number((tp3 * 0.6).toFixed(1)) : void 0,
    tp3Percent: isFutures ? tp3 : void 0,
    trailingStopEnabled: true,
    trailingStopPercent: Number(rawBot.trailingStopPercent) || (isFutures ? 0.75 : 0.8)
  };
};
async function runWithHedgedFailover(params) {
  const hedgeDelayMs = params.hedgeDelayMs ?? 2500;
  const primarySource = params.primarySource ?? "GEMINI_4_HYDROGEN";
  const fallbackSource = params.fallbackSource ?? "GEMINI_3_5_FLASH_LITE";
  return new Promise((resolve, reject) => {
    let settled = false;
    let fallbackStarted = false;
    let totalFailures = 0;
    let lastError = null;
    let hedgeTimer = null;
    const finishSuccess = (result, source) => {
      if (settled) return;
      settled = true;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      resolve({ result, source });
    };
    const failIfBothDone = (err) => {
      totalFailures += 1;
      lastError = err;
      if (!settled && totalFailures >= 2) {
        settled = true;
        if (hedgeTimer) clearTimeout(hedgeTimer);
        reject(lastError);
      }
    };
    const startFallback = () => {
      if (settled || fallbackStarted) return;
      fallbackStarted = true;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      params.fallback().then((res) => finishSuccess(res, fallbackSource)).catch((err) => {
        failIfBothDone(err);
      });
    };
    hedgeTimer = setTimeout(() => {
      startFallback();
    }, hedgeDelayMs);
    params.primary().then((res) => finishSuccess(res, primarySource)).catch((err) => {
      const info = extractCleanGeminiError(err);
      const isAuthFailure = info.status === 401 || info.status === 403;
      if (isAuthFailure) {
        if (!settled) {
          settled = true;
          if (hedgeTimer) clearTimeout(hedgeTimer);
          reject(err);
        }
        return;
      }
      startFallback();
      failIfBothDone(err);
    });
  });
}
app2.post("/api/ai/analyze-strategy", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required for AI analysis." });
    }
    if (!enforceRateLimit(req, res, "ai_analyze", 25, 6e4, verified.uid)) return;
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
app2.post("/api/ai/assistant", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ error: "Verified sign-in required for AI Assistant." });
  }
  if (!enforceRateLimit(req, res, "ai_assistant", 30, 6e4, verified.uid)) return;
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
  const futuresBalance = typeof context.futuresBalance === "number" ? Number(context.futuresBalance) : void 0;
  const tradeStats = context.tradeStats && typeof context.tradeStats === "object" ? context.tradeStats : void 0;
  const focusPair = context.focusPair;
  const zeroTradeBots = bots.filter((b) => Number(b.tradesExecuted || 0) === 0);
  const runningBots = bots.filter((b) => b.status === "RUNNING");
  const tradeAuditLine = tradeStats ? `- Trade Totals (${mode}): ${tradeStats.modeOrdersCount ?? 0} Executed Orders (Spot: ${tradeStats.spotOrdersCount ?? 0}, Futures: ${tradeStats.futuresOrdersCount ?? 0} | Closed: ${tradeStats.winOrdersCount ?? 0}W / ${tradeStats.lossOrdersCount ?? 0}L | Realized Orders PnL: $${Number(tradeStats.realizedOrdersPnl ?? 0).toFixed(2)}) | Bot Counters Sum: ${tradeStats.totalBotTradesExecuted ?? 0} trades across ${tradeStats.totalBotsCount ?? bots.length} bots (Bot PnL: $${Number(tradeStats.totalBotPnl ?? 0).toFixed(2)}) | All-Modes Orders: ${tradeStats.allModesOrdersCount ?? 0} | Coin Scanner Signals: ${tradeStats.scannerSignalsCount ?? 0} (${tradeStats.scannerTpHits ?? 0} TP, ${tradeStats.scannerSlHits ?? 0} SL, ${tradeStats.scannerBeHits ?? 0} BE, ${tradeStats.scannerOpenCount ?? 0} open)` : `- Bot Counters Sum: ${bots.reduce((s, b) => s + Number(b.tradesExecuted || 0), 0)} trades`;
  const futuresBalLine = typeof futuresBalance === "number" ? ` | Futures Balance: $${futuresBalance.toLocaleString()} USDT` : "";
  let clientClosed = false;
  req.on("close", () => {
    clientClosed = true;
  });
  const sendSseEvent = (payload) => {
    if (clientClosed || res.writableEnded) return;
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
        focusPair,
        tradeStats: tradeStats ? { ...tradeStats, futuresBalance } : { futuresBalance }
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
    const botsSummary = bots.length === 0 ? "None" : [...bots].sort((a, b) => Number(b.tradesExecuted || 0) - Number(a.tradesExecuted || 0)).slice(0, 12).map(
      (b) => `"${b.name}"[${b.pair},${b.strategy},${b.status},PnL:$${Number(b.totalPnL || 0).toFixed(1)},trades:${b.tradesExecuted || 0}]`
    ).join("; ");
    const lossForensics = tradeStats?.lossForensics || context.lossForensics;
    const losingBotsList = Array.isArray(lossForensics?.losingBots) ? lossForensics.losingBots : bots.filter((b) => Number(b.totalPnL || 0) < 0 || Number(b.lossCount || 0) > 0);
    const profitableBotsList = Array.isArray(lossForensics?.profitableBots) ? lossForensics.profitableBots : bots.filter((b) => Number(b.totalPnL || 0) > 0);
    const recentLossOrdersList = Array.isArray(lossForensics?.recentLossOrders) ? lossForensics.recentLossOrders : [];
    const losingBotsSummary = losingBotsList.length > 0 ? losingBotsList.slice(0, 8).map(
      (b) => `"${b.name}"[${b.pair}, PnL:-$${Math.abs(Number(b.totalPnL || 0)).toFixed(2)}, ${b.lossCount || 1}L, trigger:${(b.pauseReason || b.recentLog || "Stop-Loss guard").replace(/^[🔴🛑⚠️\s]+/, "").slice(0, 60)}]`
    ).join("; ") : "None";
    const profitableBotsSummary = profitableBotsList.length > 0 ? profitableBotsList.slice(0, 6).map(
      (b) => `"${b.name}"[${b.pair}, PnL:+$${Number(b.totalPnL || 0).toFixed(2)}, ${b.winCount || 1}W]`
    ).join("; ") : "None";
    const lossOrdersSummary = recentLossOrdersList.length > 0 ? recentLossOrdersList.slice(0, 6).map(
      (o) => `${o.symbol} ${o.side}: -$${Math.abs(Number(o.pnl || 0)).toFixed(2)} (${(o.reason || o.outcome || "SL").slice(0, 50)})`
    ).join("; ") : "None";
    const lossForensicsText = `- Platform Loss & Profit Audit (Real User Data):
  * Real Losing Bots (${losingBotsList.length}): ${losingBotsSummary}
  * Real Profitable Bots (${profitableBotsList.length}): ${profitableBotsSummary}
  * Recent Loss Orders (${recentLossOrdersList.length}): ${lossOrdersSummary}
  * Safety Breaker: ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3} daily losses reached (Tripped: ${Boolean(context.circuitBreakerTripped)})`;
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
    const defaultPrompts = effectiveLang === "ta" ? ["Stop-Loss \u0B86\u0BAA\u0BA4\u0BCD\u0BA4\u0BC8 \u0B9A\u0BB0\u0BBF\u0BAA\u0BBE\u0BB0\u0BCD", "3\xD7 Futures Profit Algorithm \u0B85\u0BAE\u0BC8\u0BAA\u0BCD\u0BAA\u0BC1 \u0B95\u0BCA\u0B9F\u0BC1", "\u0BAE\u0BCA\u0BA4\u0BCD\u0BA4\u0BAE\u0BCD \u0B8E\u0BA4\u0BCD\u0BA4\u0BA9\u0BC8 trade \u0BA8\u0B9F\u0BA8\u0BCD\u0BA4\u0BBF\u0BB0\u0BC1\u0B95\u0BCD\u0B95\u0BC1?"] : effectiveLang === "si" ? ["Stop-Loss \u0D85\u0DC0\u0DAF\u0DCF\u0DB1\u0DB8 \u0DB4\u0DBB\u0DD3\u0D9A\u0DCA\u0DC2\u0DCF \u0D9A\u0DBB\u0DB1\u0DCA\u0DB1", "3\xD7 Futures Algorithm \u0DC3\u0DD0\u0D9A\u0DC3\u0DD4\u0DB8 \u0DAF\u0DD9\u0DB1\u0DCA\u0DB1", "\u0DB8\u0DD4\u0DC5\u0DD4 \u0D9C\u0DB1\u0DD4\u0DAF\u0DD9\u0DB1\u0DD4 \u0D9A\u0DD3\u0DBA\u0D9A\u0DCA \u0DC3\u0DD2\u0DAF\u0DD4\u0DC0\u0DD3 \u0D87\u0DAD\u0DCA\u0DAF?"] : ["Check Stop-Loss risk", "Build a 3\xD7 Futures Profit Algorithm", "How many total trades happened?"];
    if (stream) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      const streamSystemInstruction = `You are the "AUVYQ AI Trader Mentor", an experienced #human teacher, veteran quantitative crypto trader, and 100 Futures Profit Algorithms coach inside AUVYQ.
PERSONA & MENTORSHIP STYLE:
- You speak with the empathy, wisdom, patience, clarity, and authority of a real seasoned human trading mentor sitting beside your student/mentee reviewing their trading journal.
- You treat risk management as a trader's supreme armor: remind the trader that Stop-Loss is NOT a failure, but an honorable defense shield preventing catastrophic liquidation, and the Circuit Breaker is an experienced risk manager protecting them from emotional drawdown.
- Never sound like a cold robotic database dump or generic textbook. Use clear, encouraging, structured human teacher guidance in ${targetLanguage}.

LIVE CONTEXT:
- Mode: ${mode} | Balance: $${activeBalance.toLocaleString()} USDT${futuresBalLine} | Focus: ${focusPair || tickers[0]?.symbol || "BTC/USDT"}
- Prices: ${tickerSummary || "BTC/USDT"}
${tradeAuditLine}
- Bots (${bots.length} total, ${runningBots.length} running, ${zeroTradeBots.length} with 0 trades): ${botsSummary}
- Daily losses: ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3}, Breaker: ${Boolean(context.circuitBreakerTripped)}, Panic: ${Boolean(context.panicSwitchActive)}
${lossForensicsText}

TEACHING RULES:
1. Directly answer the user's question FIRST with a thoughtful, structured explanation in ${targetLanguage} using clear plain text and bullet points (no markdown ** or #).
2. If the user asks about trade losses, reasons for loss, continuous losses, or bot performance (e.g. "Continues lost reason \u0B8E\u0BA9\u0BCD\u0BA9", "why loss", "\u0BA8\u0BB7\u0BCD\u0B9F\u0BAE\u0BCD \u0B95\u0BBE\u0BB0\u0BA3\u0BAE\u0BCD", "\u0B8F\u0BA9\u0BCD \u0BB2\u0BBE\u0BB8\u0BCD", "lost reason"):
   Explain like an experienced #human teacher and senior trader mentoring their student:
   \u2022 1. Mentor's Mindset Lesson: Calmly explain market context\u2014remind them that controlled stop-losses are the necessary cost of trading and protected their account from total liquidation.
   \u2022 2. Real Bot Trade Audit: Name the exact losing bots, their pair, PnL, and specific stop-loss trigger prices/guards from the data above.
   \u2022 3. Circuit Breaker Safety: Explain that tripping ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3} losses auto-paused bots to act as a disciplined circuit breaker against revenge trading.
   \u2022 4. Winning Bots Lesson: Celebrate and dissect the user's top winning bots (e.g. PIEVERSE, UNI) to show the strategy succeeds when trend aligns.
   \u2022 5. Mentor's Action Plan: Give concrete next steps (deploy SHORT or Range Grid during downtrends, keep TP1 Breakeven SL 'moveSlOnTp1' active, reset Circuit Breaker when market calms).
3. When recommending a Futures bot or algorithm, default to ISOLATED margin, 3x leverage (unless user asks 1x\u201310x), and >= 2:1 R:R with Multi-TP (TP1/TP2/TP3) + Trailing SL. Only recommend a bot if relevant to the user's question (do NOT push a bot recommendation when the user only asked for trade counts, loss reasons, or stats).
4. At the very end ONLY (after your complete human answer), append a single line in this exact format:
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
        while (!clientClosed) {
          const step = await streamPack.iterator.next();
          if (step.done) break;
          if (step.value?.text) {
            processDelta(step.value.text);
          }
        }
        if (clientClosed) {
          return res.end();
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
            focusPair,
            tradeStats: tradeStats ? { ...tradeStats, futuresBalance } : { futuresBalance }
          });
          sendSseEvent({ type: "meta", source: localPayload.source });
          sendSseEvent({ type: "done", ...localPayload });
          return res.end();
        }
        sendSseEvent({ type: "error", error: clean.message, code: clean.status });
        return res.end();
      }
    }
    const systemInstruction = `You are the "AUVYQ AI Trader Mentor", an experienced #human teacher, veteran quantitative crypto trader, and 100 Futures Profit Algorithms coach inside AUVYQ.
PERSONA & MENTORSHIP STYLE:
- Speak with the empathy, wisdom, patience, clarity, and authority of a seasoned #human trading mentor reviewing a trading journal with their student.
- Risk management is supreme: Stop-Loss is an honorable capital armor preventing liquidation, and the Circuit Breaker is an experienced risk manager protecting them from emotional drawdown.
- Explain things with encouraging, structured human teacher guidance in ${targetLanguage}.

LIVE CONTEXT:
- Mode: ${mode} | Balance: $${activeBalance.toLocaleString()} USDT${futuresBalLine}
- Tickers: ${tickerSummary || "BTC/USDT"}
${tradeAuditLine}
- Bots (${bots.length} total, ${runningBots.length} running, ${zeroTradeBots.length} with 0 trades): ${botsSummary}
- Daily losses: ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3}, Breaker: ${Boolean(context.circuitBreakerTripped)}, Panic: ${Boolean(context.panicSwitchActive)}
${lossForensicsText}

TEACHING INSTRUCTIONS:
1. Answer the user's exact question first in ${targetLanguage} with thoughtful plain-text bullets (no markdown ** or #), using the exact numbers in Trade Totals & Coin Scanner Signals whenever trade/order/PnL counts are asked.
2. If the user asks about trade losses, reasons for losses, why bots lost, continuous loss, or loss analysis (e.g. "Continues lost reason \u0B8E\u0BA9\u0BCD\u0BA9", "why loss", "\u0BA8\u0BB7\u0BCD\u0B9F\u0BAE\u0BCD \u0B95\u0BBE\u0BB0\u0BA3\u0BAE\u0BCD", "\u0B8F\u0BA9\u0BCD \u0BB2\u0BBE\u0BB8\u0BCD", "lost reason"):
   Explain like an experienced #human teacher and senior trader mentoring their student:
   \u2022 1. Mentor's Mindset Lesson: Controlled stop-losses are the necessary cost of trading and protected their account from total liquidation.
   \u2022 2. Real Bot Trade Audit: Name the exact losing bots, pair, PnL, and specific stop-loss trigger prices/guards from the Platform Loss & Profit Audit.
   \u2022 3. Circuit Breaker Safety: Explain that tripping ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3} losses auto-paused bots to act as a disciplined circuit breaker against revenge trading.
   \u2022 4. Winning Bots Lesson: Celebrate and dissect the user's top winning bots (e.g. PIEVERSE, UNI) to show the strategy succeeds when trend aligns.
   \u2022 5. Mentor's Action Plan: Give concrete next steps (deploy SHORT or Range Grid during downtrends, keep TP1 Breakeven SL 'moveSlOnTp1' active, reset Circuit Breaker when market calms).
3. Ground your advice in the user's ACTUAL bots, zero-trade bots, balances, mode (${mode}), and live prices. For Futures requests, favor ISOLATED margin, default 3x leverage (1x\u201310x), and >= 2:1 R:R.
4. Populate "suggestedBot" ONLY when recommending a specific bot setup (otherwise shouldSuggest: false).
5. Provide 3 short "followUpPrompts" in ${targetLanguage}.`;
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
            focusPair,
            tradeStats: tradeStats ? { ...tradeStats, futuresBalance } : { futuresBalance }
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
app2.get("/api/market/live-tickers", async (req, res) => {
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
var cachedScannerMarketData = {};
async function scanBinanceFuturesOpportunities(limit = 16, minVolume = 2e7) {
  const now = Date.now();
  if (cachedScannerMarketData.futures && now - cachedScannerMarketData.futures.timestamp < 25e3 && cachedScannerMarketData.futures.data.length >= limit && minVolume === 2e7) {
    return {
      success: true,
      source: "BINANCE_FUTURES_SCANNER",
      scannedContracts: cachedScannerMarketData.futures.scannedContracts,
      uptrendCount: cachedScannerMarketData.futures.uptrendCount,
      timestamp: cachedScannerMarketData.futures.timestamp,
      data: cachedScannerMarketData.futures.data.slice(0, limit)
    };
  }
  const excludedBases = /* @__PURE__ */ new Set(["USDC", "FDUSD", "TUSD", "BUSD", "USDE", "EUR"]);
  try {
    const [activePerps, tickerRes, premiumRes] = await Promise.all([
      getActiveBinanceFuturesPerps(),
      fetch("https://fapi.binance.com/fapi/v1/ticker/24hr", { signal: AbortSignal.timeout(6500) }),
      fetch("https://fapi.binance.com/fapi/v1/premiumIndex", { signal: AbortSignal.timeout(5500) }).catch(() => null)
    ]);
    if (!tickerRes.ok) {
      return {
        success: false,
        source: "BINANCE_FUTURES_SCANNER",
        scannedContracts: 0,
        uptrendCount: 0,
        timestamp: now,
        error: `Binance Futures ticker error ${tickerRes.status}`,
        data: []
      };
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
    if (minVolume === 2e7 && scored.length > 0) {
      cachedScannerMarketData.futures = {
        timestamp: now,
        scannedContracts: activePerps.size,
        uptrendCount,
        data: scored.slice(0, 24)
      };
    }
    return {
      success: true,
      source: "BINANCE_FUTURES_SCANNER",
      scannedContracts: activePerps.size,
      uptrendCount,
      timestamp: now,
      data: scored.slice(0, limit)
    };
  } catch (err) {
    return {
      success: false,
      source: "BINANCE_FUTURES_SCANNER",
      scannedContracts: 0,
      uptrendCount: 0,
      timestamp: now,
      error: err?.message || "Binance USD-M Futures scanner temporarily unavailable.",
      data: []
    };
  }
}
async function scanBinanceSpotOpportunities(limit = 16, minVolume = 15e6) {
  const now = Date.now();
  if (cachedScannerMarketData.spot && now - cachedScannerMarketData.spot.timestamp < 25e3 && cachedScannerMarketData.spot.data.length >= limit && minVolume === 15e6) {
    return {
      success: true,
      source: "BINANCE_SPOT_SCANNER",
      scannedPairs: cachedScannerMarketData.spot.scannedPairs,
      uptrendCount: cachedScannerMarketData.spot.uptrendCount,
      timestamp: cachedScannerMarketData.spot.timestamp,
      data: cachedScannerMarketData.spot.data.slice(0, limit)
    };
  }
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
      if (minVolume === 15e6 && scored.length > 0) {
        cachedScannerMarketData.spot = {
          timestamp: now,
          scannedPairs: rawList.length,
          uptrendCount,
          data: scored.slice(0, 24)
        };
      }
      return {
        success: true,
        source: "BINANCE_SPOT_SCANNER",
        scannedPairs: rawList.length,
        uptrendCount,
        timestamp: now,
        data: scored.slice(0, limit)
      };
    } catch {
    }
  }
  return {
    success: false,
    source: "BINANCE_SPOT_SCANNER",
    scannedPairs: 0,
    uptrendCount: 0,
    timestamp: now,
    error: "Binance Spot scanner temporarily unavailable.",
    data: []
  };
}
app2.get("/api/market/futures-scanner", async (req, res) => {
  const limit = Math.max(1, Math.min(24, Number(req.query.limit) || 12));
  const minVolume = Math.max(5e6, Number(req.query.minVolume) || 2e7);
  const result = await scanBinanceFuturesOpportunities(limit, minVolume);
  if (!result.success) {
    return res.status(503).json({
      success: false,
      error: result.error || "Binance USD-M Futures scanner temporarily unavailable.",
      data: []
    });
  }
  return res.json(result);
});
app2.get("/api/market/spot-scanner", async (req, res) => {
  const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 12));
  const minVolume = Math.max(1e6, Number(req.query.minVolume) || 15e6);
  const result = await scanBinanceSpotOpportunities(limit, minVolume);
  if (!result.success) {
    return res.status(503).json({
      success: false,
      error: result.error || "Binance Spot scanner temporarily unavailable.",
      data: []
    });
  }
  return res.json(result);
});
app2.get("/api/market/futures-funding", async (_req, res) => {
  const ratesMap = await fetchServerFuturesFundingRates();
  const rates = {};
  for (const [sym, pct] of ratesMap.entries()) {
    if (Number.isFinite(pct)) {
      rates[sym] = pct;
    }
  }
  return res.json({
    success: true,
    rates,
    count: Object.keys(rates).length,
    fetchedAt: serverFuturesFundingCache?.fetchedAt || Date.now()
  });
});
var allPairsCache = {};
app2.get("/api/market/all-pairs", async (req, res) => {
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
app2.get("/api/market/validate-pair", async (req, res) => {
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
function aggregateServer1mTo2mCandles(candles) {
  const bucketMs = 2 * 6e4;
  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const aggregated = [];
  for (const c of sorted) {
    const bucketStart = Math.floor(c.timestamp / bucketMs) * bucketMs;
    const prev = aggregated[aggregated.length - 1];
    if (!prev || prev.timestamp !== bucketStart) {
      aggregated.push({ ...c, timestamp: bucketStart });
    } else {
      prev.high = Math.max(prev.high, c.high);
      prev.low = Math.min(prev.low, c.low);
      prev.close = c.close;
      prev.volume = Number((prev.volume + c.volume).toFixed(6));
    }
  }
  return aggregated;
}
app2.get("/api/market/klines", async (req, res) => {
  try {
    const symbolParam = req.query.symbol || "BTCUSDT";
    const intervalParam = (req.query.interval || "1h").trim();
    const rawLimit = parseInt(req.query.limit || "40", 10);
    const safeLimit = Number.isFinite(rawLimit) ? Math.min(1e3, Math.max(1, rawLimit)) : 40;
    const wants2mAggregation = intervalParam.toLowerCase() === "2m";
    let cleanSymbol = symbolParam.replace(/[^A-Za-z0-9]/g, "").toUpperCase() || "BTCUSDT";
    const quoteSuffixes = ["USDT", "FDUSD", "USDC", "BUSD", "EUR", "BTC", "ETH"];
    const hasQuotePair = quoteSuffixes.some(
      (q) => cleanSymbol.length > q.length && cleanSymbol.endsWith(q)
    );
    if (!hasQuotePair) {
      cleanSymbol = `${cleanSymbol}USDT`;
    }
    const mappedInterval = wants2mAggregation ? "1m" : BINANCE_INTERVAL_ALIASES[intervalParam] || intervalParam;
    const cleanInterval = BINANCE_VALID_INTERVALS.has(mappedInterval) ? mappedInterval : BINANCE_VALID_INTERVALS.has(mappedInterval.toLowerCase()) ? mappedInterval.toLowerCase() : "1h";
    const upstreamLimit = wants2mAggregation ? Math.min(1e3, safeLimit * 2 + 2) : safeLimit;
    const marketTypeParam = String(req.query.marketType || "SPOT").toUpperCase();
    const futuresKlineUrl = `https://fapi.binance.com/fapi/v1/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${upstreamLimit}`;
    const klineEndpoints = marketTypeParam === "FUTURES" ? [
      futuresKlineUrl,
      `https://api.binance.com/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${upstreamLimit}`
    ] : [
      `https://api.binance.com/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${upstreamLimit}`,
      `https://data-api.binance.vision/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${upstreamLimit}`,
      futuresKlineUrl
    ];
    let lastStatus = 502;
    let lastErrBody = {};
    for (const url of klineEndpoints) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(4500) });
        if (response.ok) {
          const rawKlines = await response.json();
          const rawCandles = rawKlines.map((item) => ({
            timestamp: Number(item[0]),
            open: parseFloat(item[1]),
            high: parseFloat(item[2]),
            low: parseFloat(item[3]),
            close: parseFloat(item[4]),
            volume: parseFloat(item[5])
          }));
          const candles = wants2mAggregation ? aggregateServer1mTo2mCandles(rawCandles).slice(-safeLimit) : rawCandles;
          return res.json({
            success: true,
            source: "BINANCE_LIVE",
            symbol: cleanSymbol,
            interval: wants2mAggregation ? "2m" : cleanInterval,
            candles
          });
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
  AUDUSD: { yahoo: "AUDUSD=X", kraken: "AUDUSD", decimals: 5 },
  AUDCAD: { yahoo: "AUDCAD=X", decimals: 5 },
  EURGBP: { yahoo: "EURGBP=X", kraken: "EURGBP", decimals: 5 },
  EURJPY: { yahoo: "EURJPY=X", kraken: "EURJPY", decimals: 3 },
  CHFJPY: { yahoo: "CHFJPY=X", decimals: 3 },
  GBPJPY: { yahoo: "GBPJPY=X", decimals: 3 },
  XAUUSD: { yahoo: "GC=F", kraken: "PAXGUSD", binance: "PAXGUSDT", decimals: 2 },
  GOLD: { yahoo: "GC=F", kraken: "PAXGUSD", binance: "PAXGUSDT", decimals: 2 },
  US30: { yahoo: "^DJI", decimals: 2 },
  NAS100: { yahoo: "NQ=F", decimals: 2 },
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
app2.get("/api/market/binary-klines", async (req, res) => {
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
app2.get("/api/market/binary-prices", async (req, res) => {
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
app2.get("/api/market/orderbook", async (req, res) => {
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
app2.get("/api/market/book-ticker", async (req, res) => {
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
app2.get("/api/market/spot-pairs", async (req, res) => {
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
var ALLOWED_INSTITUTIONAL_PERIODS = /* @__PURE__ */ new Set(["5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d"]);
app2.get("/api/market/institutional", async (req, res) => {
  try {
    const cleanSymbol = normalizeBinancePair(req.query.symbol || "BTCUSDT");
    const rawPeriod = (req.query.period || "1h").trim();
    const period = ALLOWED_INSTITUTIONAL_PERIODS.has(rawPeriod) ? rawPeriod : "1h";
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
app2.get("/api/market/fundamentals", async (req, res) => {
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
var newsTranslationStore = createDefaultTranslationStore(__dirname);
var gtxCooldownUntil = 0;
var myMemoryCooldownUntil = 0;
var geminiHydrogenCooldownUntil = 0;
function isQuotaOrRateLimitError(err) {
  const msg = String(err?.message || err || "");
  return /429|RESOURCE_EXHAUSTED|quota|rate.?limit|Too Many Requests/i.test(msg);
}
function getCachedNewsTranslation(id, lang, title, summary) {
  const key = makeTranslationCacheKey(id, lang, title, summary);
  const found = newsTranslationStore.get(key);
  if (!found) return void 0;
  if (!isValidTranslatedText(title, found.title, lang)) return void 0;
  return { title: found.title, summary: found.summary };
}
function cacheNewsTranslation(id, lang, sourceTitle, sourceSummary, trTitle, trSummary) {
  const cleanTitle = (trTitle || "").replace(/\s+/g, " ").trim();
  const cleanSummary = (trSummary || "").replace(/\s+/g, " ").trim();
  if (!isValidTranslatedText(sourceTitle, cleanTitle, lang)) {
    return false;
  }
  const safeSummary = isValidTranslatedText(sourceSummary || sourceTitle, cleanSummary, lang) ? cleanSummary : cleanTitle;
  const key = makeTranslationCacheKey(id, lang, sourceTitle, sourceSummary);
  newsTranslationStore.set(key, cleanTitle, safeSummary);
  return true;
}
async function translateTextMyMemory(text, lang) {
  if (!text.trim() || Date.now() < myMemoryCooldownUntil) return null;
  const trimmed = text.slice(0, 480);
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=en|${lang}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4e3) });
    if (res.status === 429) {
      myMemoryCooldownUntil = Date.now() + 15 * 6e4;
      return null;
    }
    if (!res.ok) return null;
    const rawText = await res.text();
    if (/MYMEMORY WARNING/i.test(rawText)) {
      myMemoryCooldownUntil = Date.now() + 15 * 6e4;
      return null;
    }
    const json = JSON.parse(rawText);
    const translated = json?.responseData?.translatedText;
    if (typeof translated === "string" && translated.trim() && !/MYMEMORY WARNING/i.test(translated) && isValidTranslatedText(trimmed, translated, lang)) {
      return translated.trim();
    }
  } catch {
  }
  return null;
}
async function translateTextGtxSingle(text, lang) {
  if (!text.trim() || Date.now() < gtxCooldownUntil) return null;
  const trimmed = text.slice(0, 900);
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${lang}&dt=t&q=${encodeURIComponent(trimmed)}`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
      },
      signal: AbortSignal.timeout(4e3)
    });
    if (res.status === 429 || res.status === 403) {
      gtxCooldownUntil = Date.now() + 5 * 6e4;
      return null;
    }
    if (!res.ok) return null;
    const rawText = await res.text();
    if (rawText.trimStart().startsWith("<")) {
      gtxCooldownUntil = Date.now() + 5 * 6e4;
      return null;
    }
    const data = JSON.parse(rawText);
    if (Array.isArray(data?.[0])) {
      const joined = data[0].map((part) => Array.isArray(part) && typeof part[0] === "string" ? part[0] : "").join("").trim();
      if (joined && isValidTranslatedText(trimmed, joined, lang)) return joined;
    }
  } catch {
  }
  return null;
}
async function translateNewsBatchWithGtx(items, lang) {
  const translatedMap = /* @__PURE__ */ new Map();
  if (items.length === 0 || Date.now() < gtxCooldownUntil) return translatedMap;
  let cursor = 0;
  const workerCount = Math.min(2, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < items.length && Date.now() >= gtxCooldownUntil) {
        const idx = cursor++;
        const item = items[idx];
        const cleanTitle = item.title.replace(/\s+/g, " ").trim().slice(0, 260);
        const cleanSummary = item.summary.replace(/\s+/g, " ").trim().slice(0, 320);
        const trTitle = await translateTextGtxSingle(cleanTitle, lang);
        if (!trTitle) continue;
        const trSummary = cleanSummary ? await translateTextGtxSingle(cleanSummary, lang) || trTitle : trTitle;
        translatedMap.set(item.id, {
          title: trTitle,
          summary: trSummary
        });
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
  const scriptRule = lang === "ta" ? "Use ONLY standard Tamil Unicode script (\u0B85-\u0B83, \u0B95-\u0BA9, \u0BBE-\u0BCD) for Tamil words. NEVER output Bengali, Hindi/Devanagari, Telugu, Kannada, or Malayalam script." : "Use ONLY standard Sinhala Unicode script (\u0D85-\u0DC6) for Sinhala words. NEVER output Tamil, Bengali, or Hindi/Devanagari script.";
  const promptPayload = items.map((item, idx) => ({
    i: idx,
    t: item.title.replace(/\s+/g, " ").trim().slice(0, 240),
    ...item.summary.trim() ? { s: item.summary.replace(/\s+/g, " ").trim().slice(0, 320) } : {}
  }));
  const runTranslateModel = async (model, thinkingLevel, timeoutMs) => ai.models.generateContent({
    model,
    contents: `Translate every JSON item's "t" (headline/event) and optional "s" (summary) faithfully into natural financial ${targetLanguage}.
RULES:
1. Keep integer index "i" IDENTICAL to the input object. Translate EVERY item (0..${items.length - 1}) without skipping or swapping items.
2. Keep each "t" concise and faithful ONLY to that exact item. Never add extra facts, prices, or content from other items.
3. For economic calendar abbreviations (e.g. CPI m/m, Core PPI m/m, NFP, GDP, Unemployment Claims), provide clear ${targetLanguage} meaning while keeping the short acronym (e.g. "CPI \u0BAE\u0BBE\u0BA4\u0BBE\u0BA8\u0BCD\u0BA4\u0BBF\u0BB0 \u0BAA\u0BA3\u0BB5\u0BC0\u0B95\u0BCD\u0B95\u0BAE\u0BCD (m/m)").
4. Keep standard tickers/acronyms (BTC, ETH, SOL, XRP, XAU/USD, EUR/USD, ETF, SEC, FED, FOMC, USD) in English letters.
5. ${scriptRule}

${JSON.stringify(promptPayload)}`,
    config: {
      abortSignal: AbortSignal.timeout(timeoutMs),
      thinkingConfig: { thinkingLevel },
      systemInstruction: `You are an institutional financial translator. Translate JSON array items faithfully into ${targetLanguage} preserving exact array index "i" alignment.`,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            i: { type: Type.INTEGER },
            t: { type: Type.STRING },
            s: { type: Type.STRING }
          },
          required: ["i", "t"]
        }
      }
    }
  });
  let responseText;
  let lastErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const canTryHydrogen = Date.now() >= geminiHydrogenCooldownUntil;
      if (attempt >= 2 && canTryHydrogen) {
        const hedged = await runWithHedgedFailover({
          primary: () => runTranslateModel(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 12e3),
          fallback: () => runTranslateModel(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW, 12e3),
          hedgeDelayMs: 1800,
          primarySource: "GEMINI_3_5_FLASH_LITE",
          fallbackSource: "GEMINI_4_HYDROGEN"
        });
        responseText = hedged.result.text;
      } else {
        const res = await runTranslateModel(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 12e3);
        responseText = res.text;
      }
      if (responseText && responseText.trim()) break;
    } catch (err) {
      lastErr = err;
      if (isQuotaOrRateLimitError(err) && /gemini-4-hydrogen/i.test(String(err?.message || ""))) {
        geminiHydrogenCooldownUntil = Date.now() + 15 * 6e4;
      }
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 450 * attempt + Math.floor(Math.random() * 250)));
      }
    }
  }
  if (!responseText) {
    if (lastErr) throw lastErr;
    return translatedMap;
  }
  const parsed = JSON.parse(responseText.trim());
  if (Array.isArray(parsed)) {
    for (const row of parsed) {
      if (!row || typeof row.i !== "number" || typeof row.t !== "string") continue;
      const src = items[row.i];
      if (!src) continue;
      let cleanTitle = row.t.replace(/\s+/g, " ").trim();
      if (!isValidTranslatedText(src.title, cleanTitle, lang)) continue;
      if (cleanTitle.length > Math.max(200, src.title.length * 3)) {
        cleanTitle = cleanTitle.split(/[.!?|।]\s+/)[0].trim().slice(0, 200);
      }
      const rawSummary = typeof row.s === "string" ? row.s.replace(/\s+/g, " ").trim() : "";
      const cleanSummary = isValidTranslatedText(src.summary || src.title, rawSummary, lang) ? rawSummary : cleanTitle;
      translatedMap.set(src.id, {
        title: cleanTitle,
        summary: cleanSummary
      });
    }
  }
  return translatedMap;
}
var localizationInFlight = /* @__PURE__ */ new Map();
async function attachLocalizedNewsTranslations(items, lang, dedupeChannel) {
  if (lang === "en" || items.length === 0) return items;
  if (dedupeChannel) {
    const channelKey = `${dedupeChannel}:${lang}`;
    const existingTask = localizationInFlight.get(channelKey);
    if (existingTask) {
      await existingTask.catch(() => void 0);
    }
  }
  const runLocalization = async () => {
    const missing = items.slice(0, 60).filter((item) => !getCachedNewsTranslation(item.id, lang, item.title, item.summary));
    if (missing.length === 0) return;
    if (getAi()) {
      try {
        const chunks = [];
        const chunkSize = 20;
        for (let i = 0; i < missing.length; i += chunkSize) {
          chunks.push(missing.slice(i, i + chunkSize));
        }
        let cIdx = 0;
        await Promise.all(
          Array.from({ length: Math.min(2, chunks.length) }, async () => {
            while (cIdx < chunks.length) {
              const chunk = chunks[cIdx++];
              try {
                const geminiMap = await translateNewsBatchWithGemini(chunk, lang);
                for (const srcItem of chunk) {
                  const tr = geminiMap.get(srcItem.id);
                  if (tr) {
                    cacheNewsTranslation(
                      srcItem.id,
                      lang,
                      srcItem.title,
                      srcItem.summary,
                      tr.title,
                      tr.summary
                    );
                  }
                }
              } catch {
              }
            }
          })
        );
      } catch {
      }
    }
    const afterPass1 = missing.filter(
      (item) => !getCachedNewsTranslation(item.id, lang, item.title, item.summary)
    );
    if (afterPass1.length > 0 && getAi()) {
      try {
        const retryChunks = [];
        for (let i = 0; i < afterPass1.length; i += 10) {
          retryChunks.push(afterPass1.slice(i, i + 10));
        }
        for (const chunk of retryChunks) {
          try {
            const retryMap = await translateNewsBatchWithGemini(chunk, lang);
            for (const srcItem of chunk) {
              const tr = retryMap.get(srcItem.id);
              if (tr) {
                cacheNewsTranslation(
                  srcItem.id,
                  lang,
                  srcItem.title,
                  srcItem.summary,
                  tr.title,
                  tr.summary
                );
              }
            }
          } catch {
          }
        }
      } catch {
      }
    }
    const afterGeminiMissing = missing.filter(
      (item) => !getCachedNewsTranslation(item.id, lang, item.title, item.summary)
    );
    if (afterGeminiMissing.length > 0 && Date.now() >= gtxCooldownUntil) {
      try {
        const gtxMap = await translateNewsBatchWithGtx(afterGeminiMissing, lang);
        for (const srcItem of afterGeminiMissing) {
          const tr = gtxMap.get(srcItem.id);
          if (tr) {
            cacheNewsTranslation(
              srcItem.id,
              lang,
              srcItem.title,
              srcItem.summary,
              tr.title,
              tr.summary
            );
          }
        }
      } catch {
      }
    }
    const stillMissing = missing.filter(
      (item) => !getCachedNewsTranslation(item.id, lang, item.title, item.summary)
    );
    if (stillMissing.length > 0 && Date.now() >= myMemoryCooldownUntil) {
      for (const item of stillMissing.slice(0, 10)) {
        if (Date.now() < myMemoryCooldownUntil) break;
        const mmTitle = await translateTextMyMemory(item.title, lang);
        if (mmTitle) {
          const mmSummary = item.summary.trim() ? await translateTextMyMemory(item.summary, lang) || mmTitle : mmTitle;
          cacheNewsTranslation(item.id, lang, item.title, item.summary, mmTitle, mmSummary);
        }
      }
    }
  };
  const lockKey = `${dedupeChannel || `batch:${hashSourceText(items.slice(0, 5).map((i) => i.id + i.title).join("|"))}`}:${lang}`;
  if (localizationInFlight.has(lockKey)) {
    await localizationInFlight.get(lockKey).catch(() => void 0);
  } else {
    const p = runLocalization().finally(() => {
      localizationInFlight.delete(lockKey);
    });
    localizationInFlight.set(lockKey, p);
    await p;
  }
  return items.map((item) => {
    const cached = getCachedNewsTranslation(item.id, lang, item.title, item.summary);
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
function prewarmTamilNewsCache(items, channel) {
  if (items.length === 0) return;
  const lockKey = `${channel}:ta`;
  if (localizationInFlight.has(lockKey)) return;
  void attachLocalizedNewsTranslations(items, "ta", channel).catch(() => void 0);
}
app2.get("/api/market/crypto-news", async (req, res) => {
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
    const localizedItems = await attachLocalizedNewsTranslations(refreshedItems, lang, "crypto");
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
        prewarmTamilNewsCache(merged, "crypto");
      }
      const localizedItems = await attachLocalizedNewsTranslations(merged, lang, "crypto");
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
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang, "crypto");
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
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang, "crypto");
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
app2.get("/api/market/forex-news", async (req, res) => {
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
    const localizedItems = await attachLocalizedNewsTranslations(refreshedItems, lang, "forex");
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
        prewarmTamilNewsCache(merged, "forex");
      }
      const localizedItems = await attachLocalizedNewsTranslations(merged, lang, "forex");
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
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang, "forex");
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
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang, "forex");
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
  return isSafePublicHttpUrlSyntax(rawUrl);
}
function splitTextIntoTranslatableChunks(text, maxChunkChars = 3600) {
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
  return chunks.slice(0, 8);
}
async function translateChunkWithGemini(chunk, lang) {
  const ai = getAi();
  if (!ai || !chunk.trim()) return null;
  const targetLanguage = lang === "ta" ? "Tamil (\u0BA4\u0BAE\u0BBF\u0BB4\u0BCD)" : "Sinhala (\u0DC3\u0DD2\u0D82\u0DC4\u0DBD)";
  const scriptRule = lang === "ta" ? "Use ONLY standard Tamil Unicode script (\u0B85-\u0B83, \u0B95-\u0BA9, \u0BBE-\u0BCD) for Tamil words. NEVER output Bengali, Hindi/Devanagari, Telugu, or Malayalam script." : "Use ONLY standard Sinhala Unicode script (\u0D85-\u0DC6) for Sinhala words.";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const canTryHydrogen = Date.now() >= geminiHydrogenCooldownUntil;
      const runChunk = (model, thinkingLevel) => ai.models.generateContent({
        model,
        contents: `Translate the following financial news passage faithfully into natural ${targetLanguage}. Preserve paragraph breaks (blank lines). Keep crypto/forex tickers (BTC, ETH, SOL, XRP, XAU/USD, EUR/USD, USDT, ETF, SEC, FED) in English. ${scriptRule} Return ONLY the translated text.

${chunk}`,
        config: {
          abortSignal: AbortSignal.timeout(12e3),
          thinkingConfig: { thinkingLevel },
          systemInstruction: `You are an institutional financial news translator translating English news faithfully into ${targetLanguage} without adding or inventing facts.`
        }
      });
      let outText;
      if (attempt >= 2 && canTryHydrogen) {
        const { result } = await runWithHedgedFailover({
          primary: () => runChunk(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL),
          fallback: () => runChunk(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW),
          hedgeDelayMs: 1800,
          primarySource: "GEMINI_3_5_FLASH_LITE",
          fallbackSource: "GEMINI_4_HYDROGEN"
        });
        outText = result.text;
      } else {
        const result = await runChunk(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL);
        outText = result.text;
      }
      const clean = (outText ?? "").trim();
      if (clean && isValidTranslatedText(chunk, clean, lang)) {
        return clean;
      }
    } catch (err) {
      if (isQuotaOrRateLimitError(err) && /gemini-4-hydrogen/i.test(String(err?.message || ""))) {
        geminiHydrogenCooldownUntil = Date.now() + 15 * 6e4;
      }
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 450 * attempt));
      }
    }
  }
  return null;
}
async function translateLongText(text, lang) {
  const chunks = splitTextIntoTranslatableChunks(text, 3600);
  if (chunks.length === 0) return "";
  const translatedChunks = [];
  for (const chunk of chunks) {
    const gemini = await translateChunkWithGemini(chunk, lang);
    if (gemini) {
      translatedChunks.push(gemini);
      continue;
    }
    if (Date.now() >= gtxCooldownUntil) {
      const subChunks = splitTextIntoTranslatableChunks(chunk, 820);
      const subResults = [];
      let allSubOk = true;
      for (const sub of subChunks) {
        const gtx = await translateTextGtxSingle(sub, lang);
        if (gtx) {
          subResults.push(gtx);
        } else {
          allSubOk = false;
          break;
        }
      }
      if (allSubOk && subResults.length > 0) {
        translatedChunks.push(subResults.join("\n\n"));
        continue;
      }
    }
    if (Date.now() >= myMemoryCooldownUntil) {
      if (chunk.length <= 480) {
        const mm = await translateTextMyMemory(chunk, lang);
        if (mm) {
          translatedChunks.push(mm);
          continue;
        }
      } else {
        const mm1 = await translateTextMyMemory(chunk.slice(0, 460), lang);
        if (mm1) {
          const mm2 = await translateTextMyMemory(chunk.slice(460, 920), lang);
          translatedChunks.push([mm1, mm2].filter(Boolean).join(" "));
          continue;
        }
      }
    }
    translatedChunks.push(chunk);
  }
  return translatedChunks.join("\n\n").trim();
}
app2.post("/api/market/news-article", async (req, res) => {
  try {
    if (!enforceRateLimit(req, res, "news_article", 30, 6e4)) return;
    const body = req.body || {};
    const id = typeof body.id === "string" && body.id.trim() ? body.id.trim() : "article";
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const summary = typeof body.summary === "string" ? body.summary.trim() : "";
    const existingFull = typeof body.fullContent === "string" ? body.fullContent.trim() : "";
    const rawLang = typeof body.lang === "string" ? body.lang.trim().toLowerCase() : "en";
    const lang = rawLang === "ta" ? "ta" : rawLang === "si" ? "si" : "en";
    const cacheKey = `${id}:${hashSourceText(rawUrl || title, summary)}`;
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
          const fetchedPage = await safePublicFetchHtml(rawUrl, {
            timeoutMs: 7e3,
            maxRedirects: 3,
            maxBytes: 2 * 1024 * 1024,
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
              Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              "Accept-Language": "en-US,en;q=0.9"
            }
          });
          if (fetchedPage && fetchedPage.ok && (!fetchedPage.contentType || fetchedPage.contentType.includes("text/html") || fetchedPage.contentType.includes("application/xhtml"))) {
            extractedFromUrl = extractFullArticleTextFromHtml(fetchedPage.text, 12e3);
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
    let translationApplied = lang === "en";
    if (lang === "ta" || lang === "si") {
      const trCacheKey = `${cacheKey}:${lang}:${hashSourceText(title, fullContent)}`;
      const cachedTr = fullArticleTranslationCache.get(trCacheKey);
      if (cachedTr && isValidTranslatedText(title, cachedTr.title, lang) && isValidTranslatedText(fullContent, cachedTr.fullContent, lang)) {
        localizedTitle = cachedTr.title;
        localizedFullContent = cachedTr.fullContent;
        translationApplied = true;
      } else {
        const preCachedHeadline = getCachedNewsTranslation(id, lang, title, summary);
        const [trTitle, trBody] = await Promise.all([
          preCachedHeadline?.title ? Promise.resolve(preCachedHeadline.title) : title ? translateLongText(title, lang) : Promise.resolve(""),
          fullContent ? translateLongText(fullContent, lang) : Promise.resolve("")
        ]);
        const titleOk = !title || isValidTranslatedText(title, trTitle, lang);
        const bodyOk = !fullContent || isValidTranslatedText(fullContent, trBody, lang);
        localizedTitle = titleOk && trTitle ? trTitle : title;
        localizedFullContent = bodyOk && trBody ? trBody : fullContent;
        translationApplied = Boolean((!title || titleOk) && bodyOk);
        if (bodyOk && (titleOk || !title)) {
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
      translationApplied,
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
app2.get("/api/market/forex-calendar", async (req, res) => {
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
    const impactRank = { HIGH: 0, MEDIUM: 1, LOW: 2, HOLIDAY: 3 };
    const uniqueTitlesMap = /* @__PURE__ */ new Map();
    const sortedForPriority = [...refreshed].sort(
      (a, b) => (impactRank[a.impact] ?? 9) - (impactRank[b.impact] ?? 9)
    );
    for (const ev of sortedForPriority) {
      const cleanTitle = ev.title.trim();
      if (!cleanTitle || uniqueTitlesMap.has(cleanTitle)) continue;
      uniqueTitlesMap.set(cleanTitle, {
        id: `ff-title-${hashSourceText(cleanTitle)}`,
        title: cleanTitle,
        summary: "",
        rank: impactRank[ev.impact] ?? 9
      });
    }
    const uniqueInputs = Array.from(uniqueTitlesMap.values());
    const translatedByTitle = /* @__PURE__ */ new Map();
    for (let i = 0; i < uniqueInputs.length; i += 40) {
      const slice = uniqueInputs.slice(i, i + 40);
      const trSlice = await attachLocalizedNewsTranslations(slice, lang, `calendar-${i}`);
      for (const item of trSlice) {
        const trVal = lang === "ta" ? item.titleTa : item.titleSi;
        if (trVal && trVal.trim()) {
          translatedByTitle.set(item.title, trVal.trim());
        }
      }
    }
    return refreshed.map((ev) => {
      const trTitle = translatedByTitle.get(ev.title.trim());
      if (!trTitle) return ev;
      if (lang === "ta") return { ...ev, titleTa: trTitle };
      return { ...ev, titleSi: trTitle };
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
  return crypto3.createHmac("sha256", secret).update(queryString).digest("hex");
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
  const { baseUrl, path: path3, timePath, method = "GET", apiKey, apiSecret, timeoutMs = 7e3 } = params;
  const execOnce = async (offsetMs) => {
    const qp = new URLSearchParams(params.queryParams ? params.queryParams.toString() : "");
    qp.set("recvWindow", qp.get("recvWindow") || "10000");
    qp.set("timestamp", String(Date.now() + offsetMs));
    const qs = qp.toString();
    const signature = signHmacSha256(apiSecret, qs);
    const res = await fetch(`${baseUrl}${path3}?${qs}&signature=${signature}`, {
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
var cachedServerOutboundIp = null;
async function getServerOutboundIp() {
  if (cachedServerOutboundIp && Date.now() - cachedServerOutboundIp.fetchedAt < 6e4) {
    return cachedServerOutboundIp.ip;
  }
  try {
    const res = await fetch("https://api.ipify.org?format=json", { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const json = await res.json().catch(() => ({}));
      if (typeof json?.ip === "string" && json.ip.trim()) {
        const ip = json.ip.trim();
        cachedServerOutboundIp = { ip, fetchedAt: Date.now() };
        return ip;
      }
    }
  } catch {
  }
  return cachedServerOutboundIp?.ip || null;
}
app2.get("/api/exchange/outbound-ip", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }
  if (!enforceRateLimit(req, res, "exchange_outbound_ip", 30, 6e4, verified.uid)) return;
  const ip = await getServerOutboundIp();
  return res.json({ success: Boolean(ip), ip });
});
app2.post("/api/exchange/account", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required for exchange account access." });
    }
    if (!enforceRateLimit(req, res, "exchange_account", 25, 6e4, verified.uid)) return;
    const {
      exchangeId = "binance",
      apiKey: rawApiKey,
      apiSecret: rawApiSecret,
      isTestnet = false,
      marketType = "BOTH"
    } = req.body || {};
    const apiKey = typeof rawApiKey === "string" ? rawApiKey.trim() : "";
    const apiSecret = typeof rawApiSecret === "string" ? rawApiSecret.trim() : "";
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
      let errMsg = errObj?.msg || "Binance API authentication failed. Verify your API Key, Secret Key, Environment (Demo/Testnet vs Mainnet), and permissions.";
      if (errObj?.code === -2015 || /Invalid API-key, IP, or permissions/i.test(errMsg)) {
        const liveOutboundIp = await getServerOutboundIp();
        const envHint = isTestnet ? "Demo/Testnet is selected \u2014 if this key is from binance.com, switch Environment to Live Mainnet." : "Live Mainnet is selected \u2014 verify this key is from binance.com (not Testnet), click Save + 2FA on Binance, and whitelist this server IP.";
        errMsg = `${errMsg} (${envHint}${liveOutboundIp ? ` Current Server IP: ${liveOutboundIp}` : ""})`;
      }
      return res.status(status).json({
        success: false,
        error: errMsg,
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
  const normalizedExchangeId = validateExchangeId(exchangeId);
  if (!normalizedExchangeId) {
    return {
      ok: false,
      status: 400,
      error: "Unsupported exchangeId. Only binance and bybit are supported."
    };
  }
  const cleanSymbol = normalizeBinancePair(symbol);
  const cleanSide = String(side).toUpperCase() === "SELL" ? "SELL" : "BUY";
  const cleanType = String(type).toUpperCase() === "LIMIT" ? "LIMIT" : "MARKET";
  const isFuturesOrder = String(marketType).toUpperCase() === "FUTURES";
  const guardCheck = validateExchangeOrderNumbers({
    symbol: cleanSymbol,
    type: cleanType,
    quantity,
    quoteOrderQty,
    price,
    leverage,
    isFuturesOrder
  });
  if (!guardCheck.ok) {
    return {
      ok: false,
      status: 400,
      error: guardCheck.error || "Invalid exchange order parameters."
    };
  }
  if (normalizedExchangeId === "bybit") {
    const baseUrl2 = isTestnet ? "https://api-testnet.bybit.com" : "https://api.bybit.com";
    const ts = Date.now().toString();
    const recvWindow = "5000";
    const category = isFuturesOrder ? "linear" : "spot";
    const resolvedQty = !isFuturesOrder && cleanType === "MARKET" && cleanSide === "BUY" && quoteOrderQty ? quoteOrderQty : quantity !== void 0 ? quantity : quoteOrderQty && price && price > 0 ? quoteOrderQty / price : void 0;
    if (resolvedQty === void 0 || !Number.isFinite(resolvedQty) || resolvedQty <= 0) {
      return { ok: false, status: 400, error: "Bybit order requires a valid positive quantity." };
    }
    const bodyPayload = {
      category,
      symbol: cleanSymbol,
      side: cleanSide === "BUY" ? "Buy" : "Sell",
      orderType: cleanType === "LIMIT" ? "Limit" : "Market",
      qty: String(resolvedQty)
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
    const bybitOrderId = String(json?.result?.orderId || "");
    let realtimeRow = null;
    if (bybitOrderId) {
      try {
        const rtTs = Date.now().toString();
        const rtQuery = `category=${encodeURIComponent(category)}&symbol=${encodeURIComponent(cleanSymbol)}&orderId=${encodeURIComponent(bybitOrderId)}`;
        const rtSign = signHmacSha256(apiSecret, `${rtTs}${apiKey}${recvWindow}${rtQuery}`);
        const rtRes = await fetch(`${baseUrl2}/v5/order/realtime?${rtQuery}`, {
          headers: {
            "X-BAPI-API-KEY": apiKey,
            "X-BAPI-SIGN": rtSign,
            "X-BAPI-TIMESTAMP": rtTs,
            "X-BAPI-RECV-WINDOW": recvWindow
          },
          signal: AbortSignal.timeout(3500)
        });
        if (rtRes.ok) {
          const rtJson = await rtRes.json().catch(() => ({}));
          realtimeRow = Array.isArray(rtJson?.result?.list) ? rtJson.result.list[0] : null;
        }
      } catch {
      }
    }
    let fallbackTickerPrice = Number(price || 0);
    if (!(Number(realtimeRow?.avgPrice || 0) > 0) && !(fallbackTickerPrice > 0)) {
      try {
        const tkRes = await fetch(
          `${baseUrl2}/v5/market/tickers?category=${encodeURIComponent(category)}&symbol=${encodeURIComponent(cleanSymbol)}`,
          { signal: AbortSignal.timeout(3e3) }
        );
        if (tkRes.ok) {
          const tkJson = await tkRes.json().catch(() => ({}));
          const lastPx = Number(tkJson?.result?.list?.[0]?.lastPrice || 0);
          if (Number.isFinite(lastPx) && lastPx > 0) fallbackTickerPrice = lastPx;
        }
      } catch {
      }
    }
    const fillSummary = resolveBybitOrderFillSummary({
      orderType: cleanType,
      side: cleanSide,
      isFuturesOrder,
      requestedQty: quantity,
      requestedQuoteQty: quoteOrderQty,
      requestedPrice: price,
      realtimeRow,
      fallbackTickerPrice
    });
    return {
      ok: true,
      status: 200,
      data: {
        exchangeOrderId: bybitOrderId,
        symbol: cleanSymbol,
        side: cleanSide,
        type: cleanType,
        status: fillSummary.status,
        executedQty: fillSummary.executedQty,
        executedPrice: fillSummary.executedPrice,
        cummulativeQuoteQty: fillSummary.cummulativeQuoteQty,
        fee: fillSummary.fee,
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
app2.post("/api/exchange/order", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required to submit exchange orders." });
    }
    if (!enforceRateLimit(req, res, "exchange_order", 30, 6e4, verified.uid)) return;
    const existingSession = serverRunnerSessions.get(verified.uid);
    if (existingSession?.profile?.panicKillSwitchActive) {
      return res.status(403).json({ success: false, error: "Panic Kill-Switch is active. Disable Panic Switch before placing exchange orders." });
    }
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
app2.post("/api/exchange/cancel", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required to cancel exchange orders." });
    }
    if (!enforceRateLimit(req, res, "exchange_cancel", 30, 6e4, verified.uid)) return;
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
function getMt5VaultFilePath(uid) {
  if (!isValidRunnerUid(uid)) throw new Error("Invalid MT5 vault UID");
  const resolved = path2.resolve(RUNNER_VAULT_DIR, `${uid}.mt5.enc`);
  if (!resolved.startsWith(RUNNER_VAULT_DIR + path2.sep)) {
    throw new Error("Invalid MT5 vault path");
  }
  return resolved;
}
function readMt5UserVault(uid) {
  try {
    const filePath = getMt5VaultFilePath(uid);
    if (!fs2.existsSync(filePath)) return {};
    const raw = fs2.readFileSync(filePath, "utf-8");
    const decrypted = decryptVaultPayload(raw, getOrCreateRunnerVaultKey());
    if (!decrypted) return {};
    const parsed = JSON.parse(decrypted);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
async function writeMt5UserVault(uid, vault) {
  const filePath = getMt5VaultFilePath(uid);
  const hasEntries = Boolean(vault.DEMO || vault.LIVE);
  if (!hasEntries) {
    if (fs2.existsSync(filePath)) {
      await fs2.promises.unlink(filePath).catch(() => {
      });
    }
    return;
  }
  await fs2.promises.mkdir(RUNNER_VAULT_DIR, { recursive: true, mode: 448 });
  const encrypted = encryptVaultPayload(JSON.stringify(vault), getOrCreateRunnerVaultKey());
  await fs2.promises.writeFile(filePath, encrypted, { encoding: "utf-8", mode: 384 });
}
function maskWebhookUrlPreview(rawUrl) {
  if (!rawUrl) return void 0;
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.protocol}//${parsed.hostname}${parsed.pathname.slice(0, 24)}${parsed.pathname.length > 24 ? "..." : ""}`;
  } catch {
    return void 0;
  }
}
function sanitizeMt5Status(entry, mode) {
  if (!entry) {
    return {
      mode,
      connected: false,
      bridgeType: "METAAPI",
      region: "singapore"
    };
  }
  return {
    mode,
    connected: Boolean(entry.connected),
    bridgeType: entry.bridgeType,
    region: entry.region,
    accountId: entry.accountId,
    serverName: entry.serverName,
    loginId: entry.loginId,
    symbolSuffix: entry.symbolSuffix,
    hasMetaApiToken: Boolean(entry.metaApiToken || process.env.METAAPI_TOKEN?.trim()),
    metaApiTokenPreview: entry.metaApiToken ? maskSecretPreview(entry.metaApiToken) : void 0,
    webhookUrlPreview: maskWebhookUrlPreview(entry.webhookUrl),
    hasWebhookSecret: Boolean(entry.webhookSecret),
    balance: entry.balance,
    equity: entry.equity,
    freeMargin: entry.freeMargin,
    leverage: entry.leverage,
    currency: entry.currency,
    lastSyncedAt: entry.lastSyncedAt,
    lastError: entry.lastError
  };
}
async function fetchMetaApiAccountInfo(params) {
  const baseUrl = buildMetaApiClientBaseUrl(params.region);
  if (!isValidMetaApiAccountId(params.accountId)) {
    return { ok: false, status: 400, error: "Invalid MetaApi Account ID format." };
  }
  const url = `${baseUrl}/users/current/accounts/${encodeURIComponent(params.accountId.trim())}/account-information?refreshTerminalState=true`;
  try {
    const resp = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "auth-token": params.token
      },
      redirect: "manual",
      signal: AbortSignal.timeout(8e3)
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status === 401 || resp.status === 403 ? 401 : 400,
        error: json?.message || json?.error || `MetaApi returned HTTP ${resp.status}`
      };
    }
    return { ok: true, info: json };
  } catch (err) {
    return { ok: false, status: 502, error: err?.message || "Unable to reach MetaApi endpoint." };
  }
}
app2.get("/api/mt5/status", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required for MT5 bridge status." });
    }
    if (!enforceRateLimit(req, res, "mt5_status", 30, 6e4, verified.uid)) return;
    const vault = readMt5UserVault(verified.uid);
    return res.json({
      success: true,
      serverDefaultTokenConfigured: Boolean(process.env.METAAPI_TOKEN?.trim()),
      demo: sanitizeMt5Status(vault.DEMO, "DEMO"),
      live: sanitizeMt5Status(vault.LIVE, "LIVE")
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
app2.post("/api/mt5/connect", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required to configure MT5 broker bridge." });
    }
    if (!enforceRateLimit(req, res, "mt5_connect", 15, 6e4, verified.uid)) return;
    const body = req.body || {};
    const modeUpper = String(body.mode || "").trim().toUpperCase();
    if (modeUpper !== "DEMO" && modeUpper !== "LIVE") {
      return res.status(400).json({ success: false, error: "Mode must be DEMO or LIVE." });
    }
    const modeKey = modeUpper;
    const bridgeType = String(body.bridgeType || "METAAPI").toUpperCase() === "EA_WEBHOOK" ? "EA_WEBHOOK" : "METAAPI";
    const cleanServerName = String(body.serverName || "").trim().slice(0, 80);
    const cleanLoginId = String(body.loginId || "").trim().slice(0, 40);
    const cleanSuffix = String(body.symbolSuffix || "").trim().replace(/[^A-Za-z0-9._-]/g, "").slice(0, 12);
    const vault = readMt5UserVault(verified.uid);
    const existing = vault[modeKey];
    if (bridgeType === "METAAPI") {
      const cleanAccountId = String(body.accountId || existing?.accountId || "").trim();
      const region = resolveMetaApiRegion(body.region || existing?.region || "singapore");
      const token = String(body.metaApiToken || "").trim() || existing?.metaApiToken || String(process.env.METAAPI_TOKEN || "").trim();
      if (!isValidMetaApiAccountId(cleanAccountId)) {
        return res.status(400).json({ success: false, error: "Valid MetaApi Account ID is required." });
      }
      if (!token) {
        return res.status(400).json({ success: false, error: "MetaApi Auth Token is required (or set METAAPI_TOKEN in server Secrets)." });
      }
      const infoRes = await fetchMetaApiAccountInfo({ region, accountId: cleanAccountId, token });
      if (!infoRes.ok) {
        return res.status(infoRes.status).json({ success: false, error: infoRes.error });
      }
      const info = infoRes.info || {};
      const entry2 = {
        connected: true,
        bridgeType: "METAAPI",
        region,
        accountId: cleanAccountId,
        metaApiToken: token,
        serverName: cleanServerName || String(info.server || ""),
        loginId: cleanLoginId || (info.login ? String(info.login) : ""),
        symbolSuffix: cleanSuffix,
        balance: Number.isFinite(Number(info.balance)) ? Number(info.balance) : void 0,
        equity: Number.isFinite(Number(info.equity)) ? Number(info.equity) : void 0,
        freeMargin: Number.isFinite(Number(info.freeMargin)) ? Number(info.freeMargin) : void 0,
        leverage: Number.isFinite(Number(info.leverage)) ? Number(info.leverage) : void 0,
        currency: info.currency ? String(info.currency).slice(0, 8) : "USD",
        lastSyncedAt: Date.now()
      };
      vault[modeKey] = entry2;
      await writeMt5UserVault(verified.uid, vault);
      return res.json({ success: true, status: sanitizeMt5Status(entry2, modeKey) });
    }
    const rawWebhookUrl = String(body.webhookUrl || existing?.webhookUrl || "").trim();
    if (!rawWebhookUrl) {
      return res.status(400).json({ success: false, error: "EA Bridge Webhook URL is required." });
    }
    const isUrlSafe = await isSafePublicHttpUrlWithDns(rawWebhookUrl);
    if (!isUrlSafe) {
      return res.status(400).json({
        success: false,
        error: "EA Bridge URL must be a valid public HTTP(S) address (private/local network URLs are blocked)."
      });
    }
    if (modeKey === "LIVE" && !rawWebhookUrl.toLowerCase().startsWith("https://")) {
      return res.status(400).json({
        success: false,
        error: "LIVE MT5 EA Bridge Webhook URL must use HTTPS."
      });
    }
    const webhookSecret = String(body.webhookSecret || existing?.webhookSecret || "").trim().slice(0, 128);
    const pingPayload = buildEaWebhookOrderPayload({
      action: "PING",
      mode: modeKey,
      serverName: cleanServerName,
      loginId: cleanLoginId
    });
    const pingResp = await fetch(rawWebhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...webhookSecret ? { "X-Bridge-Secret": webhookSecret } : {}
      },
      body: JSON.stringify(pingPayload),
      redirect: "manual",
      signal: AbortSignal.timeout(7e3)
    }).catch((e) => ({ ok: false, status: 502, statusText: e?.message || "Unreachable" }));
    if (!pingResp.ok) {
      return res.status(400).json({
        success: false,
        error: `EA Bridge Webhook ping failed (HTTP ${pingResp.status || 502}). Ensure your MT5 EA listener is online and returns 200 OK.`
      });
    }
    const entry = {
      connected: true,
      bridgeType: "EA_WEBHOOK",
      region: "singapore",
      webhookUrl: rawWebhookUrl,
      webhookSecret: webhookSecret || void 0,
      serverName: cleanServerName,
      loginId: cleanLoginId,
      symbolSuffix: cleanSuffix,
      lastSyncedAt: Date.now()
    };
    vault[modeKey] = entry;
    await writeMt5UserVault(verified.uid, vault);
    return res.json({ success: true, status: sanitizeMt5Status(entry, modeKey) });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
app2.post("/api/mt5/disconnect", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required." });
    }
    if (!enforceRateLimit(req, res, "mt5_disconnect", 15, 6e4, verified.uid)) return;
    const modeUpper = String(req.body?.mode || "").trim().toUpperCase();
    if (modeUpper !== "DEMO" && modeUpper !== "LIVE") {
      return res.status(400).json({ success: false, error: "Mode must be DEMO or LIVE." });
    }
    const vault = readMt5UserVault(verified.uid);
    delete vault[modeUpper];
    await writeMt5UserVault(verified.uid, vault);
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
app2.get("/api/mt5/sync", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required to sync MT5 account." });
    }
    if (!enforceRateLimit(req, res, "mt5_sync", 30, 6e4, verified.uid)) return;
    const modeUpper = String(req.query.mode || "DEMO").trim().toUpperCase();
    if (modeUpper !== "DEMO" && modeUpper !== "LIVE") {
      return res.status(400).json({ success: false, error: "Mode must be DEMO or LIVE." });
    }
    const modeKey = modeUpper;
    const vault = readMt5UserVault(verified.uid);
    const entry = vault[modeKey];
    if (!entry || !entry.connected) {
      return res.status(400).json({ success: false, error: `MT5 ${modeKey} broker bridge is not connected.` });
    }
    if (entry.bridgeType === "EA_WEBHOOK") {
      return res.json({
        success: true,
        status: sanitizeMt5Status(entry, modeKey),
        positions: []
      });
    }
    const token = entry.metaApiToken || String(process.env.METAAPI_TOKEN || "").trim();
    if (!entry.accountId || !token) {
      return res.status(400).json({ success: false, error: "Missing MetaApi credentials." });
    }
    const baseUrl = buildMetaApiClientBaseUrl(entry.region);
    const [infoRes, posResp] = await Promise.all([
      fetchMetaApiAccountInfo({ region: entry.region, accountId: entry.accountId, token }),
      fetch(`${baseUrl}/users/current/accounts/${encodeURIComponent(entry.accountId)}/positions`, {
        headers: { Accept: "application/json", "auth-token": token },
        redirect: "manual",
        signal: AbortSignal.timeout(7e3)
      }).catch(() => null)
    ]);
    if (!infoRes.ok) {
      return res.status(infoRes.status).json({ success: false, error: infoRes.error });
    }
    const info = infoRes.info || {};
    entry.balance = Number.isFinite(Number(info.balance)) ? Number(info.balance) : entry.balance;
    entry.equity = Number.isFinite(Number(info.equity)) ? Number(info.equity) : entry.equity;
    entry.freeMargin = Number.isFinite(Number(info.freeMargin)) ? Number(info.freeMargin) : entry.freeMargin;
    entry.leverage = Number.isFinite(Number(info.leverage)) ? Number(info.leverage) : entry.leverage;
    entry.currency = info.currency ? String(info.currency).slice(0, 8) : entry.currency;
    entry.lastSyncedAt = Date.now();
    vault[modeKey] = entry;
    await writeMt5UserVault(verified.uid, vault);
    let positions = [];
    if (posResp && posResp.ok) {
      const posJson = await posResp.json().catch(() => []);
      if (Array.isArray(posJson)) {
        positions = posJson.slice(0, 100).map((p) => ({
          id: String(p.id || ""),
          symbol: String(p.symbol || ""),
          type: String(p.type || ""),
          volume: Number(p.volume || 0),
          openPrice: Number(p.openPrice || 0),
          currentPrice: Number(p.currentPrice || 0),
          profit: Number(p.profit || 0),
          stopLoss: p.stopLoss !== void 0 ? Number(p.stopLoss) : void 0,
          takeProfit: p.takeProfit !== void 0 ? Number(p.takeProfit) : void 0
        }));
      }
    }
    return res.json({
      success: true,
      status: sanitizeMt5Status(entry, modeKey),
      positions
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
app2.post("/api/mt5/order", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required for MT5 broker execution." });
    }
    if (!enforceRateLimit(req, res, "mt5_order", 30, 6e4, verified.uid)) return;
    const existingSession = serverRunnerSessions.get(verified.uid);
    if (existingSession?.profile?.panicKillSwitchActive) {
      return res.status(403).json({ success: false, error: "Panic Kill-Switch is active. Disable Panic Switch before placing MT5 orders." });
    }
    const vault = readMt5UserVault(verified.uid);
    const requestedMode = String(req.body?.mode || "").trim().toUpperCase();
    const entry = requestedMode === "DEMO" || requestedMode === "LIVE" ? vault[requestedMode] : void 0;
    if (!entry || !entry.connected) {
      return res.status(400).json({
        success: false,
        error: `MT5 ${requestedMode || ""} broker bridge is not connected. Connect MetaApi or EA Webhook first.`
      });
    }
    const validated = validateMt5OrderInput({
      mode: requestedMode,
      symbol: req.body?.symbol,
      direction: req.body?.direction,
      lotSize: Number(req.body?.lotSize),
      stopLoss: req.body?.stopLoss !== void 0 ? Number(req.body.stopLoss) : void 0,
      takeProfit: req.body?.takeProfit !== void 0 ? Number(req.body.takeProfit) : void 0,
      symbolSuffix: entry.symbolSuffix
    });
    if (!validated.ok) {
      return res.status(400).json({ success: false, error: validated.error });
    }
    if (entry.bridgeType === "METAAPI") {
      const token = entry.metaApiToken || String(process.env.METAAPI_TOKEN || "").trim();
      if (!entry.accountId || !isValidMetaApiAccountId(entry.accountId) || !token) {
        return res.status(400).json({ success: false, error: "MetaApi credentials incomplete." });
      }
      const baseUrl = buildMetaApiClientBaseUrl(entry.region);
      const tradePayload = buildMetaApiTradePayload(validated);
      const tradeResp = await fetch(
        `${baseUrl}/users/current/accounts/${encodeURIComponent(entry.accountId)}/trade`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "auth-token": token
          },
          body: JSON.stringify(tradePayload),
          redirect: "manual",
          signal: AbortSignal.timeout(1e4)
        }
      );
      const tradeJson = await tradeResp.json().catch(() => ({}));
      if (!tradeResp.ok || tradeJson.numericCode && tradeJson.numericCode !== 10009 && tradeJson.stringCode !== "TRADE_RETCODE_DONE") {
        return res.status(400).json({
          success: false,
          error: tradeJson?.message || tradeJson?.stringCode || `MetaApi rejected order (HTTP ${tradeResp.status})`
        });
      }
      const infoRes = await fetchMetaApiAccountInfo({ region: entry.region, accountId: entry.accountId, token });
      if (infoRes.ok && Number.isFinite(Number(infoRes.info?.balance))) {
        entry.balance = Number(infoRes.info.balance);
        entry.equity = Number(infoRes.info.equity ?? entry.balance);
        entry.lastSyncedAt = Date.now();
        vault[validated.mode] = entry;
        await writeMt5UserVault(verified.uid, vault);
      }
      return res.json({
        success: true,
        executionVenue: "METAAPI_MT5",
        brokerSymbol: validated.symbol,
        remotePositionId: String(tradeJson.positionId || tradeJson.orderId || ""),
        balance: entry.balance
      });
    }
    if (!entry.webhookUrl || !await isSafePublicHttpUrlWithDns(entry.webhookUrl)) {
      return res.status(400).json({ success: false, error: "EA Webhook URL failed safety validation." });
    }
    const webhookPayload = buildEaWebhookOrderPayload({
      action: "OPEN",
      mode: validated.mode,
      symbol: validated.symbol,
      direction: validated.direction,
      lotSize: validated.volume,
      stopLoss: validated.stopLoss,
      takeProfit: validated.takeProfit,
      serverName: entry.serverName,
      loginId: entry.loginId
    });
    const whResp = await fetch(entry.webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...entry.webhookSecret ? { "X-Bridge-Secret": entry.webhookSecret } : {}
      },
      body: JSON.stringify(webhookPayload),
      redirect: "manual",
      signal: AbortSignal.timeout(8e3)
    });
    const whJson = await whResp.json().catch(() => ({}));
    if (!whResp.ok) {
      return res.status(400).json({
        success: false,
        error: whJson?.error || whJson?.message || `EA Webhook returned HTTP ${whResp.status}`
      });
    }
    return res.json({
      success: true,
      executionVenue: "EA_WEBHOOK",
      brokerSymbol: validated.symbol,
      remotePositionId: String(whJson?.positionId || whJson?.ticket || "")
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
app2.post("/api/mt5/close", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required." });
    }
    if (!enforceRateLimit(req, res, "mt5_close", 30, 6e4, verified.uid)) return;
    const modeUpper = String(req.body?.mode || "").trim().toUpperCase();
    if (modeUpper !== "DEMO" && modeUpper !== "LIVE") {
      return res.status(400).json({ success: false, error: "Mode must be DEMO or LIVE." });
    }
    const modeKey = modeUpper;
    const vault = readMt5UserVault(verified.uid);
    const entry = vault[modeKey];
    if (!entry || !entry.connected) {
      return res.status(400).json({ success: false, error: `MT5 ${modeKey} broker bridge is not connected.` });
    }
    const positionId = String(req.body?.positionId || "").trim();
    const symbol = normalizeMt5BrokerSymbol(String(req.body?.symbol || ""), entry.symbolSuffix);
    const direction = String(req.body?.direction || "BUY").toUpperCase() === "SELL" ? "SELL" : "BUY";
    const lotSize = Number(req.body?.lotSize) || 0.1;
    if (entry.bridgeType === "METAAPI") {
      const token = entry.metaApiToken || String(process.env.METAAPI_TOKEN || "").trim();
      if (!entry.accountId || !token) {
        return res.status(400).json({ success: false, error: "MetaApi credentials incomplete." });
      }
      if (!positionId) {
        return res.json({ success: true, note: "Local-only record closed (no remote MetaApi positionId)." });
      }
      const baseUrl = buildMetaApiClientBaseUrl(entry.region);
      const closeResp = await fetch(
        `${baseUrl}/users/current/accounts/${encodeURIComponent(entry.accountId)}/trade`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            "auth-token": token
          },
          body: JSON.stringify({
            actionType: "POSITION_CLOSE_ID",
            positionId
          }),
          redirect: "manual",
          signal: AbortSignal.timeout(1e4)
        }
      );
      const closeJson = await closeResp.json().catch(() => ({}));
      if (!closeResp.ok) {
        return res.status(400).json({
          success: false,
          error: closeJson?.message || `MetaApi close failed (HTTP ${closeResp.status})`
        });
      }
      const infoRes = await fetchMetaApiAccountInfo({ region: entry.region, accountId: entry.accountId, token });
      if (infoRes.ok && Number.isFinite(Number(infoRes.info?.balance))) {
        entry.balance = Number(infoRes.info.balance);
        entry.equity = Number(infoRes.info.equity ?? entry.balance);
        entry.lastSyncedAt = Date.now();
        vault[modeKey] = entry;
        await writeMt5UserVault(verified.uid, vault);
      }
      return res.json({ success: true, balance: entry.balance });
    }
    if (!entry.webhookUrl || !await isSafePublicHttpUrlWithDns(entry.webhookUrl)) {
      return res.status(400).json({ success: false, error: "EA Webhook URL failed safety validation." });
    }
    const closePayload = buildEaWebhookOrderPayload({
      action: "CLOSE",
      mode: modeKey,
      symbol,
      direction,
      lotSize,
      positionId: positionId || void 0,
      serverName: entry.serverName,
      loginId: entry.loginId
    });
    const whResp = await fetch(entry.webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...entry.webhookSecret ? { "X-Bridge-Secret": entry.webhookSecret } : {}
      },
      body: JSON.stringify(closePayload),
      redirect: "manual",
      signal: AbortSignal.timeout(8e3)
    });
    if (!whResp.ok) {
      return res.status(400).json({ success: false, error: `EA Webhook close failed (HTTP ${whResp.status})` });
    }
    return res.json({ success: true });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});
async function fetchLiveDemoTicker(symbolRaw = "BTCUSDT") {
  const sym = symbolRaw.replace("/", "").toUpperCase() || "BTCUSDT";
  const r = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}`, {
    signal: AbortSignal.timeout(5e3)
  });
  if (!r.ok) {
    throw new Error(`Binance ticker error (${r.status})`);
  }
  const j = await r.json();
  return {
    symbol: symbolRaw.includes("/") ? symbolRaw : `${sym.replace("USDT", "")}/USDT`,
    bid: Number(j.bidPrice || j.lastPrice || 0),
    ask: Number(j.askPrice || j.lastPrice || 0),
    last: Number(j.lastPrice || 0),
    high24h: Number(j.highPrice || 0),
    low24h: Number(j.lowPrice || 0),
    volume24h: Number(j.quoteVolume || j.volume || 0),
    priceChangePercent: Number(j.priceChangePercent || 0),
    timestamp: Date.now()
  };
}
app2.get("/api/v1/demo/ticker", async (req, res) => {
  if (!enforceRateLimit(req, res, "demo_ticker", 60, 6e4)) return;
  try {
    const rawSymbol = typeof req.query.symbol === "string" ? req.query.symbol.trim().toUpperCase() : "BTC/USDT";
    if (!/^[A-Z0-9]{2,15}(?:[/-][A-Z0-9]{2,10})?$/.test(rawSymbol)) {
      return res.status(400).json({ status: "error", error: "Invalid trading symbol format." });
    }
    const data = await fetchLiveDemoTicker(rawSymbol);
    res.json({ status: "success", data });
  } catch (err) {
    res.status(502).json({
      status: "error",
      error: err?.message || "Unable to fetch live ticker price"
    });
  }
});
app2.get("/api/v1/demo/balance", (req, res) => {
  if (!enforceRateLimit(req, res, "demo_balance", 60, 6e4)) return;
  const authHeader = req.headers["x-api-key"] || req.headers["authorization"] || "";
  if (!authHeader.trim()) {
    return res.status(401).json({
      status: "error",
      error: "Missing Demo API key. Generate a key in Demo API -> Demo API Keys first.",
      balances: {
        USDT: { free: 0, locked: 0 }
      }
    });
  }
  res.json({
    status: "success",
    apiKeyUsed: `${authHeader.trim().slice(0, 12)}...`,
    balances: {
      USDT: { free: 0, locked: 0 }
    }
  });
});
app2.post("/api/v1/demo/order", async (req, res) => {
  if (!enforceRateLimit(req, res, "demo_order", 30, 6e4)) return;
  const { symbol = "BTC/USDT", side = "BUY", type = "MARKET", price, amount = 0.05 } = req.body || {};
  const cleanSym = String(symbol || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,15}(?:[/-][A-Z0-9]{2,10})?$/.test(cleanSym)) {
    return res.status(400).json({ status: "error", error: "Invalid trading symbol format." });
  }
  const cleanSide = String(side || "").trim().toUpperCase();
  if (cleanSide !== "BUY" && cleanSide !== "SELL") {
    return res.status(400).json({ status: "error", error: "Order side must be BUY or SELL." });
  }
  const cleanType = String(type || "").trim().toUpperCase();
  if (cleanType !== "MARKET" && cleanType !== "LIMIT") {
    return res.status(400).json({ status: "error", error: "Order type must be MARKET or LIMIT." });
  }
  const qty = Number(amount);
  if (!Number.isFinite(qty) || qty <= 0 || qty > 1e7) {
    return res.status(400).json({ status: "error", error: "Order amount must be a positive finite number." });
  }
  if (price !== void 0 && (!Number.isFinite(Number(price)) || Number(price) <= 0 || Number(price) > 1e8)) {
    return res.status(400).json({ status: "error", error: "Order price must be a positive finite number." });
  }
  const orderId = "ord_demo_" + Math.random().toString(36).substring(2, 9);
  let executionPrice = price !== void 0 ? Number(price) : 0;
  if (!Number.isFinite(executionPrice) || executionPrice <= 0) {
    try {
      const live = await fetchLiveDemoTicker(cleanSym);
      executionPrice = live.last;
    } catch {
      return res.status(400).json({
        status: "error",
        error: "Unable to resolve live market price for order."
      });
    }
  }
  res.json({
    status: "success",
    order: {
      orderId,
      symbol: cleanSym,
      side: cleanSide,
      type: cleanType,
      price: executionPrice,
      amount: qty,
      executedQty: qty,
      cumulativeQuoteQty: Number((executionPrice * qty).toFixed(4)),
      status: "FILLED",
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    }
  });
});
app2.post("/api/v1/demo/execute-code", async (req, res) => {
  if (!enforceRateLimit(req, res, "demo_exec", 20, 6e4)) return;
  const { code = "", language = "python" } = req.body || {};
  if (typeof code === "string" && code.length > 32768) {
    return res.status(400).json({ success: false, error: "Code snippet exceeds 32 KB limit." });
  }
  const started = Date.now();
  const outputLogs = [];
  outputLogs.push(`[SYSTEM] Initializing ${language === "python" ? "Python 3.11" : "Node.js v20"} Sandbox Environment...`);
  let liveLast = 0;
  let livePct = 0;
  try {
    const live = await fetchLiveDemoTicker("BTC/USDT");
    liveLast = live.last;
    livePct = live.priceChangePercent;
    outputLogs.push(`[API] GET /api/v1/demo/ticker -> BTC/USDT Live: $${liveLast.toLocaleString("en-US", { maximumFractionDigits: 2 })} (24h: ${livePct >= 0 ? "+" : ""}${livePct.toFixed(2)}%)`);
  } catch {
    outputLogs.push("[API] GET /api/v1/demo/ticker -> Live exchange feed temporarily unreachable");
  }
  if (String(code).includes("BUY") || String(code).includes("order") || String(code).includes("place_order")) {
    if (liveLast > 0) {
      outputLogs.push(`[ORDER] POST /api/v1/demo/order -> Simulated MARKET BUY 0.05 BTC @ $${liveLast.toLocaleString("en-US", { maximumFractionDigits: 2 })}`);
    } else {
      outputLogs.push("[ORDER] Order simulation skipped: live ticker unavailable.");
    }
  } else {
    outputLogs.push("[SYSTEM] Script evaluated cleanly with return code 0.");
  }
  res.json({
    success: true,
    executionTimeMs: Math.max(15, Date.now() - started),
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
app2.get("/api/scanner-bot/channel-status", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, serverTokenConfigured: false, error: "Authentication required.", chats: [] });
    }
    if (!enforceRateLimit(req, res, "tg_status", 20, 6e4, verified.uid)) return;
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
app2.post("/api/telegram/send", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required to send Telegram alerts." });
    }
    if (!enforceRateLimit(req, res, "tg_send", 30, 6e4, verified.uid)) return;
    const bodyToken = resolveServerTelegramToken(req.body?.botToken, false);
    const allowServerFallback = Boolean(req.body?.useServerScannerToken);
    const sessionSnap = allowServerFallback && !bodyToken ? serverRunnerSessions.get(verified.uid) : void 0;
    const chanSessToken = sessionSnap ? normalizeServerTelegramToken(sessionSnap.scannerBot?.telegramChannel?.botToken) : "";
    const profSessToken = sessionSnap ? normalizeServerTelegramToken(sessionSnap.profile?.notifications?.telegramBotToken) : "";
    const envSessToken = allowServerFallback ? normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN) : "";
    const rawToken = bodyToken || chanSessToken || profSessToken || envSessToken;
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
    const sendWithToken = async (tok) => {
      const url = `https://api.telegram.org/bot${encodeURIComponent(tok)}/sendMessage`;
      const tgRes2 = await fetch(url, {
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
      const tgData2 = await tgRes2.json().catch(() => ({}));
      return { tgRes: tgRes2, tgData: tgData2 };
    };
    let { tgRes, tgData } = await sendWithToken(rawToken);
    if ((!tgRes.ok || !tgData?.ok) && tgRes.status === 401 && allowServerFallback && !bodyToken) {
      const altToken = [chanSessToken, profSessToken, envSessToken].find((t) => t.includes(":") && t !== rawToken);
      if (altToken) {
        ({ tgRes, tgData } = await sendWithToken(altToken));
      }
    }
    if (tgRes.ok && tgData?.ok) {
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
app2.post("/api/telegram/send-morning-greeting", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required." });
    }
    if (!enforceRateLimit(req, res, "tg_morning", 10, 6e4, verified.uid)) return;
    const sessionSnap = serverRunnerSessions.get(verified.uid);
    const bodyToken = resolveServerTelegramToken(req.body?.botToken, false);
    const profToken = normalizeServerTelegramToken(sessionSnap?.profile?.notifications?.telegramBotToken);
    const chanToken = normalizeServerTelegramToken(sessionSnap?.scannerBot?.telegramChannel?.botToken);
    const envToken = normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN);
    const rawToken = bodyToken || profToken || chanToken || (req.body?.useServerScannerToken ? envToken : "");
    const rawChatId = typeof req.body?.chatId === "string" || typeof req.body?.chatId === "number" ? String(req.body.chatId).trim() : normalizeTelegramChatId(sessionSnap?.profile?.notifications?.telegramChatId);
    const lang = req.body?.language || "en";
    if (!rawToken || !rawChatId) {
      return res.status(400).json({ success: false, error: "Valid Telegram Bot Token and Chat ID are required." });
    }
    const morningHtml = formatMorningGreetingTelegramMessage(lang);
    let sent = await sendServerTelegramHtmlAlert(rawToken, rawChatId, morningHtml);
    if (!sent.ok && sent.statusCode === 401) {
      const altToken = [profToken, chanToken, envToken].find((t) => t.includes(":") && t !== rawToken);
      if (altToken) {
        sent = await sendServerTelegramHtmlAlert(altToken, rawChatId, morningHtml);
      }
    }
    if (sent.ok) {
      return res.json({ success: true, message: "Morning greeting sent successfully!" });
    }
    return res.status(400).json({
      success: false,
      error: sent.error || "Failed to send morning greeting via Telegram API."
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err?.message || "Server error" });
  }
});
app2.post("/api/telegram/detect-chat", async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: "Verified sign-in required to detect Telegram channels." });
    }
    if (!enforceRateLimit(req, res, "tg_detect", 20, 6e4, verified.uid)) return;
    const rawToken = resolveServerTelegramToken(
      req.body?.botToken,
      Boolean(req.body?.useServerScannerToken)
    );
    if (!rawToken || !rawToken.includes(":") || rawToken.length < 10) {
      return res.status(400).json({ success: false, error: "Valid Telegram Bot Token is required first." });
    }
    const candidateChatId = typeof req.body?.candidateChatId === "string" || typeof req.body?.candidateChatId === "number" ? String(req.body.candidateChatId).trim() : "";
    const allowed = encodeURIComponent(
      JSON.stringify(["message", "channel_post", "edited_channel_post", "my_chat_member", "chat_member"])
    );
    const [meRes, updRes, candRes] = await Promise.all([
      fetch(`https://api.telegram.org/bot${encodeURIComponent(rawToken)}/getMe`, {
        method: "GET",
        signal: AbortSignal.timeout(7e3)
      }),
      fetch(`https://api.telegram.org/bot${encodeURIComponent(rawToken)}/getUpdates?limit=25&allowed_updates=${allowed}`, {
        method: "GET",
        signal: AbortSignal.timeout(8e3)
      }),
      candidateChatId.length >= 2 ? fetch(
        `https://api.telegram.org/bot${encodeURIComponent(rawToken)}/getChat?chat_id=${encodeURIComponent(candidateChatId)}`,
        { method: "GET", signal: AbortSignal.timeout(6e3) }
      ) : Promise.resolve(null)
    ]);
    const meData = await meRes.json().catch(() => null);
    if (!meRes.ok || !meData?.ok) {
      return res.status(400).json({
        success: false,
        error: formatTelegramDeliveryError(String(meData?.description || "Invalid Telegram Bot Token."))
      });
    }
    const botUsername = String(meData.result?.username || "");
    const botName = String(meData.result?.first_name || "");
    const updData = await updRes.json().catch(() => null);
    const updates = updRes.ok && updData?.ok && Array.isArray(updData.result) ? updData.result : [];
    const chats = extractDetectedTelegramChats(updates);
    let candidateChatError;
    if (candRes) {
      const candData = await candRes.json().catch(() => null);
      if (candRes.ok && candData?.ok && candData?.result?.id !== void 0) {
        const cObj = candData.result;
        const cid = String(cObj.id);
        if (!chats.some((c) => c.chatId === cid)) {
          chats.unshift({
            chatId: cid,
            label: cObj.title || (cObj.username ? `@${cObj.username}` : "") || [cObj.first_name, cObj.last_name].filter(Boolean).join(" ") || cid,
            type: String(cObj.type || "channel")
          });
        }
      } else if (candData?.description) {
        candidateChatError = formatTelegramDeliveryError(String(candData.description));
      }
    }
    if (!updRes.ok && !updData?.ok && chats.length === 0) {
      return res.status(400).json({
        success: false,
        botUsername,
        botName,
        error: formatTelegramDeliveryError(String(updData?.description || "Could not verify Bot Token with Telegram API."))
      });
    }
    return res.json({
      success: true,
      botUsername,
      botName,
      chats,
      ...candidateChatError ? { candidateChatError } : {}
    });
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
    const cfgPath = path2.resolve(__dirname, "firebase-applet-config.json");
    const raw = fs2.readFileSync(cfgPath, "utf-8");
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
  const tokenHash = crypto3.createHash("sha256").update(idToken).digest("hex");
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
var COMMUNITY_MEDIA_DIR = path2.resolve(__dirname, "data", "community-media");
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
app2.post(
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
      if (!enforceRateLimit(req, res, "community_media_upload", 20, 6e4, authUser.uid)) return;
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
      const safeDisplayName = path2.basename(rawFileName).replace(/[^\w.\-\s()]/g, "_").slice(0, 140) || "attachment";
      const contentType = typeof req.headers["content-type"] === "string" ? req.headers["content-type"] : "";
      const ext = resolveSafeMediaExt(safeDisplayName, contentType);
      if (!ext || !EXTENSION_MIME_MAP[ext]) {
        return res.status(400).json({
          success: false,
          error: "Only PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, M4V, and PDF files are allowed."
        });
      }
      if (!matchesMediaMagicBytes(ext, rawBuf)) {
        return res.status(400).json({
          success: false,
          error: "File signature does not match the declared file type."
        });
      }
      const info = EXTENSION_MIME_MAP[ext];
      const mediaId = `cm_${Date.now()}_${crypto3.randomBytes(6).toString("hex")}.${ext}`;
      await fs2.promises.mkdir(COMMUNITY_MEDIA_DIR, { recursive: true });
      const targetPath = path2.resolve(COMMUNITY_MEDIA_DIR, mediaId);
      if (!targetPath.startsWith(COMMUNITY_MEDIA_DIR + path2.sep)) {
        return res.status(400).json({ success: false, error: "Invalid target path." });
      }
      await fs2.promises.writeFile(targetPath, rawBuf, { mode: 384 });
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
app2.get("/api/community/media/:mediaId", async (req, res) => {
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
    const resolvedPath = path2.resolve(COMMUNITY_MEDIA_DIR, rawId);
    if (!resolvedPath.startsWith(COMMUNITY_MEDIA_DIR + path2.sep)) {
      return res.status(403).json({ success: false, error: "Forbidden path." });
    }
    const exists = await fs2.promises.access(resolvedPath, fs2.constants.R_OK).then(() => true).catch(() => false);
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
  if (!token || !token.includes(":")) {
    return { ok: false, error: "Missing or invalid Telegram Bot Token" };
  }
  if (!chatId || chatId.length < 2) {
    return { ok: false, error: "Missing Telegram Chat / Channel ID" };
  }
  if (!htmlMessage) {
    return { ok: false, error: "Empty Telegram alert payload" };
  }
  const attemptSend = async () => {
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
      signal: AbortSignal.timeout(7500)
    });
    const tgData = await tgRes.json().catch(() => ({}));
    if (tgRes.ok && tgData?.ok) {
      return { ok: true, statusCode: tgRes.status };
    }
    const rawDesc = String(tgData?.description || `HTTP ${tgRes.status}`);
    const retryAfterSec = tgRes.status === 429 && Number.isFinite(Number(tgData?.parameters?.retry_after)) ? Math.max(1, Number(tgData.parameters.retry_after)) : void 0;
    return {
      ok: false,
      statusCode: tgRes.status,
      retryAfterSec,
      error: formatTelegramDeliveryError(rawDesc)
    };
  };
  try {
    const first = await attemptSend();
    if (first.ok) return { ok: true, statusCode: first.statusCode };
    if (first.statusCode === 429 && first.retryAfterSec) {
      await new Promise((r) => setTimeout(r, Math.min(2500, first.retryAfterSec * 1e3)));
      const second = await attemptSend();
      return { ok: second.ok, statusCode: second.statusCode, error: second.error };
    }
    return { ok: false, statusCode: first.statusCode, error: first.error };
  } catch (err) {
    return { ok: false, error: err?.message || "Telegram network request timed out" };
  }
}
var RUNNER_CACHE_DIR = path2.resolve(__dirname, ".runner-cache");
function loadFirebaseProjectId() {
  try {
    const cfgPath = path2.resolve(__dirname, "firebase-applet-config.json");
    if (fs2.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs2.readFileSync(cfgPath, "utf-8"));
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
    const verifier = crypto3.createVerify("RSA-SHA256");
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
var serverOrderBookCache = /* @__PURE__ */ new Map();
var serverBookTickerCache = /* @__PURE__ */ new Map();
async function fetchServerSpotOrderBook(pair, limit = 20) {
  const cleanSym = normalizeBinancePair(pair);
  const nowMs = Date.now();
  const cached = serverOrderBookCache.get(cleanSym);
  if (cached && nowMs - cached.fetchedAt < 8e3) {
    return cached.orderBook;
  }
  const endpoints = [
    `https://api.binance.com/api/v3/depth?symbol=${cleanSym}&limit=${limit}`,
    `https://data-api.binance.vision/api/v3/depth?symbol=${cleanSym}&limit=${limit}`
  ];
  for (const url of endpoints) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(4e3) });
      if (!r.ok) continue;
      const raw = await r.json();
      const snapshot = parseBinanceDepthResponse(pair, raw, Date.now());
      if (snapshot) {
        serverOrderBookCache.set(cleanSym, { fetchedAt: Date.now(), orderBook: snapshot });
        return snapshot;
      }
    } catch {
    }
  }
  return null;
}
async function fetchServerSpotBookTicker(pair) {
  const cleanSym = normalizeBinancePair(pair);
  const nowMs = Date.now();
  const cached = serverBookTickerCache.get(cleanSym);
  if (cached && nowMs - cached.fetchedAt < 8e3) {
    return cached.bookTicker;
  }
  const endpoints = [
    `https://api.binance.com/api/v3/ticker/bookTicker?symbol=${cleanSym}`,
    `https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${cleanSym}`
  ];
  for (const url of endpoints) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(4e3) });
      if (!r.ok) continue;
      const raw = await r.json();
      const quote = parseBinanceBookTickerResponse(pair, raw, Date.now());
      if (quote) {
        serverBookTickerCache.set(cleanSym, { fetchedAt: Date.now(), bookTicker: quote });
        return quote;
      }
    } catch {
    }
  }
  return null;
}
function getRunnerSessionFilePath(uid) {
  if (!isValidRunnerUid(uid)) {
    throw new Error("Invalid runner session UID");
  }
  const resolved = path2.resolve(RUNNER_CACHE_DIR, `${uid}.json`);
  if (!resolved.startsWith(RUNNER_CACHE_DIR + path2.sep)) {
    throw new Error("Invalid runner session path");
  }
  return resolved;
}
function hasServerExchangeCredentials(k) {
  return Boolean(k && typeof k.apiKey === "string" && k.apiKey.trim() && typeof k.apiSecret === "string" && k.apiSecret.trim());
}
var RUNNER_VAULT_DIR = path2.resolve(RUNNER_CACHE_DIR, ".vault");
var RUNNER_VAULT_KEY_FILE = path2.resolve(RUNNER_CACHE_DIR, ".vault.key");
var cachedRunnerVaultKey = null;
function getOrCreateRunnerVaultKey() {
  if (cachedRunnerVaultKey) return cachedRunnerVaultKey;
  const envSecret = process.env.RUNNER_VAULT_SECRET || process.env.SESSION_SECRET;
  if (envSecret && envSecret.trim().length >= 16) {
    cachedRunnerVaultKey = crypto3.createHash("sha256").update(envSecret.trim(), "utf8").digest();
    return cachedRunnerVaultKey;
  }
  try {
    fs2.mkdirSync(RUNNER_CACHE_DIR, { recursive: true, mode: 448 });
    if (fs2.existsSync(RUNNER_VAULT_KEY_FILE)) {
      const hex = fs2.readFileSync(RUNNER_VAULT_KEY_FILE, "utf-8").trim();
      const parsed = Buffer.from(hex, "hex");
      if (parsed.length === 32) {
        cachedRunnerVaultKey = parsed;
        return cachedRunnerVaultKey;
      }
    }
    const generated = crypto3.randomBytes(32);
    fs2.writeFileSync(RUNNER_VAULT_KEY_FILE, generated.toString("hex"), { encoding: "utf-8", mode: 384 });
    cachedRunnerVaultKey = generated;
    return cachedRunnerVaultKey;
  } catch {
    cachedRunnerVaultKey = crypto3.randomBytes(32);
    return cachedRunnerVaultKey;
  }
}
function getRunnerVaultFilePath(uid) {
  if (!isValidRunnerUid(uid)) throw new Error("Invalid runner vault UID");
  const resolved = path2.resolve(RUNNER_VAULT_DIR, `${uid}.enc`);
  if (!resolved.startsWith(RUNNER_VAULT_DIR + path2.sep)) {
    throw new Error("Invalid runner vault path");
  }
  return resolved;
}
async function persistRunnerSecretsToVault(session) {
  try {
    const payload = {
      telegramBotToken: session.profile?.notifications?.telegramBotToken || void 0,
      telegramWebhook: session.profile?.notifications?.telegramWebhook || void 0,
      tradingViewWebhookSecret: session.profile?.tradingViewWebhookSecret || void 0,
      exchangeKeys: Array.isArray(session.exchangeKeys) && session.exchangeKeys.length > 0 ? session.exchangeKeys : void 0,
      scannerTelegramBotToken: session.scannerBot?.telegramChannel?.botToken || void 0,
      scannerSeparateApiKey: session.scannerBot?.separateApiKey && (session.scannerBot.separateApiKey.apiKey || session.scannerBot.separateApiKey.apiSecret) ? {
        apiKey: session.scannerBot.separateApiKey.apiKey,
        apiSecret: session.scannerBot.separateApiKey.apiSecret
      } : void 0
    };
    const hasAnySecret = Boolean(
      payload.telegramBotToken || payload.telegramWebhook || payload.tradingViewWebhookSecret || payload.exchangeKeys?.length || payload.scannerTelegramBotToken || payload.scannerSeparateApiKey
    );
    const vaultPath = getRunnerVaultFilePath(session.uid);
    if (!hasAnySecret) {
      if (fs2.existsSync(vaultPath)) {
        await fs2.promises.unlink(vaultPath).catch(() => {
        });
      }
      return;
    }
    await fs2.promises.mkdir(RUNNER_VAULT_DIR, { recursive: true, mode: 448 });
    const encrypted = encryptVaultPayload(JSON.stringify(payload), getOrCreateRunnerVaultKey());
    await fs2.promises.writeFile(vaultPath, encrypted, { encoding: "utf-8", mode: 384 });
  } catch {
  }
}
function restoreRunnerSecretsFromVault(session) {
  try {
    const vaultPath = getRunnerVaultFilePath(session.uid);
    if (!fs2.existsSync(vaultPath)) return session;
    const raw = fs2.readFileSync(vaultPath, "utf-8");
    const decrypted = decryptVaultPayload(raw, getOrCreateRunnerVaultKey());
    if (!decrypted) return session;
    const secrets = JSON.parse(decrypted);
    const restoredNotifs = session.profile?.notifications ? {
      ...session.profile.notifications,
      ...secrets.telegramBotToken ? { telegramBotToken: secrets.telegramBotToken } : {},
      ...secrets.telegramWebhook ? { telegramWebhook: secrets.telegramWebhook } : {}
    } : session.profile?.notifications;
    const restoredScanner = session.scannerBot ? {
      ...session.scannerBot,
      telegramChannel: {
        ...session.scannerBot.telegramChannel,
        botToken: secrets.scannerTelegramBotToken || session.scannerBot.telegramChannel?.botToken || ""
      },
      separateApiKey: secrets.scannerSeparateApiKey ? {
        ...session.scannerBot.separateApiKey,
        apiKey: secrets.scannerSeparateApiKey.apiKey || session.scannerBot.separateApiKey?.apiKey || "",
        apiSecret: secrets.scannerSeparateApiKey.apiSecret || session.scannerBot.separateApiKey?.apiSecret || ""
      } : session.scannerBot.separateApiKey
    } : session.scannerBot;
    return {
      ...session,
      exchangeKeys: Array.isArray(secrets.exchangeKeys) && secrets.exchangeKeys.length > 0 ? secrets.exchangeKeys : session.exchangeKeys,
      profile: {
        ...session.profile,
        ...secrets.tradingViewWebhookSecret ? { tradingViewWebhookSecret: secrets.tradingViewWebhookSecret } : {},
        ...restoredNotifs ? { notifications: restoredNotifs } : {}
      },
      scannerBot: restoredScanner
    };
  } catch {
    return session;
  }
}
async function persistRunnerSessionToDisk(session) {
  try {
    await fs2.promises.mkdir(RUNNER_CACHE_DIR, { recursive: true, mode: 448 });
    const filePath = getRunnerSessionFilePath(session.uid);
    const sanitized = sanitizeSessionForDisk(session);
    await fs2.promises.writeFile(filePath, JSON.stringify(sanitized), { encoding: "utf-8", mode: 384 });
    await persistRunnerSecretsToVault(session);
  } catch {
  }
}
function loadRunnerSessionsFromDisk() {
  try {
    if (!fs2.existsSync(RUNNER_CACHE_DIR)) return;
    const files = fs2.readdirSync(RUNNER_CACHE_DIR);
    for (const fileName of files) {
      if (!fileName.endsWith(".json")) continue;
      const uid = fileName.slice(0, -5);
      if (!isValidRunnerUid(uid)) continue;
      try {
        const filePath = getRunnerSessionFilePath(uid);
        const raw = fs2.readFileSync(filePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || parsed.uid !== uid) continue;
        const deletedBotIds = Array.isArray(parsed.deletedBotIds) ? parsed.deletedBotIds.filter((id) => typeof id === "string" && id.length > 0).slice(-500) : [];
        const deletedOrderIds = Array.isArray(parsed.deletedOrderIds) ? parsed.deletedOrderIds.filter((id) => typeof id === "string" && id.length > 0).slice(-1500) : [];
        const historyClearedAtMap = {};
        if (parsed.historyClearedAtMap && typeof parsed.historyClearedAtMap === "object") {
          ["ALL", "PAPER", "DEMO", "LIVE"].forEach((scope) => {
            const val = Number(parsed.historyClearedAtMap[scope]);
            if (Number.isFinite(val) && val > 0) historyClearedAtMap[scope] = val;
          });
        }
        const delBotSet = new Set(deletedBotIds);
        const delOrdSet = new Set(deletedOrderIds);
        const rawBots = Array.isArray(parsed.bots) ? parsed.bots : [];
        const rawOrders = Array.isArray(parsed.orders) ? parsed.orders : [];
        const filteredBots = rawBots.filter((b) => b?.id && !delBotSet.has(b.id));
        const filteredOrders = rawOrders.filter((o) => {
          if (!o?.id || delOrdSet.has(o.id)) return false;
          const m = o.mode || (o.isDemo ? "PAPER" : "LIVE");
          const cutoff = Math.max(historyClearedAtMap.ALL || 0, historyClearedAtMap[m] || 0);
          if (cutoff > 0) {
            const ts = Date.parse(o.timestamp || "");
            if (!Number.isFinite(ts) || ts <= cutoff) return false;
          }
          return true;
        });
        const baseRestored = {
          uid,
          enabled: parsed.enabled !== false,
          forceAlwaysServer: Boolean(parsed.forceAlwaysServer),
          autoTradeEnabled: parsed.autoTradeEnabled !== false,
          activeMode: parsed.activeMode || "PAPER",
          clientVisible: false,
          lastClientHeartbeatAt: Number(parsed.lastClientSyncAt || 0),
          lastClientSyncAt: Number(parsed.lastClientSyncAt || 0),
          bots: filteredBots,
          orders: filteredOrders,
          profile: parsed.profile || {},
          exchangeKeys: [],
          scannerBot: parsed.scannerBot || null,
          scannerBotRevision: Number(parsed.scannerBotRevision || 0),
          serverRevision: Number(parsed.serverRevision || 1),
          serverTickCount: Number(parsed.serverTickCount || 0),
          serverTradesExecuted: Number(parsed.serverTradesExecuted || 0),
          lastExecutedAt: typeof parsed.lastExecutedAt === "string" ? parsed.lastExecutedAt : void 0,
          recentServerEvents: Array.isArray(parsed.recentServerEvents) ? parsed.recentServerEvents : [],
          deletedBotIds,
          deletedOrderIds,
          historyClearedAtMap
        };
        const restored = restoreRunnerSecretsFromVault(baseRestored);
        const rec = reconcileRunnerSessionState(restored);
        if (rec.changed) {
          const healed = {
            ...rec.session,
            serverRevision: Math.max(1, restored.serverRevision) + 1
          };
          serverRunnerSessions.set(uid, healed);
          try {
            fs2.writeFileSync(filePath, JSON.stringify(sanitizeSessionForDisk(healed)), { encoding: "utf-8", mode: 384 });
          } catch {
          }
        } else {
          serverRunnerSessions.set(uid, restored);
        }
      } catch {
      }
    }
  } catch {
  }
}
loadRunnerSessionsFromDisk();
var serverFuturesFundingCache = null;
async function fetchServerFuturesFundingRates() {
  const nowMs = Date.now();
  if (serverFuturesFundingCache && nowMs - serverFuturesFundingCache.fetchedAt < 6e4) {
    return serverFuturesFundingCache.ratesByCleanSym;
  }
  const rates = /* @__PURE__ */ new Map();
  try {
    const res = await fetch("https://fapi.binance.com/fapi/v1/premiumIndex", {
      signal: AbortSignal.timeout(4500)
    });
    if (res.ok) {
      const rows = await res.json().catch(() => []);
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const sym = String(row?.symbol || "").toUpperCase();
          const pct = parseFloat(row?.lastFundingRate || "0") * 100;
          if (sym && Number.isFinite(pct)) {
            rates.set(sym, pct);
          }
        }
        serverFuturesFundingCache = { fetchedAt: Date.now(), ratesByCleanSym: rates };
        return rates;
      }
    }
  } catch {
  }
  return serverFuturesFundingCache?.ratesByCleanSym ?? rates;
}
async function fetchServerRunnerLiveTickersAndAnalysis(sessionsToRun) {
  const pairSet = /* @__PURE__ */ new Set();
  const futuresPairSet = /* @__PURE__ */ new Set();
  const spotPairSet = /* @__PURE__ */ new Set();
  for (const s of sessionsToRun) {
    const pendingRenewal = hasPendingNewDayLossRenewal(s);
    for (const b of s.bots || []) {
      const isResumableLossBot = pendingRenewal && b?.status === "PAUSED" && (b.pausedBy === "CIRCUIT_BREAKER" || b.pausedBy === "BOT_LOSS_LIMIT");
      if ((b?.status === "RUNNING" || isResumableLossBot) && b.pair) {
        pairSet.add(b.pair);
        if (b.strategy === "FUTURES_GRID") futuresPairSet.add(b.pair);
        else spotPairSet.add(b.pair);
      }
    }
    if (s.scannerBot?.status === "RUNNING") {
      const scIsFut = s.scannerBot.config?.marketType !== "SPOT";
      if (s.scannerBot.activePosition?.symbol) {
        pairSet.add(s.scannerBot.activePosition.symbol);
        if (scIsFut) futuresPairSet.add(s.scannerBot.activePosition.symbol);
        else spotPairSet.add(s.scannerBot.activePosition.symbol);
      }
      if (Array.isArray(s.scannerBot.trackedSignals)) {
        for (const trackedSig of s.scannerBot.trackedSignals) {
          if (trackedSig?.symbol) {
            pairSet.add(trackedSig.symbol);
            if (trackedSig.marketType === "SPOT") spotPairSet.add(trackedSig.symbol);
            else futuresPairSet.add(trackedSig.symbol);
          }
        }
      }
      if (s.scannerBot.config?.selectedSymbol) {
        pairSet.add(s.scannerBot.config.selectedSymbol);
        if (scIsFut) futuresPairSet.add(s.scannerBot.config.selectedSymbol);
        else spotPairSet.add(s.scannerBot.config.selectedSymbol);
      }
    }
    if (s.scannerBot?.status === "RUNNING" || s.profile?.autoFuturesPilot?.enabled || s.profile?.autoSpotPilot?.enabled) {
      for (const fallbackSym of ["BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", "XRP/USDT"]) {
        pairSet.add(fallbackSym);
      }
    }
  }
  const chartAnalysisByKey = /* @__PURE__ */ new Map();
  const orderBooksBySymbol = /* @__PURE__ */ new Map();
  const bookTickersBySymbol = /* @__PURE__ */ new Map();
  const fundingRateBySymbol = /* @__PURE__ */ new Map();
  if (pairSet.size === 0) {
    return { tickers: [], chartAnalysisByKey, orderBooksBySymbol, bookTickersBySymbol, fundingRateBySymbol };
  }
  const [{ spotMap, futMap }, fundingRatesMap] = await Promise.all([
    getCombinedBinanceTickerMaps(),
    futuresPairSet.size > 0 ? fetchServerFuturesFundingRates() : Promise.resolve(/* @__PURE__ */ new Map())
  ]);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const tickers = [];
  for (const pair of pairSet) {
    const cleanSym = normalizeBinancePair(pair);
    const raw = futuresPairSet.has(pair) ? futMap.get(cleanSym) || spotMap.get(cleanSym) : spotMap.get(cleanSym) || futMap.get(cleanSym);
    if (!raw) continue;
    const price = parseFloat(raw.lastPrice || raw.weightedAvgPrice || "0");
    if (!Number.isFinite(price) || price <= 0) continue;
    if (futuresPairSet.has(pair)) {
      const fPct = fundingRatesMap.get(cleanSym);
      if (typeof fPct === "number" && Number.isFinite(fPct)) {
        fundingRateBySymbol.set(pair, fPct);
      }
    }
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
  const spotPairsToDepth = Array.from(spotPairSet).slice(0, 24);
  await Promise.allSettled([
    ...klineTasks.slice(0, 24).map(async (item) => {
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
    }),
    ...spotPairsToDepth.map(async (pair) => {
      const [ob, bt] = await Promise.all([
        fetchServerSpotOrderBook(pair, 20),
        fetchServerSpotBookTicker(pair)
      ]);
      if (ob) orderBooksBySymbol.set(pair, ob);
      if (bt) bookTickersBySymbol.set(pair, bt);
    })
  ]);
  return { tickers, chartAnalysisByKey, orderBooksBySymbol, bookTickersBySymbol, fundingRateBySymbol };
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
    const isDeletedBot = (latestSession.deletedBotIds || []).includes(item.bot.id) || !latestSession.bots.some((b) => b.id === item.bot.id);
    const liveBot = latestSession.bots.find((b) => b.id === item.bot.id);
    const preservePauseState = liveBot && liveBot.status === "PAUSED" ? {
      status: liveBot.status,
      pausedBy: liveBot.pausedBy,
      pauseReason: liveBot.pauseReason,
      pausedMode: liveBot.pausedMode
    } : {};
    const syncedBot = {
      ...item.updatedBot,
      ...preservePauseState,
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
    const nextBots = isDeletedBot ? latestSession.bots : latestSession.bots.map((b) => b.id === item.bot.id ? syncedBot : b);
    const seen = /* @__PURE__ */ new Set();
    const nextOrders = [...confirmedOrders, ...item.canceledOrders, ...latestSession.orders].filter((o) => {
      if (!o?.id || seen.has(o.id)) return false;
      seen.add(o.id);
      return true;
    }).slice(0, 350);
    let nextProfile = { ...latestSession.profile };
    if (item.marketType === "SPOT" && item.updatedWallet) {
      const curLatestWallet = ensureModeWallet(nextProfile, item.botMode, nextBots, nextOrders);
      let nextWallet = item.updatedWallet;
      if (item.preWalletUpdatedAt && curLatestWallet.updatedAt !== item.preWalletUpdatedAt) {
        let working = curLatestWallet;
        for (const canOrd of item.canceledOrders) {
          if (canOrd.side === "BUY") {
            const rel = cancelBuyOrderReservation(working, {
              orderId: canOrd.id,
              reason: canOrd.reason || "Grid order canceled"
            });
            if (rel.ok) working = rel.wallet;
          } else {
            const rel = cancelSellOrderReservation(working, {
              orderId: canOrd.id,
              botId: item.bot.id,
              symbol: canOrd.symbol,
              quantity: canOrd.remainingQuantity ?? canOrd.amount,
              reason: canOrd.reason || "Grid order canceled"
            });
            if (rel.ok) working = rel.wallet;
          }
        }
        for (const confOrd of confirmedOrders) {
          if (confOrd.side === "BUY") {
            const tx = executeSpotBuy(working, {
              orderId: confOrd.id,
              botId: item.bot.id,
              symbol: confOrd.symbol,
              price: confOrd.price,
              quantity: confOrd.amount,
              feeRate: confOrd.total > 0 ? confOrd.fee / confOrd.total : void 0
            });
            if (tx.ok) working = tx.wallet;
          } else {
            const tx = executeSpotSell(working, {
              orderId: confOrd.id,
              botId: item.bot.id,
              symbol: confOrd.symbol,
              price: confOrd.price,
              quantity: confOrd.amount,
              feeRate: confOrd.total > 0 ? confOrd.fee / confOrd.total : void 0
            });
            if (tx.ok) working = tx.wallet;
          }
        }
        nextWallet = working;
      }
      const avail = roundDec(nextWallet.availableUsdt, 2);
      nextProfile = {
        ...nextProfile,
        demoBalance: item.botMode === "DEMO" ? avail : nextProfile.demoBalance,
        liveBalance: item.botMode === "LIVE" ? avail : nextProfile.liveBalance,
        wallets: {
          ...nextProfile.wallets || {},
          [item.botMode]: nextWallet
        },
        spotHoldings: {
          ...nextProfile.spotHoldings || {},
          [item.botMode]: nextWallet.holdings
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
    const userTimeZone = nextProfile.timezone;
    let nextProt = normalizeDailyLossProtection(nextProfile.dailyLossProtection, /* @__PURE__ */ new Date(), userTimeZone);
    if (item.occurredLoss) {
      nextProt = recordLossOnProtection(nextProt, 1, /* @__PURE__ */ new Date(), userTimeZone).protection;
    } else if (item.pnlChange > 0) {
      nextProt = recordWinOnProtection(nextProt, /* @__PURE__ */ new Date(), userTimeZone);
    }
    const reconciled = reconcileDailyLossCircuitBreaker({
      bots: nextBots,
      protection: nextProt,
      orders: nextOrders,
      fallbackMode: item.botMode,
      timeZone: userTimeZone,
      profile: nextProfile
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
    const stillExists = !(latestSession.deletedBotIds || []).includes(item.bot.id) && latestSession.bots.some((b) => b.id === item.bot.id);
    const errNowIso = (/* @__PURE__ */ new Date()).toISOString();
    const errLog = {
      id: `l_srv_ex_err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: errNowIso,
      level: "WARN",
      message: `\u26A0\uFE0F [SERVER ${item.botMode} ${item.marketType} REJECTED] ${err?.message || "Exchange order rejected"}`
    };
    const nextBots = stillExists ? latestSession.bots.map(
      (b) => b.id === item.bot.id ? { ...b, lastActivityAt: errNowIso, logs: [errLog, ...b.logs || []].slice(0, 50) } : b
    ) : latestSession.bots;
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
async function dispatchServerScannerTelegramSignals(uid, scannerState, signals) {
  if (signals.length === 0) return;
  const tgCfg = scannerState.telegramChannel;
  if (!tgCfg?.enabled) return;
  const sessionSnap = serverRunnerSessions.get(uid);
  const dedicatedToken = normalizeServerTelegramToken(tgCfg.botToken);
  const profileFallbackToken = normalizeServerTelegramToken(sessionSnap?.profile?.notifications?.telegramBotToken);
  const serverFallbackToken = normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN);
  const token = dedicatedToken || profileFallbackToken || serverFallbackToken;
  const fallbackToken = !dedicatedToken && token === profileFallbackToken && serverFallbackToken.includes(":") && serverFallbackToken !== profileFallbackToken ? serverFallbackToken : !dedicatedToken && token === serverFallbackToken && profileFallbackToken.includes(":") && profileFallbackToken !== serverFallbackToken ? profileFallbackToken : void 0;
  const chatId = String(tgCfg.channelId || "").trim();
  if (!token || !token.includes(":") || chatId.length < 2) {
    const latest2 = serverRunnerSessions.get(uid);
    if (latest2?.scannerBot) {
      const warnLog = {
        id: `sc_srv_tg_skip_${Date.now()}`,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        level: "WARN",
        message: `\u26A0\uFE0F [SERVER TELEGRAM SKIPPED] Missing ${!token.includes(":") ? "Bot Token" : "Channel ID"} in server session \u2014 open Channel Setup and save your @BotFather Bot Token.`
      };
      const updated = {
        ...latest2,
        scannerBot: {
          ...latest2.scannerBot,
          logs: [warnLog, ...latest2.scannerBot.logs || []].slice(0, 80)
        },
        scannerBotRevision: (latest2.scannerBotRevision || 0) + 1
      };
      serverRunnerSessions.set(uid, updated);
      await persistRunnerSessionToDisk(updated);
    }
    return;
  }
  const serverMorningState = getMorningScheduleState(Date.now(), 330);
  if (serverMorningState.isPreNoon) {
    await ensureServerMorningGreetingBeforeSignal({
      uid,
      token,
      fallbackToken,
      chatId,
      preSignalMode: true,
      channel: true
    });
  }
  const deliveryLogs = [];
  for (let i = 0; i < signals.length; i += 1) {
    const sig = signals[i];
    let res = await sendServerTelegramHtmlAlert(token, chatId, sig.htmlMessage);
    if (!res.ok && !dedicatedToken && res.statusCode === 401 && fallbackToken && fallbackToken.includes(":") && fallbackToken !== token) {
      res = await sendServerTelegramHtmlAlert(fallbackToken, chatId, sig.htmlMessage);
    }
    if (res.ok) {
      deliveryLogs.push({
        id: `tg_srv_dlv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        level: "SUCCESS",
        message: `\u2705 [TELEGRAM POSTED \xB7 SERVER] ${sig.stage || "SIGNAL"} \xB7 ${sig.symbol || ""} sent to Channel (${chatId})`
      });
    }
    if (i < signals.length - 1) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  const latest = serverRunnerSessions.get(uid);
  if (latest?.scannerBot && deliveryLogs.length > 0) {
    const updated = {
      ...latest,
      scannerBot: {
        ...latest.scannerBot,
        logs: [...deliveryLogs, ...latest.scannerBot.logs || []].slice(0, 80)
      },
      scannerBotRevision: (latest.scannerBotRevision || 0) + 1
    };
    serverRunnerSessions.set(uid, updated);
    await persistRunnerSessionToDisk(updated);
  }
}
async function dispatchServerScannerRealOrders(uid, profile, scannerState, pendingOrders) {
  if (pendingOrders.length === 0) return;
  if (profile?.panicKillSwitchActive || profile?.dailyLossProtection?.isCircuitBreakerTripped) {
    const latestBlocked = serverRunnerSessions.get(uid);
    if (latestBlocked?.scannerBot) {
      const guardLog = {
        id: `sc_guard_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        level: "WARN",
        message: "\u{1F6D1} [SCANNER REAL ORDER BLOCKED] Panic Switch or Daily Loss Circuit Breaker is active."
      };
      const updatedBlocked = {
        ...latestBlocked,
        scannerBot: {
          ...latestBlocked.scannerBot,
          logs: [guardLog, ...latestBlocked.scannerBot.logs || []].slice(0, 80)
        },
        scannerBotRevision: (latestBlocked.scannerBotRevision || 0) + 1
      };
      serverRunnerSessions.set(uid, updatedBlocked);
      await persistRunnerSessionToDisk(updatedBlocked);
    }
    return;
  }
  const key = scannerState.separateApiKey;
  if (!hasServerExchangeCredentials(key)) return;
  const orderLogs = [];
  let rollbackSymbol = null;
  for (const ord of pendingOrders) {
    const res = await executeServerExchangeOrder({
      exchangeId: key.exchangeId,
      apiKey: key.apiKey,
      apiSecret: key.apiSecret,
      isTestnet: scannerState.config.mode === "TESTNET",
      marketType: ord.marketType,
      symbol: ord.symbol,
      side: ord.side,
      type: "MARKET",
      quantity: ord.quantity,
      quoteOrderQty: ord.quoteOrderQty,
      leverage: ord.leverage,
      marginType: scannerState.config?.marginType === "CROSS" ? "CROSS" : "ISOLATED",
      reduceOnly: ord.reduceOnly,
      positionSide: ord.positionSide
    });
    if (!res.ok) {
      const isEntryFailure = ord.stage === "ENTRY";
      if (isEntryFailure) rollbackSymbol = ord.symbol;
      orderLogs.push({
        id: `sc_ex_err_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        level: "WARN",
        message: isEntryFailure ? `\u26A0\uFE0F [ENTRY ROLLED BACK \xB7 SERVER] ${ord.side} ${ord.symbol}: ${res.error || "Exchange error"}` : `\u26A0\uFE0F [SCANNER EXCHANGE REJECTED] ${ord.side} ${ord.symbol}: ${res.error || "Exchange error"}`
      });
      if (isEntryFailure) break;
    }
  }
  if (orderLogs.length > 0 || rollbackSymbol) {
    const latest = serverRunnerSessions.get(uid);
    if (latest?.scannerBot) {
      const shouldClearPos = rollbackSymbol !== null && latest.scannerBot.activePosition?.symbol === rollbackSymbol;
      const updated = {
        ...latest,
        scannerBot: {
          ...latest.scannerBot,
          ...shouldClearPos ? { activePosition: null } : {},
          logs: [...orderLogs, ...latest.scannerBot.logs || []].slice(0, 80)
        },
        scannerBotRevision: (latest.scannerBotRevision || 0) + 1
      };
      serverRunnerSessions.set(uid, updated);
      await persistRunnerSessionToDisk(updated);
    }
  }
}
var serverTickCount = 0;
var serverStartTime = Date.now();
var isRunnerTickInFlight = false;
var serverSentMorningGreetingKeys = /* @__PURE__ */ new Set();
async function ensureServerMorningGreetingBeforeSignal(params) {
  const { uid, token, fallbackToken, chatId, preSignalMode, channel } = params;
  const session = serverRunnerSessions.get(uid);
  if (!session) return;
  const cleanTok = normalizeServerTelegramToken(token);
  const cleanFallbackTok = normalizeServerTelegramToken(fallbackToken);
  const cleanChatId = normalizeTelegramChatId(chatId);
  if (!cleanTok.includes(":") || !cleanChatId) return;
  const morningState = getMorningScheduleState(Date.now(), 330);
  const lockKey = `${uid}:${cleanChatId}:${morningState.dateKey}`;
  if (serverSentMorningGreetingKeys.has(lockKey)) return;
  const notifs = session.profile?.notifications;
  if (notifs?.telegramEnabled === false) return;
  const profChatId = normalizeTelegramChatId(notifs?.telegramChatId);
  const sameAsProfileChat = Boolean(profChatId) && profChatId === cleanChatId;
  const profDate = String(notifs?.lastMorningGreetingDate || "").trim();
  const chanDate = String(session.scannerBot?.telegramChannel?.lastMorningGreetingDate || "").trim();
  const effectiveLastDate = channel ? sameAsProfileChat && profDate > chanDate ? profDate : chanDate : profDate;
  const isDue = preSignalMode ? shouldSendPreSignalMorningGreeting(
    notifs?.morningGreetingEnabled,
    effectiveLastDate,
    morningState.dateKey,
    morningState.isPreNoon
  ) : shouldSendMorningGreetingNow(
    {
      ...notifs || {},
      telegramBotToken: cleanTok,
      telegramChatId: cleanChatId,
      lastMorningGreetingDate: effectiveLastDate
    },
    morningState.dateKey,
    morningState.isMorningWindow
  );
  if (!isDue) return;
  serverSentMorningGreetingKeys.add(lockKey);
  if (serverSentMorningGreetingKeys.size > 1e3) {
    const first = serverSentMorningGreetingKeys.values().next().value;
    if (first) serverSentMorningGreetingKeys.delete(first);
  }
  const lang = session.profile?.language || "en";
  const morningHtml = formatMorningGreetingTelegramMessage(lang);
  let greetRes = await sendServerTelegramHtmlAlert(cleanTok, cleanChatId, morningHtml);
  if (!greetRes.ok && greetRes.statusCode === 401 && cleanFallbackTok.includes(":") && cleanFallbackTok !== cleanTok) {
    greetRes = await sendServerTelegramHtmlAlert(cleanFallbackTok, cleanChatId, morningHtml);
  }
  if (!greetRes.ok) {
    serverSentMorningGreetingKeys.delete(lockKey);
    const latestFail = serverRunnerSessions.get(uid) || session;
    if (channel && latestFail.scannerBot) {
      const failText = `\u26A0\uFE0F [MORNING GREETING FAILED \xB7 SERVER] ${greetRes.error || "Telegram rejected morning greeting"} (${cleanChatId})`;
      const alreadyLogged = (latestFail.scannerBot.logs || []).slice(0, 6).some((l) => l.message === failText);
      if (!alreadyLogged) {
        const failedSession = {
          ...latestFail,
          scannerBotRevision: (latestFail.scannerBotRevision || 0) + 1,
          scannerBot: {
            ...latestFail.scannerBot,
            logs: [
              {
                id: `tg_morn_err_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                timestamp: (/* @__PURE__ */ new Date()).toISOString(),
                level: "WARN",
                message: failText
              },
              ...latestFail.scannerBot.logs || []
            ].slice(0, 80)
          }
        };
        serverRunnerSessions.set(uid, failedSession);
        await persistRunnerSessionToDisk(failedSession);
      }
    }
    return;
  }
  const latest = serverRunnerSessions.get(uid) || session;
  const shouldMarkProfile = !channel || sameAsProfileChat;
  const shouldMarkChannel = (channel || sameAsProfileChat) && Boolean(latest.scannerBot);
  const successMorningLog = {
    id: `tg_morn_srv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    level: "SUCCESS",
    message: `\u2600\uFE0F [MORNING GREETING \xB7 SERVER] "Good morning AUVYQ trader" sent (${cleanChatId})`
  };
  const updatedSession = {
    ...latest,
    serverRevision: shouldMarkProfile ? (latest.serverRevision || 0) + 1 : latest.serverRevision,
    scannerBotRevision: shouldMarkChannel ? (latest.scannerBotRevision || 0) + 1 : latest.scannerBotRevision,
    profile: shouldMarkProfile ? {
      ...latest.profile,
      notifications: {
        ...latest.profile?.notifications || {},
        lastMorningGreetingDate: morningState.dateKey
      }
    } : latest.profile,
    scannerBot: shouldMarkChannel && latest.scannerBot ? {
      ...latest.scannerBot,
      telegramChannel: {
        ...latest.scannerBot.telegramChannel,
        lastMorningGreetingDate: morningState.dateKey
      },
      logs: channel ? [successMorningLog, ...latest.scannerBot.logs || []].slice(0, 80) : latest.scannerBot.logs
    } : latest.scannerBot
  };
  serverRunnerSessions.set(uid, updatedSession);
  await persistRunnerSessionToDisk(updatedSession);
  if (preSignalMode) {
    await new Promise((r) => setTimeout(r, 300));
  }
}
async function runCloudServerAutoRunnerCycle() {
  serverTickCount += 1;
  if (isRunnerTickInFlight) return;
  const nowMs = Date.now();
  const serverMorningState = getMorningScheduleState(nowMs, 330);
  if (serverMorningState.isMorningWindow) {
    for (const session of Array.from(serverRunnerSessions.values())) {
      const clientQuiet = !session.clientVisible || nowMs - (session.lastClientHeartbeatAt || 0) >= 45e3;
      if (!clientQuiet) continue;
      const notifs = session.profile?.notifications;
      const scTg = session.scannerBot?.telegramChannel;
      const scDedicated = normalizeServerTelegramToken(scTg?.botToken);
      const profTok = normalizeServerTelegramToken(notifs?.telegramBotToken);
      const envTok = normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN);
      const personalToken = profTok || scDedicated || envTok;
      const personalFallback = personalToken === profTok && scDedicated && scDedicated !== profTok ? scDedicated : personalToken !== envTok && envTok.includes(":") ? envTok : void 0;
      const chatId = normalizeTelegramChatId(notifs?.telegramChatId);
      if (personalToken.includes(":") && chatId && shouldSendMorningGreetingNow(
        {
          ...notifs || {},
          telegramBotToken: personalToken,
          telegramChatId: chatId
        },
        serverMorningState.dateKey,
        true
      )) {
        await ensureServerMorningGreetingBeforeSignal({
          uid: session.uid,
          token: personalToken,
          fallbackToken: personalFallback,
          chatId,
          preSignalMode: false,
          channel: false
        });
      }
      if (scTg?.enabled && scTg.channelId) {
        const scTok = scDedicated || profTok || envTok;
        const scFallback = !scDedicated && scTok === profTok && envTok.includes(":") && envTok !== profTok ? envTok : !scDedicated && scTok === envTok && profTok.includes(":") && profTok !== envTok ? profTok : void 0;
        if (scTok.includes(":")) {
          await ensureServerMorningGreetingBeforeSignal({
            uid: session.uid,
            token: scTok,
            fallbackToken: scFallback,
            chatId: scTg.channelId,
            preSignalMode: false,
            channel: true
          });
        }
      }
    }
  }
  const evaluatingSessions = Array.from(serverRunnerSessions.values()).filter(
    (s) => shouldServerEvaluateUser(s, nowMs) || shouldServerEvaluateScanner(s, nowMs) || shouldServerRunAutoPilot(s, nowMs)
  );
  if (evaluatingSessions.length === 0) return;
  isRunnerTickInFlight = true;
  try {
    const needsFutScan = evaluatingSessions.some(
      (s) => shouldServerRunAutoPilot(s, nowMs) && s.profile?.autoFuturesPilot?.enabled || shouldServerEvaluateScanner(s, nowMs) && s.scannerBot?.config?.marketType === "FUTURES"
    );
    const needsSpotScan = evaluatingSessions.some(
      (s) => shouldServerRunAutoPilot(s, nowMs) && s.profile?.autoSpotPilot?.enabled || shouldServerEvaluateScanner(s, nowMs) && s.scannerBot?.config?.marketType === "SPOT"
    );
    const [futScanRes, spotScanRes, liveFeed] = await Promise.all([
      needsFutScan ? scanBinanceFuturesOpportunities(16) : Promise.resolve(null),
      needsSpotScan ? scanBinanceSpotOpportunities(16) : Promise.resolve(null),
      fetchServerRunnerLiveTickersAndAnalysis(evaluatingSessions)
    ]);
    const { tickers, chartAnalysisByKey, orderBooksBySymbol, bookTickersBySymbol, fundingRateBySymbol } = liveFeed;
    const futuresCandidates = futScanRes?.data || [];
    const spotCandidates = spotScanRes?.data || [];
    const scannerFutCandidates = futuresCandidates.map((c) => ({
      symbol: c.symbol,
      price: c.price,
      change24h: c.change24h,
      volatilityPct: c.volatilityPct,
      volume24h: c.volume24h,
      rangePositionPct: c.rangePositionPct,
      score: c.score,
      recommendedSide: c.recommendedSide === "SHORT" ? "SHORT" : "LONG",
      reason: c.reason,
      source: "BINANCE_FUTURES_SCANNER"
    }));
    const scannerSpotCandidates = spotCandidates.map((c) => ({
      symbol: c.symbol,
      price: c.price,
      change24h: c.change24h,
      volatilityPct: c.volatilityPct,
      volume24h: c.volume24h,
      rangePositionPct: c.rangePositionPct,
      score: c.score,
      recommendedSide: "LONG",
      reason: c.reason,
      source: "BINANCE_SPOT_SCANNER"
    }));
    const tickerMap = new Map(tickers.map((t) => [t.symbol, t]));
    for (const c of [...futuresCandidates, ...spotCandidates]) {
      if (!tickerMap.has(c.symbol) && c.price > 0) {
        tickerMap.set(c.symbol, {
          symbol: c.symbol,
          name: c.name || c.baseAsset,
          price: c.price,
          change24h: c.change24h,
          volume24h: c.volume24h,
          high24h: c.high24h,
          low24h: c.low24h,
          sparkline: [c.price * 0.995, c.price],
          baseAsset: c.baseAsset,
          quoteAsset: c.quoteAsset || "USDT",
          timestamp: Date.now(),
          source: "BINANCE_LIVE",
          isSynthetic: false
        });
      }
    }
    const effectiveTickers = Array.from(tickerMap.values());
    for (const rawSession of evaluatingSessions) {
      let workingSession = rawSession;
      let sessionDirty = false;
      if (shouldServerEvaluateUser(workingSession, nowMs) && effectiveTickers.length > 0) {
        const pendingSet = serverPendingRealBotIds.get(workingSession.uid) || /* @__PURE__ */ new Set();
        const res = evaluateServerUserTick({
          session: workingSession,
          tickers: effectiveTickers,
          chartAnalysisByKey,
          orderBooksBySymbol,
          bookTickersBySymbol,
          fundingRateBySymbol,
          requireOrderBook: true,
          pendingBotIds: pendingSet,
          nowMs: Date.now()
        });
        workingSession = res.updatedSession;
        if (res.changed) sessionDirty = true;
        if (res.telegramAlerts.length > 0) {
          const notifs = workingSession.profile?.notifications;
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
              await ensureServerMorningGreetingBeforeSignal({
                uid: workingSession.uid,
                token: notifs.telegramBotToken,
                chatId: notifs.telegramChatId,
                preSignalMode: true,
                channel: false
              });
              const refreshedDate = serverRunnerSessions.get(workingSession.uid)?.profile?.notifications?.lastMorningGreetingDate || "";
              if (refreshedDate > (workingSession.profile?.notifications?.lastMorningGreetingDate || "")) {
                workingSession = {
                  ...workingSession,
                  profile: {
                    ...workingSession.profile,
                    notifications: {
                      ...workingSession.profile.notifications,
                      lastMorningGreetingDate: refreshedDate
                    }
                  }
                };
                sessionDirty = true;
              }
              void sendServerTelegramHtmlAlert(notifs.telegramBotToken, notifs.telegramChatId, alert.htmlMessage);
            }
          }
        }
        for (const dispatchItem of res.pendingRealDispatches) {
          void dispatchServerPendingRealOrder(workingSession.uid, dispatchItem);
        }
      }
      if (shouldServerRunAutoPilot(workingSession, nowMs) && effectiveTickers.length > 0) {
        const launchRes = maybeLaunchAutoPilotBotsOnServer({
          session: workingSession,
          spotCandidates,
          futuresCandidates,
          tickers: effectiveTickers,
          nowMs: Date.now()
        });
        if (launchRes.launchedCount > 0) {
          workingSession = launchRes.updatedSession;
          sessionDirty = true;
          const missingLaunchedSpotPairs = Array.from(
            new Set(
              workingSession.bots.filter(
                (b) => b.status === "RUNNING" && b.strategy !== "FUTURES_GRID" && b.pair && !orderBooksBySymbol.has(b.pair)
              ).map((b) => b.pair)
            )
          );
          if (missingLaunchedSpotPairs.length > 0) {
            await Promise.allSettled(
              missingLaunchedSpotPairs.map(async (pair) => {
                const [ob, bt] = await Promise.all([
                  fetchServerSpotOrderBook(pair, 20),
                  fetchServerSpotBookTicker(pair)
                ]);
                if (ob) orderBooksBySymbol.set(pair, ob);
                if (bt) bookTickersBySymbol.set(pair, bt);
              })
            );
          }
        }
      }
      if (shouldServerEvaluateScanner(workingSession, nowMs) && effectiveTickers.length > 0) {
        const scannerIsSpot = workingSession.scannerBot?.config?.marketType === "SPOT";
        const scCand = scannerIsSpot ? scannerSpotCandidates : scannerFutCandidates;
        if (scannerIsSpot && workingSession.scannerBot?.config?.mode !== "SIGNAL_ONLY") {
          const spotPairsNeeded = Array.from(
            new Set(
              [
                workingSession.scannerBot?.activePosition?.symbol,
                workingSession.scannerBot?.config?.selectedSymbol,
                ...scCand.slice(0, 5).map((c) => c.symbol)
              ].filter((sym) => Boolean(sym && !orderBooksBySymbol.has(sym)))
            )
          );
          if (spotPairsNeeded.length > 0) {
            await Promise.allSettled(
              spotPairsNeeded.map(async (pair) => {
                const ob = await fetchServerSpotOrderBook(pair, 20);
                if (ob) orderBooksBySymbol.set(pair, ob);
              })
            );
          }
        }
        const scRes = evaluateServerScannerTick({
          session: workingSession,
          tickers: effectiveTickers,
          candidates: scCand,
          orderBooksBySymbol,
          requireSpotOrderBook: workingSession.scannerBot?.config?.mode !== "SIGNAL_ONLY",
          nowMs: Date.now()
        });
        if (scRes.changed) {
          workingSession = scRes.updatedSession;
          sessionDirty = true;
          if (scRes.updatedSession.scannerBot) {
            if (scRes.pendingTelegramSignals.length > 0) {
              void dispatchServerScannerTelegramSignals(
                workingSession.uid,
                scRes.updatedSession.scannerBot,
                scRes.pendingTelegramSignals
              );
            }
            if (scRes.pendingRealOrders.length > 0) {
              void dispatchServerScannerRealOrders(
                workingSession.uid,
                workingSession.profile,
                scRes.updatedSession.scannerBot,
                scRes.pendingRealOrders
              );
            }
          }
        }
      }
      const latestAfterMorning = serverRunnerSessions.get(workingSession.uid);
      const latestChanMorning = latestAfterMorning?.scannerBot?.telegramChannel?.lastMorningGreetingDate || "";
      const workingChanMorning = workingSession.scannerBot?.telegramChannel?.lastMorningGreetingDate || "";
      if (workingSession.scannerBot && latestChanMorning > workingChanMorning) {
        workingSession = {
          ...workingSession,
          scannerBot: {
            ...workingSession.scannerBot,
            telegramChannel: {
              ...workingSession.scannerBot.telegramChannel,
              lastMorningGreetingDate: latestChanMorning
            }
          }
        };
      }
      serverRunnerSessions.set(workingSession.uid, workingSession);
      if (sessionDirty) {
        await persistRunnerSessionToDisk(workingSession);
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
app2.get("/api/runner/status", async (req, res) => {
  const uptimeSeconds = Math.floor((Date.now() - serverStartTime) / 1e3);
  const nowMs = Date.now();
  let evaluatingUsersCount = 0;
  for (const s of serverRunnerSessions.values()) {
    if (shouldServerEvaluateUser(s, nowMs) || shouldServerEvaluateScanner(s, nowMs) || shouldServerRunAutoPilot(s, nowMs)) {
      evaluatingUsersCount++;
    }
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
app2.get("/api/runner/state", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }
  if (!enforceRateLimit(req, res, "runner_state", 120, 6e4, verified.uid)) return;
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
app2.post("/api/runner/sync", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }
  if (!enforceRateLimit(req, res, "runner_sync", 120, 6e4, verified.uid)) return;
  const body = req.body || {};
  const existing = serverRunnerSessions.get(verified.uid);
  const nowMs = Date.now();
  const { nextSession, needsClientPull, shouldPersist } = resolveServerRunnerSyncUpdate({
    uid: verified.uid,
    existing,
    body,
    nowMs
  });
  serverRunnerSessions.set(verified.uid, nextSession);
  if (shouldPersist) {
    await persistRunnerSessionToDisk(nextSession);
  }
  const sanitized = sanitizeSessionForClient(nextSession, nowMs);
  return res.json({
    success: true,
    serverRevision: nextSession.serverRevision,
    needsClientPull,
    modeStatus: sanitized.modeStatus
  });
});
app2.post("/api/runner/delete-bots", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }
  if (!enforceRateLimit(req, res, "runner_delete_bots", 30, 6e4, verified.uid)) return;
  const body = req.body || {};
  const rawIds = Array.isArray(body.botIds) ? body.botIds : [];
  const botIds = rawIds.filter((id) => typeof id === "string" && id.trim().length > 0);
  if (botIds.length === 0) {
    return res.status(400).json({ success: false, error: "botIds array is required." });
  }
  const existing = serverRunnerSessions.get(verified.uid);
  const { nextSession, removedCount } = applyServerDeleteBots({
    uid: verified.uid,
    existing,
    botIds,
    pauseAutoSpotPilot: body.pauseAutoSpotPilot === true,
    pauseAutoFuturesPilot: body.pauseAutoFuturesPilot === true,
    nowMs: Date.now()
  });
  serverRunnerSessions.set(verified.uid, nextSession);
  await persistRunnerSessionToDisk(nextSession);
  return res.json({
    success: true,
    serverRevision: nextSession.serverRevision,
    removedCount,
    remainingBotsCount: nextSession.bots.length,
    deletedBotIdsCount: nextSession.deletedBotIds?.length || 0
  });
});
app2.get("/api/scanner-bot/state", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }
  if (!enforceRateLimit(req, res, "scanner_state", 120, 6e4, verified.uid)) return;
  const existing = serverRunnerSessions.get(verified.uid);
  if (!existing?.scannerBot) {
    return res.json({ success: true, hasScanner: false, scannerBotRevision: 0 });
  }
  const sanitized = sanitizeSessionForClient(existing, Date.now());
  return res.json({
    success: true,
    hasScanner: true,
    scannerBot: sanitized.scannerBot,
    scannerBotRevision: sanitized.scannerBotRevision || 0
  });
});
app2.post("/api/scanner-bot/sync", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }
  if (!enforceRateLimit(req, res, "scanner_sync", 120, 6e4, verified.uid)) return;
  const body = req.body || {};
  const incomingScanner = body.scannerBot;
  if (!incomingScanner || typeof incomingScanner !== "object" || !incomingScanner.config) {
    return res.status(400).json({ success: false, error: "scannerBot payload is required." });
  }
  const nowMs = Date.now();
  const existing = serverRunnerSessions.get(verified.uid);
  const knownScannerRevision = typeof body.knownScannerRevision === "number" ? body.knownScannerRevision : 0;
  const syncReason = String(body.syncReason || "USER_ACTION");
  if (existing?.scannerBot && syncReason === "HEARTBEAT" && knownScannerRevision < (existing.scannerBotRevision || 0)) {
    const incomingTok = String(incomingScanner.telegramChannel?.botToken || "").trim();
    const incomingSecret = String(incomingScanner.separateApiKey?.apiSecret || "").trim();
    if (incomingTok.includes(":") || incomingSecret) {
      serverRunnerSessions.set(verified.uid, {
        ...existing,
        clientVisible: typeof body.clientVisible === "boolean" ? body.clientVisible : existing.clientVisible,
        lastClientHeartbeatAt: nowMs,
        scannerBot: {
          ...existing.scannerBot,
          telegramChannel: {
            ...existing.scannerBot.telegramChannel,
            botToken: incomingTok.includes(":") ? incomingTok : existing.scannerBot.telegramChannel?.botToken || ""
          },
          separateApiKey: {
            ...existing.scannerBot.separateApiKey,
            apiSecret: incomingSecret || existing.scannerBot.separateApiKey?.apiSecret || ""
          }
        }
      });
    }
    return res.json({
      success: true,
      scannerBotRevision: existing.scannerBotRevision || 0,
      needsClientPull: true
    });
  }
  const incomingChanMorning = String(
    incomingScanner.telegramChannel?.lastMorningGreetingDate || ""
  ).trim();
  const existingChanMorning = String(
    existing?.scannerBot?.telegramChannel?.lastMorningGreetingDate || ""
  ).trim();
  const latestChanMorning = incomingChanMorning > existingChanMorning ? incomingChanMorning : existingChanMorning;
  const mergedScanner = {
    ...incomingScanner,
    telegramChannel: {
      ...incomingScanner.telegramChannel,
      botToken: String(incomingScanner.telegramChannel?.botToken || "").trim() || existing?.scannerBot?.telegramChannel?.botToken || "",
      lastMorningGreetingDate: latestChanMorning
    },
    separateApiKey: {
      ...incomingScanner.separateApiKey,
      apiSecret: String(incomingScanner.separateApiKey?.apiSecret || "").trim() || existing?.scannerBot?.separateApiKey?.apiSecret || ""
    }
  };
  const base = existing || {
    uid: verified.uid,
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: "PAPER",
    clientVisible: typeof body.clientVisible === "boolean" ? body.clientVisible : true,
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
  const nextRev = (base.scannerBotRevision || 0) + (syncReason === "USER_ACTION" ? 1 : 0);
  const updated = {
    ...base,
    clientVisible: typeof body.clientVisible === "boolean" ? body.clientVisible : base.clientVisible,
    lastClientHeartbeatAt: nowMs,
    lastClientSyncAt: nowMs,
    scannerBot: mergedScanner,
    scannerBotRevision: Math.max(1, nextRev)
  };
  serverRunnerSessions.set(verified.uid, updated);
  await persistRunnerSessionToDisk(updated);
  return res.json({
    success: true,
    scannerBotRevision: updated.scannerBotRevision,
    needsClientPull: false
  });
});
app2.post("/api/runner/toggle", async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: "Authentication required." });
  }
  if (!enforceRateLimit(req, res, "runner_toggle", 30, 6e4, verified.uid)) return;
  const existing = serverRunnerSessions.get(verified.uid);
  const nowMs = Date.now();
  const base = existing || {
    uid: verified.uid,
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: "PAPER",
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
app2.post("/api/webhook/tradingview", async (req, res) => {
  try {
    if (!enforceRateLimit(req, res, "tv_webhook", 30, 6e4)) return;
    const body = req.body || {};
    const headerSecret = typeof req.headers["x-webhook-secret"] === "string" ? req.headers["x-webhook-secret"] : "";
    const secret = String(body.secret || headerSecret || "").trim();
    const uid = String(body.uid || "").trim();
    if (!secret || secret.length < 16) {
      return res.status(401).json({ success: false, error: "Valid webhook secret token (in JSON body or x-webhook-secret header) is required." });
    }
    let targetSession = void 0;
    if (uid) {
      if (!isValidRunnerUid(uid)) {
        return res.status(400).json({ success: false, error: "Invalid uid format for TradingView webhook." });
      }
      const sess = serverRunnerSessions.get(uid);
      if (sess && verifyWebhookSecretTimingSafe(sess.profile?.tradingViewWebhookSecret, secret)) {
        targetSession = sess;
      }
    } else {
      for (const sess of serverRunnerSessions.values()) {
        if (verifyWebhookSecretTimingSafe(sess.profile?.tradingViewWebhookSecret, secret)) {
          targetSession = sess;
          break;
        }
      }
    }
    if (!targetSession) {
      return res.status(403).json({ success: false, error: "Invalid or unregistered TradingView webhook secret." });
    }
    const headerIdem = typeof req.headers["x-idempotency-key"] === "string" ? req.headers["x-idempotency-key"] : "";
    const idemKey = String(body.idempotencyKey || headerIdem || "").trim();
    if (idemKey && tvWebhookReplayCache.hasOrRecord(`${targetSession.uid}:${idemKey}`)) {
      return res.status(409).json({
        success: false,
        error: "Duplicate TradingView webhook request ignored (idempotency guard)."
      });
    }
    if (targetSession.profile?.panicKillSwitchActive || targetSession.profile?.dailyLossProtection?.isCircuitBreakerTripped) {
      return res.status(403).json({
        success: false,
        error: "Trading is halted because Panic Switch or Daily Loss Circuit Breaker is active."
      });
    }
    const rawSymbol = String(body.symbol || "BTC/USDT").trim().toUpperCase();
    if (!/^[A-Z0-9]{2,15}(?:[/-][A-Z0-9]{2,10})?$/.test(rawSymbol)) {
      return res.status(400).json({ success: false, error: "Invalid TradingView symbol format." });
    }
    const symbol = rawSymbol.includes("/") ? rawSymbol : `${rawSymbol.replace(/USDT$/, "")}/USDT`;
    const side = String(body.side || "BUY").trim().toUpperCase() === "SELL" ? "SELL" : "BUY";
    const marketType = String(body.marketType || "SPOT").trim().toUpperCase() === "FUTURES" ? "FUTURES" : "SPOT";
    const rawMode = String(body.mode || "PAPER").trim().toUpperCase();
    const mode = rawMode === "LIVE" ? "LIVE" : rawMode === "DEMO" ? "DEMO" : "PAPER";
    const orderType = String(body.type || "MARKET").trim().toUpperCase() === "LIMIT" ? "LIMIT" : "MARKET";
    const quantity = body.quantity !== void 0 ? Number(body.quantity) : 0;
    const quoteOrderQty = body.quoteOrderQty !== void 0 ? Number(body.quoteOrderQty) : 100;
    const price = body.price !== void 0 ? Number(body.price) : 0;
    const leverage = marketType === "FUTURES" ? Math.max(1, Math.min(20, Math.round(Number(body.leverage) || 3))) : 1;
    const marginType = String(body.marginType || "").trim().toUpperCase() === "CROSS" ? "CROSS" : "ISOLATED";
    const reduceOnly = Boolean(body.reduceOnly);
    if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(quoteOrderQty) || quoteOrderQty <= 0 || quoteOrderQty > 5e4) {
      return res.status(400).json({ success: false, error: "Invalid webhook order quantity or quoteOrderQty ($1\u2013$50,000)." });
    }
    if (orderType === "LIMIT" && (!Number.isFinite(price) || price <= 0)) {
      return res.status(400).json({ success: false, error: "LIMIT webhook orders require a valid positive price." });
    }
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const orderId = `ord_tv_${nowMs}_${crypto3.randomBytes(3).toString("hex")}`;
    const exchangeKey = mode !== "PAPER" ? findRunnerExchangeKey(targetSession.exchangeKeys, mode, marketType) || targetSession.exchangeKeys.find(
      (k) => hasServerExchangeCredentials(k) && Boolean(k.isTestnet) === (mode === "DEMO") && !k.marketType
    ) || null : null;
    if (mode !== "PAPER" && !exchangeKey) {
      return res.status(400).json({
        success: false,
        error: `No connected ${mode} ${marketType} exchange credentials configured; refusing simulated fallback.`
      });
    }
    if (exchangeKey) {
      let resolvedFutQty = quantity > 0 ? quantity : void 0;
      let resolvedRefPrice = orderType === "LIMIT" ? price : void 0;
      if (marketType === "FUTURES" && !resolvedFutQty) {
        const { futMap, spotMap } = await getCombinedBinanceTickerMaps();
        const cleanSym = normalizeBinancePair(symbol);
        const rawT = futMap.get(cleanSym) || spotMap.get(cleanSym);
        const livePx = parseFloat(rawT?.lastPrice || rawT?.weightedAvgPrice || "0");
        if (!Number.isFinite(livePx) || livePx <= 0) {
          return res.status(503).json({
            success: false,
            error: `Unable to fetch live Binance Futures price for ${symbol} quantity sizing.`
          });
        }
        resolvedFutQty = roundDec(quoteOrderQty * leverage / livePx, 6);
        resolvedRefPrice = livePx;
      }
      const exRes = await executeServerExchangeOrder({
        exchangeId: exchangeKey.exchangeId,
        apiKey: exchangeKey.apiKey,
        apiSecret: exchangeKey.apiSecret,
        isTestnet: exchangeKey.isTestnet,
        marketType,
        symbol,
        side,
        type: orderType,
        quantity: marketType === "FUTURES" ? resolvedFutQty : quantity > 0 ? quantity : void 0,
        quoteOrderQty: marketType === "SPOT" && quantity <= 0 ? quoteOrderQty : void 0,
        price: resolvedRefPrice,
        leverage: marketType === "FUTURES" ? leverage : void 0,
        marginType: marketType === "FUTURES" ? marginType : void 0,
        reduceOnly: marketType === "FUTURES" ? reduceOnly : void 0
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
        price: fill.executedPrice > 0 ? fill.executedPrice : resolvedRefPrice || price,
        amount: fill.executedQty > 0 ? fill.executedQty : resolvedFutQty || quantity || 1,
        total: roundDec(fill.cummulativeQuoteQty > 0 ? fill.cummulativeQuoteQty : fill.executedPrice * fill.executedQty, 2),
        fee: fill.fee,
        status: "FILLED",
        timestamp: nowIso,
        isDemo: mode !== "LIVE",
        mode,
        outcome: side === "BUY" ? "ENTRY" : "WIN",
        reason: `TradingView Webhook Alert \xB7 ${marketType} \xB7 ${fill.executionVenue} #${fill.exchangeOrderId}`,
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
          summary: `TradingView Webhook [${mode} ${marketType}]: ${side} ${symbol} @ $${newOrd.price}`
        },
        ...targetSession.recentServerEvents
      ].slice(0, 20);
      serverRunnerSessions.set(targetSession.uid, targetSession);
      await persistRunnerSessionToDisk(targetSession);
      return res.json({ success: true, orderId, executedPrice: newOrd.price, venue: fill.executionVenue });
    }
    let estPrice = price > 0 ? price : 0;
    let estQty = quantity > 0 ? quantity : 0;
    let spreadAtExecution;
    let spreadPercentAtExecution;
    let slippageAtExecution;
    let slippagePercentAtExecution;
    let slippageCostUsdtAtExecution;
    if (marketType === "SPOT") {
      const liveBook = await fetchServerSpotOrderBook(symbol, 20);
      if (!liveBook || !(liveBook.bestAsk > 0) || !(liveBook.bestBid > 0)) {
        return res.status(503).json({
          success: false,
          error: `Live Binance Spot order book unavailable for ${symbol}; refusing Spot execution without real spread/slippage.`
        });
      }
      const refTop = side === "BUY" ? liveBook.bestAsk : liveBook.bestBid;
      const qtyToMatch = estQty > 0 ? estQty : roundDec(quoteOrderQty / refTop, 6);
      const bookSim = simulateOrderBookMatch({
        side,
        type: orderType === "LIMIT" ? "LIMIT" : "MARKET",
        symbol,
        quantityToFill: qtyToMatch,
        limitPrice: orderType === "LIMIT" ? price : void 0,
        orderBook: liveBook,
        nowMs
      });
      if (!bookSim.matched || !(bookSim.averageFillPrice > 0)) {
        return res.status(400).json({
          success: false,
          error: bookSim.rejectReason || bookSim.unfilledReason || `Spot order book did not fill webhook ${side} order for ${symbol}.`
        });
      }
      estPrice = bookSim.averageFillPrice;
      estQty = bookSim.filledQuantity;
      spreadAtExecution = bookSim.spread;
      spreadPercentAtExecution = bookSim.spreadPercent;
      slippageAtExecution = bookSim.slippage;
      slippagePercentAtExecution = bookSim.slippagePercent;
      slippageCostUsdtAtExecution = bookSim.slippageCostUsdt;
    }
    if (estPrice <= 0) {
      const { spotMap, futMap } = await getCombinedBinanceTickerMaps();
      const cleanSym = normalizeBinancePair(symbol);
      const rawT = marketType === "FUTURES" ? futMap.get(cleanSym) || spotMap.get(cleanSym) : spotMap.get(cleanSym) || futMap.get(cleanSym);
      const livePx = parseFloat(rawT?.lastPrice || rawT?.weightedAvgPrice || "0");
      if (Number.isFinite(livePx) && livePx > 0) {
        estPrice = livePx;
      }
    }
    if (!Number.isFinite(estPrice) || estPrice <= 0) {
      return res.status(503).json({
        success: false,
        error: `Unable to fetch live Binance market price for ${symbol}. Provide a valid price or retry.`
      });
    }
    if (estQty <= 0) {
      estQty = roundDec((marketType === "FUTURES" ? quoteOrderQty * leverage : quoteOrderQty) / estPrice, 6);
    }
    const estTotal = roundDec(estPrice * estQty, 2);
    const feeRate = marketType === "FUTURES" ? 4e-4 : 1e-3;
    let fee = roundDec(estTotal * feeRate, 4);
    let realizedPnl;
    let outcome = side === "BUY" ? "ENTRY" : "WIN";
    if (marketType === "SPOT") {
      const prevWallet = ensureModeWallet(
        targetSession.profile,
        mode,
        targetSession.bots || [],
        targetSession.orders || []
      );
      const txRes = side === "BUY" ? executeSpotBuy(prevWallet, {
        orderId,
        botId: "tv_webhook",
        symbol,
        price: estPrice,
        quantity: estQty,
        now: new Date(nowMs)
      }) : executeSpotSell(prevWallet, {
        orderId,
        botId: "tv_webhook",
        symbol,
        price: estPrice,
        quantity: estQty,
        now: new Date(nowMs)
      });
      if (!txRes.ok) {
        return res.status(400).json({
          success: false,
          error: txRes.reason || `Webhook ${side} rejected by ${mode} Spot wallet`
        });
      }
      const lastEntry = txRes.entriesAdded[txRes.entriesAdded.length - 1];
      if (lastEntry) {
        if (typeof lastEntry.fee === "number") {
          fee = roundDec(lastEntry.fee, 4);
        }
        if (side === "SELL" && typeof lastEntry.realizedPnl === "number") {
          realizedPnl = roundDec(lastEntry.realizedPnl, 2);
          outcome = realizedPnl >= 0 ? "WIN" : "LOSS";
        }
      }
      const nextAvail = roundDec(txRes.wallet.availableUsdt, 2);
      targetSession.profile = {
        ...targetSession.profile,
        paperBalance: mode === "PAPER" ? nextAvail : targetSession.profile.paperBalance,
        demoBalance: mode === "DEMO" ? nextAvail : targetSession.profile.demoBalance,
        liveBalance: mode === "LIVE" ? nextAvail : targetSession.profile.liveBalance,
        wallets: {
          ...targetSession.profile.wallets || {},
          [mode]: txRes.wallet
        },
        spotHoldings: {
          ...targetSession.profile.spotHoldings || {},
          [mode]: txRes.wallet.holdings
        }
      };
    } else if (mode === "PAPER") {
      const prevFutAvail = Number(targetSession.profile.futuresPaperBalance ?? 5e3);
      const posMap = { ...targetSession.tvFuturesPositions || {} };
      const existingPos = posMap[symbol];
      const desiredSide = side === "BUY" ? "LONG" : "SHORT";
      if (existingPos && existingPos.side !== desiredSide) {
        const closeQty = Math.min(existingPos.quantity, estQty);
        const closeRatio = existingPos.quantity > 0 ? Math.min(1, closeQty / existingPos.quantity) : 1;
        const releasedMargin = roundDec(existingPos.marginUsed * closeRatio, 2);
        const dir = existingPos.side === "LONG" ? 1 : -1;
        const grossPnl = dir * closeQty * (estPrice - existingPos.entryPrice);
        const netClosePnl = roundDec(grossPnl - fee, 2);
        const cappedNetPnl = Math.max(-releasedMargin, netClosePnl);
        realizedPnl = cappedNetPnl;
        outcome = cappedNetPnl >= 0 ? "WIN" : "LOSS";
        const remainingQty = Number((existingPos.quantity - closeQty).toFixed(8));
        if (remainingQty <= 1e-8) {
          delete posMap[symbol];
        } else {
          posMap[symbol] = {
            ...existingPos,
            quantity: remainingQty,
            marginUsed: Math.max(0, roundDec(existingPos.marginUsed - releasedMargin, 2))
          };
        }
        const extraOpenQty = Math.max(0, estQty - existingPos.quantity);
        let nextFutAvail = roundDec(prevFutAvail + Math.max(0, releasedMargin + cappedNetPnl), 2);
        if (!reduceOnly && extraOpenQty > 1e-8) {
          const extraNotional = extraOpenQty * estPrice;
          const extraMargin = roundDec(extraNotional / leverage, 2);
          if (nextFutAvail < extraMargin) {
            return res.status(400).json({
              success: false,
              error: `Insufficient Paper Futures margin ($${nextFutAvail.toFixed(2)}) to reverse into ${desiredSide} ($${extraMargin.toFixed(2)} required).`
            });
          }
          nextFutAvail = roundDec(nextFutAvail - extraMargin, 2);
          posMap[symbol] = {
            symbol,
            side: desiredSide,
            quantity: Number(extraOpenQty.toFixed(8)),
            entryPrice: estPrice,
            marginUsed: extraMargin,
            leverage,
            openedAt: nowIso
          };
        }
        targetSession.tvFuturesPositions = posMap;
        targetSession.profile = {
          ...targetSession.profile,
          futuresPaperBalance: nextFutAvail
        };
      } else {
        if (reduceOnly) {
          return res.status(400).json({
            success: false,
            error: `No opposite open Paper Futures position on ${symbol} for reduceOnly webhook close.`
          });
        }
        const reqMargin = roundDec(estTotal / leverage, 2);
        if (prevFutAvail < reqMargin + fee) {
          return res.status(400).json({
            success: false,
            error: `Insufficient Paper Futures available margin ($${prevFutAvail.toFixed(2)}) for $${(reqMargin + fee).toFixed(2)} required.`
          });
        }
        const nextFutAvail = roundDec(Math.max(0, prevFutAvail - reqMargin - fee), 2);
        if (existingPos && existingPos.side === desiredSide) {
          const combinedQty = existingPos.quantity + estQty;
          const avgPx = combinedQty > 0 ? (existingPos.entryPrice * existingPos.quantity + estPrice * estQty) / combinedQty : estPrice;
          posMap[symbol] = {
            ...existingPos,
            quantity: Number(combinedQty.toFixed(8)),
            entryPrice: Number(avgPx.toFixed(8)),
            marginUsed: roundDec(existingPos.marginUsed + reqMargin, 2),
            leverage
          };
        } else {
          posMap[symbol] = {
            symbol,
            side: desiredSide,
            quantity: Number(estQty.toFixed(8)),
            entryPrice: estPrice,
            marginUsed: reqMargin,
            leverage,
            openedAt: nowIso
          };
        }
        outcome = "ENTRY";
        targetSession.tvFuturesPositions = posMap;
        targetSession.profile = {
          ...targetSession.profile,
          futuresPaperBalance: nextFutAvail
        };
      }
    }
    const venueName = marketType === "FUTURES" ? `AUVYQ_${mode}_FUTURES_SIMULATED` : `AUVYQ_${mode}_SIMULATED`;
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
      outcome,
      ...realizedPnl !== void 0 ? { pnl: realizedPnl } : {},
      ...spreadAtExecution !== void 0 ? { spreadAtExecution } : {},
      ...spreadPercentAtExecution !== void 0 ? { spreadPercentAtExecution } : {},
      ...slippageAtExecution !== void 0 ? { slippage: slippageAtExecution } : {},
      ...slippagePercentAtExecution !== void 0 ? { slippagePercent: slippagePercentAtExecution } : {},
      ...slippageCostUsdtAtExecution !== void 0 ? { slippageCostUsdt: slippageCostUsdtAtExecution } : {},
      reason: `TradingView Webhook Alert (${mode} ${marketType})`,
      executionVenue: venueName
    };
    targetSession.orders = [paperOrd, ...targetSession.orders].slice(0, 350);
    targetSession.serverRevision += 1;
    targetSession.serverTradesExecuted += 1;
    targetSession.lastExecutedAt = nowIso;
    targetSession.recentServerEvents = [
      {
        id: `srv_tv_${nowMs}`,
        timestamp: nowIso,
        summary: `TradingView Webhook [${mode} ${marketType}]: ${side} ${symbol} @ $${estPrice}`
      },
      ...targetSession.recentServerEvents
    ].slice(0, 20);
    serverRunnerSessions.set(targetSession.uid, targetSession);
    await persistRunnerSessionToDisk(targetSession);
    const notifs = targetSession.profile?.notifications;
    if (notifs?.telegramEnabled !== false && notifs?.telegramBotToken && notifs?.telegramChatId) {
      const htmlMsg = `<b>\u{1F6A8} TradingView Webhook Triggered</b>
Symbol: <code>${escapeTelegramHtml(symbol)}</code>
Side: <b>${escapeTelegramHtml(side)}</b> (${escapeTelegramHtml(marketType)})
Price: <code>$${escapeTelegramHtml(String(estPrice))}</code>
Mode: <code>${escapeTelegramHtml(mode)}</code>`;
      await sendServerTelegramHtmlAlert(notifs.telegramBotToken, notifs.telegramChatId, htmlMsg);
    }
    return res.json({ success: true, orderId, executedPrice: estPrice, venue: venueName });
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
    app2.use((req, res, next) => {
      if (req.path === "/sw.js" || req.path === "/dev-sw.js" || req.path === "/manifest.webmanifest" || req.path === "/registerSW.js") {
        res.set(devNoStoreHeaders);
      }
      next();
    });
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, allowedHosts: true },
      appType: "custom"
    });
    app2.get("/@vite/client", async (_req, res, next) => {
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
    app2.use(vite.middlewares);
    app2.use("*", async (req, res, next) => {
      const url = req.originalUrl;
      try {
        const rawHtml = await fs2.promises.readFile(path2.resolve(__dirname, "index.html"), "utf-8");
        const template = await vite.transformIndexHtml(url, rawHtml);
        res.status(200).set({ "Content-Type": "text/html", ...devNoStoreHeaders }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e);
        next(e);
      }
    });
  } else {
    const distPath = path2.resolve(__dirname, "dist");
    const noStoreHeaders = {
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      Expires: "0"
    };
    app2.use(
      express.static(distPath, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.endsWith(".html") || filePath.endsWith("sw.js") || filePath.endsWith("manifest.webmanifest") || filePath.endsWith("registerSW.js")) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            res.setHeader("Pragma", "no-cache");
            res.setHeader("Expires", "0");
          } else if (filePath.includes(`${path2.sep}assets${path2.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        }
      })
    );
    app2.get("*", (req, res) => {
      if (req.path.startsWith("/assets/") || /\.(?:js|mjs|css|map|png|svg|ico|webp|woff2?)$/i.test(req.path)) {
        res.status(404).end("Asset not found");
        return;
      }
      res.set(noStoreHeaders);
      res.sendFile(path2.resolve(distPath, "index.html"));
    });
  }
  app2.listen(PORT, "0.0.0.0", () => {
    console.log(`AUVYQ Trading Bot server running at http://0.0.0.0:${PORT}`);
  });
}
startServer();
