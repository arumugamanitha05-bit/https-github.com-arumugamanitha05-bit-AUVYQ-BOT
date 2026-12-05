import {
  BotModel,
  DailyLossProtection,
  Mode,
  Order,
  StrategyType,
} from '../types/trading';
import { Language } from './languageService';
import { extractUtcDateKey } from './dailyBotReportService';

export type LossRootCauseCategory =
  | 'STOP_LOSS_HIT'
  | 'LIQUIDATION'
  | 'MAX_DRAWDOWN'
  | 'SIGNAL_REVERSAL'
  | 'MANUAL_QUICK_SELL'
  | 'FEE_SLIPPAGE_DRAG'
  | 'SIMULATED_OR_MANUAL'
  | 'UNCLASSIFIED_EXIT';

export interface LossCauseBreakdown {
  category: LossRootCauseCategory;
  label: string;
  description: string;
  count: number;
  totalLossUsd: number;
  sharePercent: number;
}

export interface LossEntityBreakdown {
  key: string;
  label: string;
  pair?: string;
  strategy?: StrategyType;
  count: number;
  totalLossUsd: number;
  sharePercent: number;
}

export interface AnalyzedLossEvent {
  orderId: string;
  botId: string;
  botName: string;
  symbol: string;
  strategy: StrategyType | 'MANUAL';
  mode: Mode;
  cause: LossRootCauseCategory;
  causeLabel: string;
  lossUsd: number;
  pnl: number;
  feeUsd: number;
  slippageUsd: number;
  timestamp: string;
  reason: string;
}

export interface LossRecommendation {
  id: string;
  title: string;
  detail: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
}

export interface DailyLossAnalysisReport {
  todayKey: string;
  analyzedMode: Mode | 'ALL';
  requestedMode: Mode | 'ALL';
  fallbackToTrippedMode: boolean;
  isCircuitBreakerTripped: boolean;
  trippedAt?: string;
  trippedReason?: string;
  currentDayLosses: number;
  maxLossesPerDay: number;
  losingOrdersCount: number;
  simulatedLossesCount: number;
  untrackedLossesCount: number;
  totalRealizedLossUsd: number;
  totalFeesUsd: number;
  totalSlippageUsd: number;
  feeAndSlippageSharePercent: number;
  peakLossHourUtc: {
    hourLabel: string;
    lossesCount: number;
    lossUsd: number;
  } | null;
  worstTrade: AnalyzedLossEvent | null;
  causes: LossCauseBreakdown[];
  impactedPairs: LossEntityBreakdown[];
  impactedBots: LossEntityBreakdown[];
  impactedStrategies: LossEntityBreakdown[];
  recentLossEvents: AnalyzedLossEvent[];
  headline: string;
  recommendations: LossRecommendation[];
}

