import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'crypto';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  LIVE_CRYPTO_RSS_FEEDS,
  LIVE_FOREX_RSS_FEEDS,
  FOREX_FACTORY_CALENDAR_URL,
  parseRssFeedXml,
  parseForexFactoryCalendar,
  mergeAndDeduplicateNews,
  formatRelativeTimestamp,
  extractFullArticleTextFromHtml,
} from './src/services/rssNewsParser';
import {
  ensureModeWallet,
  evaluateServerUserTick,
  isValidRunnerUid,
  PendingServerRealDispatch,
  sanitizeSessionForClient,
  sanitizeSessionForDisk,
  ServerRunnerEventLog,
  ServerRunnerUserSession,
  shouldServerEvaluateUser,
} from './src/services/serverAutoRunnerEngine';
import { analyzeRealMarket } from './src/services/realMarketAnalysisEngine';
import {
  formatBotStoppedTelegramMessage,
  formatTradeTelegramMessage,
} from './src/services/telegramService';
import {
  normalizeDailyLossProtection,
  reconcileDailyLossCircuitBreaker,
  recordLossOnProtection,
  recordWinOnProtection,
} from './src/services/botExecutionEngine';
import { roundDec } from './src/services/walletAccountingEngine';
import {
  BotModel,
  Candle,
  CryptoTicker,
  ExchangeKeyConfig,
  Mode,
  Order,
  RealMarketAnalysisResult,
  UserProfile,
  WalletAccount,
} from './src/types/trading';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

const app = express();
const PORT =
  process.env.NODE_ENV !== 'production'
    ? 3000
    : Number(
        process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
          ? process.env.DEFAULT_APP_PORT || 3000
          : process.env.PORT || 3000
      );

app.use(express.json({ limit: '4mb' }));

const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

// Helper for Gemini Client with required telemetry header and 22s HTTP timeout
const getAi = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 22000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

const extractCleanGeminiError = (error: any): { status: number; message: string; isTransient: boolean } => {
  const rawMsg = typeof error?.message === 'string' ? error.message : 'Gemini request failed';
  let cleanMsg = rawMsg;
  let parsedCode = Number(error?.status || error?.code || 0);

  if (rawMsg.trim().startsWith('{')) {
    try {
      const outer = JSON.parse(rawMsg);
      const inner = outer?.error || outer;
      if (typeof inner?.message === 'string') cleanMsg = inner.message;
      if (Number(inner?.code)) parsedCode = Number(inner.code);
    } catch {
      // keep rawMsg
    }
  }

  const isTimeout =
    error?.name === 'TimeoutError' ||
    error?.name === 'AbortError' ||
    /timeout|aborted|ETIMEDOUT/i.test(cleanMsg);

  const isTransient =
    isTimeout ||
    parsedCode === 503 ||
    parsedCode === 500 ||
    parsedCode === 429 ||
    /high demand|unavailable|overloaded|try again/i.test(cleanMsg);

  const status = isTimeout
    ? 504
    : parsedCode >= 400 && parsedCode < 600
    ? parsedCode
    : 500;

  return {
    status,
    message: isTimeout ? 'AI model response timed out. Please tap Retry.' : cleanMsg,
    isTransient,
  };
};

const getLanguageLabel = (lang?: string) => {
  if (lang === 'ta') return 'Tamil (தமிழ்)';
  if (lang === 'si') return 'Sinhala (සිංහල)';
  return 'English';
};

const normalizeStrategyEnum = (raw?: string): string => {
  const s = (raw || '').trim().toUpperCase();
  if (
    s === 'FUTURES_GRID' ||
    s.includes('FUTURES') ||
    s.includes('PERPETUAL') ||
    s.includes('LEVERAGE')
  ) {
    return 'FUTURES_GRID';
  }
  if (s === 'REAL_SMART_CONFLUENCE' || s.includes('CONFLUENCE')) {
    return 'REAL_SMART_CONFLUENCE';
  }
  if (s === 'DCA' || s.includes('DCA') || s.includes('MARTINGALE')) {
    return 'DCA';
  }
  if (s === 'RSI_MOMENTUM' || s.includes('RSI')) {
    return 'RSI_MOMENTUM';
  }
  if (s === 'MACD_CROSS' || s.includes('MACD')) {
    return 'MACD_CROSS';
  }
  if (s === 'SCALP' || s.includes('SCALP') || s.includes('SCALPING') || s.includes('QUICK')) {
    return 'SCALP';
  }
  if (s === 'AI_ADAPTIVE' || s.includes('ADAPTIVE')) {
    return 'AI_ADAPTIVE';
  }
  return 'GRID';
};

const normalizeSentimentEnum = (
  raw?: string
): 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'CAUTION' => {
  const s = (raw || '').trim().toUpperCase();
  if (s === 'BULLISH' || s === 'BEARISH' || s === 'CAUTION') return s;
  return 'NEUTRAL';
};

const normalizeSuggestedBotPayload = (rawBot: any) => {
  if (!rawBot || !rawBot.shouldSuggest) return { shouldSuggest: false };
  const strategy = normalizeStrategyEnum(rawBot.strategy);
  const isFutures = strategy === 'FUTURES_GRID';
  const rawLev = Number(rawBot.leverage);
  const leverage = isFutures
    ? Math.max(1, Math.min(10, Number.isFinite(rawLev) && rawLev > 0 ? Math.round(rawLev) : 3))
    : undefined;
  const rawSide = String(rawBot.futuresSide || '').trim().toUpperCase();
  const futuresSide =
    isFutures && (rawSide === 'LONG' || rawSide === 'SHORT')
      ? rawSide
      : undefined;
  const tp3 = Number(rawBot.tp3Percent || rawBot.takeProfitPercent) || (isFutures ? 9.0 : 2.5);
  return {
    ...rawBot,
    shouldSuggest: true,
    strategy,
    gridCount: Math.max(2, Math.min(24, Number(rawBot.gridCount) || (isFutures ? 6 : 8))),
    takeProfitPercent: tp3,
    stopLossPercent:
      rawBot.stopLossPercent !== undefined ? Number(rawBot.stopLossPercent) : (isFutures ? 3.6 : 2.0),
    leverage,
    futuresSide,
    marginType: isFutures ? 'ISOLATED' : undefined,
    multiTpEnabled: isFutures ? true : undefined,
    tp1Percent: isFutures ? Number(rawBot.tp1Percent) || Number((tp3 * 0.28).toFixed(1)) : undefined,
    tp2Percent: isFutures ? Number(rawBot.tp2Percent) || Number((tp3 * 0.6).toFixed(1)) : undefined,
    tp3Percent: isFutures ? tp3 : undefined,
    trailingStopEnabled: true,
    trailingStopPercent: Number(rawBot.trailingStopPercent) || (isFutures ? 0.75 : 0.8),
  };
};

const buildDynamicFallbackConfig = (symbol: string = 'BTC/USDT', currentPrice?: number) => {
  const defaultPrices: Record<string, number> = {
    'BTC/USDT': 73785,
    'ETH/USDT': 2064,
    'SOL/USDT': 83.5,
    'BNB/USDT': 683,
    'XRP/USDT': 1.06,
    'ADA/USDT': 0.18,
    'AVAX/USDT': 8.47,
    'LINK/USDT': 10.4,
  };
  const price = currentPrice && currentPrice > 0 ? currentPrice : (defaultPrices[symbol] || 100);
  const decimals = price < 1 ? 4 : price < 50 ? 2 : 0;
  return {
    lowerPrice: Number((price * 0.94).toFixed(decimals)),
    upperPrice: Number((price * 1.06).toFixed(decimals)),
    gridCount: 8,
    takeProfitPercent: 3.5,
    stopLossPercent: 2.0,
  };
};

const buildLocalQuantAssistantPayload = (params: {
  message: string;
  effectiveLang: string;
  tickers: Array<any>;
  bots: Array<any>;
  mode: string;
  activeBalance: number;
  focusPair?: string;
}) => {
  const { message, effectiveLang, tickers, bots, mode, activeBalance, focusPair } = params;
  const zeroTradeBots = bots.filter((b) => Number(b.tradesExecuted || 0) === 0);
  const runningBots = bots.filter((b) => b.status === 'RUNNING');
  const topTicker =
    tickers.find((t) => t.symbol === focusPair) ||
    tickers[0] || { symbol: 'BTC/USDT', price: 73785, change24h: -1.06 };
  const cfg = buildDynamicFallbackConfig(topTicker.symbol, Number(topTicker.price));
  const msgLower = message.toLowerCase();
  const wantsBot =
    /grid|dca|rsi|macd|bot|strategy|setup|deploy|futures|algo|algorithm|leverage|long|short|scalp|squeeze|உத்தி|பாட்|அல்காரிதம்|பியூச்சர்ஸ்|අදහස|බොට්/i.test(msgLower) ||
    zeroTradeBots.length > 0;
  const wantsFutures =
    /futures|algo|algorithm|leverage|long|short|perp|squeeze|funding|liquidation|oi|பியூச்சர்ஸ்|அல்காரிதம்/i.test(msgLower);
  const priceNum = Number(topTicker.price) || 100;
  const decimals = priceNum < 1 ? 4 : priceNum < 50 ? 2 : 0;
  const futLower = Number((priceNum * 0.95).toFixed(decimals));
  const futUpper = Number((priceNum * 1.05).toFixed(decimals));
  const futSide = topTicker.change24h >= 1.5 ? 'LONG' : topTicker.change24h <= -1.5 ? 'SHORT' : undefined;

  const botListText =
    bots.length > 0
      ? bots
          .slice(0, 4)
          .map((b) => `• ${b.name} (${b.pair}, ${b.strategy}, ${b.status}, ${b.tradesExecuted || 0} trades, PnL $${Number(b.totalPnL || 0).toFixed(2)})`)
          .join('\n')
      : '';

  const replyByLang: Record<string, string> = wantsFutures
    ? {
        ta: `Futures Profit Algorithm பரிந்துரை (${topTicker.symbol} · ${mode}):\n• நேரடி விலை: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}%)\n• பரிந்துரை உத்தி: [FPA-091] Isolated 3× Auto-Shield Futures Grid (${futSide || 'AUTO'} திசை)\n• வரம்பு: $${futLower.toLocaleString()}–$${futUpper.toLocaleString()} (6 நிலைகள்)\n• இலக்கு: TP1 +2.5% · TP2 +5.4% · TP3 +9.0% | Stop-Loss -3.6% + Early Breakeven.\n\nகீழே உள்ள Apply பட்டனை அழுத்தி உடனே Deploy செய்யலாம், அல்லது AI Assistant பக்கத்தில் 100 Futures Profit Algorithms அனைத்தையும் பார்க்கலாம்.`,
        si: `Futures Profit Algorithm නිර්දේශය (${topTicker.symbol} · ${mode}):\n• සජීවී මිල: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}%)\n• උපායමාර්ගය: [FPA-091] Isolated 3× Auto-Shield Futures Grid (${futSide || 'AUTO'})\n• පරාසය: $${futLower.toLocaleString()}–$${futUpper.toLocaleString()} (මට්ටම් 6)\n• ඉලක්ක: TP1 +2.5% · TP2 +5.4% · TP3 +9.0% | SL -3.6% + Breakeven.`,
        en: `Futures Profit Algorithm Recommendation (${topTicker.symbol} · ${mode}):\n• Live Price: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}%)\n• Selected Algorithm: [FPA-091] Isolated 3× Auto-Shield Futures Grid (${futSide || 'AUTO'})\n• Grid Range: $${futLower.toLocaleString()}–$${futUpper.toLocaleString()} (6 levels)\n• Targets: TP1 +2.5% · TP2 +5.4% · TP3 +9.0% | SL -3.6% with TP1 Auto-Breakeven.\n\nClick Apply & Deploy below or browse all 100 Futures Profit Algorithms in the AI Assistant workspace.`,
      }
    : {
        ta: `தற்போதைய நேரடி சுருக்கம் (${mode} Mode):\n• இருப்பு: $${activeBalance.toLocaleString()} USDT\n• செயலில் உள்ள பாட்கள்: ${runningBots.length}/${bots.length} (0 வர்த்தக பாட்கள்: ${zeroTradeBots.length})\n• ${topTicker.symbol} விலை: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}%)${botListText ? `\n\nஉங்கள் பாட்கள்:\n${botListText}` : ''}\n\nபரிந்துரை: $${cfg.lowerPrice.toLocaleString()}–$${cfg.upperPrice.toLocaleString()} வரம்பில் ${cfg.gridCount} Grid நிலைகள் (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL) சிறப்பாக இருக்கும்.`,
        si: `සජීවී කළඹ සාරාංශය (${mode} Mode):\n• ශේෂය: $${activeBalance.toLocaleString()} USDT\n• ක්‍රියාත්මක බොට්ස්: ${runningBots.length}/${bots.length} (0 ගනුදෙනු: ${zeroTradeBots.length})\n• ${topTicker.symbol} මිල: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}%)${botListText ? `\n\nඔබේ බොට්ස්:\n${botListText}` : ''}\n\nනිර්දේශය: $${cfg.lowerPrice.toLocaleString()}–$${cfg.upperPrice.toLocaleString()} පරාසයේ Grid මට්ටම් ${cfg.gridCount} (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL) සුදුසුයි.`,
        en: `Live Portfolio & Market Summary (${mode} Mode):\n• Balance: $${activeBalance.toLocaleString()} USDT\n• Bots: ${runningBots.length}/${bots.length} running (${zeroTradeBots.length} with 0 trades)\n• ${topTicker.symbol}: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}% 24h)${botListText ? `\n\nActive Fleet:\n${botListText}` : ''}\n\nRecommendation: Deploy ${cfg.gridCount} Grid levels between $${cfg.lowerPrice.toLocaleString()} and $${cfg.upperPrice.toLocaleString()} (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL).`,
      };

  return {
    source: 'LOCAL_QUANT_ENGINE',
    reply: replyByLang[effectiveLang] || replyByLang.en,
    sentiment: (topTicker.change24h >= 0 ? 'BULLISH' : topTicker.change24h <= -2 ? 'BEARISH' : 'NEUTRAL') as 'BULLISH' | 'BEARISH' | 'NEUTRAL',
    followUpPrompts:
      effectiveLang === 'ta'
        ? ['3× Futures Profit Algorithm அமைப்பு கொடு', '0 வர்த்தக பாட்களை ஆய்வு செய்', 'Stop-Loss ஆபத்தை சரிபார்']
        : effectiveLang === 'si'
        ? ['3× Futures Algorithm සැකසුම දෙන්න', '0 ගනුදෙනු බොට්ස් පරීක්ෂා කරන්න', 'Stop-Loss අවදානම පරීක්ෂා කරන්න']
        : ['Build a 3× Futures Profit Algorithm', 'Audit my 0-trade bots', 'Review my portfolio risk'],
    suggestedBot: wantsBot
      ? wantsFutures
        ? {
            shouldSuggest: true,
            name: `FPA-091 · ${topTicker.symbol.split('/')[0]} 3× Auto-Shield`,
            symbol: topTicker.symbol,
            strategy: 'FUTURES_GRID',
            lowerPrice: futLower,
            upperPrice: futUpper,
            gridCount: 6,
            investmentAmount: Math.min(1000, Math.max(200, Math.round(activeBalance * 0.08) || 300)),
            leverage: 3,
            futuresSide: futSide,
            marginType: 'ISOLATED',
            multiTpEnabled: true,
            tp1Percent: 2.5,
            tp2Percent: 5.4,
            tp3Percent: 9.0,
            takeProfitPercent: 9.0,
            stopLossPercent: 3.6,
            trailingStopEnabled: true,
            trailingStopPercent: 0.75,
            rationale: `3× Isolated Futures Grid with TP1/TP2/TP3 scaling & TP1 breakeven shield around $${priceNum.toLocaleString()}.`,
          }
        : {
            shouldSuggest: true,
            name: `AUVYQ ${topTicker.symbol.split('/')[0]} AI Grid`,
            symbol: topTicker.symbol,
            strategy: 'GRID',
            lowerPrice: cfg.lowerPrice,
            upperPrice: cfg.upperPrice,
            gridCount: cfg.gridCount,
            investmentAmount: Math.min(2500, Math.max(500, Math.round(activeBalance * 0.1) || 1000)),
            takeProfitPercent: cfg.takeProfitPercent,
            stopLossPercent: cfg.stopLossPercent,
            rationale: `Balanced ${cfg.gridCount}-level grid around live $${priceNum.toLocaleString()} price.`,
          }
      : { shouldSuggest: false },
  };
};

