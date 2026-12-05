import { StrategyType } from '../types/trading';
import { Language } from './languageService';

export type FuturesDirection = 'LONG' | 'SHORT';
export type MarketRegimeId = 'SIDEWAYS' | 'UPTREND' | 'DOWNTREND' | 'VOLATILE';

export interface FuturesSimulationInput {
  entryPrice: number;
  marginUsdt: number;
  leverage: number;
  side: FuturesDirection;
  priceChangePercent: number;
  feeRate?: number;
}

export interface FuturesSimulationResult {
  entryPrice: number;
  simulatedPrice: number;
  marginUsdt: number;
  leverage: number;
  side: FuturesDirection;
  notionalUsdt: number;
  quantity: number;
  liquidationPrice: number;
  distanceToLiqPercent: number;
  grossPnl: number;
  estimatedFees: number;
  netPnl: number;
  marginRoiPercent: number;
  remainingMargin: number;
  isLiquidated: boolean;
  riskStatus: 'NOMINAL' | 'ELEVATED' | 'LIQUIDATED';
}

const MAINTENANCE_MARGIN_RATE = 0.005; // 0.5% standard isolated maintenance buffer

export function simulateFuturesLiquidation(
  input: FuturesSimulationInput
): FuturesSimulationResult {
  const entryPrice = Math.max(0.01, Number(input.entryPrice) || 100);
  const marginUsdt = Math.max(10, Number(input.marginUsdt) || 100);
  const leverage = Math.max(1, Math.min(20, Math.round(Number(input.leverage) || 1)));
  const side: FuturesDirection = input.side === 'SHORT' ? 'SHORT' : 'LONG';
  const priceChangePercent = Math.max(-95, Math.min(200, Number(input.priceChangePercent) || 0));
  const feeRate = input.feeRate ?? 0.0005; // 0.05% taker fee per side

  const notionalUsdt = Number((marginUsdt * leverage).toFixed(2));
  const quantity = notionalUsdt / entryPrice;
  const simulatedPrice = Number((entryPrice * (1 + priceChangePercent / 100)).toFixed(4));

  // Isolated margin liquidation price approximation
  // 1x LONG spot cannot be liquidated in positive prices (0 floor); 1x SHORT liquidates near ~2x entry.
  let liquidationPrice = 0;
  if (side === 'LONG') {
    if (leverage <= 1) {
      liquidationPrice = 0;
    } else {
      const liqDrop = Math.max(0.01, 1 / leverage - MAINTENANCE_MARGIN_RATE);
      liquidationPrice = Number(Math.max(0, entryPrice * (1 - liqDrop)).toFixed(4));
    }
  } else {
    const liqRise = Math.max(0.01, 1 / leverage - MAINTENANCE_MARGIN_RATE);
    liquidationPrice = Number((entryPrice * (1 + liqRise)).toFixed(4));
  }

  const distanceToLiqPercent =
    liquidationPrice <= 0
      ? 100
      : Number((Math.abs(simulatedPrice - liquidationPrice) / entryPrice * 100).toFixed(2));

  const isLiquidated =
    leverage > 1 && side === 'LONG'
      ? simulatedPrice <= liquidationPrice
      : side === 'SHORT' && liquidationPrice > 0
      ? simulatedPrice >= liquidationPrice
      : false;

  const rawPriceDiff = side === 'LONG' ? simulatedPrice - entryPrice : entryPrice - simulatedPrice;
  const grossPnl = Number((rawPriceDiff * quantity).toFixed(2));
  const exitNotional = quantity * simulatedPrice;
  const estimatedFees = Number(((notionalUsdt + exitNotional) * feeRate).toFixed(2));

  const netPnl = isLiquidated
    ? Number((-marginUsdt).toFixed(2))
    : Number(Math.max(-marginUsdt, grossPnl - estimatedFees).toFixed(2));

  const remainingMargin = isLiquidated
    ? 0
    : Number(Math.max(0, marginUsdt + netPnl).toFixed(2));

  const marginRoiPercent = Number(((netPnl / marginUsdt) * 100).toFixed(2));

  let riskStatus: 'NOMINAL' | 'ELEVATED' | 'LIQUIDATED' = 'NOMINAL';
  if (isLiquidated) {
    riskStatus = 'LIQUIDATED';
  } else if (marginRoiPercent <= -35 || distanceToLiqPercent <= 6) {
    riskStatus = 'ELEVATED';
  }

  return {
    entryPrice,
    simulatedPrice,
    marginUsdt,
    leverage,
    side,
    notionalUsdt,
    quantity,
    liquidationPrice,
    distanceToLiqPercent,
    grossPnl,
    estimatedFees,
    netPnl,
    marginRoiPercent,
    remainingMargin,
    isLiquidated,
    riskStatus,
  };
}

export interface GridSimulationInput {
  basePrice: number;
  investmentUsdt: number;
  gridCount: number;
  rangeWidthPercent: number;
  regime: MarketRegimeId;
}

export interface GridSimulationPoint {
  step: number;
  price: number;
  action: 'BUY' | 'SELL' | 'HOLD';
}

export interface GridSimulationResult {
  lowerBound: number;
  upperBound: number;
  gridLevels: number[];
  points: GridSimulationPoint[];
  buyFills: number;
  sellFills: number;
  realizedGridProfitUsdt: number;
  unrealizedInventoryPnlUsdt: number;
  totalNetPnlUsdt: number;
  roiPercent: number;
  recommendedStrategy: StrategyType;
}

const REGIME_PATH_FACTORS: Record<MarketRegimeId, number[]> = {
  SIDEWAYS: [0, -0.025, 0.015, -0.035, 0.02, -0.015, 0.032, -0.02, 0.028, -0.03, 0.018, -0.01, 0.025, -0.02, 0.012, 0.005],
  UPTREND: [0, 0.018, 0.01, 0.034, 0.022, 0.052, 0.04, 0.068, 0.055, 0.082, 0.072, 0.098, 0.088, 0.115, 0.104, 0.128],
  DOWNTREND: [0, -0.022, -0.012, -0.038, -0.028, -0.055, -0.046, -0.074, -0.062, -0.092, -0.084, -0.112, -0.102, -0.128, -0.12, -0.14],
  VOLATILE: [0, -0.048, 0.042, -0.062, 0.055, -0.035, 0.068, -0.052, 0.045, -0.068, 0.062, -0.028, 0.05, -0.04, 0.038, 0.02],
};

