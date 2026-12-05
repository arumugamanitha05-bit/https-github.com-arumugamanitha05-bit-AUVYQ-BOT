export interface RebalanceAssetTarget {
  symbol: string;
  targetPercent: number;
  currentPercent: number;
  currentValueUsdt: number;
  deviationPercent: number;
}

export interface PortfolioRebalanceState {
  portfolioId: string;
  name: string;
  totalValueUsdt: number;
  thresholdPercent: number; // e.g. 5% deviation triggers rebalance
  frequency: 'HOURLY' | 'DAILY' | 'WEEKLY' | 'THRESHOLD_ONLY';
  lastRebalancedAt?: string;
  assets: RebalanceAssetTarget[];
  autoRebalanceEnabled: boolean;
}

export function getDefaultRebalancePortfolio(): PortfolioRebalanceState {
  return {
    portfolioId: 'port-main-1',
    name: 'Top Crypto Core Index',
    totalValueUsdt: 10000,
    thresholdPercent: 5.0,
    frequency: 'DAILY',
    lastRebalancedAt: new Date(Date.now() - 86400000).toISOString(),
    autoRebalanceEnabled: true,
    assets: [
      { symbol: 'BTC', targetPercent: 40, currentPercent: 46.5, currentValueUsdt: 4650, deviationPercent: 6.5 },
      { symbol: 'ETH', targetPercent: 30, currentPercent: 27.2, currentValueUsdt: 2720, deviationPercent: -2.8 },
      { symbol: 'SOL', targetPercent: 20, currentPercent: 18.1, currentValueUsdt: 1810, deviationPercent: -1.9 },
      { symbol: 'USDT', targetPercent: 10, currentPercent: 8.2, currentValueUsdt: 820, deviationPercent: -1.8 },
    ],
  };
}
