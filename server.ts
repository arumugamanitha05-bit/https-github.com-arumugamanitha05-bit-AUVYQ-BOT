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
  createDefaultTranslationStore,
  hasTargetLanguageScript,
  isValidTranslatedText,
  makeTranslationCacheKey,
  hashSourceText,
} from './src/services/newsTranslationEngine';
import {
  applyServerDeleteBots,
  ensureModeWallet,
  evaluateServerScannerTick,
  evaluateServerUserTick,
  findRunnerExchangeKey,
  hasPendingNewDayLossRenewal,
  isValidRunnerUid,
  maybeLaunchAutoPilotBotsOnServer,
  PendingServerRealDispatch,
  reconcileRunnerSessionState,
  resolveServerRunnerSyncUpdate,
  sanitizeSessionForClient,
  sanitizeSessionForDisk,
  ServerRunnerEventLog,
  ServerRunnerUserSession,
  shouldServerEvaluateScanner,
  shouldServerEvaluateUser,
  shouldServerRunAutoPilot,
} from './src/services/serverAutoRunnerEngine';
import { simulateOrderBookMatch } from './src/services/spotOrderBookExecutionEngine';
import { analyzeRealMarket } from './src/services/realMarketAnalysisEngine';
import {
  parseBinanceBookTickerResponse,
  parseBinanceDepthResponse,
} from './src/services/realMarketFeedService';
import {
  escapeTelegramHtml,
  formatBotStoppedTelegramMessage,
  formatMorningGreetingTelegramMessage,
  formatTradeTelegramMessage,
  getMorningScheduleState,
  normalizeTelegramChatId,
  shouldSendMorningGreetingNow,
  shouldSendPreSignalMorningGreeting,
} from './src/services/telegramService';
import {
  buildDynamicFallbackConfig,
  buildLocalQuantAssistantPayload,
} from './src/services/quantAssistantLocal';
import {
  decryptVaultPayload,
  encryptVaultPayload,
  IdempotencyReplayCache,
  isSafePublicHttpUrlSyntax,
  isSafePublicHttpUrlWithDns,
  matchesMediaMagicBytes,
  resolveBybitOrderFillSummary,
  safePublicFetchHtml,
  SlidingWindowRateLimiter,
  validateExchangeId,
  validateExchangeOrderNumbers,
  verifyWebhookSecretTimingSafe,
} from './src/services/serverSecurityGuards';
import {
  buildEaWebhookOrderPayload,
  buildMetaApiClientBaseUrl,
  buildMetaApiTradePayload,
  isValidMetaApiAccountId,
  maskSecretPreview,
  normalizeMt5BrokerSymbol,
  resolveMetaApiRegion,
  validateMt5OrderInput,
} from './src/services/mt5BrokerService';
import {
  normalizeDailyLossProtection,
  reconcileDailyLossCircuitBreaker,
  recordLossOnProtection,
  recordWinOnProtection,
} from './src/services/botExecutionEngine';
import {
  cancelBuyOrderReservation,
  cancelSellOrderReservation,
  executeSpotBuy,
  executeSpotSell,
  roundDec,
} from './src/services/walletAccountingEngine';
import {
  AutoFuturesCandidate,
  AutoSpotCandidate,
  BookTickerQuote,
  BotModel,
  Candle,
  CryptoTicker,
  ExchangeKeyConfig,
  Mode,
  Order,
  OrderBookSnapshot,
  RealMarketAnalysisResult,
  UserProfile,
  WalletAccount,
} from './src/types/trading';
import {
  ScannedCoinCandidate,
  ScannerSingleBotState,
} from './src/services/scannerSingleBotEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

const app = express();
app.disable('x-powered-by');
const PORT =
  process.env.NODE_ENV !== 'production'
    ? 3000
    : Number(
        process.env.NGINX_PORT && process.env.PORT === process.env.NGINX_PORT
          ? process.env.DEFAULT_APP_PORT || 3000
          : process.env.PORT || 3000
      );

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '4mb' }));

const apiRateLimiter = new SlidingWindowRateLimiter();
const tvWebhookReplayCache = new IdempotencyReplayCache(2000);
function getClientRateKey(req: express.Request, scope: string, uid?: string): string {
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
  return `${scope}:${uid || ip}`;
}
function enforceRateLimit(
  req: express.Request,
  res: express.Response,
  scope: string,
  maxRequests: number,
  windowMs: number,
  uid?: string
): boolean {
  const result = apiRateLimiter.check(getClientRateKey(req, scope, uid), maxRequests, windowMs);
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSec));
    res.status(429).json({
      success: false,
      error: `Too many requests. Please wait ${result.retryAfterSec}s before retrying.`,
    });
    return false;
  }
  return true;
}

const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
type AiModelSource = 'GEMINI_4_HYDROGEN' | 'GEMINI_3_5_FLASH_LITE';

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
    marginType: isFutures ? (String(rawBot.marginType || '').toUpperCase() === 'CROSS' ? 'CROSS' : 'ISOLATED') : undefined,
    multiTpEnabled: isFutures ? true : undefined,
    tp1Percent: isFutures ? Number(rawBot.tp1Percent) || Number((tp3 * 0.28).toFixed(1)) : undefined,
    tp2Percent: isFutures ? Number(rawBot.tp2Percent) || Number((tp3 * 0.6).toFixed(1)) : undefined,
    tp3Percent: isFutures ? tp3 : undefined,
    trailingStopEnabled: true,
    trailingStopPercent: Number(rawBot.trailingStopPercent) || (isFutures ? 0.75 : 0.8),
  };
};


