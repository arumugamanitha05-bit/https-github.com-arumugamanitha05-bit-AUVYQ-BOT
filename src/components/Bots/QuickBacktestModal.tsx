import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  BarChart2,
  Play,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Sparkles,
  RefreshCw,
  Sliders,
  CheckCircle2,
} from 'lucide-react';
import {
  AiBotDraft,
  BacktestInterval,
  BacktestPeriod,
  BacktestResult,
  BotConfig,
  CryptoTicker,
  Mode,
  StrategyType,
} from '../../types/trading';
import { Language } from '../../services/languageService';
import { fetchBacktestCandles, runConfiguredBacktest } from '../../services/backtestEngine';
import { fetchAllBinancePairs } from '../../services/marketData';

interface QuickBacktestModalProps {
  isOpen: boolean;
  onClose: () => void;
  tickers: CryptoTicker[];
  mode: Mode;
  language?: Language;
  onDeployStrategy?: (draft: AiBotDraft) => void;
  onOpenCreateBot: (symbol: string) => void;
}

const STRATEGY_OPTIONS: { id: StrategyType; label: string; summary: string }[] = [
  { id: 'GRID', label: 'Spot Grid', summary: 'Range buy/sell levels' },
  { id: 'DCA', label: 'Martingale DCA', summary: 'Dip safety order averaging' },
  { id: 'RSI_MOMENTUM', label: 'RSI Momentum', summary: 'Oversold/overbought entries' },
  { id: 'MACD_CROSS', label: 'MACD Crossover', summary: 'EMA momentum reversals' },
  { id: 'REAL_SMART_CONFLUENCE', label: 'Smart Confluence', summary: 'Multi-factor signal engine' },
  { id: 'AI_ADAPTIVE', label: 'AI Adaptive', summary: 'Regime-switching dynamic' },
  { id: 'FUTURES_GRID', label: 'Futures Leverage', summary: 'Perpetual Long/Short 2x-10x' },
  { id: 'SCALP', label: 'High-Frequency Scalp', summary: 'Rapid micro-gains' },
];