// Hedged racing helper: tries primary model first; if slow (>hedgeDelayMs) or transient failure,
// launches fast fallback model and resolves with whichever succeeds first.
async function runWithHedgedFailover<T>(params: {
  primary: () => Promise<T>;
  fallback: () => Promise<T>;
  hedgeDelayMs?: number;
}): Promise<{ result: T; source: 'GEMINI_4_HYDROGEN' | 'GEMINI_3_1_FLASH_LITE' }> {
  const hedgeDelayMs = params.hedgeDelayMs ?? 2500;

  return new Promise((resolve, reject) => {
    let settled = false;
    let fallbackStarted = false;
    let pendingErrors: any[] = [];
    let hedgeTimer: NodeJS.Timeout | null = null;

    const finishSuccess = (result: T, source: 'GEMINI_4_HYDROGEN' | 'GEMINI_3_1_FLASH_LITE') => {
      if (settled) return;
      settled = true;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      resolve({ result, source });
    };

    const startFallback = () => {
      if (settled || fallbackStarted) return;
      fallbackStarted = true;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      params
        .fallback()
        .then((res) => finishSuccess(res, 'GEMINI_3_1_FLASH_LITE'))
        .catch((err) => {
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

    params
      .primary()
      .then((res) => finishSuccess(res, 'GEMINI_4_HYDROGEN'))
      .catch((err) => {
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

// 1. AI Strategy Analyzer Endpoint
app.post('/api/ai/analyze-strategy', async (req, res) => {
  try {
    const { symbol = 'BTC/USDT', strategyType = 'GRID', userNotes, currentPrice, language = 'en' } = req.body;
    const targetLanguage = getLanguageLabel(language);
    const ai = getAi();

    if (!ai) {
      const cfg = buildDynamicFallbackConfig(symbol, Number(currentPrice));
      return res.json({
        source: 'LOCAL_QUANT_ENGINE',
        analysis: `Quantitative Engine (${symbol} · ${strategyType}): Price range $${cfg.lowerPrice.toLocaleString()}–$${cfg.upperPrice.toLocaleString()} with ${cfg.gridCount} grid levels, +${cfg.takeProfitPercent}% TP, and -${cfg.stopLossPercent}% SL is balanced for current volatility.`,
        riskRating: 'MEDIUM',
        recommendedConfig: cfg,
      });
    }

    const prompt = `Analyze a crypto algorithmic trading setup for ${symbol} using strategy "${strategyType}".
Current market price: ${currentPrice ? `$${currentPrice}` : 'Latest market rate'}.
Trader notes: "${userNotes || 'Optimize for balanced risk-adjusted returns'}".
Respond in ${targetLanguage}. Keep numbers realistic around the current market price.`;

    const runAnalyze = (model: string, thinkingLevel: ThinkingLevel, timeoutMs: number) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          abortSignal: AbortSignal.timeout(timeoutMs),
          thinkingConfig: { thinkingLevel },
          systemInstruction: `You are AUVYQ AI, an expert quantitative crypto trading strategist. Return concise, practical strategy parameters in ${targetLanguage}.`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              analysis: {
                type: Type.STRING,
                description: `2-3 sentence quantitative analysis in ${targetLanguage}.`,
              },
              riskRating: {
                type: Type.STRING,
                description: 'One of LOW, MEDIUM, HIGH',
              },
              recommendedConfig: {
                type: Type.OBJECT,
                properties: {
                  lowerPrice: { type: Type.NUMBER },
                  upperPrice: { type: Type.NUMBER },
                  gridCount: { type: Type.INTEGER },
                  takeProfitPercent: { type: Type.NUMBER },
                  stopLossPercent: { type: Type.NUMBER },
                },
              },
            },
          },
        },
      });

    const { result: response, source: modelUsed } = await runWithHedgedFailover({
      primary: () => runAnalyze(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW, 14000),
      fallback: () => runAnalyze(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 14000),
      hedgeDelayMs: 1200,
    });

    const responseText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(responseText);
    return res.json({ source: modelUsed, ...parsed });
  } catch (error: any) {
    const clean = extractCleanGeminiError(error);
    console.error('Gemini API error (/api/ai/analyze-strategy):', clean.status, clean.message);
    if (clean.isTransient) {
      const { symbol = 'BTC/USDT', strategyType = 'GRID', currentPrice } = req.body || {};
      const cfg = buildDynamicFallbackConfig(symbol, Number(currentPrice));
      return res.json({
        source: 'LOCAL_QUANT_ENGINE',
        analysis: `Quantitative Engine (${symbol} · ${strategyType}): Price range $${cfg.lowerPrice.toLocaleString()}–$${cfg.upperPrice.toLocaleString()} with ${cfg.gridCount} grid levels, +${cfg.takeProfitPercent}% TP, and -${cfg.stopLossPercent}% SL is balanced for current market volatility.`,
        riskRating: 'MEDIUM',
        recommendedConfig: cfg,
      });
    }
    return res.status(clean.status).json({
      error: clean.message,
      code: clean.status,
    });
  }
});

// 1.1 AUVYQ AI Assistant Multi-Turn Chat Endpoint (Supports Fast SSE Streaming + Hedged Model Racing)
app.post('/api/ai/assistant', async (req, res) => {
  const { message, history = [], language = 'en', context = {}, stream = false } = req.body || {};
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Message is required.' });
  }

  const effectiveLang = /[\u0B80-\u0BFF]/.test(message)
    ? 'ta'
    : /[\u0D80-\u0DFF]/.test(message)
    ? 'si'
    : language;
  const targetLanguage = getLanguageLabel(effectiveLang);
  const tickers: Array<any> = Array.isArray(context.tickers) ? context.tickers : [];
  const bots: Array<any> = Array.isArray(context.bots) ? context.bots : [];
  const mode: string = context.mode || 'PAPER';
  const activeBalance: number = Number(context.activeBalance ?? 0);
  const focusPair: string | undefined = context.focusPair;
  const zeroTradeBots = bots.filter((b) => Number(b.tradesExecuted || 0) === 0);
  const runningBots = bots.filter((b) => b.status === 'RUNNING');

  const sendSseEvent = (payload: Record<string, any>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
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
      });
      if (stream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        sendSseEvent({ type: 'meta', source: localPayload.source });
        sendSseEvent({ type: 'chunk', text: localPayload.reply });
        sendSseEvent({ type: 'done', ...localPayload });
        return res.end();
      }
      return res.json(localPayload);
    }

    const tickerSummary = tickers
      .slice(0, 6)
      .map((t) => `${t.symbol}: $${t.price} (${t.change24h >= 0 ? '+' : ''}${t.change24h}%)`)
      .join(' | ');

    const botsSummary =
      bots.length === 0
        ? 'None'
        : bots
            .slice(0, 8)
            .map(
              (b) =>
                `"${b.name}"[${b.pair},${b.strategy},${b.status},PnL:$${Number(b.totalPnL || 0).toFixed(1)},trades:${b.tradesExecuted || 0}]`
            )
            .join('; ');

    // Normalize up to last 6 alternating user/model turns (never starting with model or ending with user)
    const normalizedHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    if (Array.isArray(history)) {
      for (const item of history.slice(-6)) {
        if (!item || typeof item.content !== 'string' || !item.content.trim()) continue;
        const mappedRole = item.role === 'user' ? 'user' : 'model';
        if (normalizedHistory.length === 0 && mappedRole === 'model') continue;
        const last = normalizedHistory[normalizedHistory.length - 1];
        if (last && last.role === mappedRole) {
          last.parts[0].text = `${last.parts[0].text}\n${item.content.trim()}`;
        } else {
          normalizedHistory.push({
            role: mappedRole,
            parts: [{ text: item.content.trim() }],
          });
        }
      }
      if (normalizedHistory[normalizedHistory.length - 1]?.role === 'user') {
        normalizedHistory.pop();
      }
    }

    const defaultPrompts =
      effectiveLang === 'ta'
        ? ['0 வர்த்தக பாட்களை ஆய்வு செய்', 'சிறந்த Grid உத்தி கொடு', 'Stop-Loss ஆபத்தை சரிபார்']
        : effectiveLang === 'si'
        ? ['0 ගනුදෙනු බොට්ස් පරීක්ෂා කරන්න', 'හොඳම Grid උපායමාර්ගය දෙන්න', 'Stop-Loss අවදානම පරීක්ෂා කරන්න']
        : ['Audit my 0-trade bots', 'Suggest best Grid setup', 'Check Stop-Loss risk'];

    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');

      const streamSystemInstruction = `You are the "AUVYQ AI Support Bot", an expert crypto trading & 100 Futures Profit Algorithms architect inside AUVYQ.
LIVE CONTEXT:
- Mode: ${mode} | Balance: $${activeBalance.toLocaleString()} USDT | Focus: ${focusPair || tickers[0]?.symbol || 'BTC/USDT'}
- Prices: ${tickerSummary || 'BTC/USDT'}
- Bots (${bots.length} total, ${runningBots.length} running, ${zeroTradeBots.length} with 0 trades): ${botsSummary}
- Daily losses: ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3}, Breaker: ${Boolean(context.circuitBreakerTripped)}, Panic: ${Boolean(context.panicSwitchActive)}

RULES:
1. Reply directly in ${targetLanguage} with concise plain text and bullet points (no markdown ** or #). Ground advice in the user's real bots/prices, and support questions across all 100 Futures Profit Algorithms (Trend, Scalping, Breakout, Mean Reversion, SMC Orderflow, Funding Carry, Volatility Adaptive, OI/Liquidation, Multi-TF, Risk-Hedged Grids), Spot strategies, and platform support.
2. When recommending a Futures bot or algorithm, default to ISOLATED margin, 3x leverage (unless user asks 1x–10x), and >= 2:1 R:R with Multi-TP (TP1/TP2/TP3) + Trailing SL.
3. At the very end ONLY (after your complete human answer), append a single line in this exact format:
[[AUVYQ_META]]{"sentiment":"BULLISH|BEARISH|NEUTRAL|CAUTION","followUpPrompts":["q1","q2","q3"],"suggestedBot":{"shouldSuggest":false}}[[/AUVYQ_META]]
Set suggestedBot.shouldSuggest to true with {shouldSuggest:true,name,symbol,strategy,lowerPrice,upperPrice,gridCount,investmentAmount,takeProfitPercent,stopLossPercent,leverage,futuresSide,tp1Percent,tp2Percent,tp3Percent,trailingStopPercent,rationale} ONLY if recommending a specific bot setup.
Valid strategy enum values ONLY: GRID | DCA | RSI_MOMENTUM | MACD_CROSS | AI_ADAPTIVE | REAL_SMART_CONFLUENCE | FUTURES_GRID | SCALP.`;

      const startModelStream = async (model: string, thinkingLevel: ThinkingLevel, timeoutMs: number) => {
        const chat = ai.chats.create({
          model,
          history: normalizedHistory,
          config: {
            abortSignal: AbortSignal.timeout(timeoutMs),
            thinkingConfig: { thinkingLevel },
            systemInstruction: streamSystemInstruction,
          },
        });
        const streamIter = await chat.sendMessageStream({ message });
        const iterator = streamIter[Symbol.asyncIterator]();
        const firstChunk = await iterator.next();
        return { iterator, firstChunk };
      };

      try {
        const { result: streamPack, source: modelUsed } = await runWithHedgedFailover({
          primary: () => startModelStream(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW, 14000),
          fallback: () => startModelStream(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 14000),
          hedgeDelayMs: 1200,
        });

        sendSseEvent({ type: 'meta', source: modelUsed });

        const META_OPEN = '[[AUVYQ_META]]';
        let fullRaw = '';
        let emittedLen = 0;

        const processDelta = (chunkText: string) => {
          if (!chunkText) return;
          fullRaw += chunkText;
          const metaIdx = fullRaw.indexOf(META_OPEN);
          const safeEnd =
            metaIdx >= 0
              ? metaIdx
              : Math.max(0, fullRaw.length - (META_OPEN.length - 1));
          if (safeEnd > emittedLen) {
            const visibleSlice = fullRaw.slice(emittedLen, safeEnd);
            emittedLen = safeEnd;
            if (visibleSlice) {
              sendSseEvent({ type: 'chunk', text: visibleSlice });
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

        // Flush any remaining visible text before metadata tag
        const metaStart = fullRaw.indexOf(META_OPEN);
        const metaEnd = fullRaw.indexOf('[[/AUVYQ_META]]');
        const visibleFinalEnd = metaStart >= 0 ? metaStart : fullRaw.length;
        if (visibleFinalEnd > emittedLen) {
          const tail = fullRaw.slice(emittedLen, visibleFinalEnd);
          if (tail) sendSseEvent({ type: 'chunk', text: tail });
        }

        const cleanReply = fullRaw.slice(0, visibleFinalEnd).trim() || 'Analysis completed.';
        let parsedMeta: any = {};
        if (metaStart >= 0) {
          const jsonCandidate = fullRaw
            .slice(metaStart + META_OPEN.length, metaEnd > metaStart ? metaEnd : undefined)
            .trim();
          try {
            parsedMeta = JSON.parse(jsonCandidate);
          } catch {
            parsedMeta = {};
          }
        }

        sendSseEvent({
          type: 'done',
          source: modelUsed,
          reply: cleanReply,
          sentiment: normalizeSentimentEnum(parsedMeta.sentiment),
          followUpPrompts:
            Array.isArray(parsedMeta.followUpPrompts) && parsedMeta.followUpPrompts.length > 0
              ? parsedMeta.followUpPrompts.slice(0, 3)
              : defaultPrompts,
          suggestedBot: normalizeSuggestedBotPayload(parsedMeta.suggestedBot),
        });
        return res.end();
      } catch (streamErr: any) {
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
          });
          sendSseEvent({ type: 'meta', source: localPayload.source });
          sendSseEvent({ type: 'chunk', text: localPayload.reply });
          sendSseEvent({ type: 'done', ...localPayload });
          return res.end();
        }
        sendSseEvent({ type: 'error', error: clean.message, code: clean.status });
        return res.end();
      }
    }

    // Standard JSON path (non-streaming callers) with fast 2.5s hedged failover
    const systemInstruction = `You are the "AUVYQ AI Support Bot", a senior quantitative crypto trading & 100 Futures Profit Algorithms co-pilot built inside AUVYQ.
LIVE CONTEXT:
- Mode: ${mode} | Balance: $${activeBalance.toLocaleString()} USDT
- Tickers: ${tickerSummary || 'BTC/USDT'}
- Bots (${bots.length} total, ${runningBots.length} running, ${zeroTradeBots.length} with 0 trades): ${botsSummary}
- Daily losses: ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3}, Breaker: ${Boolean(context.circuitBreakerTripped)}, Panic: ${Boolean(context.panicSwitchActive)}

INSTRUCTIONS:
1. Reply clearly and concisely in ${targetLanguage} with plain-text bullets (no markdown ** or #).
2. Ground your advice in the user's ACTUAL bots, zero-trade bots, balances, mode (${mode}), and live prices. For Futures requests, favor ISOLATED margin, default 3x leverage (1x–10x), and >= 2:1 R:R.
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
            rationale: { type: Type.STRING },
          },
        },
      },
    };

    const runChat = async (model: string, thinkingLevel: ThinkingLevel, timeoutMs: number) => {
      const chat = ai.chats.create({
        model,
        history: normalizedHistory,
        config: {
          abortSignal: AbortSignal.timeout(timeoutMs),
          thinkingConfig: { thinkingLevel },
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: assistantSchema,
        },
      });
      return chat.sendMessage({ message });
    };

    try {
      const { result: response, source: modelUsed } = await runWithHedgedFailover({
        primary: () => runChat(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW, 14000),
        fallback: () => runChat(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 14000),
        hedgeDelayMs: 1200,
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);

      return res.json({
        source: modelUsed,
        reply: parsed.reply || 'Analysis completed.',
        sentiment: normalizeSentimentEnum(parsed.sentiment),
        followUpPrompts:
          Array.isArray(parsed.followUpPrompts) && parsed.followUpPrompts.length > 0
            ? parsed.followUpPrompts.slice(0, 3)
            : defaultPrompts,
        suggestedBot: normalizeSuggestedBotPayload(parsed.suggestedBot),
      });
    } catch (chatErr: any) {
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
          })
        );
      }
      throw chatErr;
    }
  } catch (error: any) {
    const clean = extractCleanGeminiError(error);
    console.error('Gemini API error (/api/ai/assistant):', clean.status, clean.message);
    return res.status(clean.status).json({
      error: clean.message,
      code: clean.status,
    });
  }
});

// 1.5 Real-Time Live Market Tickers from Binance Spot & USD-M Futures Public APIs (NO mock fallback)
let liveFeedCache: { expiresAt: number; spotMap: Map<string, any>; futMap: Map<string, any> } | null = null;

async function getCombinedBinanceTickerMaps(): Promise<{ spotMap: Map<string, any>; futMap: Map<string, any> }> {
  if (liveFeedCache && liveFeedCache.expiresAt > Date.now()) {
    return { spotMap: liveFeedCache.spotMap, futMap: liveFeedCache.futMap };
  }
  const [spotRes, futRes] = await Promise.allSettled([
    fetch('https://api.binance.com/api/v3/ticker/24hr', { signal: AbortSignal.timeout(5000) }),
    fetch('https://fapi.binance.com/fapi/v1/ticker/24hr', { signal: AbortSignal.timeout(5000) }),
  ]);
  const spotMap = new Map<string, any>();
  const futMap = new Map<string, any>();
  if (spotRes.status === 'fulfilled' && spotRes.value.ok) {
    const arr: any[] = await spotRes.value.json().catch(() => []);
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (item?.symbol) spotMap.set(item.symbol, item);
      }
    }
  }
  if (futRes.status === 'fulfilled' && futRes.value.ok) {
    const arr: any[] = await futRes.value.json().catch(() => []);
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

app.get('/api/market/live-tickers', async (req, res) => {
  let symbols = ["BTCUSDT","ETHUSDT","SOLUSDT","BNBUSDT","XRPUSDT","ADAUSDT","AVAXUSDT","LINKUSDT"];
  if (req.query.symbols) {
    try {
      const parsed = typeof req.query.symbols === 'string' ? JSON.parse(req.query.symbols) : req.query.symbols;
      if (Array.isArray(parsed) && parsed.length > 0) {
        symbols = parsed.map((s: string) => s.replace(/[^A-Za-z0-9]/g, '').toUpperCase());
      }
    } catch {
      // keep default list if query parse fails
    }
  }
  const uniqueSymbols = Array.from(new Set(symbols));
  const encoded = encodeURIComponent(JSON.stringify(uniqueSymbols));
  const endpoints = [
    `https://api.binance.com/api/v3/ticker/24hr?symbols=${encoded}`,
    `https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${encoded}`,
  ];

  for (const url of endpoints) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (response.ok) {
        const data: any = await response.json();
        return res.json({ success: true, source: 'BINANCE_LIVE', timestamp: Date.now(), data });
      }
    } catch {
      // try next official Binance endpoint or combined Spot+Futures fallback
    }
  }

  // Fallback when tracked list includes Futures-only perpetual contracts (e.g. 1000PEPEUSDT)
  try {
    const { spotMap, futMap } = await getCombinedBinanceTickerMaps();
    const resolved: any[] = [];
    for (const sym of uniqueSymbols) {
      const match = spotMap.get(sym) || futMap.get(sym);
      if (match) resolved.push(match);
    }
    if (resolved.length > 0) {
      return res.json({ success: true, source: 'BINANCE_LIVE', timestamp: Date.now(), data: resolved });
    }
  } catch {
    // fall through
  }

  return res.status(503).json({
    success: false,
    error: 'Live Binance market feed temporarily unreachable. Retrying automatically.',
    timestamp: Date.now(),
    data: [],
  });
});

// 1.51 Live Binance USD-M Perpetual Futures Real-Coin Opportunity Scanner
let futuresExchangeInfoCache: { expiresAt: number; activePerps: Map<string, { baseAsset: string; quoteAsset: string; pricePrecision: number; quantityPrecision: number }> } | null = null;

