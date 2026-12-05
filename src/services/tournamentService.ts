import {
  BotModel,
  Mode,
  Order,
  RankedTournamentEntry,
  TournamentEntryRecord,
  TournamentMarketScope,
  TournamentScoringMetric,
  TournamentStatus,
  TournamentTradingType,
} from '../types/trading';

export interface TournamentPresetTemplate {
  id: string;
  titleEn: string;
  titleTa: string;
  descriptionEn: string;
  descriptionTa: string;
  mode: Mode;
  marketScope: TournamentMarketScope;
  tradingType: TournamentTradingType;
  scoringMetric: TournamentScoringMetric;
  durationHours: number;
  prizeLabel: string;
  minTradesToQualify: number;
  maxParticipants: number;
}

export const TOURNAMENT_PRESETS: TournamentPresetTemplate[] = [
  {
    id: 'crypto-spot-manual-24h',
    titleEn: '24H Crypto Spot Manual Sprint',
    titleTa: '24 மணிநேர Crypto Spot Manual போட்டி',
    descriptionEn:
      'Professional Spot manual trading competition. Zero bots allowed — highest ROI % takes the prize pool.',
    descriptionTa:
      'நவீன Spot Manual வர்த்தகப் போட்டி. Bot-கள் கிடையாது — அதிக ROI % பெறுபவர் பரிசை வெல்வார்.',
    mode: 'PAPER',
    marketScope: 'SPOT',
    tradingType: 'MANUAL_ONLY',
    scoringMetric: 'ROI_PCT',
    durationHours: 24,
    prizeLabel: '500 USDT Prize Pool + Pro Badge',
    minTradesToQualify: 1,
    maxParticipants: 100,
  },
  {
    id: 'forex-binary-otc-cup',
    titleEn: 'Forex & Binary OTC Grand Prix',
    titleTa: 'Forex & Binary OTC பிராண்ட் கிராண்ட் பிரிக்ஸ்',
    descriptionEn:
      'High-volatility Forex & Binary OTC platform trading tournament scored by Net Realized Profit ($).',
    descriptionTa:
      'அதிக ஏற்ற இறக்கமுள்ள Forex & Binary OTC தள வர்த்தகப் போட்டி. அதிக நிகர லாபம் ($) பெறுபவர் வெற்றியாளர்.',
    mode: 'PAPER',
    marketScope: 'FOREX',
    tradingType: 'MANUAL_ONLY',
    scoringMetric: 'NET_PNL',
    durationHours: 72,
    prizeLabel: '1,500 USDT Prize Pool + VIP Trophy',
    minTradesToQualify: 2,
    maxParticipants: 150,
  },
  {
    id: 'local-shares-currencies-cup',
    titleEn: 'Local Share Market & Currencies Cup',
    titleTa: 'உள்ளூர் பங்குச்சந்தை & நாணயங்கள் கோப்பை',
    descriptionEn:
      'Macro currency pairs and Local Share Market precision trading challenge ranked by Win Rate %.',
    descriptionTa:
      'நாணய ஜோடிகள் மற்றும் உள்ளூர் பங்குச்சந்தை துல்லிய வர்த்தகப் போட்டி (Win Rate % அடிப்படையிலானது).',
    mode: 'PAPER',
    marketScope: 'CURRENCIES',
    tradingType: 'MANUAL_ONLY',
    scoringMetric: 'WIN_RATE',
    durationHours: 48,
    prizeLabel: '800 USDT Prize Pool + Expert Badge',
    minTradesToQualify: 3,
    maxParticipants: 120,
  },
  {
    id: 'futures-bot-championship',
    titleEn: 'Weekly Futures Bot Championship',
    titleTa: 'வாராந்திர Futures Bot சாம்பியன்ஷிப்',
    descriptionEn:
      '7-day Crypto Futures Perpetual automated bot battle scored by Net PnL ($) with referral bonus rewards.',
    descriptionTa:
      '7 நாட்கள் Crypto Futures Bot போட்டி. அதிக நிகர லாபம் ($) பெறுபவர் மற்றும் Referral சலுகைகள்.',
    mode: 'PAPER',
    marketScope: 'FUTURES',
    tradingType: 'BOT_ONLY',
    scoringMetric: 'NET_PNL',
    durationHours: 168,
    prizeLabel: '2,500 USDT Prize Pool + Pro Trophy',
    minTradesToQualify: 3,
    maxParticipants: 200,
  },
];

export interface TraderBaselineSnapshot {
  baselineRealizedPnl: number;
  baselineTradesCount: number;
  baselineWinCount: number;
  baselineLossCount: number;
  capitalBase: number;
  activeBotsCount: number;
  bestPair: string;
}