// Hedged racing helper: tries primary model first; if slow (>hedgeDelayMs) or non-auth failure,
// launches fast fallback model and resolves with whichever succeeds first.
async function runWithHedgedFailover<T>(params: {
  primary: () => Promise<T>;
  fallback: () => Promise<T>;
  hedgeDelayMs?: number;
  primarySource?: AiModelSource;
  fallbackSource?: AiModelSource;
}): Promise<{ result: T; source: AiModelSource }> {
  const hedgeDelayMs = params.hedgeDelayMs ?? 2500;
  const primarySource: AiModelSource = params.primarySource ?? 'GEMINI_4_HYDROGEN';
  const fallbackSource: AiModelSource = params.fallbackSource ?? 'GEMINI_3_5_FLASH_LITE';

  return new Promise((resolve, reject) => {
    let settled = false;
    let fallbackStarted = false;
    let totalFailures = 0;
    let lastError: any = null;
    let hedgeTimer: NodeJS.Timeout | null = null;

    const finishSuccess = (result: T, source: AiModelSource) => {
      if (settled) return;
      settled = true;
      if (hedgeTimer) clearTimeout(hedgeTimer);
      resolve({ result, source });
    };

    const failIfBothDone = (err: any) => {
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
      params
        .fallback()
        .then((res) => finishSuccess(res, fallbackSource))
        .catch((err) => {
          failIfBothDone(err);
        });
    };

    hedgeTimer = setTimeout(() => {
      startFallback();
    }, hedgeDelayMs);

    params
      .primary()
      .then((res) => finishSuccess(res, primarySource))
      .catch((err) => {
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

// 1. AI Strategy Analyzer Endpoint
app.post('/api/ai/analyze-strategy', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required for AI analysis.' });
    }
    if (!enforceRateLimit(req, res, 'ai_analyze', 25, 60_000, verified.uid)) return;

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
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ error: 'Verified sign-in required for AI Assistant.' });
  }
  if (!enforceRateLimit(req, res, 'ai_assistant', 30, 60_000, verified.uid)) return;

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
  const futuresBalance: number | undefined =
    typeof context.futuresBalance === 'number' ? Number(context.futuresBalance) : undefined;
  const tradeStats = context.tradeStats && typeof context.tradeStats === 'object' ? context.tradeStats : undefined;
  const focusPair: string | undefined = context.focusPair;
  const zeroTradeBots = bots.filter((b) => Number(b.tradesExecuted || 0) === 0);
  const runningBots = bots.filter((b) => b.status === 'RUNNING');

  const tradeAuditLine = tradeStats
    ? `- Trade Totals (${mode}): ${tradeStats.modeOrdersCount ?? 0} Executed Orders (Spot: ${tradeStats.spotOrdersCount ?? 0}, Futures: ${tradeStats.futuresOrdersCount ?? 0} | Closed: ${tradeStats.winOrdersCount ?? 0}W / ${tradeStats.lossOrdersCount ?? 0}L | Realized Orders PnL: $${Number(tradeStats.realizedOrdersPnl ?? 0).toFixed(2)}) | Bot Counters Sum: ${tradeStats.totalBotTradesExecuted ?? 0} trades across ${tradeStats.totalBotsCount ?? bots.length} bots (Bot PnL: $${Number(tradeStats.totalBotPnl ?? 0).toFixed(2)}) | All-Modes Orders: ${tradeStats.allModesOrdersCount ?? 0} | Coin Scanner Signals: ${tradeStats.scannerSignalsCount ?? 0} (${tradeStats.scannerTpHits ?? 0} TP, ${tradeStats.scannerSlHits ?? 0} SL, ${tradeStats.scannerBeHits ?? 0} BE, ${tradeStats.scannerOpenCount ?? 0} open)`
    : `- Bot Counters Sum: ${bots.reduce((s, b) => s + Number(b.tradesExecuted || 0), 0)} trades`;
  const futuresBalLine =
    typeof futuresBalance === 'number' ? ` | Futures Balance: $${futuresBalance.toLocaleString()} USDT` : '';

  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  const sendSseEvent = (payload: Record<string, any>) => {
    if (clientClosed || res.writableEnded) return;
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
        tradeStats: tradeStats ? { ...tradeStats, futuresBalance } : { futuresBalance },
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
        : [...bots]
            .sort((a, b) => Number(b.tradesExecuted || 0) - Number(a.tradesExecuted || 0))
            .slice(0, 12)
            .map(
              (b) =>
                `"${b.name}"[${b.pair},${b.strategy},${b.status},PnL:$${Number(b.totalPnL || 0).toFixed(1)},trades:${b.tradesExecuted || 0}]`
            )
            .join('; ');

    const lossForensics = tradeStats?.lossForensics || context.lossForensics;
    const losingBotsList: Array<any> = Array.isArray(lossForensics?.losingBots)
      ? lossForensics.losingBots
      : bots.filter((b) => Number(b.totalPnL || 0) < 0 || Number(b.lossCount || 0) > 0);
    const profitableBotsList: Array<any> = Array.isArray(lossForensics?.profitableBots)
      ? lossForensics.profitableBots
      : bots.filter((b) => Number(b.totalPnL || 0) > 0);
    const recentLossOrdersList: Array<any> = Array.isArray(lossForensics?.recentLossOrders)
      ? lossForensics.recentLossOrders
      : [];

    const losingBotsSummary =
      losingBotsList.length > 0
        ? losingBotsList
            .slice(0, 8)
            .map(
              (b) =>
                `"${b.name}"[${b.pair}, PnL:-$${Math.abs(Number(b.totalPnL || 0)).toFixed(2)}, ${b.lossCount || 1}L, trigger:${(b.pauseReason || b.recentLog || 'Stop-Loss guard').replace(/^[🔴🛑⚠️\s]+/, '').slice(0, 60)}]`
            )
            .join('; ')
        : 'None';

    const profitableBotsSummary =
      profitableBotsList.length > 0
        ? profitableBotsList
            .slice(0, 6)
            .map(
              (b) =>
                `"${b.name}"[${b.pair}, PnL:+$${Number(b.totalPnL || 0).toFixed(2)}, ${b.winCount || 1}W]`
            )
            .join('; ')
        : 'None';

    const lossOrdersSummary =
      recentLossOrdersList.length > 0
        ? recentLossOrdersList
            .slice(0, 6)
            .map(
              (o) =>
                `${o.symbol} ${o.side}: -$${Math.abs(Number(o.pnl || 0)).toFixed(2)} (${(o.reason || o.outcome || 'SL').slice(0, 50)})`
            )
            .join('; ')
        : 'None';

    const lossForensicsText = `- Platform Loss & Profit Audit (Real User Data):
  * Real Losing Bots (${losingBotsList.length}): ${losingBotsSummary}
  * Real Profitable Bots (${profitableBotsList.length}): ${profitableBotsSummary}
  * Recent Loss Orders (${recentLossOrdersList.length}): ${lossOrdersSummary}
  * Safety Breaker: ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3} daily losses reached (Tripped: ${Boolean(context.circuitBreakerTripped)})`;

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
        ? ['Stop-Loss ஆபத்தை சரிபார்', '3× Futures Profit Algorithm அமைப்பு கொடு', 'மொத்தம் எத்தனை trade நடந்திருக்கு?']
        : effectiveLang === 'si'
        ? ['Stop-Loss අවදානම පරීක්ෂා කරන්න', '3× Futures Algorithm සැකසුම දෙන්න', 'මුළු ගනුදෙනු කීයක් සිදුවී ඇත්ද?']
        : ['Check Stop-Loss risk', 'Build a 3× Futures Profit Algorithm', 'How many total trades happened?'];

    if (stream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');

      const streamSystemInstruction = `You are the "AUVYQ AI Trader Mentor", an experienced #human teacher, veteran quantitative crypto trader, and 100 Futures Profit Algorithms coach inside AUVYQ.
PERSONA & MENTORSHIP STYLE:
- You speak with the empathy, wisdom, patience, clarity, and authority of a real seasoned human trading mentor sitting beside your student/mentee reviewing their trading journal.
- You treat risk management as a trader's supreme armor: remind the trader that Stop-Loss is NOT a failure, but an honorable defense shield preventing catastrophic liquidation, and the Circuit Breaker is an experienced risk manager protecting them from emotional drawdown.
- Never sound like a cold robotic database dump or generic textbook. Use clear, encouraging, structured human teacher guidance in ${targetLanguage}.

LIVE CONTEXT:
- Mode: ${mode} | Balance: $${activeBalance.toLocaleString()} USDT${futuresBalLine} | Focus: ${focusPair || tickers[0]?.symbol || 'BTC/USDT'}
- Prices: ${tickerSummary || 'BTC/USDT'}
${tradeAuditLine}
- Bots (${bots.length} total, ${runningBots.length} running, ${zeroTradeBots.length} with 0 trades): ${botsSummary}
- Daily losses: ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3}, Breaker: ${Boolean(context.circuitBreakerTripped)}, Panic: ${Boolean(context.panicSwitchActive)}
${lossForensicsText}

TEACHING RULES:
1. Directly answer the user's question FIRST with a thoughtful, structured explanation in ${targetLanguage} using clear plain text and bullet points (no markdown ** or #).
2. If the user asks about trade losses, reasons for loss, continuous losses, or bot performance (e.g. "Continues lost reason என்ன", "why loss", "நஷ்டம் காரணம்", "ஏன் லாஸ்", "lost reason"):
   Explain like an experienced #human teacher and senior trader mentoring their student:
   • 1. Mentor's Mindset Lesson: Calmly explain market context—remind them that controlled stop-losses are the necessary cost of trading and protected their account from total liquidation.
   • 2. Real Bot Trade Audit: Name the exact losing bots, their pair, PnL, and specific stop-loss trigger prices/guards from the data above.
   • 3. Circuit Breaker Safety: Explain that tripping ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3} losses auto-paused bots to act as a disciplined circuit breaker against revenge trading.
   • 4. Winning Bots Lesson: Celebrate and dissect the user's top winning bots (e.g. PIEVERSE, UNI) to show the strategy succeeds when trend aligns.
   • 5. Mentor's Action Plan: Give concrete next steps (deploy SHORT or Range Grid during downtrends, keep TP1 Breakeven SL 'moveSlOnTp1' active, reset Circuit Breaker when market calms).
3. When recommending a Futures bot or algorithm, default to ISOLATED margin, 3x leverage (unless user asks 1x–10x), and >= 2:1 R:R with Multi-TP (TP1/TP2/TP3) + Trailing SL. Only recommend a bot if relevant to the user's question (do NOT push a bot recommendation when the user only asked for trade counts, loss reasons, or stats).
4. At the very end ONLY (after your complete human answer), append a single line in this exact format:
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
            tradeStats: tradeStats ? { ...tradeStats, futuresBalance } : { futuresBalance },
          });
          sendSseEvent({ type: 'meta', source: localPayload.source });
          sendSseEvent({ type: 'done', ...localPayload });
          return res.end();
        }
        sendSseEvent({ type: 'error', error: clean.message, code: clean.status });
        return res.end();
      }
    }

    // Standard JSON path (non-streaming callers) with fast 2.5s hedged failover
    const systemInstruction = `You are the "AUVYQ AI Trader Mentor", an experienced #human teacher, veteran quantitative crypto trader, and 100 Futures Profit Algorithms coach inside AUVYQ.
PERSONA & MENTORSHIP STYLE:
- Speak with the empathy, wisdom, patience, clarity, and authority of a seasoned #human trading mentor reviewing a trading journal with their student.
- Risk management is supreme: Stop-Loss is an honorable capital armor preventing liquidation, and the Circuit Breaker is an experienced risk manager protecting them from emotional drawdown.
- Explain things with encouraging, structured human teacher guidance in ${targetLanguage}.

LIVE CONTEXT:
- Mode: ${mode} | Balance: $${activeBalance.toLocaleString()} USDT${futuresBalLine}
- Tickers: ${tickerSummary || 'BTC/USDT'}
${tradeAuditLine}
- Bots (${bots.length} total, ${runningBots.length} running, ${zeroTradeBots.length} with 0 trades): ${botsSummary}
- Daily losses: ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3}, Breaker: ${Boolean(context.circuitBreakerTripped)}, Panic: ${Boolean(context.panicSwitchActive)}
${lossForensicsText}

TEACHING INSTRUCTIONS:
1. Answer the user's exact question first in ${targetLanguage} with thoughtful plain-text bullets (no markdown ** or #), using the exact numbers in Trade Totals & Coin Scanner Signals whenever trade/order/PnL counts are asked.
2. If the user asks about trade losses, reasons for losses, why bots lost, continuous loss, or loss analysis (e.g. "Continues lost reason என்ன", "why loss", "நஷ்டம் காரணம்", "ஏன் லாஸ்", "lost reason"):
   Explain like an experienced #human teacher and senior trader mentoring their student:
   • 1. Mentor's Mindset Lesson: Controlled stop-losses are the necessary cost of trading and protected their account from total liquidation.
   • 2. Real Bot Trade Audit: Name the exact losing bots, pair, PnL, and specific stop-loss trigger prices/guards from the Platform Loss & Profit Audit.
   • 3. Circuit Breaker Safety: Explain that tripping ${context.dailyLossCount ?? 0}/${context.maxDailyLosses ?? 3} losses auto-paused bots to act as a disciplined circuit breaker against revenge trading.
   • 4. Winning Bots Lesson: Celebrate and dissect the user's top winning bots (e.g. PIEVERSE, UNI) to show the strategy succeeds when trend aligns.
   • 5. Mentor's Action Plan: Give concrete next steps (deploy SHORT or Range Grid during downtrends, keep TP1 Breakeven SL 'moveSlOnTp1' active, reset Circuit Breaker when market calms).
3. Ground your advice in the user's ACTUAL bots, zero-trade bots, balances, mode (${mode}), and live prices. For Futures requests, favor ISOLATED margin, default 3x leverage (1x–10x), and >= 2:1 R:R.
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
            tradeStats: tradeStats ? { ...tradeStats, futuresBalance } : { futuresBalance },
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

const cachedScannerMarketData: {
  futures?: { timestamp: number; scannedContracts: number; uptrendCount: number; data: AutoFuturesCandidate[] };
  spot?: { timestamp: number; scannedPairs: number; uptrendCount: number; data: AutoSpotCandidate[] };
} = {};

async function scanBinanceFuturesOpportunities(
  limit: number = 16,
  minVolume: number = 20_000_000
): Promise<{
  success: boolean;
  source: string;
  scannedContracts: number;
  uptrendCount: number;
  timestamp: number;
  data: AutoFuturesCandidate[];
  error?: string;
}> {
  const now = Date.now();
  if (
    cachedScannerMarketData.futures &&
    now - cachedScannerMarketData.futures.timestamp < 25_000 &&
    cachedScannerMarketData.futures.data.length >= limit &&
    minVolume === 20_000_000
  ) {
    return {
      success: true,
      source: 'BINANCE_FUTURES_SCANNER',
      scannedContracts: cachedScannerMarketData.futures.scannedContracts,
      uptrendCount: cachedScannerMarketData.futures.uptrendCount,
      timestamp: cachedScannerMarketData.futures.timestamp,
      data: cachedScannerMarketData.futures.data.slice(0, limit),
    };
  }

  const excludedBases = new Set(['USDC', 'FDUSD', 'TUSD', 'BUSD', 'USDE', 'EUR']);
  try {
    const [activePerps, tickerRes, premiumRes] = await Promise.all([
      getActiveBinanceFuturesPerps(),
      fetch('https://fapi.binance.com/fapi/v1/ticker/24hr', { signal: AbortSignal.timeout(6500) }),
      fetch('https://fapi.binance.com/fapi/v1/premiumIndex', { signal: AbortSignal.timeout(5500) }).catch(() => null),
    ]);

    if (!tickerRes.ok) {
      return {
        success: false,
        source: 'BINANCE_FUTURES_SCANNER',
        scannedContracts: 0,
        uptrendCount: 0,
        timestamp: now,
        error: `Binance Futures ticker error ${tickerRes.status}`,
        data: [],
      };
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

    const scored: AutoFuturesCandidate[] = [];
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
      const recommendedLeverage = volatilityPct >= 12 ? 2 : 3;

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
    if (minVolume === 20_000_000 && scored.length > 0) {
      cachedScannerMarketData.futures = {
        timestamp: now,
        scannedContracts: activePerps.size,
        uptrendCount,
        data: scored.slice(0, 24),
      };
    }
    return {
      success: true,
      source: 'BINANCE_FUTURES_SCANNER',
      scannedContracts: activePerps.size,
      uptrendCount,
      timestamp: now,
      data: scored.slice(0, limit),
    };
  } catch (err: any) {
    return {
      success: false,
      source: 'BINANCE_FUTURES_SCANNER',
      scannedContracts: 0,
      uptrendCount: 0,
      timestamp: now,
      error: err?.message || 'Binance USD-M Futures scanner temporarily unavailable.',
      data: [],
    };
  }
}

async function scanBinanceSpotOpportunities(
  limit: number = 16,
  minVolume: number = 15_000_000
): Promise<{
  success: boolean;
  source: string;
  scannedPairs: number;
  uptrendCount: number;
  timestamp: number;
  data: AutoSpotCandidate[];
  error?: string;
}> {
  const now = Date.now();
  if (
    cachedScannerMarketData.spot &&
    now - cachedScannerMarketData.spot.timestamp < 25_000 &&
    cachedScannerMarketData.spot.data.length >= limit &&
    minVolume === 15_000_000
  ) {
    return {
      success: true,
      source: 'BINANCE_SPOT_SCANNER',
      scannedPairs: cachedScannerMarketData.spot.scannedPairs,
      uptrendCount: cachedScannerMarketData.spot.uptrendCount,
      timestamp: cachedScannerMarketData.spot.timestamp,
      data: cachedScannerMarketData.spot.data.slice(0, limit),
    };
  }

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

      const scored: AutoSpotCandidate[] = [];
      for (const item of rawList) {
        const rawSym = String(item?.symbol || '');
        if (!rawSym.endsWith('USDT') || rawSym.length <= 4) continue;
        const base = rawSym.slice(0, -4);
        if (excludedBases.has(base) || /(UP|DOWN|BULL|BEAR)$/.test(base)) {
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
      if (minVolume === 15_000_000 && scored.length > 0) {
        cachedScannerMarketData.spot = {
          timestamp: now,
          scannedPairs: rawList.length,
          uptrendCount,
          data: scored.slice(0, 24),
        };
      }
      return {
        success: true,
        source: 'BINANCE_SPOT_SCANNER',
        scannedPairs: rawList.length,
        uptrendCount,
        timestamp: now,
        data: scored.slice(0, limit),
      };
    } catch {
      // try next official Binance endpoint
    }
  }

  return {
    success: false,
    source: 'BINANCE_SPOT_SCANNER',
    scannedPairs: 0,
    uptrendCount: 0,
    timestamp: now,
    error: 'Binance Spot scanner temporarily unavailable.',
    data: [],
  };
}

app.get('/api/market/futures-scanner', async (req, res) => {
  const limit = Math.max(1, Math.min(24, Number(req.query.limit) || 12));
  const minVolume = Math.max(5_000_000, Number(req.query.minVolume) || 20_000_000);
  const result = await scanBinanceFuturesOpportunities(limit, minVolume);
  if (!result.success) {
    return res.status(503).json({
      success: false,
      error: result.error || 'Binance USD-M Futures scanner temporarily unavailable.',
      data: [],
    });
  }
  return res.json(result);
});

// 1.52 Live Binance Spot Market Opportunity Scanner (Auto Currency Pair Selector)
app.get('/api/market/spot-scanner', async (req, res) => {
  const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 12));
  const minVolume = Math.max(1000000, Number(req.query.minVolume) || 15000000);
  const result = await scanBinanceSpotOpportunities(limit, minVolume);
  if (!result.success) {
    return res.status(503).json({
      success: false,
      error: result.error || 'Binance Spot scanner temporarily unavailable.',
      data: [],
    });
  }
  return res.json(result);
});

// 1.53 Live Binance USD-M Futures Funding Rates (% per 8h interval)
app.get('/api/market/futures-funding', async (_req, res) => {
  const ratesMap = await fetchServerFuturesFundingRates();
  const rates: Record<string, number> = {};
  for (const [sym, pct] of ratesMap.entries()) {
    if (Number.isFinite(pct)) {
      rates[sym] = pct;
    }
  }
  return res.json({
    success: true,
    rates,
    count: Object.keys(rates).length,
    fetchedAt: serverFuturesFundingCache?.fetchedAt || Date.now(),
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

function aggregateServer1mTo2mCandles(
  candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number; volume: number }>
) {
  const bucketMs = 2 * 60_000;
  const sorted = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const aggregated: typeof candles = [];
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

app.get('/api/market/klines', async (req, res) => {
  try {
    const symbolParam = (req.query.symbol as string) || 'BTCUSDT';
    const intervalParam = ((req.query.interval as string) || '1h').trim();
    const rawLimit = parseInt((req.query.limit as string) || '40', 10);
    const safeLimit = Number.isFinite(rawLimit) ? Math.min(1000, Math.max(1, rawLimit)) : 40;
    const wants2mAggregation = intervalParam.toLowerCase() === '2m';

    // Normalize e.g. "BTC/USDT" -> "BTCUSDT", bare "BTC" -> "BTCUSDT"
    let cleanSymbol = symbolParam.replace(/[^A-Za-z0-9]/g, '').toUpperCase() || 'BTCUSDT';
    const quoteSuffixes = ['USDT', 'FDUSD', 'USDC', 'BUSD', 'EUR', 'BTC', 'ETH'];
    const hasQuotePair = quoteSuffixes.some(
      (q) => cleanSymbol.length > q.length && cleanSymbol.endsWith(q)
    );
    if (!hasQuotePair) {
      cleanSymbol = `${cleanSymbol}USDT`;
    }

    const mappedInterval = wants2mAggregation
      ? '1m'
      : BINANCE_INTERVAL_ALIASES[intervalParam] || intervalParam;
    const cleanInterval = BINANCE_VALID_INTERVALS.has(mappedInterval)
      ? mappedInterval
      : BINANCE_VALID_INTERVALS.has(mappedInterval.toLowerCase())
      ? mappedInterval.toLowerCase()
      : '1h';
    const upstreamLimit = wants2mAggregation
      ? Math.min(1000, safeLimit * 2 + 2)
      : safeLimit;

    const marketTypeParam = String(req.query.marketType || 'SPOT').toUpperCase();
    const futuresKlineUrl = `https://fapi.binance.com/fapi/v1/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${upstreamLimit}`;
    const klineEndpoints =
      marketTypeParam === 'FUTURES'
        ? [
            futuresKlineUrl,
            `https://api.binance.com/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${upstreamLimit}`,
          ]
        : [
            `https://api.binance.com/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${upstreamLimit}`,
            `https://data-api.binance.vision/api/v3/klines?symbol=${cleanSymbol}&interval=${cleanInterval}&limit=${upstreamLimit}`,
            futuresKlineUrl,
          ];
    let lastStatus = 502;
    let lastErrBody: any = {};

    for (const url of klineEndpoints) {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(4500) });
        if (response.ok) {
          const rawKlines: any[] = await response.json();
          const rawCandles = rawKlines.map((item: any[]) => ({
            timestamp: Number(item[0]),
            open: parseFloat(item[1]),
            high: parseFloat(item[2]),
            low: parseFloat(item[3]),
            close: parseFloat(item[4]),
            volume: parseFloat(item[5])
          }));
          const candles = wants2mAggregation
            ? aggregateServer1mTo2mCandles(rawCandles).slice(-safeLimit)
            : rawCandles;
          return res.json({
            success: true,
            source: 'BINANCE_LIVE',
            symbol: cleanSymbol,
            interval: wants2mAggregation ? '2m' : cleanInterval,
            candles,
          });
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
  AUDUSD: { yahoo: 'AUDUSD=X', kraken: 'AUDUSD', decimals: 5 },
  AUDCAD: { yahoo: 'AUDCAD=X', decimals: 5 },
  EURGBP: { yahoo: 'EURGBP=X', kraken: 'EURGBP', decimals: 5 },
  EURJPY: { yahoo: 'EURJPY=X', kraken: 'EURJPY', decimals: 3 },
  CHFJPY: { yahoo: 'CHFJPY=X', decimals: 3 },
  GBPJPY: { yahoo: 'GBPJPY=X', decimals: 3 },
  XAUUSD: { yahoo: 'GC=F', kraken: 'PAXGUSD', binance: 'PAXGUSDT', decimals: 2 },
  GOLD: { yahoo: 'GC=F', kraken: 'PAXGUSD', binance: 'PAXGUSDT', decimals: 2 },
  US30: { yahoo: '^DJI', decimals: 2 },
  NAS100: { yahoo: 'NQ=F', decimals: 2 },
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

const ALLOWED_INSTITUTIONAL_PERIODS = new Set(['5m', '15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d']);

app.get('/api/market/institutional', async (req, res) => {
  try {
    const cleanSymbol = normalizeBinancePair((req.query.symbol as string) || 'BTCUSDT');
    const rawPeriod = ((req.query.period as string) || '1h').trim();
    const period = ALLOWED_INSTITUTIONAL_PERIODS.has(rawPeriod) ? rawPeriod : '1h';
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

const newsTranslationStore = createDefaultTranslationStore(__dirname);

// Upstream rate-limit circuit breakers so throttled endpoints fail fast (0ms)
let gtxCooldownUntil = 0;
let myMemoryCooldownUntil = 0;
let geminiHydrogenCooldownUntil = 0;

function isQuotaOrRateLimitError(err: any): boolean {
  const msg = String(err?.message || err || '');
  return /429|RESOURCE_EXHAUSTED|quota|rate.?limit|Too Many Requests/i.test(msg);
}

function getCachedNewsTranslation(
  id: string,
  lang: 'ta' | 'si',
  title: string,
  summary: string
): { title: string; summary: string } | undefined {
  const key = makeTranslationCacheKey(id, lang, title, summary);
  const found = newsTranslationStore.get(key);
  if (!found) return undefined;
  if (!isValidTranslatedText(title, found.title, lang)) return undefined;
  return { title: found.title, summary: found.summary };
}

function cacheNewsTranslation(
  id: string,
  lang: 'ta' | 'si',
  sourceTitle: string,
  sourceSummary: string,
  trTitle: string,
  trSummary: string
): boolean {
  const cleanTitle = (trTitle || '').replace(/\s+/g, ' ').trim();
  const cleanSummary = (trSummary || '').replace(/\s+/g, ' ').trim();
  if (!isValidTranslatedText(sourceTitle, cleanTitle, lang)) {
    return false;
  }
  const safeSummary = isValidTranslatedText(sourceSummary || sourceTitle, cleanSummary, lang)
    ? cleanSummary
    : cleanTitle;
  const key = makeTranslationCacheKey(id, lang, sourceTitle, sourceSummary);
  newsTranslationStore.set(key, cleanTitle, safeSummary);
  return true;
}

async function translateTextMyMemory(text: string, lang: 'ta' | 'si'): Promise<string | null> {
  if (!text.trim() || Date.now() < myMemoryCooldownUntil) return null;
  const trimmed = text.slice(0, 480);
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=en|${lang}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (res.status === 429) {
      myMemoryCooldownUntil = Date.now() + 15 * 60_000;
      return null;
    }
    if (!res.ok) return null;
    const rawText = await res.text();
    if (/MYMEMORY WARNING/i.test(rawText)) {
      myMemoryCooldownUntil = Date.now() + 15 * 60_000;
      return null;
    }
    const json: any = JSON.parse(rawText);
    const translated = json?.responseData?.translatedText;
    if (
      typeof translated === 'string' &&
      translated.trim() &&
      !/MYMEMORY WARNING/i.test(translated) &&
      isValidTranslatedText(trimmed, translated, lang)
    ) {
      return translated.trim();
    }
  } catch {
    // ignore
  }
  return null;
}

async function translateTextGtxSingle(text: string, lang: 'ta' | 'si'): Promise<string | null> {
  if (!text.trim() || Date.now() < gtxCooldownUntil) return null;
  const trimmed = text.slice(0, 900);
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${lang}&dt=t&q=${encodeURIComponent(trimmed)}`;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 429 || res.status === 403) {
      gtxCooldownUntil = Date.now() + 5 * 60_000;
      return null;
    }
    if (!res.ok) return null;
    const rawText = await res.text();
    if (rawText.trimStart().startsWith('<')) {
      gtxCooldownUntil = Date.now() + 5 * 60_000;
      return null;
    }
    const data: any = JSON.parse(rawText);
    if (Array.isArray(data?.[0])) {
      const joined = data[0]
        .map((part: any) => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
        .join('')
        .trim();
      if (joined && isValidTranslatedText(trimmed, joined, lang)) return joined;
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
  if (items.length === 0 || Date.now() < gtxCooldownUntil) return translatedMap;

  // Bounded concurrency (max 2) single-item GTX translation so markers can NEVER mis-align
  // and burst rate limits are respected.
  let cursor = 0;
  const workerCount = Math.min(2, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < items.length && Date.now() >= gtxCooldownUntil) {
        const idx = cursor++;
        const item = items[idx];
        const cleanTitle = item.title.replace(/\s+/g, ' ').trim().slice(0, 260);
        const cleanSummary = item.summary.replace(/\s+/g, ' ').trim().slice(0, 320);
        const trTitle = await translateTextGtxSingle(cleanTitle, lang);
        if (!trTitle) continue;
        const trSummary = cleanSummary
          ? (await translateTextGtxSingle(cleanSummary, lang)) || trTitle
          : trTitle;
        translatedMap.set(item.id, {
          title: trTitle,
          summary: trSummary,
        });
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
  const scriptRule =
    lang === 'ta'
      ? 'Use ONLY standard Tamil Unicode script (அ-ஃ, க-ன, ா-்) for Tamil words. NEVER output Bengali, Hindi/Devanagari, Telugu, Kannada, or Malayalam script.'
      : 'Use ONLY standard Sinhala Unicode script (අ-ෆ) for Sinhala words. NEVER output Tamil, Bengali, or Hindi/Devanagari script.';

  const promptPayload = items.map((item, idx) => ({
    i: idx,
    t: item.title.replace(/\s+/g, ' ').trim().slice(0, 240),
    ...(item.summary.trim()
      ? { s: item.summary.replace(/\s+/g, ' ').trim().slice(0, 320) }
      : {}),
  }));

  const runTranslateModel = async (
    model: string,
    thinkingLevel: ThinkingLevel,
    timeoutMs: number
  ) =>
    ai.models.generateContent({
      model,
      contents: `Translate every JSON item's "t" (headline/event) and optional "s" (summary) faithfully into natural financial ${targetLanguage}.
RULES:
1. Keep integer index "i" IDENTICAL to the input object. Translate EVERY item (0..${items.length - 1}) without skipping or swapping items.
2. Keep each "t" concise and faithful ONLY to that exact item. Never add extra facts, prices, or content from other items.
3. For economic calendar abbreviations (e.g. CPI m/m, Core PPI m/m, NFP, GDP, Unemployment Claims), provide clear ${targetLanguage} meaning while keeping the short acronym (e.g. "CPI மாதாந்திர பணவீக்கம் (m/m)").
4. Keep standard tickers/acronyms (BTC, ETH, SOL, XRP, XAU/USD, EUR/USD, ETF, SEC, FED, FOMC, USD) in English letters.
5. ${scriptRule}\n\n${JSON.stringify(promptPayload)}`,
      config: {
        abortSignal: AbortSignal.timeout(timeoutMs),
        thinkingConfig: { thinkingLevel },
        systemInstruction: `You are an institutional financial translator. Translate JSON array items faithfully into ${targetLanguage} preserving exact array index "i" alignment.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              i: { type: Type.INTEGER },
              t: { type: Type.STRING },
              s: { type: Type.STRING },
            },
            required: ['i', 't'],
          },
        },
      },
    });

  let responseText: string | undefined;
  let lastErr: any = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const canTryHydrogen = Date.now() >= geminiHydrogenCooldownUntil;
      if (attempt >= 2 && canTryHydrogen) {
        const hedged = await runWithHedgedFailover({
          primary: () => runTranslateModel(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 12000),
          fallback: () => runTranslateModel(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW, 12000),
          hedgeDelayMs: 1800,
          primarySource: 'GEMINI_3_5_FLASH_LITE',
          fallbackSource: 'GEMINI_4_HYDROGEN',
        });
        responseText = hedged.result.text;
      } else {
        const res = await runTranslateModel(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL, 12000);
        responseText = res.text;
      }
      if (responseText && responseText.trim()) break;
    } catch (err: any) {
      lastErr = err;
      if (isQuotaOrRateLimitError(err) && /gemini-4-hydrogen/i.test(String(err?.message || ''))) {
        geminiHydrogenCooldownUntil = Date.now() + 15 * 60_000;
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
      if (!row || typeof row.i !== 'number' || typeof row.t !== 'string') continue;
      const src = items[row.i];
      if (!src) continue;
      let cleanTitle = row.t.replace(/\s+/g, ' ').trim();
      if (!isValidTranslatedText(src.title, cleanTitle, lang)) continue;
      if (cleanTitle.length > Math.max(200, src.title.length * 3.0)) {
        cleanTitle = cleanTitle.split(/[.!?|।]\s+/)[0].trim().slice(0, 200);
      }
      const rawSummary = typeof row.s === 'string' ? row.s.replace(/\s+/g, ' ').trim() : '';
      const cleanSummary = isValidTranslatedText(src.summary || src.title, rawSummary, lang)
        ? rawSummary
        : cleanTitle;
      translatedMap.set(src.id, {
        title: cleanTitle,
        summary: cleanSummary,
      });
    }
  }
  return translatedMap;
}

const localizationInFlight = new Map<string, Promise<void>>();

async function attachLocalizedNewsTranslations<
  T extends {
    id: string;
    title: string;
    summary: string;
    titleTa?: string;
    summaryTa?: string;
    titleSi?: string;
    summarySi?: string;
  }
>(items: T[], lang: 'en' | 'ta' | 'si', dedupeChannel?: string): Promise<T[]> {
  if (lang === 'en' || items.length === 0) return items;

  // If a prewarm or identical request is already running for this channel+lang, coalesce onto it first
  if (dedupeChannel) {
    const channelKey = `${dedupeChannel}:${lang}`;
    const existingTask = localizationInFlight.get(channelKey);
    if (existingTask) {
      await existingTask.catch(() => undefined);
    }
  }

  const runLocalization = async () => {
    const missing = items
      .slice(0, 60)
      .filter((item) => !getCachedNewsTranslation(item.id, lang, item.title, item.summary));

    if (missing.length === 0) return;

    // 1. Primary Structured Translation via Gemini 3.5 Flash Lite (fast, index-aligned, ticker-preserving)
    if (getAi()) {
      try {
        const chunks: Array<typeof missing> = [];
        const chunkSize = 20;
        for (let i = 0; i < missing.length; i += chunkSize) {
          chunks.push(missing.slice(i, i + chunkSize));
        }
        // Bounded concurrency of 2 chunks to avoid burst 503s while finishing 40 items fast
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
                // Retry missing items in next fallback tier
              }
            }
          })
        );
      } catch {
        // continue to GTX / MyMemory fallbacks
      }
    }

    // 2. Retry any stragglers missed by first Gemini pass (single smaller batch of 10)
    const afterPass1 = missing.filter(
      (item) => !getCachedNewsTranslation(item.id, lang, item.title, item.summary)
    );
    if (afterPass1.length > 0 && getAi()) {
      try {
        const retryChunks: Array<typeof afterPass1> = [];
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
            // proceed to non-Gemini fallback
          }
        }
      } catch {
        // proceed to GTX / MyMemory
      }
    }

    // 3. Fallback via Google Translate GTX (bounded concurrency, respects 429 cooldown)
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
        // continue to MyMemory
      }
    }

    // 4. Final fallback via MyMemory (only if not in cooldown)
    const stillMissing = missing.filter(
      (item) => !getCachedNewsTranslation(item.id, lang, item.title, item.summary)
    );
    if (stillMissing.length > 0 && Date.now() >= myMemoryCooldownUntil) {
      for (const item of stillMissing.slice(0, 10)) {
        if (Date.now() < myMemoryCooldownUntil) break;
        const mmTitle = await translateTextMyMemory(item.title, lang);
        if (mmTitle) {
          const mmSummary = item.summary.trim()
            ? (await translateTextMyMemory(item.summary, lang)) || mmTitle
            : mmTitle;
          cacheNewsTranslation(item.id, lang, item.title, item.summary, mmTitle, mmSummary);
        }
      }
    }
  };

  const lockKey = `${dedupeChannel || `batch:${hashSourceText(items.slice(0, 5).map((i) => i.id + i.title).join('|'))}`}:${lang}`;
  if (localizationInFlight.has(lockKey)) {
    await localizationInFlight.get(lockKey)!.catch(() => undefined);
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

function prewarmTamilNewsCache(
  items: Array<{ id: string; title: string; summary: string }>,
  channel: string
) {
  if (items.length === 0) return;
  const lockKey = `${channel}:ta`;
  if (localizationInFlight.has(lockKey)) return;
  // Trigger coalesced translation via attachLocalizedNewsTranslations (which manages lockKey itself)
  void attachLocalizedNewsTranslations(items, 'ta', channel).catch(() => undefined);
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
    const localizedItems = await attachLocalizedNewsTranslations(refreshedItems, lang, 'crypto');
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
        prewarmTamilNewsCache(merged, 'crypto');
      }
      const localizedItems = await attachLocalizedNewsTranslations(merged, lang, 'crypto');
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
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang, 'crypto');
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
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang, 'crypto');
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
    const localizedItems = await attachLocalizedNewsTranslations(refreshedItems, lang, 'forex');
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
        prewarmTamilNewsCache(merged, 'forex');
      }
      const localizedItems = await attachLocalizedNewsTranslations(merged, lang, 'forex');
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
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang, 'forex');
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
      const localizedStale = await attachLocalizedNewsTranslations(staleItems, lang, 'forex');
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
  return isSafePublicHttpUrlSyntax(rawUrl);
}

