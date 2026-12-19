import React, { useState, useEffect } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  Bot, 
  ArrowDownRight, 
  Layers, 
  Activity, 
  BarChart2, 
  Search,
  CheckCircle2,
  ShieldCheck,
  RefreshCw,
  Plus,
  Trash2,
  Flame,
  Clock,
  Newspaper,
  ArrowUpRight,
  Maximize2,
  Minimize2,
  X,
  ChevronDown,
  Wallet,
  Sparkles,
  ShieldAlert,
  Pencil,
  Check
} from 'lucide-react';
import { CryptoTicker, BotModel, Mode, DailyLossProtection, CryptoNewsItem } from '../../types/trading';
import { Language, t } from '../../services/languageService';
import { calculateWinRate } from '../../services/botExecutionEngine';
import { newsService } from '../../services/newsService';
import { CircuitBreakerAlertBanner } from '../Risk/CircuitBreakerAlertBanner';
import { RunningNewsTicker } from '../News/RunningNewsTicker';
import { ProfitLossCalculator } from './ProfitLossCalculator';

import { validateAndFetchBinancePair } from '../../services/marketData';
import { MarketHeatmapSection } from './MarketHeatmapSection';
import { LiveChartAnalysisSection } from './LiveChartAnalysisSection';
import { TradingViewBotPreset } from './TradingViewChart';

interface MarketOverviewProps {
  tickers: CryptoTicker[];
  bots: BotModel[];
  mode: Mode;
  setMode?: (mode: Mode) => void;
  paperBalance: number;
  demoBalance?: number;
  liveBalance?: number;
  reservedBalance?: number;
  totalEquity?: number;
  spotMarketValue?: number;
  unrealizedPnl?: number;
  futuresPaperBalance?: number;
  futuresLockedMargin?: number;
  futuresUnrealizedPnl?: number;
  futuresTotalEquity?: number;
  spotInvestedCapital?: number;
  futuresInitialBalance?: number;
  onUpdateSimulatedBalance?: (targetMode: 'PAPER' | 'DEMO', amount: number) => void;
  onUpdateFuturesPaperBalance?: (amount: number) => void;
  onReleaseIdleSpotToUsdt?: () => void;
  connectedExchangeName?: string | null;
  connectedDemoExchangeName?: string | null;
  onOpenExchangeSettings?: () => void;
  language?: Language;
  lastSyncedTime?: string;
  isLiveSyncing?: boolean;
  dailyLossProtection?: DailyLossProtection;
  news?: CryptoNewsItem[];
  onSelectNewsItem?: (item: CryptoNewsItem) => void;
  onOpenNewsDrawer?: () => void;
  onRefreshNews?: () => void;
  isRefreshingNews?: boolean;
  onRefreshLiveFeed?: () => void;
  onOpenQuickTrade: (symbol?: string) => void;
  onOpenCreateBot: (symbol?: string, preset?: TradingViewBotPreset) => void;
  onOpenAutoSpotLauncher?: () => void;
  onOpenAutoFuturesLauncher?: () => void;
  onOpenCopilot: () => void;
  onSelectTab: (tab: 'home' | 'bots' | 'education' | 'demo-api' | 'history' | 'settings') => void;
  onOpenAddPair?: () => void;
  onEnsureTicker?: (ticker: CryptoTicker) => void;
  onRemovePair?: (symbol: string) => void;
  onResumeBots?: () => void;
}