export interface TraderTournamentLiveMetrics {
  realizedPnl: number;
  roiPercent: number;
  winRate: number;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  activeBotsCount: number;
  bestPair: string;
}

function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  const r = Math.round(val * 100) / 100;
  return Object.is(r, -0) || Math.abs(r) < 0.005 ? 0 : r;
}

export function isBotInMarketScope(bot: BotModel, marketScope: TournamentMarketScope): boolean {
  if (marketScope === 'ALL') return true;
  const isFutures = bot.strategy === 'FUTURES_GRID';
  if (marketScope === 'FUTURES') return isFutures;
  if (marketScope === 'SPOT') return !isFutures;
  // For specialized markets (Forex, Binary OTC, Currencies, Local Shares), allow bots running on matching symbols
  const sym = (bot.pair || '').toUpperCase();
  if (marketScope === 'FOREX') return sym.includes('EUR') || sym.includes('GBP') || sym.includes('USD') || sym.includes('JPY') || sym.includes('AUD');
  if (marketScope === 'BINARY_OTC') return sym.includes('OTC') || sym.includes('EUR') || sym.includes('GBP');
  if (marketScope === 'CURRENCIES') return sym.includes('USD') || sym.includes('EUR') || sym.includes('LKR') || sym.includes('INR');
  if (marketScope === 'LOCAL_SHARES') return sym.includes('AAPL') || sym.includes('TSLA') || sym.includes('RELIANCE') || sym.includes('JKH');
  return true;
}

function aggregateModeBots(
  bots: readonly BotModel[],
  mode: Mode,
  marketScope: TournamentMarketScope
): {
  realizedPnl: number;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  activeBotsCount: number;
  allocatedCapital: number;
  bestPair: string;
} {
  let realizedCents = 0;
  let tradesCount = 0;
  let winCount = 0;
  let lossCount = 0;
  let activeBotsCount = 0;
  let allocatedCapital = 0;
  let bestPair = '';
  let bestPairPnl = -Infinity;

  for (const bot of bots) {
    if (!bot) continue;
    const botMode: Mode = bot.mode || 'PAPER';
    if (botMode !== mode) continue;
    if (!isBotInMarketScope(bot, marketScope)) continue;

    const pnl = Number.isFinite(Number(bot.totalPnL)) ? Number(bot.totalPnL) : 0;
    realizedCents += Math.round(pnl * 100);
    tradesCount += Math.max(0, Math.round(Number(bot.tradesExecuted) || 0));
    winCount += Math.max(0, Math.round(Number(bot.winCount) || 0));
    lossCount += Math.max(0, Math.round(Number(bot.lossCount) || 0));

    if (bot.status === 'RUNNING') {
      activeBotsCount += 1;
      allocatedCapital += Math.max(0, Number(bot.config?.investmentAmount) || 0);
    }

    if (pnl > bestPairPnl && bot.pair) {
      bestPairPnl = pnl;
      bestPair = bot.pair;
    }
  }

  return {
    realizedPnl: round2(realizedCents / 100),
    tradesCount,
    winCount,
    lossCount,
    activeBotsCount,
    allocatedCapital: round2(allocatedCapital),
    bestPair: bestPair.slice(0, 32),
  };
}

function aggregateManualOrdersSinceJoin(
  orders: readonly Order[],
  mode: Mode,
  joinedMs: number
): {
  realizedPnl: number;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  bestPair: string;
} {
  if (!Array.isArray(orders) || !Number.isFinite(joinedMs)) {
    return { realizedPnl: 0, tradesCount: 0, winCount: 0, lossCount: 0, bestPair: '' };
  }

  let realizedCents = 0;
  let tradesCount = 0;
  let winCount = 0;
  let lossCount = 0;
  let bestPair = '';
  let bestPairPnl = -Infinity;

  for (const ord of orders) {
    if (!ord || ord.status !== 'FILLED') continue;
    // Strictly exclude automated bot orders
    if (ord.botId) continue;

    const ordMode: Mode = ord.mode || (ord.isDemo ? 'PAPER' : 'LIVE');
    if (ordMode !== mode) continue;

    const ts = Date.parse(ord.exitTimestamp || ord.timestamp || '');
    if (!Number.isFinite(ts) || ts < joinedMs) continue;

    if (typeof ord.pnl === 'number' && Number.isFinite(ord.pnl)) {
      tradesCount += 1;
      realizedCents += Math.round(ord.pnl * 100);
      if (ord.pnl > 0 || ord.outcome === 'WIN') winCount += 1;
      else if (ord.pnl < 0 || ord.outcome === 'LOSS') lossCount += 1;
      if (ord.pnl > bestPairPnl && ord.symbol) {
        bestPairPnl = ord.pnl;
        bestPair = ord.symbol;
      }
    }
  }

  return {
    realizedPnl: round2(realizedCents / 100),
    tradesCount,
    winCount,
    lossCount,
    bestPair: bestPair.slice(0, 32),
  };
}

