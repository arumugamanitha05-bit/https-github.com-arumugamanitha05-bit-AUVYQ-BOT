import React, { useState, useEffect } from 'react';
import { 
  Bot, 
  Plus, 
  Play, 
  Pause, 
  BarChart2, 
  TrendingUp, 
  Layers, 
  Sliders, 
  Activity,
  CheckCircle2,
  Trash2,
  Eye,
  Zap,
  Sparkles,
  Check,
  X,
  Key,
  Pencil,
  Radar,
  Flame,
  FileText,
  Search,
  Copy,
  Users,
  LayoutGrid,
  Clock,
  CandlestickChart,
  FileSpreadsheet,
} from 'lucide-react';
import { BotModel, BotConfig, CryptoTicker, CryptoNewsItem, EmotionalFilterConfig, Mode, DailyLossProtection, Order, OrderBookSnapshot, StrategyType, AiBotDraft, IsolatedTestWalletState, SharedBotStrategy, WalletAccount } from '../../types/trading';
import { Language, t } from '../../services/languageService';
import { formatColomboDateTime, getBotLastActivityIso, getBotStartedAtIso, getTimeZoneOffsetLabel, getTimeZoneShortLabel } from '../../services/dateTimeService';
import { calculateWinRate, isSpotBotNeedsProfitOptimization, summarizeOrderCounts } from '../../services/botExecutionEngine';
import {
  analyzeFuturesBotsProfitability,
  computeFuturesUnrealizedPnl,
  hasInvertedRiskReward,
} from '../../services/futuresPaperEngine';
import { BacktestLab } from './BacktestLab';
import { CopyTradingHub } from './CopyTradingHub';
import { BotDetailDrawer } from './BotDetailDrawer';
import { BotPerformanceModal } from './BotPerformanceModal';
import { TodayBotReportModal } from './TodayBotReportModal';
import { MonthlyReportModal } from '../History/MonthlyReportView';
import { TradingViewChartModal } from './TradingViewChartModal';
import { TradingViewBotPreset } from '../Home/TradingViewChart';
import { BotPerformanceHeatmap } from './BotPerformanceHeatmap';
import { LiquidityDepthMonitor } from './LiquidityDepthMonitor';
import { StrategyComparisonTable } from './StrategyComparisonTable';
import { StrategyPlaybookSection } from './StrategyPlaybookSection';
import { StrategyEffectivenessDashboard } from './StrategyEffectivenessDashboard';
import { ValidationPerformancePanel } from './ValidationPerformancePanel';
import { DailyLossCircuitBreakerCard } from '../Risk/DailyLossCircuitBreakerCard';
import { DailyLossAnalysisCard } from '../Risk/DailyLossAnalysisCard';
import { EmotionalFilterCard } from '../Risk/EmotionalFilterCard';
import { CircuitBreakerAlertBanner } from '../Risk/CircuitBreakerAlertBanner';

interface BotDashboardProps {
  bots: BotModel[];
  orders?: Order[];
  tickers: CryptoTicker[];
  mode: Mode;
  setMode?: (mode: Mode) => void;
  paperBalance: number;
  demoBalance?: number;
  liveBalance?: number;
  reservedBalance?: number;
  spotMarketValue?: number;
  totalEquity?: number;
  onUpdateSimulatedBalance?: (targetMode: 'PAPER' | 'DEMO', amount: number) => void;
  onReleaseIdleSpotToUsdt?: () => void;
  futuresPaperBalance?: number;
  futuresLockedMargin?: number;
  futuresUnrealizedPnl?: number;
  spotInvestedCapital?: number;
  futuresInitialBalance?: number;
  spotUnrealizedPnl?: number;
  onUpdateFuturesPaperBalance?: (amount: number) => void;
  connectedExchangeName?: string | null;
  connectedDemoExchangeName?: string | null;
  onOpenExchangeSettings?: () => void;
  dailyLossProtection: DailyLossProtection;
  language?: Language;
  onOpenCreateBot: (symbol?: string, preset?: TradingViewBotPreset) => void;
  onOpenQuickTrade?: (symbol?: string) => void;
  onOpenAutoSpotLauncher?: () => void;
  autoSpotPilotEnabled?: boolean;
  autoSpotMaxBots?: number;
  autoScanStats?: { scannedPairs: number; uptrendCount: number; lastScanTime?: string } | null;
  onTriggerAutoSpotScanNow?: () => void;
  onToggleAutoSpotPilot?: (enabled: boolean) => void;
  onOpenAutoFuturesLauncher?: () => void;
  autoFuturesPilotEnabled?: boolean;
  autoFuturesMaxBots?: number;
  autoFuturesLeverage?: number;
  autoFuturesScanStats?: { scannedContracts: number; uptrendCount: number; lastScanTime?: string } | null;
  onTriggerAutoFuturesScanNow?: () => void;
  onToggleAutoFuturesPilot?: (enabled: boolean) => void;
  onUpdateAutoFuturesLeverage?: (leverage: number) => void;
  onDeployStrategy?: (draft: AiBotDraft) => void;
  onOpenCopilot?: () => void;
  onToggleBotStatus: (botId: string) => void;
  onDeleteBot: (botId: string) => void;
  onBulkPauseBots?: (botIds: string[]) => void;
  onBulkResumeBots?: (botIds: string[]) => void;
  onBulkDeleteBots?: (botIds: string[], options?: { pauseAutoSpotPilot?: boolean; pauseAutoFuturesPilot?: boolean }) => void;
  onUpdateDailyLossProtection: (updated: Partial<DailyLossProtection>) => void;
  onResetDailyLosses: () => void;
  onSimulateLoss: () => void;
  onResumeBots: () => void;
  onCancelBotOrder?: (botId: string, orderId: string) => void;
  onUpdateBotConfig?: (botId: string, configPatch: Partial<BotConfig>) => void;
  onQuickSellBot?: (botId: string) => void;
  onTriggerBotExecutionTick?: () => void;
  isAutoTradeEnabled?: boolean;
  onToggleAutoTrade?: () => void;
  activeWallet?: WalletAccount;
  testWalletState?: IsolatedTestWalletState;
  onToggleTestBot?: (botId: string) => void;
  onClearTestSafetyPause?: () => void;
  onResetTestWallet?: () => void;
  onTriggerTestTick?: () => void;
  emotionalFilter?: EmotionalFilterConfig;
  news?: CryptoNewsItem[];
  onUpdateEmotionalFilter?: (patch: Partial<EmotionalFilterConfig>) => void;
  sharedStrategies?: SharedBotStrategy[];
  currentUserUid?: string;
  currentUserName?: string;
  isAccountApproved?: boolean;
  onLaunchCopiedBot?: (botPartial: Partial<BotModel>, sourceStrategy?: SharedBotStrategy) => void;
  onPublishBotToCopyHub?: (strategy: SharedBotStrategy) => Promise<void> | void;
  onUnpublishSharedStrategy?: (shareId: string) => Promise<void> | void;
  onRepairRiskRewardBots?: () => void;
  onOptimizeFuturesBots?: () => void;
  onOptimizeAllBots?: () => void;
  marketScopeFilter?: 'ALL' | 'FUTURES' | 'SPOT';
  onChangeMarketScope?: (scope: 'ALL' | 'FUTURES' | 'SPOT') => void;
  onOpenQuickBacktest?: () => void;
  initialOrderBooks?: Map<string, OrderBookSnapshot>;
  maintenanceOnly?: boolean;
}