export const MarketOverview: React.FC<MarketOverviewProps> = ({
  tickers,
  bots,
  mode,
  setMode,
  paperBalance,
  demoBalance = 0,
  liveBalance = 0,
  reservedBalance = 0,
  totalEquity,
  spotMarketValue = 0,
  unrealizedPnl = 0,
  futuresPaperBalance = 5000,
  futuresLockedMargin = 0,
  futuresUnrealizedPnl = 0,
  futuresTotalEquity,
  spotInvestedCapital,
  futuresInitialBalance,
  onUpdateSimulatedBalance,
  onUpdateFuturesPaperBalance,
  onReleaseIdleSpotToUsdt,
  connectedExchangeName = null,
  connectedDemoExchangeName = null,
  onOpenExchangeSettings,
  language = 'en',
  lastSyncedTime = 'Live',
  isLiveSyncing = false,
  news = [],
  onSelectNewsItem,
  onOpenNewsDrawer,
  onRefreshNews,
  isRefreshingNews = false,
  onRefreshLiveFeed,
  onOpenQuickTrade,
  onOpenCreateBot,
  onOpenAutoSpotLauncher,
  onOpenAutoFuturesLauncher,
  onOpenCopilot,
  onSelectTab,
  onOpenAddPair,
  onEnsureTicker,
  onRemovePair,
  dailyLossProtection,
  onResumeBots,
}) => {
  const [selectedSymbol, setSelectedSymbol] = useState<string>('BTC/USDT');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLookingUpBinance, setIsLookingUpBinance] = useState(false);
  const [coinLookupError, setCoinLookupError] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<'all' | 'gainers' | 'volume'>('all');
  const [isEditingBalance, setIsEditingBalance] = useState<boolean>(false);
  const [balanceInput, setBalanceInput] = useState<string>('');
  const [balanceError, setBalanceError] = useState<string | null>(null);

  const openBalanceEditor = () => {
    if (mode !== 'PAPER' || !onUpdateSimulatedBalance) return;
    setBalanceInput(String(Number(paperBalance.toFixed(2))));
    setBalanceError(null);
    setIsEditingBalance(true);
  };

  const submitBalanceEdit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (mode !== 'PAPER' || !onUpdateSimulatedBalance) return;
    const parsed = Number(balanceInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100000000) {
      setBalanceError('Enter a valid amount between $0 and $100,000,000 USDT');
      return;
    }
    onUpdateSimulatedBalance('PAPER', parsed);
    setBalanceError(null);
    setIsEditingBalance(false);
  };



  const selectedTicker = tickers.find((t) => t.symbol === selectedSymbol) || tickers[0];



  // Active bot statistics scoped strictly to the active trading mode (PAPER / DEMO / LIVE)
  const modeBots = bots.filter((b) => (b.mode || 'PAPER') === mode);
  const activeBots = modeBots.filter((b) => b.status === 'RUNNING');
  const runningSpotBotsCount = activeBots.filter((b) => b.strategy !== 'FUTURES_GRID').length;
  const totalPnL = modeBots.reduce((acc, b) => acc + b.totalPnL, 0);
  const totalCapital = modeBots.reduce((acc, b) => acc + (b.config?.investmentAmount || 0), 0);
  const paperInvestedBasis =
    mode === 'PAPER' && spotInvestedCapital !== undefined && futuresInitialBalance !== undefined
      ? Math.max(0, spotInvestedCapital + futuresInitialBalance)
      : totalCapital;
  const totalPnlPct = paperInvestedBasis > 0 ? ((totalPnL / paperInvestedBasis) * 100).toFixed(1) : '0.0';
  const totalTrades = modeBots.reduce((acc, b) => acc + b.tradesExecuted, 0);
  const totalWins = modeBots.reduce((acc, b) => acc + b.winCount, 0);
  const totalLosses = modeBots.reduce((acc, b) => acc + b.lossCount, 0);
  const settledTrades = totalWins + totalLosses;
  const computedWinRate = calculateWinRate(totalWins, totalLosses);
  const winRate = computedWinRate !== null ? computedWinRate.toFixed(1) : '0.0';

  // Filter tickers cleanly by symbol, base asset, or full coin name
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const strippedSearch = normalizedSearch.replace(/[^a-z0-9]/g, '');
  const searchFilteredTickers = tickers.filter((t) => {
    if (!normalizedSearch) return true;
    return (
      t.symbol.toLowerCase().includes(normalizedSearch) ||
      t.symbol.toLowerCase().replace('/', '').includes(strippedSearch) ||
      t.baseAsset.toLowerCase().includes(strippedSearch) ||
      t.name.toLowerCase().includes(normalizedSearch)
    );
  });

  const filteredTickers = searchFilteredTickers.filter((t) => {
    if (filterCategory === 'gainers') return t.change24h > 0;
    if (filterCategory === 'volume') return t.volume24h > 3000000000;
    return true;
  });

  const handleFindCoinOnBinance = async () => {
    const raw = searchQuery.trim();
    if (!raw || isLookingUpBinance) return;
    setIsLookingUpBinance(true);
    setCoinLookupError(null);
    try {
      const found = await validateAndFetchBinancePair(raw);
      if (onEnsureTicker) {
        onEnsureTicker(found);
      }
      setSelectedSymbol(found.symbol);
      setSearchQuery(found.baseAsset);
    } catch (err: any) {
      setCoinLookupError(err?.message || `Coin "${raw.toUpperCase()}" not found on Binance.`);
    } finally {
      setIsLookingUpBinance(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      
      {/* Dashboard Trading Mode Bar: Paper trade, Demo trade, Live (Real Trade) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-4 shadow-xl space-y-3 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          {/* Left: Mode Segmented Switcher (fits 3 columns cleanly on mobile without clipping) */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
            <span className="text-[11px] font-mono font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 shrink-0">
              <span className={`w-2 h-2 rounded-full ${mode === 'LIVE' ? 'bg-amber-400 animate-ping' : mode === 'DEMO' ? 'bg-purple-400 animate-pulse' : 'bg-emerald-400 animate-pulse'}`} />
              Trading Mode:
            </span>

            <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl w-full sm:w-auto">
              {/* 1. Paper Trade */}
              <button
                type="button"
                onClick={() => setMode && setMode('PAPER')}
                className={`px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-mono font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  mode === 'PAPER'
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-sm'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${mode === 'PAPER' ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                <span>Paper</span>
                <span className="hidden md:inline text-[9px] px-1 rounded bg-emerald-950 text-emerald-300 border border-emerald-800/80">
                  Simulated
                </span>
              </button>

              {/* 2. Demo Trade */}
              <button
                type="button"
                onClick={() => setMode && setMode('DEMO')}
                className={`px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-mono font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  mode === 'DEMO'
                    ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-sm'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${mode === 'DEMO' ? 'bg-purple-400' : 'bg-slate-600'}`} />
                <span>Demo</span>
                <span className="hidden md:inline text-[9px] px-1 rounded bg-purple-950 text-purple-300 border border-purple-800/80">
                  Demo API
                </span>
              </button>

              {/* 3. Live (Real Trade) */}
              <button
                type="button"
                onClick={() => setMode && setMode('LIVE')}
                className={`px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-mono font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  mode === 'LIVE'
                    ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-sm'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${mode === 'LIVE' ? 'bg-amber-400' : 'bg-slate-600'}`} />
                <span>Real (Live)</span>
                <span className="hidden md:inline text-[9px] px-1 rounded bg-amber-950 text-amber-300 border border-amber-800/80">
                  Real Market
                </span>
              </button>
            </div>
          </div>

          {/* Right: Active Mode Balance & Quick Execution Action */}
          <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-800/80">
            <div className={`flex items-center gap-2 px-3 py-1.5 bg-slate-950 border rounded-xl text-xs font-mono ${
              mode === 'LIVE' ? 'border-amber-500/40' : mode === 'DEMO' ? 'border-purple-500/40' : 'border-emerald-500/30'
            }`}>
              <Wallet className={`w-3.5 h-3.5 shrink-0 ${
                mode === 'LIVE' ? 'text-amber-400' : mode === 'DEMO' ? 'text-purple-400' : 'text-emerald-400'
              }`} />
              <div className="flex flex-col sm:flex-row sm:items-center sm:gap-1.5 leading-tight">
                <span className="text-[10px] text-slate-500 uppercase">
                  {mode === 'LIVE' ? 'Real Live' : mode === 'DEMO' ? 'Demo API' : 'Spot Avail'}:
                </span>
                <span className={`font-bold tabular-nums ${
                  mode === 'LIVE' ? 'text-amber-400' : mode === 'DEMO' ? 'text-purple-300' : 'text-emerald-400'
                }`}>
                  ${(mode === 'LIVE' ? liveBalance : mode === 'DEMO' ? demoBalance : paperBalance).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT
                </span>
                {mode === 'PAPER' && (spotMarketValue + reservedBalance) > 0.01 && (
                  <span className={`text-[10px] tabular-nums flex items-center gap-1.5 ${runningSpotBotsCount === 0 ? 'text-amber-300' : 'text-cyan-300/90'}`}>
                    <span>
                      · {runningSpotBotsCount === 0
                        ? (language === 'ta' ? 'கையில் உள்ள Coins/Res' : 'Idle Holdings')
                        : 'In Trade'} ${(spotMarketValue + reservedBalance).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                    {runningSpotBotsCount === 0 && onReleaseIdleSpotToUsdt && (
                      <button
                        type="button"
                        onClick={onReleaseIdleSpotToUsdt}
                        className="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-amber-200 font-bold text-[10px] transition-colors cursor-pointer"
                        title={language === 'ta' ? 'இயங்காத Spot Coins/Reserved பணத்தை Spot Avail USDT-க்கு மாற்றவும்' : 'Convert idle Spot holdings & orphaned reservations back to Available USDT'}
                      >
                        {language === 'ta' ? 'USDT-க்கு மாற்று' : 'Release to USDT'}
                      </button>
                    )}
                  </span>
                )}
              </div>
              {mode === 'PAPER' && onUpdateSimulatedBalance && (
                <button
                  type="button"
                  onClick={() => (isEditingBalance ? setIsEditingBalance(false) : openBalanceEditor())}
                  className="ml-1 p-1 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/80 transition-colors cursor-pointer"
                  title="Change Paper Spot Balance"
                  aria-label="Change Paper Spot Balance"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>

            {mode === 'PAPER' && (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-950 border border-amber-500/30 rounded-xl text-xs font-mono leading-tight">
                <span className="text-[10px] text-amber-400/80 uppercase">Futures:</span>
                <span className="font-bold text-amber-300 tabular-nums">
                  ${futuresPaperBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                {futuresLockedMargin > 0.01 && (
                  <span className="text-[10px] text-amber-200/80 tabular-nums">
                    · Locked ${futuresLockedMargin.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                )}
                {totalEquity !== undefined && totalEquity > 0 && (
                  <span className="text-[10px] text-slate-300 tabular-nums">
                    · Paper Eq ${totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => onOpenQuickTrade(selectedSymbol)}
              className={`px-3 py-1.5 font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 shrink-0 shadow-md ${
                mode === 'LIVE'
                  ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-amber-950/40'
                  : mode === 'DEMO'
                  ? 'bg-purple-500 hover:bg-purple-400 text-slate-950 shadow-purple-950/40'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-950/40'
              }`}
            >
              <span>+ Quick Trade</span>
            </button>

            <button
              type="button"
              onClick={onOpenCopilot}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-cyan-300 bg-cyan-950/60 border border-cyan-800/80 rounded-xl hover:bg-cyan-900/80 transition-all shrink-0"
              title="AUVYQ AI Assistant"
            >
              <Sparkles className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
              <span>{t('copilot', language)}</span>
            </button>
          </div>
        </div>

        {/* Mode Context Strip showing exact environment status & quick action */}
        <div className={`px-3 py-2 rounded-xl border text-[11px] font-mono flex flex-wrap items-center justify-between gap-2 ${
          mode === 'LIVE'
            ? 'bg-amber-950/20 border-amber-500/30 text-amber-300'
            : mode === 'DEMO'
            ? 'bg-purple-950/20 border-purple-500/30 text-purple-300'
            : 'bg-emerald-950/20 border-emerald-500/25 text-emerald-300'
        }`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-bold uppercase shrink-0">
              {mode === 'LIVE' ? '🟡 REAL LIVE MODE' : mode === 'DEMO' ? '🟣 DEMO API SANDBOX' : '🟢 PAPER SIMULATED'}
            </span>
            <span className="text-slate-400 truncate">
              {mode === 'LIVE'
                ? connectedExchangeName
                  ? `Connected to ${connectedExchangeName} · Real orders & Live Wallet active`
                  : 'No exchange API key connected · Add Mainnet API & Secret Key in Settings to trade live'
                : mode === 'DEMO'
                ? connectedDemoExchangeName
                  ? `Connected to ${connectedDemoExchangeName} · Demo API & Secret verified`
                  : 'No Demo/Testnet API Key & Secret connected · Add key in Settings to confirm Demo trades & bots'
                : (spotMarketValue + reservedBalance + futuresLockedMargin) > 0.01 || (spotInvestedCapital !== undefined && futuresInitialBalance !== undefined)
                ? `${spotInvestedCapital !== undefined && futuresInitialBalance !== undefined ? `Inv: $${(spotInvestedCapital + futuresInitialBalance).toFixed(2)} · ` : ''}Spot Avail: $${paperBalance.toFixed(2)} + In-Trade: $${(spotMarketValue + reservedBalance).toFixed(2)} · Fut Avail: $${futuresPaperBalance.toFixed(2)} + Locked: $${futuresLockedMargin.toFixed(2)}${Math.abs(futuresUnrealizedPnl + unrealizedPnl) >= 0.01 ? ` · uPnL: ${(futuresUnrealizedPnl + unrealizedPnl) >= 0 ? '+' : '-'}$${Math.abs(futuresUnrealizedPnl + unrealizedPnl).toFixed(2)}` : ''}${totalEquity !== undefined ? ` · Total Paper Eq: $${totalEquity.toFixed(2)}` : ''}`
                : 'Zero-risk simulated USDT execution at live Binance market prices'}
            </span>
          </div>

          {mode === 'DEMO' && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => (onOpenExchangeSettings ? onOpenExchangeSettings() : onSelectTab('settings'))}
                className="px-2.5 py-1 bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-500/40 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer"
              >
                {connectedDemoExchangeName ? 'Manage Demo Keys →' : 'Add Demo API & Secret →'}
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('demo-api')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer"
              >
                Sandbox →
              </button>
            </div>
          )}
          {mode === 'LIVE' && (
            <button
              type="button"
              onClick={() => (onOpenExchangeSettings ? onOpenExchangeSettings() : onSelectTab('settings'))}
              className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer"
            >
              {connectedExchangeName ? 'Manage Exchange Keys →' : 'Connect Exchange Key →'}
            </button>
          )}
        </div>

        {/* Inline Paper Balance Editor */}
        {isEditingBalance && mode === 'PAPER' && onUpdateSimulatedBalance && (
          <form
            onSubmit={submitBalanceEdit}
            className="p-3 rounded-xl bg-slate-950 border border-emerald-500/40 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 text-xs font-mono"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-emerald-300 uppercase">
                Set Paper Balance (USDT):
              </span>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100000000"
                value={balanceInput}
                onChange={(e) => {
                  setBalanceInput(e.target.value);
                  setBalanceError(null);
                }}
                placeholder="e.g. 10000"
                className="w-36 px-2.5 py-1.5 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-lg text-white font-bold tabular-nums focus:outline-none"
                autoFocus
              />
              <button
                type="submit"
                className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Apply</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditingBalance(false);
                  setBalanceError(null);
                }}
                className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-slate-500 uppercase mr-1">Presets:</span>
              {[1000, 5000, 10000, 25000, 50000, 100000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    onUpdateSimulatedBalance('PAPER', preset);
                    setIsEditingBalance(false);
                    setBalanceError(null);
                  }}
                  className="px-2 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-emerald-300 rounded text-[10px] font-bold transition-colors cursor-pointer"
                >
                  ${preset >= 1000 ? `${preset / 1000}k` : preset}
                </button>
              ))}
            </div>
            {balanceError && <div className="text-[11px] text-red-400 w-full">{balanceError}</div>}
          </form>
        )}
      </div>

      {/* Circuit Breaker Alert Banner when Tripped */}
      {dailyLossProtection && (
        <CircuitBreakerAlertBanner
          protection={dailyLossProtection}
          onResumeBots={onResumeBots || (() => {})}
          onOpenSettings={() => onSelectTab('settings')}
          onViewLossAnalysis={() => onSelectTab('bots')}
          language={language}
        />
      )}

      {/* Real-time Market Research & Live Exchange Status Indicator */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl px-3 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 text-xs font-mono min-w-0 overflow-hidden">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex h-2.5 w-2.5 relative shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
          </span>
          <span className="text-slate-200 font-bold text-[11px] sm:text-xs truncate">
            {t('liveMarketFeed', language)} <span className="text-emerald-400">{t('binanceStream', language)}</span>
          </span>
          <span className="hidden md:inline text-slate-600">·</span>
          <span className="hidden md:inline text-slate-400 text-[11px] truncate">
            Real Market Prices & Live Orderbook Quantities Active
          </span>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
          <span className="text-slate-400 text-[10px] sm:text-[11px]">
            {t('updated', language)} <span className="text-slate-200">{lastSyncedTime}</span>
          </span>
          {onRefreshLiveFeed && (
            <button
              onClick={onRefreshLiveFeed}
              disabled={isLiveSyncing}
              className="px-2 sm:px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded border border-slate-700 transition-colors flex items-center gap-1.5 text-[10px] sm:text-[11px] shrink-0"
              title="Sync latest live prices from Binance"
            >
              <RefreshCw className={`w-3 h-3 text-emerald-400 ${isLiveSyncing ? 'animate-spin' : ''}`} />
              <span>{isLiveSyncing ? t('syncing', language) : t('syncMarket', language)}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Running Crypto News Updates Marquee Ticker */}
      {news && news.length > 0 && onSelectNewsItem && onOpenNewsDrawer && (
        <RunningNewsTicker
          news={news}
          onSelectNews={onSelectNewsItem}
          onOpenAllNews={onOpenNewsDrawer}
          language={language}
          onRefreshNews={onRefreshNews}
          isRefreshing={isRefreshingNews}
        />
      )}

      {/* 1. Quick Coin Search 🔍 + Scrolling Market Ticker Bar */}
      <div className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-2.5 sm:p-3 space-y-2.5 w-full min-w-0 max-w-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCoinLookupError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (searchFilteredTickers.length > 0) {
                    setSelectedSymbol(searchFilteredTickers[0].symbol);
                  } else {
                    void handleFindCoinOnBinance();
                  }
                }
              }}
              placeholder={
                language === 'ta'
                  ? '🔍 நாணயம் தேடுக (BTC, SOL, DOGE, PEPE...)'
                  : '🔍 Search coin (BTC, SOL, DOGE, PEPE...)'
              }
              aria-label="Quick coin search"
              className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-lg pl-9 pr-8 py-1.5 text-xs text-white font-mono placeholder-slate-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCoinLookupError(null);
                }}
                aria-label="Clear coin search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {searchQuery.trim() && searchFilteredTickers.length === 0 && (
              <button
                type="button"
                onClick={() => void handleFindCoinOnBinance()}
                disabled={isLookingUpBinance}
                className="px-2.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-[11px] font-mono rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-3 h-3" />
                <span>
                  {isLookingUpBinance
                    ? 'Searching...'
                    : language === 'ta'
                    ? `Binance-ல் "${searchQuery.trim().toUpperCase()}" தேடு`
                    : `Find "${searchQuery.trim().toUpperCase()}" on Binance`}
                </span>
              </button>
            )}
            {selectedTicker && (
              <div className="flex items-center gap-1.5 text-[11px] font-mono">
                <span className="text-slate-400 hidden md:inline">{selectedTicker.symbol}:</span>
                <button
                  type="button"
                  onClick={() => onOpenQuickTrade(selectedTicker.symbol)}
                  className="px-2.5 py-1 bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-700/70 rounded-lg font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  {t('tradeBtn', language)} {selectedTicker.baseAsset}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCreateBot(selectedTicker.symbol)}
                  className="px-2.5 py-1 bg-cyan-950/60 hover:bg-cyan-900/70 text-cyan-300 border border-cyan-700/70 rounded-lg font-semibold transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <Bot className="w-3 h-3" />
                  <span>{t('botBtn', language)}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {coinLookupError && (
          <div className="text-[11px] font-mono text-red-400 px-1">{coinLookupError}</div>
        )}

        <div className="overflow-x-auto scrollbar-none w-full min-w-0 max-w-full">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-max">
            {searchFilteredTickers.map((tk) => (
              <button
                key={tk.symbol}
                onClick={() => setSelectedSymbol(tk.symbol)}
                className={`flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-mono transition-all shrink-0 cursor-pointer ${
                  selectedSymbol === tk.symbol
                    ? 'bg-slate-800 border-emerald-500/50 text-white shadow-sm'
                    : 'bg-slate-950/60 border-slate-800/80 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="font-bold text-slate-200">{tk.symbol}</span>
                <span className="tabular-nums font-semibold">${tk.price.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                <span
                  className={`flex items-center text-[11px] font-semibold tabular-nums ${
                    tk.change24h >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {tk.change24h >= 0 ? '+' : ''}{tk.change24h.toFixed(2)}%
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3. KPI Performance Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 min-w-0">
        {/* Card 1: Active Mode Wallet Balance */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 sm:p-4 flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400 mb-1">
            <span className="truncate">
              {mode === 'LIVE' ? 'Live Wallet Balance' : mode === 'DEMO' ? 'Demo API Balance' : t('paperBalance', language)}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className={`font-mono text-[10px] sm:text-[11px] ${
                mode === 'LIVE' ? 'text-amber-400' : mode === 'DEMO' ? 'text-purple-400' : 'text-emerald-400'
              }`}>USDT</span>
              {mode === 'PAPER' && onUpdateSimulatedBalance && (
                <button
                  type="button"
                  onClick={openBalanceEditor}
                  className="p-0.5 rounded text-slate-400 hover:text-emerald-300 hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Edit Paper Balance"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <div className={`text-base sm:text-xl md:text-2xl font-extrabold font-mono tabular-nums truncate ${
            mode === 'LIVE' ? 'text-amber-300' : mode === 'DEMO' ? 'text-purple-300' : 'text-white'
          }`}>
            ${(mode === 'LIVE' ? liveBalance : mode === 'DEMO' ? demoBalance : paperBalance).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          {(reservedBalance > 0 || spotMarketValue > 0 || totalEquity !== undefined) && (
            <div className="mt-1 text-[10px] font-mono text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {totalEquity !== undefined && (
                <span>Eq: <strong className="text-slate-200">${totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>
              )}
              {reservedBalance > 0 && (
                <span>Res: <strong className="text-amber-300">${reservedBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>
              )}
              {spotMarketValue > 0 && (
                <span className={unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                  uPnL: {unrealizedPnl >= 0 ? '+' : '-'}${Math.abs(unrealizedPnl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              )}
            </div>
          )}
          <div className="mt-2 text-[10px] sm:text-[11px] text-slate-400 flex items-center gap-1 truncate">
            <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${
              mode === 'LIVE' ? 'text-amber-400' : mode === 'DEMO' ? 'text-purple-400' : 'text-emerald-400'
            }`} />
            <span className="truncate">
              {mode === 'LIVE'
                ? connectedExchangeName || 'Real Market API'
                : mode === 'DEMO'
                ? connectedDemoExchangeName || 'Demo API Key Required'
                : t('simulatedBalance', language)}
            </span>
          </div>
        </div>

        {/* Card 2: Total Bot PnL */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 sm:p-4 flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400 mb-1">
            <span className="truncate">{t('totalBotPnl', language)}</span>
            <span className={`font-mono text-[10px] sm:text-[11px] shrink-0 ${totalPnL >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
              {totalPnL >= 0 ? '+' : ''}{totalPnlPct}%
            </span>
          </div>
          <div className={`text-base sm:text-xl md:text-2xl font-extrabold font-mono tabular-nums truncate ${totalPnL >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {totalPnL >= 0 ? '+' : ''}${totalPnL.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT
          </div>
          <div className="mt-2 text-[10px] sm:text-[11px] text-slate-400 flex items-center gap-1 truncate">
            <Activity className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="truncate">
              {mode === 'PAPER' && paperInvestedBasis > 0
                ? `Inv $${paperInvestedBasis.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · ${modeBots.length} Bots`
                : t('acrossActiveBots', language, { count: modeBots.length })}
            </span>
          </div>
        </div>

        {/* Card 3: Active Running Bots */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 sm:p-4 flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400 mb-1">
            <span className="truncate">{t('runningBots', language)}</span>
            <span className="text-cyan-400 font-mono text-[10px] sm:text-[11px] shrink-0">{activeBots.length} / {modeBots.length}</span>
          </div>
          <div className="text-base sm:text-xl md:text-2xl font-extrabold text-white font-mono tabular-nums truncate">
            {t('activeBotsCount', language, { count: activeBots.length })}
          </div>
          <div className="mt-2 text-[10px] sm:text-[11px] text-slate-400 flex items-center gap-1 truncate">
            <Bot className="w-3.5 h-3.5 text-purple-400 shrink-0" />
            <span className="truncate">Grid, DCA & RSI</span>
          </div>
        </div>

        {/* Card 4: Historical Win Rate */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 sm:p-4 flex flex-col justify-between min-w-0 overflow-hidden">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400 mb-1">
            <span className="truncate">{t('winRate', language)}</span>
            <span className="text-amber-400 font-mono text-[10px] sm:text-[11px] shrink-0">
              {settledTrades} Closed
            </span>
          </div>
          <div className="text-base sm:text-xl md:text-2xl font-extrabold text-emerald-400 font-mono tabular-nums truncate">
            {winRate}%
          </div>
          <div className="mt-2 text-[10px] sm:text-[11px] text-slate-400 flex items-center gap-1 truncate">
            <BarChart2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">{t('winsCount', language, { wins: totalWins, losses: totalLosses, trades: totalTrades })}</span>
          </div>
        </div>
      </div>

      {/* Interactive Profit/Loss Simulator Calculator */}
      <ProfitLossCalculator
        tickers={tickers}
        selectedSymbol={selectedSymbol}
        onOpenQuickTrade={onOpenQuickTrade}
      />

      {/* Multi-Timeframe Live Chart Analysis (1m, 2m, 5m, 15m, 1h) */}
      <LiveChartAnalysisSection
        selectedSymbol={selectedSymbol}
        tickers={tickers}
        language={language}
        onSelectSymbol={setSelectedSymbol}
        onOpenQuickTrade={onOpenQuickTrade}
        onOpenCreateBot={onOpenCreateBot}
        onOpenAutoSpotLauncher={onOpenAutoSpotLauncher}
        onOpenAutoFuturesLauncher={onOpenAutoFuturesLauncher}
        onNavigateToBots={() => onSelectTab('bots')}
      />

      {/* High-Level Visual Market Heatmap & Volume Intensity Component */}
      <MarketHeatmapSection
        tickers={tickers}
        language={language}
        onSelectSymbol={setSelectedSymbol}
        onOpenQuickTrade={onOpenQuickTrade}
        onOpenCreateBot={onOpenCreateBot}
      />



      {/* 5. Live Crypto Market Tickers Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-extrabold text-white">{t('liveCryptoMarkets', language)}</h3>
            <p className="text-xs text-slate-400">{t('realtimeQuotes', language)}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Category Filters (Segmented) */}
            <div className="flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg">
              <button
                onClick={() => setFilterCategory('all')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  filterCategory === 'all' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t('allAssets', language)}
              </button>
              <button
                onClick={() => setFilterCategory('gainers')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  filterCategory === 'gainers' ? 'bg-slate-800 text-emerald-400 shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t('topGainers', language)}
              </button>
              <button
                onClick={() => setFilterCategory('volume')}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                  filterCategory === 'volume' ? 'bg-slate-800 text-cyan-400 shadow' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t('highVolume', language)}
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder={t('searchSymbol', language)}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCoinLookupError(null);
                }}
                className="bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-7 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 w-36 sm:w-48"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setCoinLookupError(null);
                  }}
                  aria-label="Clear market table search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* + Add Binance Pair Button */}
            {onOpenAddPair && (
              <button
                onClick={onOpenAddPair}
                className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-all flex items-center gap-1.5 shadow-md shadow-emerald-950/40 shrink-0"
                title="Add any Binance cryptocurrency pair"
              >
                <Plus className="w-4 h-4" />
                <span>{t('addBinancePair', language)}</span>
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                <th className="py-3 px-3">{t('assetPair', language)}</th>
                <th className="py-3 px-3 text-right">{t('priceUsdt', language)}</th>
                <th className="py-3 px-3 text-right">{t('change24h', language)}</th>
                <th className="py-3 px-3 text-right">{t('high24h', language)}</th>
                <th className="py-3 px-3 text-right">{t('low24h', language)}</th>
                <th className="py-3 px-3 text-right">{t('volume24h', language)}</th>
                <th className="py-3 px-3 text-center">{t('trendSparkline', language)}</th>
                <th className="py-3 px-3 text-right">{t('quickActions', language)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-200">
              {filteredTickers.map((tickerItem) => {
                const isSelected = tickerItem.symbol === selectedSymbol;
                const formatTablePrice = (p: number) => {
                  if (p < 0.0001) return `$${p.toFixed(8)}`;
                  if (p < 0.1) return `$${p.toFixed(6)}`;
                  if (p < 10) return `$${p.toFixed(4)}`;
                  return `$${p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                };

                return (
                  <tr 
                    key={tickerItem.symbol} 
                    onClick={() => setSelectedSymbol(tickerItem.symbol)}
                    className={`transition-colors cursor-pointer group ${
                      isSelected ? 'bg-slate-800/60 border-l-2 border-emerald-400' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5">
                        <div className={`w-7 h-7 rounded-full border flex items-center justify-center font-bold text-xs ${
                          isSelected ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'bg-slate-800 border-slate-700 text-white'
                        }`}>
                          {tickerItem.baseAsset.substring(0, 3)}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-white text-sm">{tickerItem.symbol}</span>
                            {isSelected && (
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-400">
                                ACTIVE
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 font-sans">{tickerItem.name}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-white tabular-nums text-sm">
                      {formatTablePrice(tickerItem.price)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-semibold">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          tickerItem.change24h >= 0 ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {tickerItem.change24h >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                        {tickerItem.change24h >= 0 ? '+' : ''}{tickerItem.change24h.toFixed(2)}%
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right text-slate-400 tabular-nums">
                      {formatTablePrice(tickerItem.high24h)}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-400 tabular-nums">
                      {formatTablePrice(tickerItem.low24h)}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-300 tabular-nums">
                      ${(tickerItem.volume24h / 1e6).toFixed(1)}M
                    </td>
                    <td className="py-3 px-3 text-center">
                      {/* Mini SVG Sparkline */}
                      <svg className="w-20 h-6 mx-auto overflow-visible" viewBox="0 0 100 30">
                        <polyline
                          fill="none"
                          stroke={tickerItem.change24h >= 0 ? '#10B981' : '#EF4444'}
                          strokeWidth="2"
                          points={tickerItem.sparkline.map((val, idx) => {
                            const min = Math.min(...tickerItem.sparkline);
                            const max = Math.max(...tickerItem.sparkline);
                            const x = (idx / (tickerItem.sparkline.length - 1)) * 100;
                            const y = 30 - ((val - min) / (max - min || 1)) * 25 - 2;
                            return `${x},${y}`;
                          }).join(' ')}
                        />
                      </svg>
                    </td>
                    <td className="py-3 px-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => onOpenQuickTrade(tickerItem.symbol)}
                          className="px-2.5 py-1 text-xs font-sans font-medium text-emerald-400 bg-emerald-950/40 hover:bg-emerald-900/60 border border-emerald-800/80 rounded transition-colors"
                        >
                          {t('tradeBtn', language)}
                        </button>
                        <button
                          onClick={() => onOpenCreateBot(tickerItem.symbol)}
                          className="px-2.5 py-1 text-xs font-sans font-medium text-cyan-300 bg-cyan-950/40 hover:bg-cyan-900/60 border border-cyan-800/80 rounded transition-colors flex items-center gap-1"
                        >
                          <Bot className="w-3 h-3" />
                          <span>{t('botBtn', language)}</span>
                        </button>
                        {onRemovePair && tickers.length > 1 && (
                          <button
                            onClick={() => onRemovePair(tickerItem.symbol)}
                            title={`Remove ${tickerItem.symbol} from watchlist`}
                            className="p-1 text-slate-500 hover:text-red-400 hover:bg-red-950/40 rounded transition-colors opacity-60 group-hover:opacity-100"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredTickers.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center space-y-2">
                    <div className="text-xs text-slate-400">
                      {language === 'ta'
                        ? `"${searchQuery}" என்ற நாணயம் பட்டியலில் இல்லை.`
                        : `No watchlist coin matches "${searchQuery}".`}
                    </div>
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      {searchQuery.trim() && (
                        <button
                          type="button"
                          onClick={() => void handleFindCoinOnBinance()}
                          disabled={isLookingUpBinance}
                          className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                        >
                          {isLookingUpBinance
                            ? 'Searching Binance...'
                            : `Find "${searchQuery.trim().toUpperCase()}" on Binance`}
                        </button>
                      )}
                      {onOpenAddPair && (
                        <button
                          type="button"
                          onClick={onOpenAddPair}
                          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                        >
                          {t('addBinancePair', language)}
                        </button>
                      )}
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            setCoinLookupError(null);
                          }}
                          className="px-3 py-1.5 bg-slate-950 hover:bg-slate-800 text-slate-400 border border-slate-800 text-xs rounded-lg transition-colors cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. Crypto Breaking News Updates & Market Catalysts Grid */}
      {news && news.length > 0 && onSelectNewsItem && onOpenNewsDrawer && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-400">
                <Newspaper className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white font-mono flex items-center gap-2">
                  <span>{t('marketCatalysts', language)}</span>
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 font-sans">
                  {t('realtimeNewsDesc', language)}
                </p>
              </div>
            </div>

            <button
              onClick={onOpenNewsDrawer}
              className="flex items-center gap-1.5 text-xs font-mono font-semibold text-emerald-400 hover:text-emerald-300 self-start sm:self-auto bg-slate-800/80 hover:bg-slate-800 border border-slate-700/80 px-3 py-1.5 rounded-lg transition-colors"
            >
              <span>{t('exploreNews', language)} ({news.length})</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            {news.slice(0, 3).map((item) => {
              const localized = newsService.getLocalizedNews(item, language);
              return (
                <div
                  key={item.id}
                  onClick={() => onSelectNewsItem(item)}
                  className="bg-slate-950/70 hover:bg-slate-800/60 border border-slate-800 hover:border-slate-700 rounded-xl p-3.5 flex flex-col justify-between cursor-pointer transition-all group space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-bold ${
                        item.sentiment === 'BULLISH'
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : item.sentiment === 'BEARISH'
                          ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                          : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                      }`}>
                        {item.sentiment === 'BULLISH' ? t('bullish', language) : item.sentiment === 'BEARISH' ? t('bearish', language) : t('neutral', language)}
                      </span>

                      <span className="text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-500" />
                        {item.timestamp === 'Just now' ? t('updated', language) : item.timestamp}
                      </span>
                    </div>

                    <h4 className="text-xs sm:text-sm font-semibold text-slate-100 group-hover:text-emerald-300 transition-colors line-clamp-2 leading-snug">
                      {localized.title}
                    </h4>

                    <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed font-sans">
                      {localized.summary}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono">
                    <span className="text-emerald-400 font-medium">{item.source}</span>
                    <span className="text-slate-400 group-hover:text-emerald-300 flex items-center gap-0.5">
                      <span>{t('readDetails', language)}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}



    </div>
  );
};