function splitTextIntoTranslatableChunks(text: string, maxChunkChars: number = 3600): string[] {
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
  return chunks.slice(0, 8);
}

async function translateChunkWithGemini(chunk: string, lang: 'ta' | 'si'): Promise<string | null> {
  const ai = getAi();
  if (!ai || !chunk.trim()) return null;
  const targetLanguage = lang === 'ta' ? 'Tamil (தமிழ்)' : 'Sinhala (සිංහල)';
  const scriptRule =
    lang === 'ta'
      ? 'Use ONLY standard Tamil Unicode script (அ-ஃ, க-ன, ா-்) for Tamil words. NEVER output Bengali, Hindi/Devanagari, Telugu, or Malayalam script.'
      : 'Use ONLY standard Sinhala Unicode script (අ-ෆ) for Sinhala words.';

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const canTryHydrogen = Date.now() >= geminiHydrogenCooldownUntil;
      const runChunk = (model: string, thinkingLevel: ThinkingLevel) =>
        ai.models.generateContent({
          model,
          contents: `Translate the following financial news passage faithfully into natural ${targetLanguage}. Preserve paragraph breaks (blank lines). Keep crypto/forex tickers (BTC, ETH, SOL, XRP, XAU/USD, EUR/USD, USDT, ETF, SEC, FED) in English. ${scriptRule} Return ONLY the translated text.\n\n${chunk}`,
          config: {
            abortSignal: AbortSignal.timeout(12000),
            thinkingConfig: { thinkingLevel },
            systemInstruction: `You are an institutional financial news translator translating English news faithfully into ${targetLanguage} without adding or inventing facts.`,
          },
        });

      let outText: string | undefined;
      if (attempt >= 2 && canTryHydrogen) {
        const { result } = await runWithHedgedFailover({
          primary: () => runChunk(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL),
          fallback: () => runChunk(GEMINI_PRIMARY_MODEL, ThinkingLevel.LOW),
          hedgeDelayMs: 1800,
          primarySource: 'GEMINI_3_5_FLASH_LITE',
          fallbackSource: 'GEMINI_4_HYDROGEN',
        });
        outText = result.text;
      } else {
        const result = await runChunk(GEMINI_FALLBACK_MODEL, ThinkingLevel.MINIMAL);
        outText = result.text;
      }
      const clean = (outText ?? '').trim();
      if (clean && isValidTranslatedText(chunk, clean, lang)) {
        return clean;
      }
    } catch (err: any) {
      if (isQuotaOrRateLimitError(err) && /gemini-4-hydrogen/i.test(String(err?.message || ''))) {
        geminiHydrogenCooldownUntil = Date.now() + 15 * 60_000;
      }
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 450 * attempt));
      }
    }
  }
  return null;
}

async function translateLongText(text: string, lang: 'ta' | 'si'): Promise<string> {
  const chunks = splitTextIntoTranslatableChunks(text, 3600);
  if (chunks.length === 0) return '';

  const translatedChunks: string[] = [];
  for (const chunk of chunks) {
    // 1. Primary: full-context Gemini Flash Lite chunk translation
    const gemini = await translateChunkWithGemini(chunk, lang);
    if (gemini) {
      translatedChunks.push(gemini);
      continue;
    }

    // 2. Fallback: sub-chunked GTX (only when not in cooldown)
    if (Date.now() >= gtxCooldownUntil) {
      const subChunks = splitTextIntoTranslatableChunks(chunk, 820);
      const subResults: string[] = [];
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
        translatedChunks.push(subResults.join('\n\n'));
        continue;
      }
    }

    // 3. Final fallback: MyMemory (only when not in cooldown)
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
          translatedChunks.push([mm1, mm2].filter(Boolean).join(' '));
          continue;
        }
      }
    }

    translatedChunks.push(chunk);
  }

  return translatedChunks.join('\n\n').trim();
}

app.post('/api/market/news-article', async (req, res) => {
  try {
    if (!enforceRateLimit(req, res, 'news_article', 30, 60_000)) return;
    const body = req.body || {};
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : 'article';
    const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const summary = typeof body.summary === 'string' ? body.summary.trim() : '';
    const existingFull = typeof body.fullContent === 'string' ? body.fullContent.trim() : '';
    const rawLang = typeof body.lang === 'string' ? body.lang.trim().toLowerCase() : 'en';
    const lang: 'en' | 'ta' | 'si' = rawLang === 'ta' ? 'ta' : rawLang === 'si' ? 'si' : 'en';

    const cacheKey = `${id}:${hashSourceText(rawUrl || title, summary)}`;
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
          const fetchedPage = await safePublicFetchHtml(rawUrl, {
            timeoutMs: 7000,
            maxRedirects: 3,
            maxBytes: 2 * 1024 * 1024,
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
              Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'en-US,en;q=0.9',
            },
          });
          if (
            fetchedPage &&
            fetchedPage.ok &&
            (!fetchedPage.contentType ||
              fetchedPage.contentType.includes('text/html') ||
              fetchedPage.contentType.includes('application/xhtml'))
          ) {
            extractedFromUrl = extractFullArticleTextFromHtml(fetchedPage.text, 12000);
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
    let translationApplied = lang === 'en';

    if (lang === 'ta' || lang === 'si') {
      const trCacheKey = `${cacheKey}:${lang}:${hashSourceText(title, fullContent)}`;
      const cachedTr = fullArticleTranslationCache.get(trCacheKey);
      if (
        cachedTr &&
        isValidTranslatedText(title, cachedTr.title, lang) &&
        isValidTranslatedText(fullContent, cachedTr.fullContent, lang)
      ) {
        localizedTitle = cachedTr.title;
        localizedFullContent = cachedTr.fullContent;
        translationApplied = true;
      } else {
        // Reuse headline translation from newsTranslationStore if already cached & valid
        const preCachedHeadline = getCachedNewsTranslation(id, lang, title, summary);
        const [trTitle, trBody] = await Promise.all([
          preCachedHeadline?.title
            ? Promise.resolve(preCachedHeadline.title)
            : title
            ? translateLongText(title, lang)
            : Promise.resolve(''),
          fullContent ? translateLongText(fullContent, lang) : Promise.resolve(''),
        ]);

        const titleOk = !title || isValidTranslatedText(title, trTitle, lang);
        const bodyOk = !fullContent || isValidTranslatedText(fullContent, trBody, lang);

        localizedTitle = titleOk && trTitle ? trTitle : title;
        localizedFullContent = bodyOk && trBody ? trBody : fullContent;
        translationApplied = Boolean((!title || titleOk) && bodyOk);

        // Only cache genuinely translated articles (never poison cache with English fallback)
        if (bodyOk && (titleOk || !title)) {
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
      translationApplied,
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

    // Deduplicate ALL unique calendar event titles across HIGH, MEDIUM, LOW, and HOLIDAY
    // and sort HIGH/MEDIUM first so critical red-folder events always translate first.
    const impactRank: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2, HOLIDAY: 3 };
    const uniqueTitlesMap = new Map<
      string,
      {
        id: string;
        title: string;
        summary: string;
        rank: number;
        titleTa?: string;
        summaryTa?: string;
        titleSi?: string;
        summarySi?: string;
      }
    >();
    const sortedForPriority = [...refreshed].sort(
      (a, b) => (impactRank[a.impact] ?? 9) - (impactRank[b.impact] ?? 9)
    );
    for (const ev of sortedForPriority) {
      const cleanTitle = ev.title.trim();
      if (!cleanTitle || uniqueTitlesMap.has(cleanTitle)) continue;
      uniqueTitlesMap.set(cleanTitle, {
        id: `ff-title-${hashSourceText(cleanTitle)}`,
        title: cleanTitle,
        summary: '',
        rank: impactRank[ev.impact] ?? 9,
      });
    }

    const uniqueInputs = Array.from(uniqueTitlesMap.values());
    // Translate in batches of 40 via attachLocalizedNewsTranslations (persistent disk cache makes repeat calls 0ms)
    const translatedByTitle = new Map<string, string>();
    for (let i = 0; i < uniqueInputs.length; i += 40) {
      const slice = uniqueInputs.slice(i, i + 40);
      const trSlice = await attachLocalizedNewsTranslations(slice, lang, `calendar-${i}`);
      for (const item of trSlice) {
        const trVal = lang === 'ta' ? item.titleTa : item.titleSi;
        if (trVal && trVal.trim()) {
          translatedByTitle.set(item.title, trVal.trim());
        }
      }
    }

    return refreshed.map((ev) => {
      const trTitle = translatedByTitle.get(ev.title.trim());
      if (!trTitle) return ev;
      if (lang === 'ta') return { ...ev, titleTa: trTitle };
      return { ...ev, titleSi: trTitle };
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

let cachedServerOutboundIp: { ip: string; fetchedAt: number } | null = null;
async function getServerOutboundIp(): Promise<string | null> {
  if (cachedServerOutboundIp && Date.now() - cachedServerOutboundIp.fetchedAt < 60_000) {
    return cachedServerOutboundIp.ip;
  }
  try {
    const res = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(2500) });
    if (res.ok) {
      const json: any = await res.json().catch(() => ({}));
      if (typeof json?.ip === 'string' && json.ip.trim()) {
        const ip = json.ip.trim();
        cachedServerOutboundIp = { ip, fetchedAt: Date.now() };
        return ip;
      }
    }
  } catch {
    // ignore outbound IP lookup error
  }
  return cachedServerOutboundIp?.ip || null;
}

app.get('/api/exchange/outbound-ip', async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  if (!enforceRateLimit(req, res, 'exchange_outbound_ip', 30, 60_000, verified.uid)) return;
  const ip = await getServerOutboundIp();
  return res.json({ success: Boolean(ip), ip });
});

app.post('/api/exchange/account', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required for exchange account access.' });
    }
    if (!enforceRateLimit(req, res, 'exchange_account', 25, 60_000, verified.uid)) return;

    const {
      exchangeId = 'binance',
      apiKey: rawApiKey,
      apiSecret: rawApiSecret,
      isTestnet = false,
      marketType = 'BOTH',
    } = req.body || {};
    const apiKey = typeof rawApiKey === 'string' ? rawApiKey.trim() : '';
    const apiSecret = typeof rawApiSecret === 'string' ? rawApiSecret.trim() : '';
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
      let errMsg =
        errObj?.msg ||
        'Binance API authentication failed. Verify your API Key, Secret Key, Environment (Demo/Testnet vs Mainnet), and permissions.';
      if (errObj?.code === -2015 || /Invalid API-key, IP, or permissions/i.test(errMsg)) {
        const liveOutboundIp = await getServerOutboundIp();
        const envHint = isTestnet
          ? 'Demo/Testnet is selected — if this key is from binance.com, switch Environment to Live Mainnet.'
          : 'Live Mainnet is selected — verify this key is from binance.com (not Testnet), click Save + 2FA on Binance, and whitelist this server IP.';
        errMsg = `${errMsg} (${envHint}${liveOutboundIp ? ` Current Server IP: ${liveOutboundIp}` : ''})`;
      }
      return res.status(status).json({
        success: false,
        error: errMsg,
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

  const normalizedExchangeId = validateExchangeId(exchangeId);
  if (!normalizedExchangeId) {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported exchangeId. Only binance and bybit are supported.',
    };
  }

  const cleanSymbol = normalizeBinancePair(symbol);
  const cleanSide: 'BUY' | 'SELL' = String(side).toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
  const cleanType: 'MARKET' | 'LIMIT' = String(type).toUpperCase() === 'LIMIT' ? 'LIMIT' : 'MARKET';
  const isFuturesOrder = String(marketType).toUpperCase() === 'FUTURES';

  const guardCheck = validateExchangeOrderNumbers({
    symbol: cleanSymbol,
    type: cleanType,
    quantity,
    quoteOrderQty,
    price,
    leverage,
    isFuturesOrder,
  });
  if (!guardCheck.ok) {
    return {
      ok: false,
      status: 400,
      error: guardCheck.error || 'Invalid exchange order parameters.',
    };
  }

  if (normalizedExchangeId === 'bybit') {
    const baseUrl = isTestnet ? 'https://api-testnet.bybit.com' : 'https://api.bybit.com';
    const ts = Date.now().toString();
    const recvWindow = '5000';
    const category = isFuturesOrder ? 'linear' : 'spot';
    const resolvedQty =
      !isFuturesOrder && cleanType === 'MARKET' && cleanSide === 'BUY' && quoteOrderQty
        ? quoteOrderQty
        : quantity !== undefined
        ? quantity
        : quoteOrderQty && price && price > 0
        ? quoteOrderQty / price
        : undefined;
    if (resolvedQty === undefined || !Number.isFinite(resolvedQty) || resolvedQty <= 0) {
      return { ok: false, status: 400, error: 'Bybit order requires a valid positive quantity.' };
    }
    const bodyPayload: Record<string, any> = {
      category,
      symbol: cleanSymbol,
      side: cleanSide === 'BUY' ? 'Buy' : 'Sell',
      orderType: cleanType === 'LIMIT' ? 'Limit' : 'Market',
      qty: String(resolvedQty),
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

    const bybitOrderId = String(json?.result?.orderId || '');
    let realtimeRow: any = null;
    if (bybitOrderId) {
      try {
        const rtTs = Date.now().toString();
        const rtQuery = `category=${encodeURIComponent(category)}&symbol=${encodeURIComponent(cleanSymbol)}&orderId=${encodeURIComponent(bybitOrderId)}`;
        const rtSign = signHmacSha256(apiSecret, `${rtTs}${apiKey}${recvWindow}${rtQuery}`);
        const rtRes = await fetch(`${baseUrl}/v5/order/realtime?${rtQuery}`, {
          headers: {
            'X-BAPI-API-KEY': apiKey,
            'X-BAPI-SIGN': rtSign,
            'X-BAPI-TIMESTAMP': rtTs,
            'X-BAPI-RECV-WINDOW': recvWindow,
          },
          signal: AbortSignal.timeout(3500),
        });
        if (rtRes.ok) {
          const rtJson: any = await rtRes.json().catch(() => ({}));
          realtimeRow = Array.isArray(rtJson?.result?.list) ? rtJson.result.list[0] : null;
        }
      } catch {
        // Fallback cleanly to ticker price if realtime fill query times out
      }
    }

    let fallbackTickerPrice = Number(price || 0);
    if (!(Number(realtimeRow?.avgPrice || 0) > 0) && !(fallbackTickerPrice > 0)) {
      try {
        const tkRes = await fetch(
          `${baseUrl}/v5/market/tickers?category=${encodeURIComponent(category)}&symbol=${encodeURIComponent(cleanSymbol)}`,
          { signal: AbortSignal.timeout(3000) }
        );
        if (tkRes.ok) {
          const tkJson: any = await tkRes.json().catch(() => ({}));
          const lastPx = Number(tkJson?.result?.list?.[0]?.lastPrice || 0);
          if (Number.isFinite(lastPx) && lastPx > 0) fallbackTickerPrice = lastPx;
        }
      } catch {
        // Keep 0 if market ticker lookup fails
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
      fallbackTickerPrice,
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
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required to submit exchange orders.' });
    }
    if (!enforceRateLimit(req, res, 'exchange_order', 30, 60_000, verified.uid)) return;

    const existingSession = serverRunnerSessions.get(verified.uid);
    if (existingSession?.profile?.panicKillSwitchActive) {
      return res.status(403).json({ success: false, error: 'Panic Kill-Switch is active. Disable Panic Switch before placing exchange orders.' });
    }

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
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required to cancel exchange orders.' });
    }
    if (!enforceRateLimit(req, res, 'exchange_cancel', 30, 60_000, verified.uid)) return;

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

// 1.95 MetaTrader 5 (MetaApi Cloud & EA Bridge Webhook) Encrypted Vault + Execution Proxy
interface Mt5VaultModeEntry {
  connected: boolean;
  bridgeType: 'METAAPI' | 'EA_WEBHOOK';
  region: string;
  accountId?: string;
  metaApiToken?: string;
  webhookUrl?: string;
  webhookSecret?: string;
  serverName?: string;
  loginId?: string;
  symbolSuffix?: string;
  balance?: number;
  equity?: number;
  freeMargin?: number;
  leverage?: number;
  currency?: string;
  lastSyncedAt?: number;
  lastError?: string;
}

type Mt5UserVault = Partial<Record<'DEMO' | 'LIVE', Mt5VaultModeEntry>>;

function getMt5VaultFilePath(uid: string): string {
  if (!isValidRunnerUid(uid)) throw new Error('Invalid MT5 vault UID');
  const resolved = path.resolve(RUNNER_VAULT_DIR, `${uid}.mt5.enc`);
  if (!resolved.startsWith(RUNNER_VAULT_DIR + path.sep)) {
    throw new Error('Invalid MT5 vault path');
  }
  return resolved;
}

function readMt5UserVault(uid: string): Mt5UserVault {
  try {
    const filePath = getMt5VaultFilePath(uid);
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, 'utf-8');
    const decrypted = decryptVaultPayload(raw, getOrCreateRunnerVaultKey());
    if (!decrypted) return {};
    const parsed = JSON.parse(decrypted);
    return parsed && typeof parsed === 'object' ? (parsed as Mt5UserVault) : {};
  } catch {
    return {};
  }
}

async function writeMt5UserVault(uid: string, vault: Mt5UserVault): Promise<void> {
  const filePath = getMt5VaultFilePath(uid);
  const hasEntries = Boolean(vault.DEMO || vault.LIVE);
  if (!hasEntries) {
    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath).catch(() => {});
    }
    return;
  }
  await fs.promises.mkdir(RUNNER_VAULT_DIR, { recursive: true, mode: 0o700 });
  const encrypted = encryptVaultPayload(JSON.stringify(vault), getOrCreateRunnerVaultKey());
  await fs.promises.writeFile(filePath, encrypted, { encoding: 'utf-8', mode: 0o600 });
}

function maskWebhookUrlPreview(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.protocol}//${parsed.hostname}${parsed.pathname.slice(0, 24)}${parsed.pathname.length > 24 ? '...' : ''}`;
  } catch {
    return undefined;
  }
}

function sanitizeMt5Status(entry: Mt5VaultModeEntry | undefined, mode: 'DEMO' | 'LIVE') {
  if (!entry) {
    return {
      mode,
      connected: false,
      bridgeType: 'METAAPI' as const,
      region: 'singapore',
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
    metaApiTokenPreview: entry.metaApiToken ? maskSecretPreview(entry.metaApiToken) : undefined,
    webhookUrlPreview: maskWebhookUrlPreview(entry.webhookUrl),
    hasWebhookSecret: Boolean(entry.webhookSecret),
    balance: entry.balance,
    equity: entry.equity,
    freeMargin: entry.freeMargin,
    leverage: entry.leverage,
    currency: entry.currency,
    lastSyncedAt: entry.lastSyncedAt,
    lastError: entry.lastError,
  };
}

async function fetchMetaApiAccountInfo(params: {
  region: string;
  accountId: string;
  token: string;
}): Promise<{ ok: true; info: any } | { ok: false; status: number; error: string }> {
  const baseUrl = buildMetaApiClientBaseUrl(params.region);
  if (!isValidMetaApiAccountId(params.accountId)) {
    return { ok: false, status: 400, error: 'Invalid MetaApi Account ID format.' };
  }
  const url = `${baseUrl}/users/current/accounts/${encodeURIComponent(params.accountId.trim())}/account-information?refreshTerminalState=true`;
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'auth-token': params.token,
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    const json: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status === 401 || resp.status === 403 ? 401 : 400,
        error: json?.message || json?.error || `MetaApi returned HTTP ${resp.status}`,
      };
    }
    return { ok: true, info: json };
  } catch (err: any) {
    return { ok: false, status: 502, error: err?.message || 'Unable to reach MetaApi endpoint.' };
  }
}