async function getActiveBinanceFuturesPerps() {
  if (futuresExchangeInfoCache && futuresExchangeInfoCache.expiresAt > Date.now()) {
    return futuresExchangeInfoCache.activePerps;
  }
  const res = await fetch('https://fapi.binance.com/fapi/v1/exchangeInfo', { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Binance Futures exchangeInfo status ${res.status}`);
  const json: any = await res.json();
  const activePerps = new Map<string, { baseAsset: string; quoteAsset: string; pricePrecision: number; quantityPrecision: number }>();
  for (const sym of json?.symbols || []) {
    if (
      sym?.contractType === 'PERPETUAL' &&
      sym?.quoteAsset === 'USDT' &&
      sym?.status === 'TRADING' &&
      sym?.symbol
    ) {
      activePerps.set(String(sym.symbol).toUpperCase(), {
        baseAsset: String(sym.baseAsset || sym.symbol.replace(/USDT$/, '')).toUpperCase(),
        quoteAsset: 'USDT',
        pricePrecision: Number(sym.pricePrecision || 4),
        quantityPrecision: Number(sym.quantityPrecision || 3),
      });
    }
  }
  futuresExchangeInfoCache = { expiresAt: Date.now() + 300_000, activePerps };
  return activePerps;
}

app.get('/api/market/futures-scanner', async (req, res) => {
  const limit = Math.max(1, Math.min(24, Number(req.query.limit) || 12));
  const minVolume = Math.max(5_000_000, Number(req.query.minVolume) || 20_000_000);
  const excludedBases = new Set(['USDC', 'FDUSD', 'TUSD', 'BUSD', 'USDE', 'EUR']);

  try {
    const [activePerps, tickerRes, premiumRes] = await Promise.all([
      getActiveBinanceFuturesPerps(),
      fetch('https://fapi.binance.com/fapi/v1/ticker/24hr', { signal: AbortSignal.timeout(6500) }),
      fetch('https://fapi.binance.com/fapi/v1/premiumIndex', { signal: AbortSignal.timeout(5500) }).catch(() => null),
    ]);

    if (!tickerRes.ok) {
      return res.status(502).json({ success: false, error: `Binance Futures ticker error ${tickerRes.status}`, data: [] });
    }

    const rawTickers: any[] = await tickerRes.json();
    const fundingMap = new Map<string, { markPrice: number; fundingRatePct: number }>();
    if (premiumRes && premiumRes.ok) {
      const rawPremium: any[] = await premiumRes.json().catch(() => []);
      if (Array.isArray(rawPremium)) {
        for (const p of rawPremium) {
          if (p?.symbol) {
            fundingMap.set(String(p.symbol).toUpperCase(), {
              markPrice: parseFloat(p.markPrice || '0'),
              fundingRatePct: parseFloat(p.lastFundingRate || '0') * 100,
            });
          }
        }
      }
    }

    const scored: any[] = [];
    for (const item of rawTickers) {
      const sym = String(item?.symbol || '').toUpperCase();
      const perpMeta = activePerps.get(sym);
      if (!perpMeta) continue;
      if (excludedBases.has(perpMeta.baseAsset)) continue;

      const price = parseFloat(item.lastPrice);
      const high24h = parseFloat(item.highPrice);
      const low24h = parseFloat(item.lowPrice);
      const change24h = parseFloat(item.priceChangePercent);
      const volume24h = parseFloat(item.quoteVolume);

      if (
        !Number.isFinite(price) || price <= 0 ||
        !Number.isFinite(high24h) || !Number.isFinite(low24h) || high24h <= low24h || low24h <= 0 ||
        !Number.isFinite(volume24h) || volume24h < minVolume
      ) {
        continue;
      }

      const volatilityPct = ((high24h - low24h) / low24h) * 100;
      const rangePositionPct = ((price - low24h) / (high24h - low24h)) * 100;
      if (volatilityPct < 1.2 || volatilityPct > 18) continue;
      if (change24h < -12 || change24h > 15) continue;

      const fundingInfo = fundingMap.get(sym);
      const markPrice = fundingInfo?.markPrice && fundingInfo.markPrice > 0 ? fundingInfo.markPrice : price;
      const fundingRatePct = fundingInfo?.fundingRatePct ?? 0;
      if (Math.abs(fundingRatePct) > 0.12) continue;

      const isConfirmedUptrend =
        change24h >= 1.2 && change24h <= 12 && rangePositionPct >= 45 && rangePositionPct <= 84;

      const volSweetSpot = Math.max(0, 26 - Math.abs(volatilityPct - 7.5) * 2.0);
      const trendZoneScore =
        isConfirmedUptrend && rangePositionPct >= 50 && rangePositionPct <= 80
          ? 34
          : rangePositionPct >= 42 && rangePositionPct <= 84 && change24h > 0
          ? 27
          : rangePositionPct >= 18 && rangePositionPct <= 55
          ? 18
          : 8;
      const liquidityScore = Math.min(22, Math.log10(Math.max(1, volume24h / 1_000_000)) * 7.8);
      const momentumBonus =
        change24h >= 1.5 && change24h <= 10.0
          ? 18
          : change24h >= 0.5 && change24h < 1.5
          ? 13
          : change24h <= -2.5 && rangePositionPct <= 35
          ? 11
          : 3;
      const fundingBonus = Math.abs(fundingRatePct) <= 0.03 ? 4 : 0;
      const score = Math.max(35, Math.min(99, Math.round(volSweetSpot + trendZoneScore + liquidityScore + momentumBonus + fundingBonus)));

      const isHealthyShortTrend = change24h <= -2.0 && change24h >= -12.0 && rangePositionPct >= 18 && rangePositionPct <= 58;
      const recommendedSide: 'LONG' | 'SHORT' | 'NEUTRAL' =
        isConfirmedUptrend
          ? 'LONG'
          : isHealthyShortTrend
          ? 'SHORT'
          : volatilityPct >= 4.0 && rangePositionPct >= 30 && rangePositionPct <= 70
          ? 'NEUTRAL'
          : 'LONG';
      const recommendedLeverage =
        volatilityPct >= 12 ? 2 : 3;

      const decimals = Math.min(8, Math.max(2, perpMeta.pricePrecision || (price < 0.001 ? 8 : price < 0.1 ? 6 : price < 10 ? 4 : 2)));
      const lowerPrice = Number((price * 0.96).toFixed(decimals));
      const upperPrice = Number((price * 1.04).toFixed(decimals));

      const reason = isConfirmedUptrend
        ? `Perp Uptrend (+${change24h.toFixed(1)}% 24h · $${Math.round(volume24h / 1_000_000)}M Perp Vol · Funding ${fundingRatePct >= 0 ? '+' : ''}${fundingRatePct.toFixed(4)}%)`
        : isHealthyShortTrend
        ? `Perp Downtrend SHORT Bias (${change24h.toFixed(1)}% 24h · $${Math.round(volume24h / 1_000_000)}M Perp Vol · Funding ${fundingRatePct >= 0 ? '+' : ''}${fundingRatePct.toFixed(4)}%)`
        : `Active USD-M Perp (${volatilityPct.toFixed(1)}% swing · $${Math.round(volume24h / 1_000_000)}M Vol · Funding ${fundingRatePct >= 0 ? '+' : ''}${fundingRatePct.toFixed(4)}%)`;

      scored.push({
        symbol: `${perpMeta.baseAsset}/USDT`,
        contractSymbol: sym,
        name: `${perpMeta.baseAsset} Perp`,
        baseAsset: perpMeta.baseAsset,
        quoteAsset: 'USDT',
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
        takeProfitPercent: 10.0,
        stopLossPercent: 4.0,
        tp1Percent: 3.0,
        tp2Percent: 6.0,
        tp3Percent: 10.0,
        reason,
        source: 'BINANCE_FUTURES_SCANNER',
      });
    }

    scored.sort((a, b) => b.score - a.score);
    const uptrendCount = scored.filter((item) => item.isUptrend).length;
    return res.json({
      success: true,
      source: 'BINANCE_FUTURES_SCANNER',
      scannedContracts: activePerps.size,
      uptrendCount,
      timestamp: Date.now(),
      data: scored.slice(0, limit),
    });
  } catch (err: any) {
    return res.status(503).json({
      success: false,
      error: err?.message || 'Binance USD-M Futures scanner temporarily unavailable.',
      data: [],
    });
  }
});

// 1.52 Live Binance Spot Market Opportunity Scanner (Auto Currency Pair Selector)
app.get('/api/market/spot-scanner', async (req, res) => {
  const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 12));
  const minVolume = Math.max(1000000, Number(req.query.minVolume) || 15000000);
  const excludedBases = new Set([
    'USDC', 'FDUSD', 'TUSD', 'USDP', 'DAI', 'BUSD', 'USD1', 'USDE', 'PYUSD',
    'EUR', 'AEUR', 'EURI', 'GBP', 'AUD', 'TRY', 'BRL', 'UST', 'USTC', 'PAXG', 'XAUT', 'WBTC', 'BETH',
  ]);

  const endpoints = [
    'https://api.binance.com/api/v3/ticker/24hr',
    'https://data-api.binance.vision/api/v3/ticker/24hr',
  ];

  for (const url of endpoints) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(7000) });
      if (!response.ok) continue;
      const rawList: any = await response.json();
      if (!Array.isArray(rawList)) continue;

      const scored: any[] = [];
      for (const item of rawList) {
        const rawSym = String(item?.symbol || '');
        if (!rawSym.endsWith('USDT') || rawSym.length <= 4) continue;
        const base = rawSym.slice(0, -4);
        if (
          excludedBases.has(base) ||
          /(UP|DOWN|BULL|BEAR)$/.test(base)
        ) {
          continue;
        }

        const price = parseFloat(item.lastPrice);
        const high24h = parseFloat(item.highPrice);
        const low24h = parseFloat(item.lowPrice);
        const change24h = parseFloat(item.priceChangePercent);
        const volume24h = parseFloat(item.quoteVolume);

        if (
          !Number.isFinite(price) || price <= 0 ||
          !Number.isFinite(high24h) || !Number.isFinite(low24h) || high24h <= low24h || low24h <= 0 ||
          !Number.isFinite(volume24h) || volume24h < minVolume
        ) {
          continue;
        }

        const volatilityPct = ((high24h - low24h) / low24h) * 100;
        const rangePositionPct = ((price - low24h) / (high24h - low24h)) * 100;
        if (volatilityPct < 1.0 || volatilityPct > 22) continue;
        if (change24h < -10 || change24h > 18) continue;

        const isConfirmedUptrend = change24h >= 1.2 && change24h <= 10.5 && rangePositionPct >= 42 && rangePositionPct <= 84;

        // Quantitative Uptrend & Spot opportunity score (avoids chasing overextended +15% tops)
        const volSweetSpot = Math.max(0, 26 - Math.abs(volatilityPct - 6.5) * 2.2);
        const trendZoneScore =
          isConfirmedUptrend && rangePositionPct >= 45 && rangePositionPct <= 78
            ? 34
            : rangePositionPct >= 40 && rangePositionPct <= 84 && change24h > 0
            ? 27
            : rangePositionPct >= 20 && rangePositionPct <= 55
            ? 20
            : 8;
        const liquidityScore = Math.min(22, Math.log10(Math.max(1, volume24h / 1_000_000)) * 8.5);
        const momentumBonus =
          change24h >= 1.5 && change24h <= 9.5
            ? 18
            : change24h >= 0.5 && change24h < 1.5
            ? 13
            : change24h >= -2.5 && change24h < 0.5
            ? 7
            : 1;
        const overextensionPenalty =
          change24h > 11 || rangePositionPct > 86
            ? 14
            : change24h < -6 && rangePositionPct < 20
            ? 10
            : 0;
        const score = Math.max(
          35,
          Math.min(99, Math.round(volSweetSpot + trendZoneScore + liquidityScore + momentumBonus - overextensionPenalty))
        );

        let recommendedStrategy: 'GRID' | 'REAL_SMART_CONFLUENCE' | 'DCA' | 'RSI_MOMENTUM' | 'MACD_CROSS' = 'REAL_SMART_CONFLUENCE';
        let reason = `High liquidity ($${Math.round(volume24h / 1_000_000)}M vol) & ${volatilityPct.toFixed(1)}% active intraday swing`;
        if (isConfirmedUptrend && change24h >= 3.0) {
          recommendedStrategy = 'MACD_CROSS';
          reason = `Strong Uptrend (+${change24h.toFixed(1)}% 24h · ${rangePositionPct.toFixed(0)}% upper band · $${Math.round(volume24h / 1_000_000)}M vol) — Trend Follow`;
        } else if (isConfirmedUptrend) {
          recommendedStrategy = 'REAL_SMART_CONFLUENCE';
          reason = `Confirmed Uptrend (+${change24h.toFixed(1)}% 24h · ${rangePositionPct.toFixed(0)}% of 24h band · $${Math.round(volume24h / 1_000_000)}M vol)`;
        } else if (volatilityPct >= 3.2 && rangePositionPct >= 22 && rangePositionPct <= 70 && Math.abs(change24h) <= 4.5) {
          recommendedStrategy = 'GRID';
          reason = `Ideal ${volatilityPct.toFixed(1)}% oscillating range (${rangePositionPct.toFixed(0)}% of 24h band) for fast Grid fills`;
        } else if (change24h <= -2.5 && rangePositionPct <= 35) {
          recommendedStrategy = 'DCA';
          reason = `Pullback near 24h support (${change24h.toFixed(1)}%, $${Math.round(volume24h / 1_000_000)}M vol) favors DCA accumulation`;
        } else if (rangePositionPct <= 32) {
          recommendedStrategy = 'RSI_MOMENTUM';
          reason = `Oversold lower band (${rangePositionPct.toFixed(0)}% of 24h range) primed for rebound bounce`;
        }

        const decimals = price < 0.001 ? 8 : price < 0.1 ? 6 : price < 10 ? 4 : 2;
        const lowerPrice = Number((price * 0.965).toFixed(decimals));
        const upperPrice = Number((price * 1.035).toFixed(decimals));

        scored.push({
          symbol: `${base}/USDT`,
          name: base,
          baseAsset: base,
          quoteAsset: 'USDT',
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
          source: 'BINANCE_SPOT_SCANNER',
        });
      }

      scored.sort((a, b) => b.score - a.score);
      const uptrendCount = scored.filter((item) => item.isUptrend).length;
      return res.json({
        success: true,
        source: 'BINANCE_SPOT_SCANNER',
        scannedPairs: rawList.length,
        uptrendCount,
        timestamp: Date.now(),
        data: scored.slice(0, limit),
      });
    } catch {
      // try next official Binance endpoint
    }
  }

  return res.status(503).json({
    success: false,
    error: 'Binance Spot scanner temporarily unavailable.',
    data: [],
  });
});

// 1.54 Full Binance Spot & Futures Market Pair Catalog (with 30s cache for instant Create Bot / Backtest search)
const allPairsCache: Record<string, { timestamp: number; pairs: any[]; source: string }> = {};

app.get('/api/market/all-pairs', async (req, res) => {
  const marketType = String(req.query.marketType || 'SPOT').toUpperCase() === 'FUTURES' ? 'FUTURES' : 'SPOT';
  const q = String(req.query.q || '').trim().toUpperCase();
  const limit = Math.max(1, Math.min(1500, Number(req.query.limit) || 600));

  const formatSymbolParts = (rawSym: string): { symbol: string; baseAsset: string; quoteAsset: string } | null => {
    const quotes = ['USDT', 'FDUSD', 'USDC', 'BUSD', 'BTC', 'ETH', 'BNB', 'EUR', 'TRY'];
    for (const quote of quotes) {
      if (rawSym.length > quote.length && rawSym.endsWith(quote)) {
        const base = rawSym.slice(0, -quote.length);
        return { symbol: `${base}/${quote}`, baseAsset: base, quoteAsset: quote };
      }
    }
    return null;
  };

  let cached = allPairsCache[marketType];
  if (!cached || Date.now() - cached.timestamp > 30000) {
    const endpoints =
      marketType === 'FUTURES'
        ? ['https://fapi.binance.com/fapi/v1/ticker/24hr']
        : [
            'https://api.binance.com/api/v3/ticker/24hr',
            'https://data-api.binance.vision/api/v3/ticker/24hr',
          ];

    for (const url of endpoints) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(7000) });
        if (!response.ok) continue;
        const rawList: any = await response.json();
        if (!Array.isArray(rawList)) continue;

        const parsed: any[] = [];
        for (const item of rawList) {
          const rawSym = String(item?.symbol || '');
          const parts = formatSymbolParts(rawSym);
          if (!parts) continue;
          const price = parseFloat(item.lastPrice || '0');
          const volume24h = parseFloat(item.quoteVolume || '0');
          if (!Number.isFinite(price) || price <= 0) continue;
          if (!Number.isFinite(volume24h) || volume24h < 5000) continue;
          const change24h = parseFloat(item.priceChangePercent || '0');
          const high24h = parseFloat(item.highPrice || '0') || price;
          const low24h = parseFloat(item.lowPrice || '0') || price;
          const decimals = price < 0.001 ? 8 : price < 0.1 ? 6 : price < 10 ? 4 : 2;
          const pRounded = Number(price.toFixed(decimals));

          parsed.push({
            symbol: parts.symbol,
            name: marketType === 'FUTURES' ? `${parts.baseAsset} Perp` : parts.baseAsset,
            baseAsset: parts.baseAsset,
            quoteAsset: parts.quoteAsset,
            price: pRounded,
            change24h: Number((Number.isFinite(change24h) ? change24h : 0).toFixed(2)),
            high24h: Number(high24h.toFixed(decimals)),
            low24h: Number(low24h.toFixed(decimals)),
            volume24h,
            sparkline: [pRounded, pRounded, pRounded, pRounded, pRounded],
          });
        }

        // Prioritize USDT pairs first, then highest 24h volume
        parsed.sort((a, b) => {
          const aUsdt = a.quoteAsset === 'USDT' ? 1 : 0;
          const bUsdt = b.quoteAsset === 'USDT' ? 1 : 0;
          if (aUsdt !== bUsdt) return bUsdt - aUsdt;
          return b.volume24h - a.volume24h;
        });

        cached = {
          timestamp: Date.now(),
          pairs: parsed,
          source: marketType === 'FUTURES' ? 'BINANCE_FUTURES_LIVE' : 'BINANCE_SPOT_LIVE',
        };
        allPairsCache[marketType] = cached;
        break;
      } catch {
        // try next endpoint
      }
    }
  }

  if (!cached) {
    return res.status(503).json({
      success: false,
      error: `Binance ${marketType} catalog temporarily unavailable.`,
      totalPairs: 0,
      data: [],
    });
  }

  let list = cached.pairs;
  if (q) {
    const normQ = q.replace(/[^A-Z0-9]/g, '');
    list = list.filter(
      (p) =>
        p.symbol.includes(q) ||
        p.baseAsset.includes(normQ) ||
        p.symbol.replace('/', '').includes(normQ)
    );
  } else {
    // Default unfiltered list: return all active USDT pairs first (plus top non-USDT if < limit)
    const usdtOnly = list.filter((p) => p.quoteAsset === 'USDT');
    if (usdtOnly.length >= 20) list = usdtOnly;
  }

  return res.json({
    success: true,
    source: cached.source,
    marketType,
    totalPairs: list.length,
    data: list.slice(0, limit),
  });
});

// 1.55 Validate and Fetch Single Binance Pair
app.get('/api/market/validate-pair', async (req, res) => {
  try {
    const rawSymbol = (req.query.symbol as string) || '';
    if (!rawSymbol) {
      return res.status(400).json({ success: false, error: 'Symbol parameter required' });
    }
    let cleanSymbol = rawSymbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const quoteSuffixes = ['USDT', 'FDUSD', 'USDC', 'BUSD', 'EUR', 'BTC', 'ETH'];
    const hasQuotePair = quoteSuffixes.some(
      (q) => cleanSymbol.length > q.length && cleanSymbol.endsWith(q)
    );
    if (!hasQuotePair) {
      cleanSymbol = `${cleanSymbol}USDT`;
    }

    const response = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${cleanSymbol}`, {
      signal: AbortSignal.timeout(4000)
    });
    
    if (response.ok) {
      const data: any = await response.json();
      return res.json({
        success: true,
        source: 'BINANCE_LIVE',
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
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 1.6 Real-Time Candlestick Klines from Binance Public API
const BINANCE_VALID_INTERVALS = new Set([
  '1s', '1m', '3m', '5m', '15m', '30m',
  '1h', '2h', '4h', '6h', '8h', '12h',
  '1d', '3d', '1w', '1M',
]);

const BINANCE_INTERVAL_ALIASES: Record<string, string> = {
  '2m': '1m',
  '1y': '1M',
  '1Y': '1M',
  '1D': '1d',
  '3D': '3d',
  '1W': '1w',
  '1H': '1h',
  '2H': '2h',
  '4H': '4h',
  '6H': '6h',
  '8H': '8h',
  '12H': '12h',
};

app.get('/api/market/klines', async (req, res) => {
  try {
    const symbolParam = (req.query.symbol as string) || 'BTCUSDT';
    const intervalParam = ((req.query.interval as string) || '1h').trim();
    const rawLimit = parseInt((req.query.limit as string) || '40', 10);
    const safeLimit = Number.isFinite(rawLimit) ? Math.min(1000, Math.max(1, rawLimit)) : 40;

    // Normalize e.g. "BTC/USDT" -> "BTCUSDT", bare "BTC" -> "BTCUSDT"
    let cleanSymbol = symbolParam.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'BTCUSDT';
    const quoteSuffixes = ['USDT', 'FDUSD', 'USDC', 'BUSD', 'EUR', 'BTC', 'ETH'];
    const hasQuotePair = quoteSuffixes.some(
      (q) => cleanSymbol.length > q.length && cleanSymbol.endsWith(q)
    );
    if (!hasQuotePair) {
      cleanSymbol = `${cleanSymbol}USDT`;
    }

    const mappedInterval = BINANCE_INTERVAL_ALIASES[intervalParam] || intervalParam;
    const cleanInterval = BINANCE_VALID_INTERVALS.has(mappedInterval)
      ? mappedInterval
      : BINANCE_VALID_INTERVALS.has(mappedInterval.toLowerCase())
      ? mappedInterval.toLowerCase()
      : '1h';

    const marketTypeParam = String(req.query.marketType || 'SPOT').toUpperCase();
    const futuresKlineUrl = `https://fapi.binance.com/fapi/v1/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${safeLimit}`;
    const klineEndpoints =
      marketTypeParam === 'FUTURES'
        ? [
            futuresKlineUrl,
            `https://api.binance.com/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${safeLimit}`,
          ]
        : [
            `https://api.binance.com/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${safeLimit}`,
            `https://data-api.binance.vision/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${safeLimit}`,
            futuresKlineUrl,
          ];
    let lastStatus = 502;
    let lastErrBody: any = {};

    for (const url of klineEndpoints) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(4500) });
        if (response.ok) {
          const rawKlines: any[] = await response.json();
          const candles = rawKlines.map((item: any[]) => ({
            timestamp: Number(item[0]),
            open: parseFloat(item[1]),
            high: parseFloat(item[2]),
            low: parseFloat(item[3]),
            close: parseFloat(item[4]),
            volume: parseFloat(item[5])
          }));
          return res.json({ success: true, source: 'BINANCE_LIVE', symbol: cleanSymbol, interval: cleanInterval, candles });
        }
        lastStatus = response.status;
        lastErrBody = await response.json().catch(() => ({}));
      } catch {
        // try next endpoint
      }
    }

    return res.status(lastStatus >= 400 && lastStatus < 500 ? 400 : 502).json({
      success: false,
      error: lastErrBody?.msg || `Binance klines response status: ${lastStatus}`,
      candles: [],
    });
  } catch (err: any) {
    console.warn('Binance klines fetch warning:', err.message);
    res.status(502).json({ success: false, error: err.message, candles: [] });
  }
});

// 1.65 Real-Time Binary & FX/Commodity 1m/5m Candlesticks (Binance + Yahoo Finance FX + Kraken FX)
const binaryKlineCache = new Map<string, { expiresAt: number; payload: any }>();

const BINARY_SYMBOL_PROVIDERS: Record<
  string,
  { binance?: string; yahoo?: string; kraken?: string; decimals: number }
> = {
  EURUSD: { yahoo: 'EURUSD=X', kraken: 'EURUSD', binance: 'EURUSDT', decimals: 5 },
  GBPUSD: { yahoo: 'GBPUSD=X', kraken: 'GBPUSD', decimals: 5 },
  USDJPY: { yahoo: 'JPY=X', kraken: 'USDJPY', decimals: 3 },
  AUDCAD: { yahoo: 'AUDCAD=X', decimals: 5 },
  EURGBP: { yahoo: 'EURGBP=X', kraken: 'EURGBP', decimals: 5 },
  CHFJPY: { yahoo: 'CHFJPY=X', decimals: 3 },
  GBPJPY: { yahoo: 'GBPJPY=X', decimals: 3 },
  XAUUSD: { yahoo: 'GC=F', kraken: 'PAXGUSD', binance: 'PAXGUSDT', decimals: 2 },
  GOLD: { yahoo: 'GC=F', kraken: 'PAXGUSD', binance: 'PAXGUSDT', decimals: 2 },
  BTCUSDT: { binance: 'BTCUSDT', kraken: 'XBTUSD', yahoo: 'BTC-USD', decimals: 2 },
  BTCUSD: { binance: 'BTCUSDT', kraken: 'XBTUSD', yahoo: 'BTC-USD', decimals: 2 },
  ETHUSDT: { binance: 'ETHUSDT', kraken: 'ETHUSD', yahoo: 'ETH-USD', decimals: 2 },
};

function resolveBinaryCanonicalKey(rawSymbol: string): string {
  const upper = (rawSymbol || 'EUR/USD')
    .replace(/\(OTC\)/gi, '')
    .replace(/\bOTC\b/gi, '')
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
  if (upper.startsWith('GOLD')) return 'GOLD';
  return upper || 'EURUSD';
}

async function fetchRealBinaryCandles(
  rawSymbol: string,
  interval: '1m' | '5m' | '15m' = '1m',
  limit: number = 80
): Promise<{
  success: boolean;
  source: 'BINANCE_LIVE' | 'YAHOO_FX_LIVE' | 'KRAKEN_FX_LIVE' | 'UNAVAILABLE';
  symbol: string;
  interval: string;
  livePrice: number;
  candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume: number }>;
}> {
  const key = resolveBinaryCanonicalKey(rawSymbol);
  const cacheKey = `${key}:${interval}:${limit}`;
  const cached = binaryKlineCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const mapping = BINARY_SYMBOL_PROVIDERS[key] || {
    binance: key.endsWith('USDT') ? key : `${key}USDT`,
    decimals: 4,
  };

  const isCryptoPrimary = key === 'BTCUSDT' || key === 'BTCUSD' || key === 'ETHUSDT';

  // Helper: Binance
  const tryBinance = async () => {
    if (!mapping.binance) return null;
    const urls = [
      `https://data-api.binance.vision/api/v3/klines?symbol=${mapping.binance}&interval=${interval}&limit=${limit}`,
      `https://api.binance.com/api/v3/klines?symbol=${mapping.binance}&interval=${interval}&limit=${limit}`,
    ];
    for (const url of urls) {
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
        if (!r.ok) continue;
        const rows: any[] = await r.json();
        if (!Array.isArray(rows) || rows.length === 0) continue;
        const candles = rows.map((row) => ({
          timestamp: Number(row[0]),
          open: parseFloat(row[1]),
          high: parseFloat(row[2]),
          low: parseFloat(row[3]),
          close: parseFloat(row[4]),
          volume: parseFloat(row[5]),
        }));
        const livePrice = candles[candles.length - 1]?.close || 0;
        if (livePrice > 0) {
          return {
            success: true,
            source: 'BINANCE_LIVE' as const,
            symbol: key,
            interval,
            livePrice,
            candles,
          };
        }
      } catch {
        // try next
      }
    }
    return null;
  };

  // Helper: Yahoo Finance FX / Commodities
  const tryYahoo = async () => {
    if (!mapping.yahoo) return null;
    try {
      const range = interval === '1m' ? '1d' : '5d';
      const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(mapping.yahoo)}?interval=${interval}&range=${range}`;
      const r = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AUVYQ/1.0)' },
        signal: AbortSignal.timeout(4500),
      });
      if (!r.ok) return null;
      const json: any = await r.json();
      const result = json?.chart?.result?.[0];
      const timestamps: number[] = result?.timestamp || [];
      const quote = result?.indicators?.quote?.[0];
      if (!timestamps.length || !quote) return null;
      const candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume: number }> = [];
      for (let i = 0; i < timestamps.length; i++) {
        const o = quote.open?.[i];
        const h = quote.high?.[i];
        const l = quote.low?.[i];
        const c = quote.close?.[i];
        const v = quote.volume?.[i] ?? 0;
        if (
          Number.isFinite(o) &&
          Number.isFinite(h) &&
          Number.isFinite(l) &&
          Number.isFinite(c) &&
          o > 0 &&
          c > 0
        ) {
          candles.push({
            timestamp: timestamps[i] * 1000,
            open: Number(o),
            high: Number(h),
            low: Number(l),
            close: Number(c),
            volume: Number.isFinite(v) ? Number(v) : 1,
          });
        }
      }
      if (candles.length === 0) return null;
      const sliced = candles.slice(-limit);
      const metaPx = Number(result?.meta?.regularMarketPrice);
      const livePrice = Number.isFinite(metaPx) && metaPx > 0 ? metaPx : sliced[sliced.length - 1].close;
      // Ensure latest candle reflects real-time regularMarketPrice
      const lastCandle = sliced[sliced.length - 1];
      if (lastCandle && livePrice > 0) {
        lastCandle.close = livePrice;
        lastCandle.high = Math.max(lastCandle.high, livePrice);
        lastCandle.low = Math.min(lastCandle.low, livePrice);
      }
      return {
        success: true,
        source: 'YAHOO_FX_LIVE' as const,
        symbol: key,
        interval,
        livePrice,
        candles: sliced,
      };
    } catch {
      return null;
    }
  };

  // Helper: Kraken FX OHLC
  const tryKraken = async () => {
    if (!mapping.kraken) return null;
    try {
      const kInterval = interval === '5m' ? 5 : interval === '15m' ? 15 : 1;
      const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(mapping.kraken)}&interval=${kInterval}`;
      const r = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!r.ok) return null;
      const json: any = await r.json();
      const resultObj = json?.result;
      if (!resultObj) return null;
      const pairKey = Object.keys(resultObj).find((k) => k !== 'last');
      if (!pairKey || !Array.isArray(resultObj[pairKey])) return null;
      const rows = resultObj[pairKey].slice(-limit);
      const candles = rows
        .map((row: any[]) => ({
          timestamp: Number(row[0]) * 1000,
          open: parseFloat(row[1]),
          high: parseFloat(row[2]),
          low: parseFloat(row[3]),
          close: parseFloat(row[4]),
          volume: parseFloat(row[6] ?? '1'),
        }))
        .filter((c: any) => Number.isFinite(c.open) && Number.isFinite(c.close) && c.close > 0);
      if (candles.length === 0) return null;
      return {
        success: true,
        source: 'KRAKEN_FX_LIVE' as const,
        symbol: key,
        interval,
        livePrice: candles[candles.length - 1].close,
        candles,
      };
    } catch {
      return null;
    }
  };

  const payload = isCryptoPrimary
    ? (await tryBinance()) || (await tryKraken()) || (await tryYahoo())
    : (await tryKraken()) || (await tryBinance()) || (await tryYahoo());

  if (payload) {
    binaryKlineCache.set(cacheKey, { expiresAt: Date.now() + 2500, payload });
    return payload;
  }

  return {
    success: false,
    source: 'UNAVAILABLE',
    symbol: key,
    interval,
    livePrice: 0,
    candles: [],
  };
}

app.get('/api/market/binary-klines', async (req, res) => {
  try {
    const symbolParam = String(req.query.symbol || 'EUR/USD (OTC)');
    const rawInterval = String(req.query.interval || '1m');
    const interval: '1m' | '5m' | '15m' =
      rawInterval === '5m' ? '5m' : rawInterval === '15m' ? '15m' : '1m';
    const rawLimit = parseInt(String(req.query.limit || '80'), 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(180, Math.max(20, rawLimit)) : 80;

    const result = await fetchRealBinaryCandles(symbolParam, interval, limit);
    if (result.success) {
      return res.json(result);
    }
    return res.status(503).json({
      success: false,
      source: 'UNAVAILABLE',
      error: `Real live feed unavailable for ${symbolParam}`,
      candles: [],
      livePrice: 0,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, source: 'UNAVAILABLE', error: err.message, candles: [], livePrice: 0 });
  }
});

app.get('/api/market/binary-prices', async (req, res) => {
  try {
    const rawSymbols = String(req.query.symbols || 'EUR/USD,GBP/USD,USD/JPY,AUD/CAD,XAU/USD,BTC/USDT');
    const list = rawSymbols
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

    const results = await Promise.all(
      list.map(async (sym) => {
        const data = await fetchRealBinaryCandles(sym, '1m', 2);
        return [sym, { price: data.livePrice, source: data.source, timestamp: Date.now() }] as const;
      })
    );

    const prices: Record<string, { price: number; source: string; timestamp: number }> = {};
    for (const [sym, info] of results) {
      if (info.price > 0) {
        prices[sym] = info;
      }
    }
    return res.json({ success: true, prices });
  } catch (err: any) {
    return res.status(500).json({ success: false, prices: {}, error: err.message });
  }
});

function normalizeBinancePair(rawSymbol: string = 'BTCUSDT'): string {
  let clean = rawSymbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'BTCUSDT';
  const quoteSuffixes = ['USDT', 'FDUSD', 'USDC', 'BUSD', 'EUR', 'BTC', 'ETH'];
  const hasQuote = quoteSuffixes.some((q) => clean.length > q.length && clean.endsWith(q));
  if (!hasQuote) clean = `${clean}USDT`;
  return clean;
}

// 1.7 Real-Time Binance L2 Order Book Depth + Mid-Price Spread Calculation
app.get('/api/market/orderbook', async (req, res) => {
  try {
    const cleanSymbol = normalizeBinancePair((req.query.symbol as string) || 'BTCUSDT');
    const limit = Math.min(100, Math.max(5, parseInt((req.query.limit as string) || '20', 10) || 20));
    const marketTypeParam = String(req.query.marketType || 'SPOT').toUpperCase();
    const futuresDepthUrl = `https://fapi.binance.com/fapi/v1/depth?symbol=${cleanSymbol}&limit=${limit}`;
    const endpoints =
      marketTypeParam === 'FUTURES'
        ? [futuresDepthUrl]
        : [
            `https://api.binance.com/api/v3/depth?symbol=${cleanSymbol}&limit=${limit}`,
            `https://data-api.binance.vision/api/v3/depth?symbol=${cleanSymbol}&limit=${limit}`,
          ];

    for (const url of endpoints) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
        if (response.ok) {
          const raw: any = await response.json();
          const bids = (raw.bids || [])
            .map((row: [string, string]) => {
              const price = parseFloat(row[0]);
              const quantity = parseFloat(row[1]);
              return { price, quantity, totalUsdt: price * quantity };
            })
            .filter((lvl: any) => Number.isFinite(lvl.price) && lvl.price > 0 && Number.isFinite(lvl.quantity) && lvl.quantity > 0)
            .sort((a: any, b: any) => b.price - a.price);
          const asks = (raw.asks || [])
            .map((row: [string, string]) => {
              const price = parseFloat(row[0]);
              const quantity = parseFloat(row[1]);
              return { price, quantity, totalUsdt: price * quantity };
            })
            .filter((lvl: any) => Number.isFinite(lvl.price) && lvl.price > 0 && Number.isFinite(lvl.quantity) && lvl.quantity > 0)
            .sort((a: any, b: any) => a.price - b.price);

          if (bids.length === 0 || asks.length === 0) continue;

          const bestBid = bids[0].price;
          const bestAsk = asks[0].price;
          if (!(bestAsk > bestBid)) continue;

          const spread = bestAsk - bestBid;
          const midPrice = (bestAsk + bestBid) / 2;
          const spreadPct = midPrice > 0 ? (spread / midPrice) * 100 : 0;
          const bidLiquidityUsdt = bids.reduce((acc: number, b: any) => acc + b.totalUsdt, 0);
          const askLiquidityUsdt = asks.reduce((acc: number, a: any) => acc + a.totalUsdt, 0);
          const totalLiq = bidLiquidityUsdt + askLiquidityUsdt;
          const imbalancePct = totalLiq > 0 ? ((bidLiquidityUsdt - askLiquidityUsdt) / totalLiq) * 100 : 0;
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
              lastUpdateId: typeof raw.lastUpdateId === 'number' ? raw.lastUpdateId : undefined,
              source: 'BINANCE_LIVE',
              timestamp: Date.now(),
            },
          });
        }
      } catch {
        // try next endpoint
      }
    }

    return res.status(503).json({ success: false, source: 'UNAVAILABLE', error: 'Live Binance Spot orderbook unavailable' });
  } catch (err: any) {
    return res.status(500).json({ success: false, source: 'UNAVAILABLE', error: err.message });
  }
});

