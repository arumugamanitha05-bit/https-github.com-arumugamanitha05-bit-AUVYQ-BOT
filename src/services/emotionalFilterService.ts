import {
  BotModel,
  CryptoNewsItem,
  CryptoTicker,
  EmotionalFilterConfig,
  EmotionalFilterSensitivity,
  MarketPanicLevel,
} from '../types/trading';
import { Language } from './languageService';

export const DEFAULT_EMOTIONAL_FILTER_CONFIG: EmotionalFilterConfig = {
  enabled: true,
  sensitivity: 'BALANCED',
  blockNewEntriesInPanic: true,
  autoTightenStopLossInPanic: true,
  pauseFuturesInExtremePanic: false,
  telegramPanicAlertEnabled: true,
};

export interface EmotionalPanicDriver {
  id:
    | 'BTC_DRAWDOWN'
    | 'MARKET_RED_BREADTH'
    | 'VOLATILITY_SPIKE'
    | 'NEWS_BEARISH_SENTIMENT'
    | 'DAILY_LOSS_STRESS';
  label: string;
  valueLabel: string;
  points: number;
  maxPoints: number;
  severity: 'NORMAL' | 'ELEVATED' | 'CRITICAL';
}

export interface MarketPanicAssessment {
  panicScore: number; // 0..100
  level: MarketPanicLevel;
  sensitivity: EmotionalFilterSensitivity;
  isProtectionActive: boolean;
  isManualOverrideActive: boolean;
  shouldBlockNewEntries: boolean;
  shouldTightenStopLoss: boolean;
  shouldPauseFutures: boolean;
  recommendedSpotMaxSlPct: number | null;
  recommendedFuturesMaxSlRoiPct: number | null;
  btcChange24h: number | null;
  redBreadthPct: number;
  sharpDumpCount: number;
  avgVolatilityPct: number;
  bearishNewsPct: number;
  drivers: EmotionalPanicDriver[];
  headline: string;
  actionSummary: string;
  evaluatedAtMs: number;
}