export function captureTraderBaselineSnapshot(input: {
  bots: readonly BotModel[];
  orders?: readonly Order[];
  mode: Mode;
  marketScope: TournamentMarketScope;
  tradingType?: TournamentTradingType;
  modeBalance?: number;
}): TraderBaselineSnapshot {
  const tradingType: TournamentTradingType = input.tradingType || 'ALL';
  const bal = Number.isFinite(Number(input.modeBalance)) ? Number(input.modeBalance) : 0;

  if (tradingType === 'MANUAL_ONLY') {
    const capitalBase = Math.max(100, round2(bal || 1000));
    return {
      baselineRealizedPnl: 0,
      baselineTradesCount: 0,
      baselineWinCount: 0,
      baselineLossCount: 0,
      capitalBase,
      activeBotsCount: 0,
      bestPair: '',
    };
  }

  const agg = aggregateModeBots(input.bots || [], input.mode, input.marketScope);
  const capitalBase = Math.max(100, round2(agg.allocatedCapital > 0 ? agg.allocatedCapital : bal || 1000));

  return {
    baselineRealizedPnl: agg.realizedPnl,
    baselineTradesCount: agg.tradesCount,
    baselineWinCount: agg.winCount,
    baselineLossCount: agg.lossCount,
    capitalBase,
    activeBotsCount: agg.activeBotsCount,
    bestPair: agg.bestPair,
  };
}

export function computeTraderTournamentPerformance(input: {
  bots: readonly BotModel[];
  orders?: readonly Order[];
  mode: Mode;
  marketScope: TournamentMarketScope;
  tradingType?: TournamentTradingType;
  baseline: Pick<
    TournamentEntryRecord,
    | 'baselineRealizedPnl'
    | 'baselineTradesCount'
    | 'baselineWinCount'
    | 'baselineLossCount'
    | 'capitalBase'
    | 'joinedAtIso'
  >;
}): TraderTournamentLiveMetrics {
  const tradingType: TournamentTradingType = input.tradingType || 'ALL';
  const base = input.baseline;
  const joinedMs = Date.parse(base.joinedAtIso || '');
  const capBase = Math.max(1, Number(base.capitalBase || 1000));

  // Pure Manual Trading Tournament: exclude all bots & count strictly post-join manual orders
  if (tradingType === 'MANUAL_ONLY') {
    const manual = aggregateManualOrdersSinceJoin(input.orders || [], input.mode, joinedMs);
    const settled = manual.winCount + manual.lossCount;
    const winRate = settled > 0 ? round2((manual.winCount / settled) * 100) : 0;
    const roiPercent = round2((manual.realizedPnl / capBase) * 100);
    return {
      realizedPnl: manual.realizedPnl,
      roiPercent,
      winRate,
      tradesCount: manual.tradesCount,
      winCount: manual.winCount,
      lossCount: manual.lossCount,
      activeBotsCount: 0,
      bestPair: manual.bestPair,
    };
  }

  const agg = aggregateModeBots(input.bots || [], input.mode, input.marketScope);

  // Bot delta from join baseline
  let realizedPnl = round2(agg.realizedPnl - Number(base.baselineRealizedPnl || 0));
  let tradesCount = Math.max(0, agg.tradesCount - Number(base.baselineTradesCount || 0));
  let winCount = Math.max(0, agg.winCount - Number(base.baselineWinCount || 0));
  let lossCount = Math.max(0, agg.lossCount - Number(base.baselineLossCount || 0));
  let bestPair = agg.bestPair;

  // Hybrid (ALL) mode: also combine real manual trades placed after joining (if marketScope allows Spot)
  if (tradingType === 'ALL' && input.marketScope !== 'FUTURES') {
    const manual = aggregateManualOrdersSinceJoin(input.orders || [], input.mode, joinedMs);
    if (manual.tradesCount > 0) {
      realizedPnl = round2(realizedPnl + manual.realizedPnl);
      tradesCount += manual.tradesCount;
      winCount += manual.winCount;
      lossCount += manual.lossCount;
      if (!bestPair || manual.realizedPnl > 0) {
        bestPair = manual.bestPair || bestPair;
      }
    }
  }

  // Fallback for deleted/reset bots when no trades were captured above
  const relevantBots = new Set(
    (input.bots || [])
      .filter((b) => b && (b.mode || 'PAPER') === input.mode && isBotInMarketScope(b, input.marketScope))
      .map((b) => b.id)
  );

  if (tradesCount === 0 && Array.isArray(input.orders) && Number.isFinite(joinedMs)) {
    let orderPnl = 0;
    let orderTrades = 0;
    let orderWins = 0;
    let orderLosses = 0;
    let orderBestPair = '';
    let orderBestPnl = -Infinity;

    for (const ord of input.orders) {
      if (!ord || ord.status !== 'FILLED') continue;
      if (tradingType === 'BOT_ONLY' && !ord.botId) continue;
      const ordMode: Mode = ord.mode || (ord.isDemo ? 'PAPER' : 'LIVE');
      if (ordMode !== input.mode) continue;
      if (ord.botId && relevantBots.size > 0 && !relevantBots.has(ord.botId) && input.marketScope !== 'ALL') {
        continue;
      }
      const ts = Date.parse(ord.exitTimestamp || ord.timestamp || '');
      if (!Number.isFinite(ts) || ts < joinedMs) continue;

      if (typeof ord.pnl === 'number' && Number.isFinite(ord.pnl)) {
        orderTrades += 1;
        orderPnl += ord.pnl;
        if (ord.pnl > 0 || ord.outcome === 'WIN') orderWins += 1;
        else if (ord.pnl < 0 || ord.outcome === 'LOSS') orderLosses += 1;
        if (ord.pnl > orderBestPnl && ord.symbol) {
          orderBestPnl = ord.pnl;
          orderBestPair = ord.symbol;
        }
      }
    }

    if (orderTrades > 0) {
      realizedPnl = round2(orderPnl);
      tradesCount = orderTrades;
      winCount = orderWins;
      lossCount = orderLosses;
      if (orderBestPair) bestPair = orderBestPair.slice(0, 32);
    }
  }

  const settled = winCount + lossCount;
  const winRate = settled > 0 ? round2((winCount / settled) * 100) : 0;
  const roiPercent = round2((realizedPnl / capBase) * 100);

  return {
    realizedPnl,
    roiPercent,
    winRate,
    tradesCount,
    winCount,
    lossCount,
    activeBotsCount: agg.activeBotsCount,
    bestPair,
  };
}

