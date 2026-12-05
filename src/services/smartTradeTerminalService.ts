export interface TakeProfitTarget {
  id: string;
  price: number;
  gainPercent: number;
  amountPercent: number; // e.g. sell 30% of position
  filled: boolean;
}

export interface SmartTradeOrder {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  entryPrice: number;
  amountUsdt: number;
  takeProfitTargets: TakeProfitTarget[];
  stopLossPrice: number;
  stopLossPercent: number;
  trailingStopEnabled: boolean;
  trailingStopPercent: number;
  status: 'ACTIVE' | 'FILLED' | 'STOPPED' | 'CANCELED';
  createdAt: string;
  realizedPnlUsdt?: number;
}

export function getDefaultSmartTradeOrders(): SmartTradeOrder[] {
  return [
    {
      id: 'st-1',
      symbol: 'BTC/USDT',
      side: 'BUY',
      entryPrice: 94500,
      amountUsdt: 1500,
      takeProfitTargets: [
        { id: 'tp-1', price: 96390, gainPercent: 2.0, amountPercent: 30, filled: true },
        { id: 'tp-2', price: 99225, gainPercent: 5.0, amountPercent: 40, filled: false },
        { id: 'tp-3', price: 103950, gainPercent: 10.0, amountPercent: 30, filled: false },
      ],
      stopLossPrice: 92610,
      stopLossPercent: 2.0,
      trailingStopEnabled: true,
      trailingStopPercent: 0.8,
      status: 'ACTIVE',
      createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
      realizedPnlUsdt: 31.5,
    },
    {
      id: 'st-2',
      symbol: 'SOL/USDT',
      side: 'BUY',
      entryPrice: 188.5,
      amountUsdt: 1000,
      takeProfitTargets: [
        { id: 'tp-1', price: 194.15, gainPercent: 3.0, amountPercent: 50, filled: false },
        { id: 'tp-2', price: 201.7, gainPercent: 7.0, amountPercent: 50, filled: false },
      ],
      stopLossPrice: 182.84,
      stopLossPercent: 3.0,
      trailingStopEnabled: true,
      trailingStopPercent: 1.0,
      status: 'ACTIVE',
      createdAt: new Date(Date.now() - 3600000 * 12).toISOString(),
      realizedPnlUsdt: 0,
    },
  ];
}
