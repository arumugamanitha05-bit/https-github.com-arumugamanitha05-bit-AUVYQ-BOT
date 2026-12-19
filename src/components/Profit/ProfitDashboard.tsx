import React, { useEffect, useMemo, useState } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Trophy,
  BarChart3,
  CheckCircle2,
  XCircle,
  Trash2,
  ShieldCheck,
  Activity,
  AlertTriangle,
  Zap,
  ArrowRight,
  FileSpreadsheet,
} from 'lucide-react';
import { BotModel, CryptoTicker, Mode, Order } from '../../types/trading';
import { ExternalTradeRecord, SidebarSectionId } from '../../types/navigation';
import { Language } from '../../services/languageService';
import { buildConsolidatedProfitSummary } from '../../services/externalPlatformService';
import {
  analyzeFuturesBotsProfitability,
  computeFuturesUnrealizedPnl,
} from '../../services/futuresPaperEngine';
import { MonthlyReportModal } from '../History/MonthlyReportView';

interface ProfitDashboardProps {
  bots: BotModel[];
  orders: Order[];
  tickers?: CryptoTicker[];
  externalTrades: ExternalTradeRecord[];
  activeMode?: Mode;
  language?: Language;
  onNavigateToSection?: (section: SidebarSectionId) => void;
  onClearHistory?: (scope?: 'ALL' | Mode) => void;
  onOptimizeFuturesBots?: () => void;
  userId?: string | null;
  spotInvestedCapital?: number;
  futuresInvestedCapital?: number;
  paperSpotEquity?: number;
  paperFuturesEquity?: number;
  spotUnrealizedPnl?: number;
}

const resolveOrderMode = (o: Order): Mode => o.mode || (o.isDemo ? 'PAPER' : 'LIVE');