// 1.71 Real-Time Binance Spot Best Bid/Ask (GET /api/v3/ticker/bookTicker)
app.get('/api/market/book-ticker', async (req, res) => {
  try {
    const cleanSymbol = normalizeBinancePair((req.query.symbol as string) || 'BTCUSDT');
    const endpoints = [
      `https://api.binance.com/api/v3/ticker/bookTicker?symbol=${cleanSymbol}`,
      `https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${cleanSymbol}`,
    ];

    for (const url of endpoints) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
        if (!response.ok) continue;
        const raw: any = await response.json();
        const bidPrice = parseFloat(raw.bidPrice);
        const bidQty = parseFloat(raw.bidQty);
        const askPrice = parseFloat(raw.askPrice);
        const askQty = parseFloat(raw.askQty);

        if (
          !Number.isFinite(bidPrice) || bidPrice <= 0 ||
          !Number.isFinite(askPrice) || askPrice <= 0 ||
          !Number.isFinite(bidQty) || bidQty <= 0 ||
          !Number.isFinite(askQty) || askQty <= 0 ||
          askPrice <= bidPrice
        ) {
          continue;
        }

        const spread = askPrice - bidPrice;
        const midPrice = (askPrice + bidPrice) / 2;
        const spreadPct = midPrice > 0 ? (spread / midPrice) * 100 : 0;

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
            source: 'BINANCE_LIVE',
          },
        });
      } catch {
        // try next endpoint
      }
    }

    return res.status(503).json({ success: false, source: 'UNAVAILABLE', error: 'Binance Spot bookTicker unavailable' });
  } catch (err: any) {
    return res.status(500).json({ success: false, source: 'UNAVAILABLE', error: err.message });
  }
});

// 1.72 Dynamically obtain active Binance Spot trading pairs via GET /api/v3/exchangeInfo
let spotExchangeInfoCache: { expiresAt: number; pairs: any[] } | null = null;

app.get('/api/market/spot-pairs', async (req, res) => {
  try {
    const quoteFilter = String(req.query.quote || 'USDT').toUpperCase();
    const limit = Math.max(1, Math.min(2000, Number(req.query.limit) || 500));

    if (!spotExchangeInfoCache || spotExchangeInfoCache.expiresAt <= Date.now()) {
      const endpoints = [
        'https://api.binance.com/api/v3/exchangeInfo?permissions=SPOT',
        'https://data-api.binance.vision/api/v3/exchangeInfo?permissions=SPOT',
      ];
      for (const url of endpoints) {
        try {
          const response = await fetch(url, { signal: AbortSignal.timeout(7000) });
          if (!response.ok) continue;
          const raw: any = await response.json();
          if (!Array.isArray(raw?.symbols)) continue;

          const pairs: any[] = [];
          for (const s of raw.symbols) {
            if (s?.status !== 'TRADING' || s?.isSpotTradingAllowed === false) continue;
            const lotFilter = (s.filters || []).find((f: any) => f.filterType === 'LOT_SIZE');
            const priceFilter = (s.filters || []).find((f: any) => f.filterType === 'PRICE_FILTER');
            const notionalFilter = (s.filters || []).find((f: any) => f.filterType === 'NOTIONAL' || f.filterType === 'MIN_NOTIONAL');
            pairs.push({
              exchangeSymbol: String(s.symbol).toUpperCase(),
              symbol: `${String(s.baseAsset).toUpperCase()}/${String(s.quoteAsset).toUpperCase()}`,
              baseAsset: String(s.baseAsset).toUpperCase(),
              quoteAsset: String(s.quoteAsset).toUpperCase(),
              stepSize: lotFilter ? parseFloat(lotFilter.stepSize) : undefined,
              minQty: lotFilter ? parseFloat(lotFilter.minQty) : undefined,
              tickSize: priceFilter ? parseFloat(priceFilter.tickSize) : undefined,
              minNotional: notionalFilter ? parseFloat(notionalFilter.minNotional || '5') : 5,
            });
          }

          if (pairs.length > 0) {
            spotExchangeInfoCache = { expiresAt: Date.now() + 300_000, pairs };
            break;
          }
        } catch {
          // try next endpoint
        }
      }
    }

    if (!spotExchangeInfoCache) {
      return res.status(503).json({
        success: false,
        source: 'UNAVAILABLE',
        error: 'Binance Spot exchangeInfo unavailable',
        data: [],
      });
    }

    const filtered = quoteFilter === 'ALL'
      ? spotExchangeInfoCache.pairs
      : spotExchangeInfoCache.pairs.filter((p) => p.quoteAsset === quoteFilter);

    return res.json({
      success: true,
      source: 'BINANCE_LIVE',
      timestamp: Date.now(),
      totalPairs: filtered.length,
      data: filtered.slice(0, limit),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, source: 'UNAVAILABLE', error: err.message, data: [] });
  }
});

// 1.8 Real Institutional Trader Sentiment (Binance Futures Top Traders + Global Retail + Funding + OI + Fear & Greed)
const institutionalCache = new Map<string, { expiresAt: number; data: any }>();

app.get('/api/market/institutional', async (req, res) => {
  try {
    const cleanSymbol = normalizeBinancePair((req.query.symbol as string) || 'BTCUSDT');
    const period = ((req.query.period as string) || '1h').trim();
    const cacheKey = `${cleanSymbol}_${period}`;
    const cached = institutionalCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json({ success: true, data: cached.data });
    }

    const fetchInstitutionalForSymbol = async (sym: string) => {
      const [topPosRes, topAccRes, globalAccRes, takerRes, premiumRes, oiRes, fngRes] = await Promise.allSettled([
        fetch(`https://fapi.binance.com/futures/data/topLongShortPositionRatio?symbol=${sym}&period=${period}&limit=2`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://fapi.binance.com/futures/data/topLongShortAccountRatio?symbol=${sym}&period=${period}&limit=2`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${sym}&period=${period}&limit=2`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://fapi.binance.com/futures/data/takerlongshortRatio?symbol=${sym}&period=${period}&limit=2`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://fapi.binance.com/fapi/v1/premiumIndex?symbol=${sym}`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${sym}`, { signal: AbortSignal.timeout(4500) }),
        fetch(`https://api.alternative.me/fng/?limit=1`, { signal: AbortSignal.timeout(4500) }),
      ]);

      const readJson = async (settled: PromiseSettledResult<Response>) => {
        if (settled.status !== 'fulfilled' || !settled.value.ok) return null;
        return settled.value.json().catch(() => null);
      };

      const [topPosJson, topAccJson, globalAccJson, takerJson, premiumJson, oiJson, fngJson] = await Promise.all([
        readJson(topPosRes),
        readJson(topAccRes),
        readJson(globalAccRes),
        readJson(takerRes),
        readJson(premiumRes),
        readJson(oiRes),
        readJson(fngRes),
      ]);

      const latestTopPos = Array.isArray(topPosJson) && topPosJson.length > 0 ? topPosJson[topPosJson.length - 1] : null;
      const latestTopAcc = Array.isArray(topAccJson) && topAccJson.length > 0 ? topAccJson[topAccJson.length - 1] : null;
      const latestGlobal = Array.isArray(globalAccJson) && globalAccJson.length > 0 ? globalAccJson[globalAccJson.length - 1] : null;
      const latestTaker = Array.isArray(takerJson) && takerJson.length > 0 ? takerJson[takerJson.length - 1] : null;
      const latestFng = Array.isArray(fngJson?.data) && fngJson.data.length > 0 ? fngJson.data[0] : null;

      return { latestTopPos, latestTopAcc, latestGlobal, latestTaker, premiumJson, oiJson, latestFng };
    };

    let macroReferenceSymbol: string | undefined;
    let raw = await fetchInstitutionalForSymbol(cleanSymbol);
    if (!raw.latestTopPos && cleanSymbol !== 'BTCUSDT') {
      raw = await fetchInstitutionalForSymbol('BTCUSDT');
      macroReferenceSymbol = 'BTCUSDT';
    }

    if (!raw.latestTopPos && !raw.latestFng) {
      return res.status(502).json({ success: false, error: 'Institutional sentiment feeds unavailable' });
    }

    const topTraderPositionRatio = parseFloat(raw.latestTopPos?.longShortRatio || '1');
    const topTraderPositionLongPct = parseFloat(raw.latestTopPos?.longAccount || '0.5') * 100;
    const topTraderPositionShortPct = parseFloat(raw.latestTopPos?.shortAccount || '0.5') * 100;
    const topTraderAccountRatio = parseFloat(raw.latestTopAcc?.longShortRatio || String(topTraderPositionRatio));
    const globalRetailRatio = parseFloat(raw.latestGlobal?.longShortRatio || '1');
    const globalRetailLongPct = parseFloat(raw.latestGlobal?.longAccount || '0.5') * 100;
    const globalRetailShortPct = parseFloat(raw.latestGlobal?.shortAccount || '0.5') * 100;
    const takerBuySellRatio = parseFloat(raw.latestTaker?.buySellRatio || '1');
    const fundingRatePct = parseFloat(raw.premiumJson?.lastFundingRate || '0') * 100;
    const openInterestContracts = parseFloat(raw.oiJson?.openInterest || '0');
    const fearGreedValue = parseInt(raw.latestFng?.value || '50', 10);
    const fearGreedClassification = raw.latestFng?.value_classification || 'Neutral';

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
      source: 'BINANCE_FUTURES_LIVE' as const,
      updatedAt: Date.now(),
    };

    institutionalCache.set(cacheKey, { expiresAt: Date.now() + 25000, data: payload });
    return res.json({ success: true, data: payload });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 1.9 Real Fundamental Metrics from CoinGecko Public API
const COINGECKO_ID_MAP: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  BNB: 'binancecoin',
  XRP: 'ripple',
  ADA: 'cardano',
  AVAX: 'avalanche-2',
  LINK: 'chainlink',
  DOGE: 'dogecoin',
  PEPE: 'pepe',
  SHIB: 'shiba-inu',
  SUI: 'sui',
  NEAR: 'near',
  MATIC: 'matic-network',
  POL: 'polygon-ecosystem-token',
  DOT: 'polkadot',
  APT: 'aptos',
  INJ: 'injective-protocol',
  RENDER: 'render-token',
  FET: 'fetch-ai',
  TIA: 'celestia',
  TRX: 'tron',
  LTC: 'litecoin',
  ATOM: 'cosmos',
  ARB: 'arbitrum',
  OP: 'optimism',
  KAS: 'kaspa',
};
const fundamentalsCache = new Map<string, { expiresAt: number; data: any }>();

app.get('/api/market/fundamentals', async (req, res) => {
  try {
    const cleanSymbol = normalizeBinancePair((req.query.symbol as string) || 'BTCUSDT');
    const baseAsset = cleanSymbol.replace(/(USDT|FDUSD|USDC|BUSD|EUR|BTC|ETH)$/, '') || 'BTC';
    const cached = fundamentalsCache.get(baseAsset);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json({ success: true, data: cached.data });
    }

    let cgId = COINGECKO_ID_MAP[baseAsset];
    if (!cgId) {
      const searchRes = await fetch(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(baseAsset)}`, {
        signal: AbortSignal.timeout(4500),
      });
      if (searchRes.ok) {
        const searchJson: any = await searchRes.json();
        const match = (searchJson.coins || []).find((c: any) => String(c.symbol || '').toUpperCase() === baseAsset) || searchJson.coins?.[0];
        if (match?.id) cgId = match.id;
      }
    }

    if (!cgId) {
      return res.status(404).json({ success: false, error: `Fundamental data ID not found for ${baseAsset}` });
    }

    const cgRes = await fetch(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${encodeURIComponent(cgId)}&sparkline=false&price_change_percentage=7d,30d`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!cgRes.ok) {
      return res.status(502).json({ success: false, error: `CoinGecko API status ${cgRes.status}` });
    }

    const list: any[] = await cgRes.json();
    const coin = list?.[0];
    if (!coin) {
      return res.status(404).json({ success: false, error: 'Asset fundamentals unavailable' });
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
      volumeToMcapRatioPct: marketCapUsd > 0 ? (volume24hUsd / marketCapUsd) * 100 : 0,
      marketCapRank: coin.market_cap_rank || null,
      athUsd: Number(coin.ath || 0),
      athChangePct: Number(coin.ath_change_percentage || 0),
      priceChange7dPct: Number(coin.price_change_percentage_7d_in_currency || 0),
      priceChange30dPct: Number(coin.price_change_percentage_30d_in_currency || 0),
      source: 'COINGECKO_LIVE' as const,
      updatedAt: Date.now(),
    };

    fundamentalsCache.set(baseAsset, { expiresAt: Date.now() + 120000, data: payload });
    return res.json({ success: true, data: payload });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 1.9.5 Live Crypto Wire & News RSS Aggregator (CoinDesk, Cointelegraph, Decrypt, CryptoSlate)
let cryptoNewsCache: {
  fetchedAt: number;
  expiresAt: number;
  feedsActive: string[];
  items: ReturnType<typeof mergeAndDeduplicateNews>;
} | null = null;

const newsTranslationCache = new Map<string, { title: string; summary: string }>();

function cacheNewsTranslation(id: string, lang: 'ta' | 'si', title: string, summary: string) {
  if (newsTranslationCache.size > 800) {
    const firstKey = newsTranslationCache.keys().next().value;
    if (firstKey) newsTranslationCache.delete(firstKey);
  }
  newsTranslationCache.set(`${id}:${lang}`, { title, summary });
}

async function translateTextMyMemory(text: string, lang: 'ta' | 'si'): Promise<string | null> {
  if (!text.trim()) return null;
  const trimmed = text.slice(0, 480);
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=en|${lang}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const json: any = await res.json();
    const translated = json?.responseData?.translatedText;
    if (typeof translated === 'string' && translated.trim() && !/MYMEMORY WARNING/i.test(translated)) {
      return translated.trim();
    }
  } catch {
    // ignore
  }
  return null;
}

async function translateTextGtxSingle(text: string, lang: 'ta' | 'si'): Promise<string | null> {
  if (!text.trim()) return null;
  const trimmed = text.slice(0, 900);
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${lang}&dt=t&q=${encodeURIComponent(trimmed)}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const data: any = await res.json();
    if (Array.isArray(data?.[0])) {
      const joined = data[0]
        .map((part: any) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
        .join('')
        .trim();
      if (joined) return joined;
    }
  } catch {
    // ignore
  }
  return null;
}

async function translateNewsBatchWithGtx(
  items: Array<{ id: string; title: string; summary: string }>,
  lang: 'ta' | 'si'
): Promise<Map<string, { title: string; summary: string }>> {
  const translatedMap = new Map<string, { title: string; summary: string }>();
  if (items.length === 0) return translatedMap;

  // Build compact chunks <= 1250 chars / max 5 items so GET URL stays well under limits
  const chunks: Array<Array<{ id: string; title: string; summary: string }>> = [];
  let currentChunk: Array<{ id: string; title: string; summary: string }> = [];
  let currentLen = 0;

  for (const item of items) {
    const cleanTitle = item.title.replace(/\s+/g, ' ').trim().slice(0, 220);
    const cleanSummary = item.summary.replace(/\s+/g, ' ').trim().slice(0, 280);
    const estLen = cleanTitle.length + cleanSummary.length + 24;
    if (currentChunk.length >= 5 || (currentChunk.length > 0 && currentLen + estLen > 1250)) {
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
      const payload = chunk
        .map((it, idx) => `[[${idx}T]] ${it.title}\n[[${idx}S]] ${it.summary}`)
        .join('\n');
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${lang}&dt=t&q=${encodeURIComponent(payload)}`;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(5500) });
        if (!res.ok) return;
        const data: any = await res.json();
        if (!Array.isArray(data?.[0])) return;
        const joined = data[0]
          .map((part: any) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
          .join('');

        for (let idx = 0; idx < chunk.length; idx++) {
          const item = chunk[idx];
          const tRegex = new RegExp(`\\[\\[${idx}\\s*T\\]\\]\\s*([\\s\\S]*?)(?=\\[\\[${idx}\\s*S\\]\\]|\\[\\[${idx + 1}\\s*T\\]\\]|$)`, 'i');
          const sRegex = new RegExp(`\\[\\[${idx}\\s*S\\]\\]\\s*([\\s\\S]*?)(?=\\[\\[${idx + 1}\\s*T\\]\\]|$)`, 'i');
          const tMatch = joined.match(tRegex);
          const sMatch = joined.match(sRegex);
          const trTitle = tMatch?.[1]?.replace(/\s+/g, ' ').trim();
          const trSummary = sMatch?.[1]?.replace(/\s+/g, ' ').trim();
          if (trTitle) {
            translatedMap.set(item.id, {
              title: trTitle,
              summary: trSummary || trTitle,
            });
          }
        }
      } catch {
        // ignore chunk error; fallback handles missing items
      }
    })
  );

  return translatedMap;
}

async function translateNewsBatchWithGemini(
  items: Array<{ id: string; title: string; summary: string }>,
  lang: 'ta' | 'si'
): Promise<Map<string, { title: string; summary: string }>> {
  const ai = getAi();
  const translatedMap = new Map<string, { title: string; summary: string }>();
  if (!ai || items.length === 0) return translatedMap;

  const targetLanguage = lang === 'ta' ? 'Tamil (தமிழ்)' : 'Sinhala (සිංහල)';
  const promptPayload = items.map((item) => ({
    id: item.id,
    title: item.title,
    summary: item.summary,
  }));

  const runTranslate = (model: string, thinkingLevel: ThinkingLevel, timeoutMs: number) =>
    ai.models.generateContent({
      model,
      contents: `Translate each JSON item's "title" and "summary" faithfully into natural financial ${targetLanguage}.
RULES:
1. Keep each "title" as a short single-line headline matching the original meaning ONLY.
2. NEVER invent or add extra sentences, prices, dates, or commentary not present in the source text.
3. Keep standard crypto symbols (BTC, ETH, SOL, XRP, ETF, SEC, USDT) in English letters.\n\n${JSON.stringify(promptPayload)}`,
      config: {
        abortSignal: AbortSignal.timeout(timeoutMs),
        thinkingConfig: { thinkingLevel },
        systemInstruction: `You are a strict financial translator. Translate each item's title and summary faithfully into concise ${targetLanguage} without adding or fabricating any details, keeping every id identical.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
            },
          },
        },
      },
    });

  const { result: response } = await runWithHedgedFailover({
    primary: () => runTranslate(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 8000),
    fallback: () => runTranslate(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW, 8000),
    hedgeDelayMs: 1200,
  });

  const sourceMap = new Map(items.map((it) => [it.id, it]));
  const parsed = JSON.parse((response.text ?? '[]').trim());
  if (Array.isArray(parsed)) {
    for (const row of parsed) {
      if (row && typeof row.id === 'string' && typeof row.title === 'string' && row.title.trim()) {
        const src = sourceMap.get(row.id);
        let cleanTitle = row.title.trim();
        if (src && cleanTitle.length > Math.max(180, src.title.length * 2.8)) {
          cleanTitle = cleanTitle.split(/[.!?|।]\s+/)[0].trim().slice(0, 180);
        }
        translatedMap.set(row.id, {
          title: cleanTitle,
          summary: typeof row.summary === 'string' && row.summary.trim() ? row.summary.trim() : cleanTitle,
        });
      }
    }
  }
  return translatedMap;
}

const localizationInFlight = new Map<string, Promise<void>>();

