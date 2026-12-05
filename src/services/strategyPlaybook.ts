import { BacktestInterval, BacktestPeriod, BacktestResult, StrategyType } from '../types/trading';
import { Language } from './languageService';

export interface LocalizedText {
  en: string;
  ta: string;
  si: string;
}

export type PlaybookRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface StrategyPlaybookSpec {
  strategy: StrategyType;
  title: LocalizedText;
  bestRegime: LocalizedText;
  avoidWhen: LocalizedText;
  howItWorks: LocalizedText;
  riskLevel: PlaybookRiskLevel;
  riskLabel: LocalizedText;
  recommended: {
    takeProfitPercent: number;
    stopLossPercent: number;
    trailingStopEnabled: boolean;
    trailingStopPercent: number;
    gridCount?: number;
    trailingUpGridEnabled?: boolean;
    leverage?: number;
    investmentAmount: number;
    quickBacktestPeriod: BacktestPeriod;
    quickBacktestInterval: BacktestInterval;
    timeframeLabel: string;
  };
}

export interface LocalizedStrategyPlaybook {
  strategy: StrategyType;
  title: string;
  bestRegime: string;
  avoidWhen: string;
  howItWorks: string;
  riskLevel: PlaybookRiskLevel;
  riskLabel: string;
  recommended: StrategyPlaybookSpec['recommended'];
}

export type PreLaunchVerdictTier = 'STRONG_FIT' | 'MODERATE_FIT' | 'HIGH_RISK' | 'LOW_SAMPLE';

export interface PreLaunchReadinessReport {
  tier: PreLaunchVerdictTier;
  label: string;
  summary: string;
}

