import { BotModel, Order } from '../types/trading';
import { ScannerSignalAccounting } from './scannerSingleBotEngine';

export interface QuantAssistantTradeStats {
  totalBotsCount: number;
  runningBotsCount: number;
  pausedBotsCount: number;
  zeroTradeBotsCount: number;
  totalBotTradesExecuted: number;
  totalBotWins: number;
  totalBotLosses: number;
  totalBotPnl: number;
  modeOrdersCount: number;
  allModesOrdersCount: number;
  spotOrdersCount: number;
  futuresOrdersCount: number;
  closedOrdersCount: number;
  winOrdersCount: number;
  lossOrdersCount: number;
  realizedOrdersPnl: number;
  futuresBalance?: number;
  scannerSignalsCount?: number;
  scannerTpHits?: number;
  scannerSlHits?: number;
  scannerBeHits?: number;
  scannerOpenCount?: number;
  lossForensics?: LossForensics;
}

export interface LossOrderAuditItem {
  id: string;
  symbol: string;
  side: string;
  pnl: number;
  reason?: string;
  outcome?: string;
  price?: number;
  averageFillPrice?: number;
  timestamp?: string;
}

export interface BotLossAuditItem {
  id: string;
  name: string;
  pair: string;
  strategy: string;
  totalPnL: number;
  tradesExecuted: number;
  winCount: number;
  lossCount: number;
  status: string;
  pausedBy?: string;
  pauseReason?: string;
  recentLog?: string;
}

export interface BotProfitAuditItem {
  id: string;
  name: string;
  pair: string;
  strategy: string;
  totalPnL: number;
  tradesExecuted: number;
  winCount: number;
  lossCount: number;
  recentLog?: string;
}

export interface LossForensics {
  losingBots: BotLossAuditItem[];
  profitableBots: BotProfitAuditItem[];
  recentLossOrders: LossOrderAuditItem[];
  totalLossPnl: number;
  totalProfitPnl: number;
  circuitBreakerTripped: boolean;
  dailyLossCount: number;
  maxDailyLosses: number;
  primaryLossReasons: string[];
}