export interface DailyLossAnalysisInput {
  bots: BotModel[];
  orders: Order[];
  dailyLossProtection: DailyLossProtection;
  mode?: Mode | 'ALL';
  language?: Language;
  now?: Date;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function getCauseMeta(
  category: LossRootCauseCategory,
  lang: Language
): { label: string; description: string } {
  const map: Record<
    LossRootCauseCategory,
    Record<Language, { label: string; description: string }>
  > = {
    STOP_LOSS_HIT: {
      en: {
        label: 'Stop-Loss Triggered',
        description: 'Price dropped below your configured Stop-Loss floor and closed automatically.',
      },
      ta: {
        label: 'Stop-Loss இயங்கியது',
        description: 'சந்தை விலை நீங்கள் அமைத்த Stop-Loss வரம்பிற்கு கீழே சென்றதால் தானாக மூடப்பட்டது.',
      },
      si: {
        label: 'Stop-Loss ක්‍රියාත්මක විය',
        description: 'මිල Stop-Loss සීමාවට පහළින් වැටීම නිසා ස්වයංක්‍රීයව වැසුණි.',
      },
    },
    LIQUIDATION: {
      en: {
        label: 'Futures Liquidation Guard',
        description: 'Leveraged Futures price reached the isolated liquidation threshold.',
      },
      ta: {
        label: 'Futures Liquidation பாதுகாப்பு',
        description: 'அதிக Leverage காரணமாக Futures விலை Liquidation வரம்பைத் தொட்டு மூடப்பட்டது.',
      },
      si: {
        label: 'Futures Liquidation ආරක්ෂාව',
        description: 'Leverage ඉහළ වීම නිසා Futures මිල Liquidation සීමාවට ළඟා විය.',
      },
    },
    MAX_DRAWDOWN: {
      en: {
        label: 'Max Drawdown Guard',
        description: 'Adverse drawdown exceeded the emergency capital protection cap.',
      },
      ta: {
        label: 'அதிகபட்ச Drawdown வரம்பு',
        description: 'பாதுகாப்பு வரம்பை விட அதிக விலை வீழ்ச்சி ஏற்பட்டதால் அவசரமாக மூடப்பட்டது.',
      },
      si: {
        label: 'උපරිම Drawdown සීමාව',
        description: 'අවදානම් සීමාව ඉක්මවූ බැවින් හදිසි ආරක්ෂක පියවරක් ලෙස වැසුණි.',
      },
    },
    SIGNAL_REVERSAL: {
      en: {
        label: 'Trend Reversal / Whipsaw',
        description: 'Strategy momentum flipped bearish or trailing exit closed on sudden pullback.',
      },
      ta: {
        label: 'சந்தை திசை மாற்றம் / Whipsaw',
        description: 'விற்பனை சிக்னல் அல்லது திடீர் பின்வாங்கலால் போட் நஷ்டத்துடன் வெளியேறியது.',
      },
      si: {
        label: 'ප්‍රවණතා වෙනස්වීම / Whipsaw',
        description: 'වෙළඳපොළ දිශාව ක්ෂණිකව ආපසු හැරීම නිසා පාඩුවෙන් පිටවිය.',
      },
    },
    MANUAL_QUICK_SELL: {
      en: {
        label: 'Manual Quick Sell Exit',
        description: 'Position was closed manually via Quick Sell or user cancel before recovery.',
      },
      ta: {
        label: 'கைமுறை Quick Sell வெளியேற்றம்',
        description: 'விலை திரும்பும் முன் Quick Sell மூலம் கைமுறையாக மூடப்பட்டது.',
      },
      si: {
        label: 'අතින් Quick Sell පිටවීම',
        description: 'මිල නැවත ඉහළ යාමට පෙර Quick Sell මගින් අතින් වසා දමන ලදී.',
      },
    },
    FEE_SLIPPAGE_DRAG: {
      en: {
        label: 'Fee & Slippage Drag',
        description: 'Exchange fees and market slippage consumed a tight spread or near-breakeven exit.',
      },
      ta: {
        label: 'கட்டணம் & Slippage பாதிப்பு',
        description: 'பரிவர்த்தனை கட்டணம் (Fee) மற்றும் Slippage காரணமாக சிறிய இடைவெளி நஷ்டமாக மாறியது.',
      },
      si: {
        label: 'ගාස්තු සහ Slippage බලපෑම',
        description: 'ගනුදෙනු ගාස්තු සහ Slippage නිසා කුඩා ලාභ පරතරය පාඩුවක් බවට පත් විය.',
      },
    },
    SIMULATED_OR_MANUAL: {
      en: {
        label: 'Simulated / Test Loss Trigger',
        description: 'Triggered by the Risk Test Simulator or manual daily loss counter check.',
      },
      ta: {
        label: 'சோதனை / Simulated நஷ்டப் பதிவு',
        description: 'Circuit Breaker சோதனை (Test Simulate Loss) மூலம் பதிவு செய்யப்பட்டது.',
      },
      si: {
        label: 'පරීක්ෂණ / Simulated පාඩුව',
        description: 'Circuit Breaker පරීක්ෂණ මෙවලම මගින් සටහන් කරන ලදී.',
      },
    },
    UNCLASSIFIED_EXIT: {
      en: {
        label: 'Closed Trade Loss',
        description: 'Position closed below entry cost basis including execution fees.',
      },
      ta: {
        label: 'நஷ்டத்துடன் முடிந்த வர்த்தகம்',
        description: 'வாங்கிய விலையை விடக் குறைவான விலையில் வர்த்தகம் மூடப்பட்டது.',
      },
      si: {
        label: 'පාඩුවෙන් අවසන් වූ ගනුදෙනුව',
        description: 'ඇතුළත් වූ මිලට වඩා අඩු අගයකින් ගනුදෙනුව අවසන් විය.',
      },
    },
  };
  return map[category][lang] || map[category].en;
}

export function classifyOrderLossCause(order: Order): LossRootCauseCategory {
  const idLower = (order.id || '').toLowerCase();
  const reasonLower = (order.reason || '').toLowerCase();
  const feeUsd = Math.max(0, Number(order.fee ?? 0));
  const slippageUsd = Math.max(0, Number(order.slippageCostUsdt ?? 0));
  const absLoss = Math.abs(Math.min(0, Number(order.pnl ?? 0)));

  if (idLower.startsWith('ord_sim_loss_') || reasonLower.includes('simulated circuit breaker')) {
    return 'SIMULATED_OR_MANUAL';
  }
  if (reasonLower.includes('liquidation')) {
    return 'LIQUIDATION';
  }
  if (reasonLower.includes('max drawdown') || reasonLower.includes('drawdown')) {
    return 'MAX_DRAWDOWN';
  }
  if (reasonLower.includes('quick sell')) {
    return 'MANUAL_QUICK_SELL';
  }
  if (
    order.type === 'STOP_LOSS' ||
    reasonLower.includes('stop-loss') ||
    reasonLower.includes('stop loss') ||
    reasonLower.includes('risk protection')
  ) {
    return 'STOP_LOSS_HIT';
  }
  if (
    absLoss > 0 &&
    feeUsd + slippageUsd > 0 &&
    feeUsd + slippageUsd >= absLoss * 0.45
  ) {
    return 'FEE_SLIPPAGE_DRAG';
  }
  if (
    reasonLower.includes('whipsaw') ||
    reasonLower.includes('bearish') ||
    reasonLower.includes('strategy signal') ||
    reasonLower.includes('trailing') ||
    reasonLower.includes('reversal')
  ) {
    return 'SIGNAL_REVERSAL';
  }
  return 'UNCLASSIFIED_EXIT';
}

function buildRecommendations(params: {
  lang: Language;
  causes: LossCauseBreakdown[];
  impactedPairs: LossEntityBreakdown[];
  feeAndSlippageSharePercent: number;
  isCircuitBreakerTripped: boolean;
  simulatedOnly: boolean;
  hasFuturesLoss: boolean;
  hasSpotLoss: boolean;
}): LossRecommendation[] {
  const {
    lang,
    causes,
    impactedPairs,
    feeAndSlippageSharePercent,
    isCircuitBreakerTripped,
    simulatedOnly,
    hasFuturesLoss,
    hasSpotLoss,
  } = params;

  const recs: LossRecommendation[] = [];
  const topCause = causes[0]?.category;
  const worstPair = impactedPairs[0];

  if (simulatedOnly) {
    recs.push({
      id: 'rec-sim-reset',
      priority: 'MEDIUM',
      title:
        lang === 'ta'
          ? 'சோதனை முடிந்ததும் Counter-ஐ Reset செய்யவும்'
          : lang === 'si'
          ? 'පරීක්ෂණයෙන් පසු ගණනය Reset කරන්න'
          : 'Reset Counter After Circuit-Breaker Test',
      detail:
        lang === 'ta'
          ? 'உண்மையான வர்த்தக நஷ்டம் எதுவும் இல்லை — Test Simulate Loss சோதனை முடிந்ததும் Reset Count & Resume Bots அழுத்தவும்.'
          : lang === 'si'
          ? 'සැබෑ වෙළඳ පාඩු නොමැත — පරීක්ෂණය අවසන් වූ පසු Reset Count සහ Resume Bots ක්ලික් කරන්න.'
          : 'No real strategy capital was lost; click Reset Count and Resume All Bots once your safety drill is complete.',
    });
    return recs;
  }

  if (hasFuturesLoss || topCause === 'LIQUIDATION') {
    recs.push({
      id: 'rec-futures-lev',
      priority: 'HIGH',
      title:
        lang === 'ta'
          ? 'Futures Leverage-ஐ 2x–3x ஆகக் குறைக்கவும்'
          : lang === 'si'
          ? 'Futures Leverage 2x–3x දක්වා අඩු කරන්න'
          : 'Reduce Futures Leverage to 2x–3x',
      detail:
        lang === 'ta'
          ? 'அதிக Leverage-இல் சிறிய எதிர்மறை நகர்வு கூட Liquidation அல்லது Stop-Loss-ஐத் தூண்டும். 2x–3x மற்றும் Tight Stop-Loss பயன்படுத்தவும்.'
          : lang === 'si'
          ? 'ඉහළ Leverage මගින් කුඩා මිල වෙනසක් පවා Liquidation හෝ Stop-Loss ඇති කරයි. 2x–3x භාවිතා කරන්න.'
          : 'High leverage accelerates Stop-Loss and Liquidation hits during volatility spikes. Cap leverage at 2x–3x with Isolated margin.',
    });
  }

  if (topCause === 'STOP_LOSS_HIT' || topCause === 'MAX_DRAWDOWN') {
    recs.push({
      id: 'rec-tighten-entry',
      priority: 'HIGH',
      title:
        lang === 'ta'
          ? 'சந்தை சரிவில் புதிய Entry-களைத் தவிர்க்கவும்'
          : lang === 'si'
          ? 'පහළ යන වෙළඳපොළේ නව Entry නවත්වන්න'
          : 'Pause Entry Bots on High-Volatility Dips',
      detail:
        lang === 'ta'
          ? 'இன்றைய பெரும்பாலான நஷ்டங்கள் Stop-Loss/Drawdown வரம்பால் ஏற்பட்டன. 15m/1h Uptrend உறுதிப்படுத்தப்பட்ட பிறகே பாட்களை இயக்கவும்.'
          : lang === 'si'
          ? 'අද බොහෝ පාඩු Stop-Loss නිසා සිදුවිය. 15m/1h ඉහළ යන ප්‍රවණතාව තහවුරු වූ පසු බොට් ක්‍රියාත්මක කරන්න.'
          : 'Most losses came from Stop-Loss / Max Drawdown exits. Wait for 15m/1h bullish trend confirmation before resuming bots.',
    });
  }

  if (feeAndSlippageSharePercent >= 25 || topCause === 'FEE_SLIPPAGE_DRAG') {
    recs.push({
      id: 'rec-fee-slippage',
      priority: 'HIGH',
      title:
        lang === 'ta'
          ? 'Take-Profit இலக்கை 0.8%+ ஆக உயர்த்தவும்'
          : lang === 'si'
          ? 'Take-Profit ඉලක්කය 0.8%+ දක්වා වැඩි කරන්න'
          : 'Widen Take-Profit Above 0.8% to Beat Fees',
      detail:
        lang === 'ta'
          ? `இன்றைய நஷ்டத்தில் ${feeAndSlippageSharePercent.toFixed(0)}% கட்டணம் மற்றும் Slippage-ஆல் ஏற்பட்டது. மிகக் குறுகிய Scalp வர்த்தகங்களைத் தவிர்க்கவும்.`
          : lang === 'si'
          ? `අද පාඩු වලින් ${feeAndSlippageSharePercent.toFixed(0)}% ගාස්තු සහ Slippage නිසා සිදුවිය. කුඩා පරතර Scalp වලින් වළකින්න.`
          : `${feeAndSlippageSharePercent.toFixed(0)}% of today's loss came from fees & slippage. Widen Take-Profit targets or trade deeper liquidity pairs.`,
    });
  }

  if (topCause === 'SIGNAL_REVERSAL') {
    recs.push({
      id: 'rec-signal-confirm',
      priority: 'MEDIUM',
      title:
        lang === 'ta'
          ? 'சிக்னல் உறுதிப்படுத்தல் (Cooldown / Ticks) அதிகரிக்கவும்'
          : lang === 'si'
          ? 'සංඥා තහවුරු කිරීම (Cooldown) වැඩි කරන්න'
          : 'Increase Bearish Confirmation & Signal Cooldown',
      detail:
        lang === 'ta'
          ? 'திடீர் Whipsaw நகர்வுகளால் நஷ்டம் ஏற்பட்டது. Signal Cooldown நேரத்தை அதிகரித்து போலி சிக்னல்களைத் தவிர்க்கவும்.'
          : lang === 'si'
          ? 'ක්ෂණික Whipsaw නිසා පාඩු සිදුවිය. ව්‍යාජ සංඥා අඩු කිරීමට Cooldown කාලය වැඩි කරන්න.'
          : 'Fast whipsaws caused early exits. Raising signal cooldown and confirmation ticks filters noisy chop.',
    });
  }

  if (worstPair && worstPair.count >= 1) {
    recs.push({
      id: 'rec-worst-pair',
      priority: 'MEDIUM',
      title:
        lang === 'ta'
          ? `${worstPair.label} நாணயத்தின் Risk அளவைச் சரிபார்க்கவும்`
          : lang === 'si'
          ? `${worstPair.label} යුගලයේ අවදානම පරීක්ෂා කරන්න`
          : `Review Bot Exposure on ${worstPair.label}`,
      detail:
        lang === 'ta'
          ? `இன்று அதிகபட்ச நஷ்டம் (-$${worstPair.totalLossUsd.toFixed(2)}, ${worstPair.count} முறை) ${worstPair.label}-இல் ஏற்பட்டுள்ளது.`
          : lang === 'si'
          ? `අද වැඩිම පාඩුව (-$${worstPair.totalLossUsd.toFixed(2)}, වාර ${worstPair.count}) ${worstPair.label} හි සිදුවී ඇත.`
          : `${worstPair.label} accounted for -$${worstPair.totalLossUsd.toFixed(2)} across ${worstPair.count} losing exit(s) today.`,
    });
  }

  if (hasSpotLoss && recs.length < 2) {
    recs.push({
      id: 'rec-spot-cooloff',
      priority: isCircuitBreakerTripped ? 'HIGH' : 'LOW',
      title:
        lang === 'ta'
          ? 'மீண்டும் தொடங்கும் முன் சந்தை சூழலைச் சரிபார்க்கவும்'
          : lang === 'si'
          ? 'නැවත ආරම්භ කිරීමට පෙර වෙළඳපොළ පරීක්ෂා කරන්න'
          : 'Inspect Strategy Playbook Before Resuming',
      detail:
        lang === 'ta'
          ? 'கடந்த 14–30 நாள் Backtest முடிவுகளைப் பார்த்து தற்போதைய சந்தை போக்கிற்கு ஏற்ற Strategy-ஐத் தேர்ந்தெடுக்கவும்.'
          : lang === 'si'
          ? 'නැවත ක්‍රියාත්මක කිරීමට පෙර Strategy Playbook හි Backtest ප්‍රතිඵල පරීක්ෂා කරන්න.'
          : 'Run a quick pre-launch backtest on trending pairs before resuming paused bots.',
    });
  }

  return recs.slice(0, 4);
}

export function buildDailyLossAnalysis(
  input: DailyLossAnalysisInput
): DailyLossAnalysisReport {
  const now = input.now ?? new Date();
  const todayKey = now.toISOString().split('T')[0];
  const lang: Language = input.language ?? 'en';
  const requestedMode: Mode | 'ALL' = input.mode ?? 'ALL';
  const protection = input.dailyLossProtection;

  const botById = new Map<string, BotModel>();
  for (const bot of input.bots || []) {
    if (bot?.id) botById.set(bot.id, bot);
  }

  const todayExecutedLosses = (input.orders || []).filter((ord) => {
    if (!ord) return false;
    if (ord.status !== 'FILLED' && ord.status !== 'PARTIALLY_FILLED') return false;
    if (extractUtcDateKey(ord.timestamp) !== todayKey) return false;
    const isLoss =
      ord.outcome === 'LOSS' ||
      (typeof ord.pnl === 'number' && Number.isFinite(ord.pnl) && ord.pnl < 0);
    return isLoss;
  });

  let analyzedMode: Mode | 'ALL' = requestedMode;
  let fallbackToTrippedMode = false;

  let scopedLosingOrders = todayExecutedLosses.filter(
    (ord) => analyzedMode === 'ALL' || (ord.mode || 'PAPER') === analyzedMode
  );

  if (
    scopedLosingOrders.length === 0 &&
    requestedMode !== 'ALL' &&
    protection.isCircuitBreakerTripped &&
    protection.trippedMode &&
    protection.trippedMode !== requestedMode
  ) {
    const trippedModeOrders = todayExecutedLosses.filter(
      (ord) => (ord.mode || 'PAPER') === protection.trippedMode
    );
    if (trippedModeOrders.length > 0) {
      analyzedMode = protection.trippedMode;
      scopedLosingOrders = trippedModeOrders;
      fallbackToTrippedMode = true;
    }
  }

  const analyzedEvents: AnalyzedLossEvent[] = scopedLosingOrders
    .map((ord) => {
      const bot = ord.botId ? botById.get(ord.botId) : undefined;
      const cause = classifyOrderLossCause(ord);
      const causeMeta = getCauseMeta(cause, lang);
      const rawPnl = Number(ord.pnl ?? 0);
      const lossUsd = rawPnl < 0 ? Math.abs(rawPnl) : 0;
      const feeUsd = Math.max(0, Number(ord.fee ?? 0));
      const slippageUsd = Math.max(0, Number(ord.slippageCostUsdt ?? 0));

      const strategy: StrategyType | 'MANUAL' = bot?.strategy ?? 'MANUAL';
      return {
        orderId: ord.id,
        botId: ord.botId || 'manual',
        botName: bot?.name || (ord.symbol ? `${ord.symbol} Trade` : 'Manual Order'),
        symbol: ord.symbol || bot?.pair || 'UNKNOWN',
        strategy,
        mode: ord.mode || bot?.mode || 'PAPER',
        cause,
        causeLabel: causeMeta.label,
        lossUsd: round2(lossUsd),
        pnl: round2(rawPnl),
        feeUsd: round2(feeUsd),
        slippageUsd: round2(slippageUsd),
        timestamp: ord.timestamp,
        reason: ord.reason || causeMeta.description,
      };
    })
    .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

  const realEvents = analyzedEvents.filter((e) => e.cause !== 'SIMULATED_OR_MANUAL');
  const simulatedOrderEvents = analyzedEvents.filter(
    (e) => e.cause === 'SIMULATED_OR_MANUAL'
  );

  const isSameLossDate = protection.lastLossDate === todayKey;
  const protectionLossesCount = isSameLossDate
    ? Math.max(0, Number(protection.currentDayLosses || 0))
    : 0;
  const effectiveLossesCount = Math.max(protectionLossesCount, analyzedEvents.length);
  const untrackedLossesCount = Math.max(
    0,
    effectiveLossesCount - analyzedEvents.length
  );

  const totalRealizedLossUsd = round2(
    analyzedEvents.reduce((sum, ev) => sum + ev.lossUsd, 0)
  );
  const totalFeesUsd = round2(
    analyzedEvents.reduce((sum, ev) => sum + ev.feeUsd, 0)
  );
  const totalSlippageUsd = round2(
    analyzedEvents.reduce((sum, ev) => sum + ev.slippageUsd, 0)
  );
  const totalCostDrag = totalFeesUsd + totalSlippageUsd;
  const feeAndSlippageSharePercent =
    totalRealizedLossUsd > 0
      ? Math.min(100, round1((totalCostDrag / totalRealizedLossUsd) * 100))
      : 0;

  // Cause aggregation
  const causeMap = new Map<
    LossRootCauseCategory,
    { count: number; totalLossUsd: number }
  >();
  for (const ev of analyzedEvents) {
    const cur = causeMap.get(ev.cause) || { count: 0, totalLossUsd: 0 };
    cur.count += 1;
    cur.totalLossUsd = round2(cur.totalLossUsd + ev.lossUsd);
    causeMap.set(ev.cause, cur);
  }
  if (untrackedLossesCount > 0) {
    const cur = causeMap.get('SIMULATED_OR_MANUAL') || { count: 0, totalLossUsd: 0 };
    cur.count += untrackedLossesCount;
    causeMap.set('SIMULATED_OR_MANUAL', cur);
  }

  const totalCauseEvents = Math.max(
    1,
    analyzedEvents.length + untrackedLossesCount
  );
  const causes: LossCauseBreakdown[] = Array.from(causeMap.entries())
    .map(([category, data]) => {
      const meta = getCauseMeta(category, lang);
      const sharePercent =
        totalRealizedLossUsd > 0
          ? round1((data.totalLossUsd / totalRealizedLossUsd) * 100)
          : round1((data.count / totalCauseEvents) * 100);
      return {
        category,
        label: meta.label,
        description: meta.description,
        count: data.count,
        totalLossUsd: round2(data.totalLossUsd),
        sharePercent,
      };
    })
    .sort((a, b) => b.totalLossUsd - a.totalLossUsd || b.count - a.count);

  // Pair aggregation
  const pairMap = new Map<string, { count: number; totalLossUsd: number }>();
  for (const ev of realEvents) {
    const cur = pairMap.get(ev.symbol) || { count: 0, totalLossUsd: 0 };
    cur.count += 1;
    cur.totalLossUsd = round2(cur.totalLossUsd + ev.lossUsd);
    pairMap.set(ev.symbol, cur);
  }
  const realTotalLossUsd = Math.max(
    0,
    realEvents.reduce((sum, ev) => sum + ev.lossUsd, 0)
  );
  const impactedPairs: LossEntityBreakdown[] = Array.from(pairMap.entries())
    .map(([pair, data]) => ({
      key: pair,
      label: pair,
      pair,
      count: data.count,
      totalLossUsd: data.totalLossUsd,
      sharePercent:
        realTotalLossUsd > 0
          ? round1((data.totalLossUsd / realTotalLossUsd) * 100)
          : round1((data.count / Math.max(1, realEvents.length)) * 100),
    }))
    .sort((a, b) => b.totalLossUsd - a.totalLossUsd || b.count - a.count);

  // Bot aggregation
  const botMap = new Map<
    string,
    { label: string; pair: string; strategy?: StrategyType; count: number; totalLossUsd: number }
  >();
  for (const ev of realEvents) {
    const key = ev.botId;
    const cur = botMap.get(key) || {
      label: ev.botName,
      pair: ev.symbol,
      strategy: ev.strategy === 'MANUAL' ? undefined : ev.strategy,
      count: 0,
      totalLossUsd: 0,
    };
    cur.count += 1;
    cur.totalLossUsd = round2(cur.totalLossUsd + ev.lossUsd);
    botMap.set(key, cur);
  }
  const impactedBots: LossEntityBreakdown[] = Array.from(botMap.entries())
    .map(([key, data]) => ({
      key,
      label: data.label,
      pair: data.pair,
      strategy: data.strategy,
      count: data.count,
      totalLossUsd: data.totalLossUsd,
      sharePercent:
        realTotalLossUsd > 0
          ? round1((data.totalLossUsd / realTotalLossUsd) * 100)
          : round1((data.count / Math.max(1, realEvents.length)) * 100),
    }))
    .sort((a, b) => b.totalLossUsd - a.totalLossUsd || b.count - a.count);

  // Strategy aggregation
  const stratMap = new Map<string, { count: number; totalLossUsd: number }>();
  for (const ev of realEvents) {
    const stratKey = ev.strategy;
    const cur = stratMap.get(stratKey) || { count: 0, totalLossUsd: 0 };
    cur.count += 1;
    cur.totalLossUsd = round2(cur.totalLossUsd + ev.lossUsd);
    stratMap.set(stratKey, cur);
  }
  const impactedStrategies: LossEntityBreakdown[] = Array.from(stratMap.entries())
    .map(([strat, data]) => ({
      key: strat,
      label: strat.replace(/_/g, ' '),
      strategy: strat === 'MANUAL' ? undefined : (strat as StrategyType),
      count: data.count,
      totalLossUsd: data.totalLossUsd,
      sharePercent:
        realTotalLossUsd > 0
          ? round1((data.totalLossUsd / realTotalLossUsd) * 100)
          : round1((data.count / Math.max(1, realEvents.length)) * 100),
    }))
    .sort((a, b) => b.totalLossUsd - a.totalLossUsd || b.count - a.count);

  // Peak Loss Hour (UTC)
  const hourMap = new Map<number, { count: number; lossUsd: number }>();
  for (const ev of analyzedEvents) {
    const parsed = new Date(ev.timestamp);
    if (!Number.isFinite(parsed.getTime())) continue;
    const hr = parsed.getUTCHours();
    const cur = hourMap.get(hr) || { count: 0, lossUsd: 0 };
    cur.count += 1;
    cur.lossUsd = round2(cur.lossUsd + ev.lossUsd);
    hourMap.set(hr, cur);
  }
  let peakLossHourUtc: DailyLossAnalysisReport['peakLossHourUtc'] = null;
  if (hourMap.size > 0) {
    const [topHour, stats] = Array.from(hourMap.entries()).sort(
      (a, b) => b[1].lossUsd - a[1].lossUsd || b[1].count - a[1].count
    )[0];
    peakLossHourUtc = {
      hourLabel: `${String(topHour).padStart(2, '0')}:00 UTC`,
      lossesCount: stats.count,
      lossUsd: stats.lossUsd,
    };
  }

  const worstTrade =
    analyzedEvents.length > 0
      ? analyzedEvents.reduce((worst, cur) =>
          cur.lossUsd > worst.lossUsd ? cur : worst
        )
      : null;

  const maxLossesPerDay = Math.max(1, Number(protection.maxLossesPerDay || 3));
  const simulatedLossesCount = simulatedOrderEvents.length + untrackedLossesCount;
  const simulatedOnly = realEvents.length === 0 && simulatedLossesCount > 0;
  const hasFuturesLoss = realEvents.some((e) => e.strategy === 'FUTURES_GRID');
  const hasSpotLoss = realEvents.some((e) => e.strategy !== 'FUTURES_GRID');

  // Headline narrative
  let headline = '';
  if (effectiveLossesCount === 0 && analyzedEvents.length === 0) {
    headline =
      lang === 'ta'
        ? 'இன்று நஷ்ட வர்த்தகங்கள் எதுவும் பதிவாகவில்லை — அனைத்து Risk பாதுகாப்பு விதிகளும் இயல்பாக உள்ளன.'
        : lang === 'si'
        ? 'අද පාඩු ගනුදෙනු කිසිවක් වාර්තා වී නොමැත — සියලුම අවදානම් ආරක්ෂණ නීති සාමාන්‍යයෙන් ක්‍රියාත්මක වේ.'
        : 'Zero losing trades recorded today — all daily loss protection thresholds remain clear.';
  } else if (simulatedOnly) {
    headline =
      lang === 'ta'
        ? `இன்றைய இடைநிறுத்தம் (${effectiveLossesCount}/${maxLossesPerDay}) "Test Simulate Loss" சோதனையால் தூண்டப்பட்டது; நேரடி பாட் வர்த்தகங்களில் உண்மையான நஷ்டம் இல்லை.`
        : lang === 'si'
        ? `අද විරාමය (${effectiveLossesCount}/${maxLossesPerDay}) පරීක්ෂණ මෙවලම මගින් සිදුවිය; සැබෑ බොට් ගනුදෙනු වල පාඩු නොමැත.`
        : `Daily pause (${effectiveLossesCount}/${maxLossesPerDay}) was triggered by simulated test losses rather than live strategy bot exits.`;
  } else {
    const primaryCause = causes[0]?.label || 'Closed Losses';
    const topPairsText = impactedPairs
      .slice(0, 2)
      .map((p) => p.label)
      .join(', ');
    if (protection.isCircuitBreakerTripped) {
      headline =
        lang === 'ta'
          ? `தினசரி நஷ்ட வரம்பு (${effectiveLossesCount}/${maxLossesPerDay}) எட்டப்பட்டது: ${topPairsText || 'பாட்கள்'} ஆகியவற்றில் '${primaryCause}' காரணமாக -$${totalRealizedLossUsd.toFixed(2)} நஷ்டம் ஏற்பட்டது.`
          : lang === 'si'
          ? `දෛනික පාඩු සීමාව (${effectiveLossesCount}/${maxLossesPerDay}) සම්පූර්ණ විය: ${topPairsText || 'බොට්'} හි '${primaryCause}' නිසා -$${totalRealizedLossUsd.toFixed(2)} ක පාඩුවක් සිදුවිය.`
          : `Daily loss limit (${effectiveLossesCount}/${maxLossesPerDay}) triggered: primary driver '${primaryCause}' across ${topPairsText || 'active pairs'} caused -$${totalRealizedLossUsd.toFixed(2)} realized loss.`;
    } else {
      const remaining = Math.max(0, maxLossesPerDay - effectiveLossesCount);
      headline =
        lang === 'ta'
          ? `இன்று ${analyzedEvents.length} நஷ்ட வர்த்தகம் (-$${totalRealizedLossUsd.toFixed(2)}). முதன்மை காரணம்: ${primaryCause}${topPairsText ? ` (${topPairsText})` : ''} — auto-pause ஆக இன்னும் ${remaining} நஷ்டம் உள்ளது.`
          : lang === 'si'
          ? `අද පාඩු ගනුදෙනු ${analyzedEvents.length} (-$${totalRealizedLossUsd.toFixed(2)}). ප්‍රධාන හේතුව: ${primaryCause}${topPairsText ? ` (${topPairsText})` : ''} — ස්වයංක්‍රීය විරාමයට තව ${remaining} ක් ඉතිරිව ඇත.`
          : `${analyzedEvents.length} losing exit(s) today (-$${totalRealizedLossUsd.toFixed(2)}). Primary driver: ${primaryCause}${topPairsText ? ` on ${topPairsText}` : ''} — ${remaining} loss(es) remaining before auto-pause.`;
    }
  }

  const recommendations =
    effectiveLossesCount === 0 && analyzedEvents.length === 0
      ? []
      : buildRecommendations({
          lang,
          causes,
          impactedPairs,
          feeAndSlippageSharePercent,
          isCircuitBreakerTripped: Boolean(protection.isCircuitBreakerTripped),
          simulatedOnly,
          hasFuturesLoss,
          hasSpotLoss,
        });

  return {
    todayKey,
    analyzedMode,
    requestedMode,
    fallbackToTrippedMode,
    isCircuitBreakerTripped: Boolean(protection.isCircuitBreakerTripped),
    trippedAt: protection.trippedAt,
    trippedReason: protection.trippedReason,
    currentDayLosses: effectiveLossesCount,
    maxLossesPerDay,
    losingOrdersCount: analyzedEvents.length,
    simulatedLossesCount,
    untrackedLossesCount,
    totalRealizedLossUsd,
    totalFeesUsd,
    totalSlippageUsd,
    feeAndSlippageSharePercent,
    peakLossHourUtc,
    worstTrade,
    causes,
    impactedPairs,
    impactedBots,
    impactedStrategies,
    recentLossEvents: analyzedEvents.slice(0, 8),
    headline,
    recommendations,
  };
}
