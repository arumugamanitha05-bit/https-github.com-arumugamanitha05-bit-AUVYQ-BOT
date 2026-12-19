import React, { useState } from 'react';
import { 
  Search, 
  ArrowUpRight, 
  ArrowDownRight, 
  TrendingUp,
  TrendingDown,
  FileSpreadsheet,
  Trash2,
  CalendarDays,
  X,
  Camera,
  Share2
} from 'lucide-react';
import { Order, BotModel, Mode, TradeOutcome, CryptoTicker } from '../../types/trading';
import { ExternalTradeRecord } from '../../types/navigation';
import { Language, t } from '../../services/languageService';
import { downloadOrdersAsCSV } from '../../services/csvExport';
import { formatColomboDateTime, getTimeZoneOffsetLabel, getTimeZoneShortLabel } from '../../services/dateTimeService';
import { classifyTradeOutcome, isSpotBotNeedsProfitOptimization, summarizeOrderCounts } from '../../services/botExecutionEngine';
import { hasInvertedRiskReward, isFuturesBotNeedsProfitOptimization } from '../../services/futuresPaperEngine';
import { extractOrderCalendarDateKey } from '../../services/botCalendarHeatmapService';
import { BotCalendarHeatmapSection } from './BotCalendarHeatmapSection';
import { PerformanceSnapshotsSection } from './PerformanceSnapshotsSection';
import { MonthlyReportPanel } from './MonthlyReportView';

interface HistoryDashboardProps {
  orders: Order[];
  bots: BotModel[];
  tickers?: CryptoTicker[];
  mode?: Mode;
  totalEquity?: number;
  realizedPnl?: number;
  externalPaperSettledCount?: number;
  language?: Language;
  onClearHistory?: (scope?: 'ALL' | Mode) => void;
  onDeleteOrder?: (orderId: string) => void;
  onRepairRiskRewardBots?: () => void;
  onOptimizeAllBots?: () => void;
  marketScopeFilter?: 'ALL' | 'FUTURES' | 'SPOT';
  onChangeMarketScope?: (scope: 'ALL' | 'FUTURES' | 'SPOT') => void;
  onShowToast?: (msg: string) => void;
  userId?: string | null;
  externalTrades?: ExternalTradeRecord[];
}