export function simulateGridRegime(input: GridSimulationInput): GridSimulationResult {
  const basePrice = Math.max(1, Number(input.basePrice) || 100);
  const investmentUsdt = Math.max(50, Number(input.investmentUsdt) || 500);
  const gridCount = Math.max(3, Math.min(20, Math.round(Number(input.gridCount) || 6)));
  const rangeWidthPercent = Math.max(4, Math.min(30, Number(input.rangeWidthPercent) || 12));

  const halfBand = rangeWidthPercent / 200;
  const lowerBound = Number((basePrice * (1 - halfBand)).toFixed(2));
  const upperBound = Number((basePrice * (1 + halfBand)).toFixed(2));
  const stepSize = (upperBound - lowerBound) / (gridCount - 1);

  const gridLevels: number[] = Array.from({ length: gridCount }, (_, idx) =>
    Number((lowerBound + stepSize * idx).toFixed(2))
  );

  const factors = REGIME_PATH_FACTORS[input.regime] || REGIME_PATH_FACTORS.SIDEWAYS;
  const perGridOrderUsdt = investmentUsdt / gridCount;
  const gridProfitPerCyclePct = stepSize / basePrice - 0.002; // spread minus roundtrip 0.2% fee

  let buyFills = 0;
  let sellFills = 0;
  let inventoryUnits = 0;
  let inventoryCostUsdt = 0;
  let realizedGridProfitUsdt = 0;

  let prevPrice = basePrice;
  const points: GridSimulationPoint[] = factors.map((factor, idx) => {
    const price = Number((basePrice * (1 + factor)).toFixed(2));
    let action: 'BUY' | 'SELL' | 'HOLD' = 'HOLD';

    if (idx > 0) {
      const crossedDown = gridLevels.some((lvl) => prevPrice > lvl && price <= lvl);
      const crossedUp = gridLevels.some((lvl) => prevPrice < lvl && price >= lvl);

      if (crossedDown && price >= lowerBound * 0.96) {
        action = 'BUY';
        buyFills += 1;
        inventoryUnits += perGridOrderUsdt / price;
        inventoryCostUsdt += perGridOrderUsdt;
      } else if (crossedUp && inventoryUnits > 0) {
        action = 'SELL';
        sellFills += 1;
        const avgUnitCost = inventoryCostUsdt / inventoryUnits;
        const unitsSold = Math.min(inventoryUnits, perGridOrderUsdt / price);
        const profit = unitsSold * (price - avgUnitCost) + Math.max(0, perGridOrderUsdt * Math.max(0.002, gridProfitPerCyclePct) * 0.25);
        realizedGridProfitUsdt += profit;
        inventoryUnits = Math.max(0, inventoryUnits - unitsSold);
        inventoryCostUsdt = Math.max(0, inventoryCostUsdt - unitsSold * avgUnitCost);
      }
    }

    prevPrice = price;
    return { step: idx + 1, price, action };
  });

  const lastPrice = points[points.length - 1]?.price ?? basePrice;
  const unrealizedInventoryPnlUsdt = Number((inventoryUnits * lastPrice - inventoryCostUsdt).toFixed(2));
  const roundedRealized = Number(realizedGridProfitUsdt.toFixed(2));
  const totalNetPnlUsdt = Number((roundedRealized + unrealizedInventoryPnlUsdt).toFixed(2));
  const roiPercent = Number(((totalNetPnlUsdt / investmentUsdt) * 100).toFixed(2));

  const recommendedStrategy: StrategyType =
    input.regime === 'SIDEWAYS'
      ? 'GRID'
      : input.regime === 'UPTREND'
      ? 'RSI_MOMENTUM'
      : input.regime === 'DOWNTREND'
      ? 'DCA'
      : 'SCALP';

  return {
    lowerBound,
    upperBound,
    gridLevels,
    points,
    buyFills,
    sellFills,
    realizedGridProfitUsdt: roundedRealized,
    unrealizedInventoryPnlUsdt,
    totalNetPnlUsdt,
    roiPercent,
    recommendedStrategy,
  };
}

export interface PositionSizingInput {
  accountCapitalUsdt: number;
  riskPerTradePercent: number;
  stopLossPercent: number;
  leverage: number;
  dailyLossLimitCount: number;
}

export interface PositionSizingResult {
  maxRiskPerTradeUsdt: number;
  recommendedNotionalUsdt: number;
  requiredMarginUsdt: number;
  portfolioMarginSharePercent: number;
  maxDailyDrawdownUsdt: number;
  maxDailyDrawdownPercent: number;
  safetyGrade: 'CONSERVATIVE' | 'BALANCED' | 'AGGRESSIVE';
}

export function calculatePositionSizing(input: PositionSizingInput): PositionSizingResult {
  const accountCapitalUsdt = Math.max(50, Number(input.accountCapitalUsdt) || 1000);
  const riskPerTradePercent = Math.max(0.25, Math.min(10, Number(input.riskPerTradePercent) || 1));
  const stopLossPercent = Math.max(0.5, Math.min(25, Number(input.stopLossPercent) || 3));
  const leverage = Math.max(1, Math.min(10, Math.round(Number(input.leverage) || 1)));
  const dailyLossLimitCount = Math.max(1, Math.min(10, Math.round(Number(input.dailyLossLimitCount) || 3)));

  const maxRiskPerTradeUsdt = Number(((accountCapitalUsdt * riskPerTradePercent) / 100).toFixed(2));
  const rawNotional = maxRiskPerTradeUsdt / (stopLossPercent / 100);
  const cappedNotional = Math.min(rawNotional, accountCapitalUsdt * leverage);
  const recommendedNotionalUsdt = Number(cappedNotional.toFixed(2));
  const requiredMarginUsdt = Number((recommendedNotionalUsdt / leverage).toFixed(2));
  const portfolioMarginSharePercent = Number(((requiredMarginUsdt / accountCapitalUsdt) * 100).toFixed(1));
  const maxDailyDrawdownUsdt = Number((maxRiskPerTradeUsdt * dailyLossLimitCount).toFixed(2));
  const maxDailyDrawdownPercent = Number(((maxDailyDrawdownUsdt / accountCapitalUsdt) * 100).toFixed(2));

  let safetyGrade: 'CONSERVATIVE' | 'BALANCED' | 'AGGRESSIVE' = 'BALANCED';
  if (riskPerTradePercent <= 1 && maxDailyDrawdownPercent <= 3.5 && leverage <= 3) {
    safetyGrade = 'CONSERVATIVE';
  } else if (riskPerTradePercent > 2.5 || maxDailyDrawdownPercent > 8 || leverage >= 6) {
    safetyGrade = 'AGGRESSIVE';
  }

  return {
    maxRiskPerTradeUsdt,
    recommendedNotionalUsdt,
    requiredMarginUsdt,
    portfolioMarginSharePercent,
    maxDailyDrawdownUsdt,
    maxDailyDrawdownPercent,
    safetyGrade,
  };
}

export interface LocalizedText {
  en: string;
  ta: string;
  si: string;
}

export interface EducationLesson {
  id: string;
  chapterNumber: string;
  durationMinutes: number;
  level: 'BEGINNER' | 'INTERMEDIATE' | 'PRO';
  category: 'FOUNDATIONS' | 'BOTS' | 'FUTURES' | 'RISK';
  title: LocalizedText;
  summary: LocalizedText;
  keyFormula: string;
  keyTakeaways: {
    en: string[];
    ta: string[];
    si: string[];
  };
  auvyqTip: LocalizedText;
}

export interface EducationQuizQuestion {
  id: string;
  topic: string;
  question: LocalizedText;
  options: {
    en: string[];
    ta: string[];
    si: string[];
  };
  correctIndex: number;
  explanation: LocalizedText;
}

export interface GlossaryEntry {
  term: string;
  category: 'SPOT' | 'FUTURES' | 'BOTS' | 'RISK';
  definition: LocalizedText;
}