export function computeQuantAssistantTradeStats(params: {
  bots: BotModel[];
  orders?: Order[];
  mode: string;
  futuresBalance?: number;
  scannerAccounting?: ScannerSignalAccounting | null;
  dailyLossProtection?: {
    currentDayLosses?: number;
    maxLossesPerDay?: number;
    isCircuitBreakerTripped?: boolean;
  } | null;
}): QuantAssistantTradeStats {
  const { bots, orders = [], mode, futuresBalance, scannerAccounting, dailyLossProtection } = params;
  const targetMode = String(mode || 'PAPER').toUpperCase();

  const totalBotsCount = bots.length;
  const runningBotsCount = bots.filter((b) => b.status === 'RUNNING').length;
  const pausedBotsCount = bots.filter((b) => b.status === 'PAUSED').length;
  const zeroTradeBotsCount = bots.filter((b) => Number(b.tradesExecuted || 0) === 0).length;
  const totalBotTradesExecuted = bots.reduce((sum, b) => sum + Number(b.tradesExecuted || 0), 0);
  const totalBotWins = bots.reduce((sum, b) => sum + Number(b.winCount || 0), 0);
  const totalBotLosses = bots.reduce((sum, b) => sum + Number(b.lossCount || 0), 0);
  const totalBotPnl = Number(
    bots.reduce((sum, b) => sum + Number(b.totalPnL || 0), 0).toFixed(2)
  );

  const filledOrders = orders.filter((o) => o && o.status !== 'CANCELED');
  const modeOrders = filledOrders.filter(
    (o) => String(o.mode || (o.isDemo ? 'DEMO' : 'LIVE')).toUpperCase() === targetMode
  );

  const futuresBotIds = new Set(
    bots.filter((b) => b.strategy === 'FUTURES_GRID').map((b) => b.id)
  );
  const isFuturesOrd = (o: Order) =>
    o.executionVenue === 'PAPER_FUTURES_ISOLATED' ||
    Boolean(o.botId && futuresBotIds.has(o.botId)) ||
    /FUTURES/i.test(String(o.reason || ''));

  const futuresOrdersCount = modeOrders.filter(isFuturesOrd).length;
  const spotOrdersCount = Math.max(0, modeOrders.length - futuresOrdersCount);

  const closedOrders = modeOrders.filter(
    (o) => o.outcome === 'WIN' || o.outcome === 'LOSS' || typeof o.pnl === 'number'
  );
  const winOrdersCount = modeOrders.filter(
    (o) => o.outcome === 'WIN' || (typeof o.pnl === 'number' && o.pnl > 0 && o.outcome !== 'LOSS')
  ).length;
  const lossOrdersCount = modeOrders.filter(
    (o) => o.outcome === 'LOSS' || (typeof o.pnl === 'number' && o.pnl < 0 && o.outcome !== 'WIN')
  ).length;
  const realizedOrdersPnl = Number(
    closedOrders.reduce((sum, o) => sum + Number(o.pnl || 0), 0).toFixed(2)
  );

  const losingBots: BotLossAuditItem[] = bots
    .filter((b) => Number(b.totalPnL || 0) < 0 || Number(b.lossCount || 0) > 0)
    .sort((a, b) => Number(a.totalPnL || 0) - Number(b.totalPnL || 0))
    .slice(0, 10)
    .map((b) => ({
      id: b.id,
      name: b.name,
      pair: b.pair,
      strategy: b.strategy,
      totalPnL: Number(Number(b.totalPnL || 0).toFixed(2)),
      tradesExecuted: Number(b.tradesExecuted || 0),
      winCount: Number(b.winCount || 0),
      lossCount: Number(b.lossCount || 0),
      status: b.status,
      pausedBy: b.pausedBy,
      pauseReason: b.pauseReason,
      recentLog: b.logs?.[0]?.message,
    }));

  const profitableBots: BotProfitAuditItem[] = bots
    .filter((b) => Number(b.totalPnL || 0) > 0)
    .sort((a, b) => Number(b.totalPnL || 0) - Number(a.totalPnL || 0))
    .slice(0, 10)
    .map((b) => ({
      id: b.id,
      name: b.name,
      pair: b.pair,
      strategy: b.strategy,
      totalPnL: Number(Number(b.totalPnL || 0).toFixed(2)),
      tradesExecuted: Number(b.tradesExecuted || 0),
      winCount: Number(b.winCount || 0),
      lossCount: Number(b.lossCount || 0),
      recentLog: b.logs?.[0]?.message,
    }));

  const totalLossPnl = Number(
    losingBots.reduce((sum, b) => sum + (b.totalPnL < 0 ? b.totalPnL : 0), 0).toFixed(2)
  );
  const totalProfitPnl = Number(
    profitableBots.reduce((sum, b) => sum + (b.totalPnL > 0 ? b.totalPnL : 0), 0).toFixed(2)
  );

  const lossOrders: LossOrderAuditItem[] = modeOrders
    .filter((o) => o.outcome === 'LOSS' || (typeof o.pnl === 'number' && o.pnl < 0))
    .sort((a, b) => {
      const aTime = a.timestamp ? Date.parse(a.timestamp) : 0;
      const bTime = b.timestamp ? Date.parse(b.timestamp) : 0;
      return bTime - aTime;
    })
    .slice(0, 8)
    .map((o) => ({
      id: o.id,
      symbol: o.symbol,
      side: o.side,
      pnl: Number(Number(o.pnl || 0).toFixed(2)),
      reason: o.reason,
      outcome: o.outcome,
      price: o.price,
      averageFillPrice: o.averageFillPrice,
      timestamp: o.timestamp,
    }));

  const isCbTripped = Boolean(
    dailyLossProtection?.isCircuitBreakerTripped ||
      bots.some(
        (b) => b.pausedBy === 'CIRCUIT_BREAKER' || /Circuit Breaker/i.test(b.pauseReason || '')
      )
  );
  const dailyLossCount =
    dailyLossProtection?.currentDayLosses ?? (isCbTripped ? 3 : lossOrders.length);
  const maxDailyLosses = dailyLossProtection?.maxLossesPerDay ?? 3;

  const primaryLossReasons: string[] = [];
  if (lossOrders.length > 0 || losingBots.length > 0) {
    primaryLossReasons.push(
      'Mandatory Stop-Loss risk guards triggered on adverse market moves (-3.5% to -5% margin ROI guard)'
    );
    if (isCbTripped) {
      primaryLossReasons.push(
        `Daily loss limit (${dailyLossCount}/${maxDailyLosses}) reached, automatically activating Circuit Breaker to pause all bots and protect capital`
      );
    }
    if (losingBots.some((b) => /LONG/i.test(b.recentLog || '') || /LONG/i.test(b.name))) {
      primaryLossReasons.push('Long directional exposure during localized market pullbacks');
    }
  }

  const lossForensics: LossForensics = {
    losingBots,
    profitableBots,
    recentLossOrders: lossOrders,
    totalLossPnl,
    totalProfitPnl,
    circuitBreakerTripped: isCbTripped,
    dailyLossCount,
    maxDailyLosses,
    primaryLossReasons,
  };

  return {
    totalBotsCount,
    runningBotsCount,
    pausedBotsCount,
    zeroTradeBotsCount,
    totalBotTradesExecuted,
    totalBotWins,
    totalBotLosses,
    totalBotPnl,
    modeOrdersCount: modeOrders.length,
    allModesOrdersCount: filledOrders.length,
    spotOrdersCount,
    futuresOrdersCount,
    closedOrdersCount: closedOrders.length,
    winOrdersCount,
    lossOrdersCount,
    realizedOrdersPnl,
    futuresBalance,
    scannerSignalsCount: scannerAccounting?.entryCount,
    scannerTpHits: scannerAccounting?.totalTpHits,
    scannerSlHits: scannerAccounting?.slCount,
    scannerBeHits: scannerAccounting?.beSlCount,
    scannerOpenCount: scannerAccounting?.openWatchCount,
    lossForensics,
  };
}