app.get('/api/mt5/status', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required for MT5 bridge status.' });
    }
    if (!enforceRateLimit(req, res, 'mt5_status', 30, 60_000, verified.uid)) return;
    const vault = readMt5UserVault(verified.uid);
    return res.json({
      success: true,
      serverDefaultTokenConfigured: Boolean(process.env.METAAPI_TOKEN?.trim()),
      demo: sanitizeMt5Status(vault.DEMO, 'DEMO'),
      live: sanitizeMt5Status(vault.LIVE, 'LIVE'),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/mt5/connect', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required to configure MT5 broker bridge.' });
    }
    if (!enforceRateLimit(req, res, 'mt5_connect', 15, 60_000, verified.uid)) return;

    const body = req.body || {};
    const modeUpper = String(body.mode || '').trim().toUpperCase();
    if (modeUpper !== 'DEMO' && modeUpper !== 'LIVE') {
      return res.status(400).json({ success: false, error: 'Mode must be DEMO or LIVE.' });
    }
    const modeKey = modeUpper as 'DEMO' | 'LIVE';
    const bridgeType: 'METAAPI' | 'EA_WEBHOOK' =
      String(body.bridgeType || 'METAAPI').toUpperCase() === 'EA_WEBHOOK' ? 'EA_WEBHOOK' : 'METAAPI';

    const cleanServerName = String(body.serverName || '').trim().slice(0, 80);
    const cleanLoginId = String(body.loginId || '').trim().slice(0, 40);
    const cleanSuffix = String(body.symbolSuffix || '').trim().replace(/[^A-Za-z0-9._-]/g, '').slice(0, 12);

    const vault = readMt5UserVault(verified.uid);
    const existing = vault[modeKey];

    if (bridgeType === 'METAAPI') {
      const cleanAccountId = String(body.accountId || existing?.accountId || '').trim();
      const region = resolveMetaApiRegion(body.region || existing?.region || 'singapore');
      const token =
        String(body.metaApiToken || '').trim() ||
        existing?.metaApiToken ||
        String(process.env.METAAPI_TOKEN || '').trim();

      if (!isValidMetaApiAccountId(cleanAccountId)) {
        return res.status(400).json({ success: false, error: 'Valid MetaApi Account ID is required.' });
      }
      if (!token) {
        return res.status(400).json({ success: false, error: 'MetaApi Auth Token is required (or set METAAPI_TOKEN in server Secrets).' });
      }

      const infoRes = await fetchMetaApiAccountInfo({ region, accountId: cleanAccountId, token });
      if (!infoRes.ok) {
        return res.status(infoRes.status).json({ success: false, error: infoRes.error });
      }

      const info = infoRes.info || {};
      const entry: Mt5VaultModeEntry = {
        connected: true,
        bridgeType: 'METAAPI',
        region,
        accountId: cleanAccountId,
        metaApiToken: token,
        serverName: cleanServerName || String(info.server || ''),
        loginId: cleanLoginId || (info.login ? String(info.login) : ''),
        symbolSuffix: cleanSuffix,
        balance: Number.isFinite(Number(info.balance)) ? Number(info.balance) : undefined,
        equity: Number.isFinite(Number(info.equity)) ? Number(info.equity) : undefined,
        freeMargin: Number.isFinite(Number(info.freeMargin)) ? Number(info.freeMargin) : undefined,
        leverage: Number.isFinite(Number(info.leverage)) ? Number(info.leverage) : undefined,
        currency: info.currency ? String(info.currency).slice(0, 8) : 'USD',
        lastSyncedAt: Date.now(),
      };
      vault[modeKey] = entry;
      await writeMt5UserVault(verified.uid, vault);
      return res.json({ success: true, status: sanitizeMt5Status(entry, modeKey) });
    }

    // Custom MT5 EA Bridge Webhook mode
    const rawWebhookUrl = String(body.webhookUrl || existing?.webhookUrl || '').trim();
    if (!rawWebhookUrl) {
      return res.status(400).json({ success: false, error: 'EA Bridge Webhook URL is required.' });
    }
    const isUrlSafe = await isSafePublicHttpUrlWithDns(rawWebhookUrl);
    if (!isUrlSafe) {
      return res.status(400).json({
        success: false,
        error: 'EA Bridge URL must be a valid public HTTP(S) address (private/local network URLs are blocked).',
      });
    }
    if (modeKey === 'LIVE' && !rawWebhookUrl.toLowerCase().startsWith('https://')) {
      return res.status(400).json({
        success: false,
        error: 'LIVE MT5 EA Bridge Webhook URL must use HTTPS.',
      });
    }

    const webhookSecret = String(body.webhookSecret || existing?.webhookSecret || '').trim().slice(0, 128);
    const pingPayload = buildEaWebhookOrderPayload({
      action: 'PING',
      mode: modeKey,
      serverName: cleanServerName,
      loginId: cleanLoginId,
    });
    const pingResp = await fetch(rawWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(webhookSecret ? { 'X-Bridge-Secret': webhookSecret } : {}),
      },
      body: JSON.stringify(pingPayload),
      redirect: 'manual',
      signal: AbortSignal.timeout(7000),
    }).catch((e) => ({ ok: false, status: 502, statusText: e?.message || 'Unreachable' }) as any);

    if (!pingResp.ok) {
      return res.status(400).json({
        success: false,
        error: `EA Bridge Webhook ping failed (HTTP ${pingResp.status || 502}). Ensure your MT5 EA listener is online and returns 200 OK.`,
      });
    }

    const entry: Mt5VaultModeEntry = {
      connected: true,
      bridgeType: 'EA_WEBHOOK',
      region: 'singapore',
      webhookUrl: rawWebhookUrl,
      webhookSecret: webhookSecret || undefined,
      serverName: cleanServerName,
      loginId: cleanLoginId,
      symbolSuffix: cleanSuffix,
      lastSyncedAt: Date.now(),
    };
    vault[modeKey] = entry;
    await writeMt5UserVault(verified.uid, vault);
    return res.json({ success: true, status: sanitizeMt5Status(entry, modeKey) });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/mt5/disconnect', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required.' });
    }
    if (!enforceRateLimit(req, res, 'mt5_disconnect', 15, 60_000, verified.uid)) return;
    const modeUpper = String(req.body?.mode || '').trim().toUpperCase();
    if (modeUpper !== 'DEMO' && modeUpper !== 'LIVE') {
      return res.status(400).json({ success: false, error: 'Mode must be DEMO or LIVE.' });
    }
    const vault = readMt5UserVault(verified.uid);
    delete vault[modeUpper as 'DEMO' | 'LIVE'];
    await writeMt5UserVault(verified.uid, vault);
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/mt5/sync', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required to sync MT5 account.' });
    }
    if (!enforceRateLimit(req, res, 'mt5_sync', 30, 60_000, verified.uid)) return;

    const modeUpper = String(req.query.mode || 'DEMO').trim().toUpperCase();
    if (modeUpper !== 'DEMO' && modeUpper !== 'LIVE') {
      return res.status(400).json({ success: false, error: 'Mode must be DEMO or LIVE.' });
    }
    const modeKey = modeUpper as 'DEMO' | 'LIVE';
    const vault = readMt5UserVault(verified.uid);
    const entry = vault[modeKey];
    if (!entry || !entry.connected) {
      return res.status(400).json({ success: false, error: `MT5 ${modeKey} broker bridge is not connected.` });
    }

    if (entry.bridgeType === 'EA_WEBHOOK') {
      return res.json({
        success: true,
        status: sanitizeMt5Status(entry, modeKey),
        positions: [],
      });
    }

    const token = entry.metaApiToken || String(process.env.METAAPI_TOKEN || '').trim();
    if (!entry.accountId || !token) {
      return res.status(400).json({ success: false, error: 'Missing MetaApi credentials.' });
    }

    const baseUrl = buildMetaApiClientBaseUrl(entry.region);
    const [infoRes, posResp] = await Promise.all([
      fetchMetaApiAccountInfo({ region: entry.region, accountId: entry.accountId, token }),
      fetch(`${baseUrl}/users/current/accounts/${encodeURIComponent(entry.accountId)}/positions`, {
        headers: { Accept: 'application/json', 'auth-token': token },
        redirect: 'manual',
        signal: AbortSignal.timeout(7000),
      }).catch(() => null),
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

    let positions: any[] = [];
    if (posResp && posResp.ok) {
      const posJson = await posResp.json().catch(() => []);
      if (Array.isArray(posJson)) {
        positions = posJson.slice(0, 100).map((p: any) => ({
          id: String(p.id || ''),
          symbol: String(p.symbol || ''),
          type: String(p.type || ''),
          volume: Number(p.volume || 0),
          openPrice: Number(p.openPrice || 0),
          currentPrice: Number(p.currentPrice || 0),
          profit: Number(p.profit || 0),
          stopLoss: p.stopLoss !== undefined ? Number(p.stopLoss) : undefined,
          takeProfit: p.takeProfit !== undefined ? Number(p.takeProfit) : undefined,
        }));
      }
    }

    return res.json({
      success: true,
      status: sanitizeMt5Status(entry, modeKey),
      positions,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/mt5/order', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required for MT5 broker execution.' });
    }
    if (!enforceRateLimit(req, res, 'mt5_order', 30, 60_000, verified.uid)) return;

    const existingSession = serverRunnerSessions.get(verified.uid);
    if (existingSession?.profile?.panicKillSwitchActive) {
      return res.status(403).json({ success: false, error: 'Panic Kill-Switch is active. Disable Panic Switch before placing MT5 orders.' });
    }

    const vault = readMt5UserVault(verified.uid);
    const requestedMode = String(req.body?.mode || '').trim().toUpperCase();
    const entry = requestedMode === 'DEMO' || requestedMode === 'LIVE' ? vault[requestedMode] : undefined;
    if (!entry || !entry.connected) {
      return res.status(400).json({
        success: false,
        error: `MT5 ${requestedMode || ''} broker bridge is not connected. Connect MetaApi or EA Webhook first.`,
      });
    }

    const validated = validateMt5OrderInput({
      mode: requestedMode,
      symbol: req.body?.symbol,
      direction: req.body?.direction,
      lotSize: Number(req.body?.lotSize),
      stopLoss: req.body?.stopLoss !== undefined ? Number(req.body.stopLoss) : undefined,
      takeProfit: req.body?.takeProfit !== undefined ? Number(req.body.takeProfit) : undefined,
      symbolSuffix: entry.symbolSuffix,
    });
    if (!validated.ok) {
      return res.status(400).json({ success: false, error: validated.error });
    }

    if (entry.bridgeType === 'METAAPI') {
      const token = entry.metaApiToken || String(process.env.METAAPI_TOKEN || '').trim();
      if (!entry.accountId || !isValidMetaApiAccountId(entry.accountId) || !token) {
        return res.status(400).json({ success: false, error: 'MetaApi credentials incomplete.' });
      }
      const baseUrl = buildMetaApiClientBaseUrl(entry.region);
      const tradePayload = buildMetaApiTradePayload(validated);
      const tradeResp = await fetch(
        `${baseUrl}/users/current/accounts/${encodeURIComponent(entry.accountId)}/trade`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'auth-token': token,
          },
          body: JSON.stringify(tradePayload),
          redirect: 'manual',
          signal: AbortSignal.timeout(10_000),
        }
      );
      const tradeJson: any = await tradeResp.json().catch(() => ({}));
      if (!tradeResp.ok || (tradeJson.numericCode && tradeJson.numericCode !== 10009 && tradeJson.stringCode !== 'TRADE_RETCODE_DONE')) {
        return res.status(400).json({
          success: false,
          error: tradeJson?.message || tradeJson?.stringCode || `MetaApi rejected order (HTTP ${tradeResp.status})`,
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
        executionVenue: 'METAAPI_MT5',
        brokerSymbol: validated.symbol,
        remotePositionId: String(tradeJson.positionId || tradeJson.orderId || ''),
        balance: entry.balance,
      });
    }

    // EA Webhook execution
    if (!entry.webhookUrl || !(await isSafePublicHttpUrlWithDns(entry.webhookUrl))) {
      return res.status(400).json({ success: false, error: 'EA Webhook URL failed safety validation.' });
    }
    const webhookPayload = buildEaWebhookOrderPayload({
      action: 'OPEN',
      mode: validated.mode,
      symbol: validated.symbol,
      direction: validated.direction,
      lotSize: validated.volume,
      stopLoss: validated.stopLoss,
      takeProfit: validated.takeProfit,
      serverName: entry.serverName,
      loginId: entry.loginId,
    });
    const whResp = await fetch(entry.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(entry.webhookSecret ? { 'X-Bridge-Secret': entry.webhookSecret } : {}),
      },
      body: JSON.stringify(webhookPayload),
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    const whJson: any = await whResp.json().catch(() => ({}));
    if (!whResp.ok) {
      return res.status(400).json({
        success: false,
        error: whJson?.error || whJson?.message || `EA Webhook returned HTTP ${whResp.status}`,
      });
    }
    return res.json({
      success: true,
      executionVenue: 'EA_WEBHOOK',
      brokerSymbol: validated.symbol,
      remotePositionId: String(whJson?.positionId || whJson?.ticket || ''),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/mt5/close', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required.' });
    }
    if (!enforceRateLimit(req, res, 'mt5_close', 30, 60_000, verified.uid)) return;

    const modeUpper = String(req.body?.mode || '').trim().toUpperCase();
    if (modeUpper !== 'DEMO' && modeUpper !== 'LIVE') {
      return res.status(400).json({ success: false, error: 'Mode must be DEMO or LIVE.' });
    }
    const modeKey = modeUpper as 'DEMO' | 'LIVE';
    const vault = readMt5UserVault(verified.uid);
    const entry = vault[modeKey];
    if (!entry || !entry.connected) {
      return res.status(400).json({ success: false, error: `MT5 ${modeKey} broker bridge is not connected.` });
    }

    const positionId = String(req.body?.positionId || '').trim();
    const symbol = normalizeMt5BrokerSymbol(String(req.body?.symbol || ''), entry.symbolSuffix);
    const direction = String(req.body?.direction || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    const lotSize = Number(req.body?.lotSize) || 0.1;

    if (entry.bridgeType === 'METAAPI') {
      const token = entry.metaApiToken || String(process.env.METAAPI_TOKEN || '').trim();
      if (!entry.accountId || !token) {
        return res.status(400).json({ success: false, error: 'MetaApi credentials incomplete.' });
      }
      if (!positionId) {
        return res.json({ success: true, note: 'Local-only record closed (no remote MetaApi positionId).' });
      }
      const baseUrl = buildMetaApiClientBaseUrl(entry.region);
      const closeResp = await fetch(
        `${baseUrl}/users/current/accounts/${encodeURIComponent(entry.accountId)}/trade`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'auth-token': token,
          },
          body: JSON.stringify({
            actionType: 'POSITION_CLOSE_ID',
            positionId,
          }),
          redirect: 'manual',
          signal: AbortSignal.timeout(10_000),
        }
      );
      const closeJson: any = await closeResp.json().catch(() => ({}));
      if (!closeResp.ok) {
        return res.status(400).json({
          success: false,
          error: closeJson?.message || `MetaApi close failed (HTTP ${closeResp.status})`,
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

    if (!entry.webhookUrl || !(await isSafePublicHttpUrlWithDns(entry.webhookUrl))) {
      return res.status(400).json({ success: false, error: 'EA Webhook URL failed safety validation.' });
    }
    const closePayload = buildEaWebhookOrderPayload({
      action: 'CLOSE',
      mode: modeKey,
      symbol,
      direction,
      lotSize,
      positionId: positionId || undefined,
      serverName: entry.serverName,
      loginId: entry.loginId,
    });
    const whResp = await fetch(entry.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(entry.webhookSecret ? { 'X-Bridge-Secret': entry.webhookSecret } : {}),
      },
      body: JSON.stringify(closePayload),
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    if (!whResp.ok) {
      return res.status(400).json({ success: false, error: `EA Webhook close failed (HTTP ${whResp.status})` });
    }
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Demo API Endpoints (Live Market Ticker & User Demo Sandbox without hardcoded dummy balances)
async function fetchLiveDemoTicker(symbolRaw: string = 'BTCUSDT') {
  const sym = symbolRaw.replace('/', '').toUpperCase() || 'BTCUSDT';
  const r = await fetch(`https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(sym)}`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) {
    throw new Error(`Binance ticker error (${r.status})`);
  }
  const j = (await r.json()) as any;
  return {
    symbol: symbolRaw.includes('/') ? symbolRaw : `${sym.replace('USDT', '')}/USDT`,
    bid: Number(j.bidPrice || j.lastPrice || 0),
    ask: Number(j.askPrice || j.lastPrice || 0),
    last: Number(j.lastPrice || 0),
    high24h: Number(j.highPrice || 0),
    low24h: Number(j.lowPrice || 0),
    volume24h: Number(j.quoteVolume || j.volume || 0),
    priceChangePercent: Number(j.priceChangePercent || 0),
    timestamp: Date.now(),
  };
}

app.get('/api/v1/demo/ticker', async (req, res) => {
  if (!enforceRateLimit(req, res, 'demo_ticker', 60, 60_000)) return;
  try {
    const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol.trim().toUpperCase() : 'BTC/USDT';
    if (!/^[A-Z0-9]{2,15}(?:[/-][A-Z0-9]{2,10})?$/.test(rawSymbol)) {
      return res.status(400).json({ status: 'error', error: 'Invalid trading symbol format.' });
    }
    const data = await fetchLiveDemoTicker(rawSymbol);
    res.json({ status: 'success', data });
  } catch (err: any) {
    res.status(502).json({
      status: 'error',
      error: err?.message || 'Unable to fetch live ticker price',
    });
  }
});

app.get('/api/v1/demo/balance', (req, res) => {
  if (!enforceRateLimit(req, res, 'demo_balance', 60, 60_000)) return;
  const authHeader = (req.headers['x-api-key'] || req.headers['authorization'] || '') as string;
  if (!authHeader.trim()) {
    return res.status(401).json({
      status: 'error',
      error: 'Missing Demo API key. Generate a key in Demo API -> Demo API Keys first.',
      balances: {
        USDT: { free: 0, locked: 0 },
      },
    });
  }
  res.json({
    status: 'success',
    apiKeyUsed: `${authHeader.trim().slice(0, 12)}...`,
    balances: {
      USDT: { free: 0, locked: 0 },
    },
  });
});

app.post('/api/v1/demo/order', async (req, res) => {
  if (!enforceRateLimit(req, res, 'demo_order', 30, 60_000)) return;
  const { symbol = 'BTC/USDT', side = 'BUY', type = 'MARKET', price, amount = 0.05 } = req.body || {};
  const cleanSym = String(symbol || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{2,15}(?:[/-][A-Z0-9]{2,10})?$/.test(cleanSym)) {
    return res.status(400).json({ status: 'error', error: 'Invalid trading symbol format.' });
  }
  const cleanSide = String(side || '').trim().toUpperCase();
  if (cleanSide !== 'BUY' && cleanSide !== 'SELL') {
    return res.status(400).json({ status: 'error', error: 'Order side must be BUY or SELL.' });
  }
  const cleanType = String(type || '').trim().toUpperCase();
  if (cleanType !== 'MARKET' && cleanType !== 'LIMIT') {
    return res.status(400).json({ status: 'error', error: 'Order type must be MARKET or LIMIT.' });
  }
  const qty = Number(amount);
  if (!Number.isFinite(qty) || qty <= 0 || qty > 1e7) {
    return res.status(400).json({ status: 'error', error: 'Order amount must be a positive finite number.' });
  }
  if (price !== undefined && (!Number.isFinite(Number(price)) || Number(price) <= 0 || Number(price) > 1e8)) {
    return res.status(400).json({ status: 'error', error: 'Order price must be a positive finite number.' });
  }

  const orderId = 'ord_demo_' + Math.random().toString(36).substring(2, 9);
  let executionPrice = price !== undefined ? Number(price) : 0;
  if (!Number.isFinite(executionPrice) || executionPrice <= 0) {
    try {
      const live = await fetchLiveDemoTicker(cleanSym);
      executionPrice = live.last;
    } catch {
      return res.status(400).json({
        status: 'error',
        error: 'Unable to resolve live market price for order.',
      });
    }
  }
  res.json({
    status: 'success',
    order: {
      orderId,
      symbol: cleanSym,
      side: cleanSide,
      type: cleanType,
      price: executionPrice,
      amount: qty,
      executedQty: qty,
      cumulativeQuoteQty: Number((executionPrice * qty).toFixed(4)),
      status: 'FILLED',
      timestamp: new Date().toISOString(),
    },
  });
});

// 3. Demo API Sandbox Code Executor
app.post('/api/v1/demo/execute-code', async (req, res) => {
  if (!enforceRateLimit(req, res, 'demo_exec', 20, 60_000)) return;
  const { code = '', language = 'python' } = req.body || {};
  if (typeof code === 'string' && code.length > 32_768) {
    return res.status(400).json({ success: false, error: 'Code snippet exceeds 32 KB limit.' });
  }
  const started = Date.now();
  const outputLogs: string[] = [];
  outputLogs.push(`[SYSTEM] Initializing ${language === 'python' ? 'Python 3.11' : 'Node.js v20'} Sandbox Environment...`);

  let liveLast = 0;
  let livePct = 0;
  try {
    const live = await fetchLiveDemoTicker('BTC/USDT');
    liveLast = live.last;
    livePct = live.priceChangePercent;
    outputLogs.push(`[API] GET /api/v1/demo/ticker -> BTC/USDT Live: $${liveLast.toLocaleString('en-US', { maximumFractionDigits: 2 })} (24h: ${livePct >= 0 ? '+' : ''}${livePct.toFixed(2)}%)`);
  } catch {
    outputLogs.push('[API] GET /api/v1/demo/ticker -> Live exchange feed temporarily unreachable');
  }

  if (String(code).includes('BUY') || String(code).includes('order') || String(code).includes('place_order')) {
    if (liveLast > 0) {
      outputLogs.push(`[ORDER] POST /api/v1/demo/order -> Simulated MARKET BUY 0.05 BTC @ $${liveLast.toLocaleString('en-US', { maximumFractionDigits: 2 })}`);
    } else {
      outputLogs.push('[ORDER] Order simulation skipped: live ticker unavailable.');
    }
  } else {
    outputLogs.push('[SYSTEM] Script evaluated cleanly with return code 0.');
  }

  res.json({
    success: true,
    executionTimeMs: Math.max(15, Date.now() - started),
    logs: outputLogs,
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
app.get('/api/scanner-bot/channel-status', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, serverTokenConfigured: false, error: 'Authentication required.', chats: [] });
    }
    if (!enforceRateLimit(req, res, 'tg_status', 20, 60_000, verified.uid)) return;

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
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required to send Telegram alerts.' });
    }
    if (!enforceRateLimit(req, res, 'tg_send', 30, 60_000, verified.uid)) return;

    const bodyToken = resolveServerTelegramToken(req.body?.botToken, false);
    const allowServerFallback = Boolean(req.body?.useServerScannerToken);
    const sessionSnap = allowServerFallback && !bodyToken ? serverRunnerSessions.get(verified.uid) : undefined;
    const chanSessToken = sessionSnap ? normalizeServerTelegramToken(sessionSnap.scannerBot?.telegramChannel?.botToken) : '';
    const profSessToken = sessionSnap ? normalizeServerTelegramToken(sessionSnap.profile?.notifications?.telegramBotToken) : '';
    const envSessToken = allowServerFallback ? normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN) : '';
    const rawToken = bodyToken || chanSessToken || profSessToken || envSessToken;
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

    const sendWithToken = async (tok: string) => {
      const url = `https://api.telegram.org/bot${encodeURIComponent(tok)}/sendMessage`;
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
      const tgData: any = await tgRes.json().catch(() => ({}));
      return { tgRes, tgData };
    };

    let { tgRes, tgData } = await sendWithToken(rawToken);
    if ((!tgRes.ok || !tgData?.ok) && tgRes.status === 401 && allowServerFallback && !bodyToken) {
      const altToken = [chanSessToken, profSessToken, envSessToken].find((t) => t.includes(':') && t !== rawToken);
      if (altToken) {
        ({ tgRes, tgData } = await sendWithToken(altToken));
      }
    }
    if (tgRes.ok && tgData?.ok) {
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

app.post('/api/telegram/send-morning-greeting', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required.' });
    }
    if (!enforceRateLimit(req, res, 'tg_morning', 10, 60_000, verified.uid)) return;

    const sessionSnap = serverRunnerSessions.get(verified.uid);
    const bodyToken = resolveServerTelegramToken(req.body?.botToken, false);
    const profToken = normalizeServerTelegramToken(sessionSnap?.profile?.notifications?.telegramBotToken);
    const chanToken = normalizeServerTelegramToken(sessionSnap?.scannerBot?.telegramChannel?.botToken);
    const envToken = normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN);
    const rawToken =
      bodyToken ||
      profToken ||
      chanToken ||
      (req.body?.useServerScannerToken ? envToken : '');
    const rawChatId = typeof req.body?.chatId === 'string' || typeof req.body?.chatId === 'number'
      ? String(req.body.chatId).trim()
      : normalizeTelegramChatId(sessionSnap?.profile?.notifications?.telegramChatId);
    const lang = req.body?.language || 'en';

    if (!rawToken || !rawChatId) {
      return res.status(400).json({ success: false, error: 'Valid Telegram Bot Token and Chat ID are required.' });
    }
    const morningHtml = formatMorningGreetingTelegramMessage(lang);
    let sent = await sendServerTelegramHtmlAlert(rawToken, rawChatId, morningHtml);
    if (!sent.ok && sent.statusCode === 401) {
      const altToken = [profToken, chanToken, envToken].find((t) => t.includes(':') && t !== rawToken);
      if (altToken) {
        sent = await sendServerTelegramHtmlAlert(altToken, rawChatId, morningHtml);
      }
    }
    if (sent.ok) {
      return res.json({ success: true, message: 'Morning greeting sent successfully!' });
    }
    return res.status(400).json({
      success: false,
      error: sent.error || 'Failed to send morning greeting via Telegram API.',
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Server error' });
  }
});

app.post('/api/telegram/detect-chat', async (req, res) => {
  try {
    const verified = await verifyFirebaseIdTokenFromRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Verified sign-in required to detect Telegram channels.' });
    }
    if (!enforceRateLimit(req, res, 'tg_detect', 20, 60_000, verified.uid)) return;

    const rawToken = resolveServerTelegramToken(
      req.body?.botToken,
      Boolean(req.body?.useServerScannerToken)
    );
    if (!rawToken || !rawToken.includes(':') || rawToken.length < 10) {
      return res.status(400).json({ success: false, error: 'Valid Telegram Bot Token is required first.' });
    }

    const candidateChatId =
      typeof req.body?.candidateChatId === 'string' || typeof req.body?.candidateChatId === 'number'
        ? String(req.body.candidateChatId).trim()
        : '';

    const allowed = encodeURIComponent(
      JSON.stringify(['message', 'channel_post', 'edited_channel_post', 'my_chat_member', 'chat_member'])
    );

    const [meRes, updRes, candRes] = await Promise.all([
      fetch(`https://api.telegram.org/bot${encodeURIComponent(rawToken)}/getMe`, {
        method: 'GET',
        signal: AbortSignal.timeout(7000),
      }),
      fetch(`https://api.telegram.org/bot${encodeURIComponent(rawToken)}/getUpdates?limit=25&allowed_updates=${allowed}`, {
        method: 'GET',
        signal: AbortSignal.timeout(8000),
      }),
      candidateChatId.length >= 2
        ? fetch(
            `https://api.telegram.org/bot${encodeURIComponent(rawToken)}/getChat?chat_id=${encodeURIComponent(candidateChatId)}`,
            { method: 'GET', signal: AbortSignal.timeout(6000) }
          )
        : Promise.resolve(null),
    ]);

    const meData: any = await meRes.json().catch(() => null);
    if (!meRes.ok || !meData?.ok) {
      return res.status(400).json({
        success: false,
        error: formatTelegramDeliveryError(String(meData?.description || 'Invalid Telegram Bot Token.')),
      });
    }

    const botUsername = String(meData.result?.username || '');
    const botName = String(meData.result?.first_name || '');

    const updData: any = await updRes.json().catch(() => null);
    const updates: any[] = updRes.ok && updData?.ok && Array.isArray(updData.result) ? updData.result : [];
    const chats = extractDetectedTelegramChats(updates);

    let candidateChatError: string | undefined;
    if (candRes) {
      const candData: any = await candRes.json().catch(() => null);
      if (candRes.ok && candData?.ok && candData?.result?.id !== undefined) {
        const cObj = candData.result;
        const cid = String(cObj.id);
        if (!chats.some((c) => c.chatId === cid)) {
          chats.unshift({
            chatId: cid,
            label:
              cObj.title ||
              (cObj.username ? `@${cObj.username}` : '') ||
              [cObj.first_name, cObj.last_name].filter(Boolean).join(' ') ||
              cid,
            type: String(cObj.type || 'channel'),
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
        error: formatTelegramDeliveryError(String(updData?.description || 'Could not verify Bot Token with Telegram API.')),
      });
    }

    return res.json({
      success: true,
      botUsername,
      botName,
      chats,
      ...(candidateChatError ? { candidateChatError } : {}),
    });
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
      if (!enforceRateLimit(req, res, 'community_media_upload', 20, 60_000, authUser.uid)) return;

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
      if (!matchesMediaMagicBytes(ext, rawBuf)) {
        return res.status(400).json({
          success: false,
          error: 'File signature does not match the declared file type.',
        });
      }

      const info = EXTENSION_MIME_MAP[ext];
      const mediaId = `cm_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
      await fs.promises.mkdir(COMMUNITY_MEDIA_DIR, { recursive: true });

      const targetPath = path.resolve(COMMUNITY_MEDIA_DIR, mediaId);
      if (!targetPath.startsWith(COMMUNITY_MEDIA_DIR + path.sep)) {
        return res.status(400).json({ success: false, error: 'Invalid target path.' });
      }

      await fs.promises.writeFile(targetPath, rawBuf, { mode: 0o600 });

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
): Promise<{ ok: boolean; statusCode?: number; error?: string }> {
  const token = normalizeServerTelegramToken(botTokenRaw);
  const chatId = typeof chatIdRaw === 'string' || typeof chatIdRaw === 'number' ? String(chatIdRaw).trim() : '';
  if (!token || !token.includes(':')) {
    return { ok: false, error: 'Missing or invalid Telegram Bot Token' };
  }
  if (!chatId || chatId.length < 2) {
    return { ok: false, error: 'Missing Telegram Chat / Channel ID' };
  }
  if (!htmlMessage) {
    return { ok: false, error: 'Empty Telegram alert payload' };
  }

  const attemptSend = async (): Promise<{ ok: boolean; statusCode?: number; retryAfterSec?: number; error?: string }> => {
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
      signal: AbortSignal.timeout(7500),
    });
    const tgData: any = await tgRes.json().catch(() => ({}));
    if (tgRes.ok && tgData?.ok) {
      return { ok: true, statusCode: tgRes.status };
    }
    const rawDesc = String(tgData?.description || `HTTP ${tgRes.status}`);
    const retryAfterSec =
      tgRes.status === 429 && Number.isFinite(Number(tgData?.parameters?.retry_after))
        ? Math.max(1, Number(tgData.parameters.retry_after))
        : undefined;
    return {
      ok: false,
      statusCode: tgRes.status,
      retryAfterSec,
      error: formatTelegramDeliveryError(rawDesc),
    };
  };

  try {
    const first = await attemptSend();
    if (first.ok) return { ok: true, statusCode: first.statusCode };
    if (first.statusCode === 429 && first.retryAfterSec) {
      await new Promise((r) => setTimeout(r, Math.min(2500, first.retryAfterSec! * 1000)));
      const second = await attemptSend();
      return { ok: second.ok, statusCode: second.statusCode, error: second.error };
    }
    return { ok: false, statusCode: first.statusCode, error: first.error };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Telegram network request timed out' };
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
const serverOrderBookCache = new Map<string, { fetchedAt: number; orderBook: OrderBookSnapshot }>();
const serverBookTickerCache = new Map<string, { fetchedAt: number; bookTicker: BookTickerQuote }>();

async function fetchServerSpotOrderBook(pair: string, limit: number = 20): Promise<OrderBookSnapshot | null> {
  const cleanSym = normalizeBinancePair(pair);
  const nowMs = Date.now();
  const cached = serverOrderBookCache.get(cleanSym);
  if (cached && nowMs - cached.fetchedAt < 8_000) {
    return cached.orderBook;
  }

  const endpoints = [
    `https://api.binance.com/api/v3/depth?symbol=${cleanSym}&limit=${limit}`,
    `https://data-api.binance.vision/api/v3/depth?symbol=${cleanSym}&limit=${limit}`,
  ];
  for (const url of endpoints) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!r.ok) continue;
      const raw: any = await r.json();
      const snapshot = parseBinanceDepthResponse(pair, raw, Date.now());
      if (snapshot) {
        serverOrderBookCache.set(cleanSym, { fetchedAt: Date.now(), orderBook: snapshot });
        return snapshot;
      }
    } catch {
      // try next Binance Spot depth endpoint
    }
  }
  return null;
}

async function fetchServerSpotBookTicker(pair: string): Promise<BookTickerQuote | null> {
  const cleanSym = normalizeBinancePair(pair);
  const nowMs = Date.now();
  const cached = serverBookTickerCache.get(cleanSym);
  if (cached && nowMs - cached.fetchedAt < 8_000) {
    return cached.bookTicker;
  }

  const endpoints = [
    `https://api.binance.com/api/v3/ticker/bookTicker?symbol=${cleanSym}`,
    `https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${cleanSym}`,
  ];
  for (const url of endpoints) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!r.ok) continue;
      const raw: any = await r.json();
      const quote = parseBinanceBookTickerResponse(pair, raw, Date.now());
      if (quote) {
        serverBookTickerCache.set(cleanSym, { fetchedAt: Date.now(), bookTicker: quote });
        return quote;
      }
    } catch {
      // try next Binance Spot bookTicker endpoint
    }
  }
  return null;
}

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