export const EDUCATION_LESSONS: EducationLesson[] = [
  {
    id: 'modes-and-testing',
    chapterNumber: '01',
    durationMinutes: 4,
    level: 'BEGINNER',
    category: 'FOUNDATIONS',
    title: {
      en: 'Paper vs. Demo Testnet vs. Real Live Modes',
      ta: 'Paper vs Demo Testnet vs Real Live Modes — பாதுகாப்பான படிநிலைகள்',
      si: 'Paper vs Demo Testnet vs Real Live Modes — ආරක්ෂිත පියවර',
    },
    summary: {
      en: 'Never risk real funds before validating a strategy. AUVYQ separates local simulation (PAPER), real exchange testnet (DEMO), and real capital (LIVE) with zero fake fills.',
      ta: 'உண்மையான பணத்தை முதலீடு செய்வதற்கு முன் PAPER மற்றும் DEMO Testnet-இல் bot-ஐ சோதிப்பது அவசியம். DEMO மற்றும் LIVE-இல் exchange உறுதிப்படுத்தல் இல்லாமல் எந்த fake fill-உம் நடக்காது.',
      si: 'සැබෑ මුදල් අවදානමට ලක් කිරීමට පෙර PAPER සහ DEMO Testnet හි උපායමාර්ගය පරීක්ෂා කරන්න. DEMO සහ LIVE හි exchange තහවුරු කිරීමකින් තොරව ව්‍යාජ ගනුදෙනු සිදු නොවේ.',
    },
    keyFormula: 'PAPER (Local Sim) -> DEMO (Testnet API Key) -> LIVE (Mainnet API, Withdrawals OFF)',
    keyTakeaways: {
      en: [
        'PAPER mode simulates fills against live Binance ticker streams using virtual USDT so you can learn risk-free.',
        'DEMO mode connects to Binance/Bybit Testnet using testnet API keys and sends genuine signed test orders.',
        'LIVE mode executes on Mainnet only with verified API keys and strictly keeps exchange withdrawals disabled.',
      ],
      ta: [
        'PAPER mode-இல் நேரடி Binance விலை அடிப்படையில் virtual USDT கொண்டு நஷ்ட பயமின்றி பயிற்சி செய்யலாம்.',
        'DEMO mode-இல் Testnet API Key மூலம் உண்மையான exchange server-க்கு test orders அனுப்பி சரிபார்க்கலாம்.',
        'LIVE mode-இல் Withdrawals OFF செய்யப்பட்ட Mainnet API Key மூலம் மட்டுமே real-money trades இயங்கும்.',
      ],
      si: [
        'PAPER මාදිලිය සජීවී Binance මිල ගණන් මත අතථ්‍ය USDT භාවිතයෙන් අවදානම් රහිතව පුහුණු වීමට ඉඩ සලසයි.',
        'DEMO මාදිලිය Testnet API යතුරු හරහා සැබෑ exchange පරීක්ෂණ ඇණවුම් යවයි.',
        'LIVE මාදිලිය Withdrawals අක්‍රිය කළ සත්‍යාපිත Mainnet API යතුරු මත පමණක් ක්‍රියාත්මක වේ.',
      ],
    },
    auvyqTip: {
      en: 'Run your bot configuration for at least 10 trades in PAPER or DEMO Testnet before enabling LIVE Mainnet execution.',
      ta: 'LIVE Mainnet-க்கு செல்லும் முன் குறைந்தது 10 trades-ஐ PAPER அல்லது DEMO Testnet-இல் run செய்து win-rate மற்றும் drawdown-ஐச் சரிபார்க்கவும்.',
      si: 'LIVE Mainnet සක්‍රීය කිරීමට පෙර අවම වශයෙන් ගනුදෙනු 10ක් PAPER හෝ DEMO Testnet හි ක්‍රියාත්මක කර පරීක්ෂා කරන්න.',
    },
  },
  {
    id: 'order-types-fees',
    chapterNumber: '02',
    durationMinutes: 5,
    level: 'BEGINNER',
    category: 'FOUNDATIONS',
    title: {
      en: 'Market vs. Limit Orders, Slippage & Exchange Fees',
      ta: 'Market vs Limit Orders, Slippage & கட்டணக் கணக்கீடு',
      si: 'Market vs Limit Orders, Slippage සහ ගාස්තු ගණනය කිරීම',
    },
    summary: {
      en: 'Understanding how immediate execution differs from resting order book liquidity stops fee leakage from eating small grid profits.',
      ta: 'Market மற்றும் Limit ஆர்டர்களின் வித்தியாசமும் exchange fee + slippage கணக்கும் தெரிந்தால் மட்டுமே சிறிய லாபம் கட்டணத்தில் கரையாமல் காக்க முடியும்.',
      si: 'Market සහ Limit ඇණවුම් අතර වෙනස හා ගාස්තු පාලනය අවබෝධ කර ගැනීමෙන් කුඩා ලාභ ගාස්තු වලින් නැතිවීම වළක්වා ගත හැක.',
    },
    keyFormula: 'Net Profit = (Exit - Entry) * Qty - (Entry Fee + Exit Fee)',
    keyTakeaways: {
      en: [
        'MARKET orders fill immediately at best available order book depth but pay taker fees + potential slippage.',
        'LIMIT orders wait at your chosen price or better, reducing slippage and avoiding chase entries.',
        'Never set a Take-Profit target smaller than 3x round-trip exchange fees (typically > 0.6% on Spot).',
      ],
      ta: [
        'MARKET order உடனடியாக நிறைவேறும்; ஆனால் taker fee மற்றும் விலை சறுக்கல் (slippage) அதிகம் இருக்கலாம்.',
        'LIMIT order நீங்கள் குறிப்பிட்ட விலையில் அல்லது அதற்கும் சிறந்த விலையில் காத்திருந்து நிறைவேறும்.',
        'Spot வர்த்தகத்தில் Round-trip கட்டணத்தை (~0.2%) விட குறைந்தது 3 மடங்கு அதிகமாக (+0.8% முதல் +1.5%) Take-Profit வைக்கவும்.',
      ],
      si: [
        'MARKET ඇණවුම් ක්ෂණිකව ඉටු වන නමුත් taker ගාස්තු සහ slippage ඇති විය හැක.',
        'LIMIT ඇණවුම් ඔබ තෝරාගත් මිලට හෝ ඊට වඩා හොඳ මිලකට ඉටු වේ.',
        'Spot වෙළඳාමේදී Take-Profit ඉලක්කය ගනුදෙනු ගාස්තුවට (~0.2%) වඩා අවම වශයෙන් 3 ගුණයක් වැඩි විය යුතුය.',
      ],
    },
    auvyqTip: {
      en: 'In AUVYQ Futures Quick Sell, orders always set reduceOnly=true so exiting a trade can never accidentally open an opposite position.',
      ta: 'AUVYQ Futures Quick Sell எப்போதும் reduceOnly=true உடன் exit ஆவதால் தவறுதலாக எதிர் direction position திறக்காது.',
      si: 'AUVYQ Futures Quick Sell සැමවිටම reduceOnly=true භාවිතා කරන බැවින් අහම්බෙන් ප්‍රතිවිරුද්ධ position එකක් විවෘත නොවේ.',
    },
  },
  {
    id: 'bot-strategies-fit',
    chapterNumber: '03',
    durationMinutes: 6,
    level: 'INTERMEDIATE',
    category: 'BOTS',
    title: {
      en: 'Matching Bot Strategies to Market Regimes (Grid, DCA, Trend)',
      ta: 'சந்தை நிலைக்கேற்ற Bot உத்தி தேர்வு (Grid, DCA, Trend)',
      si: 'වෙළඳපොළ තත්ත්වය අනුව Bot උපායමාර්ග තේරීම (Grid, DCA, Trend)',
    },
    summary: {
      en: 'No single algorithm wins in every market. Sideways ranges reward Grid bots, clean breakouts reward Trend Following, and pullbacks reward DCA.',
      ta: 'ஒரே உத்தி எல்லா சந்தையிலும் ஜெயிக்காது. Sideways சந்தைக்கு Grid, தெளிவான உயர்வுக்கு Trend Following, சரிவுகளுக்கு DCA மிகச்சிறந்தது.',
      si: 'සෑම වෙළඳපොළකම එකම උපායමාර්ගයක් සාර්ථක නොවේ. Sideways සඳහා Grid, ඉහළ යන ප්‍රවණතා සඳහා Trend Following, පහත වැටීම් සඳහා DCA සුදුසුය.',
    },
    keyFormula: 'Sideways -> GRID | Uptrend -> RSI_MOMENTUM / MACD_CROSS | Dip -> DCA | Swings -> SCALP',
    keyTakeaways: {
      en: [
        'GRID Bots slice capital across price bands to buy dips and sell bounces repeatedly inside a sideways range.',
        'TREND_FOLLOWING & TRAILING_BUY avoid buying falling knives and instead enter confirmed upward momentum.',
        'DCA lowers your average entry cost across scheduled dip levels—always pair with a hard stop-loss or max safety order cap.',
      ],
      ta: [
        'GRID Bot ஒரு குறிப்பிட்ட விலை வரம்பிற்குள் கீழே வாங்கி மேலே விற்று பக்கவாட்டு (Sideways) சந்தையில் தொடர்ந்து லாபம் எடுக்கும்.',
        'TREND_FOLLOWING & TRAILING_BUY விழும் விலையில் உடனே வாங்காமல், உறுதி செய்யப்பட்ட ஏற்றத்தில் மட்டுமே entry எடுக்கும்.',
        'DCA விலை குறையும்போது சராசரி வாங்கும் விலையைக் குறைக்கும்; ஆனால் கட்டாய Stop-Loss வரம்புடன் பயன்படுத்த வேண்டும்.',
      ],
      si: [
        'GRID Bot පරාසයක් තුළ මිල පහත වැටෙන විට මිලදී ගෙන ඉහළ යන විට විකුණා ලාභ ලබයි.',
        'TREND_FOLLOWING සහ TRAILING_BUY පහත වැටෙන වෙළඳපොළේදී නොව තහවුරු වූ ඉහළ යාම් වලදී පමණක් ඇතුළු වේ.',
        'DCA මිල පහත වැටීමේදී සාමාන්‍ය මිල අඩු කරයි — නමුත් සැමවිටම Stop-Loss සීමාවක් සමඟ භාවිතා කරන්න.',
      ],
    },
    auvyqTip: {
      en: 'Use the Interactive Grid Lab on the Labs tab to test how Grid Profit vs Unrealized Inventory changes across Sideways, Uptrend, and Downtrend paths.',
      ta: 'Interactive Labs பகுதியில் Grid Simulator மூலம் Sideways மற்றும் Downtrend சந்தைகளில் Grid Bot எப்படி செயல்படுகிறது என்பதை நேரடியாகச் சோதித்துப் பாருங்கள்.',
      si: 'Interactive Labs හි Grid Simulator භාවිතයෙන් Sideways සහ Downtrend තත්ත්වයන් යටතේ Grid Bot ක්‍රියාකාරිත්වය පරීක්ෂා කරන්න.',
    },
  },
  {
    id: 'futures-leverage-liquidation',
    chapterNumber: '04',
    durationMinutes: 6,
    level: 'INTERMEDIATE',
    category: 'FUTURES',
    title: {
      en: 'Isolated Margin, Leverage (2x–10x) & Liquidation Survival',
      ta: 'Isolated Margin, Leverage (2x–10x) & Liquidation பாதுகாப்பு',
      si: 'Isolated Margin, Leverage (2x–10x) සහ Liquidation ආරක්ෂාව',
    },
    summary: {
      en: 'Leverage amplifies both profit and liquidation risk. Isolated margin caps your loss to one bot margin wallet instead of draining your entire account.',
      ta: 'Leverage லாபத்தையும் நஷ்டத்தையும் பல மடங்காக்கும். Isolated Margin பயன்படுத்துவதால் ஒரு வர்த்தகத்தின் நஷ்டம் முழு account balance-ஐயும் பாதிக்காது.',
      si: 'Leverage ලාභය මෙන්ම පාඩුවද වැඩි කරයි. Isolated Margin මගින් එක් ගනුදෙනුවක පාඩුව මුළු ගිණුමටම බලපෑම වළක්වයි.',
    },
    keyFormula: 'Approx. Liquidation Distance ≈ (1 / Leverage) - 0.5% Maintenance',
    keyTakeaways: {
      en: [
        'At 2x leverage, price must move nearly -49.5% against you to liquidate; at 10x, just a -9.5% crypto wick wipes 100% of margin.',
        'AUVYQ enforces ISOLATED margin and caps bot leverage at 2x–10x to protect your remaining wallet USDT.',
        'Always calculate liquidation distance before opening: place your Stop-Loss well before the liquidation level.',
      ],
      ta: [
        '2x leverage-இல் ~49.5% எதிர் நகர்வில் மட்டுமே liquidation வரும்; ஆனால் 10x leverage-இல் வெறும் 9.5% சரிவிலேயே 100% margin காலியாகிவிடும்.',
        'AUVYQ Futures bots எப்போதும் ISOLATED margin மற்றும் 2x–10x பாதுகாப்பான வரம்புடன் மட்டுமே இயங்கும்.',
        'Liquidation விலைக்கு மிக முன்னதாகவே Stop-Loss வைப்பது உங்கள் மூலதனத்தைக் காக்கும்.',
      ],
      si: [
        '2x leverage හිදී ~49.5% පහත වැටීමකදී liquidation සිදු වුවද, 10x හිදී -9.5% කින් මුළු margin එකම අහිමි වේ.',
        'AUVYQ සෑම විටම ISOLATED margin සහ 2x–10x ආරක්ෂිත සීමාවන් බලාත්මක කරයි.',
        'සැමවිටම liquidation මිලට බොහෝ පෙර Stop-Loss සකසන්න.',
      ],
    },
    auvyqTip: {
      en: 'Try moving the Leverage slider from 3x to 10x in the Futures Simulator Lab to watch how sharply your Liquidation Price closes in.',
      ta: 'Futures Simulator Lab-இல் Leverage slider-ஐ 3x-இலிருந்து 10x-க்கு நகர்த்தி Liquidation விலை எவ்வளவு நெருக்கமாக வருகிறது என்பதைப் பாருங்கள்.',
      si: 'Futures Simulator Lab හි Leverage slider එක 3x සිට 10x දක්වා ගෙන ගොස් Liquidation මිල කෙතරම් ළං වේදැයි බලන්න.',
    },
  },
  {
    id: 'indicators-rsi-momentum',
    chapterNumber: '05',
    durationMinutes: 5,
    level: 'INTERMEDIATE',
    category: 'BOTS',
    title: {
      en: 'RSI, EMA Trend Score & Candle Confirmation Signals',
      ta: 'RSI, EMA Trend Score & மெழுகுவர்த்தி உறுதிப்படுத்தல்',
      si: 'RSI, EMA Trend Score සහ Candle තහවුරු කිරීම්',
    },
    summary: {
      en: 'Why AUVYQ bots wait for multi-timeframe RSI and candle momentum alignment before firing buy or sell triggers.',
      ta: 'AUVYQ பாட்கள் ஏன் குருட்டுத்தனமாக ஆர்டர் போடாமல் RSI, EMA போக்கு மற்றும் candle confirmation பார்த்து வர்த்தகம் செய்கின்றன என்பதை அறியுங்கள்.',
      si: 'AUVYQ බොට්ස් අහඹු ලෙස ගනුදෙනු නොකර RSI, EMA ප්‍රවණතා සහ candle තහවුරු කිරීම් පරීක්ෂා කරන්නේ මන්දැයි ඉගෙන ගන්න.',
    },
    keyFormula: 'RSI < 35 (Oversold) | RSI 45-65 + Positive Score (Healthy Trend) | RSI > 72 (Overheated)',
    keyTakeaways: {
      en: [
        'RSI (Relative Strength Index) measures 0–100 momentum speed: below 35 signals oversold bounce potential, above 70 signals overbought exhaustion.',
        'Buying strictly on RSI < 30 without trend support can catch a downtrend; combining positive candle confirmation filters false dips.',
        'Signal cooldown intervals prevent bots from over-trading inside noisy 1-minute wicks.',
      ],
      ta: [
        'RSI (0–100) வேகக் குறியீடு: 35-க்கு கீழ் oversold (வாங்கும் வாய்ப்பு), 70-க்கு மேல் overbought (அதிக சூடான நிலை).',
        'சரிவு போக்கில் RSI மட்டும் பார்த்து வாங்காமல் positive candle + trend score உறுதிப்படுத்தலுடன் வாங்குவது பாதுகாப்பானது.',
        'Signal cooldown நேரம் ஒரே நிமிடத்தில் தேவையற்ற அதிக orders விழுவதைத் தடுக்கும்.',
      ],
      si: [
        'RSI (0–100) ප්‍රවේගය මනිනු ලබයි: 35 ට අඩු නම් oversold, 70 ට වැඩි නම් overbought වේ.',
        'පහත වැටෙන වෙළඳපොළක RSI පමණක් මත නොසිට candle හා trend තහවුරු කිරීම සමඟ භාවිතා කිරීම ආරක්ෂිතයි.',
        'Signal cooldown මගින් අනවශ්‍ය ලෙස නිතර ඇණවුම් යෙදීම වළක්වයි.',
      ],
    },
    auvyqTip: {
      en: 'Check Bot Execution Logs in the Bots tab after each tick to see the live RSI and Trend Score that triggered or skipped an order.',
      ta: 'Bots tab-இல் உள்ள Execution Logs-ஐப் பார்த்தால் ஒவ்வொரு நிமிடமும் எந்த RSI & Trend Score-க்கு bot entry எடுத்தது அல்லது skip செய்தது எனத் தெளிவாகப் பார்க்கலாம்.',
      si: 'Bots ටැබයේ Execution Logs පරීක්ෂා කර එක් එක් ඇණවුම සඳහා බලපෑ RSI සහ Trend Score දත්ත බලන්න.',
    },
  },
  {
    id: 'risk-and-security',
    chapterNumber: '06',
    durationMinutes: 4,
    level: 'PRO',
    category: 'RISK',
    title: {
      en: 'The 1–2% Risk Rule, Circuit Breakers & API Key Safety',
      ta: '1–2% ரிஸ்க் விதி, Circuit Breaker & API Key பாதுகாப்பு',
      si: '1–2% අවදානම් නීතිය, Circuit Breaker සහ API ආරක්ෂාව',
    },
    summary: {
      en: 'Longevity in quantitative trading comes from capping downside during losing streaks and keeping exchange API permissions locked down.',
      ta: 'தொடர் வெற்றிக்கான ரகசியம்: நஷ்டம் வரும் நாட்களில் இழப்பைச் சிறியதாகக் கட்டுப்படுத்துவதும், API key-ல் Withdrawals-ஐ முடக்கி வைப்பதுமே ஆகும்.',
      si: 'සාර්ථක වෙළඳාමේ රහස පාඩු සිදුවන විට ප්‍රාග්ධනය ආරක්ෂා කිරීම සහ API යතුරු සුරක්ෂිතව තබා ගැනීමයි.',
    },
    keyFormula: 'Max Position Size = (Account * Risk%) / StopLoss%',
    keyTakeaways: {
      en: [
        'Risking 1% per trade means even 5 consecutive losses leave 95% of your portfolio intact to recover calmly.',
        'Enable the Daily Loss Auto-Pause Circuit Breaker (2–3 losses) so emotional tilt or flash crashes halt bots automatically.',
        'Exchange API security checklist: Enable Read + Trade only, NEVER enable Withdrawals, and test in DEMO before LIVE.',
      ],
      ta: [
        'ஒரு வர்த்தகத்தில் 1% மட்டுமே risk எடுத்தால், தொடர்ந்து 5 நஷ்டங்கள் வந்தாலும் 95% மூலதனம் பாதுகாப்பாக இருக்கும்.',
        'Daily Loss Auto-Pause Circuit Breaker (2–3 நஷ்டங்கள்) ON செய்தால் தொடர் சரிவில் பாட்கள் தானாக நின்றுவிடும்.',
        'API Key பாதுகாப்பு: Read + Spot/Futures Trade மட்டும் அனுமதியுங்கள்; Withdrawals ஒருபோதும் ON செய்யாதீர்கள்.',
      ],
      si: [
        'එක් ගනුදෙනුවකදී 1% ක් පමණක් අවදානමට ලක් කළහොත් අඛණ්ඩ පාඩු 5කින් පසුවත් ප්‍රාග්ධනයෙන් 95% ක් සුරක්ෂිත වේ.',
        'Daily Loss Auto-Pause Circuit Breaker සක්‍රීය කිරීමෙන් පාඩු පෙළකදී බොට්ස් ස්වයංක්‍රීයව නවතී.',
        'API ආරක්ෂාව: Read සහ Trade පමණක් සක්‍රීය කරන්න; Withdrawals කිසිවිටෙක සක්‍රීය නොකරන්න.',
      ],
    },
    auvyqTip: {
      en: 'Use the Position Sizing Calculator in Interactive Labs before setting your bot investmentAmount.',
      ta: 'புதிய bot-க்கு Investment தொகை அமைப்பதற்கு முன் Interactive Labs-இல் உள்ள Position Sizing Calculator-இல் உங்கள் பாதுகாப்பான அளவைச் சரிபார்க்கவும்.',
      si: 'නව bot එකකට මුදල් යෙදවීමට පෙර Interactive Labs හි Position Sizing Calculator මගින් ආරක්ෂිත ප්‍රමාණය ගණනය කරන්න.',
    },
  },
];