export const BotDashboard: React.FC<BotDashboardProps> = ({
  bots,
  orders = [],
  tickers,
  mode,
  setMode,
  paperBalance,
  demoBalance = 0,
  liveBalance = 0,
  reservedBalance = 0,
  spotMarketValue = 0,
  totalEquity,
  onUpdateSimulatedBalance,
  onReleaseIdleSpotToUsdt,
  futuresPaperBalance = 5000,
  futuresLockedMargin = 0,
  futuresUnrealizedPnl = 0,
  spotInvestedCapital,
  futuresInitialBalance,
  spotUnrealizedPnl = 0,
  onUpdateFuturesPaperBalance,
  connectedExchangeName = null,
  connectedDemoExchangeName = null,
  onOpenExchangeSettings,
  dailyLossProtection,
  language = 'en',
  onOpenCreateBot,
  onOpenQuickTrade,
  onOpenAutoSpotLauncher,
  autoSpotPilotEnabled = false,
  autoSpotMaxBots = 3,
  autoScanStats = null,
  onTriggerAutoSpotScanNow,
  onToggleAutoSpotPilot,
  onOpenAutoFuturesLauncher,
  autoFuturesPilotEnabled = false,
  autoFuturesMaxBots = 2,
  autoFuturesLeverage = 3,
  autoFuturesScanStats = null,
  onTriggerAutoFuturesScanNow,
  onToggleAutoFuturesPilot,
  onUpdateAutoFuturesLeverage,
  onDeployStrategy,
  onOpenCopilot,
  onOpenQuickBacktest,
  onToggleBotStatus,
  onDeleteBot,
  onBulkPauseBots,
  onBulkResumeBots,
  onBulkDeleteBots,
  onUpdateDailyLossProtection,
  onResetDailyLosses,
  onSimulateLoss,
  onResumeBots,
  onCancelBotOrder,
  onUpdateBotConfig,
  onQuickSellBot,
  onTriggerBotExecutionTick,
  isAutoTradeEnabled = true,
  onToggleAutoTrade,
  activeWallet,
  testWalletState,
  onToggleTestBot,
  onClearTestSafetyPause,
  onResetTestWallet,
  onTriggerTestTick,
  emotionalFilter,
  news = [],
  onUpdateEmotionalFilter,
  sharedStrategies = [],
  currentUserUid,
  currentUserName,
  isAccountApproved = false,
  onLaunchCopiedBot,
  onPublishBotToCopyHub,
  onUnpublishSharedStrategy,
  onRepairRiskRewardBots,
  onOptimizeFuturesBots,
  onOptimizeAllBots,
  marketScopeFilter = 'ALL',
  onChangeMarketScope,
  initialOrderBooks,
  maintenanceOnly = false,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'active-bots' | 'effectiveness' | 'copy-trading' | 'validation' | 'backtest'>('active-bots');
  const [prefillBacktestBot, setPrefillBacktestBot] = useState<BotModel | null>(null);
  const [tvChartBot, setTvChartBot] = useState<BotModel | null>(null);
  const [initialCopyPublishBot, setInitialCopyPublishBot] = useState<BotModel | null>(null);
  const [selectedBot, setSelectedBot] = useState<BotModel | null>(null);
  const [performanceBot, setPerformanceBot] = useState<BotModel | null>(null);
  const [filterStrategy, setFilterStrategy] = useState<string>('ALL');
  const [modeScope, setModeScope] = useState<'CURRENT' | 'ALL'>('CURRENT');
  const [selectedBotIds, setSelectedBotIds] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState<boolean>(false);
  const [pausePilotsOnBulkDelete, setPausePilotsOnBulkDelete] = useState<boolean>(true);
  const [isEditingBal, setIsEditingBal] = useState<boolean>(false);
  const [balInput, setBalInput] = useState<string>('');
  const [isEditingFutBal, setIsEditingFutBal] = useState<boolean>(false);
  const [futBalInput, setFutBalInput] = useState<string>('');
  const [isTodayReportOpen, setIsTodayReportOpen] = useState<boolean>(false);
  const [isMonthlyReportOpen, setIsMonthlyReportOpen] = useState<boolean>(false);
  const [botSearch, setBotSearch] = useState<string>('');
  const [focusedLiquidityBotId, setFocusedLiquidityBotId] = useState<string | null>(null);
  const liquidityMonitorRef = React.useRef<HTMLDivElement | null>(null);

  const safeBots = Array.isArray(bots) ? bots.filter(Boolean) : [];
  const safeOrders = Array.isArray(orders) ? orders.filter(Boolean) : [];
  const safeTickers = Array.isArray(tickers) ? tickers.filter(Boolean) : [];
  const safePaperBalance = Number.isFinite(Number(paperBalance)) ? Number(paperBalance) : 0;
  const safeDemoBalance = Number.isFinite(Number(demoBalance)) ? Number(demoBalance) : 0;
  const safeLiveBalance = Number.isFinite(Number(liveBalance)) ? Number(liveBalance) : 0;
  const safeReservedBalance = Number.isFinite(Number(reservedBalance)) ? Number(reservedBalance) : 0;
  const safeSpotMarketValue = Number.isFinite(Number(spotMarketValue)) ? Number(spotMarketValue) : 0;
  const safeSpotInTrade = safeReservedBalance + safeSpotMarketValue;
  const runningSpotBotsCount = safeBots.filter(
    (b) => (b.mode || 'PAPER') === mode && b.strategy !== 'FUTURES_GRID' && b.status === 'RUNNING'
  ).length;
  const safeFuturesPaperBalance = Number.isFinite(Number(futuresPaperBalance)) ? Number(futuresPaperBalance) : 5000;
  const safeFuturesLockedMargin = Number.isFinite(Number(futuresLockedMargin)) ? Number(futuresLockedMargin) : 0;
  const safeFuturesUnrealizedPnl = Number.isFinite(Number(futuresUnrealizedPnl)) ? Number(futuresUnrealizedPnl) : 0;
  const safeFuturesEquity = Number((safeFuturesPaperBalance + safeFuturesLockedMargin + safeFuturesUnrealizedPnl).toFixed(2));
  const safeSpotEquity = Number((safePaperBalance + safeSpotInTrade).toFixed(2));
  const safeSpotUnrealizedPnl = Number.isFinite(Number(spotUnrealizedPnl)) ? Number(spotUnrealizedPnl) : 0;
  const safeSpotInvested =
    spotInvestedCapital !== undefined && Number.isFinite(Number(spotInvestedCapital))
      ? Number(spotInvestedCapital)
      : undefined;
  const safeFuturesInitial =
    futuresInitialBalance !== undefined && Number.isFinite(Number(futuresInitialBalance))
      ? Number(futuresInitialBalance)
      : undefined;
  const safeTotalEquity = totalEquity !== undefined && Number.isFinite(Number(totalEquity)) ? Number(totalEquity) : undefined;
  const safeProtection: DailyLossProtection = dailyLossProtection
    ? {
        ...dailyLossProtection,
        currentDayLosses: Number(dailyLossProtection.currentDayLosses ?? 0),
        maxLossesPerDay: Math.max(1, Number(dailyLossProtection.maxLossesPerDay ?? 3)),
        consecutiveLosses: Number(dailyLossProtection.consecutiveLosses ?? 0),
        consecutiveLossLimit: Math.max(1, Number(dailyLossProtection.consecutiveLossLimit ?? 3)),
        isCircuitBreakerTripped: Boolean(dailyLossProtection.isCircuitBreakerTripped),
      }
    : {
        enabled: true,
        maxLossesPerDay: 3,
        currentDayLosses: 0,
        consecutiveLosses: 0,
        consecutiveLossLimit: 3,
        autoPauseBots: true,
        lastLossDate: new Date().toISOString().split('T')[0],
        isCircuitBreakerTripped: false,
      };

  // Prune any selected IDs that no longer exist in bots
  useEffect(() => {
    const existingIds = new Set(safeBots.map((b) => b.id).filter(Boolean));
    setSelectedBotIds((prev) => {
      const next = prev.filter((id) => existingIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [bots]);

  useEffect(() => {
    if (selectedBotIds.length === 0) {
      setConfirmBulkDelete(false);
    }
  }, [selectedBotIds.length]);

  useEffect(() => {
    if (maintenanceOnly && activeSubTab !== 'active-bots') {
      setActiveSubTab('active-bots');
    }
  }, [maintenanceOnly, activeSubTab]);

  const modeScopedBots = modeScope === 'CURRENT'
    ? safeBots.filter((b) => (b.mode || 'PAPER') === mode)
    : safeBots;

  const normalizedBotSearch = botSearch.trim().toLowerCase();
  const strippedBotSearch = normalizedBotSearch.replace(/[^a-z0-9]/g, '');

  const botHasOpenPosition = (b: BotModel): boolean =>
    Boolean((b.openPosition && (b.openPosition.quantity ?? 0) > 1e-8) || (b.futuresPosition && (b.futuresPosition.quantity ?? 0) > 1e-8));

  const scopeFilteredBots =
    marketScopeFilter === 'FUTURES'
      ? modeScopedBots.filter((b) => b.strategy === 'FUTURES_GRID')
      : marketScopeFilter === 'SPOT'
      ? modeScopedBots.filter((b) => b.strategy !== 'FUTURES_GRID')
      : modeScopedBots;

  const filteredBots = scopeFilteredBots.filter((b) => {
    const matchesStrategy =
      filterStrategy === 'ALL'
        ? true
        : filterStrategy === 'RUNNING_ONLY'
        ? b.status === 'RUNNING'
        : filterStrategy === 'OPEN_POSITION'
        ? botHasOpenPosition(b)
        : filterStrategy === '0 TRADES'
        ? (b.tradesExecuted ?? 0) === 0
        : b.strategy === filterStrategy;
    if (!matchesStrategy) return false;
    if (!normalizedBotSearch) return true;
    const pairLower = String(b.pair || '').toLowerCase();
    const nameLower = String(b.name || '').toLowerCase();
    return (
      pairLower.includes(normalizedBotSearch) ||
      pairLower.replace('/', '').includes(strippedBotSearch) ||
      nameLower.includes(normalizedBotSearch)
    );
  });

  const selectedIdSet = new Set(selectedBotIds);
  const selectedBots = modeScopedBots.filter((b) => selectedIdSet.has(b.id));
  const selectedRunningCount = selectedBots.filter((b) => b.status === 'RUNNING').length;
  const selectedPausedCount = selectedBots.filter((b) => b.status === 'PAUSED').length;
  const allFilteredSelected =
    filteredBots.length > 0 && filteredBots.every((b) => selectedIdSet.has(b.id));

  const toggleBotSelection = (botId: string) => {
    setConfirmBulkDelete(false);
    setSelectedBotIds((prev) =>
      prev.includes(botId) ? prev.filter((id) => id !== botId) : [...prev, botId]
    );
  };

  const handleToggleSelectAllFiltered = () => {
    setConfirmBulkDelete(false);
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredBots.map((b) => b.id));
      setSelectedBotIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const merged = new Set([...selectedBotIds, ...filteredBots.map((b) => b.id)]);
      setSelectedBotIds(Array.from(merged));
    }
  };

  const handleBulkPause = () => {
    if (selectedBotIds.length === 0) return;
    setConfirmBulkDelete(false);
    if (onBulkPauseBots) {
      onBulkPauseBots(selectedBotIds);
    } else {
      selectedBots.forEach((b) => {
        if (b.status === 'RUNNING') onToggleBotStatus(b.id);
      });
    }
  };

  const handleBulkResume = () => {
    if (selectedBotIds.length === 0) return;
    setConfirmBulkDelete(false);
    if (onBulkResumeBots) {
      onBulkResumeBots(selectedBotIds);
    } else {
      selectedBots.forEach((b) => {
        if (b.status === 'PAUSED') onToggleBotStatus(b.id);
      });
    }
  };

  const handleBulkDelete = () => {
    if (selectedBotIds.length === 0) return;
    const idsToDelete = [...selectedBotIds];
    if (selectedBot && idsToDelete.includes(selectedBot.id)) setSelectedBot(null);
    if (performanceBot && idsToDelete.includes(performanceBot.id)) setPerformanceBot(null);
    if (onBulkDeleteBots) {
      onBulkDeleteBots(idsToDelete, {
        pauseAutoSpotPilot: Boolean(autoSpotPilotEnabled && pausePilotsOnBulkDelete),
        pauseAutoFuturesPilot: Boolean(autoFuturesPilotEnabled && pausePilotsOnBulkDelete),
      });
    } else {
      idsToDelete.forEach((id) => onDeleteBot(id));
    }
    setSelectedBotIds([]);
    setConfirmBulkDelete(false);
  };

  const runningCount = modeScopedBots.filter(b => b.status === 'RUNNING').length;
  const totalPnLSum = modeScopedBots.reduce((acc, b) => acc + (Number(b.totalPnL) || 0), 0);

  return (
    <div className="space-y-6 pb-24 sm:pb-14 min-w-0 max-w-full">
      
      {/* Circuit Breaker Alert Banner when Tripped */}
      <CircuitBreakerAlertBanner
        protection={safeProtection}
        onResumeBots={onResumeBots}
        onOpenSettings={onOpenExchangeSettings}
        onViewLossAnalysis={() => {
          setActiveSubTab('active-bots');
          setTimeout(() => {
            document.getElementById('daily-loss-analysis-panel')?.scrollIntoView({
              behavior: 'smooth',
              block: 'start',
            });
          }, 50);
        }}
        language={language}
      />

      {/* Top Header & Subtabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-wider">
              {maintenanceOnly
                ? language === 'ta'
                  ? 'பாட் பராமரிப்பு'
                  : 'BOT MAINTENANCE'
                : t('algorithmicLab', language)}
            </span>
            <span className="text-slate-600">·</span>
            <span className="text-xs text-slate-400 font-mono">
              {runningCount} {t('runningBots', language)}
            </span>
            {!maintenanceOnly && (
              <>
                <span className="text-slate-600">·</span>
                <span className={`text-xs font-mono font-bold ${safeProtection.isCircuitBreakerTripped ? 'text-red-400' : 'text-emerald-400'}`}>
                  {t('todayLossCount', language)}: {safeProtection.currentDayLosses}/{safeProtection.maxLossesPerDay} 🫷
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">
            {maintenanceOnly
              ? language === 'ta'
                ? 'Bot பராமரிப்பு & உருவாக்கம்'
                : 'Bot Maintenance'
              : t('botDashboardTitle', language)}
          </h1>
          {mode === 'PAPER' && !maintenanceOnly && (safeSpotInvested !== undefined || safeFuturesInitial !== undefined) && (
            <div className="mt-1.5 text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
              {safeSpotInvested !== undefined && (
                <span>
                  Spot Inv <strong className="text-slate-200">${safeSpotInvested.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                  {' → '}Eq <strong className="text-emerald-300">${safeSpotEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                  {Math.abs(safeSpotUnrealizedPnl) >= 0.01 && (
                    <span className={safeSpotUnrealizedPnl >= 0 ? ' text-emerald-400' : ' text-red-400'}>
                      {' '}({safeSpotUnrealizedPnl >= 0 ? '+' : '-'}${Math.abs(safeSpotUnrealizedPnl).toFixed(2)} uPnL)
                    </span>
                  )}
                </span>
              )}
              {safeFuturesInitial !== undefined && (
                <span>
                  · Futures Inv <strong className="text-slate-200">${safeFuturesInitial.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                  {' → '}Eq <strong className="text-amber-300">${safeFuturesEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                  <span className="text-slate-500"> (Avail + Locked{Math.abs(safeFuturesUnrealizedPnl) >= 0.01 ? ' + uPnL' : ''})</span>
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          {/* Mode Selector in Bot Dashboard: Paper Trade, Demo Trade, Live (Real Trade) */}
          <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setMode && setMode('PAPER')}
              className={`px-2.5 py-1.5 text-[11px] sm:text-xs font-mono font-bold rounded transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'PAPER'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${mode === 'PAPER' ? 'bg-emerald-400' : 'bg-slate-600'}`} />
              <span>Paper</span>
            </button>

            <button
              type="button"
              onClick={() => setMode && setMode('DEMO')}
              className={`px-2.5 py-1.5 text-[11px] sm:text-xs font-mono font-bold rounded transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'DEMO'
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${mode === 'DEMO' ? 'bg-purple-400' : 'bg-slate-600'}`} />
              <span>Demo</span>
            </button>

            <button
              type="button"
              onClick={() => setMode && setMode('LIVE')}
              className={`px-2.5 py-1.5 text-[11px] sm:text-xs font-mono font-bold rounded transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'LIVE'
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-sm'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${mode === 'LIVE' ? 'bg-amber-400' : 'bg-slate-600'}`} />
              <span>Real (Live)</span>
            </button>
          </div>

          {isEditingBal && mode === 'PAPER' && onUpdateSimulatedBalance ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number(balInput);
                if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 100000000) {
                  onUpdateSimulatedBalance('PAPER', parsed);
                  setIsEditingBal(false);
                }
              }}
              className="flex items-center gap-1.5 px-2 py-1 bg-slate-950 border border-emerald-500/40 rounded-lg text-[11px] font-mono"
            >
              <input
                type="number"
                step="0.01"
                min="0"
                max="100000000"
                value={balInput}
                onChange={(e) => setBalInput(e.target.value)}
                className="w-24 px-2 py-0.5 bg-slate-900 border border-slate-700 rounded text-white font-bold focus:outline-none"
                autoFocus
              />
              <button
                type="submit"
                className="p-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded cursor-pointer"
                title="Save Balance"
              >
                <Check className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setIsEditingBal(false)}
                className="p-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded cursor-pointer"
                title="Cancel"
              >
                <X className="w-3 h-3" />
              </button>
            </form>
          ) : (
            <div className="px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono flex items-center gap-1.5">
              <span className="text-slate-500">
                {mode === 'LIVE' ? 'Live Avail:' : mode === 'DEMO' ? 'Demo Avail:' : 'Paper Avail:'}
              </span>
              <span className={`font-bold ${mode === 'LIVE' ? 'text-amber-400' : mode === 'DEMO' ? 'text-purple-300' : 'text-emerald-400'}`}>
                ${(mode === 'LIVE' ? safeLiveBalance : mode === 'DEMO' ? safeDemoBalance : safePaperBalance).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              {safeSpotInTrade > 0.01 && (
                <span className={`text-[10px] sm:inline-flex items-center gap-1.5 ${mode === 'PAPER' && runningSpotBotsCount === 0 ? 'text-amber-300' : 'text-cyan-300/90'}`}>
                  <span>
                    · {mode === 'PAPER' && runningSpotBotsCount === 0
                      ? (language === 'ta' ? 'கையில் உள்ள Coins/Res' : 'Idle Holdings')
                      : 'In Trade'} ${safeSpotInTrade.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                  {mode === 'PAPER' && runningSpotBotsCount === 0 && onReleaseIdleSpotToUsdt && (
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
              {safeTotalEquity !== undefined && safeTotalEquity > 0 && (
                <span className="text-[10px] text-slate-300 hidden sm:inline">
                  · Paper Eq ${safeTotalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              )}
              {mode === 'PAPER' && onUpdateSimulatedBalance && (
                <button
                  type="button"
                  onClick={() => {
                    setBalInput(String(Number(safePaperBalance.toFixed(2))));
                    setIsEditingBal(true);
                  }}
                  className="p-0.5 text-slate-400 hover:text-emerald-300 transition-colors cursor-pointer"
                  title="Edit Paper Balance"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {mode === 'PAPER' && (
            isEditingFutBal && onUpdateFuturesPaperBalance ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number(futBalInput);
                  if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 100000000) {
                    onUpdateFuturesPaperBalance(parsed);
                    setIsEditingFutBal(false);
                  }
                }}
                className="flex items-center gap-1.5 px-2 py-1 bg-slate-950 border border-amber-500/40 rounded-lg text-[11px] font-mono"
              >
                <span className="text-amber-300 text-[10px]">Fut:</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100000000"
                  value={futBalInput}
                  onChange={(e) => setFutBalInput(e.target.value)}
                  className="w-20 px-2 py-0.5 bg-slate-900 border border-slate-700 rounded text-white font-bold focus:outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  className="p-1 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded cursor-pointer"
                  title="Save Futures Margin"
                >
                  <Check className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingFutBal(false)}
                  className="p-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded cursor-pointer"
                  title="Cancel"
                >
                  <X className="w-3 h-3" />
                </button>
              </form>
            ) : (
              <div className="px-2.5 py-1.5 bg-slate-950 border border-amber-500/30 rounded-lg text-[11px] font-mono flex items-center gap-1.5">
                <span className="text-amber-400/80">Futures Margin:</span>
                <span className="font-bold text-amber-300">
                  ${safeFuturesPaperBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                {safeFuturesLockedMargin > 0.01 && (
                  <span className="text-[10px] text-amber-200/80">
                    · Locked ${safeFuturesLockedMargin.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                )}
                {Math.abs(safeFuturesUnrealizedPnl) >= 0.01 && (
                  <span className={`text-[10px] font-bold ${safeFuturesUnrealizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    ({safeFuturesUnrealizedPnl >= 0 ? '+' : '-'}${Math.abs(safeFuturesUnrealizedPnl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                  </span>
                )}
                <span className="text-[10px] text-slate-300 hidden md:inline">
                  · Fut Eq ${safeFuturesEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                {onUpdateFuturesPaperBalance && (
                  <button
                    type="button"
                    onClick={() => {
                      setFutBalInput(String(Number(safeFuturesPaperBalance.toFixed(2))));
                      setIsEditingFutBal(true);
                    }}
                    className="p-0.5 text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
                    title="Edit Isolated Futures Paper Margin"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
              </div>
            )
          )}

          {/* Subtab Segmented Switch (hidden in Bot Maintenance view) */}
          {!maintenanceOnly && (
            <>
              <div className="flex items-center flex-wrap p-1 bg-slate-950 border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setActiveSubTab('active-bots')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    activeSubTab === 'active-bots'
                      ? 'bg-slate-800 text-white font-bold shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t('activeBots', language)} ({modeScopedBots.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('effectiveness')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    activeSubTab === 'effectiveness'
                      ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>{language === 'ta' ? 'உத்தி அணி' : 'Strategy Matrix'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('validation')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    activeSubTab === 'validation'
                      ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>Performance &amp; $100 Test</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('backtest')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    activeSubTab === 'backtest'
                      ? 'bg-amber-500/20 text-amber-400 font-bold border border-amber-500/30 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <BarChart2 className="w-3.5 h-3.5" />
                  <span>{language === 'en' ? 'Backtest' : t('strategyBacktester', language)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('copy-trading')}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    activeSubTab === 'copy-trading'
                      ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{language === 'ta' ? 'காப்பி ட்ரேடிங்' : 'Copy Trading'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsTodayReportOpen(true)}
                className="px-3 py-2 bg-emerald-950/70 hover:bg-emerald-900/80 text-emerald-300 border border-emerald-700/70 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {language === 'ta'
                    ? 'இன்றைய அறிக்கை'
                    : language === 'si'
                    ? 'අද වාර්තාව'
                    : 'Today Report'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsMonthlyReportOpen(true)}
                className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
                <span>{language === 'ta' ? 'Monthly CSV' : 'Monthly CSV'}</span>
              </button>

              {onOpenCopilot && (
                <button
                  type="button"
                  onClick={onOpenCopilot}
                  className="px-3 py-2 bg-cyan-950/70 hover:bg-cyan-900/80 text-cyan-300 border border-cyan-700/70 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  <span>{t('copilot', language)}</span>
                </button>
              )}
            </>
          )}

          {onOpenAutoSpotLauncher && (
            <button
              type="button"
              onClick={onOpenAutoSpotLauncher}
              className={`px-3.5 py-2 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 border ${
                autoSpotPilotEnabled
                  ? 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border-cyan-400/60 shadow-lg shadow-cyan-950/40'
                  : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border-emerald-500/40'
              }`}
            >
              <Radar className={`w-4 h-4 ${autoSpotPilotEnabled ? 'animate-spin text-cyan-300' : 'text-emerald-400'}`} />
              <span>
                {language === 'ta'
                  ? 'Auto Spot தேர்வு'
                  : language === 'si'
                  ? 'Auto Spot තේරීම'
                  : 'Auto Spot Pair'}
              </span>
              {autoSpotPilotEnabled && (
                <span className="px-1.5 py-0.2 rounded bg-emerald-500 text-slate-950 text-[9px] font-mono font-extrabold">
                  AUTO
                </span>
              )}
            </button>
          )}

          {onOpenAutoFuturesLauncher && (
            <button
              type="button"
              onClick={onOpenAutoFuturesLauncher}
              className={`px-3.5 py-2 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 border ${
                autoFuturesPilotEnabled
                  ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-400/60 shadow-lg shadow-amber-950/40'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-amber-500/40'
              }`}
            >
              <Flame className="w-4 h-4 text-amber-400" />
              <span>
                {language === 'ta'
                  ? 'Auto Futures'
                  : language === 'si'
                  ? 'Auto Futures'
                  : 'Auto Futures'}
              </span>
              {autoFuturesPilotEnabled && (
                <span className="px-1.5 py-0.2 rounded bg-amber-500 text-slate-950 text-[9px] font-mono font-extrabold">
                  {autoFuturesLeverage}x
                </span>
              )}
            </button>
          )}

          {!maintenanceOnly && onOpenQuickBacktest && (
            <button
              type="button"
              onClick={onOpenQuickBacktest}
              className="px-3.5 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <BarChart2 className="w-4 h-4 text-amber-400" />
              <span>{language === 'ta' ? 'Quick Backtest' : '⚡ Quick Backtest'}</span>
            </button>
          )}

          <button
            onClick={() => onOpenCreateBot()}
            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg shadow-lg shadow-emerald-950/50 transition-colors flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{t('createStrategyBot', language)}</span>
          </button>
        </div>
      </div>

      {/* SUBTAB 1: ACTIVE BOTS LIST */}
      {activeSubTab === 'active-bots' && (
        <div className="space-y-6">
          
          {!maintenanceOnly && (
            <>
              {/* Daily Loss Circuit Breaker Card */}
              <DailyLossCircuitBreakerCard
            protection={safeProtection}
            runningBotsCount={runningCount}
            onUpdateProtection={onUpdateDailyLossProtection}
            onResetLosses={onResetDailyLosses}
            onSimulateLoss={onSimulateLoss}
            onResumeBots={onResumeBots}
          />

          {/* Daily Loss Root-Cause Analysis Card */}
          <DailyLossAnalysisCard
            bots={safeBots}
            orders={safeOrders}
            protection={safeProtection}
            mode={mode}
            language={language}
            onResumeBots={onResumeBots}
            onResetLosses={onResetDailyLosses}
          />

          {/* AI Emotional Filter & Market Panic Auto-Guard */}
          {onUpdateEmotionalFilter && (
            <EmotionalFilterCard
              tickers={safeTickers}
              news={news}
              protection={safeProtection}
              config={emotionalFilter}
              language={language}
              onUpdateConfig={onUpdateEmotionalFilter}
            />
          )}

          {/* Portfolio (Spot + Futures) Payoff Audit & 1-Click Profit Pro Optimizer */}
          {(() => {
            const futAudit = analyzeFuturesBotsProfitability(safeBots, safeOrders);
            const orderSummary = summarizeOrderCounts(safeOrders);
            const spotBotsToOptimize = safeBots.filter(isSpotBotNeedsProfitOptimization).length;
            const totalOptimizableBots = futAudit.optimizableBotsCount + spotBotsToOptimize;
            const hasPortfolioOrders = orderSummary.settledCount > 0;
            if (safeBots.length === 0 && !hasPortfolioOrders) return null;

            const payoffRatio =
              orderSummary.avgLoss > 0
                ? orderSummary.avgWin / orderSummary.avgLoss
                : orderSummary.avgWin > 0
                ? 2.0
                : 0;
            const hasPayoffLeak =
              orderSummary.settledCount >= 3 &&
              orderSummary.netRealizedPnl < 0 &&
              orderSummary.avgLoss > orderSummary.avgWin;

            return (
              <div className="p-4 bg-slate-900/95 border border-emerald-500/35 rounded-xl space-y-3 shadow-md">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
                        {language === 'ta'
                          ? '📈 Spot + Futures Profit & Payoff Optimizer (லாபம் அதிகரிப்பு அமைப்பு)'
                          : '📈 Portfolio Payoff & Profit Pro Optimizer (Spot + Futures)'}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                        totalOptimizableBots > 0 || hasPayoffLeak
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      }`}>
                        {totalOptimizableBots > 0
                          ? `${totalOptimizableBots} Bot(s) Need Profit Upgrade (${spotBotsToOptimize} Spot · ${futAudit.optimizableBotsCount} Futures)`
                          : 'All Bots Tuned (Profit Pro ✓)'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {language === 'ta'
                        ? hasPayoffLeak
                          ? `Win Rate ${orderSummary.winRate ?? 0}% இருந்தாலும் சராசரி வெற்றி (+$${orderSummary.avgWin}) விட சராசரி நஷ்டம் (-$${orderSummary.avgLoss}) அதிகமாக உள்ளதால் Net PnL குறைகிறது. கீழே உள்ள பட்டனை அழுத்தி 2:1 R:R + Wider Trailing-ஆக மாற்றுங்கள்.`
                          : 'Spot & Futures bots-களில் சின்ன லாபத்தில் (+$1) வெளியேறுவதைத் தடுத்து, 2:1 R:R + 3x Safe Futures Leverage + Wider Trailing அமைக்கிறது.'
                        : hasPayoffLeak
                          ? `High win rate (${orderSummary.winRate ?? 0}%) with negative PnL happens when Avg Win (+$${orderSummary.avgWin}) is smaller than Avg Loss (-$${orderSummary.avgLoss}). Upgrade bots to let winners reach full 2:1+ TP.`
                          : 'Eliminates tiny-win / large-loss asymmetry across Spot (TP >= 2x SL, 1.2% Trail) & Futures (3x AUTO, TP1 3% / TP2 6% / TP3 10%, SL 4%).'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {onOptimizeAllBots && totalOptimizableBots > 0 ? (
                      <button
                        type="button"
                        onClick={onOptimizeAllBots}
                        className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold font-mono text-xs rounded-lg transition-colors cursor-pointer shadow"
                      >
                        {language === 'ta'
                          ? `🚀 ${totalOptimizableBots} Bots-ஐ Profit Pro-ஆக மாற்று`
                          : `🚀 Optimize All ${totalOptimizableBots} Bot(s) (Spot + Futures)`}
                      </button>
                    ) : onOptimizeFuturesBots && futAudit.optimizableBotsCount > 0 ? (
                      <button
                        type="button"
                        onClick={onOptimizeFuturesBots}
                        className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold font-mono text-xs rounded-lg transition-colors cursor-pointer shadow"
                      >
                        {language === 'ta'
                          ? `🚀 ${futAudit.optimizableBotsCount} Futures Bots-ஐ Profit Pro-ஆக மாற்று`
                          : `🚀 Optimize ${futAudit.optimizableBotsCount} Futures Bot(s) Now`}
                      </button>
                    ) : null}
                  </div>
                </div>

                {hasPortfolioOrders && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono">
                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                      <span className="text-[9px] text-slate-500 block">ALL SETTLED PNL</span>
                      <span className={`font-bold ${orderSummary.netRealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {orderSummary.netRealizedPnl >= 0 ? '+' : '-'}${Math.abs(orderSummary.netRealizedPnl).toFixed(2)}
                      </span>
                    </div>
                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                      <span className="text-[9px] text-slate-500 block">WIN RATE</span>
                      <span className="font-bold text-cyan-300">
                        {(orderSummary.winRate ?? 0).toFixed(1)}% ({orderSummary.winCount}W/{orderSummary.lossCount}L)
                      </span>
                    </div>
                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                      <span className="text-[9px] text-slate-500 block">AVG WIN / LOSS</span>
                      <span className="font-bold text-slate-200">
                        +${orderSummary.avgWin.toFixed(2)} / -${orderSummary.avgLoss.toFixed(2)}
                      </span>
                    </div>
                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                      <span className="text-[9px] text-slate-500 block">PAYOFF RATIO</span>
                      <span className={`font-bold ${payoffRatio >= 1.2 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {payoffRatio.toFixed(2)}x {payoffRatio < 1.0 && orderSummary.avgLoss > 0 ? '(Tiny Wins)' : ''}
                      </span>
                    </div>
                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                      <span className="text-[9px] text-slate-500 block">OPTIMIZABLE BOTS</span>
                      <span className={`font-bold ${totalOptimizableBots === 0 ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {spotBotsToOptimize} Spot · {futAudit.optimizableBotsCount} Fut
                      </span>
                    </div>
                  </div>
                )}

                {futAudit.totalFuturesBots > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] font-mono">
                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                      <span className="text-[9px] text-slate-500 block">FUTURES NET PNL</span>
                      <span className={`font-bold ${futAudit.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {futAudit.netPnlUsd >= 0 ? '+' : ''}${futAudit.netPnlUsd.toFixed(2)}
                      </span>
                    </div>
                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                      <span className="text-[9px] text-slate-500 block">FUTURES WIN RATE</span>
                      <span className="font-bold text-cyan-300">
                        {futAudit.winRatePct.toFixed(1)}% ({futAudit.winCount}W/{futAudit.lossCount}L)
                      </span>
                    </div>
                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                      <span className="text-[9px] text-slate-500 block">PROFIT FACTOR</span>
                      <span className={`font-bold ${futAudit.profitFactor >= 1.3 ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {futAudit.profitFactor.toFixed(2)}x
                      </span>
                    </div>
                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                      <span className="text-[9px] text-slate-500 block">FUT AVG WIN / LOSS</span>
                      <span className="font-bold text-slate-200">
                        +${futAudit.avgWinUsd.toFixed(2)} / -${futAudit.avgLossUsd.toFixed(2)}
                      </span>
                    </div>
                    <div className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                      <span className="text-[9px] text-slate-500 block">FUTURES FEES</span>
                      <span className="font-bold text-amber-300">-${futAudit.totalFeesUsd.toFixed(2)}</span>
                    </div>
                  </div>
                )}

                {futAudit.issues.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {futAudit.issues.slice(0, 4).map((issue) => (
                      <div
                        key={issue.code}
                        className="p-2.5 rounded-lg bg-slate-950/90 border border-amber-500/30 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2 font-mono font-bold text-amber-300">
                          <span>⚠️ {issue.title}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15">
                            {issue.affectedBotsCount} bot(s)
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-400 mt-1">{issue.detail}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800/80 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-cyan-300">
                      {language === 'ta'
                        ? '⚙️ Futures Bot Running Conditions (இயங்கும் விதிமுறைகள்)'
                        : '⚙️ Futures Bot Running Conditions (Profit Pro Engine)'}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {language === 'ta'
                        ? 'சிறிய லாபம் & பெரிய நஷ்டத்தைத் தடுக்கும் விதிகள்'
                        : 'Blocks weak chop · Holds winners to TP2/TP3 · 3/3 Loss Circuit Breaker'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[10px] font-mono">
                    <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1">
                      <span className="text-cyan-400 font-bold block">
                        {language === 'ta' ? '1. ENTRY GATE (உள்நுழைவு)' : '1. ENTRY GATE'}
                      </span>
                      <p className="text-slate-300 leading-relaxed">
                        {language === 'ta'
                          ? 'Score >= ±22 · ADX >= 18 (Choppy தவிர்) · EMA9/21 & EMA50 Trend · RSI 38–59 (Long) / 41–62 (Short) · ATR Noise Guard.'
                          : 'Score >= ±22 · ADX >= 18 (skip sideways) · EMA9/21 + EMA50 macro bias · RSI 38–59L / 41–62S · ATR Noise Guard (<0.85x SL blocked).'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1">
                      <span className="text-emerald-400 font-bold block">
                        {language === 'ta' ? '2. SCALING & TRAILING (லாபம்)' : '2. SCALING & TRAILING'}
                      </span>
                      <p className="text-slate-300 leading-relaxed">
                        {language === 'ta'
                          ? '3x AUTO · TP1 +3% (35% -> SL Breakeven) · TP2 +6% (35% -> Lock TP1) · TP3 +10% (30%) · +6.2% ROI பிறகே Trailing.'
                          : '3x Isolated AUTO · TP1 +3% (35% -> SL to BE) · TP2 +6% (35% -> Lock TP1) · TP3 +10% (30% runner) · Trailing waits until +6.2% ROI.'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1">
                      <span className="text-amber-300 font-bold block">
                        {language === 'ta' ? '3. RISK & CIRCUIT BREAKER' : '3. RISK & CIRCUIT BREAKER'}
                      </span>
                      <p className="text-slate-300 leading-relaxed">
                        {language === 'ta'
                          ? 'SL -4% (2.5:1 R:R) · நஷ்டம் வந்தால் 4m Cooldown (இயல்பில் 90s) · Panic Guard · 3/3 நஷ்டத்தில் எல்லா Bots-ம் Auto-Pause.'
                          : 'SL -4% (2.5:1 R:R) · 4m (240s) Post-Loss Cooldown (90s normal) · Panic Guard · 3/3 Daily/Consecutive Loss pauses all bots.'}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {safeBots.some(hasInvertedRiskReward) && onRepairRiskRewardBots && (
            <div className="p-3.5 bg-amber-950/35 border border-amber-500/40 rounded-xl flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-mono text-amber-200">
                {language === 'ta'
                  ? `⚠️ ${safeBots.filter(hasInvertedRiskReward).length} Bot-களில் Stop-Loss > Take-Profit ஆக உள்ளது. இது வெற்றிகளை விட நஷ்டத்தை அதிகரிக்கும்.`
                  : `⚠️ ${safeBots.filter(hasInvertedRiskReward).length} bot(s) have Take-Profit <= Stop-Loss (negative Risk:Reward). Upgrade them to 2:1 R:R so wins outpace losses.`}
              </div>
              <button
                type="button"
                onClick={onRepairRiskRewardBots}
                className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold font-mono text-xs rounded-lg transition-colors cursor-pointer shrink-0"
              >
                {language === 'ta' ? '2:1 R:R-ஆக தானாக சரிசெய்' : 'Auto-Fix to 2:1 R:R (TP > SL)'}
              </button>
            </div>
          )}

          {/* Live Auto-Trade & Order Cancel Engine Bar */}
          <div className="bg-slate-900/90 border border-emerald-900/50 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md min-w-0 overflow-hidden">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                <Zap className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400 animate-pulse" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <span className="text-[11px] sm:text-xs font-bold text-white uppercase tracking-wider">
                    Live Auto-Trade & Cancel Engine
                  </span>
                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-bold ${
                    isAutoTradeEnabled
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${isAutoTradeEnabled ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`} />
                    {isAutoTradeEnabled
                      ? mode === 'LIVE'
                        ? connectedExchangeName
                          ? `ACTIVE (${connectedExchangeName})`
                          : 'LOCKED (NO LIVE API KEY)'
                        : mode === 'DEMO'
                        ? connectedDemoExchangeName
                          ? `ACTIVE (${connectedDemoExchangeName})`
                          : 'LOCKED (NO DEMO API KEY)'
                        : 'ACTIVE (PAPER BINANCE)'
                      : 'PAUSED'}
                  </span>
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                  New market price updates automatically execute limit fills or cancel & rebalance out-of-range orders (சந்தை விலையில் நேரடி வர்த்தகம் & ரத்து).
                </p>
                {((mode === 'DEMO' && !connectedDemoExchangeName) || (mode === 'LIVE' && !connectedExchangeName)) && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-mono text-amber-300">
                    <Key className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      {mode === 'DEMO'
                        ? 'Demo Mode bots require a connected Demo/Testnet Exchange API Key & Secret Key to create or execute trades.'
                        : 'Live Mode bots require a connected Mainnet Exchange API Key & Secret Key to create or execute trades.'}
                    </span>
                    {onOpenExchangeSettings && (
                      <button
                        type="button"
                        onClick={onOpenExchangeSettings}
                        className="px-2.5 py-0.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded text-[10px] cursor-pointer"
                      >
                        Add {mode === 'DEMO' ? 'Demo/Testnet' : 'Live'} API & Secret Key →
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
              {onToggleAutoTrade && (
                <button
                  onClick={onToggleAutoTrade}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-mono font-semibold transition-colors border ${
                    isAutoTradeEnabled
                      ? 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
                      : 'bg-emerald-950/60 text-emerald-300 border-emerald-700 hover:bg-emerald-900/80'
                  }`}
                  title="Toggle Live Auto-Execution"
                >
                  {isAutoTradeEnabled ? 'Pause' : 'Enable'}
                </button>
              )}
              {onTriggerBotExecutionTick && (
                <button
                  onClick={onTriggerBotExecutionTick}
                  className="px-2.5 sm:px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-slate-950 text-xs font-bold font-mono rounded-lg transition-all flex items-center gap-1.5 shadow-md shadow-emerald-950/40 active:scale-95 shrink-0"
                  title="Trigger immediate price tick evaluation across all running bots"
                >
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  <span>Force Tick</span>
                </button>
              )}
            </div>
          </div>

          {/* 1-Click Auto Spot Pair Selection & Auto Bot Creation Bar */}
          {(onToggleAutoSpotPilot || onOpenAutoSpotLauncher) && (
            <div className={`rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border transition-colors ${
              autoSpotPilotEnabled
                ? 'bg-cyan-950/30 border-cyan-500/40 shadow-md shadow-cyan-950/20'
                : 'bg-slate-900/80 border-slate-800'
            }`}>
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                  autoSpotPilotEnabled
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-300'
                    : 'bg-slate-950 border-slate-700 text-slate-400'
                }`}>
                  <Radar className={`w-4 h-4 sm:w-5 sm:h-5 ${autoSpotPilotEnabled ? 'animate-spin' : ''}`} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] sm:text-xs font-bold text-white uppercase tracking-wider">
                      {language === 'ta'
                        ? 'Auto Spot Paper Bot & Uptrend தேர்வு'
                        : 'Auto Spot Paper Bot & Uptrend Pilot'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-bold border ${
                      autoSpotPilotEnabled
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {autoSpotPilotEnabled
                        ? `ON · SPOT PAPER (MAX ${autoSpotMaxBots} AUTO BOTS)`
                        : 'OFF (MANUAL SPOT PAPER)'}
                    </span>
                    {autoScanStats && autoScanStats.scannedPairs > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                        {autoScanStats.scannedPairs.toLocaleString()} Coins Synced · {autoScanStats.uptrendCount} Uptrends
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5">
                    {language === 'ta'
                      ? 'Binance Spot 3,700+ coins-ஐ தானாக scan செய்து confirmed uptrend pairs-ல் Paper Spot Bots உருவாக்கி Trade செய்யும்.'
                      : 'Automatically scans 3,700+ Binance Spot USDT coins, picks confirmed uptrends, and runs Paper Trading Spot bots automatically.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-auto">
                {onTriggerAutoSpotScanNow && (
                  <button
                    type="button"
                    onClick={onTriggerAutoSpotScanNow}
                    className="px-2.5 sm:px-3 py-1.5 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/50 text-xs font-mono font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <Zap className="w-3.5 h-3.5 text-cyan-300" />
                    <span>{language === 'ta' ? 'இப்போது Scan & Trade' : 'Scan & Trade Now'}</span>
                  </button>
                )}
                {onOpenAutoSpotLauncher && (
                  <button
                    type="button"
                    onClick={onOpenAutoSpotLauncher}
                    className="px-2.5 sm:px-3 py-1.5 bg-slate-950 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40 text-xs font-mono font-bold rounded-lg transition-colors cursor-pointer"
                  >
                    {language === 'ta' ? 'அனைத்து Pairs பார்' : 'Scan & Settings'}
                  </button>
                )}
                {onToggleAutoSpotPilot && (
                  <button
                    type="button"
                    onClick={() => onToggleAutoSpotPilot(!autoSpotPilotEnabled)}
                    className={`px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer border ${
                      autoSpotPilotEnabled
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400 shadow'
                        : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 border-cyan-400 shadow'
                    }`}
                  >
                    {autoSpotPilotEnabled
                      ? (language === 'ta' ? 'Auto-Pilot: ON ✓' : 'Auto-Pilot: ON ✓')
                      : (language === 'ta' ? 'Auto-Select ON செய் ⚡' : 'Enable Auto-Select ⚡')}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 1-Click Auto Futures Paper Scanner & Isolated Simulator Pilot Bar */}
          {(onToggleAutoFuturesPilot || onOpenAutoFuturesLauncher) && (
            <div className={`rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border transition-colors ${
              autoFuturesPilotEnabled
                ? 'bg-amber-950/25 border-amber-500/40 shadow-md shadow-amber-950/20'
                : 'bg-slate-900/80 border-slate-800'
            }`}>
              <div className="flex items-start sm:items-center gap-3 min-w-0">
                <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                  autoFuturesPilotEnabled
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                    : 'bg-slate-950 border-slate-700 text-slate-400'
                }`}>
                  <Flame className={`w-4 h-4 sm:w-5 sm:h-5 ${autoFuturesPilotEnabled ? 'animate-pulse text-amber-300' : ''}`} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] sm:text-xs font-bold text-white uppercase tracking-wider">
                      {language === 'ta'
                        ? mode === 'PAPER'
                          ? 'Auto Futures Paper Pilot (Isolated Virtual USDT)'
                          : `Auto Futures Pilot (${mode} Isolated Margin)`
                        : mode === 'PAPER'
                        ? 'Auto Futures Paper Pilot (Isolated Virtual USDT)'
                        : `Auto Futures Pilot (${mode} Isolated Margin)`}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-bold border ${
                      (mode === 'DEMO' && !connectedDemoExchangeName) || (mode === 'LIVE' && !connectedExchangeName)
                        ? 'bg-slate-800 text-amber-300 border-amber-500/40'
                        : autoFuturesPilotEnabled
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {mode === 'DEMO' && !connectedDemoExchangeName
                        ? 'DEMO API KEY REQUIRED'
                        : mode === 'LIVE' && !connectedExchangeName
                        ? 'LIVE API KEY REQUIRED'
                        : autoFuturesPilotEnabled
                        ? `ON · ${mode} ${autoFuturesLeverage}x ISOLATED (MAX ${autoFuturesMaxBots} BOTS)`
                        : `OFF (MANUAL ${mode})`}
                    </span>
                    {autoFuturesScanStats && autoFuturesScanStats.scannedContracts > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-mono font-bold bg-amber-500/15 text-amber-200 border border-amber-500/30">
                        {autoFuturesScanStats.scannedContracts.toLocaleString()} Binance Perps · {autoFuturesScanStats.uptrendCount} Uptrends
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5">
                    {language === 'ta'
                      ? mode === 'PAPER'
                        ? 'PAPER mode-ல் தனி Futures Virtual Wallet ($5,000), Isolated Margin (2x–10x), Stop-Loss & Liquidation Guard உடன் இயக்கப்படும்.'
                        : `${mode} mode-ல் இணைக்கப்பட்ட Exchange Futures கணக்கில் Isolated Margin (2x–10x) & Mandatory Stop-Loss உடன் தானியங்கி Futures வர்த்தகம் இயக்கப்படும்.`
                      : mode === 'PAPER'
                      ? 'Runs in isolated PAPER mode using Virtual Margin ($5,000), 2x–10x Isolated Margin, Mandatory Stop-Loss & Liquidation Guard.'
                      : `Scans live Binance USD-M perpetuals and launches signed ${mode} Isolated Futures bots (2x–10x) on your connected exchange.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-auto">
                {onUpdateAutoFuturesLeverage && (
                  <label className="inline-flex items-center gap-1.5 bg-slate-950 border border-amber-500/40 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-300">
                    <span className="text-slate-400">Lev</span>
                    <select
                      aria-label="Auto Futures Leverage"
                      value={Math.max(1, Math.min(10, autoFuturesLeverage || 3))}
                      onChange={(e) => onUpdateAutoFuturesLeverage(Number(e.target.value))}
                      className="bg-transparent text-amber-300 font-bold focus:outline-none cursor-pointer"
                    >
                      {[1, 2, 3, 4, 5, 6, 8, 10].map((lev) => (
                        <option key={lev} value={lev} className="bg-slate-900 text-slate-100">
                          {lev}x
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {onTriggerAutoFuturesScanNow && (
                  <button
                    type="button"
                    onClick={onTriggerAutoFuturesScanNow}
                    className="px-2.5 sm:px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/50 text-xs font-mono font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-300" />
                    <span>{language === 'ta' ? 'Futures Scan & Trade' : mode === 'PAPER' ? 'Scan & Paper Trade' : `Scan & ${mode} Trade`}</span>
                  </button>
                )}
                {onOpenAutoFuturesLauncher && (
                  <button
                    type="button"
                    onClick={onOpenAutoFuturesLauncher}
                    className="px-2.5 sm:px-3 py-1.5 bg-slate-950 hover:bg-slate-800 text-amber-300 border border-amber-500/40 text-xs font-mono font-bold rounded-lg transition-colors cursor-pointer"
                  >
                    {language === 'ta' ? 'Futures Coins பார்' : 'Futures Scanner'}
                  </button>
                )}
                {onToggleAutoFuturesPilot && (
                  <button
                    type="button"
                    onClick={() => onToggleAutoFuturesPilot(!autoFuturesPilotEnabled)}
                    className={`px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer border ${
                      autoFuturesPilotEnabled
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-400 shadow'
                        : 'bg-slate-800 hover:bg-slate-700 text-amber-200 border-amber-500/40'
                    }`}
                  >
                    {autoFuturesPilotEnabled ? 'Auto-Futures: ON ✓' : 'Enable Auto-Futures 🔥'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* D3 Order Book Liquidity Depth & >10% Top-of-Book Warning System */}
          <div ref={liquidityMonitorRef}>
            <LiquidityDepthMonitor
              bots={scopeFilteredBots}
              tickers={safeTickers}
              initialOrderBooks={initialOrderBooks}
              language={language}
              focusedBotId={focusedLiquidityBotId}
              onSelectBotForDrawer={(botObj) => setSelectedBot(botObj)}
            />
          </div>

          {/* D3 Strategy Performance Heatmap (Market Conditions & Time of Day) */}
          <BotPerformanceHeatmap
            bots={safeBots}
            orders={safeOrders}
            tickers={safeTickers}
            language={language}
            onDeployRecommended={(symbol: string, strategy: StrategyType, rationale: string) => {
              if (onDeployStrategy) {
                onDeployStrategy({
                  name: `${strategy.replace('_', ' ')} ${symbol.split('/')[0]} Optimal`,
                  symbol,
                  strategy,
                  rationale,
                  ...(strategy === 'FUTURES_GRID' ? { leverage: 3, marginType: 'ISOLATED' as const, stopLossPercent: 4, takeProfitPercent: 10, tp1Percent: 3, tp2Percent: 6, tp3Percent: 10, trailingStopPercent: 0.6, investmentAmount: 300 } : {}),
                });
              } else {
                onOpenCreateBot(symbol);
              }
            }}
          />
            </>
          )}

          {/* Strategy & Mode Scope Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4 min-w-0">
            <div className="flex flex-wrap items-center gap-2 max-w-full min-w-0">
              {onChangeMarketScope && (
                <div className="inline-flex items-center p-0.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono">
                  {(['ALL', 'SPOT', 'FUTURES'] as const).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => onChangeMarketScope(sc)}
                      className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                        marketScopeFilter === sc
                          ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      {sc === 'ALL' ? 'All Bots' : sc === 'FUTURES' ? 'Futures' : 'Spot'}
                    </button>
                  ))}
                </div>
              )}

              <div className="inline-flex items-center p-0.5 bg-slate-950 border border-slate-800 rounded-lg text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => setModeScope('CURRENT')}
                  className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                    modeScope === 'CURRENT'
                      ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {mode} Only ({scopeFilteredBots.filter((b) => (b.mode || 'PAPER') === mode).length})
                </button>
                <button
                  type="button"
                  onClick={() => setModeScope('ALL')}
                  className={`px-2.5 py-1 rounded transition-colors cursor-pointer ${
                    modeScope === 'ALL'
                      ? 'bg-slate-800 text-white font-bold border border-slate-700'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  All Modes ({safeBots.length})
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pr-3 max-w-full scrollbar-none min-w-0">
                {[
                  { id: 'ALL', label: 'ALL' },
                  { id: 'RUNNING_ONLY', label: language === 'ta' ? 'இயங்கும் Bots மட்டும்' : 'Running Only ⚡' },
                  { id: 'OPEN_POSITION', label: 'Open Position' },
                  { id: '0 TRADES', label: '0 Trades' },
                  { id: 'REAL_SMART_CONFLUENCE', label: 'Smart Confluence' },
                  { id: 'GRID', label: 'Grid' },
                  { id: 'DCA', label: 'DCA' },
                  { id: 'RSI_MOMENTUM', label: 'RSI' },
                  { id: 'MACD_CROSS', label: 'MACD' },
                  { id: 'AI_ADAPTIVE', label: 'AI Adaptive' },
                  { id: 'SCALP', label: 'Scalp' },
                  { id: 'FUTURES_GRID', label: 'Futures Grid' },
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setFilterStrategy(st.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      filterStrategy === st.id
                        ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
              {/* Coin / Bot Search Input */}
              <div className="relative w-full sm:w-auto">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={botSearch}
                  onChange={(e) => setBotSearch(e.target.value)}
                  placeholder={language === 'ta' ? 'நாணயம் / பாட் தேடுக...' : 'Search coin or bot...'}
                  aria-label="Search bots by coin or name"
                  className="bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-lg pl-8 pr-7 py-1.5 text-xs text-white font-mono placeholder-slate-500 focus:outline-none w-full sm:w-56"
                />
                {botSearch && (
                  <button
                    type="button"
                    onClick={() => setBotSearch('')}
                    aria-label="Clear bot search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 rounded cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="text-xs font-mono text-slate-400">
                Aggregated Bot PnL ({modeScope === 'CURRENT' ? mode : 'ALL'}): {' '}
                <span className={`font-bold ${totalPnLSum >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {totalPnLSum >= 0 ? '+' : ''}${totalPnLSum.toLocaleString('en-US', { minimumFractionDigits: 2 })} USDT
                </span>
              </div>
            </div>
          </div>

          {/* Persistent Multi-Select Bulk Action Toolbar */}
          <div
            role="region"
            aria-label="Bulk Bot Actions Toolbar"
            className="sticky top-16 z-30 bg-slate-900/95 backdrop-blur-md border border-slate-800 rounded-xl px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleToggleSelectAllFiltered}
                disabled={filteredBots.length === 0}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  allFilteredSelected
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded flex items-center justify-center border ${
                    allFilteredSelected
                      ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                      : 'bg-slate-900 border-slate-700'
                  }`}
                >
                  {allFilteredSelected && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span>{allFilteredSelected ? 'Deselect All' : `Select All (${filteredBots.length})`}</span>
              </button>

              <div className="text-xs font-mono text-slate-300 flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded font-bold ${
                    selectedBotIds.length > 0
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'bg-slate-950 text-slate-500 border border-slate-800'
                  }`}
                >
                  {selectedBotIds.length} selected
                </span>
                {selectedBotIds.length > 0 ? (
                  <span className="text-[11px] text-slate-400 hidden sm:inline">
                    ({selectedRunningCount} running · {selectedPausedCount} paused)
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500 hidden sm:inline">
                    Check bots below to bulk pause, resume, or delete
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleBulkPause}
                disabled={selectedBotIds.length === 0 || selectedRunningCount === 0}
                className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 disabled:opacity-35 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Pause selected running bots"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Pause{selectedRunningCount > 0 ? ` (${selectedRunningCount})` : ''}</span>
              </button>

              <button
                type="button"
                onClick={handleBulkResume}
                disabled={selectedBotIds.length === 0 || selectedPausedCount === 0}
                className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-35 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5 cursor-pointer"
                title="Resume selected paused bots"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume{selectedPausedCount > 0 ? ` (${selectedPausedCount})` : ''}</span>
              </button>

              {!confirmBulkDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmBulkDelete(true)}
                  disabled={selectedBotIds.length === 0}
                  className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold border border-red-500/40 bg-red-500/15 text-red-300 hover:bg-red-500/25 disabled:opacity-35 disabled:cursor-not-allowed transition-colors flex items-center gap-1.5 cursor-pointer"
                  title="Delete selected bots"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete{selectedBotIds.length > 0 ? ` (${selectedBotIds.length})` : ''}</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleBulkDelete}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold bg-red-600 hover:bg-red-500 text-white transition-colors flex items-center gap-1.5 cursor-pointer shadow-md ring-2 ring-red-400/75 animate-pulse"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirm Delete ({selectedBotIds.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkDelete(false)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-mono bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {selectedBotIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBotIds([]);
                    setConfirmBulkDelete(false);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white bg-slate-950 border border-slate-800 transition-colors cursor-pointer"
                  title="Clear selection"
                  aria-label="Clear bot selection"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Bot Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredBots.map((b, botIdx) => {
              const botId = typeof b.id === 'string' && b.id ? b.id : `bot_row_${botIdx}`;
              const botName = typeof b.name === 'string' && b.name ? b.name : 'Strategy Bot';
              const botPair = typeof b.pair === 'string' && b.pair ? b.pair : 'BTC/USDT';
              const botConfig = b.config || { investmentAmount: 0 };
              const botTotalPnL = Number.isFinite(Number(b.totalPnL)) ? Number(b.totalPnL) : 0;
              const botPnlPercent = Number.isFinite(Number(b.pnlPercent)) ? Number(b.pnlPercent) : 0;
              const botWinCount = Number(b.winCount ?? 0);
              const botLossCount = Number(b.lossCount ?? 0);
              const botTradesExecuted = Number(b.tradesExecuted ?? 0);
              const botActiveOrdersCount = Number(b.activeOrdersCount ?? 0);

              const isSelected = selectedIdSet.has(botId);
              const hasOpenSpotPos = Boolean(b.openPosition && (b.openPosition.quantity ?? 0) > 1e-8);
              const hasOpenFuturesPos = Boolean(b.futuresPosition && (b.futuresPosition.quantity ?? 0) > 1e-8);
              const hasOpenPosition = hasOpenSpotPos || hasOpenFuturesPos;
              const liveTickerPrice = safeTickers.find((tk) => tk.symbol === botPair)?.price;

              let liveUnrealizedPnl = 0;
              if (hasOpenFuturesPos && b.futuresPosition) {
                const markPx = liveTickerPrice || Number(b.futuresPosition.entryPrice ?? 0);
                liveUnrealizedPnl = computeFuturesUnrealizedPnl(b.futuresPosition, markPx).unrealizedPnl;
              } else if (hasOpenSpotPos && b.openPosition) {
                const spotPos = b.openPosition;
                const entryPx = Number(spotPos.entryPrice ?? 0);
                const qty = Number(spotPos.quantity ?? 0);
                const markPx = liveTickerPrice || entryPx;
                const estExitFee = qty * markPx * 0.001;
                const rawPnl = (markPx - entryPx) * qty - Number(spotPos.entryFee || 0) - estExitFee;
                liveUnrealizedPnl = Number.isFinite(rawPnl) ? rawPnl : 0;
              }

              return (
              <div
                key={botId}
                className={`bg-slate-900 rounded-xl p-4 sm:p-5 transition-all shadow-md flex flex-col justify-between space-y-4 group border min-w-0 overflow-hidden ${
                  isSelected
                    ? 'border-emerald-500/70 ring-1 ring-emerald-500/30 bg-slate-900/95'
                    : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                {/* Card Top */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <label
                      className="mt-0.5 relative flex items-center justify-center cursor-pointer shrink-0"
                      title={`Select ${botName}`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleBotSelection(botId)}
                        aria-label={`Select bot ${botName}`}
                        className="sr-only"
                      />
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                          isSelected
                            ? 'bg-emerald-500 border-emerald-400 text-slate-950 shadow-sm shadow-emerald-500/30'
                            : 'bg-slate-950 border-slate-700 hover:border-slate-500 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    </label>
                    <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          b.status === 'RUNNING' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                        }`}
                      />
                      <span className="text-[11px] font-mono font-bold text-cyan-400">{b.strategy}</span>
                      <span className="text-slate-600">·</span>
                      <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                        (b.mode || 'PAPER') === 'LIVE'
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          : (b.mode || 'PAPER') === 'DEMO'
                          ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      }`}>
                        {b.mode || 'PAPER'} ENV
                      </span>
                      {hasOpenPosition && (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          OPEN_POSITION
                        </span>
                      )}
                      {(botId.startsWith('bot_autofut_') || (b.strategy === 'FUTURES_GRID' && botName.startsWith('Auto '))) ? (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                          PAPER FUTURES · {botConfig.leverage || 3}x ISOLATED
                        </span>
                      ) : b.strategy === 'FUTURES_GRID' ? (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          {botConfig.leverage || 3}x ISOLATED · {botConfig.futuresSide || 'AUTO'}
                        </span>
                      ) : (botId.startsWith('bot_auto_') || botName.startsWith('Auto ')) && (
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                          AUTO UPTREND
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-bold text-white group-hover:text-emerald-400 transition-colors">
                      {botName}
                    </h3>
                    <span className="text-xs font-mono text-slate-400">Pair: {botPair}</span>
                    {b.status === 'PAUSED' && b.pausedBy === 'TRADE_COMPLETE' && (
                      <span className="block text-[10px] font-mono text-amber-300 mt-0.5">
                        ⏸️ {b.pauseReason || (language === 'ta' ? 'வர்த்தகம் முடிந்ததால் தானாக Pause ஆனது' : 'Auto-paused after trade close')}
                      </span>
                    )}
                    {b.copiedFrom && (
                      <span className="block text-[10px] font-mono text-cyan-300 mt-0.5">
                        Copied from {b.copiedFrom.ownerName} · {b.copiedFrom.strategyTitle}
                      </span>
                    )}
                    {botTradesExecuted === 0 && (
                      <span className="inline-block mt-1 text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                        {language === 'ta' ? '0 TRADES (Trading இதுவரை நடக்கவில்லை)' : language === 'si' ? '0 TRADES (වෙළඳාම් සිදු කර නැත)' : '0 TRADES (No Trades Yet)'}
                      </span>
                    )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-[10px] text-slate-500 block">TOTAL PnL</span>
                    <span className={`text-base font-extrabold font-mono tabular-nums ${botTotalPnL >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {botTotalPnL >= 0 ? '+' : ''}${botTotalPnL.toFixed(2)}
                    </span>
                    <span className={`text-[11px] block font-mono ${botPnlPercent >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      ({botPnlPercent >= 0 ? '+' : ''}{botPnlPercent}%)
                    </span>
                  </div>
                </div>

                {/* Performance specs */}
                <div className="grid grid-cols-3 gap-2 p-3 bg-slate-950 border border-slate-800/80 rounded-lg text-xs font-mono min-w-0">
                  <div>
                    <span className="text-[10px] text-slate-500 block">WIN / LOST</span>
                    <div className="font-bold tabular-nums flex items-center gap-1">
                      <span className="text-emerald-400">{botWinCount}W</span>
                      <span className="text-slate-600">/</span>
                      <span className="text-red-400">{botLossCount}L</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">WIN RATE</span>
                    <span className="text-cyan-400 font-semibold tabular-nums">
                      {(() => {
                        const rate = calculateWinRate(botWinCount, botLossCount);
                        return rate !== null ? `${rate.toFixed(0)}%` : '0%';
                      })()} ({botTradesExecuted})
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 block">ACTIVE ORDERS</span>
                    <span className="text-emerald-400 font-semibold tabular-nums">
                      {b.strategy === 'FUTURES_GRID'
                        ? (b.futuresPosition ? `1 open ${b.futuresPosition.side || 'LONG'}` : 'Watching signals')
                        : hasOpenSpotPos
                        ? '1 OPEN_POSITION'
                        : `${botActiveOrdersCount} grid orders`}
                    </span>
                  </div>
                </div>

                {/* Bot Lifecycle Timestamps (Sri Lanka Time · UTC+5:30) */}
                {(() => {
                  const startedIso = getBotStartedAtIso(b);
                  const lastActIso = getBotLastActivityIso(b);
                  return (
                    <div className="p-2.5 bg-slate-950/80 border border-slate-800/80 rounded-lg text-[10px] font-mono space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-slate-400">
                        <span className="inline-flex items-center gap-1 font-bold text-cyan-300 uppercase tracking-wider">
                          <Clock className="w-3 h-3 text-cyan-400" />
                          <span>{language === 'ta' ? 'Bot நேரப் பதிவுகள்' : 'Bot Timestamps'}</span>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[9px] text-slate-400">
                          {getTimeZoneShortLabel()} · {getTimeZoneOffsetLabel()}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <span className="text-[9px] text-slate-500 block">
                            {language === 'ta' ? 'உருவாக்கியது (Created)' : 'CREATED'}
                          </span>
                          <span className="text-slate-200 font-semibold tabular-nums">
                            {formatColomboDateTime(b.createdTime)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-500 block">
                            {language === 'ta' ? 'தொடங்கியது (Started)' : 'STARTED'}
                          </span>
                          <span className={`font-semibold tabular-nums ${startedIso ? 'text-emerald-300' : 'text-amber-300'}`}>
                            {startedIso
                              ? formatColomboDateTime(startedIso)
                              : language === 'ta'
                              ? 'இன்னும் தொடங்கவில்லை'
                              : 'Not started yet'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-500 block">
                            {language === 'ta' ? 'கடைசி செயல்பாடு (Last Activity)' : 'LAST ACTIVITY'}
                          </span>
                          <span className="text-cyan-200 font-semibold tabular-nums">
                            {lastActIso ? formatColomboDateTime(lastActIso) : '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Live Open Spot Position Strip */}
                {hasOpenSpotPos && b.openPosition && (() => {
                  const pos = b.openPosition;
                  const entryPx = Number(pos.entryPrice ?? 0);
                  const qty = Number(pos.quantity ?? 0);
                  const markPx = liveTickerPrice || entryPx;
                  const entryBasis = Math.max(Number(pos.entryTotal ?? 0) || entryPx * qty, 1);
                  const roiPct = (liveUnrealizedPnl / entryBasis) * 100;
                  const spotTpPct = Number(botConfig.takeProfitPercent ?? 3.5);
                  const spotSlPct = Number(botConfig.stopLossPercent ?? 0);
                  const tpPx = entryPx > 0 && spotTpPct > 0 ? entryPx * (1 + spotTpPct / 100) : 0;
                  const slPx = entryPx > 0 && spotSlPct > 0 ? entryPx * (1 - spotSlPct / 100) : 0;
                  const formatSpotPx = (v: number) =>
                    !v || !Number.isFinite(v) ? '—' : `$${v < 0.01 ? v.toFixed(6) : v < 10 ? v.toFixed(4) : v.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
                  return (
                    <div className="px-3 py-2 bg-emerald-950/25 border border-emerald-500/30 rounded-lg text-[11px] font-mono space-y-2">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <span className="text-[9px] text-slate-400 block">OPEN_POSITION</span>
                          <span className="font-bold text-emerald-400">
                            SPOT · {qty.toFixed(4)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400 block">ENTRY / VALUE</span>
                          <span className="text-white tabular-nums">
                            ${entryPx.toLocaleString()} · ${(qty * markPx).toFixed(0)}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400 block">MARK PRICE</span>
                          <span className="text-cyan-300 font-bold tabular-nums">
                            ${markPx.toLocaleString()}
                          </span>
                        </div>
                        <div className="sm:text-right">
                          <span className="text-[9px] text-slate-400 block">UNREALIZED PnL</span>
                          <span className={`font-bold tabular-nums ${liveUnrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {liveUnrealizedPnl >= 0 ? '+' : ''}${liveUnrealizedPnl.toFixed(2)} ({roiPct >= 0 ? '+' : ''}{roiPct.toFixed(1)}%)
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-500/20 text-[10px]">
                        <div>
                          <span className="text-slate-400">TP (+{spotTpPct}%): </span>
                          <span className="text-emerald-300 font-bold tabular-nums">{formatSpotPx(tpPx)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {spotSlPct > 0 ? (
                            <span>
                              <span className="text-slate-400">STOP LOSS (-{spotSlPct}%): </span>
                              <span className="text-rose-400 font-bold tabular-nums">{formatSpotPx(slPx)}</span>
                            </span>
                          ) : (
                            <span className="text-amber-300 font-semibold">
                              SL: 0% (Spot Hold)
                            </span>
                          )}
                          {onUpdateBotConfig && spotSlPct <= 0 && (
                            <button
                              type="button"
                              onClick={() => onUpdateBotConfig(b.id, { stopLossPercent: 2.0 })}
                              className="px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 font-bold cursor-pointer"
                            >
                              {language === 'ta' ? '+ 2% SL சேர்' : '+ Set 2% SL'}
                            </button>
                          )}
                        </div>
                      </div>

                      {pos.openedAt && (
                        <div className="pt-1.5 border-t border-emerald-500/15 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                          <span>Entry Date &amp; Time ({getTimeZoneShortLabel()} · {getTimeZoneOffsetLabel()}):</span>
                          <span className="text-emerald-200 font-semibold tabular-nums">
                            {formatColomboDateTime(pos.openedAt)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Live Open Futures Position & TP1/2/3 + Stop-Loss Ladder */}
                {b.strategy === 'FUTURES_GRID' && b.futuresPosition && (() => {
                  const pos = b.futuresPosition;
                  const posEntry = Number(pos.entryPrice ?? 0);
                  const posMargin = Number(pos.marginUsed ?? 0);
                  const posLev = Number(pos.leverage ?? botConfig.leverage ?? 3);
                  const markPx = liveTickerPrice || posEntry;
                  const live = computeFuturesUnrealizedPnl(pos, markPx);
                  const formatPx = (v?: number) => {
                    const num = Number(v);
                    if (!num || !Number.isFinite(num)) return '—';
                    return `$${num < 0.01 ? num.toFixed(6) : num < 10 ? num.toFixed(4) : num.toLocaleString()}`;
                  };
                  return (
                    <div className="px-3 py-2 bg-amber-950/25 border border-amber-500/30 rounded-lg text-[11px] font-mono space-y-2">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div>
                          <span className="text-[9px] text-slate-400 block">POSITION</span>
                          <span className={`font-bold ${pos.side === 'LONG' ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {pos.side || 'LONG'} {posLev}x
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400 block">ENTRY / MARGIN</span>
                          <span className="text-white tabular-nums">
                            {formatPx(posEntry)} · ${Number.isFinite(posMargin) ? posMargin.toFixed(0) : '0'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-rose-300/80 block">LIQ PRICE</span>
                          <span className="text-rose-300 font-bold tabular-nums">
                            {formatPx(pos.liquidationPrice)}
                          </span>
                        </div>
                        <div className="sm:text-right">
                          <span className="text-[9px] text-slate-400 block">UNREALIZED PnL</span>
                          <span className={`font-bold tabular-nums ${live.unrealizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {live.unrealizedPnl >= 0 ? '+' : ''}${live.unrealizedPnl.toFixed(2)} ({live.marginRoiPercent >= 0 ? '+' : ''}{live.marginRoiPercent.toFixed(1)}%)
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-amber-500/20 text-[10px]">
                        <div>
                          <span className="text-[9px] text-slate-400 block">
                            TP1 {pos.tp1Hit ? '✓ HIT' : botConfig.tp1Percent ? `(+${botConfig.tp1Percent}%)` : ''}
                          </span>
                          <span className={`font-bold tabular-nums ${pos.tp1Hit ? 'text-emerald-300 line-through opacity-80' : 'text-emerald-400'}`}>
                            {pos.tp1Price ? formatPx(pos.tp1Price) : '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400 block">
                            TP2 {pos.tp2Hit ? '✓ HIT' : botConfig.tp2Percent ? `(+${botConfig.tp2Percent}%)` : ''}
                          </span>
                          <span className={`font-bold tabular-nums ${pos.tp2Hit ? 'text-emerald-300 line-through opacity-80' : 'text-emerald-400'}`}>
                            {pos.tp2Price ? formatPx(pos.tp2Price) : '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-slate-400 block">
                            TP3 {botConfig.tp3Percent || botConfig.takeProfitPercent ? `(+${botConfig.tp3Percent || botConfig.takeProfitPercent}%)` : ''}
                          </span>
                          <span className="text-cyan-300 font-bold tabular-nums">
                            {formatPx(pos.tp3Price || pos.takeProfitPrice)}
                          </span>
                        </div>
                        <div className="sm:text-right">
                          <span className="text-[9px] text-slate-400 block">
                            {pos.tp2Hit ? 'SL 🔒 TP1' : pos.tp1Hit ? 'SL 🛡️ BE' : `STOP LOSS (-${botConfig.stopLossPercent ?? 3}%)`}
                          </span>
                          <span className={`font-bold tabular-nums ${pos.tp1Hit ? 'text-emerald-300' : 'text-rose-400'}`}>
                            {formatPx(pos.stopLossPrice)}
                          </span>
                        </div>
                      </div>

                      {pos.openedAt && (
                        <div className="pt-1.5 border-t border-amber-500/15 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                          <span>Entry Date &amp; Time ({getTimeZoneShortLabel()} · {getTimeZoneOffsetLabel()}):</span>
                          <span className="text-amber-200 font-semibold tabular-nums">
                            {formatColomboDateTime(pos.openedAt)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {(b.strategy !== 'FUTURES_GRID' || botConfig.trailingStopEnabled || botConfig.trailingUpGridEnabled || Boolean(onUpdateBotConfig)) && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
                    {b.strategy !== 'FUTURES_GRID' && (
                      <>
                        <span className="text-emerald-400">
                          TP +{botConfig.takeProfitPercent ?? 3.5}%
                        </span>
                        <span className="text-slate-600">·</span>
                        {(botConfig.stopLossPercent ?? 0) > 0 ? (
                          <span className="text-rose-400 font-semibold">
                            SL -{botConfig.stopLossPercent}%
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-amber-300">
                            <span>{language === 'ta' ? 'SL: 0% (Spot Hold)' : 'SL: 0% (Spot Hold)'}</span>
                            {onUpdateBotConfig && (
                              <button
                                type="button"
                                onClick={() => onUpdateBotConfig(b.id, { stopLossPercent: 2.0 })}
                                className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 text-[10px] font-bold cursor-pointer"
                              >
                                {language === 'ta' ? '2% SL அமை' : 'Set 2% SL'}
                              </button>
                            )}
                          </span>
                        )}
                        {(botConfig.trailingStopEnabled || (botConfig.trailingUpGridEnabled && b.strategy === 'GRID')) && (
                          <span className="text-slate-600">·</span>
                        )}
                      </>
                    )}
                    {botConfig.trailingStopEnabled && (
                      <span className={b.activeTrailingStopPrice ? 'text-emerald-300 font-semibold' : 'text-emerald-400'}>
                        {b.activeTrailingStopPrice
                          ? `🛡️ Breakeven Shield Locked @ $${b.activeTrailingStopPrice.toLocaleString()}`
                          : `🔒 Trail SL ${botConfig.trailingStopPercent ?? 1.2}% + Early Breakeven`}
                      </span>
                    )}
                    {botConfig.trailingStopEnabled && botConfig.trailingUpGridEnabled && b.strategy === 'GRID' && (
                      <span className="text-slate-600">·</span>
                    )}
                    {botConfig.trailingUpGridEnabled && b.strategy === 'GRID' && (
                      <span className="text-cyan-400">📈 Up-Grid Active</span>
                    )}
                    {onUpdateBotConfig && (
                      <>
                        <span className="text-slate-600">·</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBotConfig(b.id, {
                              autoPauseOnTradeClose: !botConfig.autoPauseOnTradeClose,
                            })
                          }
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer transition-colors ${
                            botConfig.autoPauseOnTradeClose
                              ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                              : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200'
                          }`}
                          title={
                            language === 'ta'
                              ? 'Profit அல்லது Loss வந்ததும் தானாக Pause ஆகும்'
                              : 'Auto-pause bot after trade closes in Profit or Loss'
                          }
                        >
                          {botConfig.autoPauseOnTradeClose
                            ? '⏸️ Auto-Pause: ON'
                            : 'Auto-Pause: OFF'}
                        </button>
                      </>
                    )}
                  </div>
                )}

                {/* Card Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={() => setSelectedBot(b)}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Inspect Grid & Logs</span>
                    </button>

                    {hasOpenPosition && onQuickSellBot && (
                      <button
                        type="button"
                        onClick={() => onQuickSellBot(b.id)}
                        title="Immediately exit this OPEN_POSITION at current market price without opening the configuration drawer"
                        className={`px-3 py-1.5 text-xs font-mono font-bold rounded-lg transition-colors flex items-center gap-1.5 border cursor-pointer ${
                          liveUnrealizedPnl >= 0
                            ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/40'
                            : 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border-rose-500/40'
                        }`}
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>Quick Sell</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPrefillBacktestBot(b);
                        setActiveSubTab('backtest');
                      }}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                      title="Backtest this bot's strategy configuration against historical candles"
                    >
                      <Activity className="w-3.5 h-3.5 text-amber-400" />
                      <span>Backtest</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setInitialCopyPublishBot(b);
                        setActiveSubTab('copy-trading');
                      }}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                      title="Mirror or Share this bot in Copy Trading Hub"
                    >
                      <Copy className="w-3.5 h-3.5 text-cyan-400" />
                      <span>{language === 'ta' ? 'பகிர்க' : 'Copy'}</span>
                    </button>

                    <button
                      onClick={() => setPerformanceBot(b)}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                      title="View Performance Charts & Analytics"
                    >
                      <BarChart2 className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Performance</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTvChartBot(b)}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                      title={`Open TradingView live chart for ${b.pair}`}
                    >
                      <CandlestickChart className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Chart</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setFocusedLiquidityBotId(b.id);
                        liquidityMonitorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
                      title="Inspect Order Book Liquidity Depth & 10% Top-of-Book Risk"
                    >
                      <Layers className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Depth</span>
                    </button>

                    <button
                      onClick={() => onToggleBotStatus(b.id)}
                      className={`p-2 rounded-lg transition-colors border ${
                        b.status === 'RUNNING'
                          ? 'bg-amber-950/40 border-amber-800/80 text-amber-400 hover:bg-amber-900/60'
                          : 'bg-emerald-950/40 border-emerald-800/80 text-emerald-400 hover:bg-emerald-900/60'
                      }`}
                      title={b.status === 'RUNNING' ? 'Pause Bot' : 'Start Bot'}
                    >
                      {b.status === 'RUNNING' ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>

                    <button
                      onClick={() => onDeleteBot(b.id)}
                      className="p-2 bg-slate-950 border border-slate-800 text-slate-400 hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                      title="Delete Bot"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

              </div>
              );
            })}
          </div>

          {filteredBots.length === 0 && (
            <div className="p-12 text-center bg-slate-900 border border-slate-800 rounded-xl space-y-3">
              <Bot className="w-10 h-10 text-slate-600 mx-auto" />
              <h3 className="text-base font-bold text-white">
                {botSearch.trim()
                  ? `No Bots Match "${botSearch.trim()}"`
                  : modeScope === 'CURRENT'
                  ? `No ${mode} Mode Bots Found`
                  : 'No Strategy Bots Found'}
              </h3>
              <p className="text-xs text-slate-400">
                {botSearch.trim()
                  ? 'Clear the coin search filter or launch a new bot on this coin.'
                  : modeScope === 'CURRENT'
                  ? `You have 0 bots created in ${mode} Mode. Launch a dedicated ${mode} bot below without affecting your other modes.`
                  : 'Launch a new Grid or DCA bot to start automated trading'}
              </p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {botSearch.trim() && (
                  <button
                    type="button"
                    onClick={() => setBotSearch('')}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-lg border border-slate-700 cursor-pointer"
                  >
                    Clear Search
                  </button>
                )}
                <button
                  onClick={() => onOpenCreateBot()}
                  className="px-4 py-2 bg-emerald-500 text-slate-950 font-bold text-xs rounded-lg shadow cursor-pointer"
                >
                  Launch {modeScope === 'CURRENT' ? `${mode} ` : ''}Bot
                </button>
              </div>
            </div>
          )}

          {!maintenanceOnly && (
            <>
              {/* Interactive Bilingual Strategy Playbook & Market-Fit Guide */}
              <StrategyPlaybookSection
                language={language}
                mode={mode}
                defaultSymbol={safeTickers[0]?.symbol || 'BTC/USDT'}
                onUseStrategy={onDeployStrategy}
                onFilterByStrategy={(strat) => setFilterStrategy(strat)}
              />

              {/* Step 4 Strategy-Wise Comparison Table integrated inside BotDashboard */}
              <StrategyComparisonTable
                bots={safeBots}
                orders={safeOrders}
                wallet={activeWallet}
                tickers={safeTickers}
                testWalletState={testWalletState}
                onSelectStrategyFilter={(strat) => setFilterStrategy(strat)}
              />
            </>
          )}

        </div>
      )}

      {/* SUBTAB 1B: STRATEGY EFFECTIVENESS INTENSITY MATRIX */}
      {!maintenanceOnly && activeSubTab === 'effectiveness' && (
        <StrategyEffectivenessDashboard
          bots={safeBots}
          orders={safeOrders}
          tickers={safeTickers}
          mode={mode}
          testWalletState={testWalletState}
          language={language}
          onDeployStrategy={onDeployStrategy}
          onOpenCreateBot={onOpenCreateBot}
          onOpenBacktest={() => setActiveSubTab('backtest')}
          onOptimizeWeakBot={(botId) => {
            const target = safeBots.find((b) => b.id === botId);
            if (target) {
              setSelectedBot(target);
            }
          }}
        />
      )}

      {/* SUBTAB 2: STEP 4 PERFORMANCE VALIDATION & ISOLATED $100 TEST WALLET */}
      {!maintenanceOnly && activeSubTab === 'validation' && activeWallet && testWalletState && (
        <ValidationPerformancePanel
          mainWallet={activeWallet}
          mainBots={safeBots}
          mainOrders={safeOrders}
          tickers={safeTickers}
          testWalletState={testWalletState}
          onToggleTestBot={onToggleTestBot || (() => {})}
          onClearTestSafetyPause={onClearTestSafetyPause || (() => {})}
          onResetTestWallet={onResetTestWallet || (() => {})}
          onTriggerTestTick={onTriggerTestTick || (() => {})}
        />
      )}

      {/* SUBTAB 3: BACKTEST ENGINE */}
      {!maintenanceOnly && activeSubTab === 'backtest' && (
        <BacktestLab
          tickers={safeTickers}
          bots={safeBots}
          currentMode={mode}
          prefillBot={prefillBacktestBot}
          onClearPrefill={() => setPrefillBacktestBot(null)}
          onDeployStrategy={onDeployStrategy}
          onOpenCreateBot={onOpenCreateBot}
        />
      )}

      {/* SUBTAB 4: COPY TRADING HUB */}
      {!maintenanceOnly && activeSubTab === 'copy-trading' && (
        <CopyTradingHub
          bots={safeBots}
          tickers={safeTickers}
          mode={mode}
          paperBalance={mode === 'LIVE' ? safeLiveBalance : mode === 'DEMO' ? safeDemoBalance : safePaperBalance}
          futuresPaperBalance={safeFuturesPaperBalance}
          connectedExchangeName={connectedExchangeName}
          connectedDemoExchangeName={connectedDemoExchangeName}
          language={language}
          sharedStrategies={sharedStrategies}
          currentUserUid={currentUserUid}
          currentUserName={currentUserName}
          isAccountApproved={isAccountApproved}
          onLaunchCopiedBot={(botPartial, sourceStrategy) => {
            if (onLaunchCopiedBot) {
              onLaunchCopiedBot(botPartial, sourceStrategy);
            } else if (onDeployStrategy && botPartial.pair && botPartial.strategy) {
              onDeployStrategy({
                name: botPartial.name,
                symbol: botPartial.pair,
                strategy: botPartial.strategy,
                investmentAmount: botPartial.config?.investmentAmount,
                takeProfitPercent: botPartial.config?.takeProfitPercent,
                stopLossPercent: botPartial.config?.stopLossPercent,
                leverage: botPartial.config?.leverage,
                futuresSide: botPartial.config?.futuresSide,
                marginType: botPartial.config?.marginType,
              });
            }
            setActiveSubTab('active-bots');
          }}
          onPublishBotToCopyHub={onPublishBotToCopyHub}
          onUnpublishSharedStrategy={onUnpublishSharedStrategy}
          initialPublishBot={initialCopyPublishBot}
          onClearInitialPublishBot={() => setInitialCopyPublishBot(null)}
        />
      )}

      {/* Bot Inspection Drawer */}
      <BotDetailDrawer
        bot={selectedBot ? (safeBots.find(b => b.id === selectedBot.id) || selectedBot) : null}
        onClose={() => setSelectedBot(null)}
        tickers={safeTickers}
        onToggleBotStatus={onToggleBotStatus}
        onDeleteBot={onDeleteBot}
        onCancelOrder={onCancelBotOrder}
        onUpdateBotConfig={onUpdateBotConfig}
      />

      {/* Bot Performance Analytics Modal */}
      <BotPerformanceModal
        bot={performanceBot}
        orders={safeOrders}
        wallet={activeWallet}
        onClose={() => setPerformanceBot(null)}
        tickers={safeTickers}
        language={language}
      />

      {/* Today's Bot Running Report Modal (Tamil / English) */}
      <TodayBotReportModal
        isOpen={isTodayReportOpen}
        onClose={() => setIsTodayReportOpen(false)}
        bots={safeBots}
        orders={safeOrders}
        tickers={safeTickers}
        mode={mode}
        dailyLossProtection={dailyLossProtection}
        language={language}
      />

      {/* Monthly Clear Report Modal (Bot · Trade · Signal-to-SL CSV) */}
      <MonthlyReportModal
        isOpen={isMonthlyReportOpen}
        onClose={() => setIsMonthlyReportOpen(false)}
        bots={safeBots}
        orders={safeOrders}
        tickers={safeTickers}
        userId={currentUserUid}
        language={language}
        initialSection="bots"
      />

      {/* Interactive TradingView Chart Modal for Bot Pair */}
      <TradingViewChartModal
        bot={tvChartBot}
        tickers={safeTickers}
        language={language}
        onClose={() => setTvChartBot(null)}
        onOpenQuickTrade={onOpenQuickTrade}
        onOpenCreateBot={onOpenCreateBot}
        onOpenAutoSpotLauncher={onOpenAutoSpotLauncher}
        onOpenAutoFuturesLauncher={onOpenAutoFuturesLauncher}
      />

      {/* Bulk Delete Confirmation Modal (Mobile & Desktop friendly) */}
      {confirmBulkDelete && selectedBotIds.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-delete-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-slate-900 border border-red-500/40 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-500/15 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="bulk-delete-modal-title" className="text-base font-bold text-white">
                    {language === 'ta'
                      ? `${selectedBotIds.length} பாட்களை நிரந்தரமாக நீக்கவா?`
                      : `Delete ${selectedBotIds.length} Bot(s) Permanently?`}
                  </h3>
                  <p className="text-xs font-mono text-slate-400">
                    {selectedRunningCount} running · {selectedPausedCount} paused
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white bg-slate-950 border border-slate-800 cursor-pointer"
                aria-label="Close delete confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {language === 'ta'
                ? 'தேர்ந்தெடுக்கப்பட்ட அனைத்து பாட்களும் நிறுத்தப்பட்டு, Server, Firestore மற்றும் அனைத்து சாதனங்களிலிருந்தும் நிரந்தரமாக நீக்கப்படும்.'
                : 'All selected bots will be stopped, open margin/order reservations released, and removed permanently across all devices (Desktop, Mobile & Cloud Server).'}
            </p>

            {(autoSpotPilotEnabled || autoFuturesPilotEnabled) && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pausePilotsOnBulkDelete}
                  onChange={(e) => setPausePilotsOnBulkDelete(e.target.checked)}
                  className="mt-0.5 accent-amber-500"
                />
                <span className="text-xs text-amber-200 leading-snug">
                  {language === 'ta'
                    ? 'Auto-Spot / Auto-Futures Pilot-ஐயும் Pause செய் (மீண்டும் புதிய பாட்கள் தானாக உருவாகாமல் இருக்க)'
                    : 'Also pause Auto-Spot / Auto-Futures Pilot so new auto bots are not re-created automatically'}
                </span>
              </label>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-mono font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                {language === 'ta' ? 'ரத்து செய் (Cancel)' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleBulkDelete}
                className="px-4 py-2.5 rounded-xl text-xs font-mono font-bold bg-red-600 hover:bg-red-500 text-white transition-colors flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {language === 'ta'
                    ? `ஆம், ${selectedBotIds.length} பாட்களையும் நீக்கு`
                    : `Yes, Delete (${selectedBotIds.length}) Permanently`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