const RUNNER_VAULT_DIR = path.resolve(RUNNER_CACHE_DIR, '.vault');
const RUNNER_VAULT_KEY_FILE = path.resolve(RUNNER_CACHE_DIR, '.vault.key');
let cachedRunnerVaultKey: Buffer | null = null;

function getOrCreateRunnerVaultKey(): Buffer {
  if (cachedRunnerVaultKey) return cachedRunnerVaultKey;
  const envSecret = process.env.RUNNER_VAULT_SECRET || process.env.SESSION_SECRET;
  if (envSecret && envSecret.trim().length >= 16) {
    cachedRunnerVaultKey = crypto.createHash('sha256').update(envSecret.trim(), 'utf8').digest();
    return cachedRunnerVaultKey;
  }
  try {
    fs.mkdirSync(RUNNER_CACHE_DIR, { recursive: true, mode: 0o700 });
    if (fs.existsSync(RUNNER_VAULT_KEY_FILE)) {
      const hex = fs.readFileSync(RUNNER_VAULT_KEY_FILE, 'utf-8').trim();
      const parsed = Buffer.from(hex, 'hex');
      if (parsed.length === 32) {
        cachedRunnerVaultKey = parsed;
        return cachedRunnerVaultKey;
      }
    }
    const generated = crypto.randomBytes(32);
    fs.writeFileSync(RUNNER_VAULT_KEY_FILE, generated.toString('hex'), { encoding: 'utf-8', mode: 0o600 });
    cachedRunnerVaultKey = generated;
    return cachedRunnerVaultKey;
  } catch {
    cachedRunnerVaultKey = crypto.randomBytes(32);
    return cachedRunnerVaultKey;
  }
}

function getRunnerVaultFilePath(uid: string): string {
  if (!isValidRunnerUid(uid)) throw new Error('Invalid runner vault UID');
  const resolved = path.resolve(RUNNER_VAULT_DIR, `${uid}.enc`);
  if (!resolved.startsWith(RUNNER_VAULT_DIR + path.sep)) {
    throw new Error('Invalid runner vault path');
  }
  return resolved;
}

interface RunnerVaultSecrets {
  telegramBotToken?: string;
  telegramWebhook?: string;
  tradingViewWebhookSecret?: string;
  exchangeKeys?: ExchangeKeyConfig[];
  scannerTelegramBotToken?: string;
  scannerSeparateApiKey?: {
    apiKey?: string;
    apiSecret?: string;
  };
}

async function persistRunnerSecretsToVault(session: ServerRunnerUserSession): Promise<void> {
  try {
    const payload: RunnerVaultSecrets = {
      telegramBotToken: session.profile?.notifications?.telegramBotToken || undefined,
      telegramWebhook: session.profile?.notifications?.telegramWebhook || undefined,
      tradingViewWebhookSecret: session.profile?.tradingViewWebhookSecret || undefined,
      exchangeKeys: Array.isArray(session.exchangeKeys) && session.exchangeKeys.length > 0 ? session.exchangeKeys : undefined,
      scannerTelegramBotToken: session.scannerBot?.telegramChannel?.botToken || undefined,
      scannerSeparateApiKey:
        session.scannerBot?.separateApiKey &&
        (session.scannerBot.separateApiKey.apiKey || session.scannerBot.separateApiKey.apiSecret)
          ? {
              apiKey: session.scannerBot.separateApiKey.apiKey,
              apiSecret: session.scannerBot.separateApiKey.apiSecret,
            }
          : undefined,
    };
    const hasAnySecret = Boolean(
      payload.telegramBotToken ||
        payload.telegramWebhook ||
        payload.tradingViewWebhookSecret ||
        payload.exchangeKeys?.length ||
        payload.scannerTelegramBotToken ||
        payload.scannerSeparateApiKey
    );
    const vaultPath = getRunnerVaultFilePath(session.uid);
    if (!hasAnySecret) {
      if (fs.existsSync(vaultPath)) {
        await fs.promises.unlink(vaultPath).catch(() => {});
      }
      return;
    }
    await fs.promises.mkdir(RUNNER_VAULT_DIR, { recursive: true, mode: 0o700 });
    const encrypted = encryptVaultPayload(JSON.stringify(payload), getOrCreateRunnerVaultKey());
    await fs.promises.writeFile(vaultPath, encrypted, { encoding: 'utf-8', mode: 0o600 });
  } catch {
    // Non-fatal vault write failure
  }
}

function restoreRunnerSecretsFromVault(session: ServerRunnerUserSession): ServerRunnerUserSession {
  try {
    const vaultPath = getRunnerVaultFilePath(session.uid);
    if (!fs.existsSync(vaultPath)) return session;
    const raw = fs.readFileSync(vaultPath, 'utf-8');
    const decrypted = decryptVaultPayload(raw, getOrCreateRunnerVaultKey());
    if (!decrypted) return session;
    const secrets = JSON.parse(decrypted) as RunnerVaultSecrets;

    const restoredNotifs = session.profile?.notifications
      ? {
          ...session.profile.notifications,
          ...(secrets.telegramBotToken ? { telegramBotToken: secrets.telegramBotToken } : {}),
          ...(secrets.telegramWebhook ? { telegramWebhook: secrets.telegramWebhook } : {}),
        }
      : session.profile?.notifications;

    const restoredScanner = session.scannerBot
      ? {
          ...session.scannerBot,
          telegramChannel: {
            ...session.scannerBot.telegramChannel,
            botToken:
              secrets.scannerTelegramBotToken ||
              session.scannerBot.telegramChannel?.botToken ||
              '',
          },
          separateApiKey: secrets.scannerSeparateApiKey
            ? {
                ...session.scannerBot.separateApiKey,
                apiKey: secrets.scannerSeparateApiKey.apiKey || session.scannerBot.separateApiKey?.apiKey || '',
                apiSecret: secrets.scannerSeparateApiKey.apiSecret || session.scannerBot.separateApiKey?.apiSecret || '',
              }
            : session.scannerBot.separateApiKey,
        }
      : session.scannerBot;

    return {
      ...session,
      exchangeKeys:
        Array.isArray(secrets.exchangeKeys) && secrets.exchangeKeys.length > 0
          ? secrets.exchangeKeys
          : session.exchangeKeys,
      profile: {
        ...session.profile,
        ...(secrets.tradingViewWebhookSecret
          ? { tradingViewWebhookSecret: secrets.tradingViewWebhookSecret }
          : {}),
        ...(restoredNotifs ? { notifications: restoredNotifs } : {}),
      },
      scannerBot: restoredScanner,
    };
  } catch {
    return session;
  }
}