export const EDUCATION_QUIZ: EducationQuizQuestion[] = [
  {
    id: 'q1',
    topic: 'Futures Leverage',
    question: {
      en: 'If you open a 10x Isolated LONG Futures position on BTC with $300 margin, approximately how much adverse price drop triggers liquidation?',
      ta: '$300 Margin-உடன் 10x Isolated LONG Futures எடுத்தால், BTC விலை சுமார் எத்தனை சதவீதம் கீழே இறங்கினால் Liquidation ஆகிவிடும்?',
      si: '$300 Margin සමඟ 10x Isolated LONG Futures විවෘත කළහොත්, මිල කොපමණ ප්‍රතිශතයකින් පහත වැටුණහොත් liquidation සිදුවේද?',
    },
    options: {
      en: ['Around -50% price drop', 'Around -9.5% price drop', 'Around -25% price drop', '10x leverage cannot liquidate'],
      ta: ['சுமார் -50% சரிவில்', 'சுமார் -9.5% சரிவில்', 'சுமார் -25% சரிவில்', '10x leverage-இல் liquidation ஆகாது'],
      si: ['ආසන්න වශයෙන් -50% කින්', 'ආසන්න වශයෙන් -9.5% කින්', 'ආසන්න වශයෙන් -25% කින්', '10x හි liquidation සිදු නොවේ'],
    },
    correctIndex: 1,
    explanation: {
      en: 'At 10x leverage, 1 / 10 = 10% move equals 100% of your margin. Minus ~0.5% maintenance buffer, liquidation hits near -9.5%.',
      ta: '10x leverage என்றால் 1/10 = 10% நகர்வே உங்கள் முழு margin-க்குச் சமம். Maintenance margin (0.5%) கழித்தால் ~9.5% சரிவிலேயே liquidation ஆகிவிடும்.',
      si: '10x leverage හිදී 1/10 = 10% මිල චලනය ඔබේ සම්පූර්ණ margin එකට සමාන වේ. Maintenance ගාස්තුව සමඟ ~9.5% හිදී liquidation සිදුවේ.',
    },
  },
  {
    id: 'q2',
    topic: 'API Security',
    question: {
      en: 'Which permission MUST remain OFF when creating a Binance or Bybit API key for AUVYQ LIVE bot execution?',
      ta: 'LIVE Trading-க்காக Binance / Bybit API Key உருவாக்கும்போது எந்த permission கட்டாயம் OFF-இல் இருக்க வேண்டும்?',
      si: 'LIVE Trading සඳහා API යතුරක් සාදන විට කුමන අවසරය අනිවාර්යයෙන්ම OFF කර තැබිය යුතුද?',
    },
    options: {
      en: ['Enable Spot & Margin Trading', 'Enable Reading', 'Enable Withdrawals', 'Enable Futures'],
      ta: ['Enable Spot & Margin Trading', 'Enable Reading', 'Enable Withdrawals (பணம் எடுக்கும் அனுமதி)', 'Enable Futures'],
      si: ['Enable Spot & Margin Trading', 'Enable Reading', 'Enable Withdrawals (මුදල් ආපසු ගැනීම)', 'Enable Futures'],
    },
    correctIndex: 2,
    explanation: {
      en: 'Trading bots only need Read + Spot/Futures Trading permissions. Never enable Withdrawals on third-party or cloud API keys.',
      ta: 'Trading bot-களுக்கு Read மற்றும் Spot/Futures Trade அனுமதிகள் மட்டுமே போதும். Withdrawals அனுமதியை ஒருபோதும் ON செய்யக்கூடாது.',
      si: 'Trading bots සඳහා Read සහ Trade අවසර පමණක් ප්‍රමාණවත්ය. Withdrawals කිසිවිටෙක සක්‍රීය නොකරන්න.',
    },
  },
  {
    id: 'q3',
    topic: 'Bot Regimes',
    question: {
      en: 'Which AUVYQ bot strategy is specifically built to profit from repeated sideways price bounces inside a range?',
      ta: 'விலை ஒரே வரம்பிற்குள் ஏறி இறங்கும் Sideways சந்தையில் தொடர் லாபம் எடுக்க எந்த Bot உத்தி மிகவும் பொருத்தமானது?',
      si: 'මිල පරාසයක් තුළ ඉහළ පහළ යන Sideways වෙළඳපොළක ලාභ ලැබීමට වඩාත්ම සුදුසු Bot උපායමාර්ගය කුමක්ද?',
    },
    options: {
      en: ['GRID Bot', 'Short Breakdown Only', 'No Stop-Loss Leverage', 'Manual Panic Close'],
      ta: ['GRID Bot', 'Short Breakdown Only', 'Stop-Loss இல்லாத Leverage', 'Manual Panic Close'],
      si: ['GRID Bot', 'Short Breakdown Only', 'Stop-Loss රහිත Leverage', 'Manual Panic Close'],
    },
    correctIndex: 0,
    explanation: {
      en: 'GRID Bots place staggered buy and sell levels across a price range so every oscillation captures spread profits automatically.',
      ta: 'GRID Bot குறிப்பிட்ட விலை வரம்பில் பல Buy/Sell அடுக்குகளை அமைத்து, ஒவ்வொரு ஏற்ற இறக்கத்திலும் தானாக லாபம் எடுக்கும்.',
      si: 'GRID Bot මිල පරාසය තුළ Buy සහ Sell මට්ටම් පිහිටුවා සෑම මිල චලනයකින්ම ලාභ ලබා ගනී.',
    },
  },
  {
    id: 'q4',
    topic: 'DEMO vs LIVE',
    question: {
      en: 'What happens in AUVYQ DEMO or LIVE mode if an exchange rejects your order (e.g., invalid API key or insufficient balance)?',
      ta: 'DEMO அல்லது LIVE mode-இல் Exchange உங்கள் order-ஐ நிராகரித்தால் (Reject) AUVYQ எப்படி செயல்படும்?',
      si: 'DEMO හෝ LIVE මාදිලියේදී Exchange විසින් ඇණවුමක් ප්‍රතික්ෂේප කළහොත් AUVYQ කුමක් කරයිද?',
    },
    options: {
      en: [
        'It fakes a fill locally so the UI looks green',
        'It commits no fake fill, keeps balances/positions unchanged, and logs a warning',
        'It automatically switches to PAPER money without telling you',
        'It multiplies your leverage by 10x and retries',
      ],
      ta: [
        'UI-ல் பொய்யாக fill ஆனதாகக் காட்டும்',
        'எந்த fake fill-உம் பதிவு செய்யாமல் balance/position மாற்றாமல் WARN log + toast காட்டும்',
        'தெரியாமல் PAPER பணத்திற்கு மாறிவிடும்',
        'Leverage-ஐ 10x ஆக்கி மீண்டும் அனுப்பும்',
      ],
      si: [
        'ව්‍යාජ ගනුදෙනුවක් ලෙස පෙන්වයි',
        'ව්‍යාජ ගනුදෙනු සටහන් නොකර, ශේෂය නොවෙනස්ව තබා අනතුරු ඇඟවීමක් පෙන්වයි',
        'දැනුම් නොදී PAPER මුදල් වෙත මාරු වේ',
        'Leverage 10x කර නැවත උත්සාහ කරයි',
      ],
    },
    correctIndex: 1,
    explanation: {
      en: 'Real exchange modes never fabricate fills. Portfolio cash, holdings, and orders update strictly after signed exchange confirmation.',
      ta: 'DEMO மற்றும் LIVE mode-களில் fake fills கிடையாது; Exchange உறுதிப்படுத்திய பிறகே order மற்றும் wallet balance update ஆகும்.',
      si: 'සැබෑ exchange මාදිලි කිසිවිටෙක ව්‍යාජ ගනුදෙනු නිර්මාණය නොකරයි. Exchange තහවුරු කිරීමෙන් පසුව පමණක් ශේෂය යාවත්කාලීන වේ.',
    },
  },
  {
    id: 'q5',
    topic: 'Risk Management',
    question: {
      en: 'With a $2,000 portfolio, 1% risk per trade ($20 max loss), and a 4% Stop-Loss distance, what is your safe position notional size?',
      ta: '$2,000 மூலதனத்தில் ஒரு வர்த்தகத்திற்கு 1% risk ($20 அதிகபட்ச நஷ்டம்) மற்றும் 4% Stop-Loss தூரம் வைத்தால், பாதுகாப்பான Position Notional அளவு என்ன?',
      si: '$2,000 ප්‍රාග්ධනයකින් එක් ගනුදෙනුවකට 1% අවදානමක් ($20 උපරිම පාඩුව) සහ 4% Stop-Loss දුරක් සඳහා ආරක්ෂිත Position ප්‍රමාණය කොපමණද?',
    },
    options: {
      en: ['$2,000', '$500', '$100', '$4,000'],
      ta: ['$2,000', '$500', '$100', '$4,000'],
      si: ['$2,000', '$500', '$100', '$4,000'],
    },
    correctIndex: 1,
    explanation: {
      en: 'Position Size = Max Dollar Risk / Stop-Loss % = $20 / 0.04 = $500. If your 4% stop hits, you lose strictly $20 (1%).',
      ta: 'Position அளவு = Max Risk / Stop-Loss % = $20 / 0.04 = $500. 4% Stop-Loss அடித்தால் சரியாக $20 (1%) மட்டுமே நஷ்டம் ஆகும்.',
      si: 'Position ප්‍රමාණය = $20 / 0.04 = $500. Stop-Loss ක්‍රියාත්මක වුවහොත් හරියටම $20 (1%) පමණක් අහිමි වේ.',
    },
  },
  {
    id: 'q6',
    topic: 'Circuit Breaker',
    question: {
      en: 'What is the primary purpose of AUVYQ’s Daily Loss Auto-Pause Circuit Breaker?',
      ta: 'AUVYQ-ல் உள்ள Daily Loss Auto-Pause Circuit Breaker-இன் முக்கிய நோக்கம் என்ன?',
      si: 'AUVYQ හි Daily Loss Auto-Pause Circuit Breaker හි ප්‍රධාන අරමුණ කුමක්ද?',
    },
    options: {
      en: [
        'To increase position size after every loss (Martingale)',
        'To halt bots automatically after consecutive daily losses to protect capital',
        'To turn off market price updates',
        'To convert USDT into memecoins automatically',
      ],
      ta: [
        'ஒவ்வொரு நஷ்டத்திற்குப் பிறகும் முதலீட்டை இரட்டிப்பாக்க',
        'தினசரி 2-3 தொடர் நஷ்டம் வந்தால் பாட்களை தானாக நிறுத்தி மூலதனத்தைக் காக்க',
        'சந்தை விலை இணைப்பை நிறுத்த',
        'USDT-ஐ தானாக memecoin ஆக மாற்ற',
      ],
      si: [
        'සෑම පාඩුවකින් පසු ආයෝජනය දෙගුණ කිරීමට',
        'දෛනික පාඩු 2-3 කින් පසු බොට්ස් ස්වයංක්‍රීයව නවතා ප්‍රාග්ධනය රැක ගැනීමට',
        'වෙළඳපොළ මිල යාවත්කාලීන නැවැත්වීමට',
        'USDT ස්වයංක්‍රීයව වෙනත් කාසි බවට පත් කිරීමට',
      ],
    },
    correctIndex: 1,
    explanation: {
      en: 'Never double down on losing streaks. The circuit breaker halts active bots after 2–3 daily losses so you can reassess calm market structure.',
      ta: 'தொடர் நஷ்டத்தின்போது உணர்ச்சிவசப்பட்டு trade செய்வதைத் தடுக்க 2-3 நஷ்டத்திற்குப் பிறகு பாட்கள் தானாகவே Pause ஆகும்.',
      si: 'අඛණ්ඩ පාඩු වලදී ආවේගශීලී ගනුදෙනු වැළැක්වීමට දෛනික පාඩු 2-3 කින් පසු බොට්ස් ස්වයංක්‍රීයව නවතී.',
    },
  },
  {
    id: 'q7',
    topic: 'Order Execution',
    question: {
      en: 'Why does a Futures exit order use reduceOnly = true?',
      ta: 'Futures position-ஐ மூடும்போது ஏன் reduceOnly = true பயன்படுத்தப்படுகிறது?',
      si: 'Futures position එකක් වැසීමේදී reduceOnly = true භාවිතා කරන්නේ ඇයි?',
    },
    options: {
      en: [
        'It guarantees zero exchange fees',
        'It ensures the order can only close/shrink an open position and never open a reverse one',
        'It doubles the leverage on exit',
        'It skips API authentication',
      ],
      ta: [
        'கட்டணம் இல்லாமல் trade செய்ய',
        'திறந்திருக்கும் position-ஐ மட்டுமே மூடும்; தவறுதலாக எதிர் direction-இல் புதிய position திறக்காது',
        'வெளியேறும்போது leverage-ஐ இரட்டிப்பாக்கும்',
        'API சோதனையைத் தவிர்க்கும்',
      ],
      si: [
        'ගාස්තු රහිතව ගනුදෙනු කිරීමට',
        'විවෘත position එක වැසීමට පමණක් ඉඩ දී ප්‍රතිවිරුද්ධ නව position එකක් විවෘත වීම වළක්වයි',
        'පිටවීමේදී leverage දෙගුණ කරයි',
        'API සත්‍යාපනය මඟ හරියි',
      ],
    },
    correctIndex: 1,
    explanation: {
      en: 'If a position already closed via Stop-Loss milliseconds earlier, reduceOnly=true prevents your Quick Exit from accidentally opening a brand new opposite position.',
      ta: 'Stop-Loss ஏற்கனவே position-ஐ மூடியிருந்தால், reduceOnly=true காரணமாக உங்கள் exit order தவறுதலாகப் புதிய எதிர் position-ஐத் திறக்காது.',
      si: 'Stop-Loss මගින් position එක දැනටමත් වසා ඇත්නම්, reduceOnly=true මගින් අහම්බෙන් ප්‍රතිවිරුද්ධ position එකක් විවෘත වීම වළක්වයි.',
    },
  },
  {
    id: 'q8',
    topic: 'Execution Continuity',
    question: {
      en: 'When running AUVYQ Browser Active Execution in DEMO or LIVE mode, what must stay open for scheduled bot ticks to execute?',
      ta: 'Browser Active Execution வழியாக DEMO / LIVE bot இயங்கும்போது எது திறந்திருக்க வேண்டும்?',
      si: 'Browser Active Execution හරහා DEMO / LIVE බොට් ක්‍රියාත්මක වන විට කුමක් විවෘතව තිබිය යුතුද?',
    },
    options: {
      en: [
        'The AUVYQ app/browser session remains open & connected',
        'A custom paid .com domain name',
        'Only your Telegram app needs to be installed',
        'No internet connection is needed',
      ],
      ta: [
        'AUVYQ browser tab / app open ஆகவும் இணைய இணைப்புடனும் இருக்க வேண்டும்',
        'பணம் கொடுத்து வாங்கிய .com domain பெயர்',
        'Telegram மட்டும் open-இல் இருந்தால் போதும்',
        'இணைய இணைப்பு தேவையில்லை',
      ],
      si: [
        'AUVYQ බ්‍රව්සර් ටැබය / යෙදුම විවෘතව සහ අන්තර්ජාලයට සම්බන්ධව තිබිය යුතුය',
        'මිලදී ගත් .com domain නාමයක්',
        'Telegram පමණක් තිබීම ප්‍රමාණවත්ය',
        'අන්තර්ජාල සම්බන්ධතාව අවශ්‍ය නොවේ',
      ],
    },
    correctIndex: 0,
    explanation: {
      en: 'Browser Active Execution evaluates market ticks and signs exchange dispatches from your active app session while open.',
      ta: 'Browser Active Execution உங்கள் app/browser open-ஆக இருக்கும்போது சந்தை விலையைக் கண்காணித்து order-களை அனுப்பும்.',
      si: 'Browser Active Execution ඔබේ යෙදුම විවෘතව පවතින විට වෙළඳපොළ දත්ත පරීක්ෂා කර ඇණවුම් ක්‍රියාත්මක කරයි.',
    },
  },
];

