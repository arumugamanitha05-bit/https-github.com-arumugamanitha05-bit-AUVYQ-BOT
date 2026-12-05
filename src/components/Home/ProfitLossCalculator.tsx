import React, { useState, useEffect } from 'react';
import { Calculator, TrendingUp, TrendingDown, ArrowRight, DollarSign, Percent, ShieldAlert, Sparkles } from 'lucide-react';
import { CryptoTicker, OrderSide } from '../../types/trading';
import { CoinSearchSelect } from '../Common/CoinSearchSelect';

interface ProfitLossCalculatorProps {
  tickers: CryptoTicker[];
  selectedSymbol?: string;
  onOpenQuickTrade: (symbol?: string) => void;
}

export const ProfitLossCalculator: React.FC<ProfitLossCalculatorProps> = React.memo(({
  tickers,
  selectedSymbol = 'BTC/USDT',
  onOpenQuickTrade,
}) => {
  const [symbol, setSymbol] = useState(selectedSymbol);
  const [side, setSide] = useState<OrderSide>('BUY');
  const [investment, setInvestment] = useState<string>('2500');
  const [entryPrice, setEntryPrice] = useState<string>('');
  const [exitPrice, setExitPrice] = useState<string>('');
  const [feeRatePct, setFeeRatePct] = useState<number>(0.1); // 0.1% standard spot fee

  const ticker = tickers.find((t) => t.symbol === symbol) || tickers[0];

  useEffect(() => {
    const found = tickers.find((t) => t.symbol === symbol) || tickers[0];
    if (found) {
      setEntryPrice(String(found.price));
      setExitPrice(String(Number((found.price * 1.05).toFixed(2))));
    }
  }, [symbol]);

  const invNum = parseFloat(investment) || 0;
  const entryNum = parseFloat(entryPrice) || 0;
  const exitNum = parseFloat(exitPrice) || 0;

  // Calculations
  const quantity = entryNum > 0 ? invNum / entryNum : 0;
  const grossProceeds = quantity * exitNum;
  const entryFee = invNum * (feeRatePct / 100);
  const exitFee = grossProceeds * (feeRatePct / 100);
  const totalFees = entryFee + exitFee;

  let netProfitUsd = 0;
  let netRoiPct = 0;

  if (side === 'BUY') {
    netProfitUsd = grossProceeds - invNum - totalFees;
    netRoiPct = invNum > 0 ? (netProfitUsd / invNum) * 100 : 0;
  } else {
    // Short simulation
    const shortProceeds = invNum;
    const buyBackCost = quantity * exitNum;
    netProfitUsd = shortProceeds - buyBackCost - totalFees;
    netRoiPct = invNum > 0 ? (netProfitUsd / invNum) * 100 : 0;
  }

  const isProfitable = netProfitUsd >= 0;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5 shadow-xl">
      
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-inner">
            <Calculator className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <span>Interactive Profit & Loss Calculator</span>
            </h3>
            <p className="text-xs text-slate-400 font-mono">
              Simulate returns, fees, and break-even points prior to execution
            </p>
          </div>
        </div>

        {/* Long / Short Switch */}
        <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono">
          <button
            type="button"
            onClick={() => setSide('BUY')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
              side === 'BUY'
                ? 'bg-emerald-500 text-slate-950 shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            📈 Long (Buy)
          </button>
          <button
            type="button"
            onClick={() => setSide('SELL')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
              side === 'SELL'
                ? 'bg-red-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            📉 Short (Sell)
          </button>
        </div>
      </div>

      {/* Simulator Form Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-xs">
        
        {/* Symbol */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-slate-400 font-sans font-medium">Trading Asset Pair</label>
            {ticker && (
              <span className="text-[11px] text-emerald-400 tabular-nums">
                ${ticker.price.toLocaleString()}
              </span>
            )}
          </div>
          <CoinSearchSelect
            tickers={tickers}
            value={symbol}
            onChange={(nextSym) => {
              setSymbol(nextSym);
              const found = tickers.find((t) => t.symbol === nextSym);
              if (found) {
                setEntryPrice(String(found.price));
                setExitPrice(String(Number((found.price * 1.05).toFixed(2))));
              }
            }}
            placeholder="Search coin (BTC, SOL, ETH...)"
            ariaLabel="Search coin for Profit Loss Calculator"
          />
        </div>

        {/* Investment Amount */}
        <div>
          <label className="block text-slate-400 mb-1.5 font-sans font-medium">Investment (USDT)</label>
          <div className="relative">
            <input
              type="number"
              step="100"
              min="10"
              value={investment}
              onChange={(e) => setInvestment(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white font-bold tabular-nums focus:outline-none focus:border-emerald-500"
              placeholder="e.g. 2500"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-[10px]">USDT</span>
          </div>
        </div>

        {/* Entry Price */}
        <div>
          <label className="block text-slate-400 mb-1.5 font-sans font-medium">Entry Price ($)</label>
          <div className="relative">
            <input
              type="number"
              step="any"
              value={entryPrice}
              onChange={(e) => setEntryPrice(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white font-bold tabular-nums focus:outline-none focus:border-emerald-500"
              placeholder="e.g. 70000"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-[10px]">$</span>
          </div>
        </div>

        {/* Exit Price */}
        <div>
          <label className="block text-slate-400 mb-1.5 font-sans font-medium">Target Exit Price ($)</label>
          <div className="relative">
            <input
              type="number"
              step="any"
              value={exitPrice}
              onChange={(e) => setExitPrice(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-emerald-400 font-bold tabular-nums focus:outline-none focus:border-emerald-500"
              placeholder="e.g. 75000"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-[10px]">$</span>
          </div>
        </div>

      </div>

      {/* Simulated Results Output Box */}
      <div className={`p-4 sm:p-5 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 font-mono ${
        isProfitable
          ? 'bg-emerald-950/20 border-emerald-500/40 text-emerald-300'
          : 'bg-red-950/20 border-red-500/40 text-red-300'
      }`}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1">
          <div>
            <span className="text-[10px] text-slate-400 uppercase block">Estimated Net PnL</span>
            <span className={`text-lg sm:text-xl font-extrabold tabular-nums ${isProfitable ? 'text-emerald-400' : 'text-red-400'}`}>
              {isProfitable ? '+' : ''}${netProfitUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>

          <div>
            <span className="text-[10px] text-slate-400 uppercase block">Return on Investment</span>
            <span className={`text-lg sm:text-xl font-extrabold tabular-nums ${isProfitable ? 'text-emerald-400' : 'text-red-400'}`}>
              {isProfitable ? '+' : ''}{netRoiPct.toFixed(2)}%
            </span>
          </div>

          <div>
            <span className="text-[10px] text-slate-400 uppercase block">Asset Quantity</span>
            <span className="text-sm font-bold text-white tabular-nums">
              {quantity.toFixed(4)} {ticker?.baseAsset || 'COIN'}
            </span>
          </div>

          <div>
            <span className="text-[10px] text-slate-400 uppercase block">Estimated Fees (0.1%)</span>
            <span className="text-sm font-bold text-amber-400 tabular-nums">
              ${totalFees.toFixed(2)} USDT
            </span>
          </div>
        </div>

        {/* Action Button */}
        <button
          type="button"
          onClick={() => onOpenQuickTrade(symbol)}
          className={`px-5 py-3 rounded-xl font-bold text-xs uppercase tracking-wider transition-all shadow-lg flex items-center justify-center gap-2 shrink-0 ${
            isProfitable
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-950/50'
              : 'bg-slate-800 hover:bg-slate-700 text-white'
          }`}
        >
          <span>Execute Trade in Quick Trade</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

    </div>
  );
});
