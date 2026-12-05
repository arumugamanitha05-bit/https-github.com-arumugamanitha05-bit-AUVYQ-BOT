import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  BarChart2,
  Download,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import {
  AiBotDraft,
  BacktestInterval,
  BacktestPeriod,
  BacktestResult,
  BacktestTradeRecord,
  BotConfig,
  BotModel,
  Candle,
  CryptoTicker,
  Mode,
  StrategyType,
} from '../../types/trading';
import {
  buildAutoGridBounds,
  fetchBacktestCandles,
  formatBacktestTradesCsv,
  runConfiguredBacktest,
} from '../../services/backtestEngine';
import { fetchAllBinancePairs, validateAndFetchBinancePair } from '../../services/marketData';
import { CoinSearchSelect } from '../Common/CoinSearchSelect';

interface BacktestLabProps {
  tickers: CryptoTicker[];
  bots?: BotModel[];
  currentMode?: Mode;
  prefillBot?: BotModel | null;
  onClearPrefill?: () => void;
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
  { id: 'FUTURES_GRID', label: 'Futures Leverage', summary: 'Perpetual Long/Short' },
  { id: 'SCALP', label: 'High-Frequency Scalp', summary: 'Rapid micro-gains & tight SL/TP' },
];

const PERIOD_OPTIONS: BacktestPeriod[] = ['7D', '30D', '90D', '180D'];
const INTERVAL_OPTIONS: BacktestInterval[] = ['15m', '1h', '4h', '1d'];

function getDecimals(price: number): number {
  if (price < 0.01) return 6;
  if (price < 1) return 5;
  if (price < 20) return 4;
  return 2;
}