export const EDUCATION_GLOSSARY: GlossaryEntry[] = [
  {
    term: 'Isolated Margin',
    category: 'FUTURES',
    definition: {
      en: 'Margin collateral allocated strictly to one position. If liquidated, only that allocated margin is lost—not your entire wallet balance.',
      ta: 'ஒரு position-க்கு மட்டும் ஒதுக்கப்படும் தனித்த மூலதனம். Liquidation வந்தாலும் அந்த margin மட்டுமே போகும்; முழு account balance பாதுகாப்பாக இருக்கும்.',
      si: 'එක් position එකකට පමණක් වෙන් කළ margin මුදල. Liquidation වුවද එම margin මුදල පමණක් අහිමි වේ.',
    },
  },
  {
    term: 'Grid Trading',
    category: 'BOTS',
    definition: {
      en: 'Automated strategy placing layered buy orders below price and sell orders above price inside a range to harvest sideways volatility.',
      ta: 'ஒரு விலை வரம்பில் கீழே Buy மற்றும் மேலே Sell அடுக்குகளை அமைத்து sideways சந்தையில் தானாக லாபம் எடுக்கும் bot உத்தி.',
      si: 'මිල පරාසයක් තුළ පහළින් Buy සහ ඉහළින් Sell ඇණවුම් පිහිටුවා ලාභ ලබන ස්වයංක්‍රීය උපායමාර්ගයකි.',
    },
  },
  {
    term: 'Slippage',
    category: 'SPOT',
    definition: {
      en: 'Difference between expected signal price and actual fill price when executing Market orders across thin liquidity.',
      ta: 'நாம் எதிர்பார்த்த விலையை விட Market order சற்று மாறிய விலையில் நிறைவேறுவது Slippage எனப்படும்.',
      si: 'අපේක්ෂිත මිල හා Market ඇණවුම සැබවින්ම ඉටු වූ මිල අතර වෙනස Slippage ලෙස හැඳින්වේ.',
    },
  },
  {
    term: 'Reduce-Only',
    category: 'FUTURES',
    definition: {
      en: 'Order flag guaranteeing an exit execution only shrinks or closes an active position and can never open unintended opposite exposure.',
      ta: 'திறந்திருக்கும் Futures position-ஐ மூடவோ குறைக்கவோ மட்டுமே அனுமதிக்கும் பாதுகாப்பு order நிலை.',
      si: 'දැනට පවතින position එකක් අඩු කිරීමට හෝ වැසීමට පමණක් ඉඩ දෙන ආරක්ෂිත ඇණවුම් ක්‍රමයකි.',
    },
  },
  {
    term: 'RSI (Relative Strength Index)',
    category: 'BOTS',
    definition: {
      en: '0–100 momentum oscillator measuring recent gains vs losses. Readings under 35 signal oversold conditions; above 70 signal overbought pressure.',
      ta: '0–100 வரை உள்ள வேகக் குறியீடு. 35-க்கு கீழ் oversold (மலிவான நிலை), 70-க்கு மேல் overbought (அதிகம் வாங்கிய நிலை).',
      si: '0–100 අතර ප්‍රවේග දර්ශකයකි. 35 ට අඩු oversold ලෙසත් 70 ට වැඩි overbought ලෙසත් සැලකේ.',
    },
  },
  {
    term: 'Circuit Breaker',
    category: 'RISK',
    definition: {
      en: 'Automated safety rule that pauses bot execution after hitting a daily consecutive loss limit, protecting capital from runaway trends.',
      ta: 'தினசரி தொடர் நஷ்ட வரம்பை எட்டியதும் பாட்களை தானாக நிறுத்தி மூலதனத்தைப் பாதுகாக்கும் பாதுகாப்புப் பூட்டு.',
      si: 'දෛනික පාඩු සීමාව ඉක්මවූ පසු ප්‍රාග්ධනය රැක ගැනීමට බොට්ස් ස්වයංක්‍රීයව නවත්වන ආරක්ෂණ පද්ධතිය.',
    },
  },
  {
    term: 'Funding Rate',
    category: 'FUTURES',
    definition: {
      en: 'Periodic fee exchanged every 8 hours between Long and Short perpetual futures traders to keep contract price anchored to Spot.',
      ta: 'Perpetual Futures விலையை Spot விலையோடு இணைக்க 8 மணி நேரத்திற்கு ஒருமுறை Long/Short வர்த்தகர்களிடையே பரிமாறப்படும் கட்டணம்.',
      si: 'Perpetual Futures මිල Spot මිලට සමාන්තරව තබා ගැනීමට පැය 8 කට වරක් Long සහ Short අතර හුවමාරු වන ගාස්තුව.',
    },
  },
  {
    term: 'Unrealized vs. Realized PnL',
    category: 'RISK',
    definition: {
      en: 'Unrealized PnL is live floating profit/loss on open positions; Realized PnL is locked cash profit/loss settled after closing the trade.',
      ta: 'Unrealized PnL என்பது திறந்திருக்கும் வர்த்தகத்தின் தற்போதைய லாப/நஷ்டம்; Realized PnL என்பது வர்த்தகத்தை மூடிய பின் wallet-இல் உறுதியான லாப/நஷ்டம்.',
      si: 'Unrealized PnL යනු විවෘත ගනුදෙනුවල වත්මන් පාවෙන ලාභ/පාඩු වන අතර Realized PnL යනු ගනුදෙනුව වැසීමෙන් පසු ස්ථිර වූ ලාභ/පාඩු වේ.',
    },
  },
];