export const STRATEGY_PLAYBOOK_SPECS: Record<StrategyType, StrategyPlaybookSpec> = {
  GRID: {
    strategy: 'GRID',
    title: {
      en: 'Spot Grid Trading',
      ta: 'ஸ்பாட் கிரிட் (Spot Grid)',
      si: 'ස්පොට් ග්‍රිඩ් (Spot Grid)',
    },
    bestRegime: {
      en: 'Sideways / Range-bound markets oscillating ±3% to ±8%',
      ta: 'ஏற்ற இறக்கமான Sideways சந்தை (±3% முதல் ±8% வரம்பில் நகரும்போது)',
      si: 'සමාන්තර / පරාසගත වෙළඳපොළ (±3% සිට ±8% අතර උච්චාවචනය)',
    },
    avoidWhen: {
      en: 'Strong one-way crashes without support or low-liquidity spikes',
      ta: 'தொடர்ச்சியான ஒருவழி சரிவு (Crash) அல்லது ஆதரவற்ற நிலை',
      si: 'ශක්තිමත් එක්-දිශානුගත පහත වැටීම් හෝ ද්‍රවශීලතාව අඩු අවස්ථා',
    },
    howItWorks: {
      en: 'Buys dips automatically at lower grid tiers and sells rebounds above cost basis after fees.',
      ta: 'விலை குறையும்போது கீழ் நிலைகளில் வாங்கி, கட்டணம் நீங்கலாக லாபம் வரும்போது தானாக விற்கும்.',
      si: 'මිල පහළ යන විට පහළ මට්ටම්වලින් මිලදී ගෙන ගාස්තු පසු ලාභයට විකුණයි.',
    },
    riskLevel: 'LOW',
    riskLabel: {
      en: 'Low–Medium Risk',
      ta: 'குறைந்த–நடுத்தர ரிஸ்க்',
      si: 'අඩු–මධ්‍යම අවදානම',
    },
    recommended: {
      takeProfitPercent: 2.5,
      stopLossPercent: 0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      gridCount: 8,
      trailingUpGridEnabled: true,
      investmentAmount: 1000,
      quickBacktestPeriod: '30D',
      quickBacktestInterval: '1h',
      timeframeLabel: '30D · 1h',
    },
  },
  DCA: {
    strategy: 'DCA',
    title: {
      en: 'Martingale DCA',
      ta: 'மார்டிங்கேல் DCA (Dip Buyer)',
      si: 'මාටින්ගේල් DCA (Dip Buyer)',
    },
    bestRegime: {
      en: 'Pullbacks in healthy uptrends or high-conviction large-cap coins',
      ta: 'வலுவான காயின்களில் ஏற்படும் தற்காலிக சரிவு மற்றும் மீட்சி (Pullback & Recovery)',
      si: 'ශක්තිමත් කාසිවල තාවකාලික පසුබෑම් සහ ප්‍රකෘතිමත් වීම්',
    },
    avoidWhen: {
      en: 'Weak meme coins in prolonged downtrends that drain safety orders',
      ta: 'தொடர்ந்து கீழே விழும் பலவீனமான காயின்கள் (Safety orders தீர்ந்துவிடும்)',
      si: 'දිගුකාලීන පහත වැටීමක පවතින දුර්වල කාසි',
    },
    howItWorks: {
      en: 'Scales in on deeper dips to lower average cost basis, then exits the entire basket in net profit.',
      ta: 'விலை சரியும்போது படிப்படியாக வாங்கி சராசரி விலையைக் குறைத்து, மொத்தமாக லாபத்தில் விற்கும்.',
      si: 'මිල පහළ යන විට ක්‍රමයෙන් මිලදී ගෙන සාමාන්‍ය පිරිවැය අඩු කර ලාභයෙන් පිටවේ.',
    },
    riskLevel: 'MEDIUM',
    riskLabel: {
      en: 'Medium Risk',
      ta: 'நடுத்தர ரிஸ்க்',
      si: 'මධ්‍යම අවදානම',
    },
    recommended: {
      takeProfitPercent: 2.0,
      stopLossPercent: 0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      investmentAmount: 1500,
      quickBacktestPeriod: '30D',
      quickBacktestInterval: '1h',
      timeframeLabel: '30D · 1h',
    },
  },
  REAL_SMART_CONFLUENCE: {
    strategy: 'REAL_SMART_CONFLUENCE',
    title: {
      en: 'Smart Confluence',
      ta: 'ஸ்மார்ட் கான்ஃப்ளூயன்ஸ் (Multi-Indicator)',
      si: 'ස්මාර්ට් කොන්ෆ්ලුවන්ස්',
    },
    bestRegime: {
      en: 'Active intraday swings with clear RSI, EMA9/21 & MACD confirmation',
      ta: 'RSI + EMA9/21 + MACD இணைந்து தெளிவான ஏற்ற இறக்கம் காட்டும் சந்தை',
      si: 'RSI, EMA9/21 සහ MACD සමඟ පැහැදිලි දෛනික චලනයන් ඇති විට',
    },
    avoidWhen: {
      en: 'Flat, low-volume weekends with choppy 0.2% noise',
      ta: 'வர்த்தக அளவு (Volume) இல்லாத தட்டையான வார இறுதிச் சந்தை',
      si: 'අඩු පරිමාවක් ඇති පැතලි වෙළඳපොළ අවස්ථා',
    },
    howItWorks: {
      en: 'Combines 5m candlestick patterns, RSI oversold bounce, EMA alignment, and confirmed bearish exit filter.',
      ta: '5 நிமிட கேண்டில், RSI, EMA குறியீடுகள் ஒன்றிணையும்போது மட்டும் வாங்கி லாபத்தைப் பாதுகாக்கும்.',
      si: '5m ඉටිපන්දම්, RSI සහ EMA තහවුරු වූ විට පමණක් ඇතුළු වී ලාභය සුරකී.',
    },
    riskLevel: 'LOW',
    riskLabel: {
      en: 'Low–Medium Risk',
      ta: 'குறைந்த–நடுத்தர ரிஸ்க்',
      si: 'අඩු–මධ්‍යම අවදානම',
    },
    recommended: {
      takeProfitPercent: 2.0,
      stopLossPercent: 0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      investmentAmount: 1000,
      quickBacktestPeriod: '7D',
      quickBacktestInterval: '15m',
      timeframeLabel: '7D · 15m',
    },
  },
  RSI_MOMENTUM: {
    strategy: 'RSI_MOMENTUM',
    title: {
      en: 'RSI Momentum',
      ta: 'RSI மொமென்டம் (Oversold Bounce)',
      si: 'RSI මොමෙන්ටම්',
    },
    bestRegime: {
      en: 'Mean-reverting swings where RSI(14) bounces cleanly out of oversold (<38)',
      ta: 'RSI(14) அதிகம் விற்கப்பட்ட நிலையிலிருந்து (Oversold) மீண்டும் உயரும் சந்தை',
      si: 'RSI(14) අධික ලෙස විකුණුනු මට්ටමෙන් ආපසු හැරෙන වෙළඳපොළ',
    },
    avoidWhen: {
      en: 'Parabolic breakdown trends where RSI stays oversold for days',
      ta: 'தொடர் வீழ்ச்சி (RSI நீண்ட நேரம் 30-க்கு கீழே இருக்கும் நிலை)',
      si: 'දිගටම පහත වැටෙන ප්‍රවණතා',
    },
    howItWorks: {
      en: 'Enters when 5m/spot RSI signals oversold exhaustion and locks gains as momentum peaks.',
      ta: 'சந்தை அதிகம் சரிந்த (Oversold) புள்ளியில் நுழைந்து, வேகம் கூடியதும் லாபத்தில் விற்கும்.',
      si: 'RSI අඩු මට්ටමේදී ඇතුළු වී මොමෙන්ටම් ඉහළ ගිය විට ලාභ ගනී.',
    },
    riskLevel: 'LOW',
    riskLabel: {
      en: 'Low–Medium Risk',
      ta: 'குறைந்த–நடுத்தர ரிஸ்க்',
      si: 'අඩු–මධ්‍යම අවදානම',
    },
    recommended: {
      takeProfitPercent: 2.0,
      stopLossPercent: 0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      investmentAmount: 1000,
      quickBacktestPeriod: '7D',
      quickBacktestInterval: '15m',
      timeframeLabel: '7D · 15m',
    },
  },
  MACD_CROSS: {
    strategy: 'MACD_CROSS',
    title: {
      en: 'MACD Crossover',
      ta: 'MACD கிராஸ்ஓவர் (Trend Reversal)',
      si: 'MACD ක්‍රොස්ඕවර්',
    },
    bestRegime: {
      en: 'Emerging multi-hour uptrends and clean momentum reversals',
      ta: 'புதிய ஏற்றப் போக்கு (Uptrend) தொடங்கும் மற்றும் தொடரும் சந்தைகள்',
      si: 'නව ඉහළ ප්‍රවණතා ආරම්භ වන අවස්ථා',
    },
    avoidWhen: {
      en: 'Tight sideways chop that creates rapid false bullish/bearish crosses',
      ta: 'குறுகிய வட்டத்திற்குள் மேல் கீழ் ஆடும் Choppy சந்தை',
      si: 'ව්‍යාජ සංඥා ඇති කරන පටු සමාන්තර වෙළඳපොළ',
    },
    howItWorks: {
      en: 'Waits for MACD line bullish cross with EMA9 > EMA21 confirmation before buying, ignoring single-tick noise.',
      ta: 'MACD + EMA9 > EMA21 உறுதிப்படுத்தப்பட்ட பிறகே வாங்கி, தொடர் போக்கில் லாபத்தைத் தொடரும்.',
      si: 'MACD සහ EMA9 > EMA21 තහවුරු වූ පසු මිලදී ගෙන ප්‍රවණතාව අනුගමනය කරයි.',
    },
    riskLevel: 'MEDIUM',
    riskLabel: {
      en: 'Medium Risk',
      ta: 'நடுத்தர ரிஸ்க்',
      si: 'මධ්‍යම අවදානම',
    },
    recommended: {
      takeProfitPercent: 2.5,
      stopLossPercent: 0,
      trailingStopEnabled: true,
      trailingStopPercent: 1.0,
      investmentAmount: 1000,
      quickBacktestPeriod: '30D',
      quickBacktestInterval: '1h',
      timeframeLabel: '30D · 1h',
    },
  },
  AI_ADAPTIVE: {
    strategy: 'AI_ADAPTIVE',
    title: {
      en: 'AI Adaptive Engine',
      ta: 'AI அடாப்டிவ் (Dynamic Regime)',
      si: 'AI ඇඩැප්ටිව්',
    },
    bestRegime: {
      en: 'Mixed/transitioning markets switching between consolidation and breakouts',
      ta: 'அடிக்கடி தன்மை மாறும் கலப்புச் சந்தை (Sideways + Breakout)',
      si: 'නිතර වෙනස් වන මිශ්‍ර වෙළඳපොළ තත්ත්වයන්',
    },
    avoidWhen: {
      en: 'Sudden macro news spikes before 5m structure settles',
      ta: 'பெரிய செய்திகளுக்குப் பிறகு ஏற்படும் திடீர் குழப்பமான ஏற்ற இறக்கம்',
      si: 'ප්‍රධාන පුවත් නිසා ඇතිවන අස්ථාවර මිල චලනයන්',
    },
    howItWorks: {
      en: 'Blends multi-timeframe trend score, Volatility ATR bands, and trailing protection to adapt entry thresholds.',
      ta: 'சந்தை வேகம் மற்றும் ATR Volatility-க்கு ஏற்ப தானாகவே வாங்கும்/விற்கும் எல்லைகளை மாற்றும்.',
      si: 'වෙළඳපොළ අස්ථාවරත්වයට අනුව ඇතුළුවීමේ සහ පිටවීමේ මට්ටම් සකසයි.',
    },
    riskLevel: 'MEDIUM',
    riskLabel: {
      en: 'Medium Risk',
      ta: 'நடுத்தர ரிஸ்க்',
      si: 'මධ්‍යම අවදානම',
    },
    recommended: {
      takeProfitPercent: 2.5,
      stopLossPercent: 0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      investmentAmount: 1000,
      quickBacktestPeriod: '30D',
      quickBacktestInterval: '1h',
      timeframeLabel: '30D · 1h',
    },
  },
  SCALP: {
    strategy: 'SCALP',
    title: {
      en: 'High-Frequency Scalp',
      ta: 'ஹை-ஃபிரீக்வன்சி ஸ்கால்ப் (Quick Micro-Gains)',
      si: 'ස්කැල්ප් (Quick Micro-Gains)',
    },
    bestRegime: {
      en: 'High-volume pairs (BTC, ETH, SOL) with tight bid-ask spreads',
      ta: 'அதிக Volume மற்றும் விரைவான சிறிய நகர்வுகள் கொண்ட முக்கிய காயின்கள் (BTC, ETH, SOL)',
      si: 'ඉහළ පරිමාවක් සහ කුඩා spread ඇති ප්‍රධාන කාසි',
    },
    avoidWhen: {
      en: 'Thin altcoins where 0.24% round-trip fee & slippage eat small 0.6% targets',
      ta: 'குறைந்த Volume காயின்கள் (கட்டணம் & Slippage லாபத்தை விழுங்கிவிடும்)',
      si: 'අඩු ද්‍රවශීලතාව ඇති කාසි',
    },
    howItWorks: {
      en: 'Targets quick +0.8%–1.2% net bounces while strictly blocking any losing exit above the fee floor.',
      ta: 'குறுகிய நேர +0.8%–1.2% லாபத்தை குறிவைத்து, கட்டணத்திற்குக் கீழே நஷ்டத்தில் விற்பதைத் தடுக்கும்.',
      si: 'කෙටි කාලීන ලාභ ඉලක්ක කරමින් ගාස්තු මට්ටමට පහළින් පාඩු විකිණීම් වළක්වයි.',
    },
    riskLevel: 'MEDIUM',
    riskLabel: {
      en: 'Medium · Active',
      ta: 'நடுத்தர ரிஸ்க் · விரைவு',
      si: 'මධ්‍යම අවදානම',
    },
    recommended: {
      takeProfitPercent: 1.4,
      stopLossPercent: 0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.5,
      investmentAmount: 1000,
      quickBacktestPeriod: '7D',
      quickBacktestInterval: '15m',
      timeframeLabel: '7D · 15m',
    },
  },
  FUTURES_GRID: {
    strategy: 'FUTURES_GRID',
    title: {
      en: 'Futures Paper (2x–10x Isolated)',
      ta: 'ஃபியூச்சர்ஸ் பேப்பர் (2x–10x Isolated Margin)',
      si: 'ෆියුචර්ස් පේපර් (2x–10x Isolated)',
    },
    bestRegime: {
      en: 'Clear directional breakouts or downtrends (LONG in bull, SHORT in bear)',
      ta: 'தெளிவான ஏற்றம் (LONG) அல்லது இறக்கம் (SHORT) உள்ள டிரெண்டிங் சந்தை (PAPER மட்டும்)',
      si: 'පැහැදිලි ඉහළ හෝ පහළ ප්‍රවණතා ඇති වෙළඳපොළ (PAPER පමණි)',
    },
    avoidWhen: {
      en: 'High leverage (>5x) during erratic news whipsaws — keep mandatory SL active',
      ta: 'செய்தி நேரங்களில் அதிக Leverage (>5x) — கட்டாய Stop-Loss இல்லாமல் தவிர்க்கவும்',
      si: 'අධික ලෙවරේජ් (>5x) සමඟ අස්ථාවර පුවත් අවස්ථා',
    },
    howItWorks: {
      en: 'Simulates Isolated Margin perpetuals with virtual USDT only, enforcing >= 1.5% SL and liquidation protection.',
      ta: 'தனி Virtual Futures பணத்தில் மட்டும் (2x–10x) இயங்கி, கட்டாய Stop-Loss & Liquidation பாதுகாப்பு தரும்.',
      si: 'අතථ්‍ය USDT සමඟ Isolated Margin අනුකරණය කරමින් අනිවාර්ය SL සහ liquidation ආරක්ෂාව සපයයි.',
    },
    riskLevel: 'HIGH',
    riskLabel: {
      en: 'High Risk · Virtual Paper Only',
      ta: 'உயர் ரிஸ்க் · Virtual Paper மட்டும்',
      si: 'ඉහළ අවදානම · Paper පමණි',
    },
    recommended: {
      takeProfitPercent: 6.0,
      stopLossPercent: 3.0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.4,
      leverage: 3,
      investmentAmount: 300,
      quickBacktestPeriod: '30D',
      quickBacktestInterval: '1h',
      timeframeLabel: '30D · 1h',
    },
  },
  TRADINGVIEW_WEBHOOK: {
    strategy: 'TRADINGVIEW_WEBHOOK',
    title: {
      en: 'TradingView Webhook Automation',
      ta: 'டிரேடிங்வியூ வெப்ஹுக் (TradingView Webhook)',
      si: 'TradingView Webhook ස්වයංක්‍රීයකරණය',
    },
    bestRegime: {
      en: 'Custom Pine Script strategies, RSI/MACD custom alerts & external signals',
      ta: 'தனிப்பயன் Pine Script உத்திகள் மற்றும் பிரத்யேக எச்சரிக்கைகள் (Alerts)',
      si: 'අභිරුචි Pine Script උපාය මාර්ග සහ බාහිර සංඥා',
    },
    avoidWhen: {
      en: 'Invalid JSON webhook payloads or network disconnects between TradingView and Auvyq server',
      ta: 'தவறான JSON பேலோட் அல்லது வெப்ஹுக் இணைப்புத் தடையின்போது',
      si: 'වැරදි JSON දත්ත හෝ ජාල බිඳවැටීම් වලදී',
    },
    howItWorks: {
      en: 'Receives real-time alerts from TradingView via secure webhook URL and executes buys/sells instantly 24/7 on server.',
      ta: 'TradingView இலிருந்து வரும் சமிக்ஞைகளை (Alerts) வெப்ஹுக் மூலம் பெற்று 24 மணி நேரமும் தானாக வர்த்தகம் செய்யும்.',
      si: 'TradingView සංඥා ලබාගෙන 24 පැය පුරා ස්වයංක්‍රීයව වෙළඳාම් ක්‍රියාත්මක කරයි.',
    },
    riskLevel: 'MEDIUM',
    riskLabel: {
      en: 'Medium Risk · Custom Signal',
      ta: 'நடுத்தர ரிஸ்க் · பிரத்யேக சிக்னல்',
      si: 'මධ්‍යම අවදානම',
    },
    recommended: {
      takeProfitPercent: 2.0,
      stopLossPercent: 1.0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      investmentAmount: 1000,
      quickBacktestPeriod: '30D',
      quickBacktestInterval: '1h',
      timeframeLabel: '30D · 1h',
    },
  },
};