export interface AssessMarketPanicInput {
  tickers: CryptoTicker[];
  news?: CryptoNewsItem[];
  currentDayLosses?: number;
  maxLossesPerDay?: number;
  config?: Partial<EmotionalFilterConfig> | null;
  language?: Language;
  nowMs?: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function round1(val: number): number {
  return Math.round((val + Number.EPSILON) * 10) / 10;
}

export function normalizeEmotionalFilterConfig(
  raw?: Partial<EmotionalFilterConfig> | null
): EmotionalFilterConfig {
  const sensitivity: EmotionalFilterSensitivity =
    raw?.sensitivity === 'STRICT' ||
    raw?.sensitivity === 'CONSERVATIVE' ||
    raw?.sensitivity === 'BALANCED'
      ? raw.sensitivity
      : DEFAULT_EMOTIONAL_FILTER_CONFIG.sensitivity;

  return {
    enabled: raw?.enabled ?? DEFAULT_EMOTIONAL_FILTER_CONFIG.enabled,
    sensitivity,
    blockNewEntriesInPanic:
      raw?.blockNewEntriesInPanic ?? DEFAULT_EMOTIONAL_FILTER_CONFIG.blockNewEntriesInPanic,
    autoTightenStopLossInPanic:
      raw?.autoTightenStopLossInPanic ??
      DEFAULT_EMOTIONAL_FILTER_CONFIG.autoTightenStopLossInPanic,
    pauseFuturesInExtremePanic:
      raw?.pauseFuturesInExtremePanic ??
      DEFAULT_EMOTIONAL_FILTER_CONFIG.pauseFuturesInExtremePanic,
    telegramPanicAlertEnabled:
      raw?.telegramPanicAlertEnabled ??
      DEFAULT_EMOTIONAL_FILTER_CONFIG.telegramPanicAlertEnabled,
    manualPanicOverrideUntil:
      typeof raw?.manualPanicOverrideUntil === 'number'
        ? raw.manualPanicOverrideUntil
        : undefined,
  };
}

function getThresholds(sensitivity: EmotionalFilterSensitivity): {
  caution: number;
  panic: number;
  extreme: number;
} {
  if (sensitivity === 'STRICT') {
    return { caution: 30, panic: 50, extreme: 70 };
  }
  if (sensitivity === 'CONSERVATIVE') {
    return { caution: 48, panic: 70, extreme: 85 };
  }
  return { caution: 38, panic: 60, extreme: 78 };
}

export function assessMarketPanicState(
  input: AssessMarketPanicInput
): MarketPanicAssessment {
  const config = normalizeEmotionalFilterConfig(input.config);
  const lang: Language = input.language ?? 'en';
  const nowMs = input.nowMs ?? Date.now();

  const liveTickers = (input.tickers || []).filter(
    (t) =>
      t &&
      Number.isFinite(t.price) &&
      t.price > 0 &&
      t.isSynthetic !== true &&
      t.source !== 'SYNTHETIC' &&
      t.source !== 'FALLBACK'
  );
  const tickersUsed =
    liveTickers.length > 0
      ? liveTickers
      : (input.tickers || []).filter((t) => t && Number.isFinite(t.price) && t.price > 0);

  // 1. BTC Anchor Drawdown (max 30 pts)
  const btcTicker =
    tickersUsed.find((t) => t.symbol === 'BTC/USDT') ||
    tickersUsed.find((t) => (t.baseAsset || '').toUpperCase() === 'BTC');
  const btcChange24h =
    btcTicker && Number.isFinite(btcTicker.change24h) ? btcTicker.change24h : null;

  let btcSparkDropPct = 0;
  if (btcTicker && Array.isArray(btcTicker.sparkline) && btcTicker.sparkline.length >= 4) {
    const recentSlice = btcTicker.sparkline.slice(-8);
    const recentPeak = Math.max(...recentSlice);
    if (recentPeak > 0 && btcTicker.price < recentPeak) {
      btcSparkDropPct = ((recentPeak - btcTicker.price) / recentPeak) * 100;
    }
  }

  let btcPoints = 0;
  if (btcChange24h !== null && btcChange24h < 0) {
    btcPoints = clamp((Math.abs(btcChange24h) / 8) * 24, 0, 24);
  }
  btcPoints = clamp(btcPoints + clamp(btcSparkDropPct * 2.5, 0, 6), 0, 30);

  // 2. Market Sell-Off Breadth & Sharp Dumps (max 25 pts)
  let redCount = 0;
  let sharpDumpCount = 0;
  let volSum = 0;
  let volCount = 0;

  for (const tk of tickersUsed) {
    if (Number.isFinite(tk.change24h)) {
      if (tk.change24h < 0) redCount += 1;
      if (tk.change24h <= -4) sharpDumpCount += 1;
    }
    if (
      Number.isFinite(tk.high24h) &&
      Number.isFinite(tk.low24h) &&
      tk.high24h > tk.low24h &&
      tk.price > 0
    ) {
      volSum += ((tk.high24h - tk.low24h) / tk.price) * 100;
      volCount += 1;
    }
  }

  const totalTk = Math.max(1, tickersUsed.length);
  const redBreadthPct = tickersUsed.length > 0 ? round1((redCount / totalTk) * 100) : 0;
  const sharpDumpPct = tickersUsed.length > 0 ? (sharpDumpCount / totalTk) * 100 : 0;
  const breadthPoints = clamp(
    (redBreadthPct >= 50 ? ((redBreadthPct - 40) / 60) * 15 : (redBreadthPct / 50) * 4) +
      (sharpDumpPct / 50) * 10,
    0,
    25
  );

  // 3. Volatility Contraction / Range Expansion weighted by downside pressure (max 20 pts)
  const avgVolatilityPct = volCount > 0 ? round1(volSum / volCount) : 0;
  const downsideStress =
    redBreadthPct >= 50 || (btcChange24h !== null && btcChange24h <= -2) ? 1 : 0.25;
  const rawVolatilityPoints = clamp(
    avgVolatilityPct > 3 ? ((avgVolatilityPct - 3) / 11) * 20 : 0,
    0,
    20
  );
  const volatilityPoints = clamp(rawVolatilityPoints * downsideStress, 0, 20);

  // 4. Crypto News Bearish Sentiment (max 15 pts)
  const newsList = (input.news || []).slice(0, 24);
  let bearishWeight = 0;
  let totalNewsWeight = 0;
  let rawBearishCount = 0;
  for (const item of newsList) {
    const w = item.impact === 'HIGH' ? 2 : item.impact === 'MEDIUM' ? 1.3 : 1;
    totalNewsWeight += w;
    if (item.sentiment === 'BEARISH') {
      bearishWeight += w;
      rawBearishCount += 1;
    }
  }
  const bearishNewsPct =
    newsList.length > 0 ? round1((rawBearishCount / newsList.length) * 100) : 0;
  const weightedBearishRatio = totalNewsWeight > 0 ? bearishWeight / totalNewsWeight : 0;
  const newsPoints = clamp(weightedBearishRatio * 15, 0, 15);

  // 5. Daily Loss Stress / Revenge-Trade Risk (max 10 pts)
  const dayLosses = Math.max(0, Number(input.currentDayLosses ?? 0));
  const maxLosses = Math.max(1, Number(input.maxLossesPerDay ?? 3));
  const lossRatio = clamp(dayLosses / maxLosses, 0, 1);
  const lossPoints = clamp(lossRatio * 10, 0, 10);

  const panicScore = Math.round(
    clamp(btcPoints + breadthPoints + volatilityPoints + newsPoints + lossPoints, 0, 100)
  );

  const thresholds = getThresholds(config.sensitivity);
  const level: MarketPanicLevel =
    panicScore >= thresholds.extreme
      ? 'EXTREME_PANIC'
      : panicScore >= thresholds.panic
      ? 'PANIC'
      : panicScore >= thresholds.caution
      ? 'CAUTION'
      : 'CALM';

  const isManualOverrideActive =
    typeof config.manualPanicOverrideUntil === 'number' &&
    config.manualPanicOverrideUntil > nowMs;

  const isPanicOrExtreme = level === 'PANIC' || level === 'EXTREME_PANIC';
  const isProtectionActive =
    config.enabled && isPanicOrExtreme && !isManualOverrideActive;

  const shouldBlockNewEntries =
    isProtectionActive && config.blockNewEntriesInPanic;
  const shouldTightenStopLoss =
    isProtectionActive && config.autoTightenStopLossInPanic;
  const shouldPauseFutures =
    config.enabled &&
    !isManualOverrideActive &&
    level === 'EXTREME_PANIC' &&
    config.pauseFuturesInExtremePanic;

  const recommendedSpotMaxSlPct = shouldTightenStopLoss
    ? level === 'EXTREME_PANIC'
      ? 1.0
      : 1.5
    : null;
  const recommendedFuturesMaxSlRoiPct = shouldTightenStopLoss
    ? level === 'EXTREME_PANIC'
      ? 5.0
      : 8.0
    : null;

  const drivers: EmotionalPanicDriver[] = [
    {
      id: 'BTC_DRAWDOWN',
      label:
        lang === 'ta'
          ? 'BTC 24மணி நேர நகர்வு'
          : lang === 'si'
          ? 'BTC පැය 24 වෙනස'
          : 'BTC 24h Drawdown',
      valueLabel:
        btcChange24h !== null
          ? `${btcChange24h >= 0 ? '+' : ''}${btcChange24h.toFixed(2)}%`
          : 'N/A',
      points: round1(btcPoints),
      maxPoints: 30,
      severity: btcPoints >= 20 ? 'CRITICAL' : btcPoints >= 10 ? 'ELEVATED' : 'NORMAL',
    },
    {
      id: 'MARKET_RED_BREADTH',
      label:
        lang === 'ta'
          ? 'சந்தை சரிவு பரவல் (Red Coins)'
          : lang === 'si'
          ? 'වෙළඳපොළ පහළ යෑමේ ප්‍රතිශතය'
          : 'Market Sell-Off Breadth',
      valueLabel: `${redBreadthPct.toFixed(0)}% red · ${sharpDumpCount} ≥4% drops`,
      points: round1(breadthPoints),
      maxPoints: 25,
      severity:
        breadthPoints >= 17 ? 'CRITICAL' : breadthPoints >= 9 ? 'ELEVATED' : 'NORMAL',
    },
    {
      id: 'VOLATILITY_SPIKE',
      label:
        lang === 'ta'
          ? 'சராசரி விலை ஏற்ற-இறக்கம் (Volatility)'
          : lang === 'si'
          ? 'සාමාන්‍ය මිල අස්ථාවරත්වය'
          : 'Intraday Volatility Spread',
      valueLabel: `${avgVolatilityPct.toFixed(1)}% avg range`,
      points: round1(volatilityPoints),
      maxPoints: 20,
      severity:
        volatilityPoints >= 13 ? 'CRITICAL' : volatilityPoints >= 7 ? 'ELEVATED' : 'NORMAL',
    },
    {
      id: 'NEWS_BEARISH_SENTIMENT',
      label:
        lang === 'ta'
          ? 'செய்தி & Bearish உணர்வு'
          : lang === 'si'
          ? 'පුවත් අවදානම් මනෝභාවය'
          : 'Bearish News Sentiment',
      valueLabel: `${bearishNewsPct.toFixed(0)}% bearish`,
      points: round1(newsPoints),
      maxPoints: 15,
      severity: newsPoints >= 10 ? 'CRITICAL' : newsPoints >= 5 ? 'ELEVATED' : 'NORMAL',
    },
    {
      id: 'DAILY_LOSS_STRESS',
      label:
        lang === 'ta'
          ? 'இன்றைய நஷ்ட அழுத்தம்'
          : lang === 'si'
          ? 'අද දින පාඩු පීඩනය'
          : 'Daily Loss Stress',
      valueLabel: `${dayLosses}/${maxLosses} losses`,
      points: round1(lossPoints),
      maxPoints: 10,
      severity: lossPoints >= 7 ? 'CRITICAL' : lossPoints >= 4 ? 'ELEVATED' : 'NORMAL',
    },
  ];

  let headline = '';
  let actionSummary = '';

  if (!config.enabled) {
    headline =
      lang === 'ta'
        ? `AI எமோஷனல் பில்டர் நிறுத்தப்பட்டுள்ளது (Panic Index: ${panicScore}/100 · ${level}).`
        : lang === 'si'
        ? `AI හැඟීම් පෙරහන අක්‍රීයයි (Panic Index: ${panicScore}/100 · ${level}).`
        : `AI Emotional Filter is disabled (live Panic Index: ${panicScore}/100 · ${level}).`;
    actionSummary =
      lang === 'ta'
        ? 'கூடுதல் பாதுகாப்பு பெற கீழே உள்ள Toggle-ஐ ஆன் செய்யவும்.'
        : lang === 'si'
        ? 'අමතර ආරක්ෂාව සඳහා පහතින් සක්‍රීය කරන්න.'
        : 'Enable the filter to automatically block risky dip-buying during market sell-offs.';
  } else if (isManualOverrideActive) {
    headline =
      lang === 'ta'
        ? `தற்காலிக Override செயலில் உள்ளது (Panic Index: ${panicScore}/100).`
        : lang === 'si'
        ? `තාවකාලික Override සක්‍රීයයි (Panic Index: ${panicScore}/100).`
        : `Manual cooldown override active (live Panic Index: ${panicScore}/100 · ${level}).`;
    actionSummary =
      lang === 'ta'
        ? 'Override நேரம் முடிந்ததும் தானியங்கி பாதுகாப்பு மீண்டும் செயல்படும்.'
        : lang === 'si'
        ? 'Override කාලය අවසන් වූ පසු ස්වයංක්‍රීය ආරක්ෂාව නැවත ක්‍රියාත්මක වේ.'
        : 'Bots continue normally until the temporary manual override expires.';
  } else if (level === 'EXTREME_PANIC') {
    headline =
      lang === 'ta'
        ? `அதிதீவிர சந்தை பீதி (EXTREME PANIC · ${panicScore}/100): கடுமையான விற்பனை அழுத்தத்தால் AI பாதுகாப்பு இயங்குகிறது!`
        : lang === 'si'
        ? `අධික වෙළඳපොළ භීතිය (EXTREME PANIC · ${panicScore}/100): AI ආරක්ෂණ ප්‍රකාරය සක්‍රීයයි!`
        : `EXTREME PANIC (${panicScore}/100): Heavy broad sell-off detected — AI Capital Defense Mode active.`;
    actionSummary =
      lang === 'ta'
        ? 'புதிய Buy/Long Entry-கள் தடுக்கப்பட்டு Stop-Loss வரம்புகள் இறுக்கப்பட்டுள்ளன.'
        : lang === 'si'
        ? 'නව Buy/Long ගනුදෙනු නවත්වා Stop-Loss සීමා දැඩි කර ඇත.'
        : 'New BUY / Long entries are blocked and Stop-Loss guards are tightened to protect capital.';
  } else if (level === 'PANIC') {
    headline =
      lang === 'ta'
        ? `சந்தை பீதி நிலை (PANIC · ${panicScore}/100): Falling-knife நஷ்டங்களைத் தடுக்க AI பில்டர் பாதுகாக்கிறது.`
        : lang === 'si'
        ? `වෙළඳපොළ භීතිය (PANIC · ${panicScore}/100): අධික පාඩු වැළැක්වීමට AI පෙරහන සක්‍රීයයි.`
        : `PANIC MODE (${panicScore}/100): Elevated downside pressure — AI Emotional Filter is shielding entries.`;
    actionSummary =
      lang === 'ta'
        ? 'புதிய Entry தடுப்பு & Tight Stop-Loss பாதுகாப்பு செயலில்; திறந்த வர்த்தகங்களின் Take-Profit/Stop-Loss தொடரும்.'
        : lang === 'si'
        ? 'නව ඇතුළත්වීම් අවහිර කර ඇති අතර විවෘත ගනුදෙනු ආරක්ෂිතව කළමනාකරණය වේ.'
        : 'Blocking fresh dip buys while tightening Stop-Loss caps on open positions until panic cools.';
  } else if (level === 'CAUTION') {
    headline =
      lang === 'ta'
        ? `எச்சரிக்கை நிலை (CAUTION · ${panicScore}/100): சந்தை ஏற்ற-இறக்கம் சற்று அதிகமாக உள்ளது.`
        : lang === 'si'
        ? `අවධානයෙන් සිටින්න (CAUTION · ${panicScore}/100): වෙළඳපොළ අස්ථාවරත්වය තරමක් ඉහළයි.`
        : `CAUTION (${panicScore}/100): Moderate volatility and negative breadth detected — monitoring closely.`;
    actionSummary =
      lang === 'ta'
        ? 'இன்னும் Panic வரம்பை (${thresholds.panic}) எட்டவில்லை; பாட்கள் இயல்பாக ஆனால் கண்காணிப்புடன் செயல்படும்.'
        : lang === 'si'
        ? 'තවම Panic සීමාවට ළඟා වී නොමැත; බොට් සාමාන්‍යයෙන් ක්‍රියාත්මක වේ.'
        : `Below Panic trigger (${thresholds.panic}/100); bots remain active with real-time volatility tracking.`;
  } else {
    headline =
      lang === 'ta'
        ? `சந்தை இயல்பாக உள்ளது (CALM · ${panicScore}/100): எமோஷனல் பீதி அறிகுறிகள் இல்லை.`
        : lang === 'si'
        ? `වෙළඳපොළ සන්සුන්ය (CALM · ${panicScore}/100): භීතිකා සලකුණු නොමැත.`
        : `CALM MARKET (${panicScore}/100): Healthy breadth and controlled volatility — normal execution active.`;
    actionSummary =
      lang === 'ta'
        ? 'அனைத்து Spot மற்றும் Futures பாட்கள் வழக்கமான விதிகளின்படி செயல்படும்.'
        : lang === 'si'
        ? 'සියලුම Spot සහ Futures බොට් සාමාන්‍ය නීති අනුව ක්‍රියාත්මක වේ.'
        : 'All strategies operate normally with full AI panic guard armed in standby.';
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
    evaluatedAtMs: nowMs,
  };
}

/**
 * Produces a temporary tick-only BotModel copy with tightened Stop-Loss caps
 * when Emotional Filter panic tightening is active. Never overwrites the
 * user's persisted base config after the tick returns.
 */
export function buildPanicGuardedBotForTick(
  bot: BotModel,
  assessment: MarketPanicAssessment
): { tickBot: BotModel; originalStopLoss?: number } {
  if (!assessment.shouldTightenStopLoss) {
    return { tickBot: bot, originalStopLoss: bot.config.stopLossPercent };
  }

  const originalStopLoss = bot.config.stopLossPercent;

  if (bot.strategy === 'FUTURES_GRID' && assessment.recommendedFuturesMaxSlRoiPct !== null) {
    const cap = assessment.recommendedFuturesMaxSlRoiPct;
    const cur = bot.config.stopLossPercent;
    const tightened = cur && cur > 0 ? Math.min(cur, cap) : cap;
    if (tightened !== cur) {
      return {
        tickBot: {
          ...bot,
          config: {
            ...bot.config,
            stopLossPercent: tightened,
          },
        },
        originalStopLoss,
      };
    }
    return { tickBot: bot, originalStopLoss };
  }

  if (
    bot.strategy !== 'FUTURES_GRID' &&
    assessment.recommendedSpotMaxSlPct !== null &&
    typeof originalStopLoss === 'number' &&
    originalStopLoss > assessment.recommendedSpotMaxSlPct
  ) {
    return {
      tickBot: {
        ...bot,
        config: {
          ...bot.config,
          stopLossPercent: assessment.recommendedSpotMaxSlPct,
        },
      },
      originalStopLoss,
    };
  }

  return { tickBot: bot, originalStopLoss };
}

export function isPanicPausedBot(bot: BotModel): boolean {
  if (!bot || bot.status !== 'PAUSED') return false;
  const reason = (bot.pauseReason || '').toUpperCase();
  const lastLog = (bot.logs?.[0]?.message || '').toUpperCase();
  return (
    bot.pausedBy === 'CIRCUIT_BREAKER' &&
    (reason.includes('PANIC') || lastLog.includes('PANIC GUARD'))
  );
}

export function shouldAutoResumePanicPausedBot(
  bot: BotModel,
  assessment: MarketPanicAssessment,
  isModeLossBlocked: boolean
): boolean {
  if (isModeLossBlocked) return false;
  if (
    assessment.level !== 'CALM' ||
    assessment.shouldBlockNewEntries ||
    assessment.shouldPauseFutures
  ) {
    return false;
  }
  return isPanicPausedBot(bot);
}