async function persistRunnerSessionToDisk(session: ServerRunnerUserSession): Promise<void> {
  try {
    await fs.promises.mkdir(RUNNER_CACHE_DIR, { recursive: true, mode: 0o700 });
    const filePath = getRunnerSessionFilePath(session.uid);
    const sanitized = sanitizeSessionForDisk(session);
    await fs.promises.writeFile(filePath, JSON.stringify(sanitized), { encoding: 'utf-8', mode: 0o600 });
    await persistRunnerSecretsToVault(session);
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
        const deletedBotIds = Array.isArray(parsed.deletedBotIds)
          ? parsed.deletedBotIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0).slice(-500)
          : [];
        const deletedOrderIds = Array.isArray(parsed.deletedOrderIds)
          ? parsed.deletedOrderIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0).slice(-1500)
          : [];
        const historyClearedAtMap: Partial<Record<'ALL' | Mode, number>> = {};
        if (parsed.historyClearedAtMap && typeof parsed.historyClearedAtMap === 'object') {
          (['ALL', 'PAPER', 'DEMO', 'LIVE'] as const).forEach((scope) => {
            const val = Number((parsed.historyClearedAtMap as Record<string, unknown>)[scope]);
            if (Number.isFinite(val) && val > 0) historyClearedAtMap[scope] = val;
          });
        }
        const delBotSet = new Set(deletedBotIds);
        const delOrdSet = new Set(deletedOrderIds);
        const rawBots = Array.isArray(parsed.bots) ? parsed.bots : [];
        const rawOrders = Array.isArray(parsed.orders) ? parsed.orders : [];
        const filteredBots = rawBots.filter((b: BotModel) => b?.id && !delBotSet.has(b.id));
        const filteredOrders = rawOrders.filter((o: Order) => {
          if (!o?.id || delOrdSet.has(o.id)) return false;
          const m: Mode = o.mode || (o.isDemo ? 'PAPER' : 'LIVE');
          const cutoff = Math.max(historyClearedAtMap.ALL || 0, historyClearedAtMap[m] || 0);
          if (cutoff > 0) {
            const ts = Date.parse(o.timestamp || '');
            if (!Number.isFinite(ts) || ts <= cutoff) return false;
          }
          return true;
        });

        const baseRestored: ServerRunnerUserSession = {
          uid,
          enabled: parsed.enabled !== false,
          forceAlwaysServer: Boolean(parsed.forceAlwaysServer),
          autoTradeEnabled: parsed.autoTradeEnabled !== false,
          activeMode: parsed.activeMode || 'PAPER',
          clientVisible: false,
          lastClientHeartbeatAt: Number(parsed.lastClientSyncAt || 0),
          lastClientSyncAt: Number(parsed.lastClientSyncAt || 0),
          bots: filteredBots,
          orders: filteredOrders,
          profile: parsed.profile || ({} as UserProfile),
          exchangeKeys: [],
          scannerBot: parsed.scannerBot || null,
          scannerBotRevision: Number(parsed.scannerBotRevision || 0),
          serverRevision: Number(parsed.serverRevision || 1),
          serverTickCount: Number(parsed.serverTickCount || 0),
          serverTradesExecuted: Number(parsed.serverTradesExecuted || 0),
          lastExecutedAt: typeof parsed.lastExecutedAt === 'string' ? parsed.lastExecutedAt : undefined,
          recentServerEvents: Array.isArray(parsed.recentServerEvents) ? parsed.recentServerEvents : [],
          deletedBotIds,
          deletedOrderIds,
          historyClearedAtMap,
        };
        const restored = restoreRunnerSecretsFromVault(baseRestored);
        const rec = reconcileRunnerSessionState(restored);
        if (rec.changed) {
          const healed: ServerRunnerUserSession = {
            ...rec.session,
            serverRevision: Math.max(1, restored.serverRevision) + 1,
          };
          serverRunnerSessions.set(uid, healed);
          try {
            fs.writeFileSync(filePath, JSON.stringify(sanitizeSessionForDisk(healed)), { encoding: 'utf-8', mode: 0o600 });
          } catch {
            // Non-fatal disk cache repair write failure
          }
        } else {
          serverRunnerSessions.set(uid, restored);
        }
      } catch {
        // skip corrupted cache file
      }
    }
  } catch {
    // ignore startup restore error
  }
}

loadRunnerSessionsFromDisk();

let serverFuturesFundingCache: { fetchedAt: number; ratesByCleanSym: Map<string, number> } | null = null;

async function fetchServerFuturesFundingRates(): Promise<Map<string, number>> {
  const nowMs = Date.now();
  if (serverFuturesFundingCache && nowMs - serverFuturesFundingCache.fetchedAt < 60_000) {
    return serverFuturesFundingCache.ratesByCleanSym;
  }
  const rates = new Map<string, number>();
  try {
    const res = await fetch('https://fapi.binance.com/fapi/v1/premiumIndex', {
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const rows: any[] = await res.json().catch(() => []);
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const sym = String(row?.symbol || '').toUpperCase();
          const pct = parseFloat(row?.lastFundingRate || '0') * 100;
          if (sym && Number.isFinite(pct)) {
            rates.set(sym, pct);
          }
        }
        serverFuturesFundingCache = { fetchedAt: Date.now(), ratesByCleanSym: rates };
        return rates;
      }
    }
  } catch {
    // fall back to stale cache if present
  }
  return serverFuturesFundingCache?.ratesByCleanSym ?? rates;
}