export function pickText(text: LocalizedText, language: Language): string {
  if (language === 'ta') return text.ta;
  if (language === 'si') return text.si;
  return text.en;
}

export function getStrategyPlaybookEntry(
  strategy: StrategyType,
  language: Language = 'en'
): LocalizedStrategyPlaybook {
  const spec = STRATEGY_PLAYBOOK_SPECS[strategy] || STRATEGY_PLAYBOOK_SPECS.GRID;
  return {
    strategy: spec.strategy,
    title: pickText(spec.title, language),
    bestRegime: pickText(spec.bestRegime, language),
    avoidWhen: pickText(spec.avoidWhen, language),
    howItWorks: pickText(spec.howItWorks, language),
    riskLevel: spec.riskLevel,
    riskLabel: pickText(spec.riskLabel, language),
    recommended: spec.recommended,
  };
}

export function listStrategyPlaybookEntries(language: Language = 'en'): LocalizedStrategyPlaybook[] {
  const order: StrategyType[] = [
    'REAL_SMART_CONFLUENCE',
    'GRID',
    'DCA',
    'RSI_MOMENTUM',
    'MACD_CROSS',
    'AI_ADAPTIVE',
    'SCALP',
    'FUTURES_GRID',
  ];
  return order.map((st) => getStrategyPlaybookEntry(st, language));
}