export interface EducationProgressState {
  completedLessonIds: string[];
  bestQuizScore: number;
  quizAttempts: number;
  lastUpdatedAt: string;
}

const EDUCATION_STORAGE_KEY = 'auvyq_education_progress_v1';

export function loadEducationProgress(): EducationProgressState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return {
        completedLessonIds: [],
        bestQuizScore: 0,
        quizAttempts: 0,
        lastUpdatedAt: '',
      };
    }
    const raw = window.localStorage.getItem(EDUCATION_STORAGE_KEY);
    if (!raw) {
      return {
        completedLessonIds: [],
        bestQuizScore: 0,
        quizAttempts: 0,
        lastUpdatedAt: '',
      };
    }
    const parsed = JSON.parse(raw);
    return {
      completedLessonIds: Array.isArray(parsed.completedLessonIds)
        ? parsed.completedLessonIds.filter((id: unknown): id is string => typeof id === 'string')
        : [],
      bestQuizScore: Number.isFinite(parsed.bestQuizScore) ? Number(parsed.bestQuizScore) : 0,
      quizAttempts: Number.isFinite(parsed.quizAttempts) ? Number(parsed.quizAttempts) : 0,
      lastUpdatedAt: typeof parsed.lastUpdatedAt === 'string' ? parsed.lastUpdatedAt : '',
    };
  } catch {
    return {
      completedLessonIds: [],
      bestQuizScore: 0,
      quizAttempts: 0,
      lastUpdatedAt: '',
    };
  }
}

export function saveEducationProgress(state: EducationProgressState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(EDUCATION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function pickLocalizedText(text: LocalizedText, language: Language = 'en'): string {
  return text[language] || text.en;
}