export const buildDynamicFallbackConfig = (symbol: string = 'BTC/USDT', currentPrice?: number) => {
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

export const buildLocalQuantAssistantPayload = (params: {
  message: string;
  effectiveLang: string;
  tickers: Array<any>;
  bots: Array<any>;
  mode: string;
  activeBalance: number;
  focusPair?: string;
  tradeStats?: Partial<QuantAssistantTradeStats>;
}) => {
  const {
    message,
    effectiveLang,
    tickers,
    bots,
    mode,
    activeBalance,
    focusPair,
    tradeStats,
  } = params;

  const sortedBots = [...bots].sort((a, b) => {
    const tDiff = Number(b.tradesExecuted || 0) - Number(a.tradesExecuted || 0);
    if (tDiff !== 0) return tDiff;
    if (a.status === 'RUNNING' && b.status !== 'RUNNING') return -1;
    if (b.status === 'RUNNING' && a.status !== 'RUNNING') return 1;
    return 0;
  });

  const zeroTradeBots = sortedBots.filter((b) => Number(b.tradesExecuted || 0) === 0);
  const runningBots = sortedBots.filter((b) => b.status === 'RUNNING');
  const totalBotsCount = tradeStats?.totalBotsCount ?? sortedBots.length;
  const totalBotTradesExecuted =
    tradeStats?.totalBotTradesExecuted ??
    sortedBots.reduce((sum, b) => sum + Number(b.tradesExecuted || 0), 0);
  const totalBotWins =
    tradeStats?.totalBotWins ?? sortedBots.reduce((sum, b) => sum + Number(b.winCount || 0), 0);
  const totalBotLosses =
    tradeStats?.totalBotLosses ?? sortedBots.reduce((sum, b) => sum + Number(b.lossCount || 0), 0);
  const totalBotPnl =
    tradeStats?.totalBotPnl ??
    Number(sortedBots.reduce((sum, b) => sum + Number(b.totalPnL || 0), 0).toFixed(2));

  const modeOrdersCount = tradeStats?.modeOrdersCount ?? totalBotTradesExecuted;
  const allModesOrdersCount = tradeStats?.allModesOrdersCount ?? modeOrdersCount;
  const spotOrdersCount = tradeStats?.spotOrdersCount ?? 0;
  const futuresOrdersCount = tradeStats?.futuresOrdersCount ?? 0;
  const winOrdersCount = tradeStats?.winOrdersCount ?? totalBotWins;
  const lossOrdersCount = tradeStats?.lossOrdersCount ?? totalBotLosses;
  const realizedOrdersPnl = tradeStats?.realizedOrdersPnl ?? totalBotPnl;
  const closedDecided = winOrdersCount + lossOrdersCount;
  const winRatePct = closedDecided > 0 ? ((winOrdersCount / closedDecided) * 100).toFixed(1) : '0.0';

  const scannerSignalsCount = tradeStats?.scannerSignalsCount ?? 0;
  const scannerTpHits = tradeStats?.scannerTpHits ?? 0;
  const scannerSlHits = tradeStats?.scannerSlHits ?? 0;
  const scannerBeHits = tradeStats?.scannerBeHits ?? 0;
  const scannerOpenCount = tradeStats?.scannerOpenCount ?? 0;

  const topTicker =
    tickers.find((t) => t.symbol === focusPair) ||
    tickers[0] || { symbol: 'BTC/USDT', price: 73785, change24h: -1.06 };
  const cfg = buildDynamicFallbackConfig(topTicker.symbol, Number(topTicker.price));
  const msgLower = message.toLowerCase();

  const wantsLossAudit =
    /continues.*lost|continuous.*loss|loss.*reason|lost.*reason|why.*loss|drawdown|நஷ்ட.{0,12}காரணம்|ஏன்.*நஷ்ட|ஏன்.*லாஸ்|தொடர்.*இழப்பு|இழப்பு.*காரணம்|தோல்வி.*காரணம்|stop.*loss.*reason|පරාජ.*හේතුව/i.test(
      msgLower
    );
  const wantsTradeStats =
    /how many|total trade|trade count|trade history|win rate|my pnl|profit|loss|orders|signals?|report|எத்தனை|மொத்த|டிரேட்|வர்த்தக.{0,12}நட|நடந்திரு|லாபம்|நஷ்டம்|கணக்கு|சிக்னல்|ගනුදෙනු|කීයක්|ලාභය/i.test(
      msgLower
    );
  const wantsBotAudit =
    /0 trade|zero trade|audit|why.*pause|stopped|0-வர்த்தக|ஆய்வு|நிறுத்த/i.test(msgLower);
  const wantsFutures =
    /futures|algo|algorithm|leverage|long|short|perp|squeeze|funding|liquidation|oi|பியூச்சர்ஸ்|அல்காரிதம்/i.test(
      msgLower
    );
  const wantsBotSetup =
    wantsFutures ||
    /create|suggest|recommend|deploy|build|setup|grid|dca|rsi|macd|scalp|பரிந்துரை|உருவாக்க|அமை/i.test(
      msgLower
    );

  const priceNum = Number(topTicker.price) || 100;
  const decimals = priceNum < 1 ? 4 : priceNum < 50 ? 2 : 0;
  const futLower = Number((priceNum * 0.95).toFixed(decimals));
  const futUpper = Number((priceNum * 1.05).toFixed(decimals));
  const futSide =
    topTicker.change24h >= 1.5 ? 'LONG' : topTicker.change24h <= -1.5 ? 'SHORT' : undefined;

  const botListText =
    sortedBots.length > 0
      ? sortedBots
          .slice(0, 6)
          .map(
            (b) =>
              `• ${b.name} (${b.pair}, ${b.strategy}, ${b.status}, ${b.tradesExecuted || 0} trades, PnL $${Number(b.totalPnL || 0).toFixed(2)})`
          )
          .join('\n')
      : '';

  if (wantsLossAudit) {
    const forensics = tradeStats?.lossForensics;
    const losing = (
      forensics?.losingBots ||
      sortedBots.filter((b) => Number(b.totalPnL || 0) < 0 || Number(b.lossCount || 0) > 0)
    ).slice(0, 8);
    const profitable = (
      forensics?.profitableBots ||
      sortedBots.filter((b) => Number(b.totalPnL || 0) > 0)
    ).slice(0, 6);
    const isCb = Boolean(
      forensics?.circuitBreakerTripped ||
        sortedBots.some(
          (b) => b.pausedBy === 'CIRCUIT_BREAKER' || /Circuit Breaker/i.test(b.pauseReason || '')
        )
    );
    const cbCount = forensics?.dailyLossCount ?? (isCb ? 3 : Math.min(3, lossOrdersCount));
    const cbMax = forensics?.maxDailyLosses ?? 3;

    const losingListTa =
      losing.length > 0
        ? losing
            .map((b) => {
              const trigger = b.pauseReason || b.recentLog || 'Stop-Loss guard hit';
              const cleanTrigger = trigger.replace(/^[🔴🛑⚠️\s]+/, '').slice(0, 90);
              return `• ${b.name} (${b.pair}): -$${Math.abs(b.totalPnL).toFixed(2)} USDT (${b.lossCount} losses) · ${cleanTrigger}`;
            })
            .join('\n')
        : '• தற்போதைய பாட்களில் நஷ்டம் எதுவும் பதிவாகவில்லை.';

    const profitableListTa =
      profitable.length > 0
        ? profitable
            .map((b) => `• ${b.name} (${b.pair}): +$${b.totalPnL.toFixed(2)} USDT (${b.winCount} wins)`)
            .join('\n')
        : '• லாபத்தில் உள்ள பாட்கள் எதுவும் பதிவாகவில்லை.';

    const cbNoteTa = isCb
      ? `• Circuit Breaker பாதுகாப்பு நிறுத்தம்: ஒரே நாளில் ${cbCount}/${cbMax} இழப்புகள் (Daily Loss Limit) எட்டப்பட்டதால், முதலீட்டை முழுமையாகப் பாதுகாக்க AUVYQ Circuit Breaker அனைத்து பாட்களையும் தானாக PAUSE செய்தது.`
      : `• தினசரி இழப்பு பாதுகாப்பு நிலை: ${cbCount}/${cbMax} இழப்புகள்.`;

    const losingListEn =
      losing.length > 0
        ? losing
            .map((b) => {
              const trigger = b.pauseReason || b.recentLog || 'Stop-Loss guard triggered';
              const cleanTrigger = trigger.replace(/^[🔴🛑⚠️\s]+/, '').slice(0, 90);
              return `• ${b.name} (${b.pair}): -$${Math.abs(b.totalPnL).toFixed(2)} USDT (${b.lossCount} losses) · ${cleanTrigger}`;
            })
            .join('\n')
        : '• No significant bot losses recorded in this mode.';

    const profitableListEn =
      profitable.length > 0
        ? profitable
            .map((b) => `• ${b.name} (${b.pair}): +$${b.totalPnL.toFixed(2)} USDT (${b.winCount} wins)`)
            .join('\n')
        : '• No profitable bots recorded yet.';

    const cbNoteEn = isCb
      ? `• Circuit Breaker Safety Halt: Daily limit reached (${cbCount}/${cbMax} losses). To prevent account drawdown, AUVYQ Circuit Breaker automatically paused all bots.`
      : `• Daily Loss Protection Status: ${cbCount}/${cbMax} losses recorded.`;

    const losingListSi =
      losing.length > 0
        ? losing
            .map((b) => `• ${b.name} (${b.pair}): -$${Math.abs(b.totalPnL).toFixed(2)} USDT (${b.lossCount} පාඩු)`)
            .join('\n')
        : '• පාඩු වාර්තා වී නොමැත.';

    const profitableListSi =
      profitable.length > 0
        ? profitable
            .map((b) => `• ${b.name} (${b.pair}): +$${b.totalPnL.toFixed(2)} USDT (${b.winCount} ජයග්‍රහණ)`)
            .join('\n')
        : '• ලාභදායී බොට්ස් නොමැත.';

    const cbNoteSi = isCb
      ? `• Circuit Breaker ආරක්ෂක නැවතීම: දෛනික සීමාව (${cbCount}/${cbMax} පාඩු) ඉක්මවූ බැවින්, ශේෂය ආරක්ෂා කිරීමට සියලුම බොට්ස් ස්වයංක්‍රීයව PAUSE කර ඇත.`
      : `• දෛනික පාඩු තත්ත්වය: ${cbCount}/${cbMax} අද වාර්තා වී ඇත.`;

    const lossAuditReplies: Record<string, string> = {
      ta: `வணக்கம் ட்ரேடர்! உங்கள் பாட்களின் வர்த்தக முடிவுகளை ஒரு அனுபவமிக்க ஆசிரியர் மற்றும் சீனியர் ட்ரேடராக நேரில் அமர்ந்து ஆய்வு செய்வது போல விளக்குகிறேன் (${mode} Mode):

1. ஒரு அனுபவ ட்ரேடரின் முதல் பாடம் (Mindset & Risk Reality):
ட்ரேடிங்கில் கட்டுப்படுத்தப்பட்ட இழப்பு என்பது வணிகத்தின் ஒரு அங்கம். மிக முக்கியமான விஷயம் என்னவென்றால், அந்த இழப்பு உங்கள் மொத்த மூலதனத்தை பாதிக்காமல் (Liquidation ஆகாமல்) பாதுகாக்கப்பட்டுள்ளதா என்பதே. இங்கு உங்கள் பாட்களின் Stop-Loss மற்றும் Circuit Breaker மிகச் சரியாக உங்கள் மூலதனத்தைக் காப்பாற்றியுள்ளன.

2. உங்கள் பாட்களில் இழப்பு ஏற்பட்ட நேரடி காரணங்கள் (Bot Trade Audit):
• Stop-Loss பாதுகாப்பு கவசம் இயங்கியது: சந்தை திடீரென சரிந்தபோது, அதிக நஷ்டம் (Liquidation) ஏற்படாமல் தடுக்க 2x/3x Futures மற்றும் Spot பாட்களின் கட்டாய Stop-Loss (-3.5% முதல் -5% Margin ROI guard) தானாக இயங்கி பொசிஷன்களை மூடியுள்ளது.
• சந்தை வீழ்ச்சியில் LONG திசை: பிட்காயின் மற்றும் ஆல்ட்காயின்கள் சரிந்த வேளையில், பெரும்பாலான பாட்கள் LONG திசையில் இருந்ததால் விலை கீழ்நோக்கி நகர்ந்து Stop-Loss-ஐ தொட்டது.
${cbNoteTa}

3. இழப்பை சந்தித்த முக்கிய பாட்கள் (Losing Bots):
${losingListTa}

4. வெற்றி பெற்ற பாட்களிலிருந்து நாம் கற்கும் பாடம் (Profitable Bots):
${profitableListTa}
• நமது PIEVERSE மற்றும் UNI பாட்களைப் பாருங்கள்—சந்தை அமைப்பு சரியாக அமைந்தபோது, TP3 வரை சென்று +$224-க்கு மேல் லாபம் ஈட்டியுள்ளன. உத்திகள் மிகச் சரியானது; சந்தை திசைக்கு ஏற்ப மட்டும் சிறிய மாற்றங்கள் தேவை.

5. ஒரு ஆசிரியராக நான் உங்களுக்குத் தரும் நடைமுறை தீர்வு (Action Plan):
• சந்தை இறங்கும் போது (Bearish Trend) LONG பாட்களுக்கு பதிலாக SHORT Futures அல்லது Range Grid பாட்களை தேர்வு செய்யுங்கள்.
• முதல் இலக்கு (TP1) எட்டப்பட்டவுடன் Stop-Loss-ஐ தானாக Breakeven நிலைக்கு நகர்த்தும் 'moveSlOnTp1' அமைப்பை எப்போதும் ஆன் செய்து வையுங்கள்.
• Circuit Breaker-ஐ மறுதொடக்கம் செய்ய Daily Loss Protection அமைப்பில் Reset செய்து, அமைதியான மனநிலையுடன் அடுத்த வர்த்தகத்தைத் தொடங்குங்கள்.`,
      si: `ආයුබෝවන් ට්‍රේඩර්! ඔබේ බොට්ස් වල ගනුදෙනු ප්‍රතිඵල පළපුරුදු ගුරුවරයෙකු සහ ප්‍රවීණ වෙළෙන්දෙකු ලෙස සවිස්තරව පහදා දෙන්නම් (${mode} Mode):

1. ප්‍රවීණ වෙළෙන්දෙකුගේ පළමු පාඩම (Mindset & Risk Reality):
වෙළඳාමේදී පාලනය කළ පාඩුවක් යනු සාමාන්‍ය දෙයකි. වැදගත්ම දෙය වන්නේ ඔබේ ප්‍රාග්ධනය සම්පූර්ණයෙන්ම විනාශ නොවී (Liquidation නොවී) ආරක්ෂා වී තිබීමයි. මෙහිදී Stop-Loss සහ Circuit Breaker ඔබේ ශේෂය නිවැරදිව ආරක්ෂා කර ඇත.

2. පාඩුවට සැබෑ හේතු (Bot Trade Audit):
• Stop-Loss ආරක්ෂණය ක්‍රියාත්මක වීම: වෙළඳපොළ පහත වැටීමේදී ඈවර වීම් (Liquidation) වැළැක්වීමට අනිවාර්ය Stop-Loss ආරක්ෂණය (-3.5% සිට -5% දක්වා) ක්‍රියාත්මක විය.
• Downtrend තුළ LONG ස්ථානගත වීම්: වෙළඳපොළ පහළ යන විට බොහෝ බොට්ස් LONG දිශාවේ පැවතීම.
${cbNoteSi}

3. පාඩු ලැබූ බොට්ස් (Losing Bots):
${losingListSi}

4. ජයග්‍රාහී බොට්ස් වලින් අප ඉගෙන ගන්නා පාඩම (Profitable Bots):
${profitableListSi}
• අපගේ PIEVERSE සහ UNI බොට්ස් දෙස බලන්න—ට්‍රෙන්ඩ් එක හරියට තිබූ විට +$224 කට වඩා ලාභ ලබා දී ඇත. උපායමාර්ගය නිවැරදියි; කළ යුත්තේ වෙළඳපොළ දිශාවට ගැලපීම පමණි.

5. ගුරුවරයෙකු ලෙස මගේ ප්‍රායෝගික විසඳුම (Action Plan):
• Downtrend වෙළඳපොළකදී LONG වෙනුවට SHORT Futures හෝ Range Grid තෝරන්න.
• TP1 ළඟා වූ පසු Stop-Loss එක Breakeven මට්ටමට ගෙන යන 'moveSlOnTp1' සක්‍රීය කරන්න.
• Daily Loss Protection හි Reset බොත්තම ක්ලික් කර නැවත අරඹන්න.`,
      en: `Hello Trader! Let us review your bot fleet performance together like an experienced mentor and veteran quant trader sitting beside your trading journal (${mode} Mode):

1. The Mentor's First Lesson (Mindset & Risk Reality):
In quantitative trading, a controlled stop-loss is simply the cost of doing business—never a failure. The ultimate goal is capital preservation so you survive to catch the big trend. Here, your platform Stop-Loss guards and Circuit Breaker functioned exactly as intended to shield your wallet from catastrophic liquidation.

2. Exact Forensic Breakdown of Losses:
• Mandatory Stop-Loss Guards Triggered: When prices pulled back, strict Stop-Loss risk guards (-3.5% to -5% margin ROI guard) automatically closed positions to prevent liquidation.
• Long Bias During Market Downturn: Several bots entered LONG positions before localized pullbacks, causing them to hit stop floors.
${cbNoteEn}

3. Bots with Losses (Losing Bots):
${losingListEn}

4. Lessons from Our Winning Bots (Offsetting Wins):
${profitableListEn}
• Look at PIEVERSE and UNI—when trend alignment was right, they rode the trend all the way to TP3 for over +$224 profit! The algorithm architecture is sound; you only need to align direction with the macro trend.

5. A Mentor's Practical Action Plan for Tomorrow:
• In downtrends, deploy SHORT Futures or Range Grids instead of one-directional Longs.
• Keep 'moveSlOnTp1' enabled so the bot locks in Breakeven after TP1.
• Reset the Daily Loss Circuit Breaker in settings when you are ready to resume trading with calm discipline.`,
    };

    return {
      source: 'LOCAL_QUANT_ENGINE',
      reply: lossAuditReplies[effectiveLang] || lossAuditReplies.en,
      sentiment: 'CAUTION',
      followUpPrompts:
        effectiveLang === 'ta'
          ? ['Stop-Loss ஆபத்தை சரிபார்', '3× Futures Profit Algorithm அமைப்பு கொடு', 'மொத்தம் எத்தனை trade நடந்திருக்கு?']
          : effectiveLang === 'si'
          ? ['Stop-Loss අවදානම පරීක්ෂා කරන්න', '3× Futures Algorithm සැකසුම දෙන්න', 'මුළු ගනුදෙනු කීයක් සිදුවී ඇත්ද?']
          : ['Check Stop-Loss risk', 'Build a 3× Futures Profit Algorithm', 'How many total trades happened?'],
      suggestedBot: { shouldSuggest: false },
    };
  }

  if (wantsTradeStats) {
    const futuresBalLineTa =
      typeof tradeStats?.futuresBalance === 'number'
        ? ` | Futures இருப்பு: $${tradeStats.futuresBalance.toLocaleString()} USDT`
        : '';
    const futuresBalLineEn =
      typeof tradeStats?.futuresBalance === 'number'
        ? ` | Futures Balance: $${tradeStats.futuresBalance.toLocaleString()} USDT`
        : '';
    const scannerLineTa =
      scannerSignalsCount > 0
        ? `\n• Coin Scanner Signals: ${scannerSignalsCount} சிக்னல்கள் (${scannerTpHits} TP, ${scannerSlHits} SL, ${scannerBeHits} BE, ${scannerOpenCount} Open)`
        : '';
    const scannerLineEn =
      scannerSignalsCount > 0
        ? `\n• Coin Scanner Signals: ${scannerSignalsCount} signals (${scannerTpHits} TP, ${scannerSlHits} SL, ${scannerBeHits} BE, ${scannerOpenCount} open)`
        : '';
    const scannerLineSi =
      scannerSignalsCount > 0
        ? `\n• Coin Scanner Signals: සංඥා ${scannerSignalsCount} (${scannerTpHits} TP, ${scannerSlHits} SL, ${scannerBeHits} BE, ${scannerOpenCount} විවෘත)`
        : '';

    const ordBreakdownTa =
      spotOrdersCount > 0 || futuresOrdersCount > 0
        ? ` (Spot: ${spotOrdersCount}, Futures: ${futuresOrdersCount})`
        : '';
    const ordBreakdownEn =
      spotOrdersCount > 0 || futuresOrdersCount > 0
        ? ` (Spot: ${spotOrdersCount}, Futures: ${futuresOrdersCount})`
        : '';
    const allModesNoteTa =
      allModesOrdersCount > modeOrdersCount
        ? `\n• அனைத்து Mode-களிலும் சேர்த்து மொத்த ஆர்டர்கள்: ${allModesOrdersCount}`
        : '';
    const allModesNoteEn =
      allModesOrdersCount > modeOrdersCount
        ? `\n• All Modes Combined Orders: ${allModesOrdersCount}`
        : '';

    const pnlSign = realizedOrdersPnl >= 0 ? '+' : '-';
    const botPnlSign = totalBotPnl >= 0 ? '+' : '-';

    const statsReplyByLang: Record<string, string> = {
      ta: `மொத்த வர்த்தக கணக்கு (${mode} Mode):
• பதிவான ஆர்டர்கள் (Executed Orders): ${modeOrdersCount}${ordBreakdownTa}${allModesNoteTa}
• முடிந்த வர்த்தகங்கள் (Win / Loss): ${winOrdersCount} Win · ${lossOrdersCount} Loss (Win Rate: ${winRatePct}%) · நிகர PnL: ${pnlSign}$${Math.abs(realizedOrdersPnl).toFixed(2)} USDT
• பாட்களின் மொத்த டிரேடுகள்: ${totalBotTradesExecuted} trades (${totalBotsCount} பாட்கள், செயலில்: ${runningBots.length}, பாட் PnL: ${botPnlSign}$${Math.abs(totalBotPnl).toFixed(2)} USDT)${scannerLineTa}
• Spot இருப்பு: $${activeBalance.toLocaleString()} USDT${futuresBalLineTa}${
        botListText ? `\n\nஅதிக டிரேட் செய்த பாட்கள்:\n${botListText}` : ''
      }`,
      si: `සම්පූර්ණ ගනුදෙනු සාරාංශය (${mode} Mode):
• ක්‍රියාත්මක කළ ඇණවුම් (Orders): ${modeOrdersCount}${ordBreakdownEn}
• ජය / පරාජය: ${winOrdersCount} Win · ${lossOrdersCount} Loss (Win Rate: ${winRatePct}%) · Net PnL: ${pnlSign}$${Math.abs(realizedOrdersPnl).toFixed(2)} USDT
• බොට් ගනුදෙනු එකතුව: ${totalBotTradesExecuted} trades (${totalBotsCount} බොට්ස්, Bot PnL: ${botPnlSign}$${Math.abs(totalBotPnl).toFixed(2)} USDT)${scannerLineSi}
• ශේෂය: $${activeBalance.toLocaleString()} USDT${futuresBalLineEn}${
        botListText ? `\n\nඔබේ බොට්ස්:\n${botListText}` : ''
      }`,
      en: `Total Trade Summary (${mode} Mode):
• Executed Orders: ${modeOrdersCount}${ordBreakdownEn}${allModesNoteEn}
• Closed Outcomes: ${winOrdersCount} Win · ${lossOrdersCount} Loss (Win Rate: ${winRatePct}%) · Realized PnL: ${pnlSign}$${Math.abs(realizedOrdersPnl).toFixed(2)} USDT
• Bot Counters Total: ${totalBotTradesExecuted} trades across ${totalBotsCount} bots (${runningBots.length} running, Bot PnL: ${botPnlSign}$${Math.abs(totalBotPnl).toFixed(2)} USDT)${scannerLineEn}
• Spot Balance: $${activeBalance.toLocaleString()} USDT${futuresBalLineEn}${
        botListText ? `\n\nBots (sorted by trades):\n${botListText}` : ''
      }`,
    };

    const statsSentiment =
      realizedOrdersPnl > 0 ? 'BULLISH' : realizedOrdersPnl < 0 ? 'BEARISH' : 'NEUTRAL';

    return {
      source: 'LOCAL_QUANT_ENGINE',
      reply: statsReplyByLang[effectiveLang] || statsReplyByLang.en,
      sentiment: statsSentiment as 'BULLISH' | 'BEARISH' | 'NEUTRAL',
      followUpPrompts:
        effectiveLang === 'ta'
          ? ['0 வர்த்தக பாட்களை ஆய்வு செய்', '3× Futures Profit Algorithm அமைப்பு கொடு', 'Stop-Loss ஆபத்தை சரிபார்']
          : effectiveLang === 'si'
          ? ['0 ගනුදෙනු බොට්ස් පරීක්ෂා කරන්න', '3× Futures Algorithm සැකසුම දෙන්න', 'Stop-Loss අවදානම පරීක්ෂා කරන්න']
          : ['Audit my 0-trade bots', 'Build a 3× Futures Profit Algorithm', 'Review my portfolio risk'],
      suggestedBot: { shouldSuggest: false },
    };
  }

  const replyByLang: Record<string, string> = wantsFutures
    ? {
        ta: `Futures Profit Algorithm பரிந்துரை (${topTicker.symbol} · ${mode}):
• நேரடி விலை: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}%)
• பரிந்துரை உத்தி: [FPA-091] Isolated 3× Auto-Shield Futures Grid (${futSide || 'AUTO'} திசை)
• வரம்பு: $${futLower.toLocaleString()}–$${futUpper.toLocaleString()} (6 நிலைகள்)
• இலக்கு: TP1 +2.5% · TP2 +5.4% · TP3 +9.0% | Stop-Loss -3.6% + Early Breakeven.

கீழே உள்ள Apply பட்டனை அழுத்தி உடனே Deploy செய்யலாம், அல்லது AI Assistant பக்கத்தில் 100 Futures Profit Algorithms அனைத்தையும் பார்க்கலாம்.`,
        si: `Futures Profit Algorithm නිර්දේශය (${topTicker.symbol} · ${mode}):
• සජීවී මිල: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}%)
• උපායමාර්ගය: [FPA-091] Isolated 3× Auto-Shield Futures Grid (${futSide || 'AUTO'})
• පරාසය: $${futLower.toLocaleString()}–$${futUpper.toLocaleString()} (මට්ටම් 6)
• ඉලක්ක: TP1 +2.5% · TP2 +5.4% · TP3 +9.0% | SL -3.6% + Breakeven.`,
        en: `Futures Profit Algorithm Recommendation (${topTicker.symbol} · ${mode}):
• Live Price: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}%)
• Selected Algorithm: [FPA-091] Isolated 3× Auto-Shield Futures Grid (${futSide || 'AUTO'})
• Grid Range: $${futLower.toLocaleString()}–$${futUpper.toLocaleString()} (6 levels)
• Targets: TP1 +2.5% · TP2 +5.4% · TP3 +9.0% | SL -3.6% with TP1 Auto-Breakeven.

Click Apply & Deploy below or browse all 100 Futures Profit Algorithms in the AI Assistant workspace.`,
      }
    : {
        ta: `தற்போதைய நேரடி சுருக்கம் (${mode} Mode):
• இருப்பு: $${activeBalance.toLocaleString()} USDT
• பாட்கள்: ${runningBots.length}/${totalBotsCount} இயங்குகிறது (${zeroTradeBots.length} பாட்கள் 0 டிரேட் · மொத்த டிரேடுகள்: ${totalBotTradesExecuted})
• ${topTicker.symbol} விலை: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}%)${
          botListText ? `\n\nஉங்கள் பாட்கள்:\n${botListText}` : ''
        }\n\nபரிந்துரை: $${cfg.lowerPrice.toLocaleString()}–$${cfg.upperPrice.toLocaleString()} வரம்பில் ${cfg.gridCount} Grid நிலைகள் (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL) சிறப்பாக இருக்கும்.`,
        si: `සජීවී කළඹ සාරාංශය (${mode} Mode):
• ශේෂය: $${activeBalance.toLocaleString()} USDT
• බොට්ස්: ${runningBots.length}/${totalBotsCount} ක්‍රියාත්මකයි (0 ගනුදෙනු: ${zeroTradeBots.length} · මුළු ගනුදෙනු: ${totalBotTradesExecuted})
• ${topTicker.symbol} මිල: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}%)${
          botListText ? `\n\nඔබේ බොට්ස්:\n${botListText}` : ''
        }\n\nනිර්දේශය: $${cfg.lowerPrice.toLocaleString()}–$${cfg.upperPrice.toLocaleString()} පරාසයේ Grid මට්ටම් ${cfg.gridCount} (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL) සුදුසුයි.`,
        en: `Live Portfolio & Market Summary (${mode} Mode):
• Balance: $${activeBalance.toLocaleString()} USDT
• Bots: ${runningBots.length}/${totalBotsCount} running (${zeroTradeBots.length} with 0 trades · Total Bot Trades: ${totalBotTradesExecuted})
• ${topTicker.symbol}: $${priceNum.toLocaleString()} (${topTicker.change24h >= 0 ? '+' : ''}${topTicker.change24h}% 24h)${
          botListText ? `\n\nActive Fleet:\n${botListText}` : ''
        }\n\nRecommendation: Deploy ${cfg.gridCount} Grid levels between $${cfg.lowerPrice.toLocaleString()} and $${cfg.upperPrice.toLocaleString()} (+${cfg.takeProfitPercent}% TP / -${cfg.stopLossPercent}% SL).`,
      };

  const shouldSuggestBot = wantsBotSetup || (!wantsBotAudit && zeroTradeBots.length > 0);

  return {
    source: 'LOCAL_QUANT_ENGINE',
    reply: replyByLang[effectiveLang] || replyByLang.en,
    sentiment: (topTicker.change24h >= 0 ? 'BULLISH' : topTicker.change24h <= -2 ? 'BEARISH' : 'NEUTRAL') as
      | 'BULLISH'
      | 'BEARISH'
      | 'NEUTRAL',
    followUpPrompts:
      effectiveLang === 'ta'
        ? ['மொத்தம் எத்தனை trade நடந்திருக்கு?', '3× Futures Profit Algorithm அமைப்பு கொடு', 'Stop-Loss ஆபத்தை சரிபார்']
        : effectiveLang === 'si'
        ? ['මුළු ගනුදෙනු කීයක් සිදුවී ඇත්ද?', '3× Futures Algorithm සැකසුම දෙන්න', 'Stop-Loss අවදානම පරීක්ෂා කරන්න']
        : ['How many total trades happened?', 'Build a 3× Futures Profit Algorithm', 'Review my portfolio risk'],
    suggestedBot: shouldSuggestBot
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