export const QuickBacktestModal: React.FC<QuickBacktestModalProps> = ({
  isOpen,
  onClose,
  tickers,
  mode,
  language = 'en',
  onDeployStrategy,
  onOpenCreateBot,
}) => {
  const defaultTicker = tickers[0] || {
    symbol: 'BTC/USDT',
    name: 'Bitcoin',
    price: 73785,
    change24h: 0,
    high24h: 75000,
    low24h: 72000,
    volume24h: 1_000_000_000,
    sparkline: [],
    baseAsset: 'BTC',
    quoteAsset: 'USDT',
  };

  const [symbol, setSymbol] = useState<string>(defaultTicker.symbol);
  const [catalogPairs, setCatalogPairs] = useState<CryptoTicker[]>([]);
  const [strategy, setStrategy] = useState<StrategyType>('REAL_SMART_CONFLUENCE');
  const [period, setPeriod] = useState<BacktestPeriod>('30D');
  const [investment, setInvestment] = useState<string>('5000');
  const [takeProfit, setTakeProfit] = useState<number>(3.0);
  const [stopLoss, setStopLoss] = useState<number>(3.5);
  const [leverage, setLeverage] = useState<number>(3);

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const initSym = tickers[0]?.symbol || 'BTC/USDT';
      setSymbol(initSym);
      setResult(null);
      setErrorMsg(null);
      // Fetch catalog pairs
      fetchAllBinancePairs('SPOT', '', 600)
        .then((res) => {
          if (res.tickers.length > 0) setCatalogPairs(res.tickers);
        })
        .catch(() => {});
    }
  }, [isOpen]);

  const allAvailableTickers = useMemo(() => {
    const map = new Map<string, CryptoTicker>();
    for (const t of tickers) map.set(t.symbol, t);
    for (const c of catalogPairs) {
      if (!map.has(c.symbol)) map.set(c.symbol, c);
    }
    return Array.from(map.values());
  }, [tickers, catalogPairs]);

  const selectedTicker = allAvailableTickers.find((t) => t.symbol === symbol) || defaultTicker;

  const handleRunSimulation = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const isFutures = strategy === 'FUTURES_GRID';
      const invAmount = Math.max(50, parseFloat(investment) || (isFutures ? 300 : 5000));
      const interval: BacktestInterval = period === '7D' ? '15m' : period === '30D' ? '1h' : '4h';
      
      const fetched = await fetchBacktestCandles(symbol, period, interval, strategy);
      if (!fetched.candles || fetched.candles.length < 15) {
        throw new Error(`Not enough historical candle data available for ${symbol}.`);
      }

      const simResult = runConfiguredBacktest(
        {
          pair: symbol,
          strategy,
          period,
          interval,
          initialBalance: invAmount,
          config: {
            investmentAmount: invAmount,
            leverage: isFutures ? Math.max(2, Math.min(10, leverage)) : undefined,
            futuresSide: undefined,
            marginType: isFutures ? 'ISOLATED' : undefined,
            takeProfitPercent: takeProfit,
            stopLossPercent: stopLoss,
            trailingStopEnabled: true,
            trailingStopPercent: isFutures ? 0.6 : 1.2,
          },
        },
        fetched.candles,
        fetched.source
      );

      setResult(simResult);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to complete historical backtest simulation.');
    } finally {
      setIsLoading(false);
    }
  };

  // Run initial simulation automatically when modal opens
  useEffect(() => {
    if (isOpen && !result && !isLoading) {
      void handleRunSimulation();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isProfitable = result ? result.netProfit >= 0 : true;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-xl max-w-4xl w-full shadow-2xl max-h-[92vh] flex flex-col my-auto">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/60 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <BarChart2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>{language === 'ta' ? 'விரைவான Backtest சிமுலேட்டர்' : 'Quick Backtest & Projected PnL'}</span>
                <span className="px-2 py-0.5 text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-full font-bold">
                  HISTORICAL CANDLE AI
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                {language === 'ta'
                  ? 'பாட் தொடங்கும் முன் கடந்த கால Binance தரவைக் கொண்டு திட்டமிடப்பட்ட PnL மற்றும் Equity Curve-ஐ காண்க.'
                  : 'Test proposed bot parameters against genuine Binance historical candles before deployment.'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white p-1.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          
          {/* Configuration Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 bg-slate-950 border border-slate-800 rounded-xl">
            {/* Symbol Select */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                {language === 'ta' ? 'நாணய ஜோடி (Pair)' : 'Target Pair'}
              </label>
              <select
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
              >
                {allAvailableTickers.map((t) => (
                  <option key={t.symbol} value={t.symbol}>
                    {t.symbol} (${t.price.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>

            {/* Strategy Select */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                {language === 'ta' ? 'உத்தி (Strategy)' : 'Strategy Architecture'}
              </label>
              <select
                value={strategy}
                onChange={(e) => setStrategy(e.target.value as StrategyType)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
              >
                {STRATEGY_OPTIONS.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Period Select */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                {language === 'ta' ? 'கால அளவு (Period)' : 'Historical Period'}
              </label>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value as BacktestPeriod)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
              >
                <option value="7D">7 Days (15m Candles)</option>
                <option value="30D">30 Days (1h Candles)</option>
                <option value="90D">90 Days (4h Candles)</option>
                <option value="180D">180 Days (4h Candles)</option>
              </select>
            </div>

            {/* Investment Amount */}
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                {language === 'ta' ? 'முதலீடு (USDT)' : 'Investment Capital (USDT)'}
              </label>
              <input
                type="number"
                value={investment}
                onChange={(e) => setInvestment(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Advanced Risk Parameters Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-slate-950/70 border border-slate-800 rounded-xl">
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1 font-mono">
                <span>Take-Profit Target</span>
                <span className="text-emerald-400 font-bold">+{takeProfit}%</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="15"
                step="0.5"
                value={takeProfit}
                onChange={(e) => setTakeProfit(parseFloat(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1 font-mono">
                <span>Stop-Loss Limit</span>
                <span className="text-rose-400 font-bold">-{stopLoss}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="10"
                step="0.5"
                value={stopLoss}
                onChange={(e) => setStopLoss(parseFloat(e.target.value))}
                className="w-full accent-rose-500 cursor-pointer"
              />
            </div>

            {strategy === 'FUTURES_GRID' ? (
              <div>
                <div className="flex justify-between text-xs text-slate-400 mb-1 font-mono">
                  <span>Futures Leverage</span>
                  <span className="text-amber-300 font-bold">{leverage}x ISOLATED</span>
                </div>
                <input
                  type="range"
                  min="2"
                  max="10"
                  step="1"
                  value={leverage}
                  onChange={(e) => setLeverage(parseInt(e.target.value, 10))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>
            ) : (
              <div className="flex items-center justify-between px-3 py-2 bg-slate-900 rounded-lg border border-slate-800 text-xs text-slate-300 font-mono">
                <span>Execution Cost Model</span>
                <span className="text-cyan-400 font-bold">0.10% Taker Fee</span>
              </div>
            )}
          </div>

          {/* Action Run Button */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleRunSimulation}
              disabled={isLoading}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-950/40 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4 fill-slate-950" />}
              <span>{isLoading ? 'Running Historical Backtest...' : 'Run Projected Backtest ⚡'}</span>
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 bg-rose-950/50 border border-rose-500/40 rounded-xl text-xs text-rose-300 font-mono">
              ⚠️ {errorMsg}
            </div>
          )}

          {/* Simulation Results & Projected PnL Graph */}
          {result && (
            <div className="space-y-4 pt-2 border-t border-slate-800">
              
              {/* Stat Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
                  <div className="text-[11px] font-mono text-slate-400">Projected Net PnL</div>
                  <div className={`text-base sm:text-lg font-bold font-mono mt-1 ${isProfitable ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {isProfitable ? '+' : ''}${result.netProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    <span className="text-xs ml-1.5 font-normal">({isProfitable ? '+' : ''}{result.roiPercent.toFixed(2)}%)</span>
                  </div>
                </div>

                <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
                  <div className="text-[11px] font-mono text-slate-400">Win Rate / Trades</div>
                  <div className="text-base sm:text-lg font-bold font-mono text-white mt-1">
                    {result.winRate.toFixed(1)}% <span className="text-xs text-slate-400 font-normal">({result.totalTrades} trades)</span>
                  </div>
                </div>

                <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
                  <div className="text-[11px] font-mono text-slate-400">Profit Factor</div>
                  <div className="text-base sm:text-lg font-bold font-mono text-cyan-300 mt-1">
                    {result.profitFactor > 0 ? result.profitFactor.toFixed(2) : '0.00'}
                  </div>
                </div>

                <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-xl">
                  <div className="text-[11px] font-mono text-slate-400">Max Drawdown</div>
                  <div className="text-base sm:text-lg font-bold font-mono text-amber-300 mt-1">
                    -{result.maxDrawdown.toFixed(2)}%
                  </div>
                </div>
              </div>

              {/* Projected Equity Curve Graph */}
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <TrendingUp className={`w-4 h-4 ${isProfitable ? 'text-emerald-400' : 'text-rose-400'}`} />
                    <span className="text-xs font-bold text-white uppercase tracking-wider">
                      Projected Equity Curve ({result.pair} · {result.strategy} · {result.timeframe})
                    </span>
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    Final Balance: <strong className="text-white">${result.finalBalance.toLocaleString()} USDT</strong>
                  </span>
                </div>

                {/* SVG Graph View */}
                <div className="h-44 sm:h-52 w-full relative bg-slate-900/60 rounded-lg p-2 border border-slate-800 flex items-center justify-center overflow-hidden">
                  {result.equityCurve.length > 1 ? (() => {
                    const eqList = result.equityCurve.map((e) => e.equity);
                    const minEq = Math.min(...eqList);
                    const maxEq = Math.max(...eqList);
                    const range = Math.max(1, maxEq - minEq);
                    const width = 720;
                    const height = 180;

                    const points = eqList.map((eq, idx) => {
                      const x = (idx / (eqList.length - 1)) * width;
                      const y = height - ((eq - minEq) / range) * (height - 20) - 10;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    }).join(' ');

                    const strokeColor = isProfitable ? '#34d399' : '#f87171';
                    const fillColor = isProfitable ? 'rgba(52, 211, 153, 0.12)' : 'rgba(248, 113, 113, 0.12)';

                    return (
                      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible">
                        <defs>
                          <linearGradient id="eqGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.35" />
                            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
                          </linearGradient>
                        </defs>
                        <polyline fill="none" stroke={strokeColor} strokeWidth="2.5" points={points} strokeLinecap="round" strokeLinejoin="round" />
                        <polygon fill="url(#eqGradient)" points={`0,${height} ${points} ${width},${height}`} />
                      </svg>
                    );
                  })() : (
                    <span className="text-xs text-slate-500 font-mono">No equity curve data points recorded.</span>
                  )}
                </div>
              </div>

            </div>
          )}

        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-800 bg-slate-900/60 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs rounded-xl transition-colors cursor-pointer"
          >
            Close
          </button>

          {result && (
            <button
              type="button"
              onClick={() => {
                onOpenCreateBot(symbol);
                onClose();
              }}
              className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-xl shadow-lg shadow-emerald-950/50 transition-all flex items-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Deploy Tested Bot Configuration 🚀</span>
            </button>
          )}
        </div>

      </div>
    </div>
  );
};
