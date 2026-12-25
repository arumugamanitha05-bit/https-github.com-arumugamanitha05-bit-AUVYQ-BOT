import { BotModel, Mode, Order } from '../types/trading';

export function roundAmount(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((Number.isFinite(value) ? value : 0) * factor) / factor;
}

export interface PlatformProfitBreakdown {
  id: 'CRYPTO_SPOT' | 'CRYPTO_FUTURES';
  label: string;
  realizedPnl: number;
  tradesCount: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  volumeUsd: number;
}

export interface ConsolidatedProfitSummary {
  totalRealizedPnl: number;
  totalTrades: number;
  totalWins: number;
  totalLosses: number;
  overallWinRate: number;
  bestPlatform: PlatformProfitBreakdown | null;
  platforms: PlatformProfitBreakdown[];
}

export function buildConsolidatedProfitSummary(params: {
  bots: BotModel[];
  orders: Order[];
  modeFilter: 'ALL' | Mode;
}): ConsolidatedProfitSummary {
  const { bots, orders, modeFilter } = params;
  const futuresBotIds = new Set(
    bots.filter((b) => b.strategy === 'FUTURES_GRID').map((b) => b.id)
  );

  const matchesMode = (m?: Mode) => modeFilter === 'ALL' || (m || 'PAPER') === modeFilter;

  const spotOrders = orders.filter((o) => {
    if (o.status !== 'FILLED' && o.status !== 'PARTIALLY_FILLED') return false;
    if (!matchesMode(o.mode || (o.isDemo ? 'PAPER' : 'LIVE'))) return false;
    const isFut =
      (o.botId && futuresBotIds.has(o.botId)) ||
      (o.executionVenue || '').includes('FUTURES') ||
      (o.reason || '').toLowerCase().includes('futures');
    return !isFut;
  });

  const futuresOrders = orders.filter((o) => {
    if (o.status !== 'FILLED' && o.status !== 'PARTIALLY_FILLED') return false;
    if (!matchesMode(o.mode || (o.isDemo ? 'PAPER' : 'LIVE'))) return false;
    const isFut =
      (o.botId && futuresBotIds.has(o.botId)) ||
      (o.executionVenue || '').includes('FUTURES') ||
      (o.reason || '').toLowerCase().includes('futures');
    return isFut;
  });

  const summarizeCryptoOrders = (
    id: 'CRYPTO_SPOT' | 'CRYPTO_FUTURES',
    label: string,
    list: Order[]
  ): PlatformProfitBreakdown => {
    let realizedPnl = 0;
    let winCount = 0;
    let lossCount = 0;
    let volumeUsd = 0;
    for (const o of list) {
      volumeUsd += Number.isFinite(o.total) ? o.total : 0;
      if (typeof o.pnl === 'number') {
        realizedPnl += o.pnl;
      }
      if (o.outcome === 'WIN' || (typeof o.pnl === 'number' && o.pnl > 0)) winCount += 1;
      else if (o.outcome === 'LOSS' || (typeof o.pnl === 'number' && o.pnl < 0)) lossCount += 1;
    }
    const settled = winCount + lossCount;
    return {
      id,
      label,
      realizedPnl: roundAmount(realizedPnl, 2),
      tradesCount: list.length,
      winCount,
      lossCount,
      winRate: settled > 0 ? roundAmount((winCount / settled) * 100, 1) : 0,
      volumeUsd: roundAmount(volumeUsd, 2),
    };
  };

  const platforms: PlatformProfitBreakdown[] = [
    summarizeCryptoOrders('CRYPTO_FUTURES', 'Crypto Futures Bot', futuresOrders),
    summarizeCryptoOrders('CRYPTO_SPOT', 'Crypto Spot Bot', spotOrders),
  ];

  const totalRealizedPnl = roundAmount(
    platforms.reduce((acc, p) => acc + p.realizedPnl, 0),
    2
  );
  const totalTrades = platforms.reduce((acc, p) => acc + p.tradesCount, 0);
  const totalWins = platforms.reduce((acc, p) => acc + p.winCount, 0);
  const totalLosses = platforms.reduce((acc, p) => acc + p.lossCount, 0);
  const settledTotal = totalWins + totalLosses;
  const overallWinRate = settledTotal > 0 ? roundAmount((totalWins / settledTotal) * 100, 1) : 0;

  const activePlatforms = platforms.filter((p) => p.tradesCount > 0);
  const bestPlatform =
    activePlatforms.length > 0
      ? [...activePlatforms].sort((a, b) => b.realizedPnl - a.realizedPnl)[0]
      : null;

  return {
    totalRealizedPnl,
    totalTrades,
    totalWins,
    totalLosses,
    overallWinRate,
    bestPlatform,
    platforms,
  };
}