async function attachLocalizedNewsTranslations<T extends { id: string; title: string; summary: string; titleTa?: string; summaryTa?: string; titleSi?: string; summarySi?: string }>(
  items: T[],
  lang: 'en' | 'ta' | 'si'
): Promise<T[]> {
  if (lang === 'en' || items.length === 0) return items;

  const missing = items.slice(0, 40).filter((item) => !newsTranslationCache.has(`${item.id}:${lang}`));

  if (missing.length > 0) {
    // 1. Primary ultra-fast parallel batch translation via Google Translate GTX (~0.6-1.2s for all 40 items)
    try {
      const gtxMap = await translateNewsBatchWithGtx(missing, lang);
      for (const [id, tr] of gtxMap.entries()) {
        cacheNewsTranslation(id, lang, tr.title, tr.summary);
      }
    } catch {
      // continue to fallback tiers
    }

    // 2. Single-item GTX retry + Gemini AI batch for any items missed by batch markers
    const afterGtxMissing = missing.filter((item) => !newsTranslationCache.has(`${item.id}:${lang}`));
    if (afterGtxMissing.length > 0) {
      try {
        const chunks: Array<typeof afterGtxMissing> = [];
        for (let i = 0; i < afterGtxMissing.length; i += 10) {
          chunks.push(afterGtxMissing.slice(i, i + 10));
        }
        const chunkResults = await Promise.allSettled(
          chunks.map((chunk) => translateNewsBatchWithGemini(chunk, lang))
        );
        for (const res of chunkResults) {
          if (res.status === 'fulfilled') {
            for (const [id, tr] of res.value.entries()) {
              cacheNewsTranslation(id, lang, tr.title, tr.summary);
            }
          }
        }
      } catch {
        // continue to MyMemory / single-item GTX fallback
      }
    }

    // 3. Final fallback (single GTX + MyMemory) for any stragglers
    const stillMissing = missing.filter((item) => !newsTranslationCache.has(`${item.id}:${lang}`)).slice(0, 12);
    if (stillMissing.length > 0) {
      await Promise.allSettled(
        stillMissing.map(async (item) => {
          const [gtxTitle, gtxSummary] = await Promise.all([
            translateTextGtxSingle(item.title, lang),
            translateTextGtxSingle(item.summary, lang),
          ]);
          if (gtxTitle) {
            cacheNewsTranslation(item.id, lang, gtxTitle, gtxSummary || gtxTitle);
            return;
          }
          const [mmTitle, mmSummary] = await Promise.all([
            translateTextMyMemory(item.title, lang),
            translateTextMyMemory(item.summary, lang),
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
    if (lang === 'ta') {
      return {
        ...item,
        titleTa: cached.title,
        summaryTa: cached.summary,
      };
    }
    return {
      ...item,
      titleSi: cached.title,
      summarySi: cached.summary,
    };
  });
}

function prewarmTamilNewsCache(items: Array<{ id: string; title: string; summary: string }>, cacheKey: string) {
  if (items.length === 0 || localizationInFlight.has(cacheKey)) return;
  const task = attachLocalizedNewsTranslations(items, 'ta')
    .then(() => undefined)
    .catch(() => undefined)
    .finally(() => {
      localizationInFlight.delete(cacheKey);
    });
  localizationInFlight.set(cacheKey, task);
}

app.get('/api/market/crypto-news', async (req, res) => {
  const forceRefresh = req.query.refresh === '1' || req.query.force === '1';
  const rawLang = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : 'en';
  const lang: 'en' | 'ta' | 'si' = rawLang === 'ta' ? 'ta' : rawLang === 'si' ? 'si' : 'en';
  const now = Date.now();

  const canServeCache =
    cryptoNewsCache &&
    ((!forceRefresh && cryptoNewsCache.expiresAt > now) ||
      (forceRefresh && now - cryptoNewsCache.fetchedAt < 5000));

  if (canServeCache && cryptoNewsCache) {
    const refreshedItems = cryptoNewsCache.items.map((item) => ({
      ...item,
      timestamp: formatRelativeTimestamp(item.publishedAt, now),
    }));
    const localizedItems = await attachLocalizedNewsTranslations(refreshedItems, lang);
    return res.json({
      success: true,
      source: 'LIVE_RSS_WIRE',
      cached: true,
      lang,
      feedsActive: cryptoNewsCache.feedsActive,
      updatedAt: cryptoNewsCache.fetchedAt,
      items: localizedItems,
    });
  }

  try {
    const results = await Promise.allSettled(
      LIVE_CRYPTO_RSS_FEEDS.map(async (feed) => {
        const response = await fetch(feed.url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; AuvyqCryptoWire/1.0)',
            Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
          },
          signal: AbortSignal.timeout(7000),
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

    const feedLists: ReturnType<typeof parseRssFeedXml>[] = [];
    const feedsActive: string[] = [];

    for (const result of results) {
      if (result.status === 'fulfilled') {
        feedsActive.push(result.value.feedName);
        feedLists.push(result.value.items);
      }
    }

    const merged = mergeAndDeduplicateNews(feedLists, 40, { maxAgeMs: 24 * 3600 * 1000, now });
    if (merged.length > 0) {
      cryptoNewsCache = {
        fetchedAt: now,
        expiresAt: now + 25_000,
        feedsActive,
        items: merged,
      };
      if (lang === 'en') {
        prewarmTamilNewsCache(merged, `crypto:${now}`);
      }
      const localizedItems = await attachLocalizedNewsTranslations(merged, lang);
      return res.json({
        success: true,
        source: 'LIVE_RSS_WIRE',
        cached: false,
        lang,
        feedsActive,
        updatedAt: now,
        items: localizedItems,
      });
    }

    if (cryptoNewsCache && cryptoNewsCache.items.length > 0) {
      const staleItems = cryptoNewsCache.items.map((item) => ({
        ...item,
        timestamp: formatRelativeTimestamp(item.publishedAt, now),
      }));
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang);
      return res.json({
        success: true,
        source: 'LIVE_RSS_WIRE',
        cached: true,
        stale: true,
        lang,
        feedsActive: cryptoNewsCache.feedsActive,
        updatedAt: cryptoNewsCache.fetchedAt,
        items: localizedStale,
      });
    }

    return res.status(503).json({
      success: false,
      error: 'Live crypto news RSS feeds are temporarily unreachable.',
      feedsActive: [],
      items: [],
    });
  } catch (err: any) {
    if (cryptoNewsCache && cryptoNewsCache.items.length > 0) {
      const staleItems = cryptoNewsCache.items.map((item) => ({
        ...item,
        timestamp: formatRelativeTimestamp(item.publishedAt, now),
      }));
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang);
      return res.json({
        success: true,
        source: 'LIVE_RSS_WIRE',
        cached: true,
        stale: true,
        lang,
        feedsActive: cryptoNewsCache.feedsActive,
        updatedAt: cryptoNewsCache.fetchedAt,
        items: localizedStale,
      });
    }
    return res.status(503).json({
      success: false,
      error: err?.message || 'Failed to fetch live crypto news feeds.',
      feedsActive: [],
      items: [],
    });
  }
});

// 1.9.6 Live Forex, Gold (XAU/USD) & Technical Analysis RSS Wire (Investing.com, ForexLive, ActionForex)
let forexNewsCache: {
  fetchedAt: number;
  expiresAt: number;
  feedsActive: string[];
  items: ReturnType<typeof mergeAndDeduplicateNews>;
} | null = null;

app.get('/api/market/forex-news', async (req, res) => {
  const forceRefresh = req.query.refresh === '1' || req.query.force === '1';
  const rawLang = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : 'en';
  const lang: 'en' | 'ta' | 'si' = rawLang === 'ta' ? 'ta' : rawLang === 'si' ? 'si' : 'en';
  const now = Date.now();

  const canServeCache =
    forexNewsCache &&
    ((!forceRefresh && forexNewsCache.expiresAt > now) ||
      (forceRefresh && now - forexNewsCache.fetchedAt < 5000));

  if (canServeCache && forexNewsCache) {
    const refreshedItems = forexNewsCache.items.map((item) => ({
      ...item,
      timestamp: formatRelativeTimestamp(item.publishedAt, now),
    }));
    const localizedItems = await attachLocalizedNewsTranslations(refreshedItems, lang);
    return res.json({
      success: true,
      source: 'LIVE_FOREX_RSS_WIRE',
      cached: true,
      lang,
      feedsActive: forexNewsCache.feedsActive,
      updatedAt: forexNewsCache.fetchedAt,
      items: localizedItems,
    });
  }

  try {
    const results = await Promise.allSettled(
      LIVE_FOREX_RSS_FEEDS.map(async (feed) => {
        const response = await fetch(feed.url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
          },
          signal: AbortSignal.timeout(7000),
        });
        if (!response.ok) {
          throw new Error(`${feed.name} RSS HTTP ${response.status}`);
        }
        const xml = await response.text();
        const parsed = parseRssFeedXml(xml, feed.name, now, {
          marketScope: 'FOREX',
          defaultCategory: feed.defaultCategory,
        });
        if (parsed.length === 0) {
          throw new Error(`${feed.name} returned 0 RSS items`);
        }
        return { feedName: feed.name, items: parsed };
      })
    );

    const feedLists: ReturnType<typeof parseRssFeedXml>[] = [];
    const feedsActive: string[] = [];
    for (const result of results) {
      if (result.status === 'fulfilled') {
        feedsActive.push(result.value.feedName);
        feedLists.push(result.value.items);
      }
    }

    const merged = mergeAndDeduplicateNews(feedLists, 40, { maxAgeMs: 24 * 3600 * 1000, now });
    if (merged.length > 0) {
      forexNewsCache = {
        fetchedAt: now,
        expiresAt: now + 25_000,
        feedsActive,
        items: merged,
      };
      if (lang === 'en') {
        prewarmTamilNewsCache(merged, `forex:${now}`);
      }
      const localizedItems = await attachLocalizedNewsTranslations(merged, lang);
      return res.json({
        success: true,
        source: 'LIVE_FOREX_RSS_WIRE',
        cached: false,
        lang,
        feedsActive,
        updatedAt: now,
        items: localizedItems,
      });
    }

    if (forexNewsCache && forexNewsCache.items.length > 0) {
      const staleItems = forexNewsCache.items.map((item) => ({
        ...item,
        timestamp: formatRelativeTimestamp(item.publishedAt, now),
      }));
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang);
      return res.json({
        success: true,
        source: 'LIVE_FOREX_RSS_WIRE',
        cached: true,
        stale: true,
        lang,
        feedsActive: forexNewsCache.feedsActive,
        updatedAt: forexNewsCache.fetchedAt,
        items: localizedStale,
      });
    }

    return res.status(503).json({
      success: false,
      error: 'Live Forex & Gold news feeds are temporarily unreachable.',
      feedsActive: [],
      items: [],
    });
  } catch (err: any) {
    if (forexNewsCache && forexNewsCache.items.length > 0) {
      const staleItems = forexNewsCache.items.map((item) => ({
        ...item,
        timestamp: formatRelativeTimestamp(item.publishedAt, now),
      }));
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang);
      return res.json({
        success: true,
        source: 'LIVE_FOREX_RSS_WIRE',
        cached: true,
        stale: true,
        lang,
        feedsActive: forexNewsCache.feedsActive,
        updatedAt: forexNewsCache.fetchedAt,
        items: localizedStale,
      });
    }
    return res.status(503).json({
      success: false,
      error: err?.message || 'Failed to fetch live Forex & Gold news feeds.',
      feedsActive: [],
      items: [],
    });
  }
});

// 1.9.6b Full Article Reader & Full-News Translation (/api/market/news-article)
const fullNewsArticleCache = new Map<string, { fullContent: string; fetchedAt: number; fullArticleLoaded: boolean }>();
const fullArticleTranslationCache = new Map<string, { title: string; fullContent: string }>();

function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    if (
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^f[cd][0-9a-f]{2}:/i.test(host) ||
      /^fe80:/i.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function splitTextIntoTranslatableChunks(text: string, maxChunkChars: number = 820): string[] {
  const normalized = (text || '').trim();
  if (!normalized) return [];
  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = '';

  const pushPiece = (piece: string) => {
    if (!piece) return;
    if (!current) {
      current = piece;
    } else if (current.length + piece.length + 2 <= maxChunkChars) {
      current = `${current}\n\n${piece}`;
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
    let sentGroup = '';
    for (const s of sentences) {
      if (s.length > maxChunkChars) {
        if (sentGroup) {
          pushPiece(sentGroup);
          sentGroup = '';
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

async function translateChunkWithGemini(chunk: string, lang: 'ta' | 'si'): Promise<string | null> {
  const ai = getAi();
  if (!ai || !chunk.trim()) return null;
  const targetLanguage = lang === 'ta' ? 'Tamil (தமிழ்)' : 'Sinhala (සිංහල)';
  try {
    const runChunk = (model: string, thinkingLevel: ThinkingLevel) =>
      ai.models.generateContent({
        model,
        contents: `Translate the following financial news passage faithfully into natural ${targetLanguage}. Preserve paragraph breaks (blank lines). Keep crypto ticker symbols (BTC, ETH, SOL, XRP, USDT, ETF, SEC, FED) in English. Return ONLY the translated text.\n\n${chunk}`,
        config: {
          abortSignal: AbortSignal.timeout(8000),
          thinkingConfig: { thinkingLevel },
          systemInstruction: `You are a strict financial news translator translating English news faithfully into ${targetLanguage} without adding or inventing facts.`,
        },
      });
    const { result } = await runWithHedgedFailover({
      primary: () => runChunk(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL),
      fallback: () => runChunk(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW),
      hedgeDelayMs: 1400,
    });
    const out = (result.text ?? '').trim();
    return out || null;
  } catch {
    return null;
  }
}

async function translateLongText(text: string, lang: 'ta' | 'si'): Promise<string> {
  const chunks = splitTextIntoTranslatableChunks(text, 820);
  if (chunks.length === 0) return '';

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
        if (half1) return [half1, half2].filter(Boolean).join(' ');
      }
      return chunk;
    })
  );

  return translatedChunks.join('\n\n').trim();
}

app.post('/api/market/news-article', async (req, res) => {
  try {
    const body = req.body || {};
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : 'article';
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const summary = typeof body.summary === 'string' ? body.summary.trim() : '';
    const existingFull = typeof body.fullContent === 'string' ? body.fullContent.trim() : '';
    const rawLang = typeof body.lang === 'string' ? body.lang.trim().toLowerCase() : 'en';
    const lang: 'en' | 'ta' | 'si' = rawLang === 'ta' ? 'ta' : rawLang === 'si' ? 'si' : 'en';

    const cacheKey = `${id}:${rawUrl || title.slice(0, 48)}`;
    const now = Date.now();
    const cachedArticle = fullNewsArticleCache.get(cacheKey);

    let fullContent = '';
    let fullArticleLoaded = false;

    if (cachedArticle && now - cachedArticle.fetchedAt < 30 * 60_000) {
      fullContent = cachedArticle.fullContent;
      fullArticleLoaded = cachedArticle.fullArticleLoaded;
    } else {
      let extractedFromUrl = '';
      if (rawUrl && isSafePublicHttpUrl(rawUrl) && !rawUrl.includes('news.google.com')) {
        try {
          const resp = await fetch(rawUrl, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'en-US,en;q=0.9',
            },
            redirect: 'follow',
            signal: AbortSignal.timeout(7000),
          });
          const finalUrl = resp.url || rawUrl;
          if (resp.ok && isSafePublicHttpUrl(finalUrl)) {
            const contentType = (resp.headers.get('content-type') || '').toLowerCase();
            if (!contentType || contentType.includes('text/html') || contentType.includes('application/xhtml')) {
              const html = await resp.text();
              extractedFromUrl = extractFullArticleTextFromHtml(html, 12000);
            }
          }
        } catch {
          // fallback cleanly to existing RSS full content or summary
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
        fullArticleLoaded,
      });
    }

    let localizedTitle = title;
    let localizedFullContent = fullContent;

    if (lang === 'ta' || lang === 'si') {
      const trCacheKey = `${cacheKey}:${lang}:${fullContent.length}`;
      const cachedTr = fullArticleTranslationCache.get(trCacheKey);
      if (cachedTr) {
        localizedTitle = cachedTr.title;
        localizedFullContent = cachedTr.fullContent;
      } else {
        const [trTitle, trBody] = await Promise.all([
          title ? translateLongText(title, lang) : Promise.resolve(''),
          fullContent ? translateLongText(fullContent, lang) : Promise.resolve(''),
        ]);
        localizedTitle = trTitle || title;
        localizedFullContent = trBody || fullContent;
        if (fullArticleTranslationCache.size > 400) {
          const oldestTrKey = fullArticleTranslationCache.keys().next().value;
          if (oldestTrKey) fullArticleTranslationCache.delete(oldestTrKey);
        }
        fullArticleTranslationCache.set(trCacheKey, {
          title: localizedTitle,
          fullContent: localizedFullContent,
        });
      }
    }

    const paragraphs = localizedFullContent
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    return res.json({
      success: true,
      id,
      lang,
      title,
      fullContent,
      localizedTitle,
      localizedFullContent,
      fullArticleLoaded,
      paragraphCount: paragraphs.length,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Failed to load full news article.',
    });
  }
});

// 1.9.7 Live Forex Factory Economic Calendar (Red Folder High-Impact Alerts)
let forexCalendarCache: {
  fetchedAt: number;
  expiresAt: number;
  events: ReturnType<typeof parseForexFactoryCalendar>;
} | null = null;

app.get('/api/market/forex-calendar', async (req, res) => {
  const forceRefresh = req.query.refresh === '1' || req.query.force === '1';
  const rawLang = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : 'en';
  const lang: 'en' | 'ta' | 'si' = rawLang === 'ta' ? 'ta' : rawLang === 'si' ? 'si' : 'en';
  const now = Date.now();

  const attachCalendarTranslations = async (
    events: ReturnType<typeof parseForexFactoryCalendar>
  ) => {
    const refreshed = events.map((ev) => ({
      ...ev,
      minutesUntil: Math.round((ev.timestamp - now) / 60000),
    }));
    if (lang === 'en') return refreshed;

    // Translate Red Folder & Medium events (especially upcoming ones)
    const priorityEvents: Array<{
      id: string;
      title: string;
      summary: string;
      titleTa?: string;
      summaryTa?: string;
      titleSi?: string;
      summarySi?: string;
    }> = refreshed
      .filter((ev) => ev.impact === 'HIGH' || ev.impact === 'MEDIUM')
      .slice(0, 40)
      .map((ev) => ({
        id: ev.id,
        title: ev.title,
        summary: `${ev.country} ${ev.title} (Forecast: ${ev.forecast}, Previous: ${ev.previous})`,
      }));

    const translatedInput = await attachLocalizedNewsTranslations(priorityEvents, lang);
    const byId = new Map(translatedInput.map((item) => [item.id, item]));

    return refreshed.map((ev) => {
      const tr = byId.get(ev.id);
      if (!tr) return ev;
      if (lang === 'ta') return { ...ev, titleTa: tr.titleTa || ev.title };
      return { ...ev, titleSi: tr.titleSi || ev.title };
    });
  };

  const canServeCache =
    forexCalendarCache &&
    ((!forceRefresh && forexCalendarCache.expiresAt > now) ||
      (forceRefresh && now - forexCalendarCache.fetchedAt < 5000));

  if (canServeCache && forexCalendarCache) {
    const events = await attachCalendarTranslations(forexCalendarCache.events);
    return res.json({
      success: true,
      source: 'FOREX_FACTORY_CALENDAR',
      cached: true,
      lang,
      updatedAt: forexCalendarCache.fetchedAt,
      redFolderCount: events.filter((e) => e.isRedFolder).length,
      events,
    });
  }

  try {
    let response: Response | null = null;
    let lastCalendarErr: any = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        response = await fetch(FOREX_FACTORY_CALENDAR_URL, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(11000),
        });
        if (response.ok) break;
        lastCalendarErr = new Error(`Forex Factory calendar HTTP ${response.status}`);
      } catch (e) {
        lastCalendarErr = e;
      }
    }
    if (!response || !response.ok) {
      throw lastCalendarErr || new Error('Forex Factory calendar unreachable');
    }
    const rawJson: any = await response.json();
    const parsed = parseForexFactoryCalendar(rawJson, now);
    if (parsed.length === 0) {
      throw new Error('Forex Factory returned 0 calendar events');
    }

    forexCalendarCache = {
      fetchedAt: now,
      expiresAt: now + 300_000,
      events: parsed,
    };

    const events = await attachCalendarTranslations(parsed);
    return res.json({
      success: true,
      source: 'FOREX_FACTORY_CALENDAR',
      cached: false,
      lang,
      updatedAt: now,
      redFolderCount: events.filter((e) => e.isRedFolder).length,
      events,
    });
  } catch (err: any) {
    if (forexCalendarCache && forexCalendarCache.events.length > 0) {
      const events = await attachCalendarTranslations(forexCalendarCache.events);
      return res.json({
        success: true,
        source: 'FOREX_FACTORY_CALENDAR',
        cached: true,
        stale: true,
        lang,
        updatedAt: forexCalendarCache.fetchedAt,
        redFolderCount: events.filter((e) => e.isRedFolder).length,
        events,
      });
    }
    return res.status(503).json({
      success: false,
      error: err?.message || 'Forex Factory calendar temporarily unreachable.',
      events: [],
    });
  }
});

// 1.10 REAL SIGNED EXCHANGE EXECUTION & ACCOUNT SYNC PROXY (Binance Spot + USD-M Futures Mainnet/Testnet & Bybit v5)
const binanceSymbolFiltersCache = new Map<string, { expiresAt: number; stepSize: string; tickSize: string; minNotional: number }>();
const binanceTimeOffsetCache = new Map<string, number>();

function signHmacSha256(secret: string, queryString: string): string {
  return crypto.createHmac('sha256', secret).update(queryString).digest('hex');
}

function roundToStepSize(val: number, stepStr: string): string {
  const step = parseFloat(stepStr);
  if (!Number.isFinite(step) || step <= 0) return val.toFixed(6);
  const precision = (stepStr.split('.')[1] || '').replace(/0+$/, '').length;
  const floored = Math.floor(val / step + 1e-12) * step;
  return floored.toFixed(precision);
}

async function syncBinanceTimeOffset(baseUrl: string, timePath: string): Promise<number> {
  try {
    const r = await fetch(`${baseUrl}${timePath}`, { signal: AbortSignal.timeout(4000) });
    if (r.ok) {
      const json: any = await r.json();
      if (typeof json?.serverTime === 'number') {
        const offset = json.serverTime - Date.now();
        binanceTimeOffsetCache.set(baseUrl, offset);
        return offset;
      }
    }
  } catch {
    // ignore time sync error
  }
  return binanceTimeOffsetCache.get(baseUrl) ?? 0;
}