export function evaluatePreLaunchBacktest(
  result: BacktestResult,
  strategy: StrategyType,
  language: Language = 'en'
): PreLaunchReadinessReport {
  if (result.totalTrades < 3) {
    return {
      tier: 'LOW_SAMPLE',
      label: pickText(
        {
          en: 'LOW TRADE SAMPLE (<3 trades)',
          ta: 'குறைந்த வர்த்தக மாதிரி (<3 trades)',
          si: 'අඩු ගනුදෙනු සංඛ්‍යාව (<3)',
        },
        language
      ),
      summary: pickText(
        {
          en: `Only ${result.totalTrades} closed trade(s) in this ${result.timeframe} window. Try switching to 30D or applying optimal defaults.`,
          ta: `இந்த ${result.timeframe} காலத்தில் ${result.totalTrades} வர்த்தகம் மட்டுமே நடந்துள்ளது. 30D அல்லது சிறந்த அமைப்பை முயற்சிக்கவும்.`,
          si: `මෙම ${result.timeframe} තුළ ගනුදෙනු ${result.totalTrades} ක් පමණි. 30D හෝ ප්‍රශස්ත සැකසුම් උත්සාහ කරන්න.`,
        },
        language
      ),
    };
  }

  const ddCap = strategy === 'FUTURES_GRID' ? 22 : 12;
  if (result.roiPercent > 0 && result.maxDrawdown > ddCap) {
    return {
      tier: 'MODERATE_FIT',
      label: pickText(
        {
          en: 'PROFITABLE · ELEVATED DRAWDOWN',
          ta: 'லாபம் · ஆனால் அதிக சரிவு (Drawdown)',
          si: 'ලාභදායී · ඉහළ පසුබෑමක්',
        },
        language
      ),
      summary: pickText(
        {
          en: `Positive +${result.roiPercent.toFixed(2)}% return, but -${result.maxDrawdown.toFixed(2)}% drawdown. Tightening Trailing SL or lowering allocation reduces swings.`,
          ta: `+${result.roiPercent.toFixed(2)}% லாபம் கிடைத்தாலும் -${result.maxDrawdown.toFixed(2)}% சரிவு ஏற்பட்டுள்ளது. Trailing SL-ஐ இறுக்கமாக்கலாம்.`,
          si: `+${result.roiPercent.toFixed(2)}% ලාභයක් ලැබුණද -${result.maxDrawdown.toFixed(2)}% පසුබෑමක් ඇත.`,
        },
        language
      ),
    };
  }

  if (result.roiPercent > 0 && result.winRate >= 50 && result.maxDrawdown <= ddCap) {
    return {
      tier: 'STRONG_FIT',
      label: pickText(
        {
          en: 'STRONG HISTORICAL FIT',
          ta: 'சிறந்த பொருத்தம் (STRONG FIT)',
          si: 'ශක්තිමත් ගැලපීම (STRONG FIT)',
        },
        language
      ),
      summary: pickText(
        {
          en: `${result.winRate.toFixed(0)}% win rate across ${result.totalTrades} trades with controlled -${result.maxDrawdown.toFixed(2)}% max drawdown.`,
          ta: `${result.totalTrades} வர்த்தகங்களில் ${result.winRate.toFixed(0)}% வெற்றி விகிதம் மற்றும் கட்டுப்படுத்தப்பட்ட -${result.maxDrawdown.toFixed(2)}% சரிவு.`,
          si: `ගනුදෙනු ${result.totalTrades} කින් ${result.winRate.toFixed(0)}% ජයග්‍රාහී අනුපාතය සහ -${result.maxDrawdown.toFixed(2)}% උපරිම පසුබෑම.`,
        },
        language
      ),
    };
  }

  if (result.roiPercent >= -1.5 && result.maxDrawdown <= ddCap) {
    return {
      tier: 'MODERATE_FIT',
      label: pickText(
        {
          en: 'MODERATE FIT · TUNE PARAMS',
          ta: 'நடுத்தர பொருத்தம் · அமைப்பை மாற்றவும்',
          si: 'මධ්‍යම ගැලපීම · සැකසුම් සකසන්න',
        },
        language
      ),
      summary: pickText(
        {
          en: `Flat/mildly negative (${result.roiPercent.toFixed(2)}%) on ${result.pair}. Adjust TP/SL or test another coin/strategy before launching.`,
          ta: `${result.pair} ஜோடியில் ${result.roiPercent.toFixed(2)}% முடிவு. தொடங்குவதற்கு முன் TP/SL அல்லது வேறு காயினைப் பரிசோதிக்கவும்.`,
          si: `${result.pair} හි ${result.roiPercent.toFixed(2)}% ප්‍රතිඵලයකි. ආරම්භ කිරීමට පෙර TP/SL හෝ වෙනත් කාසියක් පරීක්ෂා කරන්න.`,
        },
        language
      ),
    };
  }

  return {
    tier: 'HIGH_RISK',
    label: pickText(
      {
        en: 'HIGH RISK IN RECENT WINDOW',
        ta: 'தற்போதைய சந்தைக்கு அதிக ரிஸ்க்',
        si: 'මෑත කාලයේ ඉහළ අවදානමක්',
      },
      language
    ),
    summary: pickText(
      {
        en: `${result.roiPercent.toFixed(2)}% ROI with -${result.maxDrawdown.toFixed(2)}% drawdown. Consider a safer strategy for this coin's current trend.`,
        ta: `${result.roiPercent.toFixed(2)}% நஷ்டம் மற்றும் -${result.maxDrawdown.toFixed(2)}% சரிவு. இந்தக் காயினுக்கு வேறு பாதுகாப்பான உத்தியைத் தேர்ந்தெடுக்கவும்.`,
        si: `${result.roiPercent.toFixed(2)}% ප්‍රතිලාභය සහ -${result.maxDrawdown.toFixed(2)}% පසුබෑමකි. වඩාත් ආරක්ෂිත උපාය මාර්ගයක් සලකන්න.`,
      },
      language
    ),
  };
}