export function rankTournamentEntries(
  entries: readonly TournamentEntryRecord[],
  scoringMetric: TournamentScoringMetric,
  minTradesToQualify: number
): RankedTournamentEntry[] {
  const minTrades = Math.max(0, Number(minTradesToQualify || 0));

  const enriched = entries.map((e) => ({
    ...e,
    isQualified: e.tradesCount >= minTrades,
  }));

  enriched.sort((a, b) => {
    // Qualified participants always rank ahead of unqualified ones
    if (a.isQualified !== b.isQualified) {
      return a.isQualified ? -1 : 1;
    }

    if (scoringMetric === 'NET_PNL') {
      if (b.realizedPnl !== a.realizedPnl) return b.realizedPnl - a.realizedPnl;
      if (b.roiPercent !== a.roiPercent) return b.roiPercent - a.roiPercent;
    } else if (scoringMetric === 'WIN_RATE') {
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.realizedPnl !== a.realizedPnl) return b.realizedPnl - a.realizedPnl;
    } else {
      // ROI_PCT default
      if (b.roiPercent !== a.roiPercent) return b.roiPercent - a.roiPercent;
      if (b.realizedPnl !== a.realizedPnl) return b.realizedPnl - a.realizedPnl;
    }

    if (b.tradesCount !== a.tradesCount) return b.tradesCount - a.tradesCount;
    return Date.parse(a.joinedAtIso || '') - Date.parse(b.joinedAtIso || '');
  });

  return enriched.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));
}

export function formatTournamentCountdown(
  startAtIso: string,
  endAtIso: string,
  status: TournamentStatus,
  nowMs: number = Date.now(),
  language: string = 'en'
): string {
  if (status === 'ENDED') {
    return language === 'ta' ? 'முடிந்தது' : language === 'si' ? 'අවසන්' : 'Ended';
  }
  const startMs = Date.parse(startAtIso);
  const endMs = Date.parse(endAtIso);

  const targetMs = status === 'UPCOMING' && Number.isFinite(startMs) ? startMs : endMs;
  if (!Number.isFinite(targetMs)) return '—';

  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return status === 'UPCOMING'
      ? language === 'ta'
        ? 'தொடங்கத் தயார்'
        : 'Starting now'
      : language === 'ta'
      ? 'முடிந்தது'
      : 'Ended';
  }

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  const span =
    days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${mins}m` : `${Math.max(1, mins)}m`;

  if (status === 'UPCOMING') {
    return language === 'ta' ? `${span}-இல் தொடங்கும்` : `Starts in ${span}`;
  }
  return language === 'ta' ? `${span} மீதம்` : `${span} left`;
}