async function signedBinanceRequest(params: {
  baseUrl: string;
  path: string;
  timePath: string;
  method?: 'GET' | 'POST' | 'DELETE';
  apiKey: string;
  apiSecret: string;
  queryParams?: URLSearchParams;
  timeoutMs?: number;
}): Promise<{ ok: boolean; status: number; data: any }> {
  const { baseUrl, path, timePath, method = 'GET', apiKey, apiSecret, timeoutMs = 7000 } = params;

  const execOnce = async (offsetMs: number) => {
    const qp = new URLSearchParams(params.queryParams ? params.queryParams.toString() : '');
    qp.set('recvWindow', qp.get('recvWindow') || '10000');
    qp.set('timestamp', String(Date.now() + offsetMs));
    const qs = qp.toString();
    const signature = signHmacSha256(apiSecret, qs);
    const res = await fetch(`${baseUrl}${path}?${qs}&signature=${signature}`, {
      method,
      headers: { 'X-MBX-APIKEY': apiKey },
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data: any = await res.json().catch(() => ({}));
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

async function getBinanceSymbolFilters(baseUrl: string, symbol: string, isFutures: boolean = false) {
  const key = `${baseUrl}_${isFutures ? 'FUT' : 'SPOT'}_${symbol}`;
  const cached = binanceSymbolFiltersCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached;

  const infoPath = isFutures ? '/fapi/v1/exchangeInfo' : `/api/v3/exchangeInfo?symbol=${symbol}`;
  const res = await fetch(`${baseUrl}${infoPath}`, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    return {
      expiresAt: Date.now() + 60000,
      stepSize: isFutures ? '0.001' : '0.00001000',
      tickSize: '0.10',
      minNotional: isFutures ? 5 : 10,
    };
  }
  const info: any = await res.json();
  const symInfo = (info?.symbols || []).find((s: any) => s.symbol === symbol) || info?.symbols?.[0];
  const lotFilter = (symInfo?.filters || []).find((f: any) => f.filterType === 'LOT_SIZE');
  const priceFilter = (symInfo?.filters || []).find((f: any) => f.filterType === 'PRICE_FILTER');
  const notionalFilter = (symInfo?.filters || []).find(
    (f: any) => f.filterType === 'NOTIONAL' || f.filterType === 'MIN_NOTIONAL'
  );
  const parsed = {
    expiresAt: Date.now() + 300000,
    stepSize: lotFilter?.stepSize || (isFutures ? '0.001' : '0.00001000'),
    tickSize: priceFilter?.tickSize || '0.01000000',
    minNotional: parseFloat(notionalFilter?.minNotional || notionalFilter?.notional || (isFutures ? '5' : '10')),
  };
  binanceSymbolFiltersCache.set(key, parsed);
  return parsed;
}

async function probeBinanceSpotAccount(hosts: string[], apiKey: string, apiSecret: string) {
  let lastError: { status: number; msg: string; code?: number } | null = null;
  for (const baseUrl of hosts) {
    try {
      const resp = await signedBinanceRequest({
        baseUrl,
        path: '/api/v3/account',
        timePath: '/api/v3/time',
        method: 'GET',
        apiKey,
        apiSecret,
        timeoutMs: 6000,
      });
      if (resp.ok) {
        const balances = (resp.data?.balances || [])
          .map((b: any) => ({
            asset: String(b.asset).toUpperCase(),
            free: parseFloat(b.free || '0'),
            locked: parseFloat(b.locked || '0'),
            total: parseFloat(b.free || '0') + parseFloat(b.locked || '0'),
          }))
          .filter((b: any) => b.total > 0);
        const usdt = balances.find((b: any) => b.asset === 'USDT') || { free: 0, locked: 0, total: 0 };
        return {
          ok: true as const,
          baseUrl,
          canTrade: Boolean(resp.data?.canTrade ?? true),
          usdtFree: usdt.free,
          usdtLocked: usdt.locked,
          usdtTotal: usdt.total,
          balances,
        };
      }
      lastError = {
        status: resp.status,
        msg: resp.data?.msg || `Spot auth failed (HTTP ${resp.status})`,
        code: resp.data?.code,
      };
    } catch (e: any) {
      lastError = { status: 502, msg: e?.message || 'Spot endpoint unreachable' };
    }
  }
  return { ok: false as const, error: lastError };
}

async function probeBinanceFuturesAccount(hosts: string[], apiKey: string, apiSecret: string) {
  let lastError: { status: number; msg: string; code?: number } | null = null;
  for (const baseUrl of hosts) {
    try {
      const resp = await signedBinanceRequest({
        baseUrl,
        path: '/fapi/v2/account',
        timePath: '/fapi/v1/time',
        method: 'GET',
        apiKey,
        apiSecret,
        timeoutMs: 6000,
      });
      if (resp.ok) {
        const assets: any[] = resp.data?.assets || [];
        const usdtAsset = assets.find((a: any) => String(a.asset).toUpperCase() === 'USDT');
        const futUsdtFree = parseFloat(usdtAsset?.availableBalance || resp.data?.availableBalance || '0');
        const futUsdtTotal = parseFloat(usdtAsset?.walletBalance || resp.data?.totalWalletBalance || '0');
        const futUsdtLocked = Math.max(0, futUsdtTotal - futUsdtFree);
        const openPositionsCount = (resp.data?.positions || []).filter(
          (p: any) => Math.abs(parseFloat(p.positionAmt || '0')) > 0
        ).length;
        const balances = assets
          .map((a: any) => ({
            asset: String(a.asset).toUpperCase(),
            free: parseFloat(a.availableBalance || '0'),
            locked: Math.max(0, parseFloat(a.walletBalance || '0') - parseFloat(a.availableBalance || '0')),
            total: parseFloat(a.walletBalance || '0'),
          }))
          .filter((b: any) => b.total > 0);
        return {
          ok: true as const,
          baseUrl,
          canTrade: Boolean(resp.data?.canTrade ?? true),
          usdtFree: futUsdtFree,
          usdtLocked: futUsdtLocked,
          usdtTotal: futUsdtTotal,
          openPositionsCount,
          balances,
        };
      }
      lastError = {
        status: resp.status,
        msg: resp.data?.msg || `Futures auth failed (HTTP ${resp.status})`,
        code: resp.data?.code,
      };
    } catch (e: any) {
      lastError = { status: 502, msg: e?.message || 'Futures endpoint unreachable' };
    }
  }
  return { ok: false as const, error: lastError };
}

app.post('/api/exchange/account', async (req, res) => {
  try {
    const {
      exchangeId = 'binance',
      apiKey,
      apiSecret,
      isTestnet = false,
      marketType = 'BOTH',
    } = req.body || {};
    if (!apiKey || !apiSecret) {
      return res.status(400).json({ success: false, error: 'API Key and API Secret are required.' });
    }

    if (exchangeId === 'bybit') {
      const baseUrl = isTestnet ? 'https://api-testnet.bybit.com' : 'https://api.bybit.com';
      const ts = Date.now().toString();
      const recvWindow = '5000';
      const query = 'accountType=UNIFIED';
      const sigPayload = `${ts}${apiKey}${recvWindow}${query}`;
      const sign = signHmacSha256(apiSecret, sigPayload);

      const bybitRes = await fetch(`${baseUrl}/v5/account/wallet-balance?${query}`, {
        headers: {
          'X-BAPI-API-KEY': apiKey,
          'X-BAPI-SIGN': sign,
          'X-BAPI-TIMESTAMP': ts,
          'X-BAPI-RECV-WINDOW': recvWindow,
        },
        signal: AbortSignal.timeout(6000),
      });
      const json: any = await bybitRes.json().catch(() => ({}));
      if (!bybitRes.ok || json.retCode !== 0) {
        return res.status(401).json({
          success: false,
          error: json?.retMsg || `Bybit authentication failed (HTTP ${bybitRes.status})`,
        });
      }
      const coins: any[] = json?.result?.list?.[0]?.coin || [];
      const balances = coins
        .map((c: any) => ({
          asset: String(c.coin).toUpperCase(),
          free: parseFloat(c.availableToWithdraw || c.walletBalance || '0'),
          locked: Math.max(0, parseFloat(c.walletBalance || '0') - parseFloat(c.availableToWithdraw || c.walletBalance || '0')),
          total: parseFloat(c.walletBalance || '0'),
        }))
        .filter((b: any) => b.total > 0);
      const usdt = balances.find((b: any) => b.asset === 'USDT') || { free: 0, locked: 0, total: 0 };
      return res.json({
        success: true,
        data: {
          exchangeId: 'bybit',
          isTestnet: Boolean(isTestnet),
          marketType,
          canTrade: true,
          canTradeSpot: marketType !== 'FUTURES',
          canTradeFutures: marketType !== 'SPOT',
          usdtFree: usdt.free,
          usdtLocked: usdt.locked,
          usdtTotal: usdt.total,
          spotUsdtFree: usdt.free,
          spotUsdtTotal: usdt.total,
          futuresUsdtFree: usdt.free,
          futuresUsdtTotal: usdt.total,
          balances,
          syncedAt: Date.now(),
        },
      });
    }

    // Binance Spot + USD-M Futures probe (supports classic Testnet, Demo Trading, and Live Mainnet)
    const spotHosts = isTestnet
      ? ['https://testnet.binance.vision', 'https://demo-api.binance.com']
      : ['https://api.binance.com'];
    const futuresHosts = isTestnet
      ? ['https://testnet.binancefuture.com', 'https://demo-fapi.binance.com']
      : ['https://fapi.binance.com'];

    const checkSpot = marketType !== 'FUTURES';
    const checkFutures = marketType !== 'SPOT';

    const [spotRes, futuresRes] = await Promise.all([
      checkSpot ? probeBinanceSpotAccount(spotHosts, apiKey, apiSecret) : Promise.resolve(null),
      checkFutures ? probeBinanceFuturesAccount(futuresHosts, apiKey, apiSecret) : Promise.resolve(null),
    ]);

    const spotOk = Boolean(spotRes && spotRes.ok);
    const futuresOk = Boolean(futuresRes && futuresRes.ok);

    if (!spotOk && !futuresOk) {
      const errObj = (spotRes && !spotRes.ok ? spotRes.error : null) || (futuresRes && !futuresRes.ok ? futuresRes.error : null);
      const status = errObj?.status === 451 ? 451 : 401;
      return res.status(status).json({
        success: false,
        error:
          errObj?.msg ||
          'Binance API authentication failed. Verify your API Key, Secret Key, Environment (Demo/Testnet vs Mainnet), and permissions.',
        code: errObj?.code,
      });
    }

    const spotData = spotOk && spotRes && spotRes.ok ? spotRes : null;
    const futuresData = futuresOk && futuresRes && futuresRes.ok ? futuresRes : null;

    // Combine USDT balances clearly while exposing per-wallet breakdown
    const spotFree = spotData?.usdtFree ?? 0;
    const spotTotal = spotData?.usdtTotal ?? 0;
    const futFree = futuresData?.usdtFree ?? 0;
    const futTotal = futuresData?.usdtTotal ?? 0;
    const mergedUsdtFree = spotFree + futFree;
    const mergedUsdtTotal = spotTotal + futTotal;

    const mergedBalances = new Map<string, { asset: string; free: number; locked: number; total: number }>();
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
          total: existing.total + b.total,
        });
      } else {
        mergedBalances.set(b.asset, { ...b });
      }
    }

    return res.json({
      success: true,
      data: {
        exchangeId: 'binance',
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
        syncedAt: Date.now(),
      },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

const OFFICIAL_EXCHANGE_HOSTS = new Set([
  'api.binance.com',
  'data-api.binance.vision',
  'testnet.binance.vision',
  'fapi.binance.com',
  'testnet.binancefuture.com',
  'api.bybit.com',
  'api-testnet.bybit.com',
]);

function resolveSafeExchangeBaseUrl(rawUrl: unknown, fallbackUrl: string): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return fallbackUrl;
  }
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:' || !OFFICIAL_EXCHANGE_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Unsupported exchange host: ${parsed.hostname}`);
  }
  return parsed.origin;
}

interface ServerExchangeOrderInput {
  exchangeId?: string;
  apiKey: string;
  apiSecret: string;
  isTestnet?: boolean;
  marketType?: string;
  spotBaseUrl?: string;
  futuresBaseUrl?: string;
  leverage?: number;
  marginType?: string;
  reduceOnly?: boolean;
  positionSide?: string;
  symbol: string;
  side: string;
  type?: string;
  quantity?: number;
  quoteOrderQty?: number;
  price?: number;
}

async function executeServerExchangeOrder(input: ServerExchangeOrderInput): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  code?: any;
  data?: {
    exchangeOrderId: string;
    symbol: string;
    side: 'BUY' | 'SELL';
    type: 'MARKET' | 'LIMIT';
    status: 'FILLED' | 'OPEN';
    executedQty: number;
    executedPrice: number;
    cummulativeQuoteQty: number;
    fee: number;
    feeAsset: string;
    executionVenue: string;
  };
}> {
  const {
    exchangeId = 'binance',
    apiKey,
    apiSecret,
    isTestnet = false,
    marketType = 'SPOT',
    spotBaseUrl,
    futuresBaseUrl,
    leverage,
    marginType,
    reduceOnly = false,
    positionSide,
    symbol,
    side,
    type = 'MARKET',
    quantity,
    quoteOrderQty,
    price,
  } = input;

  if (!apiKey || !apiSecret || !symbol || !side) {
    return {
      ok: false,
      status: 400,
      error: 'Missing required exchange credentials or order parameters.',
    };
  }

  const cleanSymbol = normalizeBinancePair(symbol);
  const cleanSide: 'BUY' | 'SELL' = String(side).toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
  const cleanType: 'MARKET' | 'LIMIT' = String(type).toUpperCase() === 'LIMIT' ? 'LIMIT' : 'MARKET';
  const isFuturesOrder = String(marketType).toUpperCase() === 'FUTURES';

  if (exchangeId === 'bybit') {
    const baseUrl = isTestnet ? 'https://api-testnet.bybit.com' : 'https://api.bybit.com';
    const ts = Date.now().toString();
    const recvWindow = '5000';
    const category = isFuturesOrder ? 'linear' : 'spot';
    const bodyPayload: Record<string, any> = {
      category,
      symbol: cleanSymbol,
      side: cleanSide === 'BUY' ? 'Buy' : 'Sell',
      orderType: cleanType === 'LIMIT' ? 'Limit' : 'Market',
      qty: String(!isFuturesOrder && cleanType === 'MARKET' && cleanSide === 'BUY' && quoteOrderQty ? quoteOrderQty : quantity),
    };
    if (!isFuturesOrder && cleanType === 'MARKET' && cleanSide === 'BUY' && quoteOrderQty) {
      bodyPayload.marketUnit = 'quoteCoin';
    }
    if (cleanType === 'LIMIT' && price) {
      bodyPayload.price = String(price);
    }
    if (isFuturesOrder && reduceOnly) {
      bodyPayload.reduceOnly = true;
    }
    const rawBody = JSON.stringify(bodyPayload);
    const sign = signHmacSha256(apiSecret, `${ts}${apiKey}${recvWindow}${rawBody}`);

    const bybitRes = await fetch(`${baseUrl}/v5/order/create`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-BAPI-API-KEY': apiKey,
        'X-BAPI-SIGN': sign,
        'X-BAPI-TIMESTAMP': ts,
        'X-BAPI-RECV-WINDOW': recvWindow,
      },
      body: rawBody,
      signal: AbortSignal.timeout(7000),
    });
    const json: any = await bybitRes.json().catch(() => ({}));
    if (!bybitRes.ok || json.retCode !== 0) {
      return {
        ok: false,
        status: 400,
        error: json?.retMsg || `Bybit order rejected (HTTP ${bybitRes.status})`,
      };
    }
    return {
      ok: true,
      status: 200,
      data: {
        exchangeOrderId: String(json?.result?.orderId || ''),
        symbol: cleanSymbol,
        side: cleanSide,
        type: cleanType,
        status: cleanType === 'MARKET' ? 'FILLED' : 'OPEN',
        executedQty: Number(quantity || 0),
        executedPrice: Number(price || 0),
        cummulativeQuoteQty: Number(quoteOrderQty || (Number(quantity || 0) * Number(price || 0))),
        fee: Number(quoteOrderQty || (Number(quantity || 0) * Number(price || 0))) * (isFuturesOrder ? 0.0005 : 0.001),
        feeAsset: 'USDT',
        executionVenue: isFuturesOrder
          ? (isTestnet ? 'BYBIT_FUTURES_TESTNET' : 'BYBIT_FUTURES_MAINNET')
          : (isTestnet ? 'BYBIT_TESTNET' : 'BYBIT_MAINNET'),
      },
    };
  }

  // Binance USD-M Futures Signed Order
  if (isFuturesOrder) {
    let baseUrl: string;
    try {
      baseUrl = resolveSafeExchangeBaseUrl(
        futuresBaseUrl,
        isTestnet ? 'https://testnet.binancefuture.com' : 'https://fapi.binance.com'
      );
    } catch (e: any) {
      return { ok: false, status: 400, error: e?.message || 'Unsupported exchange endpoint host.' };
    }
    const filters = await getBinanceSymbolFilters(baseUrl, cleanSymbol, true);

    if (marginType === 'ISOLATED' || marginType === 'CROSS') {
      const mParams = new URLSearchParams();
      mParams.set('symbol', cleanSymbol);
      mParams.set('marginType', marginType === 'CROSS' ? 'CROSSED' : 'ISOLATED');
      await signedBinanceRequest({
        baseUrl,
        path: '/fapi/v1/marginType',
        timePath: '/fapi/v1/time',
        method: 'POST',
        apiKey,
        apiSecret,
        queryParams: mParams,
      }).catch(() => {});
    }

    if (typeof leverage === 'number' && leverage >= 1 && leverage <= 50) {
      const lParams = new URLSearchParams();
      lParams.set('symbol', cleanSymbol);
      lParams.set('leverage', String(Math.round(leverage)));
      await signedBinanceRequest({
        baseUrl,
        path: '/fapi/v1/leverage',
        timePath: '/fapi/v1/time',
        method: 'POST',
        apiKey,
        apiSecret,
        queryParams: lParams,
      }).catch(() => {});
    }

    const rawQty =
      Number(quantity) > 0
        ? Number(quantity)
        : quoteOrderQty && Number(price) > 0
        ? Number(quoteOrderQty) / Number(price)
        : 0;
    const roundedQtyStr = roundToStepSize(rawQty, filters.stepSize);
    if (parseFloat(roundedQtyStr) <= 0) {
      return {
        ok: false,
        status: 400,
        error: `Futures order quantity too small for ${cleanSymbol} stepSize ${filters.stepSize}. Increase investment amount.`,
      };
    }

    const orderParams = new URLSearchParams();
    orderParams.set('symbol', cleanSymbol);
    orderParams.set('side', cleanSide);
    orderParams.set('type', cleanType);
    orderParams.set('quantity', roundedQtyStr);
    if (reduceOnly) {
      orderParams.set('reduceOnly', 'true');
    }
    if (cleanType === 'LIMIT' && price) {
      orderParams.set('timeInForce', 'GTC');
      orderParams.set('price', roundToStepSize(Number(price), filters.tickSize));
    }

    let futResp = await signedBinanceRequest({
      baseUrl,
      path: '/fapi/v1/order',
      timePath: '/fapi/v1/time',
      method: 'POST',
      apiKey,
      apiSecret,
      queryParams: orderParams,
      timeoutMs: 8000,
    });

    if (!futResp.ok && futResp.data?.code === -4061) {
      const hedgeParams = new URLSearchParams(orderParams.toString());
      hedgeParams.delete('reduceOnly');
      hedgeParams.set('positionSide', positionSide === 'SHORT' ? 'SHORT' : 'LONG');
      futResp = await signedBinanceRequest({
        baseUrl,
        path: '/fapi/v1/order',
        timePath: '/fapi/v1/time',
        method: 'POST',
        apiKey,
        apiSecret,
        queryParams: hedgeParams,
        timeoutMs: 8000,
      });
    }

    if (!futResp.ok) {
      return {
        ok: false,
        status: 400,
        error: futResp.data?.msg || `Binance Futures order failed (HTTP ${futResp.status})`,
        code: futResp.data?.code,
      };
    }

    const result = futResp.data || {};
    const executedQty = parseFloat(result.executedQty || result.origQty || roundedQtyStr);
    const cumQuote = parseFloat(result.cumQuote || '0');
    const avgPrice =
      parseFloat(result.avgPrice || '0') > 0
        ? parseFloat(result.avgPrice)
        : executedQty > 0 && cumQuote > 0
        ? cumQuote / executedQty
        : parseFloat(result.price || String(price || 0));
    const notionalVal = cumQuote > 0 ? cumQuote : executedQty * avgPrice;

    return {
      ok: true,
      status: 200,
      data: {
        exchangeOrderId: String(result.orderId),
        symbol: cleanSymbol,
        side: cleanSide,
        type: cleanType,
        status: result.status === 'FILLED' || cleanType === 'MARKET' ? 'FILLED' : 'OPEN',
        executedQty,
        executedPrice: avgPrice,
        cummulativeQuoteQty: notionalVal,
        fee: notionalVal * 0.0005,
        feeAsset: 'USDT',
        executionVenue: isTestnet ? 'BINANCE_FUTURES_TESTNET' : 'BINANCE_FUTURES_MAINNET',
      },
    };
  }

  // Binance Spot Signed Order
  let baseUrl: string;
  try {
    baseUrl = resolveSafeExchangeBaseUrl(
      spotBaseUrl,
      isTestnet ? 'https://testnet.binance.vision' : 'https://api.binance.com'
    );
  } catch (e: any) {
    return { ok: false, status: 400, error: e?.message || 'Unsupported exchange endpoint host.' };
  }
  const filters = await getBinanceSymbolFilters(baseUrl, cleanSymbol, false);
  const params = new URLSearchParams();
  params.set('symbol', cleanSymbol);
  params.set('side', cleanSide);
  params.set('type', cleanType);

  if (cleanType === 'LIMIT') {
    if (!price || !quantity) {
      return { ok: false, status: 400, error: 'LIMIT orders require price and quantity.' };
    }
    params.set('timeInForce', 'GTC');
    params.set('price', roundToStepSize(Number(price), filters.tickSize));
    params.set('quantity', roundToStepSize(Number(quantity), filters.stepSize));
  } else if (cleanSide === 'BUY' && quoteOrderQty && Number(quoteOrderQty) > 0) {
    params.set('quoteOrderQty', Number(quoteOrderQty).toFixed(2));
  } else {
    const roundedQtyStr = roundToStepSize(Number(quantity), filters.stepSize);
    if (parseFloat(roundedQtyStr) <= 0) {
      return {
        ok: false,
        status: 400,
        error: `Spot order quantity too small for ${cleanSymbol} stepSize ${filters.stepSize}.`,
      };
    }
    params.set('quantity', roundedQtyStr);
  }

  const spotResp = await signedBinanceRequest({
    baseUrl,
    path: '/api/v3/order',
    timePath: '/api/v3/time',
    method: 'POST',
    apiKey,
    apiSecret,
    queryParams: params,
    timeoutMs: 8000,
  });

  if (!spotResp.ok) {
    return {
      ok: false,
      status: 400,
      error: spotResp.data?.msg || `Binance Spot order failed (HTTP ${spotResp.status})`,
      code: spotResp.data?.code,
    };
  }

  const result = spotResp.data || {};
  const executedQty = parseFloat(result.executedQty || result.origQty || '0');
  const cummulativeQuoteQty = parseFloat(result.cummulativeQuoteQty || '0');
  const avgFillPrice =
    executedQty > 0 && cummulativeQuoteQty > 0
      ? cummulativeQuoteQty / executedQty
      : parseFloat(result.price || String(price || 0));

  const fills: any[] = Array.isArray(result.fills) ? result.fills : [];
  const totalCommissionUsdt = fills.reduce((acc, f) => {
    const comm = parseFloat(f.commission || '0');
    const fillPx = parseFloat(f.price || String(avgFillPrice || 0));
    if (f.commissionAsset === 'USDT' || f.commissionAsset === 'FDUSD' || f.commissionAsset === 'USDC') {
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
      status: result.status === 'FILLED' ? 'FILLED' : 'OPEN',
      executedQty,
      executedPrice: avgFillPrice,
      cummulativeQuoteQty,
      fee: totalCommissionUsdt || cummulativeQuoteQty * 0.001,
      feeAsset: fills[0]?.commissionAsset || 'USDT',
      executionVenue: isTestnet ? 'BINANCE_TESTNET' : 'BINANCE_MAINNET',
    },
  };
}