export const HistoryDashboard: React.FC<HistoryDashboardProps> = ({
  orders,
  bots,
  tickers = [],
  mode = 'PAPER',
  totalEquity = 10000,
  realizedPnl = 0,
  externalPaperSettledCount = 0,
  language = 'en',
  onClearHistory,
  onDeleteOrder,
  onRepairRiskRewardBots,
  onOptimizeAllBots,
  marketScopeFilter = 'ALL',
  onChangeMarketScope,
  onShowToast = () => {},
  userId,
  externalTrades = [],
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | TradeOutcome>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'FILLED' | 'PARTIALLY_FILLED' | 'OPEN' | 'CANCELED' | 'EXPIRED'>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | Mode>('ALL');
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [historyView, setHistoryView] = useState<'orders' | 'monthly' | 'snapshots'>('orders');

  const futuresBotIdSet = React.useMemo(
    () => new Set(bots.filter((b) => b.strategy === 'FUTURES_GRID').map((b) => b.id)),
    [bots]
  );

  const isFuturesOrder = (ord: Order): boolean =>
    Boolean(
      (ord.botId && futuresBotIdSet.has(ord.botId)) ||
        (ord.executionVenue || '').includes('FUTURES') ||
        (ord.reason || '').toLowerCase().includes('futures')
    );

  const getOrderMode = (ord: Order): Mode => ord.mode || (ord.isDemo ? 'PAPER' : 'LIVE');

  const getOrderOutcome = (ord: Order): TradeOutcome => classifyTradeOutcome(ord);

  const formatPnlText = (ord: Order, outcome: TradeOutcome): string | null => {
    if (typeof ord.pnl === 'number' && ord.pnl !== 0) {
      return `${ord.pnl > 0 ? '+' : '-'}$${Math.abs(ord.pnl).toFixed(2)}`;
    }
    if (outcome === 'WIN') return '+WIN';
    if (outcome === 'LOSS') return '-LOST';
    return null;
  };

  const scopedOrders = React.useMemo(() => {
    if (marketScopeFilter === 'FUTURES') return orders.filter(isFuturesOrder);
    if (marketScopeFilter === 'SPOT') return orders.filter((o) => !isFuturesOrder(o));
    return orders;
  }, [orders, marketScopeFilter, futuresBotIdSet]);

  const entryFallbackByOrderId = React.useMemo(() => {
    const map = new Map<string, string>();
    const activeEntryByBot = new Map<string, string>();
    const chronological = [...orders].sort(
      (a, b) => Date.parse(a.timestamp || '0') - Date.parse(b.timestamp || '0')
    );
    for (const ord of chronological) {
      if (!ord?.id) continue;
      if (ord.status === 'FILLED' && ord.side === 'BUY') {
        const ts = ord.entryTimestamp || ord.timestamp;
        if (ord.botId && ts) {
          activeEntryByBot.set(ord.botId, ts);
        }
      } else if (ord.side === 'SELL' && ord.status === 'FILLED') {
        const knownEntry = ord.entryTimestamp || (ord.botId ? activeEntryByBot.get(ord.botId) : undefined);
        if (knownEntry) {
          map.set(ord.id, knownEntry);
        }
      }
    }
    return map;
  }, [orders]);

  const resolveOrderTimestamps = (ord: Order): { entryTs?: string; exitTs?: string } => {
    if (ord.side === 'BUY') {
      return {
        entryTs: ord.entryTimestamp || ord.timestamp,
        exitTs: ord.exitTimestamp,
      };
    }
    return {
      entryTs: ord.entryTimestamp || entryFallbackByOrderId.get(ord.id),
      exitTs: ord.exitTimestamp || (ord.status === 'FILLED' || ord.status === 'CANCELED' || ord.status === 'EXPIRED' ? ord.timestamp : undefined),
    };
  };

  const filteredOrders = scopedOrders.filter((ord) => {
    const outcome = getOrderOutcome(ord);
    const matchesSearch = ord.symbol.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          ord.id.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesSide = sideFilter === 'ALL' || ord.side === sideFilter;
    const matchesOutcome = outcomeFilter === 'ALL' || outcome === outcomeFilter;
    const matchesStatus = statusFilter === 'ALL' || ord.status === statusFilter;
    const matchesMode = modeFilter === 'ALL' || getOrderMode(ord) === modeFilter;
    const matchesDate =
      !selectedDateKey || extractOrderCalendarDateKey(ord.timestamp, 'local') === selectedDateKey;
    return matchesSearch && matchesSide && matchesOutcome && matchesStatus && matchesMode && matchesDate;
  });

  const handleDownloadCSV = () => {
    downloadOrdersAsCSV(filteredOrders, bots, `AUVYQ_Trading_History_${Date.now()}.csv`);
  };

  const summary = summarizeOrderCounts(scopedOrders);
  const invertedRiskRewardCount = bots.filter(hasInvertedRiskReward).length;
  const optimizableAllCount = bots.filter(
    (b) => isSpotBotNeedsProfitOptimization(b) || isFuturesBotNeedsProfitOptimization(b)
  ).length;
  const payoffRatio =
    summary.avgLoss > 0 ? summary.avgWin / summary.avgLoss : summary.avgWin > 0 ? 2.0 : 0;

  return (
    <div className="space-y-6 pb-12">
      
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-xs font-mono font-bold text-amber-400 uppercase tracking-wider">{t('auditTransparency', language)}</span>
            <span className="text-slate-600">·</span>
            <span className="text-xs text-slate-300 font-mono">
              {t('totalExecutedOrders', language, {
                executed: summary.executedTradesCount,
                total: summary.totalOrders,
              })}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">{t('tradeHistoryTitle', language)}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onChangeMarketScope && (
            <div className="inline-flex items-center p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs font-mono">
              {(['ALL', 'SPOT', 'FUTURES'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => onChangeMarketScope(sc)}
                  className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                    marketScopeFilter === sc
                      ? 'bg-slate-800 text-white font-bold border border-slate-700'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {sc === 'ALL' ? 'All Crypto' : sc === 'FUTURES' ? 'Futures' : 'Spot'}
                </button>
              ))}
            </div>
          )}
          {onClearHistory &&
            (orders.length > 0 ||
              Math.abs(realizedPnl) > 0.001 ||
              externalPaperSettledCount > 0 ||
              bots.some(
                (b) => b.tradesExecuted > 0 || b.winCount > 0 || b.lossCount > 0 || b.totalPnL !== 0
              )) && (
            confirmClear ? (
              <div className="flex flex-wrap items-center gap-1.5 bg-red-950/60 border border-red-500/40 rounded-xl px-2.5 py-1.5">
                {(() => {
                  const targetScope: 'ALL' | Mode =
                    modeFilter === 'PAPER' || modeFilter === 'DEMO' || modeFilter === 'LIVE'
                      ? modeFilter
                      : mode === 'PAPER'
                      ? 'PAPER'
                      : 'ALL';
                  const scopedOrderCount = orders.filter(
                    (o) => getOrderMode(o) === targetScope
                  ).length;
                  const hasPaperOrScoped =
                    targetScope !== 'ALL' &&
                    (scopedOrderCount > 0 ||
                      (targetScope === 'PAPER' &&
                        (externalPaperSettledCount > 0 || Math.abs(realizedPnl) > 0.001)) ||
                      bots.some(
                        (b) =>
                          (b.mode || 'PAPER') === targetScope &&
                          (b.tradesExecuted > 0 || b.winCount > 0 || b.lossCount > 0 || b.totalPnL !== 0)
                      ));
                  return (
                    <>
                      {hasPaperOrScoped && (
                        <button
                          type="button"
                          onClick={() => {
                            onClearHistory(targetScope);
                            setConfirmClear(false);
                          }}
                          className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold font-mono text-xs rounded-lg transition-all active:scale-95 cursor-pointer"
                        >
                          Confirm {targetScope} Only ({scopedOrderCount} Orders + PnL)
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onClearHistory('ALL');
                          setConfirmClear(false);
                        }}
                        className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white font-bold font-mono text-xs rounded-lg transition-all active:scale-95 cursor-pointer"
                      >
                        Reset All ({orders.length} Orders + All PnL)
                      </button>
                    </>
                  );
                })()}
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-mono text-xs rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="px-3.5 py-2.5 bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/35 font-bold font-mono text-xs rounded-xl transition-all flex items-center gap-1.5 active:scale-95 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>
                  {modeFilter === 'PAPER'
                    ? 'Delete Paper History & Profit'
                    : 'Delete History & Reset Stats'}
                </span>
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => setHistoryView('monthly')}
            className="px-3.5 py-2.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/35 font-bold font-mono text-xs rounded-xl transition-all flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{language === 'ta' ? 'Monthly Report (CSV)' : 'Monthly Report (CSV)'}</span>
          </button>

          <button
            onClick={handleDownloadCSV}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold font-mono text-xs rounded-xl shadow-lg shadow-emerald-950/50 transition-all flex items-center gap-2 active:scale-95 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{t('exportExcel', language)}</span>
          </button>
        </div>
      </div>

      {/* View Mode Toggle Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl">
        <button
          type="button"
          onClick={() => setHistoryView('orders')}
          className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            historyView === 'orders'
              ? 'bg-slate-800 text-white border border-slate-700'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          📋 {language === 'ta' ? 'ஆர்டர்கள் & காலண்டர்' : 'Orders & Calendar History'}
        </button>
        <button
          type="button"
          onClick={() => setHistoryView('monthly')}
          className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            historyView === 'monthly'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          📊 {language === 'ta' ? 'Monthly Report · Bot / Trade / Signal-to-SL (CSV)' : 'Monthly Report · Bot / Trade / Signal-to-SL (CSV)'}
        </button>
        <button
          type="button"
          onClick={() => setHistoryView('snapshots')}
          className={`flex-1 sm:flex-none px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            historyView === 'snapshots'
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
              : 'text-slate-400 hover:text-white'
          }`}
        >
          📸 {language === 'ta' ? 'Snapshots & Share Vault' : 'Snapshots & Share Vault'}
        </button>
      </div>

      {historyView === 'monthly' ? (
        <MonthlyReportPanel
          bots={bots}
          orders={orders}
          tickers={tickers}
          externalTrades={externalTrades}
          userId={userId}
          language={language}
          onShowToast={onShowToast}
        />
      ) : historyView === 'snapshots' ? (
        <PerformanceSnapshotsSection
          language={language}
          mode={mode}
          tickers={tickers}
          bots={bots}
          totalEquity={totalEquity}
          onShowToast={onShowToast}
        />
      ) : (
        <>
      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">{t('totalVolume', language)}</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-cyan-300">
              {summary.executedTradesCount} FILLED
            </span>
          </div>
          <span className="text-xl font-extrabold text-white font-mono tabular-nums">
            ${summary.executedVolume.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            {summary.settledCount} Closed + {summary.entryCount} Buy Entry
            {(summary.openCount > 0 || summary.canceledCount > 0) && (
              <span className="text-slate-500"> · {summary.openCount} Open · {summary.canceledCount} Canceled (excluded)</span>
            )}
          </span>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">{t('winVsLost', language)}</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-500/30 text-emerald-300 font-bold">
              Win Rate: {summary.winRate !== null ? `${summary.winRate.toFixed(1)}%` : '0.0%'}
            </span>
          </div>
          <div className="text-xl font-extrabold text-white font-mono flex items-center gap-2 tabular-nums">
            <span className="text-emerald-400 flex items-center gap-1">
              <TrendingUp className="w-4 h-4" />
              {summary.winCount} {t('winTradeLabel', language)}
            </span>
            <span className="text-slate-600">/</span>
            <span className="text-red-400 flex items-center gap-1">
              <TrendingDown className="w-4 h-4" />
              {summary.lossCount} {t('lostTradeLabel', language)}
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            {summary.settledCount} Settled ({summary.winCount}W + {summary.lossCount}L) · {summary.entryCount} Entry · {summary.openCount} Open · {summary.canceledCount} Canceled = {summary.totalOrders}
          </span>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl flex flex-col justify-between gap-1.5">
          <span className="text-xs text-slate-400">Net Realized PnL</span>
          <span className={`text-xl font-extrabold font-mono tabular-nums ${summary.netRealizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {summary.netRealizedPnl >= 0 ? '+' : '-'}${Math.abs(summary.netRealizedPnl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT
          </span>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            <span className="text-emerald-400">+${summary.realizedProfitSum.toFixed(2)}</span>
            {' / '}
            <span className="text-red-400">-${summary.realizedLossSum.toFixed(2)}</span>
          </span>
        </div>
      </div>

      {/* PnL Risk & Win/Loss Insight Banner */}
      {summary.settledCount > 0 && (
        <div className={`p-4 rounded-xl border flex items-start gap-3 ${
          summary.netRealizedPnl < 0
            ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
            : 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
        }`}>
          <div className="mt-0.5 shrink-0">
            {summary.netRealizedPnl < 0 ? (
              <TrendingDown className="w-5 h-5 text-amber-400" />
            ) : (
              <TrendingUp className="w-5 h-5 text-emerald-400" />
            )}
          </div>
          <div className="space-y-1 text-xs font-mono leading-relaxed">
            <div className="font-bold">
              {language === 'ta'
                ? summary.netRealizedPnl < 0
                  ? `💡 வர்த்தகச் சுருக்கம்: ${summary.winCount} வெற்றிகள் இருந்தாலும், நஷ்டமான trade-களின் அளவு பெரியதாக உள்ளதால் மொத்த PnL (-) இல் உள்ளது.`
                  : `💡 வர்த்தகச் சுருக்கம்: ${summary.winCount} வெற்றிகள் மற்றும் ${summary.lossCount} நஷ்டங்கள் மூலம் நல்ல Net Profit கிடைத்துள்ளது.`
                : summary.netRealizedPnl < 0
                  ? `💡 Risk Insight: Even with ${summary.winCount} wins vs ${summary.lossCount} losses, your Net PnL is negative because your Average Loss ($${summary.avgLoss}) is larger than your Average Win ($${summary.avgWin}).`
                  : `💡 Performance Insight: Strong execution! Average Win ($${summary.avgWin}) exceeds Average Loss ($${summary.avgLoss}).`}
            </div>
            <div className="text-[11px] opacity-90">
              {language === 'ta'
                ? `சராசரி வெற்றி: +$${summary.avgWin} | சராசரி நஷ்டம்: -$${summary.avgLoss} | Payoff Ratio: ${payoffRatio.toFixed(2)}x (லாபம் பெற 1.2x+ தேவை)`
                : `Avg Win: +$${summary.avgWin} · Avg Loss: -$${summary.avgLoss} · Payoff Ratio: ${payoffRatio.toFixed(2)}x (Target >= 1.20x so wins outpace losses)`}
            </div>
            {(optimizableAllCount > 0 || invertedRiskRewardCount > 0) && (onOptimizeAllBots || onRepairRiskRewardBots) && (
              <div className="pt-1.5 flex flex-wrap items-center gap-2">
                {optimizableAllCount > 0 && onOptimizeAllBots && (
                  <button
                    type="button"
                    onClick={onOptimizeAllBots}
                    className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                  >
                    {language === 'ta'
                      ? `🚀 ${optimizableAllCount} Bot(s) சின்ன லாபம் / பெரிய நஷ்டத்தை சரிசெய் (Optimize All)`
                      : `🚀 Fix Tiny Wins / Big Losses (${optimizableAllCount} Bot(s) → Profit Pro)`}
                  </button>
                )}
                {invertedRiskRewardCount > 0 && onRepairRiskRewardBots && (
                  <button
                    type="button"
                    onClick={onRepairRiskRewardBots}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/40 font-bold text-xs rounded-lg transition-colors cursor-pointer"
                  >
                    {language === 'ta'
                      ? `⚙️ ${invertedRiskRewardCount} Bot(s)-ஐ 2:1 R:R (TP > SL) ஆக மாற்றவும்`
                      : `⚙️ Auto-Fix ${invertedRiskRewardCount} Negative R:R Bot(s) → 2:1 (TP > SL)`}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bot Performance Heatmap Calendar */}
      <BotCalendarHeatmapSection
        orders={orders}
        bots={bots}
        language={language}
        modeFilter={modeFilter}
        selectedDateKey={selectedDateKey}
        onSelectDateKey={setSelectedDateKey}
      />

      {/* Search & Filter Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          
          <div className="flex flex-wrap items-center gap-2">
            {/* Reconciled Outcome filter (WIN / LOST / ENTRY / OPEN / CANCELED) */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
              <button
                onClick={() => setOutcomeFilter('ALL')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors ${
                  outcomeFilter === 'ALL' ? 'bg-slate-800 text-white font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t('allOutcomes', language, { count: summary.totalOrders })}
              </button>
              <button
                onClick={() => setOutcomeFilter('WIN')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors ${
                  outcomeFilter === 'WIN' ? 'bg-emerald-500/20 text-emerald-400 font-bold border border-emerald-500/30' : 'text-slate-400 hover:text-emerald-300'
                }`}
              >
                WIN ({summary.winCount})
              </button>
              <button
                onClick={() => setOutcomeFilter('LOSS')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors ${
                  outcomeFilter === 'LOSS' ? 'bg-red-500/20 text-red-400 font-bold border border-red-500/30' : 'text-slate-400 hover:text-red-300'
                }`}
              >
                LOST ({summary.lossCount})
              </button>
              <button
                onClick={() => setOutcomeFilter('ENTRY')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors ${
                  outcomeFilter === 'ENTRY' ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30' : 'text-slate-400 hover:text-cyan-300'
                }`}
              >
                {t('entryTradeLabel', language)} ({summary.entryCount})
              </button>
              <button
                onClick={() => setOutcomeFilter('OPEN')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors ${
                  outcomeFilter === 'OPEN' ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30' : 'text-slate-400 hover:text-amber-300'
                }`}
              >
                {t('openOrderLabel', language)} ({summary.openCount})
              </button>
              <button
                onClick={() => setOutcomeFilter('CANCELED')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors ${
                  outcomeFilter === 'CANCELED' ? 'bg-slate-700 text-slate-200 font-bold border border-slate-600' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t('canceledOrderLabel', language)} ({summary.canceledCount})
              </button>
            </div>

            {/* Side filter */}
            <div className="flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg">
              <button
                onClick={() => setSideFilter('ALL')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors ${
                  sideFilter === 'ALL' ? 'bg-slate-800 text-white font-bold' : 'text-slate-400'
                }`}
              >
                {t('allSides', language)}
              </button>
              <button
                onClick={() => setSideFilter('BUY')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors ${
                  sideFilter === 'BUY' ? 'bg-slate-800 text-emerald-400 font-bold' : 'text-slate-400'
                }`}
              >
                {t('buyOnly', language)}
              </button>
              <button
                onClick={() => setSideFilter('SELL')}
                className={`px-2.5 py-1 text-[11px] font-mono rounded transition-colors ${
                  sideFilter === 'SELL' ? 'bg-slate-800 text-red-400 font-bold' : 'text-slate-400'
                }`}
              >
                {t('sellOnly', language)}
              </button>
            </div>

            {/* Mode filter */}
            <div className="flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg">
              {(['ALL', 'PAPER', 'DEMO', 'LIVE'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setModeFilter(m)}
                  className={`px-2 py-1 text-[10px] font-mono rounded transition-colors ${
                    modeFilter === m
                      ? m === 'LIVE'
                        ? 'bg-amber-500/20 text-amber-300 font-bold'
                        : m === 'DEMO'
                        ? 'bg-purple-500/20 text-purple-300 font-bold'
                        : m === 'PAPER'
                        ? 'bg-emerald-500/20 text-emerald-300 font-bold'
                        : 'bg-slate-800 text-white font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Status filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="bg-slate-950 border border-slate-800 text-[11px] text-white rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-emerald-500 font-mono"
            >
              <option value="ALL">{t('allStatuses', language)}</option>
              <option value="FILLED">FILLED</option>
              <option value="PARTIALLY_FILLED">PARTIALLY_FILLED</option>
              <option value="OPEN">OPEN</option>
              <option value="CANCELED">CANCELED</option>
              <option value="EXPIRED">EXPIRED</option>
            </select>
          </div>

          {/* Active calendar day filter + Search box */}
          <div className="flex flex-wrap items-center gap-2">
            {selectedDateKey && (
              <button
                type="button"
                onClick={() => setSelectedDateKey(null)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/35 text-[11px] font-mono font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5" />
                <span>{selectedDateKey}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder={t('filterSymbolId', language)}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 w-full sm:w-56"
              />
            </div>
          </div>
        </div>

        {/* Mobile View: Compact Order Card List (< md screens) */}
        <div className="block md:hidden space-y-2">
          {filteredOrders.length === 0 ? (
            <div className="p-6 text-center text-slate-500 text-xs font-mono">No trade history orders found.</div>
          ) : (
            filteredOrders.map((ord, idx) => {
              const associatedBot = bots.find(b => b.id === ord.botId);
              const outcome = getOrderOutcome(ord);
              const isWin = outcome === 'WIN';
              const isLoss = outcome === 'LOSS';
              const pnlText = formatPnlText(ord, outcome);

              return (
                <div
                  key={`${ord.id}_${idx}`}
                  className={`p-2.5 rounded-xl space-y-1.5 border ${
                    isWin
                      ? 'bg-emerald-950/25 border-emerald-500/40'
                      : isLoss
                      ? 'bg-red-950/30 border-red-500/45'
                      : 'bg-slate-950/80 border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-mono font-bold text-[10px] uppercase ${
                        ord.side === 'BUY' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' : 'bg-red-500/15 text-red-400 border border-red-500/30'
                      }`}>
                        {ord.side === 'BUY' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                        {ord.side}
                      </span>

                      <span className="font-bold text-white font-mono text-xs truncate">{ord.symbol}</span>

                      <span className="px-1.5 py-0.5 bg-slate-800 text-slate-300 text-[9px] font-mono rounded border border-slate-700/60 font-semibold">
                        {ord.type === 'MARKET' ? 'MKT' : ord.type === 'LIMIT' ? 'LMT' : ord.type}
                      </span>

                      <span className={`px-1.5 py-0.5 text-[9px] font-mono rounded font-bold ${
                        getOrderMode(ord) === 'LIVE'
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          : getOrderMode(ord) === 'DEMO'
                          ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                          : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      }`}>
                        {getOrderMode(ord)}
                      </span>
                    </div>

                    {isWin ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono rounded font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/50 whitespace-nowrap shrink-0">
                        <TrendingUp className="w-3 h-3 text-emerald-400" />
                        WIN {pnlText && typeof ord.pnl === 'number' ? pnlText : ''}
                      </span>
                    ) : isLoss ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono rounded font-extrabold bg-red-500/20 text-red-300 border border-red-500/50 whitespace-nowrap shrink-0">
                        <TrendingDown className="w-3 h-3 text-red-400" />
                        LOST {pnlText && typeof ord.pnl === 'number' ? pnlText : ''}
                      </span>
                    ) : outcome === 'OPEN' ? (
                      <span className="px-1.5 py-0.5 text-[9px] font-mono rounded font-bold whitespace-nowrap shrink-0 bg-amber-950 text-amber-400 border border-amber-800">
                        OPEN
                      </span>
                    ) : outcome === 'CANCELED' ? (
                      <span className="px-1.5 py-0.5 text-[9px] font-mono rounded font-bold whitespace-nowrap shrink-0 bg-slate-800 text-slate-400 border border-slate-700">
                        CANCELED
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 text-[9px] font-mono rounded font-bold whitespace-nowrap shrink-0 bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                        ENTRY
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs font-mono pt-1 border-t border-slate-900/80 text-slate-300">
                    <div className="text-[11px] tabular-nums">
                      <span className="text-slate-500">Price: </span>
                      <span className="font-bold text-slate-100">${ord.price.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="text-[11px] tabular-nums">
                      <span className="text-slate-500">Total: </span>
                      <span className={`font-bold ${isWin ? 'text-emerald-400' : isLoss ? 'text-red-400' : 'text-slate-200'}`}>
                        ${ord.total.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  {/* Execution Reason / Candlestick Analysis Badge */}
                  {(ord.reason || ord.analysisSummary) && (
                    <div className={`text-[10px] font-mono px-2 py-1 rounded space-y-0.5 border ${
                      isWin
                        ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/30'
                        : isLoss
                        ? 'bg-red-950/45 text-red-300 border-red-500/30'
                        : 'bg-slate-900/90 text-amber-300/90 border-amber-500/20'
                    }`}>
                      {ord.reason && (
                        <div className="flex items-center gap-1">
                          <span className="text-slate-400 shrink-0">Reason:</span>
                          <span className="truncate">{ord.reason}</span>
                        </div>
                      )}
                      {ord.analysisSummary && (
                        <div className="text-[9px] text-cyan-300/90 truncate">
                          {ord.analysisSummary}
                        </div>
                      )}
                    </div>
                  )}

                  {(() => {
                    const { entryTs, exitTs } = resolveOrderTimestamps(ord);
                    return (
                      <div className="pt-1 border-t border-slate-900/70 space-y-1 text-[10px] text-slate-400 font-mono">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate max-w-[160px] text-slate-300">
                            {associatedBot ? associatedBot.name : 'Manual Trade'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[9px] text-slate-400">
                              {getTimeZoneShortLabel()} · {getTimeZoneOffsetLabel()}
                            </span>
                            {onDeleteOrder && (
                              <button
                                type="button"
                                onClick={() => onDeleteOrder(ord.id)}
                                title="Delete this order & deduct its PnL"
                                aria-label={`Delete order ${ord.id}`}
                                className="p-1 rounded bg-slate-900 hover:bg-red-500/20 text-slate-500 hover:text-red-400 border border-slate-800 hover:border-red-500/40 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-[10px] tabular-nums">
                          <div>
                            <span className="text-slate-500 block">ENTRY TIME</span>
                            <span className="text-cyan-200">{entryTs ? formatColomboDateTime(entryTs) : '—'}</span>
                          </div>
                          <div className="text-right">
                            <span className="text-slate-500 block">EXIT TIME</span>
                            <span className={exitTs ? 'text-slate-200' : 'text-amber-300'}>
                              {exitTs ? formatColomboDateTime(exitTs) : ord.status === 'OPEN' ? 'Open' : '—'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })
          )}
        </div>

        {/* Desktop View: Compact Table (>= md screens) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                <th className="py-2.5 px-2.5">ID</th>
                <th className="py-2.5 px-2.5">Origin</th>
                <th className="py-2.5 px-2.5">Pair</th>
                <th className="py-2.5 px-2.5">Outcome</th>
                <th className="py-2.5 px-2.5">Side</th>
                <th className="py-2.5 px-2.5">Type</th>
                <th className="py-2.5 px-2.5 text-right">Price</th>
                <th className="py-2.5 px-2.5 text-right">Amount</th>
                <th className="py-2.5 px-2.5 text-right">Total</th>
                <th className="py-2.5 px-2.5 text-center">Status</th>
                <th className="py-2.5 px-2.5">{t('reasonLabel', language)}</th>
                <th className="py-2.5 px-2.5 text-right">Entry ({getTimeZoneShortLabel()} {getTimeZoneOffsetLabel()})</th>
                <th className="py-2.5 px-2.5 text-right">Exit ({getTimeZoneShortLabel()} {getTimeZoneOffsetLabel()})</th>
                {onDeleteOrder && <th className="py-2.5 px-2 text-center">Del</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 text-slate-200">
              {filteredOrders.map((ord, idx) => {
                const associatedBot = bots.find(b => b.id === ord.botId);
                const outcome = getOrderOutcome(ord);
                const isWin = outcome === 'WIN';
                const isLoss = outcome === 'LOSS';
                const pnlText = formatPnlText(ord, outcome);

                return (
                  <tr
                    key={`${ord.id}_${idx}`}
                    className={`transition-colors ${
                      isWin
                        ? 'bg-emerald-950/20 hover:bg-emerald-950/35'
                        : isLoss
                        ? 'bg-red-950/25 hover:bg-red-950/40'
                        : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2.5 px-2.5 text-slate-500 text-[11px] font-mono truncate max-w-[90px]" title={ord.id}>
                      {ord.id.length > 10 ? ord.id.slice(0, 9) + '…' : ord.id}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <span className="text-slate-300 font-sans font-medium truncate max-w-[120px] block">
                        {associatedBot ? associatedBot.name : 'Manual Trade'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 font-bold text-white">
                      <div className="flex items-center gap-1.5">
                        <span>{ord.symbol}</span>
                        <span className={`px-1.5 py-0.5 text-[9px] font-mono rounded font-bold ${
                          getOrderMode(ord) === 'LIVE'
                            ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            : getOrderMode(ord) === 'DEMO'
                            ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        }`}>
                          {getOrderMode(ord)}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5">
                      {isWin ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 whitespace-nowrap tabular-nums">
                          <TrendingUp className="w-3 h-3 text-emerald-400" />
                          WIN {typeof ord.pnl === 'number' ? pnlText : ''}
                        </span>
                      ) : isLoss ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/45 whitespace-nowrap tabular-nums">
                          <TrendingDown className="w-3 h-3 text-red-400" />
                          LOST {typeof ord.pnl === 'number' ? pnlText : ''}
                        </span>
                      ) : outcome === 'OPEN' ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/25 whitespace-nowrap">
                          OPEN
                        </span>
                      ) : outcome === 'CANCELED' ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-400 border border-slate-700 whitespace-nowrap">
                          CANCELED
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800/80 text-slate-300 border border-slate-700 whitespace-nowrap">
                          ENTRY
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5">
                      <span
                        className={`inline-flex items-center gap-0.5 font-bold text-[11px] ${
                          ord.side === 'BUY' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {ord.side === 'BUY' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                        {ord.side}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5">
                      <span className="px-1.5 py-0.5 bg-slate-800 text-slate-300 text-[10px] font-mono rounded border border-slate-700/60 font-semibold">
                        {ord.type === 'MARKET' ? 'MKT' : ord.type === 'LIMIT' ? 'LMT' : ord.type}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-bold text-white tabular-nums">
                      ${ord.price.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-2.5 text-right text-slate-300 tabular-nums">
                      {ord.amount}
                    </td>
                    <td className={`py-2.5 px-2.5 text-right font-bold tabular-nums ${
                      isWin ? 'text-emerald-400' : isLoss ? 'text-red-400' : 'text-slate-100'
                    }`}>
                      ${ord.total.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
                      <span
                        className={`px-1.5 py-0.5 text-[9px] rounded font-bold ${
                          isWin
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-700'
                            : isLoss
                            ? 'bg-red-950 text-red-400 border border-red-700'
                            : ord.status === 'FILLED'
                            ? 'bg-slate-800 text-slate-200 border border-slate-700'
                            : ord.status === 'PARTIALLY_FILLED'
                            ? 'bg-cyan-950 text-cyan-300 border border-cyan-700'
                            : ord.status === 'CANCELED' || ord.status === 'EXPIRED'
                            ? 'bg-slate-800 text-slate-400 border border-slate-700'
                            : 'bg-amber-950 text-amber-400 border border-amber-800'
                        }`}
                      >
                        {ord.status}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 px-2.5 text-[11px] max-w-[230px] ${
                        isWin ? 'text-emerald-300' : isLoss ? 'text-red-300' : 'text-slate-400'
                      }`}
                      title={ord.analysisSummary ? `${ord.reason || ''}\n${ord.analysisSummary}` : (ord.reason || 'Normal trade execution')}
                    >
                      <div className="truncate">{ord.reason || 'Normal trade execution'}</div>
                      {ord.analysisSummary && (
                        <div className="text-[9px] text-cyan-300/80 truncate">{ord.analysisSummary}</div>
                      )}
                    </td>
                    {(() => {
                      const { entryTs, exitTs } = resolveOrderTimestamps(ord);
                      return (
                        <>
                          <td className="py-2.5 px-2.5 text-right text-cyan-200 text-[11px] tabular-nums whitespace-nowrap">
                            {entryTs ? formatColomboDateTime(entryTs) : '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-right text-slate-300 text-[11px] tabular-nums whitespace-nowrap">
                            {exitTs ? formatColomboDateTime(exitTs) : ord.status === 'OPEN' ? 'Open' : '—'}
                          </td>
                        </>
                      );
                    })()}
                    {onDeleteOrder && (
                      <td className="py-2.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => onDeleteOrder(ord.id)}
                          title="Delete this order & deduct its PnL"
                          aria-label={`Delete order ${ord.id}`}
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-red-500/20 text-slate-500 hover:text-red-400 border border-slate-800 hover:border-red-500/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={onDeleteOrder ? 14 : 13} className="py-8 text-center text-slate-500 font-mono text-xs">
                    No matching trade history orders found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

      </div>

        </>
      )}

    </div>
  );
};