export const BacktestLab: React.FC<BacktestLabProps> = ({
  tickers,
  bots = [],
  currentMode = 'PAPER',
  prefillBot = null,
  onClearPrefill,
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

  const [selectedBotId, setSelectedBotId] = useState<string>('CUSTOM');
  const [symbol, setSymbol] = useState<string>(defaultTicker.symbol);
  const [customPairInput, setCustomPairInput] = useState<string>('');
  const [catalogPairs, setCatalogPairs] = useState<CryptoTicker[]>([]);
  const [strategy, setStrategy] = useState<StrategyType>('GRID');
  const [period, setPeriod] = useState<BacktestPeriod>('30D');
  const [interval, setInterval] = useState<BacktestInterval>('1h');
  const [initialBalance, setInitialBalance] = useState<number>(10000);
  const [feeRatePct, setFeeRatePct] = useState<number>(0.1);
  const [slippagePct, setSlippagePct] = useState<number>(0.05);

  // Strategy Config Parameters
  const [investmentAmount, setInvestmentAmount] = useState<number>(5000);
  const [lowerPrice, setLowerPrice] = useState<number>(() =>
    Number((defaultTicker.price * 0.92).toFixed(getDecimals(defaultTicker.price)))
  );
  const [upperPrice, setUpperPrice] = useState<number>(() =>
    Number((defaultTicker.price * 1.08).toFixed(getDecimals(defaultTicker.price)))
  );
  const [gridCount, setGridCount] = useState<number>(8);
  const [spacing, setSpacing] = useState<'ARITHMETIC' | 'GEOMETRIC'>('ARITHMETIC');
  const [trailingUpGridEnabled, setTrailingUpGridEnabled] = useState<boolean>(true);

  const [baseOrderSize, setBaseOrderSize] = useState<number>(1000);
  const [safetyOrderSize, setSafetyOrderSize] = useState<number>(1200);
  const [maxSafetyOrders, setMaxSafetyOrders] = useState<number>(3);
  const [priceDeviation, setPriceDeviation] = useState<number>(2.0);

  const [rsiPeriod, setRsiPeriod] = useState<number>(14);
  const [rsiBuyThreshold, setRsiBuyThreshold] = useState<number>(38);
  const [rsiSellThreshold, setRsiSellThreshold] = useState<number>(66);

  const [leverage, setLeverage] = useState<number>(3);
  const [futuresSide, setFuturesSide] = useState<'AUTO' | 'LONG' | 'SHORT'>('AUTO');
  const [marginType, setMarginType] = useState<'ISOLATED' | 'CROSS'>('ISOLATED');

  const [takeProfitPercent, setTakeProfitPercent] = useState<number>(3.0);
  const [stopLossPercent, setStopLossPercent] = useState<number>(0);
  const [trailingStopEnabled, setTrailingStopEnabled] = useState<boolean>(true);
  const [trailingStopPercent, setTrailingStopPercent] = useState<number>(1.2);

  // Market data & simulation state
  const [candles, setCandles] = useState<Candle[]>([]);
  const [dataSource, setDataSource] = useState<'BINANCE_LIVE' | 'BINANCE_DIRECT' | 'FALLBACK'>('BINANCE_LIVE');
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tradeFilter, setTradeFilter] = useState<'ALL' | 'WIN' | 'LOSS' | 'ENTRY'>('ALL');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const loadedKeyRef = useRef<string>('');
  const pendingAutoFitRef = useRef<boolean>(true);

  const buildCurrentBotConfig = (): BotConfig => ({
    investmentAmount,
    lowerPrice,
    upperPrice,
    gridCount,
    spacing,
    trailingUpGridEnabled,
    baseOrderSize,
    safetyOrderSize,
    maxSafetyOrders,
    priceDeviation,
    rsiPeriod,
    rsiBuyThreshold,
    rsiSellThreshold,
    leverage,
    futuresSide: futuresSide === 'AUTO' ? undefined : futuresSide,
    marginType,
    takeProfitPercent,
    stopLossPercent,
    trailingStopEnabled,
    trailingStopPercent,
  });

  const applyBotToForm = (bot: BotModel) => {
    const cfg = bot.config;
    const tk = tickers.find((t) => t.symbol === bot.pair);
    const refPx = tk?.price || 100;
    const dec = getDecimals(refPx);

    setSelectedBotId(bot.id);
    setSymbol(bot.pair);
    setStrategy(bot.strategy);
    setFeeRatePct(bot.strategy === 'FUTURES_GRID' ? 0.04 : 0.1);
    setInvestmentAmount(cfg.investmentAmount || 5000);
    setInitialBalance(Math.max(1000, (cfg.investmentAmount || 5000) * 2));
    setLowerPrice(cfg.lowerPrice ?? Number((refPx * 0.92).toFixed(dec)));
    setUpperPrice(cfg.upperPrice ?? Number((refPx * 1.08).toFixed(dec)));
    setGridCount(cfg.gridCount ?? 8);
    setSpacing(cfg.spacing || 'ARITHMETIC');
    setTrailingUpGridEnabled(Boolean(cfg.trailingUpGridEnabled));
    setBaseOrderSize(cfg.baseOrderSize ?? 1000);
    setSafetyOrderSize(cfg.safetyOrderSize ?? 1200);
    setMaxSafetyOrders(cfg.maxSafetyOrders ?? 3);
    setPriceDeviation(cfg.priceDeviation ?? 2.0);
    setRsiPeriod(cfg.rsiPeriod ?? 14);
    setRsiBuyThreshold(cfg.rsiBuyThreshold ?? 38);
    setRsiSellThreshold(cfg.rsiSellThreshold ?? 66);
    setLeverage(cfg.leverage ?? 3);
    setFuturesSide(cfg.futuresSide || 'AUTO');
    setMarginType(cfg.marginType || 'ISOLATED');
    setTakeProfitPercent(cfg.takeProfitPercent ?? 3.0);
    setStopLossPercent(cfg.stopLossPercent ?? 3.5);
    setTrailingStopEnabled(Boolean(cfg.trailingStopEnabled));
    setTrailingStopPercent(cfg.trailingStopPercent ?? 1.2);
    pendingAutoFitRef.current = !(cfg.lowerPrice && cfg.upperPrice);
  };

  // Handle prefillBot passed from clicking "Backtest" on a Bot card
  useEffect(() => {
    if (prefillBot) {
      applyBotToForm(prefillBot);
      onClearPrefill?.();
    }
  }, [prefillBot]);

  // Fetch complete active Binance Spot / Futures coin catalog for Market Pair dropdown
  useEffect(() => {
    let active = true;
    const marketType = strategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT';
    fetchAllBinancePairs(marketType, '', 1000)
      .then((res) => {
        if (active && res.tickers.length > 0) {
          setCatalogPairs(res.tickers);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [strategy]);

  // Execute historical fetch + simulation whenever pair/period/interval/marketType changes
  const runHistoricalSimulation = async (
    targetSymbol = symbol,
    targetStrategy = strategy,
    targetPeriod = period,
    targetInterval = interval,
    overrideConfig?: BotConfig,
    forceRefetch = false
  ) => {
    setIsLoading(true);
    setErrorMsg(null);
    const marketKey = `${targetSymbol}|${targetPeriod}|${targetInterval}|${targetStrategy === 'FUTURES_GRID' ? 'FUTURES' : 'SPOT'}`;

    try {
      let activeCandles = candles;
      let activeSource = dataSource;

      if (forceRefetch || loadedKeyRef.current !== marketKey || activeCandles.length === 0) {
        const fetched = await fetchBacktestCandles(
          targetSymbol,
          targetPeriod,
          targetInterval,
          targetStrategy
        );
        activeCandles = fetched.candles;
        activeSource = fetched.source;
        loadedKeyRef.current = marketKey;
        setCandles(activeCandles);
        setDataSource(activeSource);
      }

      if (activeCandles.length < 15) {
        setErrorMsg(`Insufficient historical candles returned for ${targetSymbol}. Try a wider period or another pair.`);
        setIsLoading(false);
        return;
      }

      let configToUse = overrideConfig || buildCurrentBotConfig();
      if (pendingAutoFitRef.current && (targetStrategy === 'GRID' || targetStrategy === 'FUTURES_GRID')) {
        const bounds = buildAutoGridBounds(activeCandles, activeCandles[activeCandles.length - 1]?.close);
        setLowerPrice(bounds.lowerPrice);
        setUpperPrice(bounds.upperPrice);
        configToUse = { ...configToUse, lowerPrice: bounds.lowerPrice, upperPrice: bounds.upperPrice };
        pendingAutoFitRef.current = false;
      }

      const simResult = runConfiguredBacktest(
        {
          pair: targetSymbol,
          strategy: targetStrategy,
          period: targetPeriod,
          interval: targetInterval,
          initialBalance,
          feeRatePct,
          slippagePct,
          config: configToUse,
        },
        activeCandles,
        activeSource
      );
      setResult(simResult);
      setHoverIdx(null);
    } catch (err: any) {
      setErrorMsg(err?.message || `Failed to load historical market data for ${targetSymbol}.`);
    } finally {
      setIsLoading(false);
    }
  };

  // Run automatically on initial mount and when symbol/period/interval/strategy dataset key changes
  useEffect(() => {
    void runHistoricalSimulation(symbol, strategy, period, interval);
  }, [symbol, period, interval, strategy]);

  const handleLoadCustomPair = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = customPairInput.trim();
    if (!raw) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const validated = await validateAndFetchBinancePair(raw);
      setSelectedBotId('CUSTOM');
      pendingAutoFitRef.current = true;
      setSymbol(validated.symbol);
      setCustomPairInput('');
    } catch (err: any) {
      setErrorMsg(err?.message || `Pair "${raw}" not found on Binance.`);
      setIsLoading(false);
    }
  };

  const handleAutoFitRange = () => {
    if (candles.length === 0) return;
    const bounds = buildAutoGridBounds(candles, candles[candles.length - 1].close);
    setLowerPrice(bounds.lowerPrice);
    setUpperPrice(bounds.upperPrice);
    const updatedCfg: BotConfig = {
      ...buildCurrentBotConfig(),
      lowerPrice: bounds.lowerPrice,
      upperPrice: bounds.upperPrice,
    };
    void runHistoricalSimulation(symbol, strategy, period, interval, updatedCfg, false);
  };

  const handleResetDefaults = () => {
    setSelectedBotId('CUSTOM');
    setPeriod('30D');
    setInterval('1h');
    setInitialBalance(10000);
    setInvestmentAmount(5000);
    setFeeRatePct(strategy === 'FUTURES_GRID' ? 0.04 : 0.1);
    setSlippagePct(0.05);
    setGridCount(8);
    setSpacing('ARITHMETIC');
    setTrailingUpGridEnabled(true);
    setBaseOrderSize(1000);
    setSafetyOrderSize(1200);
    setMaxSafetyOrders(3);
    setPriceDeviation(2.0);
    setRsiPeriod(14);
    setRsiBuyThreshold(38);
    setRsiSellThreshold(66);
    setLeverage(5);
    setFuturesSide('LONG');
    setMarginType('ISOLATED');
    setTakeProfitPercent(3.0);
    setStopLossPercent(strategy === 'FUTURES_GRID' ? 3.0 : 0);
    setTrailingStopEnabled(true);
    setTrailingStopPercent(1.2);
    pendingAutoFitRef.current = true;
    void runHistoricalSimulation(symbol, strategy, '30D', '1h', undefined, true);
  };

  const handleExportCsv = () => {
    if (!result || !result.trades || result.trades.length === 0) return;
    const csv = formatBacktestTradesCsv(result);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `auvyq_backtest_${result.pair.replace('/', '_')}_${result.strategy}_${result.timeframe}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDeploy = (targetMode: Mode) => {
    const roiText = result
      ? `Backtested ${period} (${interval}): ${result.roiPercent >= 0 ? '+' : ''}${result.roiPercent}% ROI, ${result.winRate}% Win Rate, -${result.maxDrawdown}% Max DD over ${result.totalTrades} trades.`
      : `Configured from Strategy Backtest.`;

    if (onDeployStrategy) {
      onDeployStrategy({
        name: `${symbol.split('/')[0]} ${strategy.replace(/_/g, ' ')}`,
        symbol,
        strategy,
        targetMode,
        investmentAmount,
        lowerPrice,
        upperPrice,
        gridCount,
        spacing,
        trailingUpGridEnabled,
        baseOrderSize,
        safetyOrderSize,
        maxSafetyOrders,
        priceDeviation,
        rsiPeriod,
        rsiBuyThreshold,
        rsiSellThreshold,
        leverage,
        futuresSide: futuresSide === 'AUTO' ? undefined : futuresSide,
        marginType,
        takeProfitPercent,
        stopLossPercent,
        trailingStopEnabled,
        trailingStopPercent,
        rationale: roiText,
      });
    } else {
      onOpenCreateBot(symbol);
    }
  };

  const filteredTrades = useMemo(() => {
    const list = result?.trades || [];
    if (tradeFilter === 'ALL') return list;
    if (tradeFilter === 'WIN') return list.filter((t) => t.pnl !== null && t.pnl >= 0);
    if (tradeFilter === 'LOSS') return list.filter((t) => t.pnl !== null && t.pnl < 0);
    return list.filter((t) => t.pnl === null);
  }, [result?.trades, tradeFilter]);

  const searchableTickers = useMemo(() => {
    const map = new Map<string, CryptoTicker>();
    for (const tk of tickers) map.set(tk.symbol, tk);
    for (const tk of catalogPairs) {
      if (!map.has(tk.symbol)) map.set(tk.symbol, tk);
    }
    if (!map.has(symbol)) {
      const base = symbol.split('/')[0] || symbol;
      map.set(symbol, {
        symbol,
        name: base,
        baseAsset: base,
        quoteAsset: symbol.split('/')[1] || 'USDT',
        price: 0,
        change24h: 0,
        high24h: 0,
        low24h: 0,
        volume24h: 0,
        sparkline: [],
      });
    }
    return Array.from(map.values());
  }, [tickers, catalogPairs, symbol]);

  // SVG chart bounds
  const chartData = result?.equityCurve || [];
  const chartGeometry = useMemo(() => {
    if (chartData.length < 2) return null;
    const allValues = chartData.flatMap((pt) => [
      pt.equity,
      pt.buyHoldEquity ?? pt.equity,
    ]);
    const minVal = Math.min(...allValues) * 0.985;
    const maxVal = Math.max(...allValues) * 1.015;
    const range = maxVal - minVal || 1;
    const W = 720;
    const H = 220;
    const padY = 14;
    const innerH = H - padY * 2;

    const toX = (idx: number) => (idx / (chartData.length - 1)) * W;
    const toY = (v: number) => padY + innerH - ((v - minVal) / range) * innerH;

    const stratPoints = chartData.map((pt, i) => `${toX(i).toFixed(1)},${toY(pt.equity).toFixed(1)}`).join(' ');
    const bhPoints = chartData
      .map((pt, i) => `${toX(i).toFixed(1)},${toY(pt.buyHoldEquity ?? pt.equity).toFixed(1)}`)
      .join(' ');
    const areaPoints = `0,${H} ${stratPoints} ${W},${H}`;

    return {
      W,
      H,
      minVal,
      maxVal,
      stratPoints,
      bhPoints,
      areaPoints,
      toX,
      toY,
    };
  }, [chartData]);

  const activeHoverPoint =
    hoverIdx !== null && chartData[hoverIdx] ? chartData[hoverIdx] : chartData[chartData.length - 1] || null;

  const sourceLabel =
    dataSource === 'BINANCE_LIVE'
      ? strategy === 'FUTURES_GRID'
        ? 'Binance Futures Historical'
        : 'Binance Spot Historical'
      : dataSource === 'BINANCE_DIRECT'
      ? 'Binance Direct REST Historical'
      : 'Simulated Offline Curve';

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 sm:p-6 space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-lg font-extrabold text-white tracking-tight flex items-center gap-2">
            <BarChart2 className="w-5 h-5 text-amber-400 shrink-0" />
            <span>Strategy Backtest</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Validate bot configurations on historical Binance OHLCV candles before deploying in Paper or Real mode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={isLoading}
            className="px-3.5 py-2 bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={() => void runHistoricalSimulation(symbol, strategy, period, interval)}
            disabled={isLoading}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold text-xs rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isLoading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-slate-950" />
            )}
            <span>{isLoading ? 'Running Simulation...' : 'Run Backtest'}</span>
          </button>
        </div>
      </div>

      {/* Configuration Workspace */}
      <div className="space-y-5 bg-slate-950 border border-slate-800 rounded-xl p-4 sm:p-5">
        {/* Top Row: Load Existing Bot + Pair Picker + Custom Pair Lookup */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Load Existing Bot Config
            </label>
            <select
              value={selectedBotId}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'CUSTOM') {
                  setSelectedBotId('CUSTOM');
                  return;
                }
                const found = bots.find((b) => b.id === val);
                if (found) applyBotToForm(found);
              }}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
            >
              <option value="CUSTOM">Custom Configuration</option>
              {bots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.pair} · {b.strategy})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Market Pair ({searchableTickers.length} Coins)
            </label>
            <CoinSearchSelect
              tickers={searchableTickers}
              value={symbol}
              accent="amber"
              placeholder="Search coin (BTC, SOL, PEPE...)"
              ariaLabel="Search backtest market pair"
              onChange={(nextSym) => {
                setSelectedBotId('CUSTOM');
                pendingAutoFitRef.current = true;
                setSymbol(nextSym);
              }}
              onLookupPair={async (q) => {
                const validated = await validateAndFetchBinancePair(q);
                setCatalogPairs((prev) =>
                  prev.some((p) => p.symbol === validated.symbol) ? prev : [validated, ...prev]
                );
                setSelectedBotId('CUSTOM');
                pendingAutoFitRef.current = true;
                return validated;
              }}
            />
          </div>

          <form onSubmit={handleLoadCustomPair}>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Test Any Binance Pair
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={customPairInput}
                onChange={(e) => setCustomPairInput(e.target.value)}
                placeholder="e.g. PEPE/USDT, SUI"
                className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-amber-500"
              />
              <button
                type="submit"
                disabled={isLoading || !customPairInput.trim()}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-medium rounded-lg border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Load Pair
              </button>
            </div>
          </form>
        </div>

        {/* Strategy Selection Strip */}
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-2">
            Strategy Architecture
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {STRATEGY_OPTIONS.map((st) => {
              const active = strategy === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    setStrategy(st.id);
                    setFeeRatePct(st.id === 'FUTURES_GRID' ? 0.04 : 0.1);
                    setStopLossPercent(st.id === 'FUTURES_GRID' ? 3.0 : 0);
                  }}
                  className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500/15 border-amber-500/60 text-white'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-bold truncate">{st.label}</div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">{st.summary}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Lookback, Timeframe & Capital Controls */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-800/80">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">Lookback Window</label>
            <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-lg">
              {PERIOD_OPTIONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`py-1.5 text-[11px] font-mono font-bold rounded transition-colors cursor-pointer ${
                    period === p ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">Candle Interval</label>
            <div className="grid grid-cols-4 gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-lg">
              {INTERVAL_OPTIONS.map((iv) => (
                <button
                  key={iv}
                  type="button"
                  onClick={() => setInterval(iv)}
                  className={`py-1.5 text-[11px] font-mono font-bold rounded transition-colors cursor-pointer ${
                    interval === iv ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {iv}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">Starting Capital ($)</label>
            <input
              type="number"
              min="50"
              step="100"
              value={initialBalance}
              onChange={(e) => setInitialBalance(Math.max(50, parseFloat(e.target.value) || 10000))}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">Bot Allocation ($)</label>
            <input
              type="number"
              min="50"
              step="100"
              value={investmentAmount}
              onChange={(e) => setInvestmentAmount(Math.max(50, parseFloat(e.target.value) || 5000))}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">Trading Fee (%)</label>
            <input
              type="number"
              min="0"
              max="1"
              step="0.01"
              value={feeRatePct}
              onChange={(e) => setFeeRatePct(Math.max(0, parseFloat(e.target.value) || 0))}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-amber-500"
            />
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1.5">Slippage (%)</label>
            <input
              type="number"
              min="0"
              max="1"
              step="0.01"
              value={slippagePct}
              onChange={(e) => setSlippagePct(Math.max(0, parseFloat(e.target.value) || 0))}
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Strategy-Specific Parameters */}
        <div className="pt-3 border-t border-slate-800/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-cyan-400" />
              <span>Strategy & Risk Parameters</span>
            </span>
            {(strategy === 'GRID' || strategy === 'FUTURES_GRID') && (
              <button
                type="button"
                onClick={handleAutoFitRange}
                disabled={candles.length === 0}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-700 rounded text-[11px] font-mono font-medium transition-colors cursor-pointer disabled:opacity-40"
              >
                Auto-Fit Price Range
              </button>
            )}
          </div>

          {(strategy === 'GRID' || strategy === 'FUTURES_GRID') && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Lower Price ($)</label>
                <input
                  type="number"
                  step="any"
                  value={lowerPrice}
                  onChange={(e) => setLowerPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Upper Price ($)</label>
                <input
                  type="number"
                  step="any"
                  value={upperPrice}
                  onChange={(e) => setUpperPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Grid Levels</label>
                <input
                  type="number"
                  min="2"
                  max="50"
                  value={gridCount}
                  onChange={(e) => setGridCount(Math.max(2, Math.min(50, parseInt(e.target.value, 10) || 8)))}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono tabular-nums"
                />
              </div>

              {strategy === 'GRID' ? (
                <>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Grid Spacing</label>
                    <select
                      value={spacing}
                      onChange={(e) => setSpacing(e.target.value as 'ARITHMETIC' | 'GEOMETRIC')}
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono"
                    >
                      <option value="ARITHMETIC">Arithmetic</option>
                      <option value="GEOMETRIC">Geometric</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => setTrailingUpGridEnabled((v) => !v)}
                      className={`w-full py-1.5 px-2.5 rounded text-xs font-mono font-bold border transition-colors cursor-pointer ${
                        trailingUpGridEnabled
                          ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                          : 'bg-slate-900 text-slate-400 border-slate-800'
                      }`}
                    >
                      Up-Grid: {trailingUpGridEnabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Direction & Margin</label>
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => setFuturesSide('AUTO')}
                        className={`py-1.5 text-xs font-mono font-bold rounded border cursor-pointer ${
                          futuresSide === 'AUTO'
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                            : 'bg-slate-900 text-slate-400 border-slate-800'
                        }`}
                      >
                        AUTO
                      </button>
                      <button
                        type="button"
                        onClick={() => setFuturesSide('LONG')}
                        className={`py-1.5 text-xs font-mono font-bold rounded border cursor-pointer ${
                          futuresSide === 'LONG'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-slate-900 text-slate-400 border-slate-800'
                        }`}
                      >
                        LONG
                      </button>
                      <button
                        type="button"
                        onClick={() => setFuturesSide('SHORT')}
                        className={`py-1.5 text-xs font-mono font-bold rounded border cursor-pointer ${
                          futuresSide === 'SHORT'
                            ? 'bg-red-500/20 text-red-300 border-red-500/40'
                            : 'bg-slate-900 text-slate-400 border-slate-800'
                        }`}
                      >
                        SHORT
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">Leverage (x)</label>
                    <select
                      value={leverage}
                      onChange={(e) => setLeverage(Number(e.target.value) || 5)}
                      className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-amber-300 font-mono font-bold"
                    >
                      {[1, 2, 3, 5, 10, 15, 20, 25, 50].map((lv) => (
                        <option key={lv} value={lv}>
                          {lv}x {marginType}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>
          )}

          {strategy === 'DCA' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Base Order ($)</label>
                <input
                  type="number"
                  min="25"
                  value={baseOrderSize}
                  onChange={(e) => setBaseOrderSize(Math.max(25, parseFloat(e.target.value) || 1000))}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Safety Order ($)</label>
                <input
                  type="number"
                  min="25"
                  value={safetyOrderSize}
                  onChange={(e) => setSafetyOrderSize(Math.max(25, parseFloat(e.target.value) || 1000))}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Max Safety Orders</label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={maxSafetyOrders}
                  onChange={(e) => setMaxSafetyOrders(Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 3)))}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Price Step Deviation (%)</label>
                <input
                  type="number"
                  min="0.4"
                  max="15"
                  step="0.2"
                  value={priceDeviation}
                  onChange={(e) => setPriceDeviation(Math.max(0.4, parseFloat(e.target.value) || 2.0))}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono tabular-nums"
                />
              </div>
            </div>
          )}

          {strategy === 'RSI_MOMENTUM' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">RSI Period</label>
                <input
                  type="number"
                  min="4"
                  max="30"
                  value={rsiPeriod}
                  onChange={(e) => setRsiPeriod(Math.max(4, Math.min(30, parseInt(e.target.value, 10) || 14)))}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-white font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Buy Below RSI (Oversold)</label>
                <input
                  type="number"
                  min="10"
                  max="60"
                  value={rsiBuyThreshold}
                  onChange={(e) => setRsiBuyThreshold(Math.max(10, Math.min(60, parseInt(e.target.value, 10) || 38)))}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-emerald-400 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Sell Above RSI (Overbought)</label>
                <input
                  type="number"
                  min="50"
                  max="90"
                  value={rsiSellThreshold}
                  onChange={(e) => setRsiSellThreshold(Math.max(50, Math.min(90, parseInt(e.target.value, 10) || 66)))}
                  className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-red-400 font-mono tabular-nums"
                />
              </div>
            </div>
          )}

          {/* Global Risk Controls (all strategies) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Take Profit Target (%)</label>
              <input
                type="number"
                min="0.2"
                step="0.2"
                value={takeProfitPercent}
                onChange={(e) => setTakeProfitPercent(Math.max(0.2, parseFloat(e.target.value) || 3.0))}
                className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-emerald-400 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Stop Loss (%) {stopLossPercent === 0 ? '· Spot Hold' : ''}
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={stopLossPercent}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setStopLossPercent(Number.isFinite(v) && v >= 0 ? v : 0);
                }}
                className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-red-400 font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Trailing Stop Lock-In</label>
              <button
                type="button"
                onClick={() => setTrailingStopEnabled((v) => !v)}
                className={`w-full py-1.5 px-2.5 rounded text-xs font-mono font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  trailingStopEnabled
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-900 text-slate-400 border-slate-800'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{trailingStopEnabled ? 'Enabled' : 'Disabled'}</span>
              </button>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Trailing Callback (%)</label>
              <input
                type="number"
                min="0.2"
                max="10"
                step="0.2"
                disabled={!trailingStopEnabled}
                value={trailingStopPercent}
                onChange={(e) => setTrailingStopPercent(Math.max(0.2, Math.min(10, parseFloat(e.target.value) || 1.2)))}
                className="w-full bg-slate-900 border border-slate-800 rounded px-2.5 py-1.5 text-xs text-cyan-300 font-mono tabular-nums disabled:opacity-40"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Error State */}
      {errorMsg && (
        <div className="p-4 bg-red-950/30 border border-red-800/60 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-red-300 font-mono">{errorMsg}</div>
          <button
            type="button"
            onClick={() => void runHistoricalSimulation(symbol, strategy, period, interval, undefined, true)}
            className="px-3 py-1.5 bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/40 rounded-lg text-xs font-medium cursor-pointer"
          >
            Retry Fetch
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="space-y-4" aria-busy="true" aria-label="Loading backtest results">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="h-16 bg-slate-950 border border-slate-800 rounded-lg animate-pulse" />
            ))}
          </div>
          <div className="h-64 bg-slate-950 border border-slate-800 rounded-xl animate-pulse" />
        </div>
      )}

      {/* Populated Simulation Results */}
      {!isLoading && result && (
        <div className="space-y-6">
          {/* Clean Unboxed Metadata Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-200 font-semibold">{result.pair}</span>
              <span aria-hidden="true">·</span>
              <span>{sourceLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{result.candleCount || candles.length} candles ({interval})</span>
              <span aria-hidden="true">·</span>
              <span>{result.timeframe} lookback</span>
            </div>
            <div className="tabular-nums">
              Total Fees: <span className="text-slate-200">${(result.totalFeesPaid ?? 0).toFixed(2)}</span>
              <span className="mx-2 text-slate-600">·</span>
              Trades: <span className="text-slate-200">{result.totalTrades}</span>
            </div>
          </div>

          {/* 6-Column KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg">
              <span className="text-[11px] text-slate-400 block">Net Profit</span>
              <span
                className={`text-base font-extrabold font-mono tabular-nums ${
                  result.netProfit >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {result.netProfit >= 0 ? '+' : ''}${result.netProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums block mt-0.5">
                Final ${result.finalBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>

            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg">
              <span className="text-[11px] text-slate-400 block">Strategy ROI</span>
              <span
                className={`text-base font-extrabold font-mono tabular-nums ${
                  result.roiPercent >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {result.roiPercent >= 0 ? '+' : ''}{result.roiPercent.toFixed(2)}%
              </span>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums block mt-0.5">
                Buy & Hold {(result.buyAndHoldRoiPercent ?? 0) >= 0 ? '+' : ''}{(result.buyAndHoldRoiPercent ?? 0).toFixed(2)}%
              </span>
            </div>

            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg">
              <span className="text-[11px] text-slate-400 block">Win Rate</span>
              <span className="text-base font-extrabold text-cyan-400 font-mono tabular-nums">
                {result.winRate.toFixed(1)}%
              </span>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums block mt-0.5">
                {result.winCount ?? 0}W / {result.lossCount ?? 0}L closed
              </span>
            </div>

            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg">
              <span className="text-[11px] text-slate-400 block">Max Drawdown</span>
              <span className="text-base font-extrabold text-red-400 font-mono tabular-nums">
                -{result.maxDrawdown.toFixed(2)}%
              </span>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums block mt-0.5">
                -${(result.maxDrawdownUsd ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} peak drop
              </span>
            </div>

            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg">
              <span className="text-[11px] text-slate-400 block">Profit Factor</span>
              <span className="text-base font-extrabold text-slate-100 font-mono tabular-nums">
                {result.profitFactor.toFixed(2)}
              </span>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums block mt-0.5">
                Avg Trade {(result.avgTradePnl ?? 0) >= 0 ? '+' : ''}${(result.avgTradePnl ?? 0).toFixed(2)}
              </span>
            </div>

            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg">
              <span className="text-[11px] text-slate-400 block">Sharpe / Sortino</span>
              <span className="text-base font-extrabold text-amber-400 font-mono tabular-nums">
                {result.sharpeRatio.toFixed(2)}
              </span>
              <span className="text-[11px] text-slate-500 font-mono tabular-nums block mt-0.5">
                Sortino {(result.sortinoRatio ?? result.sharpeRatio).toFixed(2)}
              </span>
            </div>
          </div>

          {/* Interactive Strategy vs Buy & Hold Equity Curve */}
          <div className="p-4 sm:p-5 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
              <div className="flex items-center gap-4">
                <span className="font-sans font-bold text-white flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-emerald-400" />
                  <span>Portfolio Equity vs Buy & Hold</span>
                </span>
                <span className="flex items-center gap-1.5 text-slate-300">
                  <span className={`w-3 h-0.5 inline-block ${result.netProfit >= 0 ? 'bg-emerald-400' : 'bg-red-400'}`} />
                  <span>Strategy</span>
                </span>
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span className="w-3 h-0.5 border-t border-dashed border-cyan-400 inline-block" />
                  <span>Buy & Hold</span>
                </span>
              </div>

              {activeHoverPoint && (
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-300 tabular-nums">
                  <span className="text-slate-400">{activeHoverPoint.time}</span>
                  {activeHoverPoint.price !== undefined && (
                    <span>Price ${activeHoverPoint.price.toLocaleString()}</span>
                  )}
                  <span className={activeHoverPoint.equity >= initialBalance ? 'text-emerald-400 font-bold' : 'text-red-400 font-bold'}>
                    Strategy ${activeHoverPoint.equity.toLocaleString()}
                  </span>
                  {activeHoverPoint.buyHoldEquity !== undefined && (
                    <span className="text-cyan-400">
                      B&H ${activeHoverPoint.buyHoldEquity.toLocaleString()}
                    </span>
                  )}
                  {activeHoverPoint.drawdownPct !== undefined && (
                    <span className="text-red-400">
                      DD -{activeHoverPoint.drawdownPct.toFixed(2)}%
                    </span>
                  )}
                </div>
              )}
            </div>

            {chartGeometry && (
              <div className="h-56 w-full relative pt-2">
                <svg
                  className="w-full h-full overflow-visible"
                  viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
                  preserveAspectRatio="none"
                  onMouseMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const idx = Math.round(relX * (chartData.length - 1));
                    setHoverIdx(idx);
                  }}
                  onMouseLeave={() => setHoverIdx(null)}
                >
                  <defs>
                    <linearGradient id="btEquityGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={result.netProfit >= 0 ? '#10B981' : '#EF4444'}
                        stopOpacity="0.35"
                      />
                      <stop
                        offset="100%"
                        stopColor={result.netProfit >= 0 ? '#10B981' : '#EF4444'}
                        stopOpacity="0.0"
                      />
                    </linearGradient>
                  </defs>

                  {/* Horizontal reference grid */}
                  {[0.2, 0.5, 0.8].map((pct) => (
                    <line
                      key={pct}
                      x1="0"
                      y1={chartGeometry.H * pct}
                      x2={chartGeometry.W}
                      y2={chartGeometry.H * pct}
                      stroke="#1E293B"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                  ))}

                  {/* Initial Balance Baseline */}
                  <line
                    x1="0"
                    y1={chartGeometry.toY(initialBalance)}
                    x2={chartGeometry.W}
                    y2={chartGeometry.toY(initialBalance)}
                    stroke="#475569"
                    strokeWidth="1"
                    strokeDasharray="2 3"
                  />

                  {/* Buy & Hold Benchmark */}
                  <polyline
                    fill="none"
                    stroke="#22D3EE"
                    strokeWidth="1.6"
                    strokeDasharray="5 4"
                    opacity="0.75"
                    points={chartGeometry.bhPoints}
                  />

                  {/* Strategy Equity Area + Line */}
                  <polygon fill="url(#btEquityGrad)" points={chartGeometry.areaPoints} />
                  <polyline
                    fill="none"
                    stroke={result.netProfit >= 0 ? '#10B981' : '#EF4444'}
                    strokeWidth="2.4"
                    points={chartGeometry.stratPoints}
                  />

                  {/* Hover Crosshair */}
                  {hoverIdx !== null && chartData[hoverIdx] && (
                    <g>
                      <line
                        x1={chartGeometry.toX(hoverIdx)}
                        y1="0"
                        x2={chartGeometry.toX(hoverIdx)}
                        y2={chartGeometry.H}
                        stroke="#94A3B8"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                      <circle
                        cx={chartGeometry.toX(hoverIdx)}
                        cy={chartGeometry.toY(chartData[hoverIdx].equity)}
                        r="4.5"
                        fill={result.netProfit >= 0 ? '#10B981' : '#EF4444'}
                        stroke="#0F172A"
                        strokeWidth="2"
                      />
                    </g>
                  )}
                </svg>
              </div>
            )}
          </div>

          {/* Simulated Execution Trade Log */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <ArrowDownUp className="w-3.5 h-3.5 text-amber-400" />
                  <span>Simulated Trade Log</span>
                </span>

                <div className="flex items-center gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-lg">
                  {(['ALL', 'WIN', 'LOSS', 'ENTRY'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setTradeFilter(tab)}
                      className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        tradeFilter === tab
                          ? 'bg-slate-800 text-white font-bold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tab === 'ALL'
                        ? `All (${(result.trades || []).length})`
                        : tab === 'WIN'
                        ? `Wins (${result.winCount ?? 0})`
                        : tab === 'LOSS'
                        ? `Losses (${result.lossCount ?? 0})`
                        : 'Entries'}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={!result.trades || result.trades.length === 0}
                className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-slate-200 border border-slate-800 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV</span>
              </button>
            </div>

            {filteredTrades.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-xs text-slate-300 font-medium">
                  {(result.trades || []).length === 0
                    ? 'No trades were triggered under these parameters across the selected historical window.'
                    : `No ${tradeFilter.toLowerCase()} trades match this filter.`}
                </p>
                <p className="text-[11px] text-slate-500">
                  {strategy === 'GRID' || strategy === 'FUTURES_GRID'
                    ? 'Historical price action may have moved outside your Grid Lower/Upper bounds.'
                    : 'Try widening the lookback period or adjusting entry thresholds.'}
                </p>
                {(strategy === 'GRID' || strategy === 'FUTURES_GRID') && (result.trades || []).length === 0 && (
                  <button
                    type="button"
                    onClick={handleAutoFitRange}
                    className="mt-2 px-3 py-1.5 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded-lg text-xs font-medium cursor-pointer"
                  >
                    Auto-Fit Range to Historical Candles
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead className="bg-slate-900/90 text-[11px] text-slate-400 sticky top-0 border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">#</th>
                      <th className="py-2.5 px-3 font-medium">Time</th>
                      <th className="py-2.5 px-3 font-medium">Side</th>
                      <th className="py-2.5 px-3 font-medium text-right">Price</th>
                      <th className="py-2.5 px-3 font-medium text-right">Qty</th>
                      <th className="py-2.5 px-3 font-medium text-right">Fee</th>
                      <th className="py-2.5 px-3 font-medium text-right">Realized PnL</th>
                      <th className="py-2.5 px-3 font-medium">Trigger Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 tabular-nums">
                    {filteredTrades.slice(0, 100).map((t: BacktestTradeRecord, idx) => {
                      const isBuySide = t.side === 'BUY' || t.side === 'LONG_ENTRY';
                      const isShortEntry = t.side === 'SHORT_ENTRY';
                      return (
                        <tr key={t.id} className="hover:bg-slate-900/50 transition-colors">
                          <td className="py-2 px-3 text-slate-500">{idx + 1}</td>
                          <td className="py-2 px-3 text-slate-300 whitespace-nowrap">{t.time}</td>
                          <td className="py-2 px-3 font-bold whitespace-nowrap">
                            <span
                              className={
                                isBuySide
                                  ? 'text-emerald-400'
                                  : isShortEntry
                                  ? 'text-amber-400'
                                  : 'text-cyan-400'
                              }
                            >
                              {t.side}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right text-white">
                            ${t.price.toLocaleString()}
                          </td>
                          <td className="py-2 px-3 text-right text-slate-300">{t.quantity}</td>
                          <td className="py-2 px-3 text-right text-slate-400">${t.fee.toFixed(2)}</td>
                          <td className="py-2 px-3 text-right font-bold">
                            {t.pnl !== null ? (
                              <span className={t.pnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                                {t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)} ({t.pnlPct !== null && t.pnlPct >= 0 ? '+' : ''}{t.pnlPct?.toFixed(2)}%)
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-slate-300 font-sans max-w-xs truncate">
                            {t.reason}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pre-Deployment Action Strip: Paper or Real Mode */}
          <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-white">
                Ready to deploy this tested configuration?
              </div>
              <p className="text-[11px] text-slate-400">
                Carries your exact {result.pair} {result.strategy} thresholds, investment (${investmentAmount.toLocaleString()}), and risk limits directly into bot setup.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleDeploy('PAPER')}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Deploy in Paper Mode
              </button>

              <button
                type="button"
                onClick={() => handleDeploy('LIVE')}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Deploy in Real (Live) Mode
              </button>

              {currentMode === 'DEMO' && (
                <button
                  type="button"
                  onClick={() => handleDeploy('DEMO')}
                  className="px-4 py-2 bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-500/40 font-bold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Deploy in Demo Mode
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