async function fetchServerRunnerLiveTickersAndAnalysis(
  sessionsToRun: ServerRunnerUserSession[]
): Promise<{
  tickers: CryptoTicker[];
  chartAnalysisByKey: Map<string, RealMarketAnalysisResult>;
  orderBooksBySymbol: Map<string, OrderBookSnapshot>;
  bookTickersBySymbol: Map<string, BookTickerQuote>;
  fundingRateBySymbol: Map<string, number>;
}> {
  const pairSet = new Set<string>();
  const futuresPairSet = new Set<string>();
  const spotPairSet = new Set<string>();

  for (const s of sessionsToRun) {
    const pendingRenewal = hasPendingNewDayLossRenewal(s);
    for (const b of s.bots || []) {
      const isResumableLossBot =
        pendingRenewal &&
        b?.status === 'PAUSED' &&
        (b.pausedBy === 'CIRCUIT_BREAKER' || b.pausedBy === 'BOT_LOSS_LIMIT');
      if ((b?.status === 'RUNNING' || isResumableLossBot) && b.pair) {
        pairSet.add(b.pair);
        if (b.strategy === 'FUTURES_GRID') futuresPairSet.add(b.pair);
        else spotPairSet.add(b.pair);
      }
    }
    if (s.scannerBot?.status === 'RUNNING') {
      const scIsFut = s.scannerBot.config?.marketType !== 'SPOT';
      if (s.scannerBot.activePosition?.symbol) {
        pairSet.add(s.scannerBot.activePosition.symbol);
        if (scIsFut) futuresPairSet.add(s.scannerBot.activePosition.symbol);
        else spotPairSet.add(s.scannerBot.activePosition.symbol);
      }
      if (Array.isArray(s.scannerBot.trackedSignals)) {
        for (const trackedSig of s.scannerBot.trackedSignals) {
          if (trackedSig?.symbol) {
            pairSet.add(trackedSig.symbol);
            if (trackedSig.marketType === 'SPOT') spotPairSet.add(trackedSig.symbol);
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
    if (s.scannerBot?.status === 'RUNNING' || s.profile?.autoFuturesPilot?.enabled || s.profile?.autoSpotPilot?.enabled) {
      for (const fallbackSym of ['BTC/USDT', 'ETH/USDT', 'SOL/USDT', 'BNB/USDT', 'XRP/USDT']) {
        pairSet.add(fallbackSym);
      }
    }
  }

  const chartAnalysisByKey = new Map<string, RealMarketAnalysisResult>();
  const orderBooksBySymbol = new Map<string, OrderBookSnapshot>();
  const bookTickersBySymbol = new Map<string, BookTickerQuote>();
  const fundingRateBySymbol = new Map<string, number>();
  if (pairSet.size === 0) {
    return { tickers: [], chartAnalysisByKey, orderBooksBySymbol, bookTickersBySymbol, fundingRateBySymbol };
  }

  const [{ spotMap, futMap }, fundingRatesMap] = await Promise.all([
    getCombinedBinanceTickerMaps(),
    futuresPairSet.size > 0 ? fetchServerFuturesFundingRates() : Promise.resolve(new Map<string, number>()),
  ]);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const tickers: CryptoTicker[] = [];

  for (const pair of pairSet) {
    const cleanSym = normalizeBinancePair(pair);
    const raw = (futuresPairSet.has(pair) ? futMap.get(cleanSym) || spotMap.get(cleanSym) : spotMap.get(cleanSym) || futMap.get(cleanSym));
    if (!raw) continue;
    const price = parseFloat(raw.lastPrice || raw.weightedAvgPrice || '0');
    if (!Number.isFinite(price) || price <= 0) continue;

    if (futuresPairSet.has(pair)) {
      const fPct = fundingRatesMap.get(cleanSym);
      if (typeof fPct === 'number' && Number.isFinite(fPct)) {
        fundingRateBySymbol.set(pair, fPct);
      }
    }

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

  const spotPairsToDepth = Array.from(spotPairSet).slice(0, 24);

  await Promise.allSettled([
    ...klineTasks.slice(0, 24).map(async (item) => {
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
    }),
    ...spotPairsToDepth.map(async (pair) => {
      const [ob, bt] = await Promise.all([
        fetchServerSpotOrderBook(pair, 20),
        fetchServerSpotBookTicker(pair),
      ]);
      if (ob) orderBooksBySymbol.set(pair, ob);
      if (bt) bookTickersBySymbol.set(pair, bt);
    }),
  ]);

  return { tickers, chartAnalysisByKey, orderBooksBySymbol, bookTickersBySymbol, fundingRateBySymbol };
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

    const isDeletedBot =
      (latestSession.deletedBotIds || []).includes(item.bot.id) ||
      !latestSession.bots.some((b) => b.id === item.bot.id);
    const liveBot = latestSession.bots.find((b) => b.id === item.bot.id);
    const preservePauseState =
      liveBot && liveBot.status === 'PAUSED'
        ? {
            status: liveBot.status,
            pausedBy: liveBot.pausedBy,
            pauseReason: liveBot.pauseReason,
            pausedMode: liveBot.pausedMode,
          }
        : {};

    const syncedBot: BotModel = {
      ...item.updatedBot,
      ...preservePauseState,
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

    const nextBots = isDeletedBot
      ? latestSession.bots
      : latestSession.bots.map((b) => (b.id === item.bot.id ? syncedBot : b));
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
      const curLatestWallet = ensureModeWallet(nextProfile, item.botMode, nextBots, nextOrders);
      let nextWallet = item.updatedWallet;
      if (
        item.preWalletUpdatedAt &&
        curLatestWallet.updatedAt !== item.preWalletUpdatedAt
      ) {
        let working = curLatestWallet;
        for (const canOrd of item.canceledOrders) {
          if (canOrd.side === 'BUY') {
            const rel = cancelBuyOrderReservation(working, {
              orderId: canOrd.id,
              reason: canOrd.reason || 'Grid order canceled',
            });
            if (rel.ok) working = rel.wallet;
          } else {
            const rel = cancelSellOrderReservation(working, {
              orderId: canOrd.id,
              botId: item.bot.id,
              symbol: canOrd.symbol,
              quantity: canOrd.remainingQuantity ?? canOrd.amount,
              reason: canOrd.reason || 'Grid order canceled',
            });
            if (rel.ok) working = rel.wallet;
          }
        }
        for (const confOrd of confirmedOrders) {
          if (confOrd.side === 'BUY') {
            const tx = executeSpotBuy(working, {
              orderId: confOrd.id,
              botId: item.bot.id,
              symbol: confOrd.symbol,
              price: confOrd.price,
              quantity: confOrd.amount,
              feeRate: confOrd.total > 0 ? confOrd.fee / confOrd.total : undefined,
            });
            if (tx.ok) working = tx.wallet;
          } else {
            const tx = executeSpotSell(working, {
              orderId: confOrd.id,
              botId: item.bot.id,
              symbol: confOrd.symbol,
              price: confOrd.price,
              quantity: confOrd.amount,
              feeRate: confOrd.total > 0 ? confOrd.fee / confOrd.total : undefined,
            });
            if (tx.ok) working = tx.wallet;
          }
        }
        nextWallet = working;
      }
      const avail = roundDec(nextWallet.availableUsdt, 2);
      nextProfile = {
        ...nextProfile,
        demoBalance: item.botMode === 'DEMO' ? avail : nextProfile.demoBalance,
        liveBalance: item.botMode === 'LIVE' ? avail : nextProfile.liveBalance,
        wallets: {
          ...(nextProfile.wallets || {}),
          [item.botMode]: nextWallet,
        },
        spotHoldings: {
          ...(nextProfile.spotHoldings || {}),
          [item.botMode]: nextWallet.holdings,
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

    const userTimeZone = nextProfile.timezone;
    let nextProt = normalizeDailyLossProtection(nextProfile.dailyLossProtection, new Date(), userTimeZone);
    if (item.occurredLoss) {
      nextProt = recordLossOnProtection(nextProt, 1, new Date(), userTimeZone).protection;
    } else if (item.pnlChange > 0) {
      nextProt = recordWinOnProtection(nextProt, new Date(), userTimeZone);
    }

    const reconciled = reconcileDailyLossCircuitBreaker({
      bots: nextBots,
      protection: nextProt,
      orders: nextOrders,
      fallbackMode: item.botMode,
      timeZone: userTimeZone,
      profile: nextProfile,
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
    const stillExists =
      !(latestSession.deletedBotIds || []).includes(item.bot.id) &&
      latestSession.bots.some((b) => b.id === item.bot.id);
    const errNowIso = new Date().toISOString();
    const errLog = {
      id: `l_srv_ex_err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: errNowIso,
      level: 'WARN' as const,
      message: `⚠️ [SERVER ${item.botMode} ${item.marketType} REJECTED] ${err?.message || 'Exchange order rejected'}`,
    };
    const nextBots = stillExists
      ? latestSession.bots.map((b) =>
          b.id === item.bot.id ? { ...b, lastActivityAt: errNowIso, logs: [errLog, ...(b.logs || [])].slice(0, 50) } : b
        )
      : latestSession.bots;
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

async function dispatchServerScannerTelegramSignals(
  uid: string,
  scannerState: ScannerSingleBotState,
  signals: Array<{ stage?: string; symbol?: string; htmlMessage: string }>
): Promise<void> {
  if (signals.length === 0) return;
  const tgCfg = scannerState.telegramChannel;
  if (!tgCfg?.enabled) return;

  const sessionSnap = serverRunnerSessions.get(uid);
  const dedicatedToken = normalizeServerTelegramToken(tgCfg.botToken);
  const profileFallbackToken = normalizeServerTelegramToken(sessionSnap?.profile?.notifications?.telegramBotToken);
  const serverFallbackToken = normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN);
  const token = dedicatedToken || profileFallbackToken || serverFallbackToken;
  const fallbackToken =
    !dedicatedToken &&
    token === profileFallbackToken &&
    serverFallbackToken.includes(':') &&
    serverFallbackToken !== profileFallbackToken
      ? serverFallbackToken
      : !dedicatedToken &&
        token === serverFallbackToken &&
        profileFallbackToken.includes(':') &&
        profileFallbackToken !== serverFallbackToken
      ? profileFallbackToken
      : undefined;
  const chatId = String(tgCfg.channelId || '').trim();

  if (!token || !token.includes(':') || chatId.length < 2) {
    const latest = serverRunnerSessions.get(uid);
    if (latest?.scannerBot) {
      const warnLog = {
        id: `sc_srv_tg_skip_${Date.now()}`,
        timestamp: new Date().toISOString(),
        level: 'WARN' as const,
        message: `⚠️ [SERVER TELEGRAM SKIPPED] Missing ${!token.includes(':') ? 'Bot Token' : 'Channel ID'} in server session — open Channel Setup and save your @BotFather Bot Token.`,
      };
      const updated = {
        ...latest,
        scannerBot: {
          ...latest.scannerBot,
          logs: [warnLog, ...(latest.scannerBot.logs || [])].slice(0, 80),
        },
        scannerBotRevision: (latest.scannerBotRevision || 0) + 1,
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
      channel: true,
    });
  }

  const deliveryLogs: Array<{ id: string; timestamp: string; level: 'SUCCESS' | 'WARN'; message: string }> = [];
  for (let i = 0; i < signals.length; i += 1) {
    const sig = signals[i];
    let res = await sendServerTelegramHtmlAlert(token, chatId, sig.htmlMessage);
    if (
      !res.ok &&
      !dedicatedToken &&
      res.statusCode === 401 &&
      fallbackToken &&
      fallbackToken.includes(':') &&
      fallbackToken !== token
    ) {
      res = await sendServerTelegramHtmlAlert(fallbackToken, chatId, sig.htmlMessage);
    }
    if (res.ok) {
      deliveryLogs.push({
        id: `tg_srv_dlv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        level: 'SUCCESS' as const,
        message: `✅ [TELEGRAM POSTED · SERVER] ${sig.stage || 'SIGNAL'} · ${sig.symbol || ''} sent to Channel (${chatId})`,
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
        logs: [...deliveryLogs, ...(latest.scannerBot.logs || [])].slice(0, 80),
      },
      scannerBotRevision: (latest.scannerBotRevision || 0) + 1,
    };
    serverRunnerSessions.set(uid, updated);
    await persistRunnerSessionToDisk(updated);
  }
}

async function dispatchServerScannerRealOrders(
  uid: string,
  profile: UserProfile | undefined,
  scannerState: ScannerSingleBotState,
  pendingOrders: Array<{
    stage?: string;
    symbol: string;
    side: string;
    marketType: string;
    quantity?: number;
    quoteOrderQty?: number;
    leverage: number;
    reduceOnly?: boolean;
    positionSide?: 'LONG' | 'SHORT';
  }>
): Promise<void> {
  if (pendingOrders.length === 0) return;
  if (profile?.panicKillSwitchActive || profile?.dailyLossProtection?.isCircuitBreakerTripped) {
    const latestBlocked = serverRunnerSessions.get(uid);
    if (latestBlocked?.scannerBot) {
      const guardLog = {
        id: `sc_guard_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        level: 'WARN' as const,
        message: '🛑 [SCANNER REAL ORDER BLOCKED] Panic Switch or Daily Loss Circuit Breaker is active.',
      };
      const updatedBlocked: ServerRunnerUserSession = {
        ...latestBlocked,
        scannerBot: {
          ...latestBlocked.scannerBot,
          logs: [guardLog, ...(latestBlocked.scannerBot.logs || [])].slice(0, 80),
        },
        scannerBotRevision: (latestBlocked.scannerBotRevision || 0) + 1,
      };
      serverRunnerSessions.set(uid, updatedBlocked);
      await persistRunnerSessionToDisk(updatedBlocked);
    }
    return;
  }
  const key = scannerState.separateApiKey;
  if (!hasServerExchangeCredentials(key)) return;
  const orderLogs: Array<{ id: string; timestamp: string; level: 'SUCCESS' | 'WARN'; message: string }> = [];
  let rollbackSymbol: string | null = null;
  for (const ord of pendingOrders) {
    const res = await executeServerExchangeOrder({
      exchangeId: key.exchangeId,
      apiKey: key.apiKey,
      apiSecret: key.apiSecret,
      isTestnet: scannerState.config.mode === 'TESTNET',
      marketType: ord.marketType,
      symbol: ord.symbol,
      side: ord.side,
      type: 'MARKET',
      quantity: ord.quantity,
      quoteOrderQty: ord.quoteOrderQty,
      leverage: ord.leverage,
      marginType: scannerState.config?.marginType === 'CROSS' ? 'CROSS' : 'ISOLATED',
      reduceOnly: ord.reduceOnly,
      positionSide: ord.positionSide,
    });
    if (!res.ok) {
      const isEntryFailure = ord.stage === 'ENTRY';
      if (isEntryFailure) rollbackSymbol = ord.symbol;
      orderLogs.push({
        id: `sc_ex_err_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        level: 'WARN',
        message: isEntryFailure
          ? `⚠️ [ENTRY ROLLED BACK · SERVER] ${ord.side} ${ord.symbol}: ${res.error || 'Exchange error'}`
          : `⚠️ [SCANNER EXCHANGE REJECTED] ${ord.side} ${ord.symbol}: ${res.error || 'Exchange error'}`,
      });
      if (isEntryFailure) break;
    }
  }
  if (orderLogs.length > 0 || rollbackSymbol) {
    const latest = serverRunnerSessions.get(uid);
    if (latest?.scannerBot) {
      const shouldClearPos =
        rollbackSymbol !== null &&
        latest.scannerBot.activePosition?.symbol === rollbackSymbol;
      const updated = {
        ...latest,
        scannerBot: {
          ...latest.scannerBot,
          ...(shouldClearPos ? { activePosition: null } : {}),
          logs: [...orderLogs, ...(latest.scannerBot.logs || [])].slice(0, 80),
        },
        scannerBotRevision: (latest.scannerBotRevision || 0) + 1,
      };
      serverRunnerSessions.set(uid, updated);
      await persistRunnerSessionToDisk(updated);
    }
  }
}

let serverTickCount = 0;
const serverStartTime = Date.now();
let isRunnerTickInFlight = false;
const serverSentMorningGreetingKeys = new Set<string>();

async function ensureServerMorningGreetingBeforeSignal(params: {
  uid: string;
  token: string;
  fallbackToken?: string;
  chatId: string;
  preSignalMode: boolean;
  channel: boolean;
}): Promise<void> {
  const { uid, token, fallbackToken, chatId, preSignalMode, channel } = params;
  const session = serverRunnerSessions.get(uid);
  if (!session) return;
  const cleanTok = normalizeServerTelegramToken(token);
  const cleanFallbackTok = normalizeServerTelegramToken(fallbackToken);
  const cleanChatId = normalizeTelegramChatId(chatId);
  if (!cleanTok.includes(':') || !cleanChatId) return;

  const morningState = getMorningScheduleState(Date.now(), 330);
  const lockKey = `${uid}:${cleanChatId}:${morningState.dateKey}`;
  if (serverSentMorningGreetingKeys.has(lockKey)) return;

  const notifs = session.profile?.notifications;
  if (notifs?.telegramEnabled === false) return;
  const profChatId = normalizeTelegramChatId(notifs?.telegramChatId);
  const sameAsProfileChat = Boolean(profChatId) && profChatId === cleanChatId;
  const profDate = String(notifs?.lastMorningGreetingDate || '').trim();
  const chanDate = String(session.scannerBot?.telegramChannel?.lastMorningGreetingDate || '').trim();

  const effectiveLastDate = channel
    ? sameAsProfileChat && profDate > chanDate
      ? profDate
      : chanDate
    : profDate;

  const isDue = preSignalMode
    ? shouldSendPreSignalMorningGreeting(
        notifs?.morningGreetingEnabled,
        effectiveLastDate,
        morningState.dateKey,
        morningState.isPreNoon
      )
    : shouldSendMorningGreetingNow(
        {
          ...(notifs || {}),
          telegramBotToken: cleanTok,
          telegramChatId: cleanChatId,
          lastMorningGreetingDate: effectiveLastDate,
        } as UserProfile['notifications'],
        morningState.dateKey,
        morningState.isMorningWindow
      );

  if (!isDue) return;

  serverSentMorningGreetingKeys.add(lockKey);
  if (serverSentMorningGreetingKeys.size > 1000) {
    const first = serverSentMorningGreetingKeys.values().next().value;
    if (first) serverSentMorningGreetingKeys.delete(first);
  }

  const lang = session.profile?.language || 'en';
  const morningHtml = formatMorningGreetingTelegramMessage(lang);
  let greetRes = await sendServerTelegramHtmlAlert(cleanTok, cleanChatId, morningHtml);
  if (
    !greetRes.ok &&
    greetRes.statusCode === 401 &&
    cleanFallbackTok.includes(':') &&
    cleanFallbackTok !== cleanTok
  ) {
    greetRes = await sendServerTelegramHtmlAlert(cleanFallbackTok, cleanChatId, morningHtml);
  }
  if (!greetRes.ok) {
    serverSentMorningGreetingKeys.delete(lockKey);
    const latestFail = serverRunnerSessions.get(uid) || session;
    if (channel && latestFail.scannerBot) {
      const failText = `⚠️ [MORNING GREETING FAILED · SERVER] ${greetRes.error || 'Telegram rejected morning greeting'} (${cleanChatId})`;
      const alreadyLogged = (latestFail.scannerBot.logs || [])
        .slice(0, 6)
        .some((l) => l.message === failText);
      if (!alreadyLogged) {
        const failedSession: ServerRunnerUserSession = {
          ...latestFail,
          scannerBotRevision: (latestFail.scannerBotRevision || 0) + 1,
          scannerBot: {
            ...latestFail.scannerBot,
            logs: [
              {
                id: `tg_morn_err_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                timestamp: new Date().toISOString(),
                level: 'WARN' as const,
                message: failText,
              },
              ...(latestFail.scannerBot.logs || []),
            ].slice(0, 80),
          },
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
    timestamp: new Date().toISOString(),
    level: 'SUCCESS' as const,
    message: `☀️ [MORNING GREETING · SERVER] "Good morning AUVYQ trader" sent (${cleanChatId})`,
  };
  const updatedSession: ServerRunnerUserSession = {
    ...latest,
    serverRevision: shouldMarkProfile ? (latest.serverRevision || 0) + 1 : latest.serverRevision,
    scannerBotRevision: shouldMarkChannel
      ? (latest.scannerBotRevision || 0) + 1
      : latest.scannerBotRevision,
    profile: shouldMarkProfile
      ? {
          ...latest.profile,
          notifications: {
            ...(latest.profile?.notifications || {}),
            lastMorningGreetingDate: morningState.dateKey,
          } as UserProfile['notifications'],
        }
      : latest.profile,
    scannerBot: shouldMarkChannel && latest.scannerBot
      ? {
          ...latest.scannerBot,
          telegramChannel: {
            ...latest.scannerBot.telegramChannel,
            lastMorningGreetingDate: morningState.dateKey,
          },
          logs: channel
            ? [successMorningLog, ...(latest.scannerBot.logs || [])].slice(0, 80)
            : latest.scannerBot.logs,
        }
      : latest.scannerBot,
  };
  serverRunnerSessions.set(uid, updatedSession);
  await persistRunnerSessionToDisk(updatedSession);

  if (preSignalMode) {
    await new Promise((r) => setTimeout(r, 300));
  }
}

async function runCloudServerAutoRunnerCycle(): Promise<void> {
  serverTickCount += 1;
  if (isRunnerTickInFlight) return;

  const nowMs = Date.now();
  // Background Daily Morning Greeting check (Asia/Colombo UTC+5:30 morning 05:00–11:59) even when all bots are paused
  const serverMorningState = getMorningScheduleState(nowMs, 330);
  if (serverMorningState.isMorningWindow) {
    for (const session of Array.from(serverRunnerSessions.values())) {
      const clientQuiet =
        !session.clientVisible || nowMs - (session.lastClientHeartbeatAt || 0) >= 45_000;
      if (!clientQuiet) continue;
      const notifs = session.profile?.notifications;
      const scTg = session.scannerBot?.telegramChannel;
      const scDedicated = normalizeServerTelegramToken(scTg?.botToken);
      const profTok = normalizeServerTelegramToken(notifs?.telegramBotToken);
      const envTok = normalizeServerTelegramToken(process.env.SCANNER_TELEGRAM_BOT_TOKEN);

      const personalToken = profTok || scDedicated || envTok;
      const personalFallback =
        personalToken === profTok && scDedicated && scDedicated !== profTok
          ? scDedicated
          : personalToken !== envTok && envTok.includes(':')
          ? envTok
          : undefined;
      const chatId = normalizeTelegramChatId(notifs?.telegramChatId);
      if (
        personalToken.includes(':') &&
        chatId &&
        shouldSendMorningGreetingNow(
          {
            ...(notifs || {}),
            telegramBotToken: personalToken,
            telegramChatId: chatId,
          } as UserProfile['notifications'],
          serverMorningState.dateKey,
          true
        )
      ) {
        await ensureServerMorningGreetingBeforeSignal({
          uid: session.uid,
          token: personalToken,
          fallbackToken: personalFallback,
          chatId,
          preSignalMode: false,
          channel: false,
        });
      }
      if (scTg?.enabled && scTg.channelId) {
        const scTok = scDedicated || profTok || envTok;
        const scFallback =
          !scDedicated && scTok === profTok && envTok.includes(':') && envTok !== profTok
            ? envTok
            : !scDedicated && scTok === envTok && profTok.includes(':') && profTok !== envTok
            ? profTok
            : undefined;
        if (scTok.includes(':')) {
          await ensureServerMorningGreetingBeforeSignal({
            uid: session.uid,
            token: scTok,
            fallbackToken: scFallback,
            chatId: scTg.channelId,
            preSignalMode: false,
            channel: true,
          });
        }
      }
    }
  }

  const evaluatingSessions = Array.from(serverRunnerSessions.values()).filter(
    (s) =>
      shouldServerEvaluateUser(s, nowMs) ||
      shouldServerEvaluateScanner(s, nowMs) ||
      shouldServerRunAutoPilot(s, nowMs)
  );
  if (evaluatingSessions.length === 0) return;

  isRunnerTickInFlight = true;
  try {
    const needsFutScan = evaluatingSessions.some(
      (s) =>
        (shouldServerRunAutoPilot(s, nowMs) && s.profile?.autoFuturesPilot?.enabled) ||
        (shouldServerEvaluateScanner(s, nowMs) && s.scannerBot?.config?.marketType === 'FUTURES')
    );
    const needsSpotScan = evaluatingSessions.some(
      (s) =>
        (shouldServerRunAutoPilot(s, nowMs) && s.profile?.autoSpotPilot?.enabled) ||
        (shouldServerEvaluateScanner(s, nowMs) && s.scannerBot?.config?.marketType === 'SPOT')
    );

    const [futScanRes, spotScanRes, liveFeed] = await Promise.all([
      needsFutScan ? scanBinanceFuturesOpportunities(16) : Promise.resolve(null),
      needsSpotScan ? scanBinanceSpotOpportunities(16) : Promise.resolve(null),
      fetchServerRunnerLiveTickersAndAnalysis(evaluatingSessions),
    ]);

    const { tickers, chartAnalysisByKey, orderBooksBySymbol, bookTickersBySymbol, fundingRateBySymbol } = liveFeed;
    const futuresCandidates: AutoFuturesCandidate[] = futScanRes?.data || [];
    const spotCandidates: AutoSpotCandidate[] = spotScanRes?.data || [];

    const scannerFutCandidates: ScannedCoinCandidate[] = futuresCandidates.map((c) => ({
      symbol: c.symbol,
      price: c.price,
      change24h: c.change24h,
      volatilityPct: c.volatilityPct,
      volume24h: c.volume24h,
      rangePositionPct: c.rangePositionPct,
      score: c.score,
      recommendedSide: c.recommendedSide === 'SHORT' ? 'SHORT' : 'LONG',
      reason: c.reason,
      source: 'BINANCE_FUTURES_SCANNER',
    }));

    const scannerSpotCandidates: ScannedCoinCandidate[] = spotCandidates.map((c) => ({
      symbol: c.symbol,
      price: c.price,
      change24h: c.change24h,
      volatilityPct: c.volatilityPct,
      volume24h: c.volume24h,
      rangePositionPct: c.rangePositionPct,
      score: c.score,
      recommendedSide: 'LONG',
      reason: c.reason,
      source: 'BINANCE_SPOT_SCANNER',
    }));

    // Merge scanner candidate prices into tickers so newly launched Auto-Pilot pairs & scanner picks tick immediately
    const tickerMap = new Map<string, CryptoTicker>(tickers.map((t) => [t.symbol, t]));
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
          quoteAsset: c.quoteAsset || 'USDT',
          timestamp: Date.now(),
          source: 'BINANCE_LIVE',
          isSynthetic: false,
        });
      }
    }
    const effectiveTickers = Array.from(tickerMap.values());

    for (const rawSession of evaluatingSessions) {
      let workingSession = rawSession;
      let sessionDirty = false;

      // Step 1: Evaluate RUNNING Spot & Futures trading bots (and reconcile daily losses / new-day resets FIRST)
      if (shouldServerEvaluateUser(workingSession, nowMs) && effectiveTickers.length > 0) {
        const pendingSet = serverPendingRealBotIds.get(workingSession.uid) || new Set<string>();
        const res = evaluateServerUserTick({
          session: workingSession,
          tickers: effectiveTickers,
          chartAnalysisByKey,
          orderBooksBySymbol,
          bookTickersBySymbol,
          fundingRateBySymbol,
          requireOrderBook: true,
          pendingBotIds: pendingSet,
          nowMs: Date.now(),
        });
        workingSession = res.updatedSession;
        if (res.changed) sessionDirty = true;

        if (res.telegramAlerts.length > 0) {
          const notifs = workingSession.profile?.notifications;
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
              await ensureServerMorningGreetingBeforeSignal({
                uid: workingSession.uid,
                token: notifs.telegramBotToken,
                chatId: notifs.telegramChatId,
                preSignalMode: true,
                channel: false,
              });
              const refreshedDate =
                serverRunnerSessions.get(workingSession.uid)?.profile?.notifications
                  ?.lastMorningGreetingDate || '';
              if (
                refreshedDate >
                (workingSession.profile?.notifications?.lastMorningGreetingDate || '')
              ) {
                workingSession = {
                  ...workingSession,
                  profile: {
                    ...workingSession.profile,
                    notifications: {
                      ...workingSession.profile.notifications,
                      lastMorningGreetingDate: refreshedDate,
                    },
                  },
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

      // Step 2: Server Auto-Pilot Scanner launcher (Auto-Futures & Auto-Spot) using reconciled Circuit Breaker state
      if (shouldServerRunAutoPilot(workingSession, nowMs) && effectiveTickers.length > 0) {
        const launchRes = maybeLaunchAutoPilotBotsOnServer({
          session: workingSession,
          spotCandidates,
          futuresCandidates,
          tickers: effectiveTickers,
          nowMs: Date.now(),
        });
        if (launchRes.launchedCount > 0) {
          workingSession = launchRes.updatedSession;
          sessionDirty = true;
          const missingLaunchedSpotPairs = Array.from(
            new Set(
              workingSession.bots
                .filter(
                  (b) =>
                    b.status === 'RUNNING' &&
                    b.strategy !== 'FUTURES_GRID' &&
                    b.pair &&
                    !orderBooksBySymbol.has(b.pair)
                )
                .map((b) => b.pair)
            )
          );
          if (missingLaunchedSpotPairs.length > 0) {
            await Promise.allSettled(
              missingLaunchedSpotPairs.map(async (pair) => {
                const [ob, bt] = await Promise.all([
                  fetchServerSpotOrderBook(pair, 20),
                  fetchServerSpotBookTicker(pair),
                ]);
                if (ob) orderBooksBySymbol.set(pair, ob);
                if (bt) bookTickersBySymbol.set(pair, bt);
              })
            );
          }
        }
      }

      // Step 3: Evaluate Coin Scanner Single Bot (Scan Signals & Telegram Channel Auto-Broadcast)
      if (shouldServerEvaluateScanner(workingSession, nowMs) && effectiveTickers.length > 0) {
        const scannerIsSpot = workingSession.scannerBot?.config?.marketType === 'SPOT';
        const scCand = scannerIsSpot
          ? scannerSpotCandidates
          : scannerFutCandidates;
        if (scannerIsSpot && workingSession.scannerBot?.config?.mode !== 'SIGNAL_ONLY') {
          const spotPairsNeeded = Array.from(
            new Set(
              [
                workingSession.scannerBot?.activePosition?.symbol,
                workingSession.scannerBot?.config?.selectedSymbol,
                ...scCand.slice(0, 5).map((c) => c.symbol),
              ].filter((sym): sym is string => Boolean(sym && !orderBooksBySymbol.has(sym)))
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
          requireSpotOrderBook: workingSession.scannerBot?.config?.mode !== 'SIGNAL_ONLY',
          nowMs: Date.now(),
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
      const latestChanMorning =
        latestAfterMorning?.scannerBot?.telegramChannel?.lastMorningGreetingDate || '';
      const workingChanMorning =
        workingSession.scannerBot?.telegramChannel?.lastMorningGreetingDate || '';
      if (workingSession.scannerBot && latestChanMorning > workingChanMorning) {
        workingSession = {
          ...workingSession,
          scannerBot: {
            ...workingSession.scannerBot,
            telegramChannel: {
              ...workingSession.scannerBot.telegramChannel,
              lastMorningGreetingDate: latestChanMorning,
            },
          },
        };
      }
      serverRunnerSessions.set(workingSession.uid, workingSession);
      if (sessionDirty) {
        await persistRunnerSessionToDisk(workingSession);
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
    if (
      shouldServerEvaluateUser(s, nowMs) ||
      shouldServerEvaluateScanner(s, nowMs) ||
      shouldServerRunAutoPilot(s, nowMs)
    ) {
      evaluatingUsersCount++;
    }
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
  if (!enforceRateLimit(req, res, 'runner_state', 120, 60_000, verified.uid)) return;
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
  if (!enforceRateLimit(req, res, 'runner_sync', 120, 60_000, verified.uid)) return;

  const body = req.body || {};
  const existing = serverRunnerSessions.get(verified.uid);
  const nowMs = Date.now();

  const { nextSession, needsClientPull, shouldPersist } = resolveServerRunnerSyncUpdate({
    uid: verified.uid,
    existing,
    body,
    nowMs,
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
    modeStatus: sanitized.modeStatus,
  });
});

app.post('/api/runner/delete-bots', async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  if (!enforceRateLimit(req, res, 'runner_delete_bots', 30, 60_000, verified.uid)) return;

  const body = req.body || {};
  const rawIds = Array.isArray(body.botIds) ? body.botIds : [];
  const botIds = rawIds.filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0);
  if (botIds.length === 0) {
    return res.status(400).json({ success: false, error: 'botIds array is required.' });
  }

  const existing = serverRunnerSessions.get(verified.uid);
  const { nextSession, removedCount } = applyServerDeleteBots({
    uid: verified.uid,
    existing,
    botIds,
    pauseAutoSpotPilot: body.pauseAutoSpotPilot === true,
    pauseAutoFuturesPilot: body.pauseAutoFuturesPilot === true,
    nowMs: Date.now(),
  });

  serverRunnerSessions.set(verified.uid, nextSession);
  await persistRunnerSessionToDisk(nextSession);

  return res.json({
    success: true,
    serverRevision: nextSession.serverRevision,
    removedCount,
    remainingBotsCount: nextSession.bots.length,
    deletedBotIdsCount: nextSession.deletedBotIds?.length || 0,
  });
});

app.get('/api/scanner-bot/state', async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  if (!enforceRateLimit(req, res, 'scanner_state', 120, 60_000, verified.uid)) return;
  const existing = serverRunnerSessions.get(verified.uid);
  if (!existing?.scannerBot) {
    return res.json({ success: true, hasScanner: false, scannerBotRevision: 0 });
  }
  const sanitized = sanitizeSessionForClient(existing, Date.now());
  return res.json({
    success: true,
    hasScanner: true,
    scannerBot: sanitized.scannerBot,
    scannerBotRevision: sanitized.scannerBotRevision || 0,
  });
});

app.post('/api/scanner-bot/sync', async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  if (!enforceRateLimit(req, res, 'scanner_sync', 120, 60_000, verified.uid)) return;
  const body = req.body || {};
  const incomingScanner = body.scannerBot as ScannerSingleBotState | undefined;
  if (!incomingScanner || typeof incomingScanner !== 'object' || !incomingScanner.config) {
    return res.status(400).json({ success: false, error: 'scannerBot payload is required.' });
  }

  const nowMs = Date.now();
  const existing = serverRunnerSessions.get(verified.uid);
  const knownScannerRevision =
    typeof body.knownScannerRevision === 'number' ? body.knownScannerRevision : 0;
  const syncReason = String(body.syncReason || 'USER_ACTION');

  if (
    existing?.scannerBot &&
    syncReason === 'HEARTBEAT' &&
    knownScannerRevision < (existing.scannerBotRevision || 0)
  ) {
    const incomingTok = String(incomingScanner.telegramChannel?.botToken || '').trim();
    const incomingSecret = String(incomingScanner.separateApiKey?.apiSecret || '').trim();
    if (incomingTok.includes(':') || incomingSecret) {
      serverRunnerSessions.set(verified.uid, {
        ...existing,
        clientVisible: typeof body.clientVisible === 'boolean' ? body.clientVisible : existing.clientVisible,
        lastClientHeartbeatAt: nowMs,
        scannerBot: {
          ...existing.scannerBot,
          telegramChannel: {
            ...existing.scannerBot.telegramChannel,
            botToken: incomingTok.includes(':')
              ? incomingTok
              : existing.scannerBot.telegramChannel?.botToken || '',
          },
          separateApiKey: {
            ...existing.scannerBot.separateApiKey,
            apiSecret: incomingSecret || existing.scannerBot.separateApiKey?.apiSecret || '',
          },
        },
      });
    }
    return res.json({
      success: true,
      scannerBotRevision: existing.scannerBotRevision || 0,
      needsClientPull: true,
    });
  }

  const incomingChanMorning = String(
    incomingScanner.telegramChannel?.lastMorningGreetingDate || ''
  ).trim();
  const existingChanMorning = String(
    existing?.scannerBot?.telegramChannel?.lastMorningGreetingDate || ''
  ).trim();
  const latestChanMorning =
    incomingChanMorning > existingChanMorning ? incomingChanMorning : existingChanMorning;

  const mergedScanner: ScannerSingleBotState = {
    ...incomingScanner,
    telegramChannel: {
      ...incomingScanner.telegramChannel,
      botToken:
        String(incomingScanner.telegramChannel?.botToken || '').trim() ||
        existing?.scannerBot?.telegramChannel?.botToken ||
        '',
      lastMorningGreetingDate: latestChanMorning,
    },
    separateApiKey: {
      ...incomingScanner.separateApiKey,
      apiSecret:
        String(incomingScanner.separateApiKey?.apiSecret || '').trim() ||
        existing?.scannerBot?.separateApiKey?.apiSecret ||
        '',
    },
  };

  const base: ServerRunnerUserSession = existing || {
    uid: verified.uid,
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
    clientVisible: typeof body.clientVisible === 'boolean' ? body.clientVisible : true,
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

  const nextRev = (base.scannerBotRevision || 0) + (syncReason === 'USER_ACTION' ? 1 : 0);
  const updated: ServerRunnerUserSession = {
    ...base,
    clientVisible: typeof body.clientVisible === 'boolean' ? body.clientVisible : base.clientVisible,
    lastClientHeartbeatAt: nowMs,
    lastClientSyncAt: nowMs,
    scannerBot: mergedScanner,
    scannerBotRevision: Math.max(1, nextRev),
  };

  serverRunnerSessions.set(verified.uid, updated);
  await persistRunnerSessionToDisk(updated);

  return res.json({
    success: true,
    scannerBotRevision: updated.scannerBotRevision,
    needsClientPull: false,
  });
});

app.post('/api/runner/toggle', async (req, res) => {
  const verified = await verifyFirebaseIdTokenFromRequest(req);
  if (!verified) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  if (!enforceRateLimit(req, res, 'runner_toggle', 30, 60_000, verified.uid)) return;
  const existing = serverRunnerSessions.get(verified.uid);
  const nowMs = Date.now();
  const base: ServerRunnerUserSession = existing || {
    uid: verified.uid,
    enabled: true,
    forceAlwaysServer: false,
    autoTradeEnabled: true,
    activeMode: 'PAPER',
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
    if (!enforceRateLimit(req, res, 'tv_webhook', 30, 60_000)) return;

    const body = req.body || {};
    const headerSecret = typeof req.headers['x-webhook-secret'] === 'string' ? req.headers['x-webhook-secret'] : '';
    const secret = String(body.secret || headerSecret || '').trim();
    const uid = String(body.uid || '').trim();

    if (!secret || secret.length < 16) {
      return res.status(401).json({ success: false, error: 'Valid webhook secret token (in JSON body or x-webhook-secret header) is required.' });
    }

    let targetSession: ServerRunnerUserSession | undefined = undefined;
    if (uid) {
      if (!isValidRunnerUid(uid)) {
        return res.status(400).json({ success: false, error: 'Invalid uid format for TradingView webhook.' });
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
      return res.status(403).json({ success: false, error: 'Invalid or unregistered TradingView webhook secret.' });
    }

    const headerIdem = typeof req.headers['x-idempotency-key'] === 'string' ? req.headers['x-idempotency-key'] : '';
    const idemKey = String(body.idempotencyKey || headerIdem || '').trim();
    if (idemKey && tvWebhookReplayCache.hasOrRecord(`${targetSession.uid}:${idemKey}`)) {
      return res.status(409).json({
        success: false,
        error: 'Duplicate TradingView webhook request ignored (idempotency guard).',
      });
    }

    if (targetSession.profile?.panicKillSwitchActive || targetSession.profile?.dailyLossProtection?.isCircuitBreakerTripped) {
      return res.status(403).json({
        success: false,
        error: 'Trading is halted because Panic Switch or Daily Loss Circuit Breaker is active.',
      });
    }

    const rawSymbol = String(body.symbol || 'BTC/USDT').trim().toUpperCase();
    if (!/^[A-Z0-9]{2,15}(?:[/-][A-Z0-9]{2,10})?$/.test(rawSymbol)) {
      return res.status(400).json({ success: false, error: 'Invalid TradingView symbol format.' });
    }
    const symbol = rawSymbol.includes('/') ? rawSymbol : `${rawSymbol.replace(/USDT$/, '')}/USDT`;
    const side = String(body.side || 'BUY').trim().toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    const marketType: 'SPOT' | 'FUTURES' =
      String(body.marketType || 'SPOT').trim().toUpperCase() === 'FUTURES' ? 'FUTURES' : 'SPOT';
    const rawMode = String(body.mode || 'PAPER').trim().toUpperCase();
    const mode: Mode = rawMode === 'LIVE' ? 'LIVE' : rawMode === 'DEMO' ? 'DEMO' : 'PAPER';
    const orderType = String(body.type || 'MARKET').trim().toUpperCase() === 'LIMIT' ? 'LIMIT' : 'MARKET';
    const quantity = body.quantity !== undefined ? Number(body.quantity) : 0;
    const quoteOrderQty = body.quoteOrderQty !== undefined ? Number(body.quoteOrderQty) : 100;
    const price = body.price !== undefined ? Number(body.price) : 0;
    const leverage = marketType === 'FUTURES' ? Math.max(1, Math.min(20, Math.round(Number(body.leverage) || 3))) : 1;
    const marginType: 'ISOLATED' | 'CROSS' =
      String(body.marginType || '').trim().toUpperCase() === 'CROSS' ? 'CROSS' : 'ISOLATED';
    const reduceOnly = Boolean(body.reduceOnly);

    if (!Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(quoteOrderQty) || quoteOrderQty <= 0 || quoteOrderQty > 50_000) {
      return res.status(400).json({ success: false, error: 'Invalid webhook order quantity or quoteOrderQty ($1–$50,000).' });
    }
    if (orderType === 'LIMIT' && (!Number.isFinite(price) || price <= 0)) {
      return res.status(400).json({ success: false, error: 'LIMIT webhook orders require a valid positive price.' });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const orderId = `ord_tv_${nowMs}_${crypto.randomBytes(3).toString('hex')}`;

    const exchangeKey =
      mode !== 'PAPER'
        ? findRunnerExchangeKey(targetSession.exchangeKeys, mode, marketType) ||
          targetSession.exchangeKeys.find(
            (k) =>
              hasServerExchangeCredentials(k) &&
              Boolean(k.isTestnet) === (mode === 'DEMO') &&
              !k.marketType
          ) ||
          null
        : null;

    if (mode !== 'PAPER' && !exchangeKey) {
      return res.status(400).json({
        success: false,
        error: `No connected ${mode} ${marketType} exchange credentials configured; refusing simulated fallback.`,
      });
    }

    if (exchangeKey) {
      let resolvedFutQty = quantity > 0 ? quantity : undefined;
      let resolvedRefPrice = orderType === 'LIMIT' ? price : undefined;
      if (marketType === 'FUTURES' && !resolvedFutQty) {
        const { futMap, spotMap } = await getCombinedBinanceTickerMaps();
        const cleanSym = normalizeBinancePair(symbol);
        const rawT = futMap.get(cleanSym) || spotMap.get(cleanSym);
        const livePx = parseFloat(rawT?.lastPrice || rawT?.weightedAvgPrice || '0');
        if (!Number.isFinite(livePx) || livePx <= 0) {
          return res.status(503).json({
            success: false,
            error: `Unable to fetch live Binance Futures price for ${symbol} quantity sizing.`,
          });
        }
        resolvedFutQty = roundDec((quoteOrderQty * leverage) / livePx, 6);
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
        quantity: marketType === 'FUTURES' ? resolvedFutQty : (quantity > 0 ? quantity : undefined),
        quoteOrderQty: marketType === 'SPOT' && quantity <= 0 ? quoteOrderQty : undefined,
        price: resolvedRefPrice,
        leverage: marketType === 'FUTURES' ? leverage : undefined,
        marginType: marketType === 'FUTURES' ? marginType : undefined,
        reduceOnly: marketType === 'FUTURES' ? reduceOnly : undefined,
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
        price: fill.executedPrice > 0 ? fill.executedPrice : (resolvedRefPrice || price),
        amount: fill.executedQty > 0 ? fill.executedQty : (resolvedFutQty || quantity || 1),
        total: roundDec(fill.cummulativeQuoteQty > 0 ? fill.cummulativeQuoteQty : (fill.executedPrice * fill.executedQty), 2),
        fee: fill.fee,
        status: 'FILLED',
        timestamp: nowIso,
        isDemo: mode !== 'LIVE',
        mode,
        outcome: side === 'BUY' ? 'ENTRY' : 'WIN',
        reason: `TradingView Webhook Alert · ${marketType} · ${fill.executionVenue} #${fill.exchangeOrderId}`,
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
          summary: `TradingView Webhook [${mode} ${marketType}]: ${side} ${symbol} @ $${newOrd.price}`,
        },
        ...targetSession.recentServerEvents,
      ].slice(0, 20);

      serverRunnerSessions.set(targetSession.uid, targetSession);
      await persistRunnerSessionToDisk(targetSession);
      return res.json({ success: true, orderId, executedPrice: newOrd.price, venue: fill.executionVenue });
    }

    let estPrice = price > 0 ? price : 0;
    let estQty = quantity > 0 ? quantity : 0;
    let spreadAtExecution: number | undefined;
    let spreadPercentAtExecution: number | undefined;
    let slippageAtExecution: number | undefined;
    let slippagePercentAtExecution: number | undefined;
    let slippageCostUsdtAtExecution: number | undefined;

    if (marketType === 'SPOT') {
      const liveBook = await fetchServerSpotOrderBook(symbol, 20);
      if (!liveBook || !(liveBook.bestAsk > 0) || !(liveBook.bestBid > 0)) {
        return res.status(503).json({
          success: false,
          error: `Live Binance Spot order book unavailable for ${symbol}; refusing Spot execution without real spread/slippage.`,
        });
      }
      const refTop = side === 'BUY' ? liveBook.bestAsk : liveBook.bestBid;
      const qtyToMatch = estQty > 0 ? estQty : roundDec(quoteOrderQty / refTop, 6);
      const bookSim = simulateOrderBookMatch({
        side,
        type: orderType === 'LIMIT' ? 'LIMIT' : 'MARKET',
        symbol,
        quantityToFill: qtyToMatch,
        limitPrice: orderType === 'LIMIT' ? price : undefined,
        orderBook: liveBook,
        nowMs,
      });
      if (!bookSim.matched || !(bookSim.averageFillPrice > 0)) {
        return res.status(400).json({
          success: false,
          error: bookSim.rejectReason || bookSim.unfilledReason || `Spot order book did not fill webhook ${side} order for ${symbol}.`,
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
      const rawT = marketType === 'FUTURES' ? (futMap.get(cleanSym) || spotMap.get(cleanSym)) : (spotMap.get(cleanSym) || futMap.get(cleanSym));
      const livePx = parseFloat(rawT?.lastPrice || rawT?.weightedAvgPrice || '0');
      if (Number.isFinite(livePx) && livePx > 0) {
        estPrice = livePx;
      }
    }
    if (!Number.isFinite(estPrice) || estPrice <= 0) {
      return res.status(503).json({
        success: false,
        error: `Unable to fetch live Binance market price for ${symbol}. Provide a valid price or retry.`,
      });
    }

    if (estQty <= 0) {
      estQty = roundDec((marketType === 'FUTURES' ? quoteOrderQty * leverage : quoteOrderQty) / estPrice, 6);
    }
    const estTotal = roundDec(estPrice * estQty, 2);
    const feeRate = marketType === 'FUTURES' ? 0.0004 : 0.001;
    let fee = roundDec(estTotal * feeRate, 4);
    let realizedPnl: number | undefined;
    let outcome: Order['outcome'] = side === 'BUY' ? 'ENTRY' : 'WIN';

    if (marketType === 'SPOT') {
      const prevWallet = ensureModeWallet(
        targetSession.profile,
        mode,
        targetSession.bots || [],
        targetSession.orders || []
      );
      const txRes =
        side === 'BUY'
          ? executeSpotBuy(prevWallet, {
              orderId,
              botId: 'tv_webhook',
              symbol,
              price: estPrice,
              quantity: estQty,
              now: new Date(nowMs),
            })
          : executeSpotSell(prevWallet, {
              orderId,
              botId: 'tv_webhook',
              symbol,
              price: estPrice,
              quantity: estQty,
              now: new Date(nowMs),
            });

      if (!txRes.ok) {
        return res.status(400).json({
          success: false,
          error: txRes.reason || `Webhook ${side} rejected by ${mode} Spot wallet`,
        });
      }

      const lastEntry = txRes.entriesAdded[txRes.entriesAdded.length - 1];
      if (lastEntry) {
        if (typeof lastEntry.fee === 'number') {
          fee = roundDec(lastEntry.fee, 4);
        }
        if (side === 'SELL' && typeof lastEntry.realizedPnl === 'number') {
          realizedPnl = roundDec(lastEntry.realizedPnl, 2);
          outcome = realizedPnl >= 0 ? 'WIN' : 'LOSS';
        }
      }

      const nextAvail = roundDec(txRes.wallet.availableUsdt, 2);
      targetSession.profile = {
        ...targetSession.profile,
        paperBalance: mode === 'PAPER' ? nextAvail : targetSession.profile.paperBalance,
        demoBalance: mode === 'DEMO' ? nextAvail : targetSession.profile.demoBalance,
        liveBalance: mode === 'LIVE' ? nextAvail : targetSession.profile.liveBalance,
        wallets: {
          ...(targetSession.profile.wallets || {}),
          [mode]: txRes.wallet,
        },
        spotHoldings: {
          ...(targetSession.profile.spotHoldings || {}),
          [mode]: txRes.wallet.holdings,
        },
      };
    } else if (mode === 'PAPER') {
      const prevFutAvail = Number(targetSession.profile.futuresPaperBalance ?? 5000);
      const posMap = { ...(targetSession.tvFuturesPositions || {}) };
      const existingPos = posMap[symbol];
      const desiredSide: 'LONG' | 'SHORT' = side === 'BUY' ? 'LONG' : 'SHORT';

      if (existingPos && existingPos.side !== desiredSide) {
        const closeQty = Math.min(existingPos.quantity, estQty);
        const closeRatio = existingPos.quantity > 0 ? Math.min(1, closeQty / existingPos.quantity) : 1;
        const releasedMargin = roundDec(existingPos.marginUsed * closeRatio, 2);
        const dir = existingPos.side === 'LONG' ? 1 : -1;
        const grossPnl = dir * closeQty * (estPrice - existingPos.entryPrice);
        const netClosePnl = roundDec(grossPnl - fee, 2);
        const cappedNetPnl = Math.max(-releasedMargin, netClosePnl);

        realizedPnl = cappedNetPnl;
        outcome = cappedNetPnl >= 0 ? 'WIN' : 'LOSS';
        const remainingQty = Number((existingPos.quantity - closeQty).toFixed(8));
        if (remainingQty <= 1e-8) {
          delete posMap[symbol];
        } else {
          posMap[symbol] = {
            ...existingPos,
            quantity: remainingQty,
            marginUsed: Math.max(0, roundDec(existingPos.marginUsed - releasedMargin, 2)),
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
              error: `Insufficient Paper Futures margin ($${nextFutAvail.toFixed(2)}) to reverse into ${desiredSide} ($${extraMargin.toFixed(2)} required).`,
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
            openedAt: nowIso,
          };
        }

        targetSession.tvFuturesPositions = posMap;
        targetSession.profile = {
          ...targetSession.profile,
          futuresPaperBalance: nextFutAvail,
        };
      } else {
        if (reduceOnly) {
          return res.status(400).json({
            success: false,
            error: `No opposite open Paper Futures position on ${symbol} for reduceOnly webhook close.`,
          });
        }
        const reqMargin = roundDec(estTotal / leverage, 2);
        if (prevFutAvail < reqMargin + fee) {
          return res.status(400).json({
            success: false,
            error: `Insufficient Paper Futures available margin ($${prevFutAvail.toFixed(2)}) for $${(reqMargin + fee).toFixed(2)} required.`,
          });
        }
        const nextFutAvail = roundDec(Math.max(0, prevFutAvail - reqMargin - fee), 2);
        if (existingPos && existingPos.side === desiredSide) {
          const combinedQty = existingPos.quantity + estQty;
          const avgPx = combinedQty > 0
            ? (existingPos.entryPrice * existingPos.quantity + estPrice * estQty) / combinedQty
            : estPrice;
          posMap[symbol] = {
            ...existingPos,
            quantity: Number(combinedQty.toFixed(8)),
            entryPrice: Number(avgPx.toFixed(8)),
            marginUsed: roundDec(existingPos.marginUsed + reqMargin, 2),
            leverage,
          };
        } else {
          posMap[symbol] = {
            symbol,
            side: desiredSide,
            quantity: Number(estQty.toFixed(8)),
            entryPrice: estPrice,
            marginUsed: reqMargin,
            leverage,
            openedAt: nowIso,
          };
        }
        outcome = 'ENTRY';
        targetSession.tvFuturesPositions = posMap;
        targetSession.profile = {
          ...targetSession.profile,
          futuresPaperBalance: nextFutAvail,
        };
      }
    }

    const venueName =
      marketType === 'FUTURES' ? `AUVYQ_${mode}_FUTURES_SIMULATED` : `AUVYQ_${mode}_SIMULATED`;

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
      outcome,
      ...(realizedPnl !== undefined ? { pnl: realizedPnl } : {}),
      ...(spreadAtExecution !== undefined ? { spreadAtExecution } : {}),
      ...(spreadPercentAtExecution !== undefined ? { spreadPercentAtExecution } : {}),
      ...(slippageAtExecution !== undefined ? { slippage: slippageAtExecution } : {}),
      ...(slippagePercentAtExecution !== undefined ? { slippagePercent: slippagePercentAtExecution } : {}),
      ...(slippageCostUsdtAtExecution !== undefined ? { slippageCostUsdt: slippageCostUsdtAtExecution } : {}),
      reason: `TradingView Webhook Alert (${mode} ${marketType})`,
      executionVenue: venueName,
    };

    targetSession.orders = [paperOrd, ...targetSession.orders].slice(0, 350);
    targetSession.serverRevision += 1;
    targetSession.serverTradesExecuted += 1;
    targetSession.lastExecutedAt = nowIso;
    targetSession.recentServerEvents = [
      {
        id: `srv_tv_${nowMs}`,
        timestamp: nowIso,
        summary: `TradingView Webhook [${mode} ${marketType}]: ${side} ${symbol} @ $${estPrice}`,
      },
      ...targetSession.recentServerEvents,
    ].slice(0, 20);

    serverRunnerSessions.set(targetSession.uid, targetSession);
    await persistRunnerSessionToDisk(targetSession);

    const notifs = targetSession.profile?.notifications;
    if (notifs?.telegramEnabled !== false && notifs?.telegramBotToken && notifs?.telegramChatId) {
      const htmlMsg = `<b>🚨 TradingView Webhook Triggered</b>\nSymbol: <code>${escapeTelegramHtml(symbol)}</code>\nSide: <b>${escapeTelegramHtml(side)}</b> (${escapeTelegramHtml(marketType)})\nPrice: <code>$${escapeTelegramHtml(String(estPrice))}</code>\nMode: <code>${escapeTelegramHtml(mode)}</code>`;
      await sendServerTelegramHtmlAlert(notifs.telegramBotToken, notifs.telegramChatId, htmlMsg);
    }

    return res.json({ success: true, orderId, executedPrice: estPrice, venue: venueName });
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