export const ProfitDashboard: React.FC<ProfitDashboardProps> = ({
  bots,
  orders,
  tickers = [],
  externalTrades,
  activeMode,
  language = 'en',
  onNavigateToSection,
  onClearHistory,
  onOptimizeFuturesBots,
  userId,
  spotInvestedCapital,
  futuresInvestedCapital,
  paperSpotEquity,
  paperFuturesEquity,
  spotUnrealizedPnl = 0,
}) => {
  const [modeFilter, setModeFilter] = useState<'ALL' | Mode>(activeMode || 'ALL');
  const [confirmClear, setConfirmClear] = useState(false);
  const [isMonthlyReportOpen, setIsMonthlyReportOpen] = useState(false);

  useEffect(() => {
    if (activeMode) {
      setModeFilter(activeMode);
      setConfirmClear(false);
    }
  }, [activeMode]);

  const summary = useMemo(
    () =>
      buildConsolidatedProfitSummary({
        bots,
        orders,
        externalTrades,
        modeFilter,
      }),
    [bots, orders, externalTrades, modeFilter]
  );

  const otherModesInfo = useMemo(() => {
    if (modeFilter === 'ALL') return { count: 0, pnl: 0, modes: [] as Mode[] };
    const modesWithTrades: Mode[] = [];
    let count = 0;
    let pnl = 0;
    for (const m of ['PAPER', 'DEMO', 'LIVE'] as const) {
      if (m === modeFilter) continue;
      const s = buildConsolidatedProfitSummary({ bots, orders, externalTrades, modeFilter: m });
      if (s.totalTrades > 0 || Math.abs(s.totalRealizedPnl) > 0.001) {
        modesWithTrades.push(m);
        count += s.totalTrades;
        pnl += s.totalRealizedPnl;
      }
    }
    return { count, pnl: Number(pnl.toFixed(2)), modes: modesWithTrades };
  }, [bots, orders, externalTrades, modeFilter]);

  const hasPaperData = useMemo(
    () =>
      orders.some((o) => resolveOrderMode(o) === 'PAPER') ||
      externalTrades.some((t) => t.status === 'SETTLED' && (t.mode || 'PAPER') === 'PAPER') ||
      bots.some((b) => (b.mode || 'PAPER') === 'PAPER' && (b.totalPnL !== 0 || b.tradesExecuted > 0)),
    [orders, externalTrades, bots]
  );

  const hasScopedResetData = useMemo(() => {
    if (modeFilter === 'ALL') {
      return (
        orders.length > 0 ||
        summary.totalTrades > 0 ||
        Math.abs(summary.totalRealizedPnl) > 0.001 ||
        bots.some((b) => b.totalPnL !== 0 || b.tradesExecuted > 0)
      );
    }
    return (
      orders.some((o) => resolveOrderMode(o) === modeFilter) ||
      summary.totalTrades > 0 ||
      Math.abs(summary.totalRealizedPnl) > 0.001 ||
      bots.some((b) => (b.mode || 'PAPER') === modeFilter && (b.totalPnL !== 0 || b.tradesExecuted > 0))
    );
  }, [modeFilter, orders, summary, bots]);

  const futAudit = useMemo(() => {
    const filteredBots =
      modeFilter === 'ALL'
        ? bots
        : bots.filter((b) => (b.mode || 'PAPER') === modeFilter);
    const filteredOrders =
      modeFilter === 'ALL'
        ? orders
        : orders.filter((o) => resolveOrderMode(o) === modeFilter);
    return analyzeFuturesBotsProfitability(filteredBots, filteredOrders);
  }, [bots, orders, modeFilter]);

  const openFuturesUnrealized = useMemo(() => {
    return bots
      .filter(
        (b) =>
          b.strategy === 'FUTURES_GRID' &&
          b.futuresPosition &&
          (modeFilter === 'ALL' || (b.mode || 'PAPER') === modeFilter)
      )
      .reduce((acc, b) => {
        if (!b.futuresPosition) return acc;
        const ticker = tickers.find((t) => t.symbol === b.pair);
        const markPx = ticker?.price || b.futuresPosition.bestPrice || b.futuresPosition.entryPrice;
        return acc + computeFuturesUnrealizedPnl(b.futuresPosition, markPx).unrealizedPnl;
      }, 0);
  }, [bots, tickers, modeFilter]);

  const mapBreakdownToSection = (
    id: 'CRYPTO_SPOT' | 'CRYPTO_FUTURES' | 'MT5' | 'QUOTEX' | 'POCKET_OPTION'
  ): SidebarSectionId => {
    if (id === 'CRYPTO_FUTURES') return 'crypto-futures';
    if (id === 'CRYPTO_SPOT') return 'crypto-spot';
    if (id === 'MT5') return 'mt5';
    if (id === 'QUOTEX') return 'quotex';
    return 'pocket-option';
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400">
            {language === 'ta' ? 'மொத்த லாபப் பகுப்பாய்வு' : 'CONSOLIDATED PNL ANALYTICS'}
          </span>
          <h1 className="text-2xl font-extrabold text-white tracking-tight mt-0.5 flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-emerald-400" />
            <span>{language === 'ta' ? 'Profit & Performance Hub' : 'Profit & Performance Hub'}</span>
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            {language === 'ta'
              ? 'Crypto Futures, Spot, MT5, Quotex & Pocket Option வர்த்தக லாப-நஷ்ட அறிக்கை.'
              : 'Realized PnL, Win Rate & Volume across Crypto Futures, Spot, MT5, Quotex & Pocket Option.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onClearHistory &&
            hasScopedResetData &&
            (confirmClear ? (
              <div className="flex flex-wrap items-center gap-1.5 bg-red-950/60 border border-red-500/40 rounded-lg px-2 py-1">
                {modeFilter === 'ALL' ? (
                  <>
                    {hasPaperData && (
                      <button
                        type="button"
                        onClick={() => {
                          onClearHistory('PAPER');
                          setConfirmClear(false);
                        }}
                        className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold font-mono text-xs rounded cursor-pointer"
                      >
                        Reset PAPER Only
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onClearHistory('ALL');
                        setConfirmClear(false);
                      }}
                      className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white font-bold font-mono text-xs rounded cursor-pointer"
                    >
                      Confirm Reset ALL
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClearHistory(modeFilter);
                      setConfirmClear(false);
                    }}
                    className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white font-bold font-mono text-xs rounded cursor-pointer"
                  >
                    Confirm Reset ({modeFilter})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2 py-1 bg-slate-800 text-slate-300 font-mono text-xs rounded cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/35 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {modeFilter === 'ALL'
                    ? 'Reset History & Profit (ALL)'
                    : `Reset ${modeFilter} History & Profit`}
                </span>
              </button>
            ))}

          <button
            type="button"
            onClick={() => setIsMonthlyReportOpen(true)}
            className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{language === 'ta' ? 'Monthly Report (CSV)' : 'Monthly Report (CSV)'}</span>
          </button>

          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800">
            {(['ALL', 'PAPER', 'DEMO', 'LIVE'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setModeFilter(m);
                  setConfirmClear(false);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-colors cursor-pointer ${
                  modeFilter === m
                    ? 'bg-slate-800 text-white border border-slate-700'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {modeFilter !== 'ALL' && summary.totalTrades === 0 && otherModesInfo.count > 0 && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-300">
          <span>
            {language === 'ta'
              ? `${modeFilter} mode-இல் வர்த்தகங்கள் இல்லை. (${otherModesInfo.modes.join(' / ')}: ${otherModesInfo.count} trades · ${otherModesInfo.pnl >= 0 ? '+' : '-'}$${Math.abs(otherModesInfo.pnl).toFixed(2)})`
              : `No settled trades in ${modeFilter} mode. (${otherModesInfo.modes.join(' / ')}: ${otherModesInfo.count} trades · ${otherModesInfo.pnl >= 0 ? '+' : '-'}$${Math.abs(otherModesInfo.pnl).toFixed(2)})`}
          </span>
          <button
            type="button"
            onClick={() => setModeFilter(otherModesInfo.modes[0] || 'ALL')}
            className="text-cyan-400 hover:text-cyan-300 underline cursor-pointer"
          >
            {language === 'ta'
              ? `${otherModesInfo.modes[0] || 'ALL'} பார்`
              : `View ${otherModesInfo.modes[0] || 'ALL'}`}
          </button>
        </div>
      )}

      {/* Top KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-1.5">
          <span className="text-xs font-mono text-slate-400">Net Realized Profit</span>
          <div
            className={`text-2xl font-extrabold font-mono tabular-nums flex items-center gap-1.5 ${
              summary.totalRealizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {summary.totalRealizedPnl >= 0 ? (
              <TrendingUp className="w-5 h-5" />
            ) : (
              <TrendingDown className="w-5 h-5" />
            )}
            <span>
              {summary.totalRealizedPnl >= 0 ? '+' : '-'}$
              {Math.abs(summary.totalRealizedPnl).toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
            Open Futures Unrealized: {openFuturesUnrealized >= 0 ? '+' : '-'}${Math.abs(openFuturesUnrealized).toFixed(2)}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-1.5">
          <span className="text-xs font-mono text-slate-400">Overall Win Rate</span>
          <div className="text-2xl font-extrabold font-mono text-white tabular-nums">
            {summary.overallWinRate.toFixed(1)}%
          </div>
          <span className="text-[11px] font-mono text-slate-500 tabular-nums flex items-center gap-2">
            <span className="text-emerald-400 inline-flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> {summary.totalWins}W
            </span>
            <span className="text-red-400 inline-flex items-center gap-1">
              <XCircle className="w-3 h-3" /> {summary.totalLosses}L
            </span>
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-1.5">
          <span className="text-xs font-mono text-slate-400">Settled &amp; Filled Trades</span>
          <div className="text-2xl font-extrabold font-mono text-cyan-300 tabular-nums">
            {summary.totalTrades}
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Filter: {modeFilter}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-1.5">
          <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-amber-400" /> Top Performing Bot Engine
          </span>
          <div className="text-base font-bold text-white truncate">
            {summary.bestPlatform ? summary.bestPlatform.label : 'No closed trades yet'}
          </div>
          <span className="text-[11px] font-mono text-emerald-400 tabular-nums">
            {summary.bestPlatform
              ? `${summary.bestPlatform.realizedPnl >= 0 ? '+' : '-'}$${Math.abs(summary.bestPlatform.realizedPnl).toFixed(2)} · ${summary.bestPlatform.winRate}% Win`
              : 'Launch a bot or binary trade to track ROI'}
          </span>
        </div>
      </div>

      {/* Crypto Paper Capital -> Profit -> Total Equity Reconciliation */}
      {(modeFilter === 'ALL' || modeFilter === 'PAPER') &&
        spotInvestedCapital !== undefined &&
        futuresInvestedCapital !== undefined &&
        paperSpotEquity !== undefined &&
        paperFuturesEquity !== undefined && (() => {
          const paperCryptoSummary = buildConsolidatedProfitSummary({
            bots,
            orders,
            externalTrades: [],
            modeFilter: 'PAPER',
          });
          const spotPaperRealized = paperCryptoSummary.platforms.find((p) => p.id === 'CRYPTO_SPOT')?.realizedPnl ?? 0;
          const futPaperRealized = paperCryptoSummary.platforms.find((p) => p.id === 'CRYPTO_FUTURES')?.realizedPnl ?? 0;
          const totalInvested = Number((spotInvestedCapital + futuresInvestedCapital).toFixed(2));
          const totalEquityNow = Number((paperSpotEquity + paperFuturesEquity).toFixed(2));
          const totalNetDiff = Number((totalEquityNow - totalInvested).toFixed(2));
          return (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-cyan-400">
                  {language === 'ta'
                    ? 'Crypto Paper முதலீடு → லாபம் → மொத்த Equity சமன்பாடு'
                    : 'CRYPTO PAPER CAPITAL → PROFIT → TOTAL EQUITY RECONCILIATION'}
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  Inv + Realized PnL + Open uPnL = Total Eq (Avail + Locked/In-Trade)
                </span>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">NET INVESTED CAPITAL</span>
                  <strong className="text-white text-sm">${totalInvested.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    Spot ${spotInvestedCapital.toFixed(2)} + Fut ${futuresInvestedCapital.toFixed(2)}
                  </span>
                </div>
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">CRYPTO PAPER REALIZED</span>
                  <strong className={`text-sm ${(spotPaperRealized + futPaperRealized) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {(spotPaperRealized + futPaperRealized) >= 0 ? '+' : '-'}${Math.abs(spotPaperRealized + futPaperRealized).toFixed(2)}
                  </strong>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    Spot {spotPaperRealized >= 0 ? '+' : '-'}${Math.abs(spotPaperRealized).toFixed(2)} · Fut {futPaperRealized >= 0 ? '+' : '-'}${Math.abs(futPaperRealized).toFixed(2)}
                  </span>
                </div>
                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                  <span className="text-[10px] text-slate-500 block">OPEN UNREALIZED + NET Δ</span>
                  <strong className={`text-sm ${totalNetDiff >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                    {totalNetDiff >= 0 ? '+' : '-'}${Math.abs(totalNetDiff).toFixed(2)}
                  </strong>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    Spot uPnL {spotUnrealizedPnl >= 0 ? '+' : '-'}${Math.abs(spotUnrealizedPnl).toFixed(2)} · Fut uPnL {openFuturesUnrealized >= 0 ? '+' : '-'}${Math.abs(openFuturesUnrealized).toFixed(2)}
                  </span>
                </div>
                <div className="p-2.5 bg-slate-950 rounded-lg border border-cyan-500/30">
                  <span className="text-[10px] text-cyan-400 block">RECONCILED PAPER EQUITY</span>
                  <strong className="text-cyan-300 text-sm">${totalEquityNow.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    Spot Eq ${paperSpotEquity.toFixed(2)} + Fut Eq ${paperFuturesEquity.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Platform Breakdown Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-white">Profit by Trading Platform</h2>
          <span className="text-xs font-mono text-slate-400">Click any engine to open</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4">Engine</th>
                <th className="py-2.5 px-4 text-right">Trades</th>
                <th className="py-2.5 px-4 text-right">Wins / Losses</th>
                <th className="py-2.5 px-4 text-right">Win Rate</th>
                <th className="py-2.5 px-4 text-right">Volume (USD)</th>
                <th className="py-2.5 pl-4 text-right">Realized PnL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 tabular-nums">
              {summary.platforms.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => onNavigateToSection?.(mapBreakdownToSection(row.id))}
                  className="hover:bg-slate-800/40 transition-colors cursor-pointer"
                >
                  <td className="py-3 pr-4 font-bold text-white">{row.label}</td>
                  <td className="py-3 px-4 text-right text-slate-300">{row.tradesCount}</td>
                  <td className="py-3 px-4 text-right">
                    <span className="text-emerald-400">{row.winCount}W</span>
                    <span className="text-slate-600"> / </span>
                    <span className="text-red-400">{row.lossCount}L</span>
                  </td>
                  <td className="py-3 px-4 text-right text-slate-200">{row.winRate.toFixed(1)}%</td>
                  <td className="py-3 px-4 text-right text-slate-400">
                    ${row.volumeUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td
                    className={`py-3 pl-4 text-right font-bold ${
                      row.realizedPnl >= 0 ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {row.realizedPnl >= 0 ? '+' : '-'}${Math.abs(row.realizedPnl).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Futures Expectancy Audit & Bot Running Conditions */}
      {(() => {
        const futRow = summary.platforms.find((p) => p.id === 'CRYPTO_FUTURES');
        const futWinRate = futAudit.closedTrades > 0 ? futAudit.winRatePct : futRow?.winRate ?? 0;
        const futWins = futAudit.closedTrades > 0 ? futAudit.winCount : futRow?.winCount ?? 0;
        const futLosses = futAudit.closedTrades > 0 ? futAudit.lossCount : futRow?.lossCount ?? 0;
        const futNetPnl = futAudit.totalFuturesBots > 0 ? futAudit.netPnlUsd : futRow?.realizedPnl ?? 0;
        const hasPositiveWinRateNegativePnl = futWinRate >= 50 && futNetPnl < 0;

        return (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" />
                  {language === 'ta'
                    ? 'FUTURES WIN/LOSS பகுப்பாய்வு & இயங்கும் நிபந்தனைகள்'
                    : 'FUTURES EXPECTANCY & BOT RUNNING CONDITIONS'}
                </span>
                <h2 className="text-base font-bold text-white mt-0.5">
                  {language === 'ta'
                    ? `Crypto Futures Engine (${futWins}W / ${futLosses}L · ${futNetPnl >= 0 ? '+' : '-'}$${Math.abs(futNetPnl).toFixed(2)})`
                    : `Crypto Futures Engine (${futWins}W / ${futLosses}L · ${futNetPnl >= 0 ? '+' : '-'}$${Math.abs(futNetPnl).toFixed(2)})`}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onOptimizeFuturesBots && futAudit.optimizableBotsCount > 0 && (
                  <button
                    type="button"
                    onClick={onOptimizeFuturesBots}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>
                      {language === 'ta'
                        ? `${futAudit.optimizableBotsCount} Bot-ஐ Profit Pro ஆக்கு`
                        : `Upgrade ${futAudit.optimizableBotsCount} Bot(s) to Profit Pro`}
                    </span>
                  </button>
                )}
                {onNavigateToSection && (
                  <button
                    type="button"
                    onClick={() => onNavigateToSection('crypto-futures')}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-mono font-bold text-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{language === 'ta' ? 'Futures Bots திற' : 'Open Crypto Futures Bots'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {hasPositiveWinRateNegativePnl && (
              <div className="p-3.5 rounded-lg bg-amber-950/35 border border-amber-500/35 text-xs space-y-1.5">
                <div className="font-mono font-bold text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {language === 'ta'
                      ? `${futWinRate.toFixed(1)}% Win Rate (${futWins}W/${futLosses}L) இருந்தும் ஏன் -$${Math.abs(futNetPnl).toFixed(2)} நஷ்டம்?`
                      : `Why ${futWinRate.toFixed(1)}% Win Rate (${futWins}W/${futLosses}L) Can Still Show -$${Math.abs(futNetPnl).toFixed(2)}`}
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {language === 'ta'
                    ? `முந்தைய அமைப்பில் TP1 (+2.5% ROI, 40% close) & ஆரம்ப Trailing Stop (+4.5% ROI) சிறிய வெற்றிகளாக (+$2 முதல் +$3) மூடப்பட்டன. ஆனால் ஒவ்வொரு நஷ்டமும் முழு -4.5% Stop-Loss + 0.16% கட்டணத்துடன் (-$13+) மூடியதால் ${futWins} வெற்றிகளை விட ${futLosses} நஷ்டங்கள் அதிகம் ($-${Math.abs(futNetPnl).toFixed(2)}). இப்போது Trailing Stop +6.2% ROI (TP2) பிறகே இயங்கும், மேலும் 3x AUTO Profit Pro (TP1 +3% / TP2 +6% / TP3 +10% · SL -4%) சேர்க்கப்பட்டுள்ளது.`
                    : `Partial TP1 closes (+$2–$3) & early trailing exits count as Wins, while each full -4%/-4.5% SL + fees loses -$13+, making Avg Loss > Avg Win (${futAudit.avgWinUsd > 0 || futAudit.avgLossUsd > 0 ? `+$${futAudit.avgWinUsd.toFixed(2)} avg win vs -$${futAudit.avgLossUsd.toFixed(2)} avg loss` : 'Payoff asymmetry'}). Profit Pro now holds Trailing until +6.2% ROI (post-TP2), widens R:R to 2.5:1 (TP3 +10% vs SL -4%), and blocks weak choppy entries.`}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-[11px] font-mono">
              <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-500 block">ACTIVE FUTURES BOTS</span>
                <span className="font-bold text-white">
                  {futAudit.runningFuturesBots} / {futAudit.totalFuturesBots} RUNNING
                </span>
              </div>
              <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-500 block">AVG WIN / AVG LOSS</span>
                <span className="font-bold text-slate-200 tabular-nums">
                  +${futAudit.avgWinUsd.toFixed(2)} / -${futAudit.avgLossUsd.toFixed(2)}
                </span>
              </div>
              <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-500 block">PROFIT FACTOR</span>
                <span className={`font-bold tabular-nums ${futAudit.profitFactor >= 1.3 ? 'text-emerald-400' : 'text-amber-300'}`}>
                  {futAudit.profitFactor.toFixed(2)}x
                </span>
              </div>
              <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-500 block">FUTURES FEES PAID</span>
                <span className="font-bold text-amber-300 tabular-nums">-${futAudit.totalFeesUsd.toFixed(2)}</span>
              </div>
              <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                <span className="text-[10px] text-slate-500 block">OPEN UNREALIZED</span>
                <span className={`font-bold tabular-nums ${openFuturesUnrealized >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {openFuturesUnrealized >= 0 ? '+' : '-'}${Math.abs(openFuturesUnrealized).toFixed(2)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1.5">
                <div className="font-mono font-bold text-cyan-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{language === 'ta' ? '1. உள்நுழைவு நிபந்தனைகள் (Entry Gate)' : '1. Entry Gate Conditions'}</span>
                </div>
                <ul className="text-[11px] text-slate-300 space-y-1 font-mono leading-relaxed">
                  <li>• 5m Confluence Score &gt;= ±22 (Reversal &gt;= ±16)</li>
                  <li>• Trend Filter: ADX &gt;= 18 · EMA9/21 + EMA50 bias</li>
                  <li>• RSI Window: 38–59 (LONG) · 41–62 (SHORT)</li>
                  <li>• ATR Noise Guard: Blocks SL &lt; 0.85x candle ATR</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1.5">
                <div className="font-mono font-bold text-emerald-400 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>{language === 'ta' ? '2. லாபப் பகிர்வு & ட்ரெயிலிங் (Scaling)' : '2. Profit Scaling & Trailing'}</span>
                </div>
                <ul className="text-[11px] text-slate-300 space-y-1 font-mono leading-relaxed">
                  <li>• 3x Isolated · AUTO Directional (LONG &amp; SHORT)</li>
                  <li>• TP1 +3% (35% close) → Auto SL to Breakeven</li>
                  <li>• TP2 +6% (35% close) → Lock TP1 floor</li>
                  <li>• TP3 +10% (30% runner) · Trailing arms after +6.2% ROI</li>
                </ul>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-1.5">
                <div className="font-mono font-bold text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{language === 'ta' ? '3. நஷ்டத் தடுப்பு & Circuit Breaker' : '3. Loss & Churn Protection'}</span>
                </div>
                <ul className="text-[11px] text-slate-300 space-y-1 font-mono leading-relaxed">
                  <li>• Fixed Stop-Loss -4% ROI (2.5:1 Reward:Risk)</li>
                  <li>• Breakeven Shield at +3.2% ROI (+1.4% floor lock)</li>
                  <li>• 4m (240s) Post-Loss Cooldown (90s normal)</li>
                  <li>• 3/3 Daily &amp; Consecutive Loss auto-pauses all bots</li>
                </ul>
              </div>
            </div>
          </div>
        );
      })()}
      <MonthlyReportModal
        isOpen={isMonthlyReportOpen}
        onClose={() => setIsMonthlyReportOpen(false)}
        bots={bots}
        orders={orders}
        tickers={tickers}
        externalTrades={externalTrades}
        userId={userId}
        language={language}
        initialModeFilter={modeFilter}
      />
    </div>
  );
};