app.post('/api/exchange/order', async (req, res) => {
  try {
    const result = await executeServerExchangeOrder(req.body || {});
    if (!result.ok) {
      return res.status(result.status).json({
        success: false,
        error: result.error,
        ...(result.code !== undefined ? { code: result.code } : {}),
      });
    }
    return res.json({ success: true, data: result.data });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/exchange/cancel', async (req, res) => {
  try {
    const {
      exchangeId = 'binance',
      apiKey,
      apiSecret,
      isTestnet = false,
      marketType = 'SPOT',
      spotBaseUrl,
      futuresBaseUrl,
      symbol,
      orderId,
    } = req.body || {};
    if (!apiKey || !apiSecret || !symbol || !orderId) {
      return res.status(400).json({ success: false, error: 'Missing required fields to cancel order.' });
    }
    const cleanSymbol = normalizeBinancePair(symbol);
    const isFuturesOrder = String(marketType).toUpperCase() === 'FUTURES';
    if (exchangeId === 'binance') {
      let baseUrl: string;
      try {
        baseUrl = isFuturesOrder
          ? resolveSafeExchangeBaseUrl(
              futuresBaseUrl,
              isTestnet ? 'https://testnet.binancefuture.com' : 'https://fapi.binance.com'
            )
          : resolveSafeExchangeBaseUrl(
              spotBaseUrl,
              isTestnet ? 'https://testnet.binance.vision' : 'https://api.binance.com'
            );
      } catch (e: any) {
        return res.status(400).json({ success: false, error: e?.message || 'Unsupported exchange endpoint host.' });
      }
      const qp = new URLSearchParams();
      qp.set('symbol', cleanSymbol);
      qp.set('orderId', String(orderId));
      const cancelResp = await signedBinanceRequest({
        baseUrl,
        path: isFuturesOrder ? '/fapi/v1/order' : '/api/v3/order',
        timePath: isFuturesOrder ? '/fapi/v1/time' : '/api/v3/time',
        method: 'DELETE',
        apiKey,
        apiSecret,
        queryParams: qp,
        timeoutMs: 5000,
      });
      if (!cancelResp.ok) {
        return res.status(400).json({ success: false, error: cancelResp.data?.msg || 'Cancel order failed' });
      }
      return res.json({ success: true, data: cancelResp.data });
    }
    return res.status(400).json({ success: false, error: 'Cancel endpoint currently supports Binance orders.' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Demo API Endpoints (For Users to test Demo API keys & code sandbox)
app.get('/api/v1/demo/ticker', (req, res) => {
  res.json({
    status: 'success',
    data: {
      symbol: 'BTC/USDT',
      bid: 73782.00,
      ask: 73786.50,
      last: 73785.12,
      high24h: 74996.01,
      low24h: 72727.27,
      volume24h: 1290200000,
      timestamp: Date.now()
    }
  });
});

app.get('/api/v1/demo/balance', (req, res) => {
  const authHeader = req.headers['x-api-key'] || req.headers['authorization'];
  res.json({
    status: 'success',
    apiKeyUsed: authHeader || 'auv_demo_7f8a91b2c3d4e5f6g7h8i9j0',
    balances: {
      USDT: { free: 32450.20, locked: 16070.25 },
      BTC: { free: 0.185, locked: 0.05 },
      ETH: { free: 2.45, locked: 0 },
      SOL: { free: 14.20, locked: 0 }
    }
  });
});

app.post('/api/v1/demo/order', (req, res) => {
  const { symbol, side, type, price, amount } = req.body;
  const orderId = 'ord_demo_' + Math.random().toString(36).substring(2, 9);
  const executionPrice = price || (symbol === 'ETH/USDT' ? 2063.57 : symbol === 'SOL/USDT' ? 83.48 : 73785.12);

  res.json({
    status: 'success',
    order: {
      orderId,
      symbol: symbol || 'BTC/USDT',
      side: side || 'BUY',
      type: type || 'MARKET',
      price: executionPrice,
      amount: amount || 0.05,
      executedQty: amount || 0.05,
      cumulativeQuoteQty: executionPrice * (amount || 0.05),
      status: 'FILLED',
      timestamp: new Date().toISOString()
    }
  });
});

// 3. Demo API Sandbox Code Executor
app.post('/api/v1/demo/execute-code', (req, res) => {
  const { code, language } = req.body;
  
  const outputLogs: string[] = [];
  outputLogs.push(`[SYSTEM] Initializing ${language === 'python' ? 'Python 3.11' : 'Node.js v20'} Sandbox Environment...`);
  outputLogs.push(`[AUTH] Authenticating demo API Key: auv_demo_7f8a91b... OK`);
  outputLogs.push(`[API] GET /api/v1/demo/ticker -> BTC/USDT Last: $88,450.25 (24h Change: +3.42%)`);

  if (code.includes('BUY') || code.includes('order') || code.includes('place_order')) {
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

function normalizeServerTelegramToken(rawInput: unknown): string {
  let token = typeof rawInput === 'string' ? rawInput.trim() : '';
  if (!token) return '';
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

function resolveServerTelegramToken(rawInput: unknown, allowScannerServerFallback: boolean = false): string {
  const direct = normalizeServerTelegramToken(rawInput);
  if (direct) return direct;
  if (allowScannerServerFallback) {
    return normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN);
  }
  return '';
}

function extractDetectedTelegramChats(updates: any[]): Array<{ chatId: string; label: string; type: string }> {
  const seen = new Set<string>();
  const chats: Array<{ chatId: string; label: string; type: string }> = [];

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
      u?.callback_query?.message?.chat,
    ];
    for (const chatObj of candidates) {
      if (!chatObj || chatObj.id === undefined || chatObj.id === null) continue;
      const cid = String(chatObj.id);
      if (seen.has(cid)) continue;
      seen.add(cid);
      const label =
        chatObj.title ||
        (chatObj.username ? `@${chatObj.username}` : '') ||
        [chatObj.first_name, chatObj.last_name].filter(Boolean).join(' ') ||
        cid;
      chats.push({
        chatId: cid,
        label,
        type: String(chatObj.type || 'private'),
      });
    }
  }

  // Always sort channels & supergroups before private DMs
  return chats.sort((a, b) => {
    const rank = (t: string) => (t === 'channel' ? 0 : t === 'supergroup' ? 1 : 2);
    return rank(a.type) - rank(b.type);
  });
}

function formatTelegramDeliveryError(rawDesc: string): string {
  const lower = (rawDesc || '').toLowerCase();
  if (lower.includes('chat not found')) {
    return 'Telegram says "chat not found": Open your bot in Telegram, press Start (/start), or verify your numeric Chat ID.';
  }
  if (lower.includes('bot was blocked') || lower.includes('user is deactivated') || lower.includes('forbidden')) {
    return 'Telegram bot cannot message this chat (blocked or not started). Open your bot in Telegram and send /start.';
  }
  if (lower.includes('unauthorized') || lower.includes('not found')) {
    return 'Invalid Telegram Bot Token (Unauthorized). Copy the exact token from @BotFather.';
  }
  return rawDesc || 'Telegram API returned an error. Please verify your Bot Token and Chat ID.';
}

// 4. Telegram Alert & Cloud Auto-Runner Endpoints
app.get('/api/scanner-bot/channel-status', async (_req, res) => {
  try {
    const serverToken = normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN);
    if (!serverToken || !serverToken.includes(':')) {
      return res.json({ success: true, serverTokenConfigured: false, chats: [] });
    }

    const allowed = encodeURIComponent(
      JSON.stringify(['message', 'channel_post', 'edited_channel_post', 'my_chat_member', 'chat_member'])
    );
    const [meRes, updRes] = await Promise.all([
      fetch(`https://api.telegram.org/bot${encodeURIComponent(serverToken)}/getMe`, {
        method: 'GET',
        signal: AbortSignal.timeout(6000),
      }),
      fetch(`https://api.telegram.org/bot${encodeURIComponent(serverToken)}/getUpdates?limit=25&allowed_updates=${allowed}`, {
        method: 'GET',
        signal: AbortSignal.timeout(6000),
      }),
    ]);

    const meData: any = await meRes.json().catch(() => null);
    const updData: any = await updRes.json().catch(() => null);

    if (!meRes.ok || !meData?.ok) {
      return res.json({
        success: false,
        serverTokenConfigured: false,
        error: formatTelegramDeliveryError(String(meData?.description || 'Invalid server bot token.')),
        chats: [],
      });
    }

    const updates: any[] = updRes.ok && updData?.ok && Array.isArray(updData.result) ? updData.result : [];
    const chats = extractDetectedTelegramChats(updates);
    const preferredChannel = chats.find((c) => c.type === 'channel' || c.type === 'supergroup') || null;

    return res.json({
      success: true,
      serverTokenConfigured: true,
      botUsername: String(meData.result?.username || ''),
      botName: String(meData.result?.first_name || ''),
      chats,
      detectedChannelId: preferredChannel?.chatId || '',
      detectedChannelLabel: preferredChannel?.label || '',
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      serverTokenConfigured: false,
      error: err?.message || 'Failed to verify server Telegram scanner bot status.',
      chats: [],
    });
  }
});

app.post('/api/telegram/send', async (req, res) => {
  try {
    const rawToken = resolveServerTelegramToken(
      req.body?.botToken,
      Boolean(req.body?.useServerScannerToken)
    );
    const rawChatId = typeof req.body?.chatId === 'string' || typeof req.body?.chatId === 'number'
      ? String(req.body.chatId).trim()
      : '';
    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

    if (!rawToken || !rawChatId || !rawMessage) {
      return res.status(400).json({ success: false, error: 'botToken, chatId, and message are required.' });
    }
    if (!rawToken.includes(':') || rawToken.length < 10) {
      return res.status(400).json({ success: false, error: 'Invalid Telegram Bot Token format (must look like 123456789:AAH...).' });
    }
    if (rawChatId.length < 2) {
      return res.status(400).json({ success: false, error: 'Invalid Telegram Chat ID or Channel ID.' });
    }
    if (rawMessage.length > 4096) {
      return res.status(400).json({ success: false, error: 'Telegram message exceeds 4096 character limit.' });
    }

    const url = `https://api.telegram.org/bot${encodeURIComponent(rawToken)}/sendMessage`;
    const tgRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: rawChatId,
        text: rawMessage,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(8000)
    });
    const tgData: any = await tgRes.json();
    if (tgRes.ok && tgData.ok) {
      return res.json({ success: true, result: tgData.result });
    }
    return res.status(400).json({
      success: false,
      error: formatTelegramDeliveryError(String(tgData?.description || ''))
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Telegram network delivery failed. Check outbound connection or token validity.'
    });
  }
});

app.post('/api/telegram/detect-chat', async (req, res) => {
  try {
    const rawToken = resolveServerTelegramToken(
      req.body?.botToken,
      Boolean(req.body?.useServerScannerToken)
    );
    if (!rawToken || !rawToken.includes(':') || rawToken.length < 10) {
      return res.status(400).json({ success: false, error: 'Valid Telegram Bot Token is required first.' });
    }

    const allowed = encodeURIComponent(
      JSON.stringify(['message', 'channel_post', 'edited_channel_post', 'my_chat_member', 'chat_member'])
    );
    const url = `https://api.telegram.org/bot${encodeURIComponent(rawToken)}/getUpdates?limit=25&allowed_updates=${allowed}`;
    const tgRes = await fetch(url, {
      method: 'GET',
      signal: AbortSignal.timeout(8000),
    });
    const tgData: any = await tgRes.json();
    if (!tgRes.ok || !tgData.ok) {
      return res.status(400).json({
        success: false,
        error: formatTelegramDeliveryError(String(tgData?.description || 'Could not verify Bot Token with Telegram API.')),
      });
    }

    const updates: any[] = Array.isArray(tgData.result) ? tgData.result : [];
    const chats = extractDetectedTelegramChats(updates);

    return res.json({ success: true, chats });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Failed to query Telegram updates.',
    });
  }
});

let cachedFirebaseWebApiKey: string | null = null;
function getFirebaseWebApiKey(): string {
  if (cachedFirebaseWebApiKey !== null) return cachedFirebaseWebApiKey;
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(cfgPath, 'utf-8');
    const parsed = JSON.parse(raw);
    const val = typeof parsed?.apiKey === 'string' ? parsed.apiKey.trim() : '';
    cachedFirebaseWebApiKey = val;
    return val;
  } catch {
    cachedFirebaseWebApiKey = '';
    return '';
  }
}

const verifiedIdTokenCache = new Map<string, { uid: string; emailVerified: boolean; expiresAt: number }>();

async function verifyFirebaseBearerToken(authHeader?: string): Promise<{ uid: string; emailVerified: boolean } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) return null;

  const tokenHash = crypto.createHash('sha256').update(idToken).digest('hex');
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
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!resp.ok) return null;
    const data: any = await resp.json();
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    if (!user?.localId) return null;
    const verified = { uid: String(user.localId), emailVerified: Boolean(user.emailVerified) };
    if (verifiedIdTokenCache.size > 500) verifiedIdTokenCache.clear();
    verifiedIdTokenCache.set(tokenHash, { ...verified, expiresAt: Date.now() + 60_000 });
    return verified;
  } catch {
    return null;
  }
}

const COMMUNITY_MEDIA_DIR = path.resolve(__dirname, 'data', 'community-media');
const COMMUNITY_MEDIA_MAX_BYTES = 25 * 1024 * 1024;
const COMMUNITY_MEDIA_ID_RE = /^cm_[0-9]+_[a-f0-9]+\.(png|jpe?g|webp|gif|mp4|webm|mov|m4v|pdf)$/i;

const EXTENSION_MIME_MAP: Record<string, { mime: string; kind: 'IMAGE' | 'VIDEO' | 'PDF' }> = {
  png: { mime: 'image/png', kind: 'IMAGE' },
  jpg: { mime: 'image/jpeg', kind: 'IMAGE' },
  jpeg: { mime: 'image/jpeg', kind: 'IMAGE' },
  webp: { mime: 'image/webp', kind: 'IMAGE' },
  gif: { mime: 'image/gif', kind: 'IMAGE' },
  mp4: { mime: 'video/mp4', kind: 'VIDEO' },
  webm: { mime: 'video/webm', kind: 'VIDEO' },
  mov: { mime: 'video/quicktime', kind: 'VIDEO' },
  m4v: { mime: 'video/x-m4v', kind: 'VIDEO' },
  pdf: { mime: 'application/pdf', kind: 'PDF' },
};

const MIME_EXTENSION_FALLBACK: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-m4v': 'm4v',
  'application/pdf': 'pdf',
};

function resolveSafeMediaExt(originalName: string, contentTypeHeader: string): string | null {
  const cleanMime = contentTypeHeader.split(';')[0].trim().toLowerCase();
  const match = originalName.toLowerCase().match(/\.([a-z0-9]+)$/);
  const extFromName = match?.[1] || '';
  if (extFromName && EXTENSION_MIME_MAP[extFromName]) {
    return extFromName;
  }
  if (cleanMime && MIME_EXTENSION_FALLBACK[cleanMime]) {
    return MIME_EXTENSION_FALLBACK[cleanMime];
  }
  return null;
}

app.post(
  '/api/community/media',
  express.raw({ type: '*/*', limit: '26mb' }),
  async (req, res) => {
    try {
      const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
      if (!authUser) {
        return res.status(401).json({ success: false, error: 'Authentication required to upload media.' });
      }
      if (!authUser.emailVerified) {
        return res.status(403).json({ success: false, error: 'Verified email required to upload media.' });
      }

      const rawBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (rawBuf.length === 0) {
        return res.status(400).json({ success: false, error: 'Empty file payload.' });
      }
      if (rawBuf.length > COMMUNITY_MEDIA_MAX_BYTES) {
        return res.status(413).json({ success: false, error: 'File exceeds the 25 MB limit.' });
      }

      let rawFileName = 'attachment';
      const headerName = typeof req.headers['x-file-name'] === 'string' ? req.headers['x-file-name'] : '';
      if (headerName) {
        try {
          rawFileName = decodeURIComponent(headerName);
        } catch {
          rawFileName = headerName;
        }
      }
      const safeDisplayName = path.basename(rawFileName).replace(/[^\w.\-\s()]/g, '_').slice(0, 140) || 'attachment';
      const contentType = typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : '';
      const ext = resolveSafeMediaExt(safeDisplayName, contentType);
      if (!ext || !EXTENSION_MIME_MAP[ext]) {
        return res.status(400).json({
          success: false,
          error: 'Only PNG, JPG, WEBP, GIF, MP4, WEBM, MOV, M4V, and PDF files are allowed.',
        });
      }

      const info = EXTENSION_MIME_MAP[ext];
      const mediaId = `cm_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
      await fs.promises.mkdir(COMMUNITY_MEDIA_DIR, { recursive: true });

      const targetPath = path.resolve(COMMUNITY_MEDIA_DIR, mediaId);
      if (!targetPath.startsWith(COMMUNITY_MEDIA_DIR + path.sep)) {
        return res.status(400).json({ success: false, error: 'Invalid target path.' });
      }

      await fs.promises.writeFile(targetPath, rawBuf);

      return res.json({
        success: true,
        mediaId,
        url: `/api/community/media/${mediaId}`,
        name: safeDisplayName,
        mimeType: info.mime,
        kind: info.kind,
        sizeBytes: rawBuf.length,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Community media upload failed.',
      });
    }
  }
);

app.get('/api/community/media/:mediaId', async (req, res) => {
  try {
    const rawId = String(req.params.mediaId || '').trim();
    if (!COMMUNITY_MEDIA_ID_RE.test(rawId)) {
      return res.status(400).json({ success: false, error: 'Invalid media ID.' });
    }
    const ext = rawId.split('.').pop()?.toLowerCase() || '';
    const info = EXTENSION_MIME_MAP[ext];
    if (!info) {
      return res.status(400).json({ success: false, error: 'Unsupported media type.' });
    }

    const resolvedPath = path.resolve(COMMUNITY_MEDIA_DIR, rawId);
    if (!resolvedPath.startsWith(COMMUNITY_MEDIA_DIR + path.sep)) {
      return res.status(403).json({ success: false, error: 'Forbidden path.' });
    }

    const exists = await fs.promises
      .access(resolvedPath, fs.constants.R_OK)
      .then(() => true)
      .catch(() => false);
    if (!exists) {
      return res.status(404).json({ success: false, error: 'Media file not found.' });
    }

    const isDownload = req.query?.download === '1';
    res.setHeader('Content-Type', info.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Disposition', isDownload ? 'attachment' : 'inline');
    return res.sendFile(resolvedPath);
  } catch {
    return res.status(500).json({ success: false, error: 'Failed to serve media.' });
  }
});

async function sendServerTelegramHtmlAlert(
  botTokenRaw: string | undefined,
  chatIdRaw: string | undefined,
  htmlMessage: string
): Promise<boolean> {
  const token = normalizeServerTelegramToken(botTokenRaw);
  const chatId = typeof chatIdRaw === 'string' || typeof chatIdRaw === 'number' ? String(chatIdRaw).trim() : '';
  if (!token || !token.includes(':') || !chatId || !htmlMessage) return false;
  try {
    const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`;
    const tgRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlMessage.slice(0, 4096),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(7000),
    });
    const tgData: any = await tgRes.json().catch(() => ({}));
    return Boolean(tgRes.ok && tgData?.ok);
  } catch {
    return false;
  }
}

// 5. Real Authenticated Cloud Server Auto-Runner Engine (Continues Trading When Screen Off / Browser Closed)
const RUNNER_CACHE_DIR = path.resolve(__dirname, '.runner-cache');

function loadFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      if (typeof parsed?.projectId === 'string' && parsed.projectId.trim()) {
        return parsed.projectId.trim();
      }
    }
  } catch {
    // fallback below
  }
  return process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0743828830';
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
let firebaseCertsCache: { expiresAt: number; certs: Record<string, string> } = {
  expiresAt: 0,
  certs: {},
};

async function getGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  if (Date.now() < firebaseCertsCache.expiresAt && Object.keys(firebaseCertsCache.certs).length > 0) {
    return firebaseCertsCache.certs;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(6000) }
  );
  if (!res.ok) {
    if (Object.keys(firebaseCertsCache.certs).length > 0) {
      return firebaseCertsCache.certs;
    }
    throw new Error(`Failed to fetch Firebase verification certs (HTTP ${res.status})`);
  }
  const certs: Record<string, string> = await res.json();
  const cacheHeader = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheHeader.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60_000, Number(maxAgeMatch[1]) * 1000) : 3_600_000;
  firebaseCertsCache = {
    expiresAt: Date.now() + ttlMs,
    certs,
  };
  return certs;
}

function decodeBase64UrlToBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const mod = padded.length % 4;
  const fixed = mod === 0 ? padded : padded + '='.repeat(4 - mod);
  return Buffer.from(fixed, 'base64');
}

async function verifyFirebaseIdTokenFromRequest(
  req: express.Request
): Promise<{ uid: string; email?: string } | null> {
  const authHeader = String(req.headers.authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 8192) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(decodeBase64UrlToBuffer(parts[0]).toString('utf-8'));
    const payload = JSON.parse(decodeBase64UrlToBuffer(parts[1]).toString('utf-8'));
    const signatureBuf = decodeBase64UrlToBuffer(parts[2]);

    if (header?.alg !== 'RS256' || typeof header?.kid !== 'string' || !header.kid) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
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
    if (typeof payload?.exp !== 'number' || payload.exp <= nowSec) {
      return null;
    }
    if (typeof payload?.iat !== 'number' || payload.iat > nowSec + 300) {
      return null;
    }
    if (typeof payload?.auth_time !== 'number' || payload.auth_time > nowSec + 300) {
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

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    if (!verifier.verify(pem, signatureBuf)) {
      return null;
    }

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : undefined,
    };
  } catch {
    return null;
  }
}

const serverRunnerSessions = new Map<string, ServerRunnerUserSession>();
const serverPendingRealBotIds = new Map<string, Set<string>>();
const serverSentTelegramKeys = new Map<string, number>();
const serverTickerHistoryCache = new Map<string, number[]>();
const serverChartAnalysisCache = new Map<string, { fetchedAt: number; analysis: RealMarketAnalysisResult }>();

function getRunnerSessionFilePath(uid: string): string {
  if (!isValidRunnerUid(uid)) {
    throw new Error('Invalid runner session UID');
  }
  const resolved = path.resolve(RUNNER_CACHE_DIR, `${uid}.json`);
  if (!resolved.startsWith(RUNNER_CACHE_DIR + path.sep)) {
    throw new Error('Invalid runner session path');
  }
  return resolved;
}

function hasServerExchangeCredentials(k: any): boolean {
  return Boolean(k && typeof k.apiKey === 'string' && k.apiKey.trim() && typeof k.apiSecret === 'string' && k.apiSecret.trim());
}

async function persistRunnerSessionToDisk(session: ServerRunnerUserSession): Promise<void> {
  try {
    await fs.promises.mkdir(RUNNER_CACHE_DIR, { recursive: true });
    const filePath = getRunnerSessionFilePath(session.uid);
    const sanitized = sanitizeSessionForDisk(session);
    await fs.promises.writeFile(filePath, JSON.stringify(sanitized), 'utf-8');
  } catch {
    // Non-fatal disk cache write failure
  }
}

function loadRunnerSessionsFromDisk(): void {
  try {
    if (!fs.existsSync(RUNNER_CACHE_DIR)) return;
    const files = fs.readdirSync(RUNNER_CACHE_DIR);
    for (const fileName of files) {
      if (!fileName.endsWith('.json')) continue;
      const uid = fileName.slice(0, -5);
      if (!isValidRunnerUid(uid)) continue;
      try {
        const filePath = getRunnerSessionFilePath(uid);
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || parsed.uid !== uid) continue;
        const restored: ServerRunnerUserSession = {
          uid,
          enabled: parsed.enabled !== false,
          forceAlwaysServer: Boolean(parsed.forceAlwaysServer),
          autoTradeEnabled: parsed.autoTradeEnabled !== false,
          clientVisible: false,
          lastClientHeartbeatAt: Number(parsed.lastClientSyncAt || 0),
          lastClientSyncAt: Number(parsed.lastClientSyncAt || 0),
          bots: Array.isArray(parsed.bots) ? parsed.bots : [],
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          profile: parsed.profile || ({} as UserProfile),
          exchangeKeys: [],
          serverRevision: Number(parsed.serverRevision || 1),
          serverTickCount: Number(parsed.serverTickCount || 0),
          serverTradesExecuted: Number(parsed.serverTradesExecuted || 0),
          lastExecutedAt: typeof parsed.lastExecutedAt === 'string' ? parsed.lastExecutedAt : undefined,
          recentServerEvents: Array.isArray(parsed.recentServerEvents) ? parsed.recentServerEvents : [],
        };
        serverRunnerSessions.set(uid, restored);
      } catch {
        // skip corrupted cache file
      }
    }
  } catch {
    // ignore startup restore error
  }
}

loadRunnerSessionsFromDisk();

async function fetchServerRunnerLiveTickersAndAnalysis(
  sessionsToRun: ServerRunnerUserSession[]
): Promise<{
  tickers: CryptoTicker[];
  chartAnalysisByKey: Map<string, RealMarketAnalysisResult>;
}> {
  const pairSet = new Set<string>();
  const futuresPairSet = new Set<string>();
  const spotPairSet = new Set<string>();

  for (const s of sessionsToRun) {
    for (const b of s.bots || []) {
      if (b?.status === 'RUNNING' && b.pair) {
        pairSet.add(b.pair);
        if (b.strategy === 'FUTURES_GRID') futuresPairSet.add(b.pair);
        else spotPairSet.add(b.pair);
      }
    }
  }

  const chartAnalysisByKey = new Map<string, RealMarketAnalysisResult>();
  if (pairSet.size === 0) {
    return { tickers: [], chartAnalysisByKey };
  }

  const { spotMap, futMap } = await getCombinedBinanceTickerMaps();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const tickers: CryptoTicker[] = [];

  for (const pair of pairSet) {
    const cleanSym = normalizeBinancePair(pair);
    const raw = (futuresPairSet.has(pair) ? futMap.get(cleanSym) || spotMap.get(cleanSym) : spotMap.get(cleanSym) || futMap.get(cleanSym));
    if (!raw) continue;
    const price = parseFloat(raw.lastPrice || raw.weightedAvgPrice || '0');
    if (!Number.isFinite(price) || price <= 0) continue;

    const prevHist = serverTickerHistoryCache.get(pair) || [];
    const nextHist =
      prevHist.length === 0 || Math.abs(prevHist[prevHist.length - 1] - price) / price > 0.00001
        ? [...prevHist, price].slice(-36)
        : prevHist;
    serverTickerHistoryCache.set(pair, nextHist);

    const changePct = parseFloat(raw.priceChangePercent || '0');
    const quoteVol = parseFloat(raw.quoteVolume || '0');
    const [baseAssetPart, quoteAssetPart] = pair.split('/');

    tickers.push({
      symbol: pair,
      name: baseAssetPart || cleanSym,
      price,
      change24h: Number.isFinite(changePct) ? changePct : 0,
      volume24h: Number.isFinite(quoteVol) ? quoteVol : 0,
      high24h: parseFloat(raw.highPrice || String(price)),
      low24h: parseFloat(raw.lowPrice || String(price)),
      sparkline: nextHist.length >= 2 ? nextHist : [price * 0.999, price],
      baseAsset: (baseAssetPart || cleanSym.replace(/USDT$/, '')).toUpperCase(),
      quoteAsset: (quoteAssetPart || 'USDT').toUpperCase(),
      timestamp: nowMs,
      updatedAt: nowIso,
      source: 'BINANCE_LIVE',
      isSynthetic: false,
    });
  }

  const klineTasks: Array<{ pair: string; isFutures: boolean; cacheKey: string }> = [];
  for (const p of spotPairSet) klineTasks.push({ pair: p, isFutures: false, cacheKey: p });
  for (const p of futuresPairSet) klineTasks.push({ pair: p, isFutures: true, cacheKey: `${p}:FUTURES` });

  await Promise.allSettled(
    klineTasks.slice(0, 8).map(async (item) => {
      const existing = serverChartAnalysisCache.get(item.cacheKey);
      if (existing && nowMs - existing.fetchedAt < 60_000) {
        chartAnalysisByKey.set(item.cacheKey, existing.analysis);
        return;
      }
      const cleanSym = normalizeBinancePair(item.pair);
      const url = item.isFutures
        ? `https://fapi.binance.com/fapi/v1/klines?symbol=${cleanSym}&interval=15m&limit=60`
        : `https://api.binance.com/api/v3/klines?symbol=${cleanSym}&interval=15m&limit=60`;
      const r = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!r.ok) return;
      const rawKlines: any[] = await r.json().catch(() => []);
      if (!Array.isArray(rawKlines) || rawKlines.length < 15) return;
      const candles: Candle[] = rawKlines.map((k: any[]) => ({
        timestamp: Number(k[0]),
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5]),
      }));
      const analysis = analyzeRealMarket({
        symbol: item.pair,
        timeframe: '15m',
        candles,
      });
      serverChartAnalysisCache.set(item.cacheKey, { fetchedAt: Date.now(), analysis });
      chartAnalysisByKey.set(item.cacheKey, analysis);
    })
  );

  return { tickers, chartAnalysisByKey };
}

async function dispatchServerPendingRealOrder(
  uid: string,
  item: PendingServerRealDispatch
): Promise<void> {
  const pendingSet = serverPendingRealBotIds.get(uid) || new Set<string>();
  if (pendingSet.has(item.bot.id)) return;
  pendingSet.add(item.bot.id);
  serverPendingRealBotIds.set(uid, pendingSet);

  try {
    const confirmedOrders: Order[] = [];
    for (const ord of item.executedOrders) {
      const isFuturesClose =
        item.marketType === 'FUTURES' &&
        ord.outcome !== 'OPEN' &&
        ord.outcome !== 'ENTRY';
      const posSide: 'LONG' | 'SHORT' | undefined =
        item.marketType === 'FUTURES'
          ? ((isFuturesClose
              ? item.bot.futuresPosition?.side
              : ord.side === 'BUY'
              ? 'LONG'
              : 'SHORT') || 'LONG')
          : undefined;
      const exchRes = await executeServerExchangeOrder({
        exchangeId: item.exchangeKey.exchangeId,
        apiKey: item.exchangeKey.apiKey,
        apiSecret: item.exchangeKey.apiSecret,
        isTestnet: item.exchangeKey.isTestnet,
        marketType: item.marketType,
        symbol: ord.symbol,
        side: ord.side,
        type: 'MARKET',
        quantity: ord.amount,
        price: ord.price,
        leverage: item.marketType === 'FUTURES' ? (item.bot.config.leverage || 3) : undefined,
        marginType: item.marketType === 'FUTURES' ? (item.bot.config.marginType || 'ISOLATED') : undefined,
        reduceOnly: isFuturesClose,
        positionSide: posSide,
      });

      if (!exchRes.ok || !exchRes.data) {
        throw new Error(exchRes.error || 'Server exchange order rejected');
      }
      const fillData = exchRes.data;
      const actualPx = fillData.executedPrice > 0 ? fillData.executedPrice : ord.price;
      const actualQty = fillData.executedQty > 0 ? fillData.executedQty : ord.amount;
      confirmedOrders.push({
        ...ord,
        mode: item.botMode,
        isDemo: item.botMode !== 'LIVE',
        price: actualPx,
        amount: actualQty,
        total: roundDec(actualPx * actualQty, 2),
        fee: fillData.fee > 0 ? roundDec(fillData.fee, 8) : ord.fee,
        exchangeOrderId: fillData.exchangeOrderId,
        executionVenue: fillData.executionVenue,
        reason: `${ord.reason || ord.side} · ${fillData.executionVenue} #${fillData.exchangeOrderId}`,
      });
    }

    const latestSession = serverRunnerSessions.get(uid);
    if (!latestSession) return;

    const exchNowIso = new Date().toISOString();
    const firstConfirmed = confirmedOrders[0];
    const venueTag =
      firstConfirmed?.executionVenue ||
      `${item.exchangeKey.exchangeId.toUpperCase()} ${item.marketType}`;
    const exchLog = {
      id: `l_srv_ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: exchNowIso,
      level: 'SUCCESS' as const,
      message: `☁️🌐 [${venueTag}] Server Executed ${firstConfirmed?.side} #${firstConfirmed?.exchangeOrderId} @ $${firstConfirmed?.price}`,
    };

    const isConfirmedFuturesEntry =
      Boolean(firstConfirmed) &&
      (firstConfirmed.outcome === 'OPEN' || firstConfirmed.outcome === 'ENTRY');

    const syncedBot: BotModel = {
      ...item.updatedBot,
      lastActivityAt: exchNowIso,
      openPosition:
        item.updatedBot.openPosition && firstConfirmed && item.marketType === 'SPOT'
          ? {
              ...item.updatedBot.openPosition,
              entryPrice: firstConfirmed.price,
              quantity: firstConfirmed.amount,
            }
          : item.updatedBot.openPosition,
      futuresPosition:
        item.updatedBot.futuresPosition && firstConfirmed && item.marketType === 'FUTURES' && isConfirmedFuturesEntry
          ? {
              ...item.updatedBot.futuresPosition,
              entryPrice: firstConfirmed.price,
              quantity: firstConfirmed.amount,
              initialQuantity: firstConfirmed.amount,
            }
          : item.updatedBot.futuresPosition,
      logs: [exchLog, ...(item.updatedBot.logs || [])].slice(0, 50),
    };

    const nextBots = latestSession.bots.map((b) => (b.id === item.bot.id ? syncedBot : b));
    const seen = new Set<string>();
    const nextOrders = [...confirmedOrders, ...item.canceledOrders, ...latestSession.orders]
      .filter((o) => {
        if (!o?.id || seen.has(o.id)) return false;
        seen.add(o.id);
        return true;
      })
      .slice(0, 350);

    let nextProfile = { ...latestSession.profile };
    if (item.marketType === 'SPOT' && item.updatedWallet) {
      const avail = roundDec(item.updatedWallet.availableUsdt, 2);
      nextProfile = {
        ...nextProfile,
        demoBalance: item.botMode === 'DEMO' ? avail : nextProfile.demoBalance,
        liveBalance: item.botMode === 'LIVE' ? avail : nextProfile.liveBalance,
        wallets: {
          ...(nextProfile.wallets || {}),
          [item.botMode]: item.updatedWallet,
        },
        spotHoldings: {
          ...(nextProfile.spotHoldings || {}),
          [item.botMode]: item.updatedWallet.holdings,
        },
      };
    } else if (item.marketType === 'FUTURES' && typeof item.updatedFuturesMargin === 'number') {
      const avail = roundDec(item.updatedFuturesMargin, 2);
      const curWallet = ensureModeWallet(nextProfile, item.botMode, nextBots, nextOrders);
      const nextWallet: WalletAccount = {
        ...curWallet,
        availableUsdt: avail,
        totalCash: roundDec(avail + (curWallet.reservedUsdt || 0), 2),
        updatedAt: exchNowIso,
      };
      nextProfile = {
        ...nextProfile,
        demoBalance: item.botMode === 'DEMO' ? avail : nextProfile.demoBalance,
        liveBalance: item.botMode === 'LIVE' ? avail : nextProfile.liveBalance,
        wallets: {
          ...(nextProfile.wallets || {}),
          [item.botMode]: nextWallet,
        },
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
      fallbackMode: item.botMode,
    });
    const finalBots = reconciled.bots;
    nextProfile.dailyLossProtection = reconciled.protection;

    const newEvents: ServerRunnerEventLog[] = confirmedOrders.map((execOrd) => ({
      id: `srv_evt_${execOrd.id}`,
      timestamp: execOrd.timestamp || exchNowIso,
      summary: `[${item.botMode} ${item.marketType}] ${item.bot.name}: ${execOrd.side} ${execOrd.symbol} @ $${execOrd.price} (#${execOrd.exchangeOrderId})`,
    }));
    if (reconciled.trippedNow || reconciled.pausedCount > 0) {
      const cbReason =
        reconciled.tripReason ||
        reconciled.protection.trippedReason ||
        `Daily loss limit reached (${reconciled.protection.currentDayLosses}/${reconciled.protection.maxLossesPerDay})`;
      newEvents.unshift({
        id: `srv_cb_ex_${Date.now()}`,
        timestamp: exchNowIso,
        summary: `🛑 [SERVER CIRCUIT BREAKER] Paused ${reconciled.pausedCount} bot(s): ${cbReason}`,
      });
    }

    const updatedSession: ServerRunnerUserSession = {
      ...latestSession,
      bots: finalBots,
      orders: nextOrders,
      profile: nextProfile,
      serverRevision: latestSession.serverRevision + 1,
      serverTradesExecuted: latestSession.serverTradesExecuted + confirmedOrders.length,
      lastExecutedAt: exchNowIso,
      recentServerEvents: [...newEvents, ...latestSession.recentServerEvents].slice(0, 20),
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
          language: nextProfile.language || 'en',
        });
        await sendServerTelegramHtmlAlert(notifs.telegramBotToken, notifs.telegramChatId, htmlMsg);
      }
      if (reconciled.trippedNow || reconciled.pausedCount > 0) {
        const cbReason =
          reconciled.tripReason ||
          reconciled.protection.trippedReason ||
          `Daily loss limit reached (${reconciled.protection.currentDayLosses}/${reconciled.protection.maxLossesPerDay})`;
        const cbHtml = formatBotStoppedTelegramMessage({
          trigger: 'CIRCUIT_BREAKER',
          mode: reconciled.pausedModes[0] || item.botMode,
          pausedCount: reconciled.pausedCount,
          reason: cbReason,
          language: nextProfile.language || 'en',
        });
        await sendServerTelegramHtmlAlert(notifs.telegramBotToken, notifs.telegramChatId, cbHtml);
      }
    }
  } catch (err: any) {
    const latestSession = serverRunnerSessions.get(uid);
    if (!latestSession) return;
    const errNowIso = new Date().toISOString();
    const errLog = {
      id: `l_srv_ex_err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: errNowIso,
      level: 'WARN' as const,
      message: `⚠️ [SERVER ${item.botMode} ${item.marketType} REJECTED] ${err?.message || 'Exchange order rejected'}`,
    };
    const nextBots = latestSession.bots.map((b) =>
      b.id === item.bot.id ? { ...b, lastActivityAt: errNowIso, logs: [errLog, ...(b.logs || [])].slice(0, 50) } : b
    );
    const updatedSession: ServerRunnerUserSession = {
      ...latestSession,
      bots: nextBots,
      serverRevision: latestSession.serverRevision + 1,
      recentServerEvents: [
        {
          id: `srv_err_${Date.now()}`,
          timestamp: errNowIso,
          summary: `Exchange error on ${item.bot.name}: ${err?.message || 'Rejected'}`,
        },
        ...latestSession.recentServerEvents,
      ].slice(0, 20),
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

let serverTickCount = 0;
const serverStartTime = Date.now();
let isRunnerTickInFlight = false;

async function runCloudServerAutoRunnerCycle(): Promise<void> {
  serverTickCount += 1;
  if (isRunnerTickInFlight) return;

  const nowMs = Date.now();
  const evaluatingSessions = Array.from(serverRunnerSessions.values()).filter((s) =>
    shouldServerEvaluateUser(s, nowMs)
  );
  if (evaluatingSessions.length === 0) return;

  isRunnerTickInFlight = true;
  try {
    const { tickers, chartAnalysisByKey } = await fetchServerRunnerLiveTickersAndAnalysis(evaluatingSessions);
    if (tickers.length === 0) return;

    for (const session of evaluatingSessions) {
      const pendingSet = serverPendingRealBotIds.get(session.uid) || new Set<string>();
      const res = evaluateServerUserTick({
        session,
        tickers,
        chartAnalysisByKey,
        pendingBotIds: pendingSet,
        nowMs: Date.now(),
      });

      serverRunnerSessions.set(session.uid, res.updatedSession);

      if (res.changed) {
        await persistRunnerSessionToDisk(res.updatedSession);
      }

      if (res.telegramAlerts.length > 0) {
        const notifs = res.updatedSession.profile?.notifications;
        if (notifs?.telegramEnabled !== false && notifs?.telegramBotToken && notifs?.telegramChatId) {
          for (const alert of res.telegramAlerts) {
            const canSendEvent =
              alert.eventType === 'TRADE'
                ? notifs.tradeExecuted !== false
                : alert.eventType === 'STOP_LOSS'
                ? notifs.stopLossTriggered !== false
                : notifs.botErrorAlert !== false;
            if (!canSendEvent) continue;

            const lastSent = serverSentTelegramKeys.get(alert.dedupeKey);
            if (lastSent && Date.now() - lastSent < 15 * 60_000) continue;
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
    // Non-fatal background tick error
  } finally {
    isRunnerTickInFlight = false;
  }
}

setInterval(() => {
  void runCloudServerAutoRunnerCycle();
}, 10_000);

app.get('/api/runner/status', async (req, res) => {
  const uptimeSeconds = Math.floor((Date.now() - serverStartTime) / 1000);
  const nowMs = Date.now();
  let evaluatingUsersCount = 0;
  for (const s of serverRunnerSessions.values()) {
    if (shouldServerEvaluateUser(s, nowMs)) evaluatingUsersCount++;
  }

  let userRunner: Record<string, unknown> | undefined;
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
        recentServerEvents: sanitized.recentServerEvents,
      };
    }
  }

  res.json({
    success: true,
    status: 'ACTIVE',
    mode: 'CLOUD_SERVER_AUTORUNNER',
    uptimeSeconds,
    tickCount: serverTickCount,
    activeSessionsCount: serverRunnerSessions.size,
    evaluatingUsersCount,
    serverTimestamp: new Date().toISOString(),
    ...(userRunner ? { userRunner } : {}),
  });
});

app.get('/api/runner/state', async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  const existing = serverRunnerSessions.get(verified.uid);
  if (!existing) {
    return res.json({ success: true, hasSession: false });
  }
  return res.json({
    success: true,
    hasSession: true,
    state: sanitizeSessionForClient(existing, Date.now()),
  });
});

app.post('/api/runner/sync', async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }

  const body = req.body || {};
  const existing = serverRunnerSessions.get(verified.uid);
  const nowMs = Date.now();

  const knownServerRevision =
    typeof body.knownServerRevision === 'number' ? body.knownServerRevision : 0;
  const syncReason = String(body.syncReason || 'HEARTBEAT');

  if (
    existing &&
    syncReason === 'HEARTBEAT' &&
    knownServerRevision < existing.serverRevision
  ) {
    const updatedHeartbeat: ServerRunnerUserSession = {
      ...existing,
      clientVisible: typeof body.clientVisible === 'boolean' ? body.clientVisible : existing.clientVisible,
      lastClientHeartbeatAt: nowMs,
      ...(Array.isArray(body.exchangeKeys) && body.exchangeKeys.length > 0
        ? { exchangeKeys: body.exchangeKeys }
        : {}),
      ...(body.profile?.notifications?.telegramBotToken
        ? {
            profile: {
              ...existing.profile,
              notifications: {
                ...existing.profile.notifications,
                telegramBotToken: body.profile.notifications.telegramBotToken,
                telegramChatId: body.profile.notifications.telegramChatId || existing.profile.notifications?.telegramChatId,
                telegramEnabled: body.profile.notifications.telegramEnabled ?? existing.profile.notifications?.telegramEnabled,
              },
            },
          }
        : {}),
    };
    serverRunnerSessions.set(verified.uid, updatedHeartbeat);
    const sanitized = sanitizeSessionForClient(updatedHeartbeat, nowMs);
    return res.json({
      success: true,
      serverRevision: updatedHeartbeat.serverRevision,
      needsClientPull: true,
      modeStatus: sanitized.modeStatus,
    });
  }

  const incomingBots = Array.isArray(body.bots) ? (body.bots as BotModel[]).slice(0, 80) : (existing?.bots || []);
  const incomingOrders = Array.isArray(body.orders) ? (body.orders as Order[]).slice(0, 350) : (existing?.orders || []);
  const incomingProfile: UserProfile =
    body.profile && typeof body.profile === 'object'
      ? (body.profile as UserProfile)
      : (existing?.profile || ({} as UserProfile));
  const incomingExchangeKeys = Array.isArray(body.exchangeKeys)
    ? (body.exchangeKeys as ExchangeKeyConfig[])
    : (existing?.exchangeKeys || []);

  const enabled =
    typeof body.enabled === 'boolean'
      ? body.enabled
      : typeof incomingProfile?.serverAutoRunEnabled === 'boolean'
      ? incomingProfile.serverAutoRunEnabled
      : (existing?.enabled ?? true);

  const forceAlwaysServer =
    typeof body.forceAlwaysServer === 'boolean'
      ? body.forceAlwaysServer
      : (existing?.forceAlwaysServer ?? false);

  const nextSession: ServerRunnerUserSession = {
    uid: verified.uid,
    enabled,
    forceAlwaysServer,
    autoTradeEnabled: typeof body.autoTradeEnabled === 'boolean' ? body.autoTradeEnabled : (existing?.autoTradeEnabled ?? true),
    clientVisible: typeof body.clientVisible === 'boolean' ? body.clientVisible : true,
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
    recentServerEvents: existing?.recentServerEvents || [],
  };

  serverRunnerSessions.set(verified.uid, nextSession);
  await persistRunnerSessionToDisk(nextSession);

  const sanitized = sanitizeSessionForClient(nextSession, nowMs);
  return res.json({
    success: true,
    serverRevision: nextSession.serverRevision,
    needsClientPull: false,
    modeStatus: sanitized.modeStatus,
  });
});

app.post('/api/runner/toggle', async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  const existing = serverRunnerSessions.get(verified.uid);
  const nowMs = Date.now();
  const base: ServerRunnerUserSession = existing || {
    uid: verified.uid,
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    clientVisible: true,
    lastClientHeartbeatAt: nowMs,
    lastClientSyncAt: nowMs,
    bots: [],
    orders: [],
    profile: {} as UserProfile,
    exchangeKeys: [],
    serverRevision: 1,
    serverTickCount: 0,
    serverTradesExecuted: 0,
    recentServerEvents: [],
  };

  const nextEnabled = typeof req.body?.enabled === 'boolean' ? req.body.enabled : base.enabled;
  const nextForceAlways =
    typeof req.body?.forceAlwaysServer === 'boolean'
      ? req.body.forceAlwaysServer
      : base.forceAlwaysServer;

  const updated: ServerRunnerUserSession = {
    ...base,
    enabled: nextEnabled,
    forceAlwaysServer: nextForceAlways,
    profile: {
      ...base.profile,
      serverAutoRunEnabled: nextEnabled,
    },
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
      recentServerEvents: sanitized.recentServerEvents,
    },
  });
});

app.post('/api/webhook/tradingview', async (req, res) => {
  try {
    const body = req.body || {};
    const secret = String(body.secret || req.query.secret || '').trim();
    const uid = String(body.uid || req.query.uid || '').trim();

    if (!secret && !uid) {
      return res.status(400).json({ success: false, error: 'Webhook secret or uid is required.' });
    }

    let targetSession: ServerRunnerUserSession | undefined = undefined;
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
      return res.status(403).json({ success: false, error: 'Invalid or unregistered TradingView webhook secret/UID.' });
    }

    const symbol = String(body.symbol || 'BTC/USDT').trim().toUpperCase();
    const side = String(body.side || 'BUY').trim().toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    const marketType = String(body.marketType || 'SPOT').trim().toUpperCase() === 'FUTURES' ? 'FUTURES' : 'SPOT';
    const mode = String(body.mode || 'PAPER').trim().toUpperCase() === 'LIVE' ? 'LIVE' : String(body.mode).toUpperCase() === 'DEMO' ? 'DEMO' : 'PAPER';
    const orderType = String(body.type || 'MARKET').trim().toUpperCase() === 'LIMIT' ? 'LIMIT' : 'MARKET';
    const quantity = Number(body.quantity || 0);
    const quoteOrderQty = Number(body.quoteOrderQty || 100);
    const price = Number(body.price || 0);

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const orderId = `ord_tv_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;

    const exchangeKey = mode !== 'PAPER' ? targetSession.exchangeKeys.find(k => hasServerExchangeCredentials(k) && (mode === 'DEMO' ? k.isTestnet : !k.isTestnet)) : null;

    if (exchangeKey && marketType === 'SPOT') {
      const exRes = await executeServerExchangeOrder({
        exchangeId: exchangeKey.exchangeId,
        apiKey: exchangeKey.apiKey,
        apiSecret: exchangeKey.apiSecret,
        isTestnet: exchangeKey.isTestnet,
        marketType: 'SPOT',
        symbol,
        side,
        type: orderType,
        quantity: quantity > 0 ? quantity : undefined,
        quoteOrderQty: quantity <= 0 ? quoteOrderQty : undefined,
        price: orderType === 'LIMIT' ? price : undefined,
      });
      if (!exRes.ok || !exRes.data) {
        return res.status(400).json({ success: false, error: exRes.error || 'Exchange webhook execution rejected' });
      }
      const fill = exRes.data;
      const newOrd: Order = {
        id: orderId,
        botId: 'tv_webhook',
        symbol,
        side,
        type: orderType === 'LIMIT' ? 'LIMIT' : 'MARKET',
        price: fill.executedPrice > 0 ? fill.executedPrice : price,
        amount: fill.executedQty > 0 ? fill.executedQty : (quantity > 0 ? quantity : 1),
        total: roundDec(fill.cummulativeQuoteQty > 0 ? fill.cummulativeQuoteQty : (fill.executedPrice * fill.executedQty), 2),
        fee: fill.fee,
        status: 'FILLED',
        timestamp: nowIso,
        isDemo: mode !== 'LIVE',
        mode,
        outcome: side === 'BUY' ? 'ENTRY' : 'WIN',
        reason: `TradingView Webhook Alert · ${fill.executionVenue} #${fill.exchangeOrderId}`,
        exchangeOrderId: fill.exchangeOrderId,
        executionVenue: fill.executionVenue,
      };

      targetSession.orders = [newOrd, ...targetSession.orders].slice(0, 350);
      targetSession.serverRevision += 1;
      targetSession.serverTradesExecuted += 1;
      targetSession.lastExecutedAt = nowIso;
      targetSession.recentServerEvents = [
        {
          id: `srv_tv_${nowMs}`,
          timestamp: nowIso,
          summary: `TradingView Webhook [${mode} SPOT]: ${side} ${symbol} @ $${newOrd.price}`,
        },
        ...targetSession.recentServerEvents,
      ].slice(0, 20);

      serverRunnerSessions.set(targetSession.uid, targetSession);
      await persistRunnerSessionToDisk(targetSession);
      return res.json({ success: true, orderId, executedPrice: newOrd.price, venue: fill.executionVenue });
    }

    const estPrice = price > 0 ? price : 65000;
    const estQty = quantity > 0 ? quantity : roundDec(quoteOrderQty / estPrice, 6);
    const estTotal = roundDec(estPrice * estQty, 2);
    const fee = roundDec(estTotal * 0.001, 4);

    const paperOrd: Order = {
      id: orderId,
      botId: 'tv_webhook',
      symbol,
      side,
      type: orderType === 'LIMIT' ? 'LIMIT' : 'MARKET',
      price: estPrice,
      amount: estQty,
      total: estTotal,
      fee,
      status: 'FILLED',
      timestamp: nowIso,
      isDemo: mode !== 'LIVE',
      mode,
      outcome: side === 'BUY' ? 'ENTRY' : 'WIN',
      reason: `TradingView Webhook Alert (${mode})`,
      executionVenue: `AUVYQ_${mode}_SIMULATED`,
    };

    targetSession.orders = [paperOrd, ...targetSession.orders].slice(0, 350);
    targetSession.serverRevision += 1;
    targetSession.serverTradesExecuted += 1;
    targetSession.lastExecutedAt = nowIso;
    targetSession.recentServerEvents = [
      {
        id: `srv_tv_${nowMs}`,
        timestamp: nowIso,
        summary: `TradingView Webhook [${mode} PAPER]: ${side} ${symbol} @ $${estPrice}`,
      },
      ...targetSession.recentServerEvents,
    ].slice(0, 20);

    serverRunnerSessions.set(targetSession.uid, targetSession);
    await persistRunnerSessionToDisk(targetSession);

    const notifs = targetSession.profile?.notifications;
    if (notifs?.telegramEnabled !== false && notifs?.telegramBotToken && notifs?.telegramChatId) {
      const htmlMsg = `<b>🚨 TradingView Webhook Triggered</b>\nSymbol: <code>${symbol}</code>\nSide: <b>${side}</b>\nPrice: <code>$${estPrice}</code>\nMode: <code>${mode}</code>`;
      await sendServerTelegramHtmlAlert(notifs.telegramBotToken, notifs.telegramChatId, htmlMsg);
    }

    return res.json({ success: true, orderId, executedPrice: estPrice, venue: `AUVYQ_${mode}_SIMULATED` });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Webhook processing failed' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const devNoStoreHeaders = {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    };

    app.use((req, res, next) => {
      if (
        req.path === '/sw.js' ||
        req.path === '/dev-sw.js' ||
        req.path === '/manifest.webmanifest' ||
        req.path === '/registerSW.js'
      ) {
        res.set(devNoStoreHeaders);
      }
      next();
    });

    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, allowedHosts: true },
      appType: 'custom'
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code
          .replace('await wsTransport.connect(handlers);', 'return;')
          .replace(
            'ws.send(JSON.stringify(data));',
            'if (ws && ws.readyState === 1) ws.send(JSON.stringify(data));'
          );
        res
          .status(200)
          .set({ 'Content-Type': 'application/javascript; charset=utf-8', ...devNoStoreHeaders })
          .end(patched);
      } catch (e) {
        next(e);
      }
    });

    app.use(vite.middlewares);

    app.use('*', async (req, res, next) => {
      const url = req.originalUrl;
      try {
        const rawHtml = await fs.promises.readFile(path.resolve(__dirname, 'index.html'), 'utf-8');
        const template = await vite.transformIndexHtml(url, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html', ...devNoStoreHeaders }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const noStoreHeaders = {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    };
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders(res, filePath) {
          if (
            filePath.endsWith('.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.endsWith('registerSW.js')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (
        req.path.startsWith('/assets/') ||
        /\.(?:js|mjs|css|map|png|svg|ico|webp|woff2?)$/i.test(req.path)
      ) {
        res.status(404).end('Asset not found');
        return;
      }
      res.set(noStoreHeaders);
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AUVYQ Trading Bot server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
